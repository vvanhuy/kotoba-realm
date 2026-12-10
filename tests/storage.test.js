import test from 'node:test';
import assert from 'node:assert/strict';
import {
  load,
  save,
  profileKey,
  recordAttempt,
  getCardStat,
  getAttempts,
} from '../js/core/storage.js';

function createMockStorage({ failSet = false } = {}) {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      if (failSet) {
        throw new Error('QuotaExceededError');
      }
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

test('profileKey builds kr.v1.p.<id>.<name>', () => {
  assert.equal(profileKey('hero1', 'attempts'), 'kr.v1.p.hero1.attempts');
  assert.equal(profileKey('p2', 'cardStats'), 'kr.v1.p.p2.cardStats');
});

test('load returns fallback on missing key or corrupted JSON', () => {
  const ls = createMockStorage();
  globalThis.localStorage = ls;

  assert.deepEqual(load('kr.v1.missing', { ok: true }), { ok: true });

  ls.setItem('kr.v1.x', '{hỏng');
  assert.deepEqual(load('kr.v1.x', []), []);
});

test('save persists JSON and returns false on storage error', () => {
  globalThis.localStorage = createMockStorage();
  assert.equal(save('kr.v1.test', { a: 1 }), true);
  assert.deepEqual(load('kr.v1.test', null), { a: 1 });

  globalThis.localStorage = createMockStorage({ failSet: true });
  assert.equal(save('kr.v1.test', { a: 2 }), false);
});

test('Leitner progression: correct x2 -> box 3, wrong -> box 1, capped at box 5', () => {
  globalThis.localStorage = createMockStorage();

  assert.deepEqual(getCardStat('p1', 'w001'), {
    box: 1,
    seen: 0,
    correct: 0,
    wrong: 0,
  });

  const r1 = recordAttempt('p1', { cardId: 'w001', correct: true, type: 'meaning' });
  assert.equal(r1.box, 2);

  const r2 = recordAttempt('p1', { cardId: 'w001', correct: true, type: 'meaning' });
  assert.equal(r2.box, 3);

  assert.deepEqual(getCardStat('p1', 'w001'), {
    box: 3,
    seen: 2,
    correct: 2,
    wrong: 0,
  });

  // Push to max box 5 and verify cap
  assert.equal(recordAttempt('p1', { cardId: 'w001', correct: true }).box, 4);
  assert.equal(recordAttempt('p1', { cardId: 'w001', correct: true }).box, 5);
  assert.equal(recordAttempt('p1', { cardId: 'w001', correct: true }).box, 5);

  // Wrong answer resets box to 1
  const rWrong = recordAttempt('p1', { cardId: 'w001', correct: false });
  assert.equal(rWrong.box, 1);
  assert.deepEqual(getCardStat('p1', 'w001'), {
    box: 1,
    seen: 6,
    correct: 5,
    wrong: 1,
  });
});

test('attempts are capped at 2000 newest and isolated per profile', () => {
  globalThis.localStorage = createMockStorage();

  const seed = Array.from({ length: 1999 }, (_, i) => ({
    cardId: 'w001',
    correct: true,
    seq: i,
  }));
  save(profileKey('p1', 'attempts'), seed);

  recordAttempt('p1', { cardId: 'w001', correct: true, seq: 1999 });
  recordAttempt('p1', { cardId: 'w002', correct: false, seq: 2000 });
  recordAttempt('p1', { cardId: 'w003', correct: true, seq: 2001 });

  const all = getAttempts('p1');
  assert.equal(all.length, 2000);
  assert.equal(all[0].seq, 2);
  assert.equal(all.at(-1).seq, 2001);

  const onlyW002 = getAttempts('p1', { cardId: 'w002' });
  assert.equal(onlyW002.length, 1);
  assert.equal(onlyW002[0].correct, false);

  const onlyWrong = getAttempts('p1', { correct: false });
  assert.equal(onlyWrong.length, 1);
  assert.equal(onlyWrong[0].cardId, 'w002');

  // Isolation between profiles
  assert.deepEqual(getAttempts('p2'), []);
  assert.deepEqual(getCardStat('p2', 'w001'), {
    box: 1,
    seen: 0,
    correct: 0,
    wrong: 0,
  });
});
