// Pure locomotion helpers shared by the hero VRM animator and village NPC walkers.
// No DOM / Three.js. All speeds are world units (metres) per second.

export const GAIT = Object.freeze({
  walkSpeed: 2.6,
  runSpeed: 5.6,
  runDistance: 4, // targets farther than this are reached by running
  legLength: 0.9,
  blendSec: 0.2,
});

const clamp01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const lerp = (a, b, t) => a + (b - a) * t;

/** 0 at walk speed, 1 at run speed (clamped). */
export function runFactor(speed) {
  return clamp01((speed - GAIT.walkSpeed) / (GAIT.runSpeed - GAIT.walkSpeed));
}

/** Distance covered by one step (foot-strike to opposite foot-strike). */
export function stepLength(speed) {
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  return 0.45 + 0.2 * v;
}

/** Phase advance in rad/s: half a cycle (π) per step, so the feet match ground speed. */
export function gaitPhaseRate(speed) {
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  if (v <= 0) return 0;
  return (Math.PI * v) / stepLength(v);
}

export function advanceGaitPhase(phase, speed, dt) {
  const next = phase + gaitPhaseRate(speed) * Math.max(0, dt);
  return next % (Math.PI * 2);
}

/** Amplitudes for a given speed. */
export function sampleGaitParams(speed) {
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  const r = runFactor(v);
  const step = stepLength(v);
  const legSwing = Math.asin(Math.min(0.95, step / (2 * GAIT.legLength)));
  return {
    speed: v,
    runFactor: r,
    phaseRate: gaitPhaseRate(v),
    stepLength: step,
    legSwing, // thigh amplitude (rad) so the planted foot travels at ground speed
    kneeBend: lerp(0.62, 1.35, r),
    armSwing: lerp(0.4, 0.95, r), // opposite to the legs
    elbowBend: lerp(0.15, 0.85, r),
    hipsBob: lerp(0.035, 0.07, r), // 2 bobs per cycle
    spineLean: lerp(0.05, 0.2, r), // forward lean
    hipsYaw: lerp(0.09, 0.2, r), // pelvis twists against the chest
    chestYaw: lerp(0.08, 0.22, r),
    hipsRoll: lerp(0.04, 0.06, r), // lateral hip sway
    hipsSway: lerp(0.012, 0.02, r),
    headBob: lerp(0.025, 0.05, r), // head nods twice per cycle
    heelLift: lerp(0.15, 0.55, r),
  };
}

/** Frame-rate independent smoothing toward a target speed (≈95% in blendSec). */
export function blendTowards(current, target, dt, blendSec = GAIT.blendSec) {
  if (!Number.isFinite(dt) || dt <= 0) return current;
  const a = 1 - Math.exp((-3 * dt) / Math.max(0.001, blendSec));
  return current + (target - current) * a;
}

/** Walk for short trips, run when the target is farther than 4 m. */
export function chooseLocomotionSpeed(distanceToTarget) {
  return distanceToTarget > GAIT.runDistance ? GAIT.runSpeed : GAIT.walkSpeed;
}

/** Lean angle (rad, + = lean left) for a turn rate (rad/s) at a speed. */
export function turnLeanAngle(turnRateRadPerSec, speed) {
  const sp = clamp01(speed / GAIT.runSpeed);
  const raw = (Number.isFinite(turnRateRadPerSec) ? turnRateRadPerSec : 0) * 0.07 * (0.3 + sp);
  return Math.max(-0.28, Math.min(0.28, raw));
}

export function wrapAngle(a) {
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
}

/** Smoothly rotate current toward target along the shortest arc. */
export function smoothAngle(current, target, dt, rate = 14) {
  const d = wrapAngle(target - current);
  const a = 1 - Math.exp(-Math.max(0, dt) * rate);
  return current + d * a;
}

// --- Idle fidgets (random small actions every 6–10 s) ---

export const FIDGET_KINDS = Object.freeze(['lookAround', 'adjustCloak', 'rollShoulder']);
export const FIDGET_DURATION_SEC = Object.freeze({ lookAround: 2.4, adjustCloak: 1.8, rollShoulder: 1.6 });

