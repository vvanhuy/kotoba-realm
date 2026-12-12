import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POSE,
  ANIMATION_NAMES,
  CLASS_ATTACK_NAMES,
  REDUCED_MOTION_ATTACK_SEC,
  selectAttackAnimationForJob,
  clamp01,
  lerp,
  easeOutCubic,
  easeInOutCubic,
  easeOutBack,
  easeInOutSine,
  phaseCurve,
  lerpPose,
  applyForwardSign,
  nextBlinkDelay,
  sampleBlinkWeight,
  sampleIdlePose,
  sampleActionPose,
  createHeroAnimator,
} from '../js/three-d/hero-animator.js';

function createMockVec3(x = 0, y = 0, z = 0) {
  return {
    x,
    y,
    z,
    set(nx, ny, nz) {
      this.x = nx;
      this.y = ny;
      this.z = nz;
      return this;
    },
  };
}

function createMockVrm({ metaVersion = '1', hipsPos = [0, 1.0, 0] } = {}) {
  const boneNames = [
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
  ];
  const bones = Object.fromEntries(
    boneNames.map((name) => [
      name,
      {
        rotation: createMockVec3(0, 0, 0),
        position: name === 'hips'
          ? createMockVec3(hipsPos[0], hipsPos[1], hipsPos[2])
          : createMockVec3(0, 0, 0),
      },
    ]),
  );

  const expressions = { blink: 0, angry: 0, sad: 0, happy: 0 };

  return {
    meta: { metaVersion },
    humanoid: {
      getNormalizedBoneNode(name) {
        return bones[name] || null;
      },
    },
    expressionManager: {
      setValue(name, value) {
        expressions[name] = Math.max(0, Math.min(1, value));
      },
      getValue(name) {
        return expressions[name] ?? 0;
      },
    },
    _bones: bones,
    _expressions: expressions,
  };
}

test('POSE object exports tuning constants and ANIMATION_NAMES covers all states', () => {
  assert.ok(POSE && typeof POSE === 'object');
  assert.ok(POSE.rest.upperArmZ > 1.0 && POSE.rest.upperArmZ < 1.4); // ~70 deg
  assert.ok(POSE.rest.lowerArmY > 0);
  assert.equal(POSE.idle.breathHz, 0.25);
  assert.equal(POSE.cast.lungeZ, 0.6);
  assert.equal(POSE.dodge.sidestepX, 0.8);
  assert.ok(POSE.hit.knockbackZ < 0);
  assert.deepEqual(ANIMATION_NAMES, ['idle', 'cast', 'hit', 'dodge', 'victory', 'defeat']);
  assert.ok(POSE.defeat && POSE.defeat.durationSec >= 0.8 && POSE.defeat.durationSec <= 1.0);
});

test('pure easing and interpolation helpers respect endpoints and monotonicity', () => {
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(0.4), 0.4);
  assert.equal(clamp01(1.8), 1);

  assert.equal(lerp(10, 20, 0), 10);
  assert.equal(lerp(10, 20, 0.5), 15);
  assert.equal(lerp(10, 20, 1), 20);

  for (const fn of [easeOutCubic, easeInOutCubic, easeInOutSine]) {
    assert.equal(fn(0), 0);
    assert.equal(fn(1), 1);
    assert.ok(fn(0.25) < fn(0.5));
    assert.ok(fn(0.5) < fn(0.75));
  }

  assert.equal(easeOutBack(0), 0);
  assert.ok(Math.abs(easeOutBack(1) - 1) < 1e-9);
  assert.ok(easeOutBack(0.65) > 1); // slight overshoot characteristic of easeOutBack
});

test('phaseCurve starts at 0, peaks at 1 during hold, and returns to 0', () => {
  const cfg = { attack: 0.3, hold: 0.2, release: 0.5 };
  assert.equal(phaseCurve(0, cfg), 0);
  assert.equal(phaseCurve(0.3, cfg), 1);
  assert.equal(phaseCurve(0.4, cfg), 1);
  assert.equal(phaseCurve(0.5, cfg), 1);
  assert.equal(phaseCurve(1, cfg), 0);
  assert.ok(phaseCurve(0.15, cfg) > 0 && phaseCurve(0.15, cfg) < 1);
  assert.ok(phaseCurve(0.75, cfg) > 0 && phaseCurve(0.75, cfg) < 1);
});

