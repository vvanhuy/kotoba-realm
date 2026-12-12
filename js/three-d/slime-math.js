// Pure math for the code-built jelly slime (no DOM / Three.js). Original design.
import { ARENA_CONFIG } from './arena-math.js';

export const SLIME_HEIGHT_M = 1.0; // natural height of the rig at scale 1
export const SLIME_VILLAGE_SCALE = 0.62; // village slimes are smaller than battle ones

export const SLIME_VARIANTS = {
  village: { id: 'village', body: '#2ec4b6', rim: '#d9fff9', glow: '#aaf5ea', blush: '#ff9fb2', puddle: '#1b8f85' },
  market: { id: 'market', body: '#f2a93b', rim: '#fff0c2', glow: '#ffe2a0', blush: '#ff8f7a', puddle: '#b9741b' },
  library: { id: 'library', body: '#6d4bb5', rim: '#e6d8ff', glow: '#cdb6ff', blush: '#ff9ccf', puddle: '#43298a' },
};

const MONSTER_TO_VARIANT = {
  slime: 'village',
  market_slime: 'market',
  ink_slime: 'library',
};
const ZONE_TO_VARIANT = { village: 'village', market: 'market', library: 'library' };

export function slimeVariantForMonster(monsterId) {
  return SLIME_VARIANTS[MONSTER_TO_VARIANT[monsterId] || 'village'];
}

export function slimeVariantForZone(zoneId) {
  return SLIME_VARIANTS[ZONE_TO_VARIANT[zoneId] || 'village'];
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);

function volumeScale(sy) {
  // Keep volume roughly constant: x/z stretch inversely with y.
  const sxz = 1 / Math.sqrt(Math.max(0.2, sy));
  return { scaleX: sxz, scaleY: sy, scaleZ: sxz };
}

/** Idle breathing squash & stretch (period 1.8s). */
export function sampleSlimeIdle(elapsedSec = 0, phase = 0) {
  const t = finite(elapsedSec) + finite(phase);
  const wave = Math.sin((t * Math.PI * 2) / 1.8);
  const sy = 1 - wave * 0.07;
  return { ...volumeScale(sy), offsetY: Math.max(0, wave) * 0.02 };
}

/** Damped jelly wobble: returns signed deformation (+ = tall/thin) at tSec after impact. */
export function sampleSlimeWobble(tSec = 0, { amp = 0.24, freqHz = 4.2, decay = 3.4 } = {}) {
  const t = Math.max(0, finite(tSec));
  return amp * Math.exp(-decay * t) * Math.cos(2 * Math.PI * freqHz * t);
}

/** Letter-glow flash envelope after a hit (1 → 0). */
export function slimeLetterFlash(progress) {
  const p = clamp01(progress);
  return p <= 0 || p >= 1 ? 0 : Math.pow(1 - p, 1.6);
}

/** Deterministic blink amount (0 open … 1 closed). */
export function sampleSlimeBlink(elapsedSec = 0, seed = 0) {
  const t = finite(elapsedSec);
  const s = finite(seed);
  // Pseudo-random interval of 2.2..4.6s per blink slot.
  const interval = (slot) => 2.2 + (Math.abs(Math.sin((slot + 1) * 12.9898 + s * 78.233) * 43758.5453) % 1) * 2.4;
  let start = 0;
  for (let slot = 0; slot < 4096; slot += 1) {
    const next = start + interval(slot);
    if (t < next) {
      const local = t - (next - 0.16);
      if (local < 0) return 0;
      return Math.sin((local / 0.16) * Math.PI);
    }
    start = next;
  }
  return 0;
}

const NEUTRAL = {
  offsetX: 0,
  offsetY: 0,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  opacity: 1,
  flash: 0,
  letterFlash: 0,
  puddle: 0,
  letterSpeed: 1,
};

/**
 * Full pose for a battle animation.
 * name: 'idle' | 'hit' | 'attack' | 'die' | 'windup'; progress 0..1; idleElapsed seconds.
 */
export function sampleSlimePose(name, progress = 0, idleElapsed = 0, { hitDurationSec = ARENA_CONFIG.monsterAnim.hitDurationSec } = {}) {
  const p = clamp01(progress);
  if (name === 'hit') {
    if (p <= 0 || p >= 1) return { ...NEUTRAL, ...sampleSlimeIdle(idleElapsed) };
    const w = sampleSlimeWobble(p * hitDurationSec * 1.6);
    const recoil = Math.sin(Math.min(1, p * 2.5) * Math.PI) * 0.12 * (1 - p);
    return {
      ...NEUTRAL,
      ...volumeScale(1 + w),
      offsetX: recoil,
      flash: p < 0.5 ? 1 - p / 0.5 : 0,
      letterFlash: slimeLetterFlash(p),
      letterSpeed: 1 + (1 - p) * 4,
    };
  }
  if (name === 'attack') {
    if (p <= 0 || p >= 1) return { ...NEUTRAL, ...sampleSlimeIdle(idleElapsed) };
    const lunge = ARENA_CONFIG.monsterAnim.attackLungeX;
    let sy = 1;
    let offsetY = 0;
    let offsetX = 0;
    if (p < 0.25) {
      const u = p / 0.25; // crouch
      sy = 1 - 0.3 * Math.sin(u * Math.PI * 0.5);
      offsetX = u * 0.12;
    } else if (p < 0.55) {
      const u = (p - 0.25) / 0.3; // bounce up toward hero
      sy = 0.7 + 0.5 * Math.sin(Math.min(1, u * 2) * Math.PI * 0.5);
      offsetY = Math.sin(u * Math.PI) * 0.55;
      offsetX = 0.12 + (lunge - 0.12) * u;
    } else if (p < 0.7) {
      const u = (p - 0.55) / 0.15; // slam down
      sy = 1.2 - 0.62 * Math.sin(u * Math.PI * 0.5);
      offsetX = lunge;
    } else {
      const u = (p - 0.7) / 0.3; // recover with a small wobble
      const w = sampleSlimeWobble(u * 0.5, { amp: 0.18, decay: 4 });
      sy = 0.58 + (1 - 0.58) * (u * u * (3 - 2 * u)) + w * (1 - u);
      offsetX = lunge * (1 - u * u * (3 - 2 * u));
    }
    return { ...NEUTRAL, ...volumeScale(sy), offsetY, offsetX, letterSpeed: 3 };
  }
  if (name === 'windup') {
    const ramp = Math.min(1, p / 0.16);
    const tremble = Math.sin(p * Math.PI * 22) * 0.025 * ramp;
    return {
      ...NEUTRAL,
      ...volumeScale(1 - 0.16 * ramp + tremble),
      flash: (0.06 + 0.14 * p) * ramp,
      letterSpeed: 1 + 3 * ramp,
    };
  }
  if (name === 'die') {
    // 0..0.55 melt into a puddle, 0.55..1 fade away.
    const melt = clamp01(p / 0.55);
    const eased = melt * melt * (3 - 2 * melt);
    const sy = 1 - 0.88 * eased;
    const wide = 1 + 0.75 * eased;
    const fade = p <= 0.55 ? 1 : 1 - clamp01((p - 0.55) / 0.45);
    return {
      ...NEUTRAL,
      scaleX: wide,
      scaleY: Math.max(0.06, sy),
      scaleZ: wide,
      opacity: fade,
      flash: p < 0.2 ? 1 - p / 0.2 : 0,
      letterFlash: p < 0.3 ? 1 : 0,
      puddle: eased * fade,
      letterSpeed: 1 - 0.8 * eased,
    };
  }
  return { ...NEUTRAL, ...sampleSlimeIdle(idleElapsed) };
}
