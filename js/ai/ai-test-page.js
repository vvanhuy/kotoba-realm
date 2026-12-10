// Benchmark UI controller for ai-test.html.
// Renders all dynamic/AI output via textContent to prevent XSS.

import {
  init,
  generate,
  getStatus,
  onStatusChange,
  getDiagnostics,
} from './ai-client.js';
import { toast } from '../core/ui.js';

const TEXT = {
  yes: '是',
  no: '否',
  hasGpu: '有',
  noGpu: '無',
  na: '—',
  sourceLocal: '本機 models/',
  sourceRemote: 'Hugging Face（含快取）',
  statusMap: {
    idle: '尚未載入',
    loading: '載入中…',
    ready: '已就緒',
    error: '載入失敗',
  },
  promptEmpty: '請輸入測試提示詞',
  loadingModel: '正在載入模型，請稍候…',
  loadSuccess: '模型載入完成',
  loadFailed: 'AI 載入失敗，已改用基本模式',
  generating: '生成中…',
  stopped: '已停止生成',
  generateFailed: 'AI 生成失敗',
  emptyAnswerPrefix: 'AI 沒有產生回答（finish: ',
  emptyAnswerSuffix: '）',
  unknownReason: 'unknown',
  defaultPrompt: '用繁體中文解釋 environment 和 equipment 的差別',
  emptyOutput: '尚未生成內容。',
  systemPrompt: '你是英文學習導師，請一律使用繁體中文（台灣用語）簡潔清楚回答。',
  unitSeconds: '秒',
  unitTps: 'token/s',
};

const els = {
  status: document.getElementById('metric-status'),
  secure: document.getElementById('metric-secure'),
  coi: document.getElementById('metric-coi'),
  gpu: document.getElementById('metric-gpu'),
  mt: document.getElementById('metric-mt'),
  threads: document.getElementById('metric-threads'),
  source: document.getElementById('metric-source'),
  loadTime: document.getElementById('metric-load-time'),
  tps: document.getElementById('metric-tps'),
  progressText: document.getElementById('metric-progress'),
  progressBar: document.getElementById('progress-bar'),
  progressFill: document.getElementById('progress-fill'),
  modelSelect: document.getElementById('model-select'),
  promptInput: document.getElementById('prompt-input'),
  maxTokens: document.getElementById('max-tokens'),
  temperature: document.getElementById('temperature'),
  btnLoad: document.getElementById('btn-load'),
  btnGenerate: document.getElementById('btn-generate'),
  btnStop: document.getElementById('btn-stop'),
  output: document.getElementById('output-text'),
};

let currentAbort = null;
let isGenerating = false;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function updateProgress(percent, loaded = 0, total = 0) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  els.progressFill.style.width = `${clamped}%`;
  els.progressBar.setAttribute('aria-valuenow', String(clamped));
  els.progressText.textContent =
    total > 0
      ? `${clamped}% (${formatBytes(loaded)} / ${formatBytes(total)})`
      : `${clamped}%`;
}

function renderEnvInfo() {
  els.secure.textContent = window.isSecureContext ? TEXT.yes : TEXT.no;
  els.coi.textContent = window.crossOriginIsolated ? TEXT.yes : TEXT.no;
  els.gpu.textContent = navigator.gpu ? TEXT.hasGpu : TEXT.noGpu;
}

function renderDiagnostics() {
  const diag = getDiagnostics();
  els.status.textContent = TEXT.statusMap[diag.status] ?? diag.status;
  els.mt.textContent =
    diag.multithread === null
      ? TEXT.na
      : diag.multithread
        ? TEXT.yes
        : TEXT.no;
  els.threads.textContent =
    diag.threads === null ? TEXT.na : String(diag.threads);
  els.source.textContent =
    diag.source === 'local'
      ? TEXT.sourceLocal
      : diag.source === 'remote'
        ? TEXT.sourceRemote
        : TEXT.na;
  els.loadTime.textContent =
    diag.loadTimeMs === null
      ? TEXT.na
      : `${(diag.loadTimeMs / 1000).toFixed(2)} ${TEXT.unitSeconds}`;
}