test('lerpPose interpolates bone rotations and hips position offset', () => {
  const poseA = {
    hipsPos: { x: 0, y: 0, z: 0 },
    bones: {
      spine: { x: 0, y: 0, z: 0 },
      leftUpperArm: { x: 0, y: 0, z: -1 },
    },
  };
  const poseB = {
    hipsPos: { x: 0.8, y: -0.1, z: 0.6 },
    bones: {
      spine: { x: 0.4, y: 0.2, z: -0.2 },
      leftUpperArm: { x: 0.2, y: 0.4, z: 1 },
    },
  };

  const mid = lerpPose(poseA, poseB, 0.5);
  assert.ok(Math.abs(mid.hipsPos.x - 0.4) < 1e-9);
  assert.ok(Math.abs(mid.hipsPos.y - -0.05) < 1e-9);
  assert.ok(Math.abs(mid.hipsPos.z - 0.3) < 1e-9);
  assert.ok(Math.abs(mid.bones.spine.x - 0.2) < 1e-9);
  assert.ok(Math.abs(mid.bones.leftUpperArm.z - 0) < 1e-9);
});

test('applyForwardSign flips x/z translations and x/z rotations for VRM 0.x while preserving y', () => {
  const sample = {
    hipsPos: { x: 0.8, y: -0.05, z: 0.6 },
    bones: {
      spine: { x: 0.2, y: 0.3, z: -0.15 },
    },
  };

  const v1 = applyForwardSign(sample, 1);
  assert.deepEqual(v1, sample);

  const v0 = applyForwardSign(sample, -1);
  assert.equal(v0.hipsPos.x, -0.8);
  assert.equal(v0.hipsPos.y, -0.05);
  assert.equal(v0.hipsPos.z, -0.6);
  assert.equal(v0.bones.spine.x, -0.2);
  assert.equal(v0.bones.spine.y, 0.3);
  assert.equal(v0.bones.spine.z, 0.15);
});

test('blink helpers sample delay in [2, 5]s and pulse smoothly', () => {
  assert.equal(nextBlinkDelay(() => 0), 2);
  assert.equal(nextBlinkDelay(() => 0.5), 3.5);
  assert.equal(nextBlinkDelay(() => 1), 5);

  const dur = POSE.idle.blinkDurationSec;
  assert.equal(sampleBlinkWeight(-0.01, dur), 0);
  assert.equal(sampleBlinkWeight(0, dur), 0);
  assert.ok(sampleBlinkWeight(dur * 0.4, dur) > 0.8);
  assert.equal(sampleBlinkWeight(dur, dur), 0);
  assert.equal(sampleBlinkWeight(dur + 0.1, dur), 0);
});

test('sampleIdlePose lowers arms ~70 deg, bends elbows, and breathes at ~0.25Hz', () => {
  const p0 = sampleIdlePose(0);
  const pQuarter = sampleIdlePose(1.0); // 1/4 of 4s cycle -> sin(pi/2) = +1
  const pThreeQuarter = sampleIdlePose(3.0); // 3/4 of 4s cycle -> sin(3pi/2) = -1

  // Resting arm angles (~70 deg = ~1.22 rad)
  assert.ok(Math.abs(p0.bones.leftUpperArm.z + POSE.rest.upperArmZ) < 1e-9);
  assert.ok(Math.abs(p0.bones.rightUpperArm.z - POSE.rest.upperArmZ) < 1e-9);
  assert.ok(p0.bones.leftLowerArm.y < 0);
  assert.ok(p0.bones.rightLowerArm.y > 0);

  // Breathing oscillates chest/spine X and hips Y symmetrically
  assert.ok(pQuarter.bones.chest.x > p0.bones.chest.x);
  assert.ok(pThreeQuarter.bones.chest.x < p0.bones.chest.x);
  assert.ok(pQuarter.bones.spine.x > pThreeQuarter.bones.spine.x);
  assert.ok(pQuarter.hipsPos.y > pThreeQuarter.hipsPos.y);
});

