// Pure math, configuration, monster procedural animations, and render-pause state
// for the 3D battle arena (zero DOM or Three.js imports so Node tests run directly).

import {
  clamp01,
  easeInOutCubic,
  easeInOutSine,
  easeOutCubic,
  lerp,
  phaseCurve,
} from './hero-animator.js';

export const MONSTER_ANIM_NAMES = Object.freeze(['hit', 'attack', 'die', 'windup']);
const MONSTER_ANIM_SET = new Set(MONSTER_ANIM_NAMES);

const DEG2RAD = Math.PI / 180;

export const ARENA_CONFIG = {
  clearingRadius: 7.4,
  outerFloorRadius: 28,
  hero: {
    x: -1.5,
    y: 0,
    z: 0.25,
    // VRM 1.0 faces +Z; +90 deg faces monster (+X), -35 deg turns toward camera (+Z) so face is clear.
    facingY: (90 - 35) * DEG2RAD,
    approxHeight: 1.86,
  },
  monster: {
    x: 1.5,
    y: 0,
    z: -0.25,
    // Village slime faces +Z; -90 deg faces hero (-X), +38 deg turns toward camera (+Z).
    facingY: (-90 + 38) * DEG2RAD,
    // Village slime raw height is ~1.42m; 0.72 yields ~1.02m (~0.6x hero visual height).
    slimeRawHeight: 1.42,
    slimeScale: 0.72,
    golemHeight: 1.55,
    bossHeight: 1.95,
  },
  camera: {
    fov: 36,
    near: 0.15,
    far: 90,
    angleDeg: 22,
    distance: 5.65,
    height: 1.48,
    targetX: 0.0,
    targetY: 1.15,
    targetZ: 0.0,
  },
  lights: {
    hemi: {
      skyColor: 0xfff4e0,
      groundColor: 0x4b744d,
      intensity: 0.95,
    },
    // Afternoon sun off to the right-front side (never behind the hero)
    sun: {
      color: 0xffe2b3,
      intensity: 1.25,
      position: { x: 7.5, y: 8.5, z: 5.5 },
    },
    // Soft fill light from camera side so hero's face & front stay bright (no backlighting)
    fill: {
      color: 0xfff7eb,
      intensity: 0.6,
      position: { x: 2.4, y: 2.6, z: 6.2 },
    },
  },
  monsterAnim: {
    hitDurationSec: 0.45,
    hitShakeAmp: 0.22,
    hitKnockbackX: 0.28,
    attackDurationSec: 0.55,
    attackWindupX: 0.22,
    attackLungeX: -0.9,
    attackHopY: 0.26,
    dieDurationSec: 0.7,
    dieEndScale: 0.12,
    dieLiftY: 0.35,
    windupDurationSec: 3.0,
    windupPullX: 0.24,
    windupSquash: 0.12,
    windupLeanZ: -0.12,
  },
  // Perimeter trees surrounding the clearing, keeping front camera sightline clear (z < 3.6)
  trees: [
    [-9.2, -6.2, 1.25],
    [-6.2, -8.8, 1.35],
    [-2.4, -9.6, 1.2],
    [1.8, -9.8, 1.3],
    [5.8, -8.9, 1.2],
    [9.1, -6.5, 1.3],
    [-10.4, -2.0, 1.15],
    [10.4, -2.2, 1.15],
    [-9.8, 2.4, 1.05],
    [9.8, 2.2, 1.05],
    [-12.6, -9.8, 1.5],
    [-0.5, -13.2, 1.55],
    [8.4, -11.4, 1.45],
    [13.0, -8.5, 1.4],
  ],
};

/**
 * Compute JRPG ~22-25 deg side-angled camera position & lookAt target.
 * Placed on the front-right (+X, +Z) so the hero on the left shows their face clearly.
 */
