// Two-channel audio manager (BGM / SFX) with user-gesture unlock, per-profile settings,
// mute toggle, zero-file WebAudio synthesized looping BGM (distinct key per zone), and synth SFX.

import {
  DEFAULT_AUDIO_SETTINGS,
  SYNTH_SFX_PRESETS,
  effectiveVolume,
  normalizeAudioSettings,
  resolveBgmTrack,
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
let currentBgmEl = null;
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

function stopBgmElement() {
  stopSynthBgm();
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
  const vol = effectiveVolume(audioState, 'bgm');
  if (!unlocked || !name || vol <= 0) return;

  const manifest = await ensureManifest();
  // Abort if BGM changed while awaiting manifest.
  if (currentBgmName !== name) return;

  const fileName = manifest.bgm?.[name];
  if (typeof fileName === 'string' && fileName.trim()) {
    currentBgmEl = playAudioFile(fileName.trim(), vol, { loop: true });
    if (currentBgmEl) return;
  }

  // Zero-file WebAudio oscillator BGM fallback (distinct key per zone)
  startSynthBgm(name);
}

export function unlock() {
  unlocked = true;
  getAudioContext();
  ensureManifest().then(() => {
    if (currentBgmName && !currentBgmEl && synthBgmTimer === null) {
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
    stopBgmElement();
    return;
  }
  const desiredTrack = resolveBgmTrack(name, currentZoneId).id;
  if (currentBgmName === name && (currentBgmEl || synthBgmTrackId === desiredTrack)) {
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
  if (unlocked && currentBgmName && !currentBgmEl) {
    startBgmIfReady(currentBgmName);
  }
}

function syncBgmOutput() {
  const vol = effectiveVolume(audioState, 'bgm');
  if (vol <= 0) {
    stopBgmElement();
  } else if (currentBgmEl) {
    currentBgmEl.volume = vol;
  } else if (unlocked && currentBgmName && synthBgmTimer === null) {
    startBgmIfReady(currentBgmName);
  }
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
  applyProfileSettings,
};

export default audio;