test('sampleActionPose covers cast, hit, dodge (dir +1/-1), and victory and returns to idle at t=1', () => {
  const idle = sampleIdlePose(0);

  // cast: forward lunge ~0.6, lean forward, right arm raised forward, angry expression
  const castPeak = sampleActionPose('cast', 0.45, idle);
  assert.ok(Math.abs(castPeak.pose.hipsPos.z - POSE.cast.lungeZ) < 1e-6);
  assert.ok(castPeak.pose.bones.spine.x > 0);
  assert.ok(castPeak.pose.bones.rightUpperArm.y > 1.0);
  assert.ok(castPeak.expressions.angry > 0.5);
  const castEnd = sampleActionPose('cast', 1, idle);
  assert.ok(Math.abs(castEnd.pose.hipsPos.z - idle.hipsPos.z) < 1e-9);
  assert.equal(castEnd.expressions.angry, 0);

  // hit: knockback negative Z, arch back negative X, sad expression
  const hitPeak = sampleActionPose('hit', 0.3, idle);
  assert.ok(hitPeak.pose.hipsPos.z < -0.2);
  assert.ok(hitPeak.pose.bones.spine.x < -0.1);
  assert.ok(hitPeak.expressions.sad > 0.5);
  const hitEnd = sampleActionPose('hit', 1, idle);
  assert.ok(Math.abs(hitEnd.pose.hipsPos.z - idle.hipsPos.z) < 1e-9);
  assert.equal(hitEnd.expressions.sad, 0);

  // dodge: dir = 1 (default) vs dir = -1 mirror hips X and body Z tilt
  const dodgeRight = sampleActionPose('dodge', 0.4, idle);
  const dodgeLeft = sampleActionPose('dodge', 0.4, idle, { dir: -1 });
  assert.ok(Math.abs(dodgeRight.pose.hipsPos.x - POSE.dodge.sidestepX) < 1e-6);
  assert.ok(Math.abs(dodgeLeft.pose.hipsPos.x + POSE.dodge.sidestepX) < 1e-6);
  assert.ok(dodgeRight.pose.bones.spine.z < 0); // leans toward +X
  assert.ok(dodgeLeft.pose.bones.spine.z > 0);  // leans toward -X
  assert.ok(Math.abs(dodgeRight.pose.bones.spine.z + dodgeLeft.pose.bones.spine.z) < 1e-9);
  assert.ok(Math.abs(dodgeRight.pose.bones.hips.z + dodgeLeft.pose.bones.hips.z) < 1e-9);
  const dodgeEnd = sampleActionPose('dodge', 1, idle, { dir: -1 });
  assert.ok(Math.abs(dodgeEnd.pose.hipsPos.x - idle.hipsPos.x) < 1e-9);

  // victory: both arms raised above horizontal, happy expression
  const victoryPeak = sampleActionPose('victory', 0.5, idle);
  assert.ok(victoryPeak.pose.bones.leftUpperArm.z > 0.5);
  assert.ok(victoryPeak.pose.bones.rightUpperArm.z < -0.5);
  assert.ok(victoryPeak.expressions.happy > 0.5);
  const victoryEnd = sampleActionPose('victory', 1, idle);
  assert.equal(victoryEnd.expressions.happy, 0);
});

