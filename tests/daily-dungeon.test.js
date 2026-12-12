import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_DUNGEON_STAGES,
  taipeiDateKey,
  canClaimDailyReward,
  buildDailyDungeonPool,
  applyDailyDungeonClear,
  spendRuneDustVisualUpgrade,
  summarizeDailyDungeonRun,
} from '../js/battle/daily-dungeon.js';
import { WORDS } from '../data/words.js';

test('daily dungeon has 3 stages, uses due words first, and supplements with weakest words when short', () => {
  assert.equal(DAILY_DUNGEON_STAGES.length, 3);

  const now = Date.parse('2026-12-12T10:00:00Z');
  const recent = new Date(now - 3600 * 1000).toISOString();
  const cardStats = {
    w001: { box: 1, seen: 2, correct: 1, wrong: 1 }, // due (box 1)
    w002: { box: 3, seen: 5, correct: 2, wrong: 3 }, // not due, but weakest (3 wrong)
    w003: { box: 4, seen: 5, correct: 4, wrong: 1 }, // not due, 1 wrong
  };
  const attempts = [
    { cardId: 'w001', type: 'meaning', correct: false, at: recent },
    { cardId: 'w002', type: 'meaning', correct: true, at: recent },
    { cardId: 'w003', type: 'meaning', correct: true, at: recent },
  ];

  const res = buildDailyDungeonPool(WORDS, cardStats, attempts, { minSize: 6, nowMs: now });
  assert.equal(res.dueCount, 1);
  assert.equal(res.pool.length, 6);
  assert.equal(res.pool[0].id, 'w001', 'Due card must come first');
  assert.equal(res.pool[1].id, 'w002', 'Weakest non-due card (most wrong) must supplement next');
  assert.equal(res.pool[2].id, 'w003', 'Next weakest card supplements after w002');
});

test('daily dungeon grants +1 rune dust once per Taipei day with zero penalty for skipped days', () => {
  const day1 = Date.parse('2026-12-12T04:00:00Z'); // 2026-12-12 12:00 Taipei
  const sameDayLater = Date.parse('2026-12-12T14:00:00Z'); // 2026-12-12 22:00 Taipei
  const fiveDaysLater = Date.parse('2026-12-17T04:00:00Z'); // skipped 4 full days!

  assert.equal(taipeiDateKey(day1), '2026-12-12');
  assert.equal(taipeiDateKey(sameDayLater), '2026-12-12');
  assert.equal(taipeiDateKey(fiveDaysLater), '2026-12-17');

  const p0 = {
    id: 'p_1',
    xp: 120,
    runeDust: 0,
    dailyDungeon: { lastClearedDate: null, totalClears: 0 },
  };
  assert.equal(canClaimDailyReward(p0, day1), true);

  const r1 = applyDailyDungeonClear(p0, day1);
  assert.equal(r1.rewardClaimed, true);
  assert.equal(r1.dustGained, 1);
  assert.equal(r1.profile.runeDust, 1);
  assert.equal(r1.profile.dailyDungeon.totalClears, 1);
  assert.equal(r1.profile.dailyDungeon.lastClearedDate, '2026-12-12');

  // Second clear on the same day yields 0 extra dust
  assert.equal(canClaimDailyReward(r1.profile, sameDayLater), false);
  const r2 = applyDailyDungeonClear(r1.profile, sameDayLater);
  assert.equal(r2.rewardClaimed, false);
  assert.equal(r2.dustGained, 0);
  assert.equal(r2.profile.runeDust, 1);

  // Returning 5 days later: zero penalty, keeps all dust & XP, and can earn +1 again
  assert.equal(canClaimDailyReward(r1.profile, fiveDaysLater), true);
  const r3 = applyDailyDungeonClear(r1.profile, fiveDaysLater);
  assert.equal(r3.rewardClaimed, true);
  assert.equal(r3.profile.runeDust, 2);
  assert.equal(r3.profile.xp, 120);
  assert.equal(r3.profile.dailyDungeon.totalClears, 2);
});

test('spendRuneDustVisualUpgrade increases visual boost only without altering real Leitner box', () => {
  const cardStats = {
    w001: { box: 2, seen: 3, correct: 2, wrong: 1 },
  };
  const profile = {
    id: 'p_1',
    runeDust: 2,
    runeVisualBoosts: {},
  };

  const res = spendRuneDustVisualUpgrade(profile, 'w001', cardStats);
  assert.equal(res.upgraded, true);
  assert.equal(res.profile.runeDust, 1);
  assert.equal(res.profile.runeVisualBoosts.w001, 1);
  // Real Leitner box must remain untouched!
  assert.equal(cardStats.w001.box, 2);
});

test('summarizeDailyDungeonRun aggregates reviewed words, XP, and Rune Dust across all 3 battles', () => {
  const summary = summarizeDailyDungeonRun({
    stageResults: [
      {
        gainedXp: 35,
        reviewedWords: [
          { id: 'w001', word: 'shield', zh: '盾牌', vi: 'khiên', correct: 2, wrong: 0 },
          { id: 'w002', word: 'sword', zh: '劍', vi: 'kiếm', correct: 1, wrong: 1 },
        ],
      },
      {
        gainedXp: 40,
        reviewedWords: [
          { id: 'w001', word: 'shield', zh: '盾牌', vi: 'khiên', correct: 1, wrong: 0 },
          { id: 'w021', word: 'village', zh: '村莊', vi: 'ngôi làng', correct: 2, wrong: 0 },
        ],
      },
      {
        gainedXp: 45,
        reviewedWords: [
          { id: 'w002', word: 'sword', zh: '劍', vi: 'kiếm', correct: 1, wrong: 0 },
        ],
      },
    ],
    rewardClaimed: true,
    dustGained: 1,
    totalDust: 3,
  });

  assert.equal(summary.stagesCleared, 3);
  assert.equal(summary.totalStages, 3);
  assert.equal(summary.totalXp, 120);
  assert.equal(summary.rewardClaimed, true);
  assert.equal(summary.dustGained, 1);
  assert.equal(summary.totalDust, 3);
  assert.equal(summary.reviewedWords.length, 3);

  const shield = summary.reviewedWords.find((w) => w.id === 'w001');
  const sword = summary.reviewedWords.find((w) => w.id === 'w002');
  assert.equal(shield.correct, 3);
  assert.equal(shield.wrong, 0);
  assert.equal(sword.correct, 2);
  assert.equal(sword.wrong, 1);
});
