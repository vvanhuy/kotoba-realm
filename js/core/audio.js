// Two-channel audio manager (BGM / SFX) with user-gesture unlock, per-profile settings,
// mute toggle, lazy-loaded MP3 BGM (seamless WebAudio loop + 1s equal-power crossfade + one-shot victory),
// and zero-file WebAudio synthesized fallback per track.

import {
  BGM_CROSSFADE_MS,
  DEFAULT_AUDIO_SETTINGS,
  SYNTH_SFX_PRESETS,
  computeCrossfadeGains,
  effectiveVolume,
  isLoopingBgmTrack,
  normalizeAudioSettings,
  resolveBgmTrack,
  resolveRealBgmFilename,
} from './audio-synth.js';
import { STORAGE_PREFIX } from './config.js';
import { load, save } from './storage.js';

const SETTINGS_KEY = `${STORAGE_PREFIX}settings`;
const AUDIO_BASE_URL = new URL('../../assets/audio/', import.meta.url);
const MANIFEST_URL = new URL('./manifest.json', AUDIO_BASE_URL).href;

let unlocked = false;
let manifestPromise = null;
let manifestData = null;
let audioCtx = null;

let currentZoneId = 'village';
let currentBgmName = null;
let bgmRequestSeq = 0;

// WebAudio decoded real-MP3 BGM cache & active playback state
const realBgmBuffers = new Map();
const realBgmStatus = new Map(); // fileName -> 'ok' | 'missing'
const realBgmInFlight = new Map(); // fileName -> Promise<AudioBuffer | null>
let activeRealBgm = null; // { name, fileName, source, gainNode, loop, stopTimer }
const fadingOutRealBgms = new Set();

// Zero-file WebAudio synth BGM state
let synthBgmTimer = null;
let synthBgmStep = 0;
let synthBgmTrackId = null;

function clampVolume(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(1, Math.max(0, num));
}

function loadSettings() {
  const raw = load(SETTINGS_KEY, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
}

function readPersistedState() {
  const settings = loadSettings();
  return normalizeAudioSettings({
    bgmVolume:
      typeof settings.bgmVolume === 'number'
        ? settings.bgmVolume
        : DEFAULT_AUDIO_SETTINGS.bgmVolume,
    sfxVolume:
      typeof settings.sfxVolume === 'number'
        ? settings.sfxVolume
        : DEFAULT_AUDIO_SETTINGS.sfxVolume,
    muted: Boolean(settings.muted),
  });
}

let audioState = readPersistedState();

function persistSettings() {
  const settings = loadSettings();
  settings.bgmVolume = audioState.bgmVolume;
  settings.sfxVolume = audioState.sfxVolume;
  settings.muted = audioState.muted;
  save(SETTINGS_KEY, settings);
}

async function ensureManifest() {
  if (manifestData) return manifestData;
  if (manifestPromise) return manifestPromise;
  if (typeof fetch !== 'function') {
    manifestData = { sfx: {}, bgm: {} };
    return manifestData;
  }

  manifestPromise = (async () => {
    try {
      const res = await fetch(MANIFEST_URL);
      if (!res.ok) {
        manifestData = { sfx: {}, bgm: {} };
        return manifestData;
      }
      const parsed = await res.json();
      manifestData = {
        sfx: parsed && typeof parsed.sfx === 'object' && parsed.sfx ? parsed.sfx : {},
        bgm: parsed && typeof parsed.bgm === 'object' && parsed.bgm ? parsed.bgm : {},
      };
    } catch {
      manifestData = { sfx: {}, bgm: {} };
    }
    return manifestData;
  })();

  return manifestPromise;
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playSynthTone(notes, volume) {
  const ctx = getAudioContext();
  if (!ctx || volume <= 0) return;

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.min(0.28, volume * 0.25), now);
  master.connect(ctx.destination);

  let offset = 0;
  for (const step of notes) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const dur = step.dur ?? 0.08;
    const freq = step.freq ?? 440;
    const type = step.type ?? 'triangle';

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + offset);
    if (step.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, step.endFreq), now + offset + dur);
    }

    env.gain.setValueAtTime(0.001, now + offset);
    env.gain.linearRampToValueAtTime(1, now + offset + Math.min(0.015, dur * 0.3));
    env.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

    osc.connect(env);
    env.connect(master);

    osc.start(now + offset);
    osc.stop(now + offset + dur + 0.01);
    offset += step.gap ?? dur * 0.85;
  }
}

function playBgmStepNote(ctx, freq, wave, gainPeak, durSec) {
  if (!ctx || !freq || freq <= 0 || gainPeak <= 0.0005) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = wave;
  osc.frequency.setValueAtTime(freq, now);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(wave === 'sawtooth' ? 920 : 1850, now);

  env.gain.setValueAtTime(0.0005, now);
  env.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.025, durSec * 0.25));
  env.gain.exponentialRampToValueAtTime(0.0005, now + durSec);

  osc.connect(filter);
  filter.connect(env);
  env.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durSec + 0.02);
}

