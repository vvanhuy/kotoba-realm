import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sampleBirdCircle,
  sampleButterflyOrbit,
  sampleFountainSplash,
  sampleVillageSlimeHop,
} from '../js/world/world-math.js';

test('sampleFountainSplash produces parabolic water droplets rising from spout and landing in basin', () => {
  const s0 = sampleFountainSplash(0, 12, 0.05);
  const sMid = sampleFountainSplash(0, 12, 0.5);
  const sEnd = sampleFountainSplash(0, 12, 0.95);
  assert.ok(sMid.y > s0.y || sMid.y > sEnd.y, 'Droplet should arc upward');
  assert.ok(sMid.y >= 0.45 && sMid.y <= 2.1);
  const rEnd = Math.hypot(sEnd.x, sEnd.z);
  assert.ok(rEnd <= 1.25, `Droplet must stay inside basin radius, got ${rEnd}`);
});

test('sampleButterflyOrbit and sampleBirdCircle produce bounded smooth trajectories with wing flaps', () => {
  const b0 = sampleButterflyOrbit(0, 0);
  const b1 = sampleButterflyOrbit(0, 0.7);
  assert.ok(b0.y >= 0.4 && b0.y <= 2.4);
  assert.notEqual(b0.x, b1.x);
  assert.ok(Number.isFinite(b0.wingAngle) && Number.isFinite(b0.rotY));

  const bird0 = sampleBirdCircle(0, 0);
  const bird1 = sampleBirdCircle(0, 1.5);
  assert.ok(bird0.y >= 6.5 && bird0.y <= 14);
  assert.notEqual(bird0.x, bird1.x);
  assert.ok(Number.isFinite(bird0.wingAngle) && Number.isFinite(bird0.rotY));
});

test('sampleVillageSlimeHop bounces smoothly with non-negative height and volume-preserving squish', () => {
  let maxY = 0;
  let sawSquish = false;
  for (let i = 0; i < 30; i += 1) {
    const s = sampleVillageSlimeHop(i * 0.1, 0);
    assert.ok(s.offsetY >= 0, `Slime hop height must be >= 0, got ${s.offsetY}`);
    assert.ok(s.scaleX > 0.7 && s.scaleX < 1.3);
    assert.ok(s.scaleY > 0.7 && s.scaleY < 1.3);
    if (s.offsetY > maxY) maxY = s.offsetY;
    if (s.scaleY < 0.94 && s.scaleX > 1.04) sawSquish = true;
  }
  assert.ok(maxY > 0.15, `Expected slime to hop > 0.15m, got ${maxY}`);
  assert.ok(sawSquish, 'Expected slime landing squish');
});
