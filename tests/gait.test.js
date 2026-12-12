import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAIT,
  advanceGaitPhase,
  blendTowards,
  chooseLocomotionSpeed,
  fidgetEnvelope,
  gaitPhaseRate,
  nextFidgetDelay,
  pickFidget,
  sampleFidgetOffsets,
  sampleGaitParams,
  smoothAngle,
  stepLength,
  turnLeanAngle,
  wrapAngle,
  FIDGET_KINDS,
} from '../js/three-d/gait.js';

test('stride cycle matches ground speed so planted feet do not slide', () => {
  for (const v of [1.2, GAIT.walkSpeed, 4, GAIT.runSpeed]) {
    const rate = gaitPhaseRate(v);
    // one step = half a cycle (π rad); distance covered in that time must equal one step length
    const stepTime = Math.PI / rate;
    assert.ok(Math.abs(v * stepTime - stepLength(v)) < 1e-9, `speed ${v}`);
    // planted foot: leg swings ±A around the hip, covering stepLength per half cycle
    const p = sampleGaitParams(v);
    const footTravel = 2 * GAIT.legLength * Math.sin(p.legSwing);
    assert.ok(Math.abs(footTravel - stepLength(v)) < 1e-6, `foot travel at ${v}`);
  }
  assert.equal(gaitPhaseRate(0), 0);
});

test('amplitudes grow with speed (lean, arm swing, knee bend, bob)', () => {
  const w = sampleGaitParams(GAIT.walkSpeed);
  const r = sampleGaitParams(GAIT.runSpeed);
  assert.ok(r.spineLean > w.spineLean * 2);
  assert.ok(r.armSwing > w.armSwing);
  assert.ok(r.kneeBend > w.kneeBend);
  assert.ok(r.hipsBob > w.hipsBob);
  assert.ok(r.legSwing > w.legSwing);
  assert.ok(w.hipsYaw > 0 && w.hipsRoll > 0 && w.headBob > 0 && w.heelLift > 0);
});

test('advanceGaitPhase wraps within one cycle', () => {
  let phase = 0;
  for (let i = 0; i < 500; i += 1) {
    phase = advanceGaitPhase(phase, GAIT.runSpeed, 0.016);
    assert.ok(phase >= 0 && phase < Math.PI * 2);
  }
});

test('blendTowards reaches ~95% of target within 0.2s and is frame-rate independent', () => {
  let a = 0;
  for (let i = 0; i < 12; i += 1) a = blendTowards(a, 4, 0.2 / 12);
  assert.ok(a > 4 * 0.94 && a < 4 * 0.97, `got ${a}`);
  let b = 0;
  for (let i = 0; i < 24; i += 1) b = blendTowards(b, 4, 0.2 / 24);
  assert.ok(Math.abs(a - b) < 1e-9);
});

test('run only when the target is farther than 4 m', () => {
  assert.equal(chooseLocomotionSpeed(3.9), GAIT.walkSpeed);
  assert.equal(chooseLocomotionSpeed(4), GAIT.walkSpeed);
  assert.equal(chooseLocomotionSpeed(4.01), GAIT.runSpeed);
});

test('turn lean leans into the turn, is clamped, and grows with speed', () => {
  assert.ok(turnLeanAngle(3, GAIT.runSpeed) > turnLeanAngle(3, GAIT.walkSpeed));
  assert.equal(Math.sign(turnLeanAngle(-2, 4)), -1);
  assert.ok(Math.abs(turnLeanAngle(100, GAIT.runSpeed)) <= 0.28);
  assert.equal(turnLeanAngle(0, 4), 0);
});

test('smoothAngle takes the shortest arc and converges', () => {
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9 || Math.abs(wrapAngle(Math.PI * 3) + Math.PI) < 1e-9);
  let a = 3.0;
  for (let i = 0; i < 60; i += 1) a = smoothAngle(a, -3.0, 0.016);
  // shortest path from 3.0 to -3.0 crosses π, so angle keeps increasing past π
  assert.ok(Math.abs(wrapAngle(a - -3.0)) < 0.02);
});

test('idle fidget delay is 6–10s, kinds rotate, offsets start and end at zero', () => {
  assert.equal(nextFidgetDelay(() => 0), 6);
  assert.equal(nextFidgetDelay(() => 1), 10);
  const seen = new Set();
  let last = null;
  for (let i = 0; i < 30; i += 1) {
    const k = pickFidget(() => (i % 10) / 10, last);
    assert.ok(FIDGET_KINDS.includes(k));
    assert.notEqual(k, last);
    seen.add(k);
    last = k;
  }
  assert.equal(seen.size, 3);
  assert.equal(fidgetEnvelope(0), 0);
  assert.equal(fidgetEnvelope(1), 0);
  assert.equal(fidgetEnvelope(0.5), 1);
  for (const kind of FIDGET_KINDS) {
    for (const p of [0, 1]) {
      for (const bone of Object.values(sampleFidgetOffsets(kind, p))) {
        assert.ok(Math.abs(bone.x) + Math.abs(bone.y) + Math.abs(bone.z) < 1e-9);
      }
    }
    const mid = sampleFidgetOffsets(kind, 0.4);
    const mag = Object.values(mid).reduce((s, b) => s + Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.z), 0);
    assert.ok(mag > 0.1, kind);
  }
});
