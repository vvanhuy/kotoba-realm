import test from 'node:test';
import assert from 'node:assert/strict';
import { MONSTERS } from '../data/monsters.js';
import { WORDS } from '../data/words.js';
import {
  BOSS_PHASE2_DODGE_LIMIT_MS,
  DEFAULT_DODGE_LIMIT_MS,
  answer,
  bossAuraColorFor,
  counterDamageFor,
  createBattle,
  dodgeLimitMsFor,
  isBossPhase2,
} from '../js/battle/engine.js';
import { pickAdaptiveCard } from '../js/battle/srs.js';

test('isBossPhase2 activates strictly below 50% HP for bosses only and never for normal monsters', () => {
  const boss = { ...MONSTERS.boss1, maxHp: 200 };
  const slime = { ...MONSTERS.slime, maxHp: 100 };

  assert.equal(isBossPhase2({ monster: boss, enemyHp: 200, enemyMaxHp: 200 }), false);
  assert.equal(isBossPhase2({ monster: boss, enemyHp: 100, enemyMaxHp: 200 }), false); // exact 50% is still phase 1
  assert.equal(isBossPhase2({ monster: boss, enemyHp: 99, enemyMaxHp: 200 }), true);
  assert.equal(isBossPhase2({ monster: boss, enemyHp: 1, enemyMaxHp: 200 }), true);
  assert.equal(isBossPhase2({ monster: boss, enemyHp: 0, enemyMaxHp: 200 }), false);

  assert.equal(isBossPhase2({ monster: slime, enemyHp: 20, enemyMaxHp: 100 }), false);
});

test('Boss crossing <50% HP emits bossPhase2 once, shifts aura color, strengthens counter, and shortens dodge to 2.5s', () => {
  const boss = { ...MONSTERS.boss1, maxHp: 200, counterDamage: 15 };
  const initial = createBattle(boss, 100);

  assert.equal(initial.bossPhase2, false);
  assert.equal(counterDamageFor(initial), 15);
  assert.equal(dodgeLimitMsFor(initial), DEFAULT_DODGE_LIMIT_MS);
  assert.equal(dodgeLimitMsFor(initial), 3000);
  const auraP1 = bossAuraColorFor(initial);
  assert.ok(auraP1);

  // Drop boss from 105 -> 90 (< 50% of 200)
  const nearHalf = { ...initial, enemyHp: 105 };
  const res1 = answer(nearHalf, {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
  });
  assert.equal(res1.state.enemyHp, 90);
  assert.equal(res1.state.bossPhase2, true);
  assert.ok(res1.events.includes('bossPhase2'));

  // Aura changes, dodge time drops to 2.5s (2500ms), counter becomes strictly stronger
  const auraP2 = bossAuraColorFor(res1.state);
  assert.ok(auraP2 && auraP2 !== auraP1);
  assert.equal(dodgeLimitMsFor(res1.state), BOSS_PHASE2_DODGE_LIMIT_MS);
  assert.equal(dodgeLimitMsFor(res1.state), 2500);
  const p2Counter = counterDamageFor(res1.state);
  assert.ok(p2Counter > boss.counterDamage, `Expected phase 2 counter (${p2Counter}) > base (${boss.counterDamage})`);

  // Subsequent hit does NOT re-emit bossPhase2
  const res2 = answer(res1.state, {
    correct: true,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
  });
  assert.equal(res2.state.bossPhase2, true);
  assert.ok(!res2.events.includes('bossPhase2'));

  // Wrong answer without dodge applies stronger Phase 2 counter damage
  const wrongRes = answer(res2.state, {
    correct: false,
    dodged: false,
    box: 1,
    questionType: 'meaning',
    elapsedMs: 5000,
    limitMs: 8000,
  });
  assert.equal(wrongRes.state.lastCounterDamage, p2Counter);
  assert.equal(wrongRes.state.playerHp, res2.state.playerHp - p2Counter);
});

test('pickAdaptiveCard prioritizes boss weakTopic during Boss Phase 2', () => {
  const boss = MONSTERS.boss1; // weakTopic: 'magic'
  assert.equal(boss.weakTopic, 'magic');

  let seed = 0.13;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  let lastCardId = null;
  for (let i = 0; i < 15; i += 1) {
    const picked = pickAdaptiveCard(WORDS, {
      topic: boss.topic,
      topics: boss.topics,
      prioritizeTopic: boss.weakTopic,
      lastCardId,
      rng,
    });
    assert.equal(
      picked.card.topic,
      boss.weakTopic,
      `Expected weakTopic "${boss.weakTopic}" in Boss Phase 2, got "${picked.card.topic}"`,
    );
    assert.notEqual(picked.card.id, lastCardId);
    lastCardId = picked.card.id;
  }
});
