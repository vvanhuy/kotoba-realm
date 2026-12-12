// Procedural VRM hero animator (pure JS, no DOM or Three.js imports).
// All poses are authored in VRM 1.0 normalized bone space (+Z forward, +Y up, +X left)
// and mirrored automatically around Y for VRM 0.x models.

import {
  GAIT,
  FIDGET_DURATION_SEC,
  advanceGaitPhase,
  blendTowards,
  nextFidgetDelay,
  pickFidget,
  sampleFidgetOffsets,
  sampleGaitParams,
  turnLeanAngle,
} from './gait.js';

export const ANIMATION_NAMES = Object.freeze([
  'idle',
  'cast',
  'hit',
  'dodge',
  'victory',
  'defeat',
]);

export const CLASS_ATTACK_NAMES = Object.freeze(['slash', 'shoot', 'castBook']);
export const REDUCED_MOTION_ATTACK_SEC = 0.2;

export function selectAttackAnimationForJob(job, { reducedMotion = false } = {}) {
  const raw = String(job || '').trim().toLowerCase();
  const rm = Boolean(reducedMotion);

  if (raw === 'archer' || raw === '弓手' || raw === 'bow') {
    return {
      job: 'archer',
      actionName: 'shoot',
      durationSec: rm ? REDUCED_MOTION_ATTACK_SEC : POSE.shoot.durationSec,
      launchDelayMs: rm ? 60 : 300,
      fxType: 'arrow',
      projectileKind: 'arrow',
    };
  }

  if (raw === 'mage' || raw === '法師' || raw === 'book' || raw === 'grimoire') {
    return {
      job: 'mage',
      actionName: 'castBook',
      durationSec: rm ? REDUCED_MOTION_ATTACK_SEC : POSE.castBook.durationSec,
      launchDelayMs: rm ? 50 : 280,
      fxType: 'letterOrb',
      projectileKind: 'orb',
    };
  }

  return {
    job: 'swordsman',
    actionName: 'slash',
    durationSec: rm ? REDUCED_MOTION_ATTACK_SEC : POSE.slash.durationSec,
    launchDelayMs: rm ? 40 : 150,
    fxType: 'slashTrail',
    projectileKind: 'slash',
  };
}

export const POSE = {
  // Transition blend window when switching actions mid-flight
  blendSec: 0.06,

  // Resting pose from T-pose (~70 deg arm drop + relaxed elbow bend)
  rest: {
    upperArmZ: 1.22, // ~70 deg (left: -val, right: +val)
    upperArmX: 0.06,
    lowerArmY: 0.22, // slight forward elbow bend (left: -val, right: +val)
    lowerArmZ: 0.08, // subtle forearm hang (left: -val, right: +val)
    shoulderZ: 0.05, // gentle shoulder drop (left: -val, right: +val)
  },

  // Looping idle breathing, hips bob, and random blinking
  idle: {
    breathHz: 0.25,
    spineBreathX: 0.025,
    chestBreathX: 0.035,
    headCounterX: -0.02,
    armBreathZ: 0.025,
    hipsBobY: 0.012,
    blinkMinSec: 2,
    blinkMaxSec: 5,
    blinkDurationSec: 0.15,
  },

  // Procedural village walking stride
  walk: {
    cycleRadPerSec: 8.4,
    legSwingX: 0.56,
    kneeBendX: 0.68,
    armSwingX: 0.42,
    hipsBobY: 0.045,
    spineLeanX: 0.07,
    chestTwistY: 0.085,
    blendRate: 9.0,
  },

  // Spell cast: lean forward, right arm thrust forward, lunge +0.6, brief angry
  cast: {
    durationSec: 0.7,
    attack: 0.34,
    hold: 0.22,
    release: 0.44,
    lungeZ: 0.6,
    hipsDropY: -0.04,
    spineLeanX: 0.2,
    chestLeanX: 0.18,
    chestTwistY: 0.22,
    headCounterX: -0.15,
    rightUpperArmX: -0.1,
    rightUpperArmY: 1.3,
    rightUpperArmZ: 0.05,
    rightLowerArmY: 0.12,
    leftUpperArmY: 0.25,
    leftUpperArmZ: -1.05,
    leftLowerArmY: -0.45,
    expressionWeight: 0.9,
  },

  // Take damage: recoil backward + arch back, brief sad
  hit: {
    durationSec: 0.55,
    attack: 0.24,
    hold: 0.16,
    release: 0.6,
    knockbackZ: -0.35,
    hipsDropY: -0.03,
    spineArchX: -0.22,
    chestArchX: -0.24,
    headSnapX: -0.2,
    upperArmFlinchZ: 0.75, // raised outward from rest (left: -val, right: +val)
    upperArmFlinchY: 0.25, // pulled slightly back (left: +val, right: -val)
    lowerArmFlinchY: 0.55, // elbows pulled in (left: -val, right: +val)
    expressionWeight: 0.95,
  },

  // Sidestep dodge: lateral shift ~0.8 along dir (+1 | -1) + body lean
  dodge: {
    durationSec: 0.6,
    attack: 0.32,
    hold: 0.2,
    release: 0.48,
    sidestepX: 0.8,
    hipsDropY: -0.06,
    hipsTiltZ: 0.12,
    spineLeanX: 0.12,
    spineTiltZ: 0.18,
    chestTiltZ: 0.16,
    chestTwistY: 0.18,
    headCounterZ: 0.12,
    upperArmTuckZ: 1.0,
    lowerArmTuckY: 0.5,
  },

  // Victory: joyful raise of both arms + happy expression
  victory: {
    durationSec: 0.8,
    attack: 0.34,
    hold: 0.36,
    release: 0.3,
    hopY: 0.12,
    hopEndProgress: 0.68,
    chestLiftX: -0.1,
    headTiltZ: 0.08,
    headLiftX: -0.06,
    upperArmRaiseZ: 0.75,  // raised above T-pose (left: +val, right: -val)
    upperArmForwardY: 0.2, // angled slightly forward (left: -val, right: +val)
    lowerArmBendY: 0.35,   // relaxed elbow bend (left: -val, right: +val)
    expressionWeight: 1.0,
  },

  // Defeat: kneel down, slump torso & head, sad expression, hold final pose
  defeat: {
    durationSec: 0.9,
    hipsDropY: -0.46,
    hipsBackZ: -0.1,
    upperLegKneelX: -0.85, // lift thighs forward
    lowerLegKneelX: 1.68,  // fold shins back into a kneel
    spineSlumpX: 0.34,
    spineSlumpZ: 0.08,
    chestSlumpX: 0.28,
    headBowX: 0.36,
    upperArmDroopX: 0.36,
    upperArmDroopZ: 1.12,  // left: -val, right: +val
    lowerArmDroopY: 0.42,  // left: -val, right: +val
    expressionWeight: 0.95,
  },

  // Swordsman diagonal slash (0.5s): raise high right -> diagonal sweep across -> recover
  slash: {
    durationSec: 0.5,
    windupEnd: 0.3,
    sweepEnd: 0.64,
    expressionWeight: 0.9,
  },

  // Archer bow draw & release (0.65s): left arm aims bow forward, right hand draws string -> release
  shoot: {
    durationSec: 0.65,
    drawEnd: 0.48,
    releaseEnd: 0.68,
    expressionWeight: 0.85,
  },

  // Mage grimoire channel (0.68s): reach hand toward floating right-side book -> thrust orb forward
  castBook: {
    durationSec: 0.68,
    channelEnd: 0.44,
    launchEnd: 0.68,
    expressionWeight: 0.88,
  },
};

