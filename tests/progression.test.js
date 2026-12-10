import test from 'node:test';
import assert from 'node:assert/strict';
import {
  xpFor,
  levelOf,
  rankOf,
  applyResult,
  applyBossClear,
} from '../js/core/progression.js';

test('xpFor computes XP from Leitner box, correctness, and hint level', () => {
  assert.equal(xpFor(1, true, 0), 20);
  assert.equal(xpFor(2, true, 0), 15);
  assert.equal(xpFor(3, true, 0), 10);
  assert.equal(xpFor(4, true, 0), 5);
  assert.equal(xpFor(5, true, 0), 1);
  assert.equal(xpFor(3, true, 1), 7);
  assert.equal(xpFor(3, true, 2), 4);
  assert.equal(xpFor(2, false, 0), 0);
  assert.equal(xpFor(1, true, 3), 0);
});

test('levelOf follows 1 + floor(sqrt(xp / 25))', () => {
  assert.equal(levelOf(0), 1);
  assert.equal(levelOf(24), 1);
  assert.equal(levelOf(25), 2);
  assert.equal(levelOf(400), 5);
  assert.equal(levelOf(2025), 10);
});

test('rankOf follows F/E/D/C thresholds and requires boss defeat for B', () => {
  assert.equal(rankOf(0, []), 'F');
  assert.equal(rankOf(149, []), 'F');
  assert.equal(rankOf(150, []), 'E');
  assert.equal(rankOf(399, []), 'E');
  assert.equal(rankOf(400, []), 'D');
  assert.equal(rankOf(799, []), 'D');
  assert.equal(rankOf(800, []), 'C');
  assert.equal(rankOf(5000, []), 'C');
  assert.equal(rankOf(800, ['boss1']), 'B');
  assert.equal(rankOf(400, ['boss1']), 'B');
});

test('grinding easy words pays less than reviewing weak ones', () => {
  // 100 correct answers in box 5 = 100 XP (still rank F) < 10 correct in box 1 = 200 XP
  assert.equal(100 * xpFor(5, true, 0), 100);
  assert.equal(rankOf(100, []), 'F');
  assert.ok(10 * xpFor(1, true, 0) > 100 * xpFor(5, true, 0));
});

test('applyResult adds XP to the matching skill stat and reports levelUp and rankUp without mutating input', () => {
  const baseProfile = {
    id: 'p1',
    name: 'Hero',
    xp: 20,
    stats: { vocab: 20, grammar: 0, listening: 0, talk: 0 },
    bossesDefeated: [],
  };

  const res1 = applyResult(baseProfile, {
    box: 1,
    correct: true,
    hintLevel: 0,
    skill: 'grammar',
  });

  assert.equal(res1.gainedXp, 20);
  assert.equal(res1.profile.xp, 40);
  assert.equal(res1.profile.stats.grammar, 20);
  assert.equal(res1.profile.stats.vocab, 20);
  assert.equal(res1.levelUp, true);
  assert.equal(res1.rankUp, false);
  // Original profile not mutated
  assert.equal(baseProfile.xp, 20);
  assert.equal(baseProfile.stats.grammar, 0);

  const nearRankE = {
    ...baseProfile,
    xp: 140,
    stats: { vocab: 140, grammar: 0, listening: 0, talk: 0 },
  };
  const res2 = applyResult(nearRankE, {
    box: 2,
    correct: true,
    hintLevel: 0,
    skill: 'talk',
  });
  assert.equal(res2.gainedXp, 15);
  assert.equal(res2.profile.xp, 155);
  assert.equal(res2.profile.stats.talk, 15);
  assert.equal(res2.rankUp, true);

  const resWrong = applyResult(nearRankE, {
    box: 1,
    correct: false,
    hintLevel: 0,
    skill: 'listening',
  });
  assert.equal(resWrong.gainedXp, 0);
  assert.equal(resWrong.profile.xp, 140);
  assert.equal(resWrong.levelUp, false);
  assert.equal(resWrong.rankUp, false);
});

test('applyBossClear awards first-clear boss rewards, promotes rank to B, and is idempotent without mutating input', () => {
  const boss = {
    id: 'boss1',
    isBoss: true,
    rewards: { title: '見習言靈師', hintScrolls: 3 },
  };
  const slime = {
    id: 'slime',
    isBoss: false,
  };
  const baseProfile = {
    id: 'p_boss_test',
    name: '勇者',
    xp: 420,
    hintScrolls: 2,
    bossesDefeated: [],
  };

  // Non-boss produces no boss reward
  const nonBossRes = applyBossClear(baseProfile, slime);
  assert.equal(nonBossRes.firstClear, false);
  assert.equal(nonBossRes.rankUp, false);
  assert.equal(nonBossRes.hintScrollsGained, 0);
  assert.deepEqual(nonBossRes.profile.bossesDefeated, []);

  // First boss clear promotes D -> B, adds boss1 and +3 hintScrolls
  const firstRes = applyBossClear(baseProfile, boss);
  assert.equal(firstRes.firstClear, true);
  assert.equal(firstRes.rankUp, true);
  assert.equal(firstRes.hintScrollsGained, 3);
  assert.equal(firstRes.title, '見習言靈師');
  assert.deepEqual(firstRes.profile.bossesDefeated, ['boss1']);
  assert.equal(firstRes.profile.hintScrolls, 5);
  assert.equal(rankOf(firstRes.profile.xp, firstRes.profile.bossesDefeated), 'B');
  // Input profile is not mutated
  assert.deepEqual(baseProfile.bossesDefeated, []);
  assert.equal(baseProfile.hintScrolls, 2);

  // Repeat boss clear grants no duplicate entry or scrolls
  const repeatRes = applyBossClear(firstRes.profile, boss);
  assert.equal(repeatRes.firstClear, false);
  assert.equal(repeatRes.rankUp, false);
  assert.equal(repeatRes.hintScrollsGained, 0);
  assert.deepEqual(repeatRes.profile.bossesDefeated, ['boss1']);
  assert.equal(repeatRes.profile.hintScrolls, 5);
});
