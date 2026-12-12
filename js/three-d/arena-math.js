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
    // Positioned further back & slightly left so full slime/golem/boss body sits between hero and enemy HUD,
    // staying completely clear of the bottom-right hero HUD and top-right enemy HUD at 1280x800.
    x: 0.8,
    y: 0,
    z: -2.2,
    // Monster forward is +Z; -46 deg faces hero (-X, +Z) while staying angled toward camera (+Z).
    facingY: (-90 + 44) * DEG2RAD,
    // Village slime raw height is ~1.42m; 0.72 yields ~1.02m (~0.6x hero visual height).
    slimeRawHeight: 1.42,
    slimeScale: 0.72,
    golemHeight: 1.72,
    bossHeight: 2.23,
  },
  camera: {
    fov: 36,
    near: 0.15,
    far: 90,
    angleDeg: 22,
    distance: 6.05,
    height: 1.48,
    targetX: 0.0,
    targetY: 0.94,
    targetZ: 0.0,
  },
  // Portrait camera (375x812, aspect ~0.456): pulls back and widens FOV so hero + full rotated boss1 fit inside frame with clear side margins
  portraitCamera: {
    fov: 58,
    angleDeg: 14,
    distance: 12.4,
    height: 2.1,
    targetX: 0.1,
    targetY: 0.2,
    targetZ: -0.8,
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
 * When aspect < 1.15 (portrait/narrow mobile viewports like 375x812), smoothly pulls back
 * and widens FOV so both hero and monster remain fully inside the viewport clear of HUD panels.
 */
export function computeArenaCamera(config = ARENA_CONFIG, aspect = 16 / 9) {
  const c = config.camera;
  const p = config.portraitCamera || ARENA_CONFIG.portraitCamera;
  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : 16 / 9;
  const portraitBlend = p ? clamp01((1.15 - safeAspect) / (1.15 - 0.456)) : 0;

  const fov = portraitBlend > 0 ? lerp(c.fov, p.fov, portraitBlend) : c.fov;
  const angleDeg = portraitBlend > 0 ? lerp(c.angleDeg, p.angleDeg, portraitBlend) : c.angleDeg;
  const distance = portraitBlend > 0 ? lerp(c.distance, p.distance, portraitBlend) : c.distance;
  const height = portraitBlend > 0 ? lerp(c.height, p.height, portraitBlend) : c.height;
  const targetX = portraitBlend > 0 ? lerp(c.targetX, p.targetX, portraitBlend) : c.targetX;
  const targetY = portraitBlend > 0 ? lerp(c.targetY, p.targetY, portraitBlend) : c.targetY;
  const targetZ = portraitBlend > 0 ? lerp(c.targetZ, p.targetZ, portraitBlend) : c.targetZ;

  const rad = (angleDeg * Math.PI) / 180;
  const x = targetX + Math.sin(rad) * distance;
  const z = targetZ + Math.cos(rad) * distance;
  return {
    fov,
    near: c.near,
    far: c.far,
    position: { x, y: height, z },
    target: { x: targetX, y: targetY, z: targetZ },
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
    get progress() {
      if (!active) return defeated ? 1 : 0;
      return clamp01(active.elapsed / Math.max(0.001, active.duration));
    },
    get idleElapsed() {
      return idleElapsed;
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
  cutInDurationMs: 600,
  cutInReducedMs: 300,
  dangerFlashMs: 380,
  dodgeLimitMs: 3000,
  dodgeRingColor: 0xef4444,
  dodgeRingBorderColor: 0x991b1b,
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
    if (isCrit) {
      steps.push('cutIn');
    }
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
    ? 0.8
    : clamp01(0.78 + Math.sin(t * Math.PI * 10) * 0.1);
  const borderOpacity = reducedMotion ? 0.92 : clamp01(opacity + 0.12);
  return {
    outerScale,
    opacity,
    borderOpacity,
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
 * Pure straight-line arrow trajectory from archer bow to monster (flat, high-speed shot).
 */
export function sampleStraightArrow(start, end, progress) {
  const t = clamp01(progress);
  if (t === 0) return { x: start.x, y: start.y, z: start.z };
  if (t === 1) return { x: end.x, y: end.y, z: end.z };
  return {
    x: lerp(start.x, end.x, t),
    y: lerp(start.y, end.y, t),
    z: lerp(start.z, end.z, t),
  };
}

/**
 * Pure spiral-converging letter offset above the Mage's horizontal open grimoire.
 * Letters rise UPWARD from the glowing open pages (y ~ -0.22 relative to tipMarker) into the spell orb (0, 0, 0).
 */
export function sampleConvergingLetter(index, total, progress) {
  const t = clamp01(progress);
  const safeTotal = Math.max(1, total);
  const baseAngle = (index / safeTotal) * Math.PI * 2;
  const eased = easeInOutCubic(t);
  const radius = lerp(0.24, 0, eased);
  const angle = baseAngle + t * Math.PI * 1.4;
  // Start on the open horizontal page surface below tipMarker and rise smoothly upward into the orb
  const startY = -0.22 + ((index % 3) - 1) * 0.025;
  const lift = lerp(startY, 0, eased);
  const opacity = t >= 1 ? 0 : Math.sin(Math.min(1, t * 1.15) * Math.PI);
  const scale = lerp(0.85, 0.28, t);
  return {
    x: Math.cos(angle) * radius,
    y: lift,
    z: Math.sin(angle) * radius,
    opacity: clamp01(opacity),
    scale,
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

// --- B6: GLB clip resolution, normalized model scaling, and procedural Golem part animation ---

const CLIP_CANDIDATES = {
  idle: ['Idle'],
  attack: ['Weapon', 'Bite_Front', 'Punch'],
  hit: ['HitReact', 'HitRecieve', 'HitReceive'],
  die: ['Death'],
  windup: ['Duck', 'Idle'],
  wave: ['Wave', 'Yes', 'Idle'],
};

/**
 * Pure clip-name resolver for Quaternius GLB monsters (e.g. "CharacterArmature|Idle").
 * Matches by exact suffix after '|' or exact clip name, respecting priority fallbacks.
 */
export function resolveMonsterClipName(clipNames = [], actionName = 'idle') {
  if (!Array.isArray(clipNames) || clipNames.length === 0) return null;
  const candidates = CLIP_CANDIDATES[actionName] || [actionName];

  const normalized = clipNames.map((raw) => {
    const str = String(raw || '');
    const pipeIdx = str.lastIndexOf('|');
    const shortName = pipeIdx >= 0 ? str.slice(pipeIdx + 1) : str;
    return { raw: str, shortLower: shortName.toLowerCase(), fullLower: str.toLowerCase() };
  });

  for (const cand of candidates) {
    const target = String(cand).toLowerCase();
    const exact = normalized.find((c) => c.shortLower === target || c.fullLower === target);
    if (exact) return exact.raw;
  }

  for (const cand of candidates) {
    const target = String(cand).toLowerCase();
    const partial = normalized.find((c) => c.shortLower.includes(target));
    if (partial) return partial.raw;
  }

  return null;
}

export const MODEL_SCALE_BOUNDS = Object.freeze({
  minScale: 0.05,
  maxScale: 20,
});

/**
 * Pure helper computing a uniform scale factor from (rawHeight, targetHeight),
 * clamping out-of-range scales to [minScale, maxScale] and flagging them for warning.
 */
export function computeSafeModelScale(
  rawHeight,
  targetHeight,
  { minScale = MODEL_SCALE_BOUNDS.minScale, maxScale = MODEL_SCALE_BOUNDS.maxScale } = {},
) {
  if (!Number.isFinite(rawHeight) || rawHeight <= 0.001) {
    return { scale: 1, rawScale: Number.NaN, clamped: true, reason: 'invalid' };
  }
  if (!Number.isFinite(targetHeight) || targetHeight <= 0.001) {
    return { scale: 1, rawScale: Number.NaN, clamped: true, reason: 'invalid' };
  }
  const rawScale = targetHeight / rawHeight;
  if (!Number.isFinite(rawScale) || rawScale <= 0) {
    return { scale: 1, rawScale: Number.NaN, clamped: true, reason: 'invalid' };
  }
  if (rawScale < minScale) {
    return { scale: minScale, rawScale, clamped: true, reason: 'too-small' };
  }
  if (rawScale > maxScale) {
    return { scale: maxScale, rawScale, clamped: true, reason: 'too-large' };
  }
  return { scale: rawScale, rawScale, clamped: false, reason: null };
}

/**
 * Compute uniform scale factor to fit a model's measured bounding-box height to targetHeight.
 */
export function computeNormalizedModelScale(rawHeight, targetHeight) {
  return computeSafeModelScale(rawHeight, targetHeight).scale;
}

function zeroPart() {
  return { x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0 };
}

/**
 * Pure procedural part-level animation sampler for the low-poly stone Golem ('golem').
 * - idle: gentle floating bob + breathing rune glow
 * - hit: stone parts separate outward around ~0.15s (t ~ 0.33) and reassemble cleanly at t = 1
 * - attack: swings both heavy stone arms overhead and forward toward hero
 * - windup: pulls arms back and intensifies rune glow
 * - die: blocks scatter outward/downward onto the grass and fade opacity to 0
 */
export function sampleGolemParts(animName = 'idle', progress = 0, elapsedSec = 0) {
  const t = clamp01(progress);
  const sec = Number.isFinite(elapsedSec) ? elapsedSec : 0;

  const torso = zeroPart();
  const head = zeroPart();
  const leftArm = zeroPart();
  const rightArm = zeroPart();
  const leftLeg = zeroPart();
  const rightLeg = zeroPart();
  let runeIntensity = 0.85;
  let opacity = 1;

  if (animName === 'idle') {
    const bob = Math.sin(sec * Math.PI * 0.9);
    const armBob = Math.sin(sec * Math.PI * 0.9 - 0.6);
    torso.y = bob * 0.055;
    head.y = bob * 0.075;
    head.rotY = Math.sin(sec * Math.PI * 0.45) * 0.08;
    leftArm.y = armBob * 0.07;
    rightArm.y = -armBob * 0.07;
    leftArm.rotZ = 0.05 + bob * 0.04;
    rightArm.rotZ = -0.05 - bob * 0.04;
    runeIntensity = 0.78 + Math.sin(sec * Math.PI * 1.3) * 0.22;
    return { torso, head, leftArm, rightArm, leftLeg, rightLeg, runeIntensity, opacity };
  }

  if (animName === 'hit') {
    if (t <= 0 || t >= 1) {
      return { torso, head, leftArm, rightArm, leftLeg, rightLeg, runeIntensity, opacity };
    }
    // Sharp outward burst peaking around t ~ 0.33 (~0.15s of 0.45s), then snapping back together
    const burst = phaseCurve(t, { attack: 0.28, hold: 0.1, release: 0.62 });
    torso.z = -0.08 * burst;
    torso.rotX = -0.14 * burst;
    head.y = 0.24 * burst;
    head.rotZ = 0.22 * burst;
    leftArm.x = -0.32 * burst;
    leftArm.y = 0.1 * burst;
    leftArm.rotZ = 0.42 * burst;
    rightArm.x = 0.32 * burst;
    rightArm.y = 0.1 * burst;
    rightArm.rotZ = -0.42 * burst;
    leftLeg.x = -0.12 * burst;
    rightLeg.x = 0.12 * burst;
    runeIntensity = 1.6 * burst + 0.6;
    return { torso, head, leftArm, rightArm, leftLeg, rightLeg, runeIntensity, opacity };
  }

  if (animName === 'attack') {
    if (t <= 0 || t >= 1) {
      return { torso, head, leftArm, rightArm, leftLeg, rightLeg, runeIntensity, opacity };
    }
    let swing = 0;
    if (t < 0.28) {
      // Raise arms back
      swing = -easeOutCubic(t / 0.28) * 1.15;
    } else if (t < 0.56) {
      // Smash forward
      swing = lerp(-1.15, 1.35, easeOutCubic((t - 0.28) / 0.28));
    } else {
      // Return to rest
      swing = lerp(1.35, 0, easeInOutCubic((t - 0.56) / 0.44));
    }
    torso.rotX = swing * 0.22;
    head.rotX = swing * 0.12;
    leftArm.rotX = swing * 0.85;
    rightArm.rotX = swing * 1.05;
    leftArm.z = Math.max(0, swing) * 0.22;
    rightArm.z = Math.max(0, swing) * 0.28;
    runeIntensity = 0.95 + Math.abs(swing) * 0.45;
    return { torso, head, leftArm, rightArm, leftLeg, rightLeg, runeIntensity, opacity };
  }

  if (animName === 'windup') {
    const ramp = easeOutCubic(Math.min(1, t / 0.2));
    const tremor = Math.sin(t * Math.PI * 16) * 0.025 * ramp;
    torso.y = -0.06 * ramp;
    leftArm.rotX = -0.75 * ramp;
    rightArm.rotX = -0.75 * ramp;
    leftArm.x = tremor;
    rightArm.x = -tremor;
    runeIntensity = 1.0 + 0.8 * ramp;
    return { torso, head, leftArm, rightArm, leftLeg, rightLeg, runeIntensity, opacity };
  }

  if (animName === 'die') {
    const fall = easeOutCubic(t);
    const drop = t * t;
    torso.y = -0.42 * drop;
    torso.rotX = 0.65 * fall;
    torso.rotZ = 0.32 * fall;

    head.x = 0.24 * fall;
    head.y = -0.82 * drop + Math.sin(t * Math.PI) * 0.22;
    head.z = 0.36 * fall;
    head.rotX = 1.4 * fall;
    head.rotZ = -0.9 * fall;

    leftArm.x = -0.78 * fall;
    leftArm.y = -0.68 * drop + Math.sin(t * Math.PI) * 0.14;
    leftArm.z = 0.28 * fall;
    leftArm.rotZ = 1.35 * fall;

    rightArm.x = 0.82 * fall;
    rightArm.y = -0.66 * drop + Math.sin(t * Math.PI) * 0.16;
    rightArm.z = -0.24 * fall;
    rightArm.rotZ = -1.4 * fall;

    leftLeg.x = -0.34 * fall;
    leftLeg.y = -0.18 * drop;
    leftLeg.rotZ = 0.7 * fall;

    rightLeg.x = 0.38 * fall;
    rightLeg.y = -0.18 * drop;
    rightLeg.rotZ = -0.75 * fall;

    runeIntensity = Math.max(0, 0.9 * (1 - fall));
    opacity = clamp01(1 - easeInOutSine(Math.max(0, (t - 0.15) / 0.85)));
    return { torso, head, leftArm, rightArm, leftLeg, rightLeg, runeIntensity, opacity };
  }

  return { torso, head, leftArm, rightArm, leftLeg, rightLeg, runeIntensity, opacity };
}

// --- Task 6: Arena ground prop clearance & 3-job weapon normalization ---

export function isArenaPropClear(x, z, config = ARENA_CONFIG) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const distHero = Math.hypot(x - config.hero.x, z - config.hero.z);
  if (distHero < 1.7) return false; // Keep hero & red dodge ring (radius ~1.22) completely clear
  const distMonster = Math.hypot(x - config.monster.x, z - config.monster.z);
  if (distMonster < 1.7) return false; // Keep monster clear
  return true;
}

/**
 * Deterministic low-poly foreground/perimeter grass tufts, wildflowers, and tiny pebbles
 * filling the lower half of the battle frame without overlapping hero, monster, or dodge ring.
 */
export const ARENA_GROUND_PROPS = Object.freeze([
  // Foreground lower-frame grass tufts (z in 1.6..4.1)
  { kind: 'grass', x: -3.2, z: 2.35, scale: 0.95, rot: 0.4 },
  { kind: 'grass', x: -2.1, z: 2.65, scale: 0.85, rot: 1.2 },
  { kind: 'grass', x: -0.7, z: 2.25, scale: 0.9, rot: 2.1 },
  { kind: 'grass', x: 0.35, z: 2.7, scale: 1.0, rot: 0.8 },
  { kind: 'grass', x: 1.55, z: 2.35, scale: 0.9, rot: 1.9 },
  { kind: 'grass', x: 2.65, z: 2.5, scale: 1.05, rot: 0.2 },
  { kind: 'grass', x: -0.1, z: 3.45, scale: 0.95, rot: 1.5 },
  { kind: 'grass', x: 1.25, z: 3.65, scale: 0.85, rot: 2.6 },
  { kind: 'grass', x: 2.45, z: 3.35, scale: 0.9, rot: 0.7 },
  { kind: 'grass', x: -2.9, z: 3.3, scale: 1.0, rot: 2.3 },
  { kind: 'grass', x: 3.55, z: 1.65, scale: 0.95, rot: 1.1 },
  { kind: 'grass', x: -4.1, z: 1.2, scale: 1.05, rot: 0.5 },
  // Mid-edge wildflowers (subtle low accents)
  { kind: 'flower', x: -1.35, z: 2.55, scale: 0.9, color: '#fef08a', rot: 0.3 },
  { kind: 'flower', x: 0.85, z: 2.15, scale: 0.85, color: '#f9a8d4', rot: 1.4 },
  { kind: 'flower', x: 2.1, z: 2.85, scale: 0.95, color: '#ffffff', rot: 2.0 },
  { kind: 'flower', x: -2.65, z: 2.8, scale: 0.85, color: '#93c5fd', rot: 0.9 },
  { kind: 'flower', x: 0.2, z: 3.15, scale: 0.9, color: '#fef08a', rot: 2.5 },
  { kind: 'flower', x: 3.1, z: 1.95, scale: 0.85, color: '#f9a8d4', rot: 1.1 },
  { kind: 'flower', x: -3.75, z: -1.65, scale: 0.9, color: '#ffffff', rot: 0.6 },
  { kind: 'flower', x: 3.7, z: -2.35, scale: 0.95, color: '#fef08a', rot: 1.8 },
  // Tiny low pebbles (scale <= 0.14, far from hero left foot sightline)
  { kind: 'pebble', x: 0.6, z: 2.95, scale: 0.12, rot: 0.4 },
  { kind: 'pebble', x: -0.95, z: 3.25, scale: 0.11, rot: 1.7 },
  { kind: 'pebble', x: 1.9, z: 3.2, scale: 0.13, rot: 2.4 },
  { kind: 'pebble', x: 3.35, z: 2.45, scale: 0.14, rot: 0.9 },
]);

export function resolveJobId(job) {
  const raw = String(job || '').trim().toLowerCase();
  if (raw === 'mage' || raw === '法師') return 'mage';
  if (raw === 'archer' || raw === '弓手') return 'archer';
  return 'swordsman';
}

// --- Task 1 (Day Run): Layout occlusion & arena-check pure analysis helpers ---

function normalizeRect(r) {
  if (!r || typeof r !== 'object') {
    return { left: 0, top: 0, right: 0, bottom: 0 };
  }
  const left = Number.isFinite(r.left) ? r.left : Number.isFinite(r.x) ? r.x : 0;
  const top = Number.isFinite(r.top) ? r.top : Number.isFinite(r.y) ? r.y : 0;
  const right = Number.isFinite(r.right)
    ? r.right
    : Number.isFinite(r.width)
      ? left + r.width
      : left;
  const bottom = Number.isFinite(r.bottom)
    ? r.bottom
    : Number.isFinite(r.height)
      ? top + r.height
      : top;
  return {
    left: Math.min(left, right),
    top: Math.min(top, bottom),
    right: Math.max(left, right),
    bottom: Math.max(top, bottom),
  };
}

export function computeRectOverlapArea(a, b) {
  const ra = normalizeRect(a);
  const rb = normalizeRect(b);
  const xOverlap = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
  const yOverlap = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
  return xOverlap * yOverlap;
}

function computeUnionArea(rects) {
  if (!Array.isArray(rects) || rects.length === 0) return 0;
  const xs = [];
  for (const r of rects) {
    if (r.right > r.left && r.bottom > r.top) {
      xs.push(r.left, r.right);
    }
  }
  if (xs.length < 2) return 0;
  xs.sort((a, b) => a - b);

  let area = 0;
  for (let i = 0; i < xs.length - 1; i += 1) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    if (x1 - x0 <= 1e-6) continue;
    const intervals = [];
    for (const r of rects) {
      if (r.left <= x0 + 1e-6 && r.right >= x1 - 1e-6 && r.bottom > r.top) {
        intervals.push([r.top, r.bottom]);
      }
    }
    if (intervals.length === 0) continue;
    intervals.sort((a, b) => a[0] - b[0]);
    let coveredY = 0;
    let curStart = intervals[0][0];
    let curEnd = intervals[0][1];
    for (let j = 1; j < intervals.length; j += 1) {
      const [s, e] = intervals[j];
      if (s <= curEnd) {
        curEnd = Math.max(curEnd, e);
      } else {
        coveredY += curEnd - curStart;
        curStart = s;
        curEnd = e;
      }
    }
    coveredY += curEnd - curStart;
    area += (x1 - x0) * coveredY;
  }
  return area;
}

/**
 * Pure screen-space occlusion analyzer: computes per-panel overlap % and exact union overlap %.
 */
export function analyzeLayoutOcclusion(actorRect, panels = []) {
  const actor = normalizeRect(actorRect);
  const actorW = Math.max(0, actor.right - actor.left);
  const actorH = Math.max(0, actor.bottom - actor.top);
  const actorArea = actorW * actorH;

  if (actorArea <= 0) {
    return { actorArea: 0, overlaps: [], totalOverlapPx: 0, totalOverlapPct: 0 };
  }

  const overlaps = [];
  const clippedRects = [];

  for (const panel of Array.isArray(panels) ? panels : []) {
    const p = normalizeRect(panel);
    const x0 = Math.max(actor.left, p.left);
    const y0 = Math.max(actor.top, p.top);
    const x1 = Math.min(actor.right, p.right);
    const y1 = Math.min(actor.bottom, p.bottom);
    const overlapPx = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    if (overlapPx > 0.5) {
      clippedRects.push({ left: x0, top: y0, right: x1, bottom: y1 });
      overlaps.push({
        name: String(panel?.name || 'UI'),
        overlapPx: Math.round(overlapPx),
        overlapPct: Number(((overlapPx / actorArea) * 100).toFixed(2)),
      });
    }
  }

  overlaps.sort((a, b) => b.overlapPct - a.overlapPct);
  const totalOverlapPx = computeUnionArea(clippedRects);
  const totalOverlapPct = Number(((totalOverlapPx / actorArea) * 100).toFixed(2));

  return {
    actorArea: Math.round(actorArea),
    overlaps,
    totalOverlapPx: Math.round(totalOverlapPx),
    totalOverlapPct,
  };
}

/**
 * Evaluate arena-check pass/fail thresholds:
 * monster real height in [0.5, 1.4] x hero real height AND monster UI occlusion < 5%.
 */
export function evaluateArenaCheck({
  heroHeightM = 0,
  monsterHeightM = 0,
  monsterOverlapPct = 0,
} = {}) {
  const safeHero = Number.isFinite(heroHeightM) && heroHeightM > 0 ? heroHeightM : 0;
  const safeMonster = Number.isFinite(monsterHeightM) && monsterHeightM > 0 ? monsterHeightM : 0;
  const heightRatio = safeHero > 0 ? Number((safeMonster / safeHero).toFixed(3)) : 0;
  const heightOk = heightRatio >= 0.5 && heightRatio <= 1.4;
  const occlusionOk = Number.isFinite(monsterOverlapPct) && monsterOverlapPct < 5;
  return {
    heightRatio,
    heightOk,
    occlusionOk,
    pass: heightOk && occlusionOk,
  };
}

/**
 * Pure 10-second rolling-window FPS performance meter (no DOM/Three.js).
 * Fires onReport every windowSec seconds and fires onLowFps once when avgFps < lowFpsThreshold.
 */
export function createPerfMeter({
  label = 'scene',
  windowSec = 10,
  lowFpsThreshold = 50,
  onReport = null,
  onLowFps = null,
} = {}) {
  const safeWindow = Number.isFinite(windowSec) && windowSec > 0 ? windowSec : 10;
  const safeThreshold = Number.isFinite(lowFpsThreshold) && lowFpsThreshold > 0 ? lowFpsThreshold : 50;
  let currentLabel = String(label || 'scene');
  let frames = 0;
  let elapsed = 0;
  let fallbackApplied = false;
  let lastReport = null;

  function reset(nextLabel = null) {
    if (nextLabel !== null && nextLabel !== undefined) {
      currentLabel = String(nextLabel);
    }
    frames = 0;
    elapsed = 0;
    fallbackApplied = false;
  }

  function sample(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return null;
    frames += 1;
    elapsed += dt;
    if (elapsed + 1e-6 < safeWindow) return null;

    const avgFps = Number((frames / elapsed).toFixed(1));
    const isLowFps = avgFps < safeThreshold;
    const report = {
      label: currentLabel,
      avgFps,
      frames,
      windowSec: Number(elapsed.toFixed(2)),
      isLowFps,
    };
    lastReport = report;
    frames = 0;
    elapsed = 0;

    if (typeof onReport === 'function') {
      onReport(report);
    }
    if (isLowFps && !fallbackApplied) {
      fallbackApplied = true;
      if (typeof onLowFps === 'function') {
        onLowFps(report);
      }
    }
    return report;
  }

  return {
    sample,
    reset,
    get label() {
      return currentLabel;
    },
    get fallbackApplied() {
      return fallbackApplied;
    },
    get lastReport() {
      return lastReport;
    },
  };
}

/**
 * Resolve weapon ID ('sword' | 'book' | 'bow') from either a weapon param or job ID/label.
 */
export function resolveWeaponId(weaponOrJob) {
  const raw = String(weaponOrJob ?? '').trim().toLowerCase();
  if (raw === 'book' || raw === 'grimoire') return 'book';
  if (raw === 'bow') return 'bow';
  if (raw === 'sword') return 'sword';
  const job = resolveJobId(weaponOrJob);
  if (job === 'mage') return 'book';
  if (job === 'archer') return 'bow';
  return 'sword';
}

/**
 * Pure per-weapon grip & mount definitions authored in VRM 1.0 normalized space
 * (+Z forward, +Y up, +X left, -X right).
 * - sword: attached to rightHand normalized bone; handle centered inside palm (-Y), blade angled forward-down.
 * - bow:   attached to leftHand normalized bone; grip centered inside palm (-Y), rotated +1.22 rad Z to counter
 *          the -1.22 rad resting arm drop so the bow stands upright vertically with arrow pointing forward (+Z).
 * - book:  NOT attached to hand; floats beside hero's right hip (~0.36m lateral) on heroAnchor.
 */
export const BOW_ARROW_REST_OFFSET = Object.freeze({
  x: 0.044, // outer side of riser/hand so shaft never pierces curled fingers
  y: 0.06,  // rests on shelf above left palm grip
  z: 0.14,
});

export function isBowArrowVisible(animatorState) {
  return animatorState === 'shoot' || animatorState === 'cast';
}

export const GREATSWORD_SPEC = Object.freeze({
  bladeColor: '#2b2f3a',
  bladeLengthM: 1.1,
  bladeWidthM: 0.135,
  gripColor: '#4a2e1f',
  guardColor: '#d4a64a',
  runeColor: '#2ec4b6',
  critAuraColor: '#facc15',
  glowDurationSec: 0.4,
});

export function sampleSwordRuneGlow(
  elapsedSec = -1,
  { durationSec = GREATSWORD_SPEC.glowDurationSec, crit = false, reducedMotion = false } = {},
) {
  const baseEmissive = 0.78;
  if (!Number.isFinite(elapsedSec) || elapsedSec < 0 || durationSec <= 0 || elapsedSec >= durationSec) {
    return { emissiveIntensity: baseEmissive, auraOpacity: 0, auraScale: 1, critBlend: 0 };
  }
  const t = clamp01(elapsedSec / durationSec);
  const pulse = reducedMotion
    ? 1 - t
    : phaseCurve(t, { attack: 0.18, hold: 0.34, release: 0.48 });
  const peak = crit ? 3.4 : 2.55;
  const emissiveIntensity = Number((baseEmissive + (peak - baseEmissive) * pulse).toFixed(3));
  const auraOpacity = crit ? Number((pulse * 0.78).toFixed(3)) : 0;
  const auraScale = crit ? Number((1 + pulse * 0.24).toFixed(3)) : 1;
  const critBlend = crit ? Number((pulse * 0.72).toFixed(3)) : 0;
  return { emissiveIntensity, auraOpacity, auraScale, critBlend };
}

export const BOOK_CAST_LIFT_Y = 0.26; // Lifts open grimoire from hip-chest (1.18m) up to shoulder (1.44m) on cast

export const WEAPON_GRIPS = Object.freeze({
  sword: Object.freeze({
    weaponId: 'sword',
    job: 'swordsman',
    attachTarget: 'rightHand',
    gripHand: 'right',
    position: Object.freeze({ x: -0.072, y: -0.026, z: 0.012 }),
    rotation: Object.freeze({ x: Math.PI / 2, y: 0, z: 0.38 }),
  }),
  bow: Object.freeze({
    weaponId: 'bow',
    job: 'archer',
    attachTarget: 'leftHand',
    gripHand: 'left',
    position: Object.freeze({ x: 0.072, y: -0.026, z: 0.012 }),
    rotation: Object.freeze({ x: 0, y: 0, z: 1.22 }),
  }),
  book: Object.freeze({
    weaponId: 'book',
    job: 'mage',
    attachTarget: 'heroAnchor',
    gripHand: null,
    // Floats OPEN HORIZONTALLY at right hip-chest height (>=0.3m clear of rightHand); spine at bottom, pages facing UP (+Y)
    // Tilted gently ~18 deg (+0.31 rad X) toward viewer/camera so the glowing pages are clearly visible
    position: Object.freeze({ x: -0.60, y: 1.18, z: 0.24 }),
    rotation: Object.freeze({ x: 0.31, y: 0.16, z: -0.04 }),
  }),
});

/**
 * Returns a fresh grip object for the requested weapon/job, conjugated for VRM 0.x when forwardSign < 0.
 */
export function getWeaponGrip(weaponOrJob, forwardSign = 1) {
  const id = resolveWeaponId(weaponOrJob);
  const spec = WEAPON_GRIPS[id] || WEAPON_GRIPS.sword;
  const s = forwardSign < 0 ? -1 : 1;

  // heroAnchor is already rotated to world-facing in arena.js; hand bones follow VRM forwardSign
  const sign = spec.attachTarget === 'heroAnchor' ? 1 : s;
  return {
    weaponId: spec.weaponId,
    job: spec.job,
    attachTarget: spec.attachTarget,
    gripHand: spec.gripHand,
    position: {
      x: spec.position.x * sign || 0,
      y: spec.position.y,
      z: spec.position.z * sign || 0,
    },
    rotation: {
      x: spec.rotation.x * sign || 0,
      y: spec.rotation.y,
      z: spec.rotation.z * sign || 0,
    },
  };
}

/**
 * Pure normalized humanoid finger curl pose for gripping a sword (right) or bow (left).
 * Covers all 5 fingers across Metacarpal/Proximal/Intermediate/Distal so both VRM 0.x and 1.0 rigs curl cleanly.
 * Right fingers extend -X -> curl into palm (-Y) with +Z rotation.
 * Left fingers extend +X  -> curl into palm (-Y) with -Z rotation.
 */
export function getHandGripFingerPose(handSide, forwardSign = 1) {
  if (handSide !== 'left' && handSide !== 'right') {
    return {};
  }
  const sideSign = handSide === 'right' ? 1 : -1;
  const s = forwardSign < 0 ? -1 : 1;
  const rot = (x, y, z) => ({
    x: x * s || 0,
    y: y || 0,
    z: z * s || 0,
  });

  const prefix = handSide;
  const pose = {
    // Thumb wraps inward and slightly down across the gripped shaft
    [`${prefix}ThumbMetacarpal`]: rot(-0.18, 0.36 * sideSign, 0.22 * sideSign),
    [`${prefix}ThumbProximal`]: rot(-0.22, 0.44 * sideSign, 0.34 * sideSign),
    [`${prefix}ThumbIntermediate`]: rot(-0.16, 0.32 * sideSign, 0.32 * sideSign),
    [`${prefix}ThumbDistal`]: rot(-0.12, 0.22 * sideSign, 0.36 * sideSign),
  };

  const fingers = [
    { name: 'Index', p: 1.12, i: 1.24, d: 0.85 },
    { name: 'Middle', p: 1.18, i: 1.28, d: 0.88 },
    { name: 'Ring', p: 1.22, i: 1.3, d: 0.9 },
    { name: 'Little', p: 1.24, i: 1.32, d: 0.92 },
  ];

  for (const f of fingers) {
    pose[`${prefix}${f.name}Proximal`] = rot(0, 0, f.p * sideSign);
    pose[`${prefix}${f.name}Intermediate`] = rot(0, 0, f.i * sideSign);
    pose[`${prefix}${f.name}Distal`] = rot(0, 0, f.d * sideSign);
  }

  return pose;
}

/**
 * Pure slow floating bob (+-4cm) & yaw sway (+-10 deg around vertical Y axis) for the horizontal open grimoire.
 * Optional castBlend (0..1) smoothly lifts the book from hip-chest up to shoulder height during cast.
 * Completely static (all zeros when castBlend === 0) under prefers-reduced-motion.
 */
export function sampleFloatingBookOffset(
  elapsedSec = 0,
  { reducedMotion = false, castBlend = 0 } = {},
) {
  const liftY = clamp01(castBlend) * BOOK_CAST_LIFT_Y;
  if (reducedMotion || !Number.isFinite(elapsedSec)) {
    return { dx: 0, dy: liftY, dz: 0, dRotY: 0, dRotZ: 0 };
  }
  return {
    dx: Math.sin(elapsedSec * 0.9) * 0.008,
    dy: Math.sin(elapsedSec * 1.8) * 0.04 + liftY,
    dz: Math.cos(elapsedSec * 1.1) * 0.008,
    dRotY: Math.sin(elapsedSec * 0.85) * 0.17, // +-9.7 deg (strictly within +-10 deg)
    dRotZ: 0,
  };
}

/**
 * Pure page-flip angle (radians) for the open grimoire's inner pages.
 * Gentle flutter at idle, rapid page flipping during cast, frozen under reducedMotion.
 */
export function sampleBookPageFlip(elapsedSec = 0, { casting = false, reducedMotion = false } = {}) {
  if (reducedMotion || !Number.isFinite(elapsedSec)) return 0;
  if (casting) {
    return Math.sin(elapsedSec * 22.0) * 0.88;
  }
  return Math.sin(elapsedSec * 2.1) * 0.12;
}

function rotateVecByEulerXYZ(v, rot) {
  if (!rot) return { ...v };
  const rx = Number(rot.x) || 0;
  const ry = Number(rot.y) || 0;
  const rz = Number(rot.z) || 0;
  // Standard Three.js intrinsic XYZ = R_x * R_y * R_z * v
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = v.x * cz - v.y * sz;
  const y1 = v.x * sz + v.y * cz;
  const z1 = v.z;

  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = x1 * cy + z1 * sy;
  const y2 = y1;
  const z2 = -x1 * sy + z1 * cy;

  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  return {
    x: x2,
    y: y2 * cx - z2 * sx,
    z: y2 * sx + z2 * cx,
  };
}

/**
 * Pure forward-kinematics estimate of rightHand bone position in VRM 1.0 heroAnchor space
 * (hips -> spine -> chest -> rightShoulder -> rightUpperArm -> rightLowerArm -> rightHand).
 */
export function computeRightHandPosInHeroSpace(pose) {
  const b = pose?.bones || {};
  const hp = pose?.hipsPos || { x: 0, y: 0, z: 0 };
  const chain = [
    { offset: { x: 0, y: 0.16, z: 0 }, rot: b.hips },
    { offset: { x: 0, y: 0.2, z: 0 }, rot: b.spine },
    { offset: { x: -0.08, y: 0.1, z: 0 }, rot: b.chest },
    { offset: { x: -0.1, y: 0, z: 0 }, rot: b.rightShoulder },
    { offset: { x: -0.27, y: 0, z: 0 }, rot: b.rightUpperArm },
    { offset: { x: -0.26, y: 0, z: 0 }, rot: b.rightLowerArm },
  ];

  // Compose from leaf back to root so each parent rotation applies to all descendant offsets
  let pos = { x: 0, y: 0, z: 0 };
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const step = chain[i];
    const combined = {
      x: pos.x + step.offset.x,
      y: pos.y + step.offset.y,
      z: pos.z + step.offset.z,
    };
    pos = rotateVecByEulerXYZ(combined, step.rot);
  }
  return {
    x: pos.x + (Number(hp.x) || 0),
    y: 1.0 + pos.y + (Number(hp.y) || 0),
    z: pos.z + (Number(hp.z) || 0),
  };
}

/**
 * Pure 3D distance (meters) between the floating grimoire center and hero's rightHand bone.
 */
export function computeBookHandClearance(pose, bookPos = WEAPON_GRIPS.book.position) {
  const hand = computeRightHandPosInHeroSpace(pose);
  const bx = Number(bookPos?.x) || 0;
  const by = Number(bookPos?.y) || 0;
  const bz = Number(bookPos?.z) || 0;
  return Math.hypot(bx - hand.x, by - hand.y, bz - hand.z);
}

/**
 * Pure page-surface normal & angle (degrees) from world +Y for the horizontal open grimoire.
 * Local open book lies flat with spine at bottom along Z and both pages facing UP (+Y).
 */
export function computeBookPageNormal(rotation = WEAPON_GRIPS.book.rotation) {
  const normal = rotateVecByEulerXYZ({ x: 0, y: 1, z: 0 }, rotation);
  const len = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const nx = normal.x / len;
  const ny = normal.y / len;
  const nz = normal.z / len;
  const angleFromUpDeg = (Math.acos(Math.max(-1, Math.min(1, ny))) * 180) / Math.PI;
  return {
    normal: {
      x: Number(nx.toFixed(4)),
      y: Number(ny.toFixed(4)),
      z: Number(nz.toFixed(4)),
    },
    angleFromUpDeg: Number(angleFromUpDeg.toFixed(2)),
  };
}

/**
 * Pure close-up inspection camera framing the hero's weapon/hand (~0.82m away)
 * for arena-check.html "Hand Close-up" clipping verification.
 */
export function computeHandCloseupCamera(targetPos = { x: -1.6, y: 0.95, z: 0 }, { weaponId = 'sword' } = {}) {
  const tx = Number.isFinite(targetPos?.x) ? targetPos.x : -1.6;
  const ty = Number.isFinite(targetPos?.y) ? targetPos.y : 0.95;
  const tz = Number.isFinite(targetPos?.z) ? targetPos.z : 0;
  const id = resolveWeaponId(weaponId);

  // Place camera on the viewer side (+Z) and slightly elevated for the horizontal open grimoire
  const offset =
    id === 'bow'
      ? { x: 0.42, y: 0.14, z: 0.72 }
      : id === 'book'
        ? { x: 0.26, y: 0.34, z: 0.68 }
        : { x: 0.36, y: 0.16, z: 0.76 };

  return {
    position: {
      x: Number((tx + offset.x).toFixed(3)),
      y: Number((ty + offset.y).toFixed(3)),
      z: Number((tz + offset.z).toFixed(3)),
    },
    lookAt: {
      x: Number(tx.toFixed(3)),
      y: Number(ty.toFixed(3)),
      z: Number(tz.toFixed(3)),
    },
    fov: 34,
  };
}