function syncButtons() {
  const st = getStatus();
  const busy = st === 'loading' || isGenerating;
  els.btnLoad.disabled = busy;
  els.modelSelect.disabled = busy;
  els.btnGenerate.disabled = st !== 'ready' || isGenerating;
  els.btnStop.disabled = !isGenerating;
}

async function handleLoad() {
  const modelKey = els.modelSelect.value;
  updateProgress(0);
  els.tps.textContent = TEXT.na;
  syncButtons();

  try {
    await init(
      ({ loaded, total, percent }) => {
        updateProgress(percent, loaded, total);
      },
      { modelKey },
    );
    updateProgress(100);
    renderDiagnostics();
    toast(TEXT.loadSuccess);
  } catch (err) {
    renderDiagnostics();
    const detail = err?.message ? ` (${err.message})` : '';
    toast(`${TEXT.loadFailed}${detail}`);
  } finally {
    syncButtons();
  }
}

async function handleGenerate() {
  const prompt = els.promptInput.value.trim();
  if (!prompt) {
    toast(TEXT.promptEmpty);
    return;
  }

  const maxTokens = Math.max(16, Math.min(512, Number(els.maxTokens.value) || 160));
  const parsedTemp = Number(els.temperature.value);
  const temperature = Number.isFinite(parsedTemp)
    ? Math.max(0, Math.min(1, parsedTemp))
    : 0.3;

  currentAbort = new AbortController();
  isGenerating = true;
  els.output.textContent = TEXT.generating;
  els.tps.textContent = TEXT.na;
  syncButtons();

  const startedAt = performance.now();

  try {
    const messages = [
      { role: 'system', content: TEXT.systemPrompt },
      { role: 'user', content: prompt },
    ];

    const finalText = await generate(messages, {
      maxTokens,
      temperature,
      signal: currentAbort.signal,
      onToken: (_delta, fullText) => {
        els.output.textContent = fullText;
      },
      onChunk: ({ totalTokens }) => {
        const elapsedSec = Math.max((performance.now() - startedAt) / 1000, 0.001);
        els.tps.textContent = `${(totalTokens / elapsedSec).toFixed(2)} ${TEXT.unitTps}`;
      },
    });

    const lastGen = getDiagnostics().lastGen;
    const totalSec = Math.max((performance.now() - startedAt) / 1000, 0.001);
    const totalTokens = lastGen?.totalTokens ?? 0;
    els.tps.textContent = `${(totalTokens / totalSec).toFixed(2)} ${TEXT.unitTps}`;

    if (!finalText.trim()) {
      const reason = lastGen?.finishReason ?? TEXT.unknownReason;
      const msg = `${TEXT.emptyAnswerPrefix}${reason}${TEXT.emptyAnswerSuffix}`;
      els.output.textContent = msg;
      toast(msg);
    } else {
      els.output.textContent = finalText;
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      toast(TEXT.stopped);
    } else {
      const detail = err?.message ? `：${err.message}` : '';
      toast(`${TEXT.generateFailed}${detail}`);
      els.output.textContent = `${TEXT.generateFailed}${detail}`;
    }
  } finally {
    isGenerating = false;
    currentAbort = null;
    syncButtons();
  }
}

function handleStop() {
  if (currentAbort) {
    currentAbort.abort();
  }
}

onStatusChange(() => {
  renderDiagnostics();
  syncButtons();
});

els.btnLoad.addEventListener('click', handleLoad);
els.btnGenerate.addEventListener('click', handleGenerate);
els.btnStop.addEventListener('click', handleStop);

if (!els.promptInput.value.trim()) {
  els.promptInput.value = TEXT.defaultPrompt;
}
renderEnvInfo();
renderDiagnostics();
syncButtons();
