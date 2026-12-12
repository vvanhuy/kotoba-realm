import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SRS_INTERVAL_DAYS,
  ADAPTIVE_WINDOW_SIZE,
  buildLastSeenMap,
  isCardDue,
  getDueCards,
  computeAdaptiveProfile,
  pickAdaptiveCard,
} from '../js/battle/srs.js';
import { pickDistractors } from '../js/core/data.js';
import { WORDS } from '../data/words.js';
import { MONSTERS } from '../data/monsters.js';
import { ZONE_LIST } from '../data/zones.js';

function makeSeqRng(values) {
  let i = 0;
  return () => {
    const v = values[i % values.length];
    i += 1;
    return v;
  };
}

test('SRS due check respects Leitner box intervals and excludes unseen cards', () => {
  assert.equal(SRS_INTERVAL_DAYS[1], 0);
  assert.equal(SRS_INTERVAL_DAYS[2], 1);
  assert.equal(SRS_INTERVAL_DAYS[3], 3);
  assert.equal(SRS_INTERVAL_DAYS[4], 7);
  assert.equal(SRS_INTERVAL_DAYS[5], 14);

  const now = Date.parse('2026-12-12T12:00:00Z');
  const twoHoursAgo = new Date(now - 2 * 3600 * 1000).toISOString();
  const twoDaysAgo = new Date(now - 2 * 86400 * 1000).toISOString();

  const cardStats = {
    w001: { box: 1, seen: 2, correct: 1, wrong: 1 },
    w002: { box: 2, seen: 2, correct: 2, wrong: 0 },
    w003: { box: 3, seen: 4, correct: 4, wrong: 0 },
  };
  const attempts = [
    { cardId: 'w001', type: 'meaning', correct: false, at: twoHoursAgo },
    { cardId: 'w002', type: 'meaning', correct: true, at: twoDaysAgo }, // 2 days >= 1 day -> due
    { cardId: 'w003', type: 'meaning', correct: true, at: twoDaysAgo }, // 2 days < 3 days -> not due
    { cardId: 'w003', type: 'dodge', correct: false, at: twoHoursAgo }, // dodge ignored
  ];

  const lastSeen = buildLastSeenMap(attempts);
  assert.equal(isCardDue('w001', cardStats, lastSeen, now), true);
  assert.equal(isCardDue('w002', cardStats, lastSeen, now), true);
  assert.equal(isCardDue('w003', cardStats, lastSeen, now), false);
  assert.equal(isCardDue('w004', cardStats, lastSeen, now), false); // unseen -> new, not due

  const due = getDueCards(WORDS, cardStats, attempts, now);
  assert.deepEqual(
    due.map((c) => c.id),
    ['w001', 'w002'],
  );
});

test('computeAdaptiveProfile targets ~85% accuracy over last 20 non-dodge attempts', () => {
  assert.equal(ADAPTIVE_WINDOW_SIZE, 20);

  // Small sample (<5) stays normal
  const small = computeAdaptiveProfile([
    { type: 'meaning', correct: true },
    { type: 'meaning', correct: true },
  ]);
  assert.equal(small.tier, 'normal');

  // High accuracy (19/20 = 95%) -> hard (more new words + harder distractors)
  const highAttempts = Array.from({ length: 20 }, (_, i) => ({
    type: 'meaning',
    correct: i !== 0,
  }));
  const hard = computeAdaptiveProfile(highAttempts);
  assert.equal(hard.tier, 'hard');
  assert.equal(hard.distractorMode, 'hard');
  assert.ok(hard.weights.fresh > 0.25);

  // Low accuracy (12/20 = 60%) -> easy (fewer new words + easier distractors)
  const lowAttempts = Array.from({ length: 20 }, (_, i) => ({
    type: 'meaning',
    correct: i < 12,
  }));
  const easy = computeAdaptiveProfile(lowAttempts);
  assert.equal(easy.tier, 'easy');
  assert.equal(easy.distractorMode, 'easy');
  assert.ok(easy.weights.fresh < 0.25);

  // Target accuracy (17/20 = 85%) -> normal
  const targetAttempts = Array.from({ length: 20 }, (_, i) => ({
    type: 'meaning',
    correct: i < 17,
  }));
  const normal = computeAdaptiveProfile(targetAttempts);
  assert.equal(normal.tier, 'normal');
  assert.equal(normal.distractorMode, 'normal');
});

