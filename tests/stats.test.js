import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, dailyCounts, weakCards, dodgeSummary } from '../js/core/stats.js';
import { save, profileKey, recordAttempt } from '../js/core/storage.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
  };
}

test('summarize returns zeros for empty or invalid attempts', () => {
  assert.deepEqual(summarize([]), { total: 0, correct: 0, accuracy: 0 });
  assert.deepEqual(summarize(null), { total: 0, correct: 0, accuracy: 0 });
});

test('summarize computes total, correct, and rounded accuracy percentage', () => {
  const attempts = [
    { cardId: 'w001', correct: true },
    { cardId: 'w002', correct: true },
    { cardId: 'w003', correct: false },
  ];
  assert.deepEqual(summarize(attempts), { total: 3, correct: 2, accuracy: 67 });
});

test('dailyCounts maps 2026-12-09T16:30:00Z to 12/10 in Asia/Taipei and always returns 7 columns', () => {
  const now = new Date('2026-12-10T12:00:00+08:00');
  const attempts = [
    { cardId: 'w001', correct: true, at: '2026-12-09T16:30:00Z' }, // 2026-12-10 00:30 Asia/Taipei
    { cardId: 'w002', correct: false, at: '2026-12-09T15:59:59Z' }, // 2026-12-09 23:59:59 Asia/Taipei
    { cardId: 'w003', correct: true, at: '2026-12-04T00:00:00+08:00' }, // 12/04 (within 7 days)
    { cardId: 'w004', correct: true, at: '2026-11-30T10:00:00+08:00' }, // older than 7 days
  ];

  const counts = dailyCounts(attempts, 7, now);
  assert.equal(counts.length, 7);
  assert.deepEqual(
    counts.map((c) => c.label),
    ['12/04', '12/05', '12/06', '12/07', '12/08', '12/09', '12/10'],
  );
  assert.equal(counts[0].count, 1); // 12/04
  assert.equal(counts[5].count, 1); // 12/09
  assert.equal(counts[6].count, 1); // 12/10
  assert.equal(counts[1].count, 0);
});

test('dailyCounts returns 7 zero columns when attempts is empty', () => {
  const now = new Date('2026-12-10T08:00:00+08:00');
  const counts = dailyCounts([], 7, now);
  assert.equal(counts.length, 7);
  assert.ok(counts.every((c) => c.count === 0 && /^\d{2}\/\d{2}$/.test(c.label)));
});

test('weakCards sorts by wrong desc then box asc, excludes zero-wrong cards, and respects limit', () => {
  globalThis.localStorage = createMockStorage();

  recordAttempt('p1', { cardId: 'w001', correct: false });
  recordAttempt('p1', { cardId: 'w001', correct: false }); // wrong: 2, box: 1

  recordAttempt('p1', { cardId: 'w002', correct: false });
  recordAttempt('p1', { cardId: 'w002', correct: true });
  recordAttempt('p1', { cardId: 'w002', correct: true }); // wrong: 1, box: 3

  recordAttempt('p1', { cardId: 'w003', correct: false }); // wrong: 1, box: 1
  recordAttempt('p1', { cardId: 'w004', correct: true }); // wrong: 0 -> excluded

  const weak = weakCards('p1', 10);
  assert.deepEqual(weak, [
    { cardId: 'w001', wrong: 2, box: 1 },
    { cardId: 'w003', wrong: 1, box: 1 },
    { cardId: 'w002', wrong: 1, box: 3 },
  ]);

  const limited = weakCards('p1', 2);
  assert.equal(limited.length, 2);
  assert.equal(limited[0].cardId, 'w001');
  assert.equal(limited[1].cardId, 'w003');

  // Corrupted storage returns [] safely
  save(profileKey('p2', 'cardStats'), 'not-an-object');
  assert.deepEqual(weakCards('p2'), []);
});

test('summarize and dailyCounts exclude type="dodge" while dodgeSummary reports dodge stats', () => {
  const now = new Date('2026-12-10T12:00:00+08:00');
  const attempts = [
    { cardId: 'w001', type: 'meaning', correct: true, at: '2026-12-10T10:00:00+08:00' },
    { cardId: 'w002', type: 'meaning', correct: false, at: '2026-12-10T10:01:00+08:00' },
    { cardId: 'w001', type: 'dodge', correct: true, at: '2026-12-10T10:01:02+08:00' },
    { cardId: 'w003', type: 'dodge', correct: false, at: '2026-12-10T10:02:00+08:00' },
  ];

  // Learning summary ignores dodge attempts (1/2 = 50%, not 2/4)
  assert.deepEqual(summarize(attempts), { total: 2, correct: 1, accuracy: 50 });

  // 7-day chart counts only learning attempts (2 on 12/10, not 4)
  const counts = dailyCounts(attempts, 7, now);
  assert.equal(counts[6].count, 2);

  // Separate dodgeSummary counts only type='dodge'
  assert.deepEqual(dodgeSummary(attempts), { total: 2, dodged: 1, rate: 50 });
  assert.deepEqual(dodgeSummary([]), { total: 0, dodged: 0, rate: 0 });
});
