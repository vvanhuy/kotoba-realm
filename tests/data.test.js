import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCards, gameCards, pickDistractors } from '../js/core/data.js';
import { save, profileKey } from '../js/core/storage.js';
import { WORDS } from '../data/words.js';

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

function makeSeqRng(values) {
  let i = 0;
  return () => {
    const val = values[i % values.length];
    i += 1;
    return val;
  };
}

test('loadCards returns WORDS and appends profile userCards when profileId is provided', () => {
  globalThis.localStorage = createMockStorage();

  const base = loadCards();
  assert.equal(base.length, WORDS.length);
  assert.notEqual(base, WORDS);

  const customCard = {
    id: 'u001',
    word: 'lantern',
    ipa: '/ˈlæntərn/',
    pos: 'n.',
    zh: '燈籠',
    example: 'She carried a bright lantern.',
    exampleZh: '她提著一盞明亮的燈籠。',
    topic: 'town',
    level: 1,
  };
  save(profileKey('p1', 'userCards'), [customCard]);

  const withCustom = loadCards('p1');
  assert.equal(withCustom.length, WORDS.length + 1);
  assert.deepEqual(withCustom.at(-1), customCard);

  const otherProfile = loadCards('p2');
  assert.equal(otherProfile.length, WORDS.length);
});

test('gameCards drops phrases', () => {
  const sample = [
    { id: '1', word: 'shield', pos: 'n.', zh: '盾牌', topic: 'battle' },
    { id: '2', word: 'watch out', pos: 'phrase', zh: '小心', topic: 'battle' },
    { id: '3', word: 'strike', pos: 'v.', zh: '攻擊', topic: 'battle' },
  ];
  const filtered = gameCards(sample);
  assert.deepEqual(
    filtered.map((c) => c.id),
    ['1', '3'],
  );
});

test('pickDistractors returns 3 distinct non-phrase cards ≠ answer with unique zh and prefers same topic', () => {
  const pool = [
    { id: 'a1', word: 'shield', pos: 'n.', zh: '盾牌', topic: 'battle' },
    { id: 'a2', word: 'buckler', pos: 'n.', zh: '盾牌', topic: 'battle' }, // duplicate zh with answer
    { id: 'a3', word: 'sword', pos: 'n.', zh: '長劍', topic: 'battle' },
    { id: 'a4', word: 'armor', pos: 'n.', zh: '盔甲', topic: 'battle' },
    { id: 'a5', word: 'arrow', pos: 'n.', zh: '箭矢', topic: 'battle' },
    { id: 'a6', word: 'watch out', pos: 'phrase', zh: '小心', topic: 'battle' },
    { id: 't1', word: 'market', pos: 'n.', zh: '市集', topic: 'town' },
    { id: 't2', word: 'bridge', pos: 'n.', zh: '橋梁', topic: 'town' },
  ];

  const rng = makeSeqRng([0.1, 0.5, 0.9, 0.2]);
  const distractors = pickDistractors(pool[0], 3, pool, rng);

  assert.equal(distractors.length, 3);
  const ids = new Set(distractors.map((c) => c.id));
  const zhs = new Set(distractors.map((c) => c.zh));
  assert.equal(ids.size, 3);
  assert.equal(zhs.size, 3);
  assert.ok(!ids.has(pool[0].id));
  assert.ok(!zhs.has(pool[0].zh));
  assert.ok(distractors.every((c) => c.pos !== 'phrase'));
  assert.ok(distractors.every((c) => c.topic === 'battle'));
});

test('pickDistractors falls back to same pos then remaining pool when same topic is small', () => {
  const pool = [
    { id: 'b1', word: 'shield', pos: 'n.', zh: '盾牌', topic: 'battle' },
    { id: 'b2', word: 'sword', pos: 'n.', zh: '長劍', topic: 'battle' },
    { id: 't1', word: 'market', pos: 'n.', zh: '市集', topic: 'town' },
    { id: 't2', word: 'trade', pos: 'v.', zh: '交易', topic: 'town' },
    { id: 't3', word: 'quiet', pos: 'adj.', zh: '安靜的', topic: 'town' },
  ];

  const rng = makeSeqRng([0.3, 0.7, 0.1]);
  const distractors = pickDistractors(pool[0], 3, pool, rng);

  assert.equal(distractors.length, 3);
  const ids = distractors.map((c) => c.id);
  // Must include same-topic b2 and same-pos t1 before falling back to other pos
  assert.ok(ids.includes('b2'));
  assert.ok(ids.includes('t1'));
  assert.ok(!ids.includes('b1'));
});

test('pickDistractors avoids duplicate zh among chosen distractors', () => {
  const pool = [
    { id: 'b1', word: 'shield', pos: 'n.', zh: '盾牌', topic: 'battle' },
    { id: 'b2', word: 'blade', pos: 'n.', zh: '刀刃', topic: 'battle' },
    { id: 'b3', word: 'edge', pos: 'n.', zh: '刀刃', topic: 'battle' },
    { id: 'b4', word: 'helmet', pos: 'n.', zh: '頭盔', topic: 'battle' },
    { id: 'b5', word: 'spear', pos: 'n.', zh: '長矛', topic: 'battle' },
  ];

  const distractors = pickDistractors(pool[0], 3, pool, () => 0.4);
  assert.equal(distractors.length, 3);
  assert.equal(new Set(distractors.map((c) => c.zh)).size, 3);
});