test('createHeroAnimator initializes in resting pose, blinks on 2-5s timer, and handles play() lifecycle', async () => {
  const vrm = createMockVrm({ hipsPos: [0, 1.05, 0] });
  const states = [];
  // rng always returns 0 -> blink interval is exactly 2.0s
  const animator = createHeroAnimator(vrm, {
    rng: () => 0,
    onStateChange: (s) => states.push(s),
  });

  // Immediately out of T-pose on construction
  assert.equal(animator.current, 'idle');
  assert.ok(vrm._bones.leftUpperArm.rotation.z < -1.0);
  assert.ok(vrm._bones.rightUpperArm.rotation.z > 1.0);

  // Advance to 2.06s -> inside blink pulse
  animator.update(2.0);
  assert.equal(vrm._expressions.blink, 0);
  animator.update(0.06);
  assert.ok(vrm._expressions.blink > 0.5);
  animator.update(0.2);
  assert.equal(vrm._expressions.blink, 0);

  // Play cast -> resolves after duration and returns to idle
  let resolved = null;
  const pCast = animator.play('cast').then((res) => {
    resolved = res;
  });
  assert.equal(animator.current, 'cast');

  // Mid-cast check (after blend window)
  animator.update(0.32);
  assert.ok(vrm._bones.hips.position.z > 0.4);
  assert.ok(vrm._expressions.angry > 0.5);
  assert.equal(resolved, null);

  // Finish cast
  animator.update(0.45);
  await pCast;
  assert.deepEqual(resolved, { name: 'cast', interrupted: false });
  assert.equal(animator.current, 'idle');
  assert.equal(vrm._expressions.angry, 0);
  assert.ok(Math.abs(vrm._bones.hips.position.z) < 1e-6);
  assert.deepEqual(states, ['cast', 'idle']);
});

test('createHeroAnimator play(dodge, { dir }) moves hips and leans according to dir', async () => {
  const vrm = createMockVrm({ hipsPos: [0, 1.0, 0] });
  const animator = createHeroAnimator(vrm, { rng: () => 0.5 });

  // Default dir = 1
  const p1 = animator.play('dodge');
  animator.update(0.25);
  const posX1 = vrm._bones.hips.position.x;
  const tiltZ1 = vrm._bones.spine.rotation.z;
  assert.ok(posX1 > 0.5);
  assert.ok(tiltZ1 < -0.05);
  animator.update(0.4);
  await p1;

  // Explicit dir = -1
  const p2 = animator.play('dodge', { dir: -1 });
  animator.update(0.25);
  const posX2 = vrm._bones.hips.position.x;
  const tiltZ2 = vrm._bones.spine.rotation.z;
  assert.ok(posX2 < -0.5);
  assert.ok(tiltZ2 > 0.05);
  assert.ok(Math.abs(posX1 + posX2) < 1e-6);
  assert.ok(Math.abs(tiltZ1 + tiltZ2) < 1e-6);
  animator.update(0.4);
  await p2;
  assert.equal(animator.current, 'idle');
  assert.ok(Math.abs(vrm._bones.hips.position.x) < 1e-6);
});

test('calling play() during an active action interrupts previous action and resolves its Promise', async () => {
  const vrm = createMockVrm();
  const animator = createHeroAnimator(vrm, { rng: () => 0.5 });

  const pCast = animator.play('cast');
  animator.update(0.2);
  assert.equal(animator.current, 'cast');

  // Interrupt with hit
  const pHit = animator.play('hit');
  const castResult = await pCast;
  assert.deepEqual(castResult, { name: 'cast', interrupted: true });
  assert.equal(animator.current, 'hit');

  // Advance past blend into hit peak -> angry cleared, sad active
  animator.update(0.18);
  assert.equal(vrm._expressions.angry, 0);
  assert.ok(vrm._expressions.sad > 0.5);

  // Finish hit
  animator.update(0.5);
  const hitResult = await pHit;
  assert.deepEqual(hitResult, { name: 'hit', interrupted: false });
  assert.equal(animator.current, 'idle');
  assert.equal(vrm._expressions.sad, 0);
});

test('invalid action name rejects with RangeError and VRM 0.x flips forward axis', async () => {
  const vrm0 = createMockVrm({ metaVersion: '0', hipsPos: [0, 1.0, 0] });
  const animator = createHeroAnimator(vrm0, { rng: () => 0.5 });

  await assert.rejects(() => animator.play('dance'), RangeError);
  assert.equal(animator.current, 'idle');

  // VRM 0.x faces -Z, so cast lunge moves hips toward -Z
  const p = animator.play('cast');
  animator.update(0.32);
  assert.ok(vrm0._bones.hips.position.z < -0.4);
  animator.update(0.5);
  await p;
});