export function computeArenaCamera(config = ARENA_CONFIG) {
  const c = config.camera;
  const rad = (c.angleDeg * Math.PI) / 180;
  const x = c.targetX + Math.sin(rad) * c.distance;
  const z = c.targetZ + Math.cos(rad) * c.distance;
  return {
    fov: c.fov,
    near: c.near,
    far: c.far,
    position: { x, y: c.height, z },
    target: { x: c.targetX, y: c.targetY, z: c.targetZ },
  };
}

/**
 * Subtle idle motion for battle monsters (squish/bob for slime, slow hover/sway for placeholders).
 */
export function sampleMonsterIdle(elapsedSec = 0, monsterId = 'slime') {
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  if (monsterId === 'slime') {
    const wave = Math.sin(t * Math.PI * 1.1);
    return {
      offsetX: 0,
      offsetY: Math.max(0, wave) * 0.08,
      offsetZ: 0,
      rotY: 0,
      rotZ: 0,
      scaleX: 1 + wave * 0.055,
      scaleY: 1 - wave * 0.065,
      scaleZ: 1 + wave * 0.055,
      opacity: 1,
      flash: 0,
    };
  }
  const floatWave = Math.sin(t * Math.PI * 0.85);
  return {
    offsetX: 0,
    offsetY: floatWave * 0.06,
    offsetZ: 0,
    rotY: Math.sin(t * Math.PI * 0.45) * 0.06,
    rotZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    opacity: 1,
    flash: 0,
  };
}

/**
 * Pure procedural sampler for one-shot monster battle animations ('hit' | 'attack' | 'die').
 */
export function sampleMonsterAnim(name, progress) {
  const t = clamp01(progress);
  const m = ARENA_CONFIG.monsterAnim;
  const base = {
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    rotY: 0,
    rotZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    opacity: 1,
    flash: 0,
  };

  if (name === 'hit') {
    if (t <= 0 || t >= 1) return base;
    const decay = 1 - easeOutCubic(t);
    const shake = Math.sin(t * Math.PI * 6) * m.hitShakeAmp * decay;
    const recoil = phaseCurve(t, { attack: 0.22, hold: 0.14, release: 0.64 }) * m.hitKnockbackX;
    const flash = t < 0.5 ? 1 - easeInOutSine(t / 0.5) : 0;
    const squash = phaseCurve(t, { attack: 0.2, hold: 0.1, release: 0.7 }) * 0.12;
    return {
      ...base,
      offsetX: recoil + shake,
      rotZ: -recoil * 0.45,
      scaleX: 1 + squash,
      scaleY: 1 - squash,
      scaleZ: 1 + squash * 0.5,
      flash,
    };
  }

  if (name === 'attack') {
    if (t <= 0 || t >= 1) return base;
    let offsetX = 0;
    let offsetY = 0;
    let rotZ = 0;
    if (t < 0.22) {
      // Brief pullback wind-up away from hero (+X)
      const u = easeOutCubic(t / 0.22);
      offsetX = u * m.attackWindupX;
      rotZ = -u * 0.12;
    } else if (t < 0.5) {
      // Snappy lunge toward hero (-X) with slight hop
      const u = easeOutCubic((t - 0.22) / 0.28);
      offsetX = lerp(m.attackWindupX, m.attackLungeX, u);
      offsetY = Math.sin(u * Math.PI) * m.attackHopY;
      rotZ = lerp(-0.12, 0.2, u);
    } else {
      // Smooth return to resting spot
      const u = easeInOutCubic((t - 0.5) / 0.5);
      offsetX = lerp(m.attackLungeX, 0, u);
      rotZ = lerp(0.2, 0, u);
    }
    return {
      ...base,
      offsetX,
      offsetY,
      rotZ,
    };
  }

  if (name === 'die') {
    const ease = easeInOutSine(t);
    const scale = lerp(1, m.dieEndScale, ease);
    return {
      ...base,
      offsetY: ease * m.dieLiftY,
      rotY: ease * Math.PI * 1.25,
      scaleX: scale,
      scaleY: scale,
      scaleZ: scale,
      opacity: clamp01(1 - ease),
      flash: t < 0.25 ? 1 - t / 0.25 : 0,
    };
  }

  if (name === 'windup') {
    if (t <= 0) return base;
    const ramp = easeOutCubic(Math.min(1, t / 0.16));
    const tense = Math.sin(t * Math.PI * 14) * 0.018 * ramp;
    const squash = m.windupSquash * ramp;
    return {
      ...base,
      offsetX: m.windupPullX * ramp + tense,
      rotZ: m.windupLeanZ * ramp,
      scaleX: 1 + squash,
      scaleY: 1 - squash,
      scaleZ: 1 + squash * 0.6,
      flash: (0.08 + 0.16 * t) * ramp,
    };
  }

  return base;
}