function stopSynthBgm() {
  if (synthBgmTimer !== null) {
    clearInterval(synthBgmTimer);
    synthBgmTimer = null;
  }
  synthBgmTrackId = null;
}

function startSynthBgm(trackName) {
  stopSynthBgm();
  if (!unlocked || !trackName) return;
  const vol = effectiveVolume(audioState, 'bgm');
  if (vol <= 0) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const track = resolveBgmTrack(trackName, currentZoneId);
  synthBgmTrackId = track.id;
  synthBgmStep = 0;

  const tick = () => {
    const liveVol = effectiveVolume(audioState, 'bgm');
    if (!unlocked || liveVol <= 0 || !currentBgmName) {
      stopSynthBgm();
      return;
    }
    const c = getAudioContext();
    if (!c || c.state !== 'running') return;

    const idx = synthBgmStep % track.melody.length;
    const melFreq = track.melody[idx] || 0;
    const bassFreq = track.bass[idx % track.bass.length] || 0;
    const noteDur = Math.max(0.11, track.stepSec * 0.92);

    // Soft, non-fatiguing background gain
    const melGain = Math.min(0.085, liveVol * 0.085);
    const bassGain = Math.min(0.055, liveVol * 0.055);
    if (melFreq > 0) playBgmStepNote(c, melFreq, track.wave, melGain, noteDur);
    if (bassFreq > 0) playBgmStepNote(c, bassFreq, track.bassWave, bassGain, noteDur * 1.15);

    synthBgmStep = (synthBgmStep + 1) % track.melody.length;
  };

  tick();
  synthBgmTimer = setInterval(tick, Math.max(120, Math.round(track.stepSec * 1000)));
}

function buildFadeCurve(direction, peakGain, steps = 16) {
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const progress = steps <= 1 ? 1 : i / (steps - 1);
    const gains = computeCrossfadeGains(progress, peakGain);
    curve[i] = direction === 'in' ? gains.fadeIn : gains.fadeOut;
  }
  return curve;
}

function disposeRealBgmEntry(entry) {
  if (!entry) return;
  if (entry.stopTimer !== null) {
    clearTimeout(entry.stopTimer);
    entry.stopTimer = null;
  }
  fadingOutRealBgms.delete(entry);
  try {
    entry.source.onended = null;
    entry.source.stop();
  } catch {
    // Source may have already ended.
  }
  try {
    entry.source.disconnect();
    entry.gainNode.disconnect();
  } catch {
    // Ignore disconnect errors.
  }
}

function fadeOutRealBgm(entry, durationSec = 0.25) {
  if (!entry) return;
  if (activeRealBgm === entry) {
    activeRealBgm = null;
  }
  if (entry.stopTimer !== null) {
    clearTimeout(entry.stopTimer);
    entry.stopTimer = null;
  }

  const ctx = getAudioContext();
  const fadeSec = Math.max(0, Number(durationSec) || 0);
  if (!ctx || fadeSec <= 0.01) {
    disposeRealBgmEntry(entry);
    return;
  }

  fadingOutRealBgms.add(entry);
  const now = ctx.currentTime;
  const startGain = clampVolume(entry.gainNode.gain.value);
  try {
    entry.gainNode.gain.cancelScheduledValues(now);
    if (startGain > 0.0005) {
      entry.gainNode.gain.setValueCurveAtTime(buildFadeCurve('out', startGain), now, fadeSec);
    } else {
      entry.gainNode.gain.setValueAtTime(0, now);
    }
  } catch {
    try {
      entry.gainNode.gain.setValueAtTime(startGain, now);
      entry.gainNode.gain.linearRampToValueAtTime(0, now + fadeSec);
    } catch {
      // Ignore WebAudio scheduling fallback errors.
    }
  }

  entry.stopTimer = setTimeout(() => {
    disposeRealBgmEntry(entry);
  }, Math.ceil(fadeSec * 1000) + 90);
}

function stopAllBgm(fadeSec = 0.25) {
  stopSynthBgm();
  if (activeRealBgm) {
    fadeOutRealBgm(activeRealBgm, fadeSec);
  }
  if (fadeSec <= 0.01) {
    for (const entry of Array.from(fadingOutRealBgms)) {
      disposeRealBgmEntry(entry);
    }
  }
}

