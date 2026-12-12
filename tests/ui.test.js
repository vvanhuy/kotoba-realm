import test from 'node:test';
import assert from 'node:assert/strict';
import { esc, shuffle, sample } from '../js/core/ui.js';
import { setLang } from '../js/core/i18n.js';
import { formatIntroPageCounter, getIntroFrames } from '../js/screens/title.js';

test('esc escapes HTML special characters', () => {
  assert.equal(
    esc(`<img src=x onerror="a">&'`),
    '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;',
  );
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(42), '42');
});

test('shuffle returns a new shuffled array without mutating input', () => {
  const original = [1, 2, 3, 4, 5];
  const copy = [...original];

  let step = 0;
  const rng = () => {
    const seq = [0.2, 0.8, 0.4, 0.6];
    return seq[step++ % seq.length];
  };

  const result = shuffle(original, rng);
  assert.deepEqual(original, copy);
  assert.notEqual(result, original);
  assert.deepEqual([...result].sort((a, b) => a - b), copy);

  // Deterministic with same rng sequence
  step = 0;
  assert.deepEqual(shuffle(original, rng), result);
});

test('sample returns n unique elements without mutating input', () => {
  const original = ['a', 'b', 'c', 'd', 'e'];
  const picked = sample(original, 3, () => 0.3);

  assert.equal(picked.length, 3);
  assert.equal(new Set(picked).size, 3);
  assert.ok(picked.every((x) => original.includes(x)));
  assert.deepEqual(original, ['a', 'b', 'c', 'd', 'e']);

  assert.equal(sample(original, 10, () => 0.5).length, 5);
  assert.deepEqual(sample(original, 0, () => 0.5), []);
});

test('intro story frames and page counter always report accurate 1..N / N totals in zh-TW and vi', () => {
  for (const lang of ['zh-TW', 'vi']) {
    setLang(lang, { persist: false, notify: false });
    const frames = getIntroFrames();
    assert.equal(frames.length, 3, `Expected 3 intro frames for ${lang}`);
    assert.ok(frames.every((f) => f.scene && f.speaker && f.line));
    assert.equal(formatIntroPageCounter(0, frames.length), '1 / 3');
    assert.equal(formatIntroPageCounter(1, frames.length), '2 / 3');
    assert.equal(formatIntroPageCounter(2, frames.length), '3 / 3');
  }
  // Guard against out-of-range pageIndex ever showing "2 / 1" or "3 / 1"
  assert.equal(formatIntroPageCounter(5, 3), '3 / 3');
  assert.equal(formatIntroPageCounter(2, 1), '1 / 1');
  setLang('zh-TW', { persist: false, notify: false });
});