/**
 * Pure stateful controller for monster animations, returning Promises on play().
 */
export function createMonsterAnimController(monsterId = 'slime') {
  let idleElapsed = 0;
  let active = null; // { name, elapsed, duration, resolve }
  let defeated = false;
  let kind = monsterId;

  function setMonsterId(nextId) {
    kind = nextId || 'slime';
    reset();
  }

  function reset() {
    if (active) {
      const prev = active;
      active = null;
      prev.resolve({ name: prev.name, interrupted: true });
    }
    defeated = false;
    idleElapsed = 0;
  }

  function play(name) {
    if (!MONSTER_ANIM_SET.has(name)) {
      return Promise.reject(
        new RangeError(
          `Unknown monster animation "${String(name)}". Expected one of: ${MONSTER_ANIM_NAMES.join(', ')}`,
        ),
      );
    }

    if (active) {
      const prev = active;
      active = null;
      prev.resolve({ name: prev.name, interrupted: true });
    }

    const duration =
      name === 'hit'
        ? ARENA_CONFIG.monsterAnim.hitDurationSec
        : name === 'attack'
          ? ARENA_CONFIG.monsterAnim.attackDurationSec
          : name === 'windup'
            ? ARENA_CONFIG.monsterAnim.windupDurationSec
            : ARENA_CONFIG.monsterAnim.dieDurationSec;

    defeated = false;
    return new Promise((resolve) => {
      active = { name, elapsed: 0, duration, resolve };
    });
  }

  function update(delta) {
    const dt = Number.isFinite(delta) && delta >= 0 ? delta : 0;
    idleElapsed += dt;

    if (active) {
      active.elapsed += dt;
      if (active.elapsed >= active.duration) {
        const finished = active;
        active = null;
        if (finished.name === 'die') {
          defeated = true;
          finished.resolve({ name: finished.name, interrupted: false });
          return sampleMonsterAnim('die', 1);
        }
        finished.resolve({ name: finished.name, interrupted: false });
        return sampleMonsterIdle(idleElapsed, kind);
      }
      const progress = clamp01(active.elapsed / active.duration);
      return sampleMonsterAnim(active.name, progress);
    }

    if (defeated) {
      return sampleMonsterAnim('die', 1);
    }
    return sampleMonsterIdle(idleElapsed, kind);
  }

  return {
    play,
    update,
    reset,
    setMonsterId,
    get current() {
      return active ? active.name : 'idle';
    },
    get isDefeated() {
      return defeated;
    },
  };
}

/**
 * Pure render-loop pause coordinator between the 3D village world and 3D battle arena.
 * Ensures the village rAF loop is paused whenever battle/result overlays are open
 * and resumed once (idempotently) when exiting battle.
 */
