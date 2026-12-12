import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SLIME_VARIANTS,
  sampleSlimeBlink,
  sampleSlimeIdle,
  sampleSlimePose,
  sampleSlimeWobble,
  slimeVariantForMonster,
  slimeVariantForZone,
} from '../js/three-d/slime-math.js';

test('slime variants map zones/monsters to teal, honey amber and ink purple', () => {
  assert.equal(SLIME_VARIANTS.village.body.toLowerCase(), '#2ec4b6');
  assert.equal(slimeVariantForMonster('slime').id, 'village');
  assert.equal(slimeVariantForMonster('market_slime').id, 'market');
  assert.equal(slimeVariantForMonster('ink_slime').id, 'library');
  assert.equal(slimeVariantForZone('library').id, 'library');
  assert.equal(slimeVariantForZone('nope').id, 'village');
});

test('idle squash & stretch is periodic and roughly volume preserving', () => {
  const a = sampleSlimeIdle(0.45);
  const b = sampleSlimeIdle(0.45 + 1.8);
  assert.ok(Math.abs(a.scaleY - b.scaleY) < 1e-9);
  for (let t = 0; t < 3.6; t += 0.1) {
    const s = sampleSlimeIdle(t);
    const vol = s.scaleX * s.scaleY * s.scaleZ;
    assert.ok(Math.abs(vol - 1) < 1e-9);
    assert.ok(s.scaleY > 0.9 && s.scaleY < 1.1);
  }
});

test('hit wobble decays over time and oscillates in sign', () => {
  const peak = Math.abs(sampleSlimeWobble(0));
  const late = Math.abs(sampleSlimeWobble(1.5));
  assert.ok(peak > 0.2);
  assert.ok(late < peak * 0.05);
  const signs = new Set();
  for (let t = 0; t < 0.6; t += 0.02) signs.add(Math.sign(sampleSlimeWobble(t)));
  assert.ok(signs.has(1) && signs.has(-1));
});

test('attack bounces up then slams down with a squash', () => {
  const peak = sampleSlimePose('attack', 0.4);
  const slam = sampleSlimePose('attack', 0.69);
  assert.ok(peak.offsetY > 0.3);
  assert.ok(slam.scaleY < 0.7);
  assert.equal(sampleSlimePose('attack', 0.99).offsetY, 0);
});

test('die melts into a puddle then fades to invisible', () => {
  const mid = sampleSlimePose('die', 0.55);
  assert.ok(mid.scaleY < 0.2 && mid.scaleX > 1.5 && mid.opacity === 1 && mid.puddle > 0.9);
  const end = sampleSlimePose('die', 1);
  assert.ok(end.opacity <= 0.001);
  assert.ok(sampleSlimePose('die', 0.8).opacity < 1);
});

test('hit pose flashes the letter and decays to rest', () => {
  assert.ok(sampleSlimePose('hit', 0.1).letterFlash > 0.5);
  assert.equal(sampleSlimePose('hit', 0.99).letterFlash < 0.01, true);
});

test('blink is deterministic, within 0..1 and happens occasionally', () => {
  let closed = 0;
  let max = 0;
  for (let t = 0; t < 60; t += 0.02) {
    const b = sampleSlimeBlink(t, 3);
    assert.ok(b >= 0 && b <= 1);
    assert.equal(b, sampleSlimeBlink(t, 3));
    if (b > 0.5) closed += 1;
    max = Math.max(max, b);
  }
  assert.ok(max > 0.95);
  assert.ok(closed > 0 && closed < 3000 * 0.1);
});
