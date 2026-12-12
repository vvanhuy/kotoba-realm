// Pure WebAudio synth definitions, zone BGM tracks, SFX presets, and audio settings normalization.
// Zero DOM or WebAudio imports so Node tests run directly.

export const DEFAULT_AUDIO_SETTINGS = Object.freeze({
  bgmVolume: 0.4,
  sfxVolume: 0.7,
  muted: false,
});

export const BGM_CROSSFADE_MS = 1000;

export const REAL_BGM_FILES = Object.freeze({
  village: 'village.mp3',
  battle: 'battle.mp3',
  boss: 'boss.mp3',
  victory: 'victory.mp3',
});

export function isLoopingBgmTrack(trackName) {
  const mode = String(trackName || '').trim().toLowerCase();
  return mode !== 'victory';
}

export function resolveRealBgmFilename(trackName, manifestBgm = {}) {
  const mode = String(trackName || '').trim().toLowerCase();
  if (!mode) return null;
  if (manifestBgm && typeof manifestBgm === 'object') {
    const custom = manifestBgm[mode];
    if (typeof custom === 'string' && custom.trim()) {
      return custom.trim();
    }
  }
  return REAL_BGM_FILES[mode] || null;
}

export function computeCrossfadeGains(progress, targetVolume = 1) {
  const t = clamp01(progress, 0);
  const vol = clamp01(targetVolume, 0);
  const angle = t * (Math.PI * 0.5);
  return {
    fadeOut: Number((Math.cos(angle) * vol).toFixed(6)),
    fadeIn: Number((Math.sin(angle) * vol).toFixed(6)),
  };
}

function clamp01(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(1, Math.max(0, num));
}

export function normalizeAudioSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
  return {
    bgmVolume:
      typeof raw.bgmVolume === 'number'
        ? clamp01(raw.bgmVolume, DEFAULT_AUDIO_SETTINGS.bgmVolume)
        : DEFAULT_AUDIO_SETTINGS.bgmVolume,
    sfxVolume:
      typeof raw.sfxVolume === 'number'
        ? clamp01(raw.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume)
        : DEFAULT_AUDIO_SETTINGS.sfxVolume,
    muted: Boolean(raw.muted),
  };
}

export function effectiveVolume(settings, channel) {
  const norm = normalizeAudioSettings(settings);
  if (norm.muted) return 0;
  if (channel === 'bgm') return norm.bgmVolume;
  if (channel === 'sfx') return norm.sfxVolume;
  return 0;
}

// Note frequency table (Hz) for clean JRPG chiptune/music-box melodies (0 = rest)
const N = Object.freeze({
  R: 0,
  A2: 110.0,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  Fs3: 185.0,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  Cs4: 277.18,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880.0,
});

function makeTrack(spec) {
  return Object.freeze({
    ...spec,
    stepSec: Number((60 / spec.bpm / 2).toFixed(4)),
    melody: Object.freeze(spec.melody),
    bass: Object.freeze(spec.bass),
  });
}

