import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  UI_PALETTE,
  VILLAGERS,
  VILLAGER_PROPORTIONS,
  getVillagerGreeting,
  isHeroInWaveRange,
  villagerHeadRatio,
} from '../js/world/villagers-data.js';
import { GAIT, sampleGaitAngles } from '../js/three-d/gait.js';

test('villager head-to-body ratio is about 1:5 (less chibi)', () => {
  const ratio = villagerHeadRatio();
  assert.ok(ratio >= 0.18 && ratio <= 0.22, `ratio ${ratio}`);
  assert.ok(VILLAGER_PROPORTIONS.headRadius < 0.24, 'smaller head than the old 0.24 rig');
});

test('villager clothing colours come from the ui-tokens palette', () => {
  const css = readFileSync(new URL('../css/ui-tokens.css', import.meta.url), 'utf8').toLowerCase();
  for (const hex of Object.values(UI_PALETTE)) {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const inHex = css.includes(hex);
    const inRgba = css.includes(`rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}`);
    assert.ok(inHex || inRgba, `${hex} missing in ui-tokens.css`);
  }
  const allowed = new Set(Object.values(UI_PALETTE));
  for (const v of VILLAGERS) {
    for (const key of ['tunic', 'cloak', 'trim']) assert.ok(allowed.has(v[key]), `${v.id}.${key}`);
    assert.ok(['cloak', 'apron'].includes(v.style));
  }
});

test('each villager has a short English greeting with zh-TW and vi translations', () => {
  assert.ok(VILLAGERS.length >= 3);
  const ids = new Set();
  VILLAGERS.forEach((v, i) => {
    ids.add(v.id);
    const g = getVillagerGreeting(i, 'zh-TW');
    const gv = getVillagerGreeting(i, 'vi');
    assert.ok(g.en.split(/\s+/).length <= 6 && /^[A-Za-z' ,!.?]+$/.test(g.en));
    assert.ok(g.translation.length > 0 && gv.translation.length > 0);
    assert.notEqual(g.translation, gv.translation);
  });
  assert.equal(ids.size, VILLAGERS.length);
});

test('villagers stop and wave when the hero is within range', () => {
  assert.equal(isHeroInWaveRange({ x: 0, z: 0 }, { x: 2, z: 1 }), true);
  assert.equal(isHeroInWaveRange({ x: 0, z: 0 }, { x: 6, z: 0 }), false);
});

test('shared gait angles drive villagers too: opposite arm/leg and bounded knees', () => {
  const a = sampleGaitAngles(Math.PI / 2, 1.3);
  assert.ok(a.leftLeg < 0 && a.rightLeg > 0);
  assert.ok(a.leftArm > 0 && a.rightArm < 0);
  for (let p = 0; p < Math.PI * 2; p += 0.1) {
    const s = sampleGaitAngles(p, GAIT.runSpeed);
    assert.ok(s.leftKnee >= 0 && s.rightKnee >= 0 && s.leftKnee < 2.2);
  }
});
