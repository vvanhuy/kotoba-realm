import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NPC_PROPORTIONS,
  VILLAGER_PATROL_LOOP,
  computeNpcAttention,
  hasNpcQuest,
  sampleVillagerPatrol,
} from '../js/world/world-math.js';

test('NPC_PROPORTIONS uses smaller head and clear limbs proportionate to VRM hero', () => {
  assert.ok(NPC_PROPORTIONS.headRadius <= 0.28, 'NPC head must be smaller than chibi 0.41');
  assert.ok(NPC_PROPORTIONS.legLength >= 0.5 && NPC_PROPORTIONS.armLength >= 0.4);
  assert.ok(NPC_PROPORTIONS.totalHeight >= 1.55 && NPC_PROPORTIONS.totalHeight <= 1.85);
});

test('computeNpcAttention turns toward hero and waves when hero approaches, breathes gently when far', () => {
  const npcPos = { x: -3.6, z: -4.4 };
  const far = computeNpcAttention({
    npcPos,
    heroPos: { x: 4, z: 4 },
    baseFacingY: 0.45,
    elapsedSec: 1.0,
  });
  assert.equal(far.isNear, false);
  assert.equal(far.targetFacingY, 0.45);
  assert.equal(far.waveArmRaise, 0);
  assert.ok(Number.isFinite(far.breathOffsetY));

  const near = computeNpcAttention({
    npcPos,
    heroPos: { x: -2.0, z: -2.6 },
    baseFacingY: 0.45,
    elapsedSec: 1.0,
  });
  assert.equal(near.isNear, true);
  assert.notEqual(near.targetFacingY, 0.45);
  assert.ok(near.waveArmRaise > 0.5, 'Nearby NPC should raise arm to wave');
});

test('hasNpcQuest marks receptionist with yellow ! when guild quest or daily quest is open', () => {
  assert.equal(hasNpcQuest('receptionist', { guildRegistered: false }), true);
  assert.equal(hasNpcQuest('receptionist', { guildRegistered: true, dailyQuest: { done: false } }), true);
  assert.equal(hasNpcQuest('receptionist', { guildRegistered: true, dailyQuest: { done: true } }), false);
  assert.equal(hasNpcQuest('mentor', { guildRegistered: false }), false);
});

test('sampleVillagerPatrol walks smoothly along closed plaza loop clear of central fountain', () => {
  assert.ok(VILLAGER_PATROL_LOOP.length >= 6);
  const p0 = sampleVillagerPatrol(0, 0);
  const p1 = sampleVillagerPatrol(0, 3.0);
  const pOther = sampleVillagerPatrol(1, 0);

  assert.notEqual(p0.x, p1.x);
  assert.notEqual(p0.x, pOther.x);
  assert.ok(Number.isFinite(p0.rotY) && Number.isFinite(p0.walkPhase));

  // Verify entire loop stays clear of fountain center (0, -1.6) with r >= 2.2m
  for (let t = 0; t < 30; t += 0.5) {
    const pos = sampleVillagerPatrol(0, t);
    const distFountain = Math.hypot(pos.x - 0, pos.z - -1.6);
    assert.ok(distFountain >= 2.2, `Villager clipped fountain at t=${t}: dist=${distFountain.toFixed(2)}`);
  }
});