async function loadRealBgmBuffer(fileName) {
  if (!fileName) return null;
  if (realBgmBuffers.has(fileName)) return realBgmBuffers.get(fileName);
  if (realBgmStatus.get(fileName) === 'missing') return null;
  if (realBgmInFlight.has(fileName)) return realBgmInFlight.get(fileName);
  if (typeof fetch !== 'function') {
    realBgmStatus.set(fileName, 'missing');
    return null;
  }

  const ctx = getAudioContext();
  if (!ctx || typeof ctx.decodeAudioData !== 'function') {
    return null;
  }

  const promise = (async () => {
    try {
      const url = new URL(fileName, AUDIO_BASE_URL).href;
      const res = await fetch(url);
      if (!res.ok) {
        realBgmStatus.set(fileName, 'missing');
        return null;
      }
      const arrayBuf = await res.arrayBuffer();
      if (!arrayBuf || arrayBuf.byteLength === 0) {
        realBgmStatus.set(fileName, 'missing');
        return null;
      }
      const decoded = await ctx.decodeAudioData(arrayBuf);
      if (!decoded) {
        realBgmStatus.set(fileName, 'missing');
        return null;
      }
      realBgmBuffers.set(fileName, decoded);
      realBgmStatus.set(fileName, 'ok');
      return decoded;
    } catch {
      realBgmStatus.set(fileName, 'missing');
      return null;
    } finally {
      realBgmInFlight.delete(fileName);
    }
  })();

  realBgmInFlight.set(fileName, promise);
  return promise;
}

function startRealBgmBuffer(name, fileName, buffer, targetVol, { fadeInSec, fadeOutSec }) {
  const ctx = getAudioContext();
  if (!ctx || !buffer) return false;

  stopSynthBgm();
  const prev = activeRealBgm;

  const source = ctx.createBufferSource();
  const gainNode = ctx.createGain();
  const loop = isLoopingBgmTrack(name);
  source.buffer = buffer;
  source.loop = loop;
  source.connect(gainNode);
  gainNode.connect(ctx.destination);

  const now = ctx.currentTime;
  const vol = clampVolume(targetVol);
  const inSec = Math.max(0, Number(fadeInSec) || 0);

  if (inSec > 0.01 && vol > 0.0005) {
    try {
      gainNode.gain.setValueCurveAtTime(buildFadeCurve('in', vol), now, inSec);
    } catch {
      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(vol, now + inSec);
    }
  } else {
    gainNode.gain.setValueAtTime(vol, now);
  }

  if (prev) {
    fadeOutRealBgm(prev, fadeOutSec);
  }

  const entry = {
    name,
    fileName,
    source,
    gainNode,
    loop,
    stopTimer: null,
  };
  activeRealBgm = entry;

  source.onended = () => {
    if (activeRealBgm === entry) {
      activeRealBgm = null;
    }
    fadingOutRealBgms.delete(entry);
    try {
      source.disconnect();
      gainNode.disconnect();
    } catch {
      // Ignore cleanup errors.
    }
  };

  source.start(now);
  return true;
}

function playAudioFile(fileName, volume, { loop = false } = {}) {
  if (typeof Audio === 'undefined' || !fileName) return null;
  try {
    const src = new URL(fileName, AUDIO_BASE_URL).href;
    const el = new Audio(src);
    el.loop = loop;
    el.volume = clampVolume(volume);
    el.addEventListener('error', () => {
      // Silently ignore missing or undecodable audio files.
    });
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }
    return el;
  } catch {
    return null;
  }
}

async function startBgmIfReady(name) {
  const reqId = ++bgmRequestSeq;
  const vol = effectiveVolume(audioState, 'bgm');
  if (!unlocked || !name) {
    stopAllBgm(0.2);
    return;
  }
  const looping = isLoopingBgmTrack(name);
  if (looping && vol <= 0) {
    stopAllBgm(0.2);
    return;
  }

  const manifest = await ensureManifest();
  if (reqId !== bgmRequestSeq || currentBgmName !== name) return;

  const fileName = resolveRealBgmFilename(name, manifest.bgm);
  if (fileName && vol > 0) {
    const buffer = await loadRealBgmBuffer(fileName);
    if (reqId !== bgmRequestSeq || currentBgmName !== name) return;
    const liveVol = effectiveVolume(audioState, 'bgm');
    if (buffer && liveVol > 0) {
      const hasPrev = Boolean(activeRealBgm);
      const crossfadeSec = BGM_CROSSFADE_MS / 1000;
      const fadeInSec = looping ? (hasPrev ? crossfadeSec : 0.35) : 0.06;
      const fadeOutSec = looping ? crossfadeSec : 0.4;
      const started = startRealBgmBuffer(name, fileName, buffer, liveVol, {
        fadeInSec,
        fadeOutSec,
      });
      if (started) return;
    }
  }

  // Per-track fallback to existing WebAudio synth when MP3 is missing or fails to decode
  if (name === 'victory') {
    stopAllBgm(0.25);
    sfx('win');
    return;
  }

  if (activeRealBgm) {
    fadeOutRealBgm(activeRealBgm, BGM_CROSSFADE_MS / 1000);
  }
  startSynthBgm(name);
}