test('defeat animation (~0.9s) kneels, slumps with sad expression, resolves Promise, and holds final pose', async () => {
  const vrm = createMockVrm({ hipsPos: [0, 1.05, 0] });
  const animator = createHeroAnimator(vrm, { rng: () => 0.5 });

  const pDefeat = animator.play('defeat');
  assert.equal(animator.current, 'defeat');

  // Halfway through defeat -> dropping toward knees
  animator.update(0.45);
  assert.ok(vrm._bones.hips.position.y < 1.0);
  assert.ok(vrm._bones.leftLowerLeg.rotation.x > 0.3);
  assert.ok(vrm._expressions.sad > 0.3);

  // Complete defeat (~0.9s)
  animator.update(0.55);
  const res = await pDefeat;
  assert.deepEqual(res, { name: 'defeat', interrupted: false });

  const finalHipsY = vrm._bones.hips.position.y;
  const finalKneeX = vrm._bones.leftLowerLeg.rotation.x;
  const finalSpineX = vrm._bones.spine.rotation.x;
  assert.ok(finalHipsY < 0.75, `Expected kneeling hips drop, got ${finalHipsY}`);
  assert.ok(finalKneeX > 1.0);
  assert.ok(finalSpineX > 0.15);
  assert.ok(vrm._expressions.sad > 0.7);
  assert.equal(animator.current, 'defeat');

  // Further updates MUST hold the final defeat pose instead of snapping back to idle
  animator.update(1.2);
  assert.equal(animator.current, 'defeat');
  assert.ok(Math.abs(vrm._bones.hips.position.y - finalHipsY) < 1e-6);
  assert.ok(Math.abs(vrm._bones.leftLowerLeg.rotation.x - finalKneeX) < 1e-6);
  assert.ok(vrm._expressions.sad > 0.7);

  // Explicitly playing idle releases the held pose
  await animator.play('idle');
  animator.update(0.1);
  assert.equal(animator.current, 'idle');
  assert.equal(vrm._expressions.sad, 0);
});

test('selectAttackAnimationForJob picks class-specific attack and shortens to 0.2s under reduced motion', () => {
  assert.deepEqual(CLASS_ATTACK_NAMES, ['slash', 'shoot', 'castBook']);
  assert.equal(REDUCED_MOTION_ATTACK_SEC, 0.2);

  const sword = selectAttackAnimationForJob('swordsman');
  assert.equal(sword.job, 'swordsman');
  assert.equal(sword.actionName, 'slash');
  assert.equal(sword.durationSec, 0.5);
  assert.equal(sword.fxType, 'slashTrail');
  assert.equal(sword.projectileKind, 'slash');

  const swordZh = selectAttackAnimationForJob('劍士');
  assert.equal(swordZh.actionName, 'slash');

  const archer = selectAttackAnimationForJob('archer');
  assert.equal(archer.job, 'archer');
  assert.equal(archer.actionName, 'shoot');
  assert.ok(archer.durationSec >= 0.5 && archer.durationSec <= 0.8);
  assert.equal(archer.fxType, 'arrow');
  assert.equal(archer.projectileKind, 'arrow');
  assert.equal(selectAttackAnimationForJob('弓手').actionName, 'shoot');

  const mage = selectAttackAnimationForJob('mage');
  assert.equal(mage.job, 'mage');
  assert.equal(mage.actionName, 'castBook');
  assert.ok(mage.durationSec >= 0.5 && mage.durationSec <= 0.8);
  assert.equal(mage.fxType, 'letterOrb');
  assert.equal(mage.projectileKind, 'orb');
  assert.equal(selectAttackAnimationForJob('法師').actionName, 'castBook');

  // Unknown job falls back safely to swordsman
  assert.equal(selectAttackAnimationForJob('unknown').actionName, 'slash');

  // Reduced motion shortens every class attack to 0.2s
  for (const job of ['swordsman', 'archer', 'mage']) {
    const rm = selectAttackAnimationForJob(job, { reducedMotion: true });
    assert.equal(rm.durationSec, 0.2);
    assert.ok(rm.launchDelayMs <= 90);
  }
});