const BONE_NAMES = Object.freeze([
  'hips',
  'spine',
  'chest',
  'head',
  'leftShoulder',
  'rightShoulder',
  'leftUpperArm',
  'rightUpperArm',
  'leftLowerArm',
  'rightLowerArm',
  'leftUpperLeg',
  'rightUpperLeg',
  'leftLowerLeg',
  'rightLowerLeg',
]);

const ACTION_EXPRESSIONS = Object.freeze(['angry', 'sad', 'happy']);
const ONE_SHOT_ACTIONS = new Set([
  'cast',
  'hit',
  'dodge',
  'victory',
  'defeat',
  'slash',
  'shoot',
  'castBook',
]);
const CLASS_ATTACK_SET = new Set(CLASS_ATTACK_NAMES);
const HOLD_END_ACTIONS = new Set(['defeat']);

// --- Pure easing & interpolation helpers ---

export function clamp01(t) {
  if (!Number.isFinite(t)) return 0;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function easeOutCubic(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

export function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5
    ? 4 * x * x * x
    : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutBack(t) {
  const x = clamp01(t);
  if (x === 0) return 0;
  if (x === 1) return 1;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = x - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

export function easeInOutSine(t) {
  const x = clamp01(t);
  return (1 - Math.cos(Math.PI * x)) / 2;
}

/**
 * Envelope curve mapping progress t in [0, 1] to 0 -> 1 -> 1 -> 0 across
 * attack, hold, and release proportions.
 */
export function phaseCurve(
  t,
  {
    attack = 0.3,
    hold = 0.2,
    release = 0.5,
    attackEase = easeOutCubic,
    releaseEase = easeInOutCubic,
  } = {},
) {
  const x = clamp01(t);
  if (x <= 0 || x >= 1) return 0;

  const total = attack + hold + release;
  const aEnd = total > 0 ? attack / total : 0.3;
  const hEnd = total > 0 ? (attack + hold) / total : 0.5;

  if (x < aEnd) {
    return aEnd > 0 ? attackEase(x / aEnd) : 1;
  }
  if (x <= hEnd) {
    return 1;
  }
  const rSpan = 1 - hEnd;
  if (rSpan <= 0) return 0;
  return 1 - releaseEase((x - hEnd) / rSpan);
}

function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function lerpVec3(a, b, t) {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

function createZeroPose() {
  const bones = {};
  for (const name of BONE_NAMES) {
    bones[name] = vec3(0, 0, 0);
  }
  return { hipsPos: vec3(0, 0, 0), bones };
}

export function clonePose(pose) {
  const bones = {};
  for (const name of Object.keys(pose.bones)) {
    const b = pose.bones[name];
    bones[name] = vec3(b.x, b.y, b.z);
  }
  return {
    hipsPos: vec3(pose.hipsPos.x, pose.hipsPos.y, pose.hipsPos.z),
    bones,
  };
}

export function lerpPose(poseA, poseB, t) {
  const keys = new Set([
    ...Object.keys(poseA.bones || {}),
    ...Object.keys(poseB.bones || {}),
  ]);
  const bones = {};
  const zero = vec3(0, 0, 0);
  for (const name of keys) {
    bones[name] = lerpVec3(
      poseA.bones[name] || zero,
      poseB.bones[name] || zero,
      t,
    );
  }
  return {
    hipsPos: lerpVec3(poseA.hipsPos || zero, poseB.hipsPos || zero, t),
    bones,
  };
}

/**
 * Convert a VRM 1.0 pose (+Z forward) for VRM 0.x (-Z forward) by conjugating
 * with a 180-degree Y rotation: flip X and Z translations/rotations, keep Y.
 */
export function applyForwardSign(pose, forwardSign = 1) {
  const s = forwardSign < 0 ? -1 : 1;
  if (s === 1) return clonePose(pose);

  const bones = {};
  for (const name of Object.keys(pose.bones)) {
    const b = pose.bones[name];
    bones[name] = vec3(b.x * s || 0, b.y, b.z * s || 0);
  }
  return {
    hipsPos: vec3(pose.hipsPos.x * s || 0, pose.hipsPos.y, pose.hipsPos.z * s || 0),
    bones,
  };
}

// --- Pure blink helpers ---

export function nextBlinkDelay(rng = Math.random) {
  const min = POSE.idle.blinkMinSec;
  const max = POSE.idle.blinkMaxSec;
  return min + clamp01(rng()) * (max - min);
}

export function sampleBlinkWeight(elapsedSec, durationSec = POSE.idle.blinkDurationSec) {
  if (durationSec <= 0 || elapsedSec <= 0 || elapsedSec >= durationSec) return 0;
  const t = elapsedSec / durationSec;
  // Close quickly (~40%), reopen smoothly (~60%)
  if (t < 0.4) {
    return easeOutCubic(t / 0.4);
  }
  return 1 - easeInOutSine((t - 0.4) / 0.6);
}

// --- Pure pose samplers ---

export function sampleIdlePose(elapsedSec = 0) {
  const pose = createZeroPose();
  const breath = Math.sin(2 * Math.PI * POSE.idle.breathHz * elapsedSec);
  const r = POSE.rest;
  const id = POSE.idle;

  pose.hipsPos.y = breath * id.hipsBobY;

  pose.bones.spine.x = breath * id.spineBreathX;
  pose.bones.chest.x = breath * id.chestBreathX;
  pose.bones.head.x = breath * id.headCounterX;

  pose.bones.leftShoulder.z = -r.shoulderZ;
  pose.bones.rightShoulder.z = r.shoulderZ;

  pose.bones.leftUpperArm.x = r.upperArmX;
  pose.bones.leftUpperArm.z = -r.upperArmZ + breath * id.armBreathZ;
  pose.bones.rightUpperArm.x = r.upperArmX;
  pose.bones.rightUpperArm.z = r.upperArmZ - breath * id.armBreathZ;

  pose.bones.leftLowerArm.y = -r.lowerArmY;
  pose.bones.leftLowerArm.z = -r.lowerArmZ;
  pose.bones.rightLowerArm.y = r.lowerArmY;
  pose.bones.rightLowerArm.z = r.lowerArmZ;

  return pose;
}

/**
 * Pure procedural walking pose in VRM 1.0 normalized bone space (+Z forward, +Y up, +X left).
 */
export function sampleWalkPose(walkPhaseRad = 0, { speed = GAIT.walkSpeed, turnLean = 0 } = {}) {
  const pose = sampleIdlePose(0);
  const v = Number.isFinite(speed) ? speed : 0;
  if (v <= 0) return pose;

  const g = sampleGaitParams(v);
  const sinP = Math.sin(walkPhaseRad);
  const cosP = Math.cos(walkPhaseRad);
  const b = pose.bones;

  // Two vertical bounces per cycle (highest when legs pass under the body) + lateral weight shift
  pose.hipsPos.y = g.hipsBob * cosP * cosP;
  pose.hipsPos.x = sinP * g.hipsSway;

  // Pelvis twists against the chest, rolls with each step, whole torso leans forward
  b.hips.y = -sinP * g.hipsYaw;
  b.hips.z = sinP * g.hipsRoll - turnLean * 0.15;
  b.spine.x = g.spineLean * 0.6;
  b.chest.x = g.spineLean * 0.4;
  b.chest.y = sinP * g.chestYaw;

  // Head nods twice per cycle (dips at foot strike), stays level against the lean
  b.head.x = -g.spineLean * 0.9 - g.headBob * Math.cos(2 * walkPhaseRad);
  b.head.y = -sinP * g.chestYaw * 0.5;

  // Bank into turns
  b.spine.z = -turnLean * 0.55;
  b.chest.z = -turnLean * 0.3;
  b.head.z = turnLean * 0.5;

  // Opposite leg stride (-X lifts thigh forward); knee folds during swing, heel lifts at toe-off
  b.leftUpperLeg.x = -sinP * g.legSwing;
  b.rightUpperLeg.x = sinP * g.legSwing;
  const swingL = Math.max(0, cosP);
  const swingR = Math.max(0, -cosP);
  b.leftLowerLeg.x = g.kneeBend * swingL + g.heelLift * swingL * Math.max(0, -sinP);
  b.rightLowerLeg.x = g.kneeBend * swingR + g.heelLift * swingR * Math.max(0, sinP);

  // Arms swing opposite to the legs
  b.leftUpperArm.x = POSE.rest.upperArmX + sinP * g.armSwing;
  b.rightUpperArm.x = POSE.rest.upperArmX - sinP * g.armSwing;
  b.leftLowerArm.y = -(POSE.rest.lowerArmY + Math.max(0, sinP) * g.elbowBend);
  b.rightLowerArm.y = POSE.rest.lowerArmY + Math.max(0, -sinP) * g.elbowBend;

  return pose;
}

/** Add bone offsets (from sampleFidgetOffsets) onto a pose, scaled by weight. */
export function addPoseOffsets(pose, offsets, weight = 1) {
  for (const name of Object.keys(offsets || {})) {
    const bone = pose.bones[name];
    const o = offsets[name];
    if (!bone || !o) continue;
    bone.x += (o.x || 0) * weight;
    bone.y += (o.y || 0) * weight;
    bone.z += (o.z || 0) * weight;
  }
  return pose;
}

function buildActionTarget(actionName, idlePose, options = {}) {
  const target = clonePose(idlePose);

  if (actionName === 'cast') {
    const c = POSE.cast;
    target.hipsPos.z = c.lungeZ;
    target.hipsPos.y = c.hipsDropY;
    target.bones.spine.x = c.spineLeanX;
    target.bones.chest.x = c.chestLeanX;
    target.bones.chest.y = c.chestTwistY;
    target.bones.head.x = c.headCounterX;

    target.bones.rightUpperArm.x = c.rightUpperArmX;
    target.bones.rightUpperArm.y = c.rightUpperArmY;
    target.bones.rightUpperArm.z = c.rightUpperArmZ;
    target.bones.rightLowerArm.y = c.rightLowerArmY;
    target.bones.rightLowerArm.z = 0;

    target.bones.leftUpperArm.y = c.leftUpperArmY;
    target.bones.leftUpperArm.z = c.leftUpperArmZ;
    target.bones.leftLowerArm.y = c.leftLowerArmY;
    return target;
  }

  if (actionName === 'hit') {
    const h = POSE.hit;
    target.hipsPos.z = h.knockbackZ;
    target.hipsPos.y = h.hipsDropY;
    target.bones.spine.x = h.spineArchX;
    target.bones.chest.x = h.chestArchX;
    target.bones.head.x = h.headSnapX;

    target.bones.leftUpperArm.z = -h.upperArmFlinchZ;
    target.bones.leftUpperArm.y = h.upperArmFlinchY;
    target.bones.rightUpperArm.z = h.upperArmFlinchZ;
    target.bones.rightUpperArm.y = -h.upperArmFlinchY;

    target.bones.leftLowerArm.y = -h.lowerArmFlinchY;
    target.bones.rightLowerArm.y = h.lowerArmFlinchY;
    return target;
  }

  if (actionName === 'dodge') {
    const d = POSE.dodge;
    const dir = options.dir < 0 ? -1 : 1;
    target.hipsPos.x = dir * d.sidestepX;
    target.hipsPos.y = d.hipsDropY;

    // Rotating around +Z by negative angle leans +Y toward +X (into dir)
    target.bones.hips.z = -dir * d.hipsTiltZ;
    target.bones.spine.x = d.spineLeanX;
    target.bones.spine.z = -dir * d.spineTiltZ;
    target.bones.chest.z = -dir * d.chestTiltZ;
    target.bones.chest.y = -dir * d.chestTwistY;
    target.bones.head.z = dir * d.headCounterZ;

    target.bones.leftUpperArm.z = -d.upperArmTuckZ;
    target.bones.rightUpperArm.z = d.upperArmTuckZ;
    target.bones.leftLowerArm.y = -d.lowerArmTuckY;
    target.bones.rightLowerArm.y = d.lowerArmTuckY;
    return target;
  }

  if (actionName === 'victory') {
    const v = POSE.victory;
    target.bones.chest.x = v.chestLiftX;
    target.bones.head.x = v.headLiftX;
    target.bones.head.z = v.headTiltZ;

    target.bones.leftUpperArm.z = v.upperArmRaiseZ;
    target.bones.leftUpperArm.y = -v.upperArmForwardY;
    target.bones.rightUpperArm.z = -v.upperArmRaiseZ;
    target.bones.rightUpperArm.y = v.upperArmForwardY;

    target.bones.leftLowerArm.y = -v.lowerArmBendY;
    target.bones.leftLowerArm.z = 0;
    target.bones.rightLowerArm.y = v.lowerArmBendY;
    target.bones.rightLowerArm.z = 0;
    return target;
  }

  if (actionName === 'defeat') {
    const df = POSE.defeat;
    target.hipsPos.y = df.hipsDropY;
    target.hipsPos.z = df.hipsBackZ;

    target.bones.leftUpperLeg.x = df.upperLegKneelX;
    target.bones.rightUpperLeg.x = df.upperLegKneelX;
    target.bones.leftLowerLeg.x = df.lowerLegKneelX;
    target.bones.rightLowerLeg.x = df.lowerLegKneelX;

    target.bones.spine.x = df.spineSlumpX;
    target.bones.spine.z = df.spineSlumpZ;
    target.bones.chest.x = df.chestSlumpX;
    target.bones.head.x = df.headBowX;

    target.bones.leftUpperArm.x = df.upperArmDroopX;
    target.bones.leftUpperArm.z = -df.upperArmDroopZ;
    target.bones.rightUpperArm.x = df.upperArmDroopX;
    target.bones.rightUpperArm.z = df.upperArmDroopZ;

    target.bones.leftLowerArm.y = -df.lowerArmDroopY;
    target.bones.rightLowerArm.y = df.lowerArmDroopY;
    return target;
  }

  return target;
}

export function sampleActionPose(actionName, progress, idlePose, options = {}) {
  const expressions = { angry: 0, sad: 0, happy: 0 };
  const t = clamp01(progress);

  if (!ONE_SHOT_ACTIONS.has(actionName)) {
    return { pose: clonePose(idlePose), expressions };
  }

  const cfg = POSE[actionName];

  if (actionName === 'defeat') {
    const weight = easeInOutCubic(t);
    const target = buildActionTarget('defeat', idlePose, options);
    const pose = lerpPose(idlePose, target, weight);
    expressions.sad = easeOutCubic(t) * cfg.expressionWeight;
    return { pose, expressions };
  }

  if (actionName === 'slash') {
    const windupPose = clonePose(idlePose);
    windupPose.hipsPos.y = -0.04;
    windupPose.hipsPos.z = -0.1;
    windupPose.bones.spine.x = -0.06;
    windupPose.bones.chest.y = -0.36;
    windupPose.bones.head.y = 0.22;
    windupPose.bones.rightUpperArm.x = -0.32;
    windupPose.bones.rightUpperArm.y = -0.45;
    windupPose.bones.rightUpperArm.z = -0.85; // raised high right
    windupPose.bones.rightLowerArm.y = 0.55;
    windupPose.bones.rightLowerArm.z = 0;
    windupPose.bones.leftUpperArm.z = -0.95;
    windupPose.bones.leftLowerArm.y = -0.5;

    const sweepPose = clonePose(idlePose);
    sweepPose.hipsPos.y = -0.05;
    sweepPose.hipsPos.z = 0.58;
    sweepPose.bones.spine.x = 0.22;
    sweepPose.bones.chest.x = 0.16;
    sweepPose.bones.chest.y = 0.52;
    sweepPose.bones.head.x = -0.14;
    sweepPose.bones.head.y = -0.24;
    sweepPose.bones.rightUpperArm.x = 0.36;
    sweepPose.bones.rightUpperArm.y = 1.28;
    sweepPose.bones.rightUpperArm.z = 0.72; // diagonal follow-through lower-left
    sweepPose.bones.rightLowerArm.y = 0.18;
    sweepPose.bones.rightLowerArm.z = 0.05;
    sweepPose.bones.leftUpperArm.y = 0.35;
    sweepPose.bones.leftUpperArm.z = -0.9;
    sweepPose.bones.leftLowerArm.y = -0.55;

    let pose;
    if (t <= 0 || t >= 1) {
      pose = clonePose(idlePose);
    } else if (t < cfg.windupEnd) {
      pose = lerpPose(idlePose, windupPose, easeOutCubic(t / cfg.windupEnd));
    } else if (t < cfg.sweepEnd) {
      pose = lerpPose(
        windupPose,
        sweepPose,
        easeOutCubic((t - cfg.windupEnd) / (cfg.sweepEnd - cfg.windupEnd)),
      );
    } else {
      pose = lerpPose(
        sweepPose,
        idlePose,
        easeInOutCubic((t - cfg.sweepEnd) / (1 - cfg.sweepEnd)),
      );
    }
    expressions.angry =
      clamp01(phaseCurve(t, { attack: 0.26, hold: 0.36, release: 0.38 })) * cfg.expressionWeight;
    return { pose, expressions };
  }

  if (actionName === 'shoot') {
    const drawPose = clonePose(idlePose);
    drawPose.hipsPos.y = -0.03;
    drawPose.hipsPos.z = 0.12;
    drawPose.bones.spine.y = -0.22;
    drawPose.bones.chest.y = -0.46;
    drawPose.bones.head.y = 0.42;
    // Left arm raises bow straight forward
    drawPose.bones.leftUpperArm.x = 0;
    drawPose.bones.leftUpperArm.y = -1.35;
    drawPose.bones.leftUpperArm.z = -0.06;
    drawPose.bones.leftLowerArm.y = -0.08;
    drawPose.bones.leftLowerArm.z = 0;
    // Right arm bends back to pull bowstring toward cheek
    drawPose.bones.rightUpperArm.x = -0.05;
    drawPose.bones.rightUpperArm.y = -0.32;
    drawPose.bones.rightUpperArm.z = 0.12;
    drawPose.bones.rightLowerArm.y = 1.65;
    drawPose.bones.rightLowerArm.z = 0.06;

    const releasePose = clonePose(drawPose);
    releasePose.hipsPos.z = 0.04;
    releasePose.bones.leftUpperArm.x = -0.08; // subtle bow recoil
    releasePose.bones.rightUpperArm.y = -0.58;
    releasePose.bones.rightLowerArm.y = 0.88; // fingers release string

    let pose;
    if (t <= 0 || t >= 1) {
      pose = clonePose(idlePose);
    } else if (t < cfg.drawEnd) {
      pose = lerpPose(idlePose, drawPose, easeOutCubic(t / cfg.drawEnd));
    } else if (t < cfg.releaseEnd) {
      pose = lerpPose(
        drawPose,
        releasePose,
        easeOutCubic((t - cfg.drawEnd) / (cfg.releaseEnd - cfg.drawEnd)),
      );
    } else {
      pose = lerpPose(
        releasePose,
        idlePose,
        easeInOutCubic((t - cfg.releaseEnd) / (1 - cfg.releaseEnd)),
      );
    }
    expressions.angry =
      clamp01(phaseCurve(t, { attack: 0.3, hold: 0.35, release: 0.35 })) * cfg.expressionWeight;
    return { pose, expressions };
  }

  if (actionName === 'castBook') {
    const channelPose = clonePose(idlePose);
    channelPose.hipsPos.y = -0.02;
    channelPose.hipsPos.z = 0.16;
    channelPose.bones.spine.x = 0.1;
    channelPose.bones.chest.y = -0.18;
    channelPose.bones.head.y = 0.12;
    // Right hand lifts gracefully toward the floating grimoire beside right shoulder (keeping >= 0.35m clearance)
    channelPose.bones.rightUpperArm.x = -0.14;
    channelPose.bones.rightUpperArm.y = 0.82;
    channelPose.bones.rightUpperArm.z = 0.56;
    channelPose.bones.rightLowerArm.y = 0.62;
    channelPose.bones.rightLowerArm.z = 0;
    channelPose.bones.leftUpperArm.y = -0.35;
    channelPose.bones.leftUpperArm.z = -0.82;
    channelPose.bones.leftLowerArm.y = -0.5;

    const launchPose = clonePose(idlePose);
    launchPose.hipsPos.y = -0.04;
    launchPose.hipsPos.z = 0.52;
    launchPose.bones.spine.x = 0.18;
    launchPose.bones.chest.x = 0.15;
    launchPose.bones.chest.y = 0.24;
    launchPose.bones.head.x = -0.12;
    launchPose.bones.rightUpperArm.x = -0.1;
    launchPose.bones.rightUpperArm.y = 1.28;
    launchPose.bones.rightUpperArm.z = 0.08;
    launchPose.bones.rightLowerArm.y = 0.12;
    launchPose.bones.rightLowerArm.z = 0;
    launchPose.bones.leftUpperArm.y = 0.2;
    launchPose.bones.leftUpperArm.z = -1.0;
    launchPose.bones.leftLowerArm.y = -0.45;

    let pose;
    if (t <= 0 || t >= 1) {
      pose = clonePose(idlePose);
    } else if (t < cfg.channelEnd) {
      pose = lerpPose(idlePose, channelPose, easeOutCubic(t / cfg.channelEnd));
    } else if (t < cfg.launchEnd) {
      pose = lerpPose(
        channelPose,
        launchPose,
        easeOutCubic((t - cfg.channelEnd) / (cfg.launchEnd - cfg.channelEnd)),
      );
    } else {
      pose = lerpPose(
        launchPose,
        idlePose,
        easeInOutCubic((t - cfg.launchEnd) / (1 - cfg.launchEnd)),
      );
    }
    expressions.angry =
      clamp01(phaseCurve(t, { attack: 0.28, hold: 0.36, release: 0.36 })) * cfg.expressionWeight;
    return { pose, expressions };
  }
  const weight = phaseCurve(t, {
    attack: cfg.attack,
    hold: cfg.hold,
    release: cfg.release,
    attackEase: actionName === 'victory' ? easeOutBack : easeOutCubic,
    releaseEase: easeInOutCubic,
  });

  // Clamp expression weight separately so easeOutBack overshoot stays in [0, 1]
  const exprCurve = clamp01(
    phaseCurve(t, {
      attack: cfg.attack,
      hold: cfg.hold,
      release: cfg.release,
      attackEase: easeOutCubic,
      releaseEase: easeInOutSine,
    }),
  );

  const target = buildActionTarget(actionName, idlePose, options);
  const pose = lerpPose(idlePose, target, weight);

  if (actionName === 'victory') {
    const hopSpan = cfg.hopEndProgress || 0.68;
    const hop = t > 0 && t < hopSpan ? Math.sin(Math.PI * (t / hopSpan)) * cfg.hopY : 0;
    pose.hipsPos.y = idlePose.hipsPos.y + hop;
    expressions.happy = exprCurve * cfg.expressionWeight;
  } else if (actionName === 'cast') {
    expressions.angry = exprCurve * cfg.expressionWeight;
  } else if (actionName === 'hit') {
    expressions.sad = exprCurve * cfg.expressionWeight;
  }

  return { pose, expressions };
}

// --- VRM application helpers ---

function setVec3(target, x, y, z) {
  if (!target) return;
  if (typeof target.set === 'function') {
    target.set(x, y, z);
  } else {
    target.x = x;
    target.y = y;
    target.z = z;
  }
}

function resolveBones(vrm) {
  const map = {};
  const humanoid = vrm && vrm.humanoid;
  if (!humanoid || typeof humanoid.getNormalizedBoneNode !== 'function') {
    return map;
  }
  for (const name of BONE_NAMES) {
    map[name] = humanoid.getNormalizedBoneNode(name) || null;
  }
  return map;
}

// --- Stateful animator factory ---

export function createHeroAnimator(vrm, options = {}) {
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;
  const onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : null;

  const forwardSign = vrm && vrm.meta && vrm.meta.metaVersion === '0' ? -1 : 1;
  const bones = resolveBones(vrm);
  const hipsRest = bones.hips && bones.hips.position
    ? vec3(bones.hips.position.x, bones.hips.position.y, bones.hips.position.z)
    : vec3(0, 0, 0);

  let idleElapsed = 0;
  let walkPhase = 0;
  let moving = false;
  let requestedSpeed = GAIT.walkSpeed;
  let locoSpeed = 0; // smoothed speed (m/s)
  let turnRate = 0;
  let turnLean = 0;
  let fidgetCountdown = nextFidgetDelay(rng);
  let fidget = null; // { kind, elapsed, duration }
  let lastFidgetKind = null;
  let blinkCountdown = nextBlinkDelay(rng);
  let blinkElapsed = -1;

  let active = null; // { name, elapsed, duration, options, resolve, blendFrom, blendElapsed }
  let held = null; // { name, pose, expressions } for actions that hold their end pose (e.g. defeat)
  let lastPose = sampleIdlePose(0);
  let lastStateName = 'idle';

  function notifyState(nextName) {
    if (nextName === lastStateName) return;
    lastStateName = nextName;
    if (onStateChange) onStateChange(nextName);
  }

  function applyPose(pose, expressions, blinkWeight) {
    const oriented = applyForwardSign(pose, forwardSign);

    for (const name of BONE_NAMES) {
      const node = bones[name];
      const rot = oriented.bones[name];
      if (node && node.rotation && rot) {
        setVec3(node.rotation, rot.x, rot.y, rot.z);
      }
    }

    if (bones.hips && bones.hips.position) {
      setVec3(
        bones.hips.position,
        hipsRest.x + oriented.hipsPos.x,
        hipsRest.y + oriented.hipsPos.y,
        hipsRest.z + oriented.hipsPos.z,
      );
    }

    const exprMgr = vrm && vrm.expressionManager;
    if (exprMgr && typeof exprMgr.setValue === 'function') {
      let emotionActive = false;
      for (const exprName of ACTION_EXPRESSIONS) {
        const w = clamp01(expressions[exprName] || 0);
        if (w > 0.01) emotionActive = true;
        exprMgr.setValue(exprName, w);
      }
      exprMgr.setValue('blink', emotionActive ? 0 : clamp01(blinkWeight));
    }
  }

  function advanceBlink(delta) {
    if (blinkElapsed >= 0) {
      blinkElapsed += delta;
      if (blinkElapsed >= POSE.idle.blinkDurationSec) {
        blinkElapsed = -1;
        blinkCountdown = nextBlinkDelay(rng);
        return 0;
      }
      return sampleBlinkWeight(blinkElapsed, POSE.idle.blinkDurationSec);
    }

    blinkCountdown -= delta;
    if (blinkCountdown <= 0) {
      blinkElapsed = Math.max(0, -blinkCountdown);
      if (blinkElapsed >= POSE.idle.blinkDurationSec) {
        blinkElapsed = -1;
        blinkCountdown = nextBlinkDelay(rng);
        return 0;
      }
      return sampleBlinkWeight(blinkElapsed, POSE.idle.blinkDurationSec);
    }
    return 0;
  }

  function play(name, playOptions = {}) {
    if (name !== 'idle' && !ONE_SHOT_ACTIONS.has(name)) {
      return Promise.reject(
        new RangeError(
          `Unknown hero animation "${String(name)}". Expected one of: ${ANIMATION_NAMES.join(', ')}`,
        ),
      );
    }

    // Interrupt any running one-shot action cleanly so callers never hang
    if (active) {
      const prev = active;
      active = null;
      prev.resolve({ name: prev.name, interrupted: true });
    }
    held = null;
    fidget = null;

    if (name === 'idle') {
      notifyState('idle');
      return Promise.resolve({ name: 'idle', interrupted: false });
    }

    const baseDuration = POSE[name].durationSec;
    const isAttackAction = name === 'cast' || CLASS_ATTACK_SET.has(name);
    const duration =
      Number.isFinite(playOptions?.durationSec) && playOptions.durationSec > 0
        ? playOptions.durationSec
        : playOptions?.reducedMotion && isAttackAction
          ? REDUCED_MOTION_ATTACK_SEC
          : baseDuration;
    const normalizedOptions = name === 'dodge'
      ? { dir: playOptions && playOptions.dir < 0 ? -1 : 1 }
      : {};

    return new Promise((resolve) => {
      active = {
        name,
        elapsed: 0,
        duration,
        options: normalizedOptions,
        resolve,
        blendFrom: clonePose(lastPose),
        blendElapsed: 0,
      };
      notifyState(name);
    });
  }

  /** Legacy API: speed is a 0..1 fraction of walk speed. */
  function setMoving(nextMoving, speed = 1) {
    const frac = clamp01(Number.isFinite(speed) ? speed : 1);
    setLocomotion({ moving: nextMoving, speed: GAIT.walkSpeed * Math.max(0.5, frac) });
  }

  /** speed in world units/s (walk 2.6, run 5.6); turnRate in rad/s (+ = turning left). */
  function setLocomotion({ moving: nextMoving = false, speed = GAIT.walkSpeed, turnRate: nextTurn = 0 } = {}) {
    moving = Boolean(nextMoving);
    requestedSpeed = Number.isFinite(speed) && speed > 0 ? speed : GAIT.walkSpeed;
    turnRate = Number.isFinite(nextTurn) ? nextTurn : 0;
  }

  function update(delta) {
    if (!Number.isFinite(delta) || delta < 0) return;

    idleElapsed += delta;
    const blinkWeight = advanceBlink(delta);
    const idlePose = sampleIdlePose(idleElapsed);

    if (!active) {
      if (held) {
        lastPose = held.pose;
        applyPose(held.pose, held.expressions, blinkWeight);
        return;
      }

      // Smooth idle <-> walk <-> run blend (~0.2s), stride phase tied to ground speed
      locoSpeed = blendTowards(locoSpeed, moving ? requestedSpeed : 0, delta, GAIT.blendSec);
      if (!moving && locoSpeed < 0.05) locoSpeed = 0;
      turnLean = blendTowards(
        turnLean,
        moving ? turnLeanAngle(turnRate, locoSpeed) : 0,
        delta,
        0.2,
      );

      let basePose = idlePose;
      let moveWeight = 0;
      if (locoSpeed > 0) {
        walkPhase = advanceGaitPhase(walkPhase, locoSpeed, delta);
        moveWeight = clamp01(locoSpeed / (GAIT.walkSpeed * 0.6));
        const walkPose = sampleWalkPose(walkPhase, { speed: locoSpeed, turnLean });
        basePose = lerpPose(idlePose, walkPose, moveWeight);
      }

      // Random idle fidget every 6-10s (look around / adjust cloak / roll shoulder)
      if (!fidget && locoSpeed === 0) {
        fidgetCountdown -= delta;
        if (fidgetCountdown <= 0) {
          const kind = pickFidget(rng, lastFidgetKind);
          lastFidgetKind = kind;
          fidget = { kind, elapsed: 0, duration: FIDGET_DURATION_SEC[kind] };
        }
      }
      if (fidget) {
        fidget.elapsed += delta;
        if (fidget.elapsed >= fidget.duration) {
          fidget = null;
          fidgetCountdown = nextFidgetDelay(rng);
        } else {
          basePose = addPoseOffsets(
            clonePose(basePose),
            sampleFidgetOffsets(fidget.kind, fidget.elapsed / fidget.duration),
            1 - moveWeight,
          );
        }
      }

      lastPose = basePose;
      applyPose(basePose, { angry: 0, sad: 0, happy: 0 }, blinkWeight);
      return;
    }

    active.elapsed += delta;
    active.blendElapsed += delta;

    if (active.elapsed >= active.duration) {
      const finished = active;
      active = null;
      if (HOLD_END_ACTIONS.has(finished.name)) {
        const endSample = sampleActionPose(finished.name, 1, idlePose, finished.options);
        held = {
          name: finished.name,
          pose: endSample.pose,
          expressions: endSample.expressions,
        };
        lastPose = endSample.pose;
        applyPose(endSample.pose, endSample.expressions, blinkWeight);
        finished.resolve({ name: finished.name, interrupted: false });
        return;
      }
      lastPose = idlePose;
      applyPose(idlePose, { angry: 0, sad: 0, happy: 0 }, blinkWeight);
      notifyState('idle');
      finished.resolve({ name: finished.name, interrupted: false });
      return;
    }

    const progress = clamp01(active.elapsed / active.duration);
    const sampled = sampleActionPose(active.name, progress, idlePose, active.options);

    let finalPose = sampled.pose;
    const blendWindow = Math.min(POSE.blendSec, active.duration * 0.15);
    if (blendWindow > 0 && active.blendElapsed < blendWindow) {
      const alpha = easeOutCubic(active.blendElapsed / blendWindow);
      finalPose = lerpPose(active.blendFrom, sampled.pose, alpha);
    }

    lastPose = finalPose;
    applyPose(finalPose, sampled.expressions, blinkWeight);
  }

  // Apply initial resting pose immediately so frame 0 is never stuck in T-pose
  applyPose(lastPose, { angry: 0, sad: 0, happy: 0 }, 0);

  return {
    play,
    update,
    setMoving,
    setLocomotion,
    get isMoving() {
      return moving;
    },
    get locomotionSpeed() {
      return locoSpeed;
    },
    get gaitPhase() {
      return walkPhase;
    },
    get fidget() {
      return fidget ? fidget.kind : null;
    },
    get current() {
      if (active) return active.name;
      if (held) return held.name;
      return 'idle';
    },
  };
}
