import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createHeroAnimator,
  sampleIdlePose,
  sampleWalkPose,
} from '../js/three-d/hero-animator.js';

function createMockVec3(x = 0, y = 0, z = 0) {
  return {
    x, y, z,
    set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; return this; },
  };
}

function createMockVrm() {
  const names = [
    'hips', 'spine', 'chest', 'head',
    'leftShoulder', 'rightShoulder',
    'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm',
    'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg',
  ];
  const bones = Object.fromEntries(
    names.map((n) => [n, { rotation: createMockVec3(), position: createMockVec3(0, n === 'hips' ? 1 : 0, 0) }]),
  );
  const exprs = { blink: 0, angry: 0, sad: 0, happy: 0 };
  return {
    meta: { metaVersion: '1' },
    humanoid: { getNormalizedBoneNode: (n) => bones[n] || null },
    expressionManager: { setValue: (k, v) => { exprs[k] = v; }, getValue: (k) => exprs[k] ?? 0 },
    _bones: bones,
  };
}

test('sampleWalkPose swings opposite legs and arms, bends knees cleanly, and bounces hips', () => {
  const pQuarter = sampleWalkPose(Math.PI / 2, { speed: 2.6 });
  const pThreeQuarter = sampleWalkPose((3 * Math.PI) / 2, { speed: 2.6 });

  // Opposite leg swing between left and right
  assert.ok(pQuarter.bones.leftUpperLeg.x < -0.2);
  assert.ok(pQuarter.bones.rightUpperLeg.x > 0.2);
  assert.ok(Math.abs(pQuarter.bones.leftUpperLeg.x + pQuarter.bones.rightUpperLeg.x) < 1e-6);

  // Opposite phase reverses legs
  assert.ok(pThreeQuarter.bones.leftUpperLeg.x > 0.2);
  assert.ok(pThreeQuarter.bones.rightUpperLeg.x < -0.2);

  // Knees bend backward (+X >= 0), never hyperextend negative
  assert.ok(pQuarter.bones.leftLowerLeg.x >= 0 && pQuarter.bones.rightLowerLeg.x >= 0);
  // Knee folds mid-swing (leg passing under the body), i.e. at phase 0 / PI
  const pSwing = sampleWalkPose(0, { speed: 2.6 });
  assert.ok(pSwing.bones.leftLowerLeg.x > 0.2 || pSwing.bones.rightLowerLeg.x > 0.2);

  // Arms swing opposite to legs while keeping relaxed lowered Z angle
  assert.ok(pQuarter.bones.leftUpperArm.x > 0.1);
  assert.ok(pQuarter.bones.rightUpperArm.x < -0.1);
  assert.ok(pQuarter.bones.leftUpperArm.z < -0.9);
  assert.ok(pQuarter.bones.rightUpperArm.z > 0.9);

  // Speed=0 returns neutral resting pose
  const pZero = sampleWalkPose(1.2, { speed: 0 });
  const idle = sampleIdlePose(0);
  assert.ok(Math.abs(pZero.bones.leftUpperLeg.x - idle.bones.leftUpperLeg.x) < 1e-6);
});

test('createHeroAnimator setMoving(true/false) blends smoothly between walking stride and idle breathing', () => {
  const vrm = createMockVrm();
  const anim = createHeroAnimator(vrm, { rng: () => 0.5 });

  assert.equal(anim.isMoving, false);
  anim.setMoving(true);
  assert.equal(anim.isMoving, true);

  // Advance enough to ramp locomotion blend and hit stride peak
  let maxLegSwing = 0;
  for (let i = 0; i < 20; i += 1) {
    anim.update(0.04);
    maxLegSwing = Math.max(maxLegSwing, Math.abs(vrm._bones.leftUpperLeg.rotation.x));
  }
  assert.ok(maxLegSwing > 0.25, `Expected clear walk leg swing, got ${maxLegSwing}`);

  // Stop moving -> smoothly returns legs back near 0 (idle standing/breathing)
  anim.setMoving(false);
  assert.equal(anim.isMoving, false);
  for (let i = 0; i < 15; i += 1) {
    anim.update(0.04);
  }
  assert.ok(Math.abs(vrm._bones.leftUpperLeg.rotation.x) < 0.03);
  assert.ok(Math.abs(vrm._bones.rightUpperLeg.rotation.x) < 0.03);
});