export function unlock() {
  unlocked = true;
  getAudioContext();
  ensureManifest().then(() => {
    if (currentBgmName && !activeRealBgm && synthBgmTimer === null) {
      startBgmIfReady(currentBgmName);
    }
  });
  return true;
}

export function isUnlocked() {
  return unlocked;
}

export function sfx(name) {
  const vol = effectiveVolume(audioState, 'sfx');
  if (!unlocked || !name || vol <= 0) return;

  const playFromManifest = (manifest) => {
    const fileName = manifest.sfx?.[name];
    if (typeof fileName === 'string' && fileName.trim()) {
      const el = playAudioFile(fileName.trim(), vol, { loop: false });
      if (el) return;
    }
    const preset = SYNTH_SFX_PRESETS[name] || SYNTH_SFX_PRESETS.click;
    playSynthTone(preset, vol);
  };

  if (manifestData) {
    playFromManifest(manifestData);
  } else {
    ensureManifest().then(playFromManifest);
  }
}

export function bgm(name) {
  if (!name) {
    currentBgmName = null;
    bgmRequestSeq += 1;
    stopAllBgm(0.25);
    return;
  }
  const looping = isLoopingBgmTrack(name);
  const desiredTrack = resolveBgmTrack(name, currentZoneId).id;
  if (
    looping &&
    currentBgmName === name &&
    ((activeRealBgm && activeRealBgm.name === name) || synthBgmTrackId === desiredTrack)
  ) {
    return;
  }
  currentBgmName = name;
  if (unlocked) {
    startBgmIfReady(name);
  }
}

export function setZone(zoneId) {
  const next = ['village', 'market', 'library'].includes(String(zoneId || '').trim().toLowerCase())
    ? String(zoneId).trim().toLowerCase()
    : 'village';
  if (next === currentZoneId) return;
  currentZoneId = next;
  if (unlocked && currentBgmName && !activeRealBgm && isLoopingBgmTrack(currentBgmName)) {
    startBgmIfReady(currentBgmName);
  }
}

function syncBgmOutput() {
  const vol = effectiveVolume(audioState, 'bgm');
  const ctx = audioCtx;
  if (activeRealBgm && ctx) {
    const now = ctx.currentTime;
    try {
      activeRealBgm.gainNode.gain.cancelScheduledValues(now);
      activeRealBgm.gainNode.gain.setTargetAtTime(vol, now, 0.03);
    } catch {
      try {
        activeRealBgm.gainNode.gain.setValueAtTime(vol, now);
      } catch {
        // Ignore gain update errors.
      }
    }
  }
  if (vol <= 0) {
    stopSynthBgm();
  } else if (
    unlocked &&
    currentBgmName &&
    !activeRealBgm &&
    synthBgmTimer === null &&
    isLoopingBgmTrack(currentBgmName)
  ) {
    startBgmIfReady(currentBgmName);
  }
}

export function getBgmState() {
  return {
    current: currentBgmName,
    mode: activeRealBgm ? 'file' : synthBgmTimer !== null ? 'synth' : 'idle',
    file: activeRealBgm ? activeRealBgm.fileName : null,
    zone: currentZoneId,
  };
}

export function setVolume(channel, value) {
  if (channel !== 'bgm' && channel !== 'sfx') return;
  const clamped = clampVolume(value);
  if (channel === 'bgm') {
    audioState = { ...audioState, bgmVolume: clamped };
  } else {
    audioState = { ...audioState, sfxVolume: clamped };
  }
  if (clamped > 0 && audioState.muted) {
    audioState = { ...audioState, muted: false };
  }
  persistSettings();
  if (channel === 'bgm') {
    syncBgmOutput();
  }
}

export function getVolume(channel) {
  if (channel === 'bgm') return audioState.bgmVolume;
  if (channel === 'sfx') return audioState.sfxVolume;
  return 0;
}

export function setMuted(muted) {
  audioState = { ...audioState, muted: Boolean(muted) };
  persistSettings();
  syncBgmOutput();
  return audioState.muted;
}

export function isMuted() {
  return Boolean(audioState.muted);
}

export function getSettings() {
  return { ...audioState };
}

export function applyProfileSettings(profileAudio) {
  audioState = normalizeAudioSettings(profileAudio);
  persistSettings();
  syncBgmOutput();
  return getSettings();
}

export const audio = {
  unlock,
  isUnlocked,
  sfx,
  bgm,
  setZone,
  setVolume,
  getVolume,
  setMuted,
  isMuted,
  getSettings,
  getBgmState,
  applyProfileSettings,
};

export default audio;
