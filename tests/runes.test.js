import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_EQUIPPED_RUNES,
  RUNE_BONUS_PER_LEVEL,
  TOPIC_WEAKNESS_MULT,
  isRuneUnlocked,
  getRuneLevel,
  getRuneDisplayLevel,
  equipRune,
  unequipRune,
  runeDamageMultiplier,
  getUnlockedRunes,
} from '../js/battle/runes.js';
import {
  answer,
  computeMonsterMaxHp,
  createBattle,
  damageFor,
  expectedBoxForPlayerLevel,
} from '../js/battle/engine.js';
import { MONSTERS } from '../data/monsters.js';
import { WORDS } from '../data/words.js';

test('runes unlock on seen > 0, cap loadout at 4, and add +5% damage per Leitner box level', () => {
  assert.equal(MAX_EQUIPPED_RUNES, 4);
  assert.equal(RUNE_BONUS_PER_LEVEL, 0.05);
  assert.equal(TOPIC_WEAKNESS_MULT, 1.5);

  const cardStats = {
    w001: { box: 1, seen: 1, correct: 1, wrong: 0 },
    w002: { box: 3, seen: 4, correct: 3, wrong: 1 },
    w003: { box: 5, seen: 8, correct: 8, wrong: 0 },
    w004: { box: 2, seen: 2, correct: 1, wrong: 1 },
    w005: { box: 4, seen: 5, correct: 4, wrong: 1 },
    w006: { box: 1, seen: 0, correct: 0, wrong: 0 },
  };

  assert.equal(isRuneUnlocked(cardStats.w001), true);
  assert.equal(isRuneUnlocked(cardStats.w006), false);
  assert.equal(getRuneLevel(cardStats.w002), 3);
  assert.equal(getRuneLevel(cardStats.w006), 0);
  assert.equal(getRuneDisplayLevel(cardStats.w002, 1), 4);
  assert.equal(getRuneDisplayLevel(cardStats.w003, 2), 5);

  let loadout = [];
  loadout = equipRune(loadout, 'w006', cardStats); // unseen -> cannot equip
  assert.deepEqual(loadout, []);

  for (const id of ['w001', 'w002', 'w003', 'w004', 'w005']) {
    loadout = equipRune(loadout, id, cardStats);
  }
  assert.deepEqual(loadout, ['w001', 'w002', 'w003', 'w004']);

  // Duplicate equip is idempotent
  assert.deepEqual(equipRune(loadout, 'w002', cardStats), ['w001', 'w002', 'w003', 'w004']);

  // Unequip works without mutating input
  const afterRemove = unequipRune(loadout, 'w002');
  assert.deepEqual(afterRemove, ['w001', 'w003', 'w004']);
  assert.deepEqual(loadout, ['w001', 'w002', 'w003', 'w004']);

  // Damage multiplier: +5% per box level when equipped
  assert.equal(runeDamageMultiplier('w001', loadout, cardStats), 1.05);
  assert.equal(runeDamageMultiplier('w002', loadout, cardStats), 1.15);
  assert.equal(runeDamageMultiplier('w003', loadout, cardStats), 1.25);
  assert.equal(runeDamageMultiplier('w005', loadout, cardStats), 1); // not equipped

  const unlocked = getUnlockedRunes(WORDS, cardStats);
  assert.equal(unlocked.length, 5);
});

test('monsters have distinct weakTopic and topic weakness deals 1.5x damage + equipped rune bonus', () => {
  const weakTopics = new Set([
    MONSTERS.slime.weakTopic,
    MONSTERS.golem.weakTopic,
    MONSTERS.boss1.weakTopic,
  ]);
  assert.equal(weakTopics.size, 3, 'slime, golem, and boss1 must have distinct weakTopic values');

  const slime = MONSTERS.slime;
  const baseState = createBattle(slime, 100);

  const normalRes = answer(baseState, {
    correct: true,
    box: 2,
    questionType: 'meaning',
    cardTopic: 'feelings',
    elapsedMs: 5000,
    limitMs: 8000,
  });
  assert.equal(normalRes.state.lastDamage, 20);
  assert.ok(!normalRes.events.includes('topicWeak'));

  const topicWeakRes = answer(baseState, {
    correct: true,
    box: 2,
    questionType: 'meaning',
    cardTopic: slime.weakTopic,
    elapsedMs: 5000,
    limitMs: 8000,
  });
  assert.equal(topicWeakRes.state.lastDamage, 30); // 20 * 1.5
  assert.ok(topicWeakRes.events.includes('topicWeak'));
  assert.ok(topicWeakRes.events.includes('weak'));

  const runeAndWeakRes = answer(baseState, {
    correct: true,
    box: 2,
    questionType: 'meaning',
    cardTopic: slime.weakTopic,
    runeMult: 1.1, // box 2 -> +10%
    elapsedMs: 5000,
    limitMs: 8000,
  });
  assert.equal(runeAndWeakRes.state.lastDamage, 33); // round(20 * 1.5 * 1.1)
  assert.ok(runeAndWeakRes.events.includes('rune'));
});

