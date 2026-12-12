import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_GATE_CONFIG,
  sampleBirdCircle,
  sampleButterflyOrbit,
  sampleFountainSplash,
  sampleVillageSlimeHop,
  labelRectsOverlap,
  projectBillboardRect,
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

test('DAILY_GATE_CONFIG shrinks gate to ~60% and places it at rear plaza edge behind hero', () => {
  assert.ok(
    DAILY_GATE_CONFIG.scale >= 0.52 && DAILY_GATE_CONFIG.scale <= 0.65,
    `Expected Daily Gate scale ~0.60, got ${DAILY_GATE_CONFIG.scale}`,
  );
  // Hero spawns at z = +3.6, camera is at z ~ +10.6; gate must be behind plaza (z < -6), never between camera & hero
  assert.ok(
    DAILY_GATE_CONFIG.position.z < -6,
    `Daily Gate must sit at rear plaza edge (z < -6), got z=${DAILY_GATE_CONFIG.position.z}`,
  );
  // Must stay clear of Guild Hall (-7.4, -7.8, r=3.2) and Boss Gate (0, -13.2)
  const distGuild = Math.hypot(DAILY_GATE_CONFIG.position.x - -7.4, DAILY_GATE_CONFIG.position.z - -7.8);
  const distBoss = Math.hypot(DAILY_GATE_CONFIG.position.x - 0, DAILY_GATE_CONFIG.position.z - -13.2);
  assert.ok(distGuild >= 3.5, `Daily Gate too close to Guild Hall (${distGuild.toFixed(2)}m)`);
  assert.ok(distBoss >= 4.0, `Daily Gate too close to Boss Gate (${distBoss.toFixed(2)}m)`);
  // Readable nameplate (same width as the other plates), still reasonably close to the gate
  assert.ok(DAILY_GATE_CONFIG.labelScale.x >= 2.6 && DAILY_GATE_CONFIG.labelOffsetY <= 3.6);
});

test('Daily Dungeon label never overlaps the Guild Counter label on screen (landscape + portrait)', () => {
  const recv = { x: -3.6, y: 2.18, z: -4.4 };
  const recvSize = { x: 2.8, y: 0.62 };
  const gate = {
    x: DAILY_GATE_CONFIG.position.x,
    y: DAILY_GATE_CONFIG.labelOffsetY,
    z: DAILY_GATE_CONFIG.position.z,
  };
  for (let x = -10; x <= 10; x += 2) {
    for (let z = -8; z <= 9; z += 1) {
      for (const aspect of [1.6, 375 / 812]) {
        const hero = { x, y: 0, z };
        const a = projectBillboardRect(recv, recvSize, hero, { aspect });
        const b = projectBillboardRect(gate, DAILY_GATE_CONFIG.labelScale, hero, { aspect });
        assert.equal(labelRectsOverlap(a, b, 0.04), false, `overlap with hero at (${x},${z}) aspect ${aspect}`);
      }
    }
  }
});

test('village slime labels stay inside the landscape frame at spawn', () => {
  for (const p of [{ x: -4.4, z: 1.6 }, { x: 4.4, z: 2.0 }]) {
    const r = projectBillboardRect({ x: p.x, y: 1.2, z: p.z }, { x: 2.8, y: 0.62 }, { x: 0, y: 0, z: 3.6 }, { aspect: 1.6 });
    assert.ok(Math.abs(r.cx) + r.hw <= 0.95, `label edge ${Math.abs(r.cx) + r.hw}`);
  }
});