test('pickAdaptiveCard prioritizes due -> equipped -> fresh and never repeats lastCardId', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  const pool = WORDS.filter((w) => w.topic === 'town' && w.pos !== 'phrase');
  const dueCard = pool[0];
  const equippedCard = pool[1];

  const cardStats = {
    [dueCard.id]: { box: 1, seen: 2, correct: 1, wrong: 1 },
    [equippedCard.id]: { box: 4, seen: 6, correct: 6, wrong: 0 },
  };
  const recentAt = new Date(now - 3600 * 1000).toISOString();
  const attempts = [
    { cardId: dueCard.id, type: 'meaning', correct: false, at: recentAt },
    { cardId: equippedCard.id, type: 'meaning', correct: true, at: recentAt },
  ];

  // Low roll -> due bucket
  const pickDue = pickAdaptiveCard(pool, {
    topic: 'town',
    cardStats,
    attempts,
    equippedRunes: [equippedCard.id],
    lastCardId: null,
    nowMs: now,
    rng: makeSeqRng([0.1, 0.0]),
  });
  assert.equal(pickDue.bucket, 'due');
  assert.equal(pickDue.card.id, dueCard.id);

  // Mid roll (0.60) -> equipped bucket
  const pickEq = pickAdaptiveCard(pool, {
    topic: 'town',
    cardStats,
    attempts,
    equippedRunes: [equippedCard.id],
    lastCardId: null,
    nowMs: now,
    rng: makeSeqRng([0.6, 0.0]),
  });
  assert.equal(pickEq.bucket, 'equipped');
  assert.equal(pickEq.card.id, equippedCard.id);

  // High roll (0.95) -> fresh bucket
  const pickFresh = pickAdaptiveCard(pool, {
    topic: 'town',
    cardStats,
    attempts,
    equippedRunes: [equippedCard.id],
    lastCardId: null,
    nowMs: now,
    rng: makeSeqRng([0.95, 0.0]),
  });
  assert.equal(pickFresh.bucket, 'fresh');
  assert.notEqual(pickFresh.card.id, dueCard.id);
  assert.notEqual(pickFresh.card.id, equippedCard.id);

  // Never repeats lastCardId across 20 consecutive draws
  let prev = null;
  for (let i = 0; i < 20; i += 1) {
    const res = pickAdaptiveCard(pool, {
      topic: 'town',
      cardStats,
      attempts,
      equippedRunes: [equippedCard.id],
      lastCardId: prev,
      nowMs: now,
      rng: makeSeqRng([(i * 0.13) % 1, (i * 0.29) % 1]),
    });
    assert.notEqual(res.card.id, prev, `Repeated card ${prev} on draw ${i}`);
    prev = res.card.id;
  }
});

test('pickDistractors supports hard mode (same topic + same pos) and easy mode (cross-topic/pos)', () => {
  const target = WORDS.find((w) => w.id === 'w001'); // battle, n.
  const hardD = pickDistractors(target, 3, WORDS, makeSeqRng([0.2, 0.5, 0.8]), 'zh-TW', 'hard');
  assert.equal(hardD.length, 3);
  assert.ok(hardD.every((c) => c.topic === 'battle' && c.pos === 'n.'));

  const easyD = pickDistractors(target, 3, WORDS, makeSeqRng([0.2, 0.5, 0.8]), 'zh-TW', 'easy');
  assert.equal(easyD.length, 3);
  assert.ok(easyD.every((c) => c.topic !== 'battle' && c.pos !== 'n.'));
});