export function createRenderPauseState({ pauseWorld, resumeWorld } = {}) {
  let worldPaused = false;
  let arenaActive = false;

  function enterBattle() {
    if (!worldPaused) {
      worldPaused = true;
      if (typeof pauseWorld === 'function') pauseWorld();
    }
    arenaActive = true;
  }

  function enterResult() {
    arenaActive = false;
  }

  function exitBattle() {
    arenaActive = false;
    if (worldPaused) {
      worldPaused = false;
      if (typeof resumeWorld === 'function') resumeWorld();
    }
  }

  function reset() {
    worldPaused = false;
    arenaActive = false;
  }

  return {
    enterBattle,
    enterResult,
    exitBattle,
    reset,
    get worldPaused() {
      return worldPaused;
    },
    get arenaActive() {
      return arenaActive;
    },
  };
}

// --- Battle 3D FX configuration, sequence planner, and pure math helpers ---

export const ARENA_FX_CONFIG = {
  castLaunchDelayMs: 160,
  castLaunchDelayReducedMs: 40,
  counterImpactDelayMs: 240,
  counterImpactDelayReducedMs: 80,
  projectileDurationSec: 0.35,
  projectileDurationReducedSec: 0.15,
  projectileArcHeight: 0.42,
  projectileTrailCount: 5,
  projectileNormalColor: 0x2dd4bf,
  projectileNormalGlow: 0x99f6e4,
  projectileCritColor: 0xfacc15,
  projectileCritGlow: 0xfef08a,
  healDurationSec: 0.55,
  healDurationReducedSec: 0.22,
  healParticleCount: 14,
  healColor: 0x4ade80,
  healGlow: 0xbbf7d0,
  cameraShakeDurationSec: 0.28,
  cameraShakeAmplitude: 0.14,
  floatDurationMs: 900,
  critFlashMs: 240,
  critBannerMs: 760,
  dangerFlashMs: 380,
  dodgeLimitMs: 3000,
  dodgeRingColor: 0xff3b3b,
  dodgeRingGlow: 0xff7b7b,
  dodgeRingStartScale: 1.0,
  dodgeRingEndScale: 0.22,
};

/**
 * Pure turn choreography planner.
 * Accepts either { events, reducedMotion } (from engine.answer) or boolean flags.
 * Returns the ordered array of visual steps to run in 3D mode.
 */
export function buildTurnSequence(outcome = {}) {
  const events = Array.isArray(outcome.events) ? outcome.events : [];
  const reducedMotion = Boolean(outcome.reducedMotion);

  const isHit = events.includes('hit') || outcome.correct === true;
  const isCounter = events.includes('counter') || outcome.correct === false;
  const isCrit = events.includes('crit') || Boolean(outcome.crit);
  const isWeak = events.includes('weak') || Boolean(outcome.weak);
  const isHeal = events.includes('heal') || Boolean(outcome.heal);
  const isWin = events.includes('win') || Boolean(outcome.win);
  const isLose = events.includes('lose') || Boolean(outcome.lose);

  const steps = [];

  if (isHit) {
    steps.push('heroCast');
    steps.push(isCrit ? 'projectileCrit' : 'projectile');
    if (isCrit) {
      if (!reducedMotion) {
        steps.push('critFlash', 'cameraShake');
      }
      steps.push('critBanner');
    }
    steps.push('monsterHit', 'damageText');
    if (isWeak) {
      steps.push('weakText');
    }
    if (isHeal) {
      steps.push('healParticles', 'healText');
    }
    if (isWin) {
      steps.push('monsterDie', 'heroVictory');
    }
    return steps;
  }

  if (isCounter) {
    const hasDodgeSuccess = events.includes('dodge') || outcome.dodged === true;
    const hasDodgeFail =
      !hasDodgeSuccess && (events.includes('dodgeFail') || outcome.dodged === false);

    if (hasDodgeSuccess) {
      steps.push('dodgePrompt', 'monsterAttack', 'heroDodge', 'missText');
      return steps;
    }

    if (hasDodgeFail) {
      steps.push('dodgePrompt');
    }

    steps.push('monsterAttack', 'heroHit');
    if (!reducedMotion) {
      steps.push('dangerFlash');
    }
    steps.push('damageText');
    if (isLose) {
      steps.push('heroDefeat');
    }
  }

  return steps;
}