export function nextFidgetDelay(rng = Math.random) {
  return 6 + clamp01(rng()) * 4;
}

export function pickFidget(rng = Math.random, last = null) {
  const pool = FIDGET_KINDS.filter((k) => k !== last);
  return pool[Math.min(pool.length - 1, Math.floor(clamp01(rng()) * pool.length))];
}

/** Smooth in/out envelope for a fidget (0 → 1 → 0). */
export function fidgetEnvelope(progress) {
  const p = clamp01(progress);
  const edge = Math.min(p / 0.2, (1 - p) / 0.25, 1);
  const x = clamp01(edge);
  return x * x * (3 - 2 * x);
}

/**
 * Additive bone offsets (rad) for a fidget at progress 0..1.
 * Returns { head:{x,y,z}, chest:{...}, rightUpperArm:{...}, ... } with only touched bones.
 */
export function sampleFidgetOffsets(kind, progress) {
  const p = clamp01(progress);
  const e = fidgetEnvelope(p);
  if (kind === 'lookAround') {
    // look left, then right, then back
    const yaw = Math.sin(p * Math.PI * 2) * 0.75 * e;
    return {
      head: { x: -0.04 * e, y: yaw, z: 0 },
      chest: { x: 0, y: yaw * 0.25, z: 0 },
    };
  }
  if (kind === 'adjustCloak') {
    // right hand reaches to the left shoulder / collar, tugs twice
    const tug = 1 + 0.12 * Math.sin(p * Math.PI * 6);
    return {
      rightUpperArm: { x: -0.6 * e * tug, y: 0.35 * e, z: -0.75 * e },
      rightLowerArm: { x: 0, y: 1.1 * e, z: 0 },
      head: { x: 0.08 * e, y: 0.12 * e, z: 0 },
    };
  }
  // rollShoulder
  const roll = Math.sin(p * Math.PI * 2) * e;
  return {
    leftShoulder: { x: 0, y: 0, z: 0.35 * e },
    leftUpperArm: { x: -0.35 * roll, y: 0, z: -0.12 * e },
    chest: { x: 0, y: -0.08 * roll, z: 0 },
    head: { x: 0, y: 0, z: -0.06 * e },
  };
}

/**
 * Joint angles (rad) and offsets for one instant of the stride. Shared by the hero VRM
 * and the village NPC rigs. Sign convention (character faces +Z, left = +X):
 *   leg angle < 0 = thigh swings forward; knee > 0 = shin folds backward;
 *   arm delta > 0 = arm swings backward; roll/lean > 0 = lean left (z) / forward (x).
 */
export function sampleGaitAngles(phase = 0, speed = GAIT.walkSpeed, turnLean = 0) {
  const g = sampleGaitParams(speed);
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);
  const swingL = Math.max(0, cosP);
  const swingR = Math.max(0, -cosP);
  return {
    params: g,
    // two vertical bounces per cycle (highest when the legs pass under the body)
    hipsY: g.hipsBob * cosP * cosP,
    hipsX: sinP * g.hipsSway,
    hipsYaw: -sinP * g.hipsYaw,
    hipsRoll: sinP * g.hipsRoll - turnLean * 0.15,
    spineLean: g.spineLean * 0.6,
    chestLean: g.spineLean * 0.4,
    chestYaw: sinP * g.chestYaw,
    // head dips at foot strike (twice per cycle) while staying level against the lean
    headPitch: -g.spineLean * 0.9 - g.headBob * Math.cos(2 * phase),
    headYaw: -sinP * g.chestYaw * 0.5,
    spineRoll: -turnLean * 0.55,
    chestRoll: -turnLean * 0.3,
    headRoll: turnLean * 0.5,
    leftLeg: -sinP * g.legSwing,
    rightLeg: sinP * g.legSwing,
    leftKnee: g.kneeBend * swingL + g.heelLift * swingL * Math.max(0, -sinP),
    rightKnee: g.kneeBend * swingR + g.heelLift * swingR * Math.max(0, sinP),
    leftArm: sinP * g.armSwing,
    rightArm: -sinP * g.armSwing,
    leftElbow: Math.max(0, sinP) * g.elbowBend,
    rightElbow: Math.max(0, -sinP) * g.elbowBend,
  };
}