test('weakTopic of zone normal monsters is secondary; no runes <=40% weak hits, 4 weak runes >=60%', () => {
  // Verify every normal monster in every zone uses a secondary zone topic (not topics[0]) as weakTopic
  for (const zone of ZONE_LIST) {
    const primaryTopic = zone.topics[0];
    for (const monsterId of zone.monsters) {
      const m = MONSTERS[monsterId];
      assert.ok(m, `Monster ${monsterId} must exist`);
      assert.ok(
        zone.topics.includes(m.weakTopic),
        `${monsterId}.weakTopic (${m.weakTopic}) must belong to zone ${zone.id} topics`,
      );
      assert.notEqual(
        m.weakTopic,
        primaryTopic,
        `${monsterId}.weakTopic must be a secondary topic, not primary "${primaryTopic}"`,
      );
    }
  }

  // Deterministic LCG PRNG for 300-draw Monte Carlo verification
  function makeLcg(seed = 12345) {
    let s = seed >>> 0;
    return () => {
      s = (1664525 * s + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  }

  const slime = MONSTERS.slime;
  const now = Date.parse('2026-12-12T12:00:00Z');
  const recentAt = new Date(now - 3600 * 1000).toISOString();

  // New player who only saw "town" words so far, 0 runes equipped
  const townWords = WORDS.filter((w) => w.topic === 'town' && w.pos !== 'phrase').slice(0, 6);
  const newPlayerStats = {};
  const newPlayerAttempts = [];
  for (const w of townWords) {
    newPlayerStats[w.id] = { box: 1, seen: 2, correct: 1, wrong: 1 };
    newPlayerAttempts.push({ cardId: w.id, type: 'meaning', correct: true, at: recentAt });
  }

  const rngNoRune = makeLcg(42);
  let weakHitsNoRune = 0;
  let lastId = null;
  const draws = 300;
  for (let i = 0; i < draws; i += 1) {
    const res = pickAdaptiveCard(WORDS, {
      topic: slime.topic,
      topics: slime.topics,
      cardStats: newPlayerStats,
      attempts: newPlayerAttempts,
      equippedRunes: [],
      lastCardId: lastId,
      nowMs: now,
      rng: rngNoRune,
    });
    lastId = res.card.id;
    if (res.card.topic === slime.weakTopic) weakHitsNoRune += 1;
  }
  const noRuneRate = weakHitsNoRune / draws;
  assert.ok(
    noRuneRate <= 0.4,
    `Expected <= 40% weakTopic hits without runes, got ${(noRuneRate * 100).toFixed(1)}%`,
  );

  // Player equips 4 runes matching slime.weakTopic
  const weakWords = WORDS.filter((w) => w.topic === slime.weakTopic && w.pos !== 'phrase').slice(0, 4);
  const equippedStats = { ...newPlayerStats };
  for (const w of weakWords) {
    equippedStats[w.id] = { box: 3, seen: 5, correct: 4, wrong: 1 };
  }
  const rngWithRunes = makeLcg(99);
  let weakHitsWithRunes = 0;
  lastId = null;
  for (let i = 0; i < draws; i += 1) {
    const res = pickAdaptiveCard(WORDS, {
      topic: slime.topic,
      topics: slime.topics,
      cardStats: equippedStats,
      attempts: newPlayerAttempts,
      equippedRunes: weakWords.map((w) => w.id),
      lastCardId: lastId,
      nowMs: now,
      rng: rngWithRunes,
    });
    lastId = res.card.id;
    if (res.card.topic === slime.weakTopic) weakHitsWithRunes += 1;
  }
  const withRunesRate = weakHitsWithRunes / draws;
  assert.ok(
    withRunesRate >= 0.6,
    `Expected >= 60% weakTopic hits with 4 weakTopic runes equipped, got ${(withRunesRate * 100).toFixed(1)}%`,
  );
});