/**
 * Pure sampler for the shrinking red telegraph ring under the hero during the 3s dodge window.
 * When reducedMotion is true, opacity remains steady (never pulses/flashes).
 */
export function sampleDodgeRing(progress, { reducedMotion = false } = {}) {
  const t = clamp01(progress);
  const outerScale = lerp(
    ARENA_FX_CONFIG.dodgeRingStartScale,
    ARENA_FX_CONFIG.dodgeRingEndScale,
    t,
  );
  const opacity = reducedMotion
    ? 0.85
    : clamp01(0.72 + Math.sin(t * Math.PI * 12) * 0.22 + t * 0.08);
  const haloOpacity = reducedMotion ? 0.3 : clamp01(opacity * 0.42);
  return {
    outerScale,
    opacity,
    haloOpacity,
  };
}

/**
 * Pure 3D parabolic trajectory from start to end with an upward arc.
 */
export function sampleProjectileArc(
  start,
  end,
  progress,
  arcHeight = ARENA_FX_CONFIG.projectileArcHeight,
) {
  const t = clamp01(progress);
  if (t === 0) return { x: start.x, y: start.y, z: start.z };
  if (t === 1) return { x: end.x, y: end.y, z: end.z };
  const arc = Math.sin(t * Math.PI) * arcHeight;
  return {
    x: lerp(start.x, end.x, t),
    y: lerp(start.y, end.y, t) + arc,
    z: lerp(start.z, end.z, t),
  };
}

/**
 * Pure damped camera shake offset in world X/Y.
 */
export function sampleCameraShake(
  elapsedSec,
  durationSec = ARENA_FX_CONFIG.cameraShakeDurationSec,
  amplitude = ARENA_FX_CONFIG.cameraShakeAmplitude,
) {
  if (durationSec <= 0 || elapsedSec < 0 || elapsedSec >= durationSec) {
    return { x: 0, y: 0 };
  }
  const t = clamp01(elapsedSec / durationSec);
  const decay = (1 - t) * (1 - t);
  return {
    x: Math.sin(t * Math.PI * 9) * amplitude * decay,
    y: Math.cos(t * Math.PI * 11) * amplitude * 0.65 * decay,
  };
}

/**
 * Pure spiral rising green heal particle around hero origin.
 */
export function sampleHealParticle(index, total, progress) {
  const t = clamp01(progress);
  const safeTotal = Math.max(1, total);
  const baseAngle = (index / safeTotal) * Math.PI * 2;
  const stagger = (index % 4) * 0.08;
  const localT = clamp01((t - stagger) / Math.max(0.1, 1 - stagger));

  const radius = lerp(0.55, 0.25, localT);
  const angle = baseAngle + localT * Math.PI * 1.6;
  const y = 0.18 + easeOutCubic(localT) * 1.75;
  const opacity = localT <= 0 || localT >= 1 ? 0 : Math.sin(localT * Math.PI);
  const scale = 0.55 + Math.sin(localT * Math.PI) * 0.65;

  return {
    x: Math.cos(angle) * radius,
    y,
    z: Math.sin(angle) * radius,
    opacity,
    scale,
  };
}

/**
 * Convert Three.js Vector3.project(camera) NDC (-1..1) into clamped pixel coordinates
 * inside a container of width x height so floating text never overflows horizontally.
 */
export function ndcToContainerPx(ndcX, ndcY, width, height, padX = 28, padY = 24) {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const rawX = (ndcX * 0.5 + 0.5) * safeW;
  const rawY = (-ndcY * 0.5 + 0.5) * safeH;
  const mx = Math.min(padX, safeW * 0.35);
  const my = Math.min(padY, safeH * 0.35);
  return {
    x: Math.max(mx, Math.min(safeW - mx, rawX)),
    y: Math.max(my, Math.min(safeH - my, rawY)),
  };
}