// Gentle looping oscillator melodies: distinct musical key & mood for each zone and battle state
export const BGM_TRACKS = Object.freeze({
  'village:village': makeTrack({
    id: 'village:village',
    key: 'C-major',
    bpm: 98,
    wave: 'triangle',
    bassWave: 'sine',
    melody: [
      N.E4, N.G4, N.C5, N.B4, N.A4, N.G4, N.E4, N.R,
      N.F4, N.A4, N.C5, N.A4, N.G4, N.E4, N.D4, N.R,
    ],
    bass: [
      N.C3, N.R, N.G3, N.R, N.A2, N.R, N.E3, N.R,
      N.F3, N.R, N.C3, N.R, N.G3, N.R, N.G3, N.R,
    ],
  }),
  'village:market': makeTrack({
    id: 'village:market',
    key: 'G-major',
    bpm: 114,
    wave: 'triangle',
    bassWave: 'triangle',
    melody: [
      N.G4, N.B4, N.D5, N.E5, N.D5, N.B4, N.A4, N.G4,
      N.A4, N.C5, N.E5, N.D5, N.B4, N.A4, N.G4, N.R,
    ],
    bass: [
      N.G3, N.R, N.D3, N.R, N.E3, N.R, N.B2, N.R,
      N.C3, N.R, N.G3, N.R, N.D3, N.R, N.G3, N.R,
    ],
  }),
  'village:library': makeTrack({
    id: 'village:library',
    key: 'A-minor',
    bpm: 86,
    wave: 'sine',
    bassWave: 'sine',
    melody: [
      N.A4, N.C5, N.E5, N.R, N.G5, N.Fs5, N.E5, N.R,
      N.D5, N.C5, N.B4, N.E5, N.C5, N.A4, N.A4, N.R,
    ],
    bass: [
      N.A2, N.R, N.E3, N.R, N.C3, N.R, N.G3, N.R,
      N.D3, N.R, N.E3, N.R, N.A2, N.R, N.E3, N.R,
    ],
  }),
  'battle:village': makeTrack({
    id: 'battle:village',
    key: 'E-minor',
    bpm: 132,
    wave: 'triangle',
    bassWave: 'sawtooth',
    melody: [
      N.E4, N.G4, N.B4, N.E5, N.D5, N.B4, N.A4, N.G4,
      N.Fs4, N.A4, N.B4, N.D5, N.B4, N.A4, N.G4, N.E4,
    ],
    bass: [
      N.E3, N.E3, N.G3, N.E3, N.C3, N.C3, N.D3, N.C3,
      N.B2, N.B2, N.D3, N.B2, N.E3, N.G3, N.B2, N.E3,
    ],
  }),
  'battle:market': makeTrack({
    id: 'battle:market',
    key: 'D-minor',
    bpm: 138,
    wave: 'triangle',
    bassWave: 'sawtooth',
    melody: [
      N.D4, N.F4, N.A4, N.D5, N.C5, N.A4, N.Bb4, N.A4,
      N.G4, N.A4, N.C5, N.E5, N.D5, N.C5, N.A4, N.D4,
    ],
    bass: [
      N.D3, N.D3, N.F3, N.D3, N.Bb3, N.A3, N.G3, N.F3,
      N.C3, N.C3, N.E3, N.C3, N.A2, N.A2, N.D3, N.D3,
    ],
  }),
  'battle:library': makeTrack({
    id: 'battle:library',
    key: 'Fs-minor',
    bpm: 128,
    wave: 'triangle',
    bassWave: 'triangle',
    melody: [
      N.Fs4, N.A4, N.Cs5, N.Fs5, N.E5, N.Cs5, N.B4, N.A4,
      N.B4, N.Cs5, N.E5, N.Fs5, N.E5, N.Cs5, N.A4, N.Fs4,
    ],
    bass: [
      N.Fs3, N.R, N.Cs4, N.Fs3, N.D3, N.R, N.A3, N.D3,
      N.E3, N.R, N.B3, N.E3, N.Cs4, N.B3, N.A3, N.Fs3,
    ],
  }),
  boss: makeTrack({
    id: 'boss',
    key: 'C-minor-boss',
    bpm: 146,
    wave: 'sawtooth',
    bassWave: 'sawtooth',
    melody: [
      N.C5, N.R, N.Bb4, N.G4, N.F4, N.G4, N.Bb4, N.C5,
      N.D5, N.C5, N.Bb4, N.G4, N.F4, N.E4, N.G4, N.C5,
    ],
    bass: [
      N.C3, N.C3, N.G3, N.C3, N.F3, N.F3, N.G3, N.F3,
      N.Bb3, N.A3, N.G3, N.F3, N.G3, N.G3, N.C3, N.C3,
    ],
  }),
});

export function resolveBgmTrack(trackName, zoneId = 'village') {
  const mode = String(trackName || '').trim().toLowerCase();
  const zone = ['village', 'market', 'library'].includes(String(zoneId || '').trim().toLowerCase())
    ? String(zoneId).trim().toLowerCase()
    : 'village';
  if (mode === 'boss') return BGM_TRACKS.boss;
  if (mode === 'battle') return BGM_TRACKS[`battle:${zone}`] || BGM_TRACKS['battle:village'];
  return BGM_TRACKS[`village:${zone}`] || BGM_TRACKS['village:village'];
}

export const SYNTH_SFX_PRESETS = Object.freeze({
  click: [{ freq: 620, endFreq: 740, dur: 0.045, type: 'sine' }],
  hit: [
    { freq: 340, endFreq: 520, dur: 0.065, type: 'triangle' },
    { freq: 520, endFreq: 660, dur: 0.08, type: 'triangle' },
  ],
  crit: [
    { freq: 523.25, dur: 0.055, type: 'triangle' },
    { freq: 659.25, dur: 0.055, type: 'triangle' },
    { freq: 783.99, dur: 0.06, type: 'triangle' },
    { freq: 1046.5, endFreq: 1174.66, dur: 0.16, type: 'sine' },
  ],
  weak: [
    { freq: 587.33, dur: 0.06, type: 'square' },
    { freq: 880, dur: 0.12, type: 'triangle' },
  ],
  counter: [{ freq: 220, endFreq: 110, dur: 0.14, type: 'sawtooth' }],
  dodge: [
    { freq: 520, endFreq: 880, dur: 0.075, type: 'sine' },
    { freq: 820, endFreq: 1120, dur: 0.095, type: 'triangle' },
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
    { freq: 1046.5, dur: 0.24, type: 'triangle' },
  ],
  runeEquip: [
    { freq: 587.33, dur: 0.06, type: 'sine' },
    { freq: 880, dur: 0.07, type: 'triangle' },
    { freq: 1174.66, dur: 0.14, type: 'sine' },
  ],
  bossPhase: [
    { freq: 196, endFreq: 146.83, dur: 0.16, type: 'sawtooth' },
    { freq: 293.66, endFreq: 440, dur: 0.2, type: 'triangle' },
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
});