test('sampleActionPose animates slash (diagonal swing), shoot (draw->release), and castBook (reach toward book)', () => {
  const idle = sampleIdlePose(0);

  // Slash: windup raises right arm above horizontal (z < 0), sweep swings diagonally forward/across (z > 0.3, y > 0.5)
  const slashWindup = sampleActionPose('slash', 0.2, idle);
  const slashSweep = sampleActionPose('slash', 0.5, idle);
  const slashEnd = sampleActionPose('slash', 1, idle);
  assert.ok(slashWindup.pose.bones.rightUpperArm.z < 0, 'slash windup should raise right arm');
  assert.ok(slashSweep.pose.bones.rightUpperArm.y > 0.6, 'slash sweep should swing arm forward/across');
  assert.ok(slashSweep.pose.hipsPos.z > 0.25, 'slash sweep should lunge forward');
  assert.ok(slashSweep.expressions.angry > 0.4);
  assert.ok(Math.abs(slashEnd.pose.hipsPos.z - idle.hipsPos.z) < 1e-6);

  // Shoot: draw extends left bow arm forward and bends right elbow back; release opens right elbow
  const shootDraw = sampleActionPose('shoot', 0.44, idle);
  const shootRelease = sampleActionPose('shoot', 0.62, idle);
  const shootEnd = sampleActionPose('shoot', 1, idle);
  assert.ok(shootDraw.pose.bones.leftUpperArm.y < -0.8, 'bow arm (left) aims forward');
  assert.ok(shootDraw.pose.bones.rightLowerArm.y > 1.0, 'right arm pulls bowstring back');
  assert.ok(
    shootRelease.pose.bones.rightLowerArm.y < shootDraw.pose.bones.rightLowerArm.y,
    'release opens drawing elbow',
  );
  assert.ok(Math.abs(shootEnd.pose.bones.leftUpperArm.y - idle.bones.leftUpperArm.y) < 1e-6);

  // CastBook: channels toward right-side floating grimoire then thrusts forward
  const castChannel = sampleActionPose('castBook', 0.32, idle);
  const castLaunch = sampleActionPose('castBook', 0.58, idle);
  const castEnd = sampleActionPose('castBook', 1, idle);
  assert.ok(castChannel.pose.bones.rightUpperArm.y > 0.3, 'right arm reaches toward book');
  assert.ok(castChannel.pose.bones.rightUpperArm.z < idle.bones.rightUpperArm.z);
  assert.ok(castLaunch.pose.bones.rightUpperArm.y > castChannel.pose.bones.rightUpperArm.y);
  assert.ok(castLaunch.pose.hipsPos.z > 0.2);
  assert.ok(Math.abs(castEnd.pose.hipsPos.z - idle.hipsPos.z) < 1e-6);
});

test('createHeroAnimator plays class attacks and respects reducedMotion=true (0.2s duration)', async () => {
  const vrm = createMockVrm({ hipsPos: [0, 1.0, 0] });
  const animator = createHeroAnimator(vrm, { rng: () => 0.5 });

  // Normal slash takes 0.5s
  let slashDone = false;
  const pSlash = animator.play('slash').then(() => {
    slashDone = true;
  });
  animator.update(0.25);
  await Promise.resolve();
  assert.equal(slashDone, false);
  assert.equal(animator.current, 'slash');
  animator.update(0.26);
  await pSlash;
  assert.equal(slashDone, true);
  assert.equal(animator.current, 'idle');

  // Reduced motion shortens slash, shoot, castBook to 0.2s
  for (const act of ['slash', 'shoot', 'castBook']) {
    let done = false;
    const p = animator.play(act, { reducedMotion: true }).then(() => {
      done = true;
    });
    animator.update(0.12);
    await Promise.resolve();
    assert.equal(done, false, `${act} should still be playing at 0.12s`);
    animator.update(0.09);
    await p;
    assert.equal(done, true, `${act} should finish by 0.21s in reduced motion`);
    assert.equal(animator.current, 'idle');
  }
});

// --- Lively locomotion (gait) ---

import { GAIT as GAIT_CFG } from '../js/three-d/gait.js';
import { sampleWalkPose } from '../js/three-d/hero-animator.js';

