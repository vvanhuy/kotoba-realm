// Browser-side wllama 3.13.0 client: local-first GGUF loading, OPFS/Cache caching, and streaming chat completion.
// APIs verified against vendor/wllama/README.md, guides/intro-v3.md, guides/intro-v3.1.md, and esm/*.d.ts.

import { Wllama, LoggerWithoutDebug, WllamaAbortError } from '@wllama/wllama';
import { MODELS } from '../core/config.js';

export const TEXT = {
  notLoaded: 'AI 模型尚未載入',
  loadFailed: 'AI 載入失敗，已改用基本模式',
  generateFailed: 'AI 生成失敗',
  aborted: '已停止生成',
};

const WASM_PATHS = {
  default: new URL('../../vendor/wllama/esm/wasm/wllama.wasm', import.meta.url).href,
};

let status = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
let wllamaInstance = null;
let loadedModelKey = null;
let activeInitPromise = null;

const listeners = new Set();

const diagnostics = {
  modelKey: null,
  modelFile: null,
  source: null, // 'local' | 'remote' | null
  loadTimeMs: null,
  threads: null,
  multithread: null,
  webgpu: Boolean(globalThis.navigator?.gpu),
  lastError: null,
  lastGen: null,
};

function isDebugEnabled() {
  try {
    const search = globalThis.location?.search ?? '';
    return new URLSearchParams(search).get('debug') === '1';
  } catch {
    return false;
  }
}

function setStatus(nextStatus, detail = null) {
  status = nextStatus;
  for (const cb of listeners) {
    try {
      cb(status, detail);
    } catch {
      // Ignore subscriber errors so status updates never break inference flow.
    }
  }
}

export function getStatus() {
  return status;
}

export function onStatusChange(cb) {
  if (typeof cb !== 'function') return () => {};
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getDiagnostics() {
  return {
    status,
    ...diagnostics,
  };
}

async function resolveModelUrl(modelDef) {
  const baseHref = globalThis.location?.href ?? 'http://localhost:8765/';
  const localHref = new URL(modelDef.localUrl, baseHref).href;

  try {
    const res = await fetch(localHref, { method: 'HEAD' });
    if (res.ok) {
      return { url: localHref, source: 'local' };
    }
  } catch {
    // Local file unavailable (expected on GitHub Pages); fall back to Hugging Face.
  }

  return { url: modelDef.remoteUrl, source: 'remote' };
}

export async function dispose() {
  if (wllamaInstance) {
    try {
      await wllamaInstance.exit();
    } catch {
      // Best-effort cleanup.
    }
  }
  wllamaInstance = null;
  loadedModelKey = null;
  diagnostics.modelKey = null;
  diagnostics.modelFile = null;
  diagnostics.source = null;
  diagnostics.loadTimeMs = null;
  diagnostics.threads = null;
  diagnostics.multithread = null;
  diagnostics.lastError = null;
  diagnostics.lastGen = null;
  setStatus('idle');
}

export async function init(onProgress, options = {}) {
  const {
    modelKey = 'primary',
    nCtx = 2048,
    nGpuLayers,
    signal,
  } = options;

  const modelDef = MODELS[modelKey] ?? MODELS.primary;

  if (status === 'ready' && wllamaInstance?.isModelLoaded() && loadedModelKey === modelKey) {
    return getDiagnostics();
  }

  if (activeInitPromise && diagnostics.modelKey === modelKey) {
    return activeInitPromise;
  }

  if (wllamaInstance) {
    await dispose();
  }

  diagnostics.modelKey = modelKey;
  diagnostics.modelFile = modelDef.file;
  diagnostics.lastError = null;
  setStatus('loading', { modelKey, file: modelDef.file });

  const startedAt = performance.now();

  activeInitPromise = (async () => {
    try {
      const instance = new Wllama(WASM_PATHS, {
        allowOffline: true,
        logger: LoggerWithoutDebug,
        suppressNativeLog: true,
      });

      const { url, source } = await resolveModelUrl(modelDef);
      diagnostics.source = source;

      const loadParams = {
        n_ctx: nCtx,
        reasoning: false,
        useCache: true,
        progressCallback: ({ loaded, total }) => {
          const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
          onProgress?.({ loaded, total, percent });
        },
      };

      if (typeof nGpuLayers === 'number') {
        loadParams.n_gpu_layers = nGpuLayers;
      }
      if (signal) {
        loadParams.signal = signal;
      }

      await instance.loadModelFromUrl(url, loadParams);

      wllamaInstance = instance;
      loadedModelKey = modelKey;
      diagnostics.loadTimeMs = Math.round(performance.now() - startedAt);
      diagnostics.threads = instance.getNumThreads();
      diagnostics.multithread = instance.isMultithread();
      diagnostics.webgpu = instance.isSupportWebGPU();

      setStatus('ready', getDiagnostics());
      return getDiagnostics();
    } catch (err) {
      wllamaInstance = null;
      loadedModelKey = null;
      diagnostics.lastError = err?.message || TEXT.loadFailed;
      setStatus('error', err);
      throw err;
    } finally {
      activeInitPromise = null;
    }
  })();

  return activeInitPromise;
}

export async function generate(
  messages,
  { onToken, onChunk, signal, maxTokens = 160, temperature = 0.3 } = {},
) {
  if (!wllamaInstance || !wllamaInstance.isModelLoaded()) {
    throw new Error(TEXT.notLoaded);
  }

  const startedAt = performance.now();
  const stream = await wllamaInstance.createChatCompletion({
    messages,
    max_tokens: maxTokens,
    temperature,
    stream: true,
    abortSignal: signal,
  });

  let fullText = '';
  let rawReasoning = '';
  let chunkCount = 0;
  let contentChunks = 0;
  let reasoningChunks = 0;
  let finishReason = null;
  let usage = null;
  let sampleDeltaKeys = null;

  for await (const chunk of stream) {
    chunkCount += 1;
    const choice = chunk?.choices?.[0];
    const deltaObj = choice?.delta;
    if (deltaObj && !sampleDeltaKeys) {
      sampleDeltaKeys = Object.keys(deltaObj);
    }
    if (choice?.finish_reason) {
      finishReason = choice.finish_reason;
    }
    if (chunk?.usage) {
      usage = chunk.usage;
    }

    const reasoning = deltaObj?.reasoning_content ?? '';
    if (reasoning) {
      reasoningChunks += 1;
      rawReasoning += reasoning;
    }

    const delta = deltaObj?.content ?? '';
    if (delta) {
      contentChunks += 1;
      fullText += delta;
      onToken?.(delta, fullText, chunk);
    }

    const totalTokens = usage?.completion_tokens ?? (contentChunks + reasoningChunks);
    if (delta || reasoning || usage) {
      onChunk?.({
        content: delta,
        reasoning,
        fullText,
        totalTokens,
        finishReason,
        chunk,
      });
    }
  }

  const elapsedMs = Math.round(performance.now() - startedAt);
  const totalTokens = usage?.completion_tokens ?? (contentChunks + reasoningChunks);
  diagnostics.lastGen = {
    chunkCount,
    contentChunks,
    reasoningChunks,
    totalTokens,
    finishReason,
    usage,
    elapsedMs,
  };

  if (isDebugEnabled()) {
    console.debug('[ai-client] generate summary:', {
      chunkCount,
      contentChunks,
      reasoningChunks,
      totalTokens,
      finishReason,
      usage,
      sampleDeltaKeys,
      rawContentHead200: fullText.slice(0, 200),
      rawReasoningHead200: rawReasoning.slice(0, 200),
    });
  }

  return fullText;
}

export { WllamaAbortError };
