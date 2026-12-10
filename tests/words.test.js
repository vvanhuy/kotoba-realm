import test from 'node:test';
import assert from 'node:assert/strict';
import { WORDS } from '../data/words.js';

const ALLOWED_TOPICS = new Set([
  'battle',
  'town',
  'magic',
  'adventure',
  'nature',
  'feelings',
]);
const ALLOWED_POS = new Set(['n.', 'v.', 'adj.', 'adv.', 'phrase']);
const SIMPLIFIED_CHARS = '这们个说时为对学习语词见还进过';

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function exampleMatchesWord(example, word) {
  const lowerExample = example.toLowerCase();
  const lowerWord = word.toLowerCase().trim();

  if (lowerWord.includes(' ')) {
    const pattern = new RegExp(`\\b${escapeRegExp(lowerWord)}\\b`, 'i');
    return pattern.test(lowerExample);
  }

  const stems = new Set([lowerWord]);
  if (lowerWord.endsWith('e') && lowerWord.length > 2) {
    stems.add(lowerWord.slice(0, -1));
  }
  if (lowerWord.endsWith('y') && lowerWord.length > 2) {
    stems.add(`${lowerWord.slice(0, -1)}i`);
  }

  for (const stem of stems) {
    const escaped = escapeRegExp(stem);
    const pattern = new RegExp(`\\b${escaped}(?:s|es|ed|d|ing)?\\b`, 'i');
    if (pattern.test(lowerExample)) {
      return true;
    }
  }
  return false;
}

test('WORDS is non-empty and every present topic is valid with exactly 20 entries', () => {
  assert.ok(Array.isArray(WORDS) && WORDS.length > 0, 'WORDS must be a non-empty array');

  const counts = new Map();
  for (const entry of WORDS) {
    assert.ok(
      ALLOWED_TOPICS.has(entry.topic),
      `Invalid topic "${entry.topic}" on ${entry.id}`,
    );
    counts.set(entry.topic, (counts.get(entry.topic) || 0) + 1);
  }

  for (const [topic, count] of counts.entries()) {
    assert.equal(count, 20, `Topic "${topic}" should have exactly 20 words, got ${count}`);
  }
});

test('ids and words are unique', () => {
  const ids = new Set();
  const words = new Set();

  for (const entry of WORDS) {
    assert.ok(!ids.has(entry.id), `Duplicate id: ${entry.id}`);
    ids.add(entry.id);

    const key = String(entry.word).trim().toLowerCase();
    assert.ok(!words.has(key), `Duplicate word: ${entry.word}`);
    words.add(key);
  }
});

test('every entry has all required fields, non-empty strings, valid pos, ipa, and level', () => {
  const stringFields = ['id', 'word', 'ipa', 'pos', 'zh', 'example', 'exampleZh', 'topic'];

  for (const entry of WORDS) {
    for (const field of stringFields) {
      assert.equal(
        typeof entry[field],
        'string',
        `Entry ${entry.id} field "${field}" must be a string`,
      );
      assert.ok(
        entry[field].trim().length > 0,
        `Entry ${entry.id} field "${field}" must be non-empty`,
      );
    }

    assert.ok(
      ALLOWED_POS.has(entry.pos),
      `Entry ${entry.id} has invalid pos "${entry.pos}"`,
    );
    assert.match(
      entry.ipa,
      /^\/.+\/$/,
      `Entry ${entry.id} ipa "${entry.ipa}" must be wrapped in /.../`,
    );
    assert.ok(
      Number.isInteger(entry.level) && entry.level >= 1 && entry.level <= 3,
      `Entry ${entry.id} level must be integer 1–3, got ${entry.level}`,
    );
  }
});

test('example has 4–10 words and contains the word (or -s/-ed/-ing form)', () => {
  for (const entry of WORDS) {
    const tokens = entry.example.trim().split(/\s+/).filter(Boolean);
    assert.ok(
      tokens.length >= 4 && tokens.length <= 10,
      `Entry ${entry.id} example "${entry.example}" has ${tokens.length} words (expected 4–10)`,
    );
    assert.ok(
      exampleMatchesWord(entry.example, entry.word),
      `Entry ${entry.id} example "${entry.example}" must contain "${entry.word}" (or -s/-ed/-ing form)`,
    );
  }
});

test('zh and exampleZh contain no common simplified characters', () => {
  const simplifiedSet = new Set([...SIMPLIFIED_CHARS]);

  for (const entry of WORDS) {
    for (const field of ['zh', 'exampleZh']) {
      for (const ch of entry[field]) {
        assert.ok(
          !simplifiedSet.has(ch),
          `Entry ${entry.id} ${field} "${entry[field]}" contains simplified char "${ch}"`,
        );
      }
    }
  }
});