test('computeMonsterMaxHp derives HP from real engine damageFor across player levels (5-6 hits for Slime, ~10 for Boss)', () => {
  // Verify Lv.1 Slime HP is derived from REAL engine damageFor (no assumed avgDamage constant)
  const lv1Box = expectedBoxForPlayerLevel(1);
  const lv1NormalDmg = damageFor({ box: lv1Box, streak: 0, weakness: 1, fast: false, maxHp: 9999 });
  assert.equal(lv1NormalDmg, 15);
  assert.equal(MONSTERS.slime.maxHp, computeMonsterMaxHp({ targetTurns: 5, playerLevel: 1 }));

  // Test across multiple player levels: both unstreaked normal hits (damageFor) AND streaked hits (answer) take 5-6 turns
  for (const playerLevel of [1, 3, 5, 8]) {
    const box = expectedBoxForPlayerLevel(playerLevel);
    const hp = computeMonsterMaxHp({ targetTurns: 5, playerLevel });
    const realNormalDmg = damageFor({ box, streak: 0, weakness: 1, fast: false, maxHp: hp });

    // Unstreaked normal hits (e.g. learner occasionally misses, resetting streak)
    const noStreakTurns = Math.ceil(hp / realNormalDmg);
    assert.ok(
      noStreakTurns >= 5 && noStreakTurns <= 6,
      `Lv.${playerLevel} (box ${box}, dmg ${realNormalDmg}, hp ${hp}): expected 5-6 unstreaked turns, got ${noStreakTurns}`,
    );

    // Consecutive streaked normal hits (no crit, no weakness) through real answer()
    let state = createBattle({ ...MONSTERS.slime, maxHp: hp }, 100);
    let streakedTurns = 0;
    while (state.status === 'ongoing' && streakedTurns < 20) {
      const res = answer(state, {
        correct: true,
        box,
        questionType: 'meaning',
        cardTopic: 'feelings',
        elapsedMs: 5500,
        limitMs: 8000,
      });
      state = res.state;
      streakedTurns += 1;
    }
    assert.ok(
      streakedTurns >= 5 && streakedTurns <= 6,
      `Lv.${playerLevel} (box ${box}, hp ${hp}): expected 5-6 streaked turns, got ${streakedTurns}`,
    );
  }

  // Boss targetTurns=10 scales from real engine normal damage (~10 unstreaked hits)
  for (const playerLevel of [1, 3, 8]) {
    const box = expectedBoxForPlayerLevel(playerLevel);
    const bossHp = computeMonsterMaxHp({ targetTurns: 10, playerLevel });
    const realNormalDmg = damageFor({ box, streak: 0, weakness: 1, fast: false, maxHp: bossHp });
    const bossTurns = Math.ceil(bossHp / realNormalDmg);
    assert.equal(
      bossTurns,
      10,
      `Lv.${playerLevel} Boss (hp ${bossHp}, dmg ${realNormalDmg}) should take 10 unstreaked normal hits`,
    );
  }

  // Crit clearly exceeds normal hit
  const norm = damageFor({ box: 1, streak: 0, weakness: 1, fast: false, maxHp: MONSTERS.slime.maxHp });
  const crit = damageFor({ box: 1, streak: 0, weakness: 1, fast: true, maxHp: MONSTERS.slime.maxHp });
  assert.equal(crit, norm * 2);
});