test('sampleWalkPose: arms swing against legs, hips twist against chest, torso leans more when running', () => {
  const walk = sampleWalkPose(Math.PI / 2, { speed: GAIT_CFG.walkSpeed });
  const run = sampleWalkPose(Math.PI / 2, { speed: GAIT_CFG.runSpeed });
  // at sinP = 1 the left leg is forward (negative x) while left arm swings back (positive delta)
  assert.ok(walk.bones.leftUpperLeg.x < 0 && walk.bones.rightUpperLeg.x > 0);
  assert.ok(walk.bones.leftUpperArm.x > POSE.rest.upperArmX && walk.bones.rightUpperArm.x < POSE.rest.upperArmX);
  assert.ok(Math.sign(walk.bones.hips.y) === -Math.sign(walk.bones.chest.y));
  assert.ok(run.bones.spine.x > walk.bones.spine.x * 2);
  assert.ok(run.bones.leftUpperLeg.x < walk.bones.leftUpperLeg.x);
});

test('sampleWalkPose: knee folds while swinging, head nods twice per cycle, turns bank the torso', () => {
  const swing = sampleWalkPose(0, { speed: GAIT_CFG.walkSpeed }); // left leg mid-swing under body
  assert.ok(swing.bones.leftLowerLeg.x > swing.bones.rightLowerLeg.x);
  assert.ok(swing.bones.leftLowerLeg.x > 0.5);
  const h0 = sampleWalkPose(0).bones.head.x;
  const h1 = sampleWalkPose(Math.PI).bones.head.x; // half a cycle later = same (2 nods per cycle)
  const hq = sampleWalkPose(Math.PI / 2).bones.head.x;
  assert.ok(Math.abs(h0 - h1) < 1e-9);
  assert.ok(Math.abs(h0 - hq) > 0.02);
  const left = sampleWalkPose(1, { speed: 4, turnLean: 0.2 });
  const right = sampleWalkPose(1, { speed: 4, turnLean: -0.2 });
  assert.ok(left.bones.spine.z < 0 && right.bones.spine.z > 0);
});

test('createHeroAnimator blends idle -> walk -> run -> idle smoothly with ground-matched stride', () => {
  const vrm = createMockVrm();
  const animator = createHeroAnimator(vrm, { rng: () => 0.5 });
  animator.setLocomotion({ moving: true, speed: GAIT_CFG.walkSpeed });
  for (let i = 0; i < 12; i += 1) animator.update(0.2 / 12);
  assert.ok(animator.locomotionSpeed > GAIT_CFG.walkSpeed * 0.9, 'walk reached within 0.2s');
  animator.setLocomotion({ moving: true, speed: GAIT_CFG.runSpeed });
  for (let i = 0; i < 12; i += 1) animator.update(0.2 / 12);
  assert.ok(animator.locomotionSpeed > GAIT_CFG.runSpeed * 0.93, 'run reached within 0.2s');
  const lean = vrm._bones.spine.rotation.x;
  assert.ok(lean > 0.08, `running lean ${lean}`);
  animator.setLocomotion({ moving: false });
  for (let i = 0; i < 40; i += 1) animator.update(0.02);
  assert.equal(animator.locomotionSpeed, 0);
});

test('idle fidget fires every 6-10s only while standing still, then ends', () => {
  const vrm = createMockVrm();
  const animator = createHeroAnimator(vrm, { rng: () => 0.5 });
  let sawFidget = false;
  let t = 0;
  while (t < 10.2) {
    animator.update(0.05);
    t += 0.05;
    if (animator.fidget) sawFidget = true;
  }
  assert.ok(sawFidget, 'a fidget starts within 10s');
  for (let i = 0; i < 100; i += 1) animator.update(0.05); // finishes
  // moving cancels fidget start
  const a2 = createHeroAnimator(createMockVrm(), { rng: () => 0 });
  a2.setLocomotion({ moving: true, speed: GAIT_CFG.walkSpeed });
  for (let i = 0; i < 400; i += 1) a2.update(0.05);
  assert.equal(a2.fidget, null);
});
