// Two-channel audio manager (BGM / SFX) with user-gesture unlock, persisted volume,
// silent missing-file handling, and Web Audio synth fallback for SFX.

import { STORAGE_PREFIX } from './config.js';
import { load, save } from './storage.js';

const SETTINGS_KEY = `${STORAGE_PREFIX}settings`;
const AUDIO_BASE_URL = new URL('../../assets/audio/', import.meta.url);
const MANIFEST_URL = new URL('./manifest.json', AUDIO_BASE_URL).href;

const DEFAULT_VOLUMES = {
  bgm: 0.4,
  sfx: 0.7,
};

let unlocked = false;
let manifestPromise = null;
let manifestData = null;
let audioCtx = null;

let currentBgmName = null;
let currentBgmEl = null;

function clampVolume(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(1, Math.max(0, num));
}

function loadSettings() {
  const raw = load(SETTINGS_KEY, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
}

function readPersistedVolumes() {
  const settings = loadSettings();
  const bgm =
    typeof settings.bgmVolume === 'number'
      ? clampVolume(settings.bgmVolume)
      : DEFAULT_VOLUMES.bgm;
  const sfx =
    typeof settings.sfxVolume === 'number'
      ? clampVolume(settings.sfxVolume)
      : DEFAULT_VOLUMES.sfx;
  return { bgm, sfx };
}

const volumes = readPersistedVolumes();

function persistVolumes() {
  const settings = loadSettings();
  settings.bgmVolume = volumes.bgm;
  settings.sfxVolume = volumes.sfx;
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

const SYNTH_PRESETS = {
  click: [{ freq: 620, endFreq: 740, dur: 0.045, type: 'sine' }],
  hit: [
    { freq: 360, endFreq: 540, dur: 0.07, type: 'triangle' },
    { freq: 540, endFreq: 680, dur: 0.08, type: 'triangle' },
  ],
  crit: [
    { freq: 523.25, dur: 0.06, type: 'triangle' },
    { freq: 659.25, dur: 0.06, type: 'triangle' },
    { freq: 1046.5, dur: 0.14, type: 'sine' },
  ],
  weak: [
    { freq: 587.33, dur: 0.06, type: 'square' },
    { freq: 880, dur: 0.12, type: 'triangle' },
  ],
  counter: [
    { freq: 220, endFreq: 110, dur: 0.14, type: 'sawtooth' },
  ],
  dodge: [
    { freq: 520, endFreq: 860, dur: 0.08, type: 'sine' },
    { freq: 780, endFreq: 1040, dur: 0.09, type: 'triangle' },
  ],
  heal: [
    { freq: 440, dur: 0.08, type: 'sine' },
    { freq: 554.37, dur: 0.08, type: 'sine' },
    { freq: 659.25, dur: 0.14, type: 'sine' },
  ],
  hint: [
    { freq: 493.88, dur: 0.06, type: 'sine' },
    { freq: 739.99, dur: 0.1, type: 'sine' },
  ],
  levelup: [
    { freq: 523.25, dur: 0.08, type: 'triangle' },
    { freq: 659.25, dur: 0.08, type: 'triangle' },
    { freq: 783.99, dur: 0.08, type: 'triangle' },
    { freq: 1046.5, dur: 0.22, type: 'triangle' },
  ],
  win: [
    { freq: 523.25, dur: 0.09, type: 'triangle' },
    { freq: 659.25, dur: 0.09, type: 'triangle' },
    { freq: 783.99, dur: 0.1, type: 'triangle' },
    { freq: 1046.5, dur: 0.25, type: 'sine' },
  ],
  lose: [
    { freq: 349.23, dur: 0.12, type: 'triangle' },
    { freq: 311.13, dur: 0.12, type: 'triangle' },
    { freq: 261.63, dur: 0.24, type: 'sine' },
  ],
};

function stopBgmElement() {
  if (!currentBgmEl) return;
  try {
    currentBgmEl.pause();
    currentBgmEl.currentTime = 0;
  } catch {
    // Ignore pause errors on uninitialized audio elements.
  }
  currentBgmEl = null;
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
  stopBgmElement();
  if (!unlocked || !name || volumes.bgm <= 0) return;

  const manifest = await ensureManifest();
  // Abort if BGM changed while awaiting manifest.
  if (currentBgmName !== name) return;

  const fileName = manifest.bgm?.[name];
  if (typeof fileName !== 'string' || !fileName.trim()) {
    return;
  }
  currentBgmEl = playAudioFile(fileName.trim(), volumes.bgm, { loop: true });
}

export function unlock() {
  unlocked = true;
  getAudioContext();
  ensureManifest().then(() => {
    if (currentBgmName && !currentBgmEl) {
      startBgmIfReady(currentBgmName);
    }
  });
  return true;
}

export function isUnlocked() {
  return unlocked;
}

export function sfx(name) {
  if (!unlocked || !name || volumes.sfx <= 0) return;

  const playFromManifest = (manifest) => {
    const fileName = manifest.sfx?.[name];
    if (typeof fileName === 'string' && fileName.trim()) {
      const el = playAudioFile(fileName.trim(), volumes.sfx, { loop: false });
      if (el) return;
    }
    const preset = SYNTH_PRESETS[name] || SYNTH_PRESETS.click;
    playSynthTone(preset, volumes.sfx);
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
    stopBgmElement();
    return;
  }
  if (currentBgmName === name && currentBgmEl) {
    return;
  }
  currentBgmName = name;
  if (unlocked) {
    startBgmIfReady(name);
  }
}

export function setVolume(channel, value) {
  if (channel !== 'bgm' && channel !== 'sfx') return;
  const clamped = clampVolume(value);
  volumes[channel] = clamped;
  persistVolumes();

  if (channel === 'bgm') {
    if (clamped <= 0) {
      stopBgmElement();
    } else if (currentBgmEl) {
      currentBgmEl.volume = clamped;
    } else if (unlocked && currentBgmName) {
      startBgmIfReady(currentBgmName);
    }
  }
}

export function getVolume(channel) {
  if (channel === 'bgm') return volumes.bgm;
  if (channel === 'sfx') return volumes.sfx;
  return 0;
}

export const audio = {
  unlock,
  isUnlocked,
  sfx,
  bgm,
  setVolume,
  getVolume,
};

export default audio;
