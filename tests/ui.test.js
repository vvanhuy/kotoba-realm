import test from 'node:test';
import assert from 'node:assert/strict';
import { esc, shuffle, sample } from '../js/core/ui.js';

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
