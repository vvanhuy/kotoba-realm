import test from 'node:test';
import assert from 'node:assert/strict';
import { ZONES, ZONE_LIST } from '../data/zones.js';
import {
  isZoneUnlocked,
  getUnlockedZones,
  getZoneById,
  getZoneForMonster,
} from '../js/core/zones.js';
import { getMonster } from '../data/monsters.js';

test('zones data defines 3 themed zones (village, market, library) with valid monsters, bosses, and distinct themes', () => {
  assert.deepEqual(
    ZONE_LIST.map((z) => z.id),
    ['village', 'market', 'library'],
  );

  const skyTops = new Set();
  for (const zone of ZONE_LIST) {
    assert.ok(Array.isArray(zone.topics) && zone.topics.length >= 2);
    assert.ok(Array.isArray(zone.monsters) && zone.monsters.length >= 2);
    assert.ok(typeof zone.bossId === 'string' && zone.bossId.length > 0);
    for (const mid of [...zone.monsters, zone.bossId]) {
      const m = getMonster(mid);
      assert.ok(m, `Monster "${mid}" in zone "${zone.id}" must exist in data/monsters.js`);
      assert.ok(m.weakTopic, `Monster "${mid}" must define weakTopic`);
    }
    assert.ok(getMonster(zone.bossId).isBoss, `Boss "${zone.bossId}" must have isBoss=true`);
    skyTops.add(zone.arenaTheme.skyTop);
  }
  assert.equal(skyTops.size, 3, 'Each zone must have a distinct arena skyTop color');
  assert.equal(ZONES.village.id, 'village');
});

test('zone unlock progression requires defeating the previous zone boss sequentially', () => {
  // Fresh player: only village unlocked
  assert.equal(isZoneUnlocked('village', []), true);
  assert.equal(isZoneUnlocked('market', []), false);
  assert.equal(isZoneUnlocked('library', []), false);
  assert.deepEqual(
    getUnlockedZones([]).map((z) => z.id),
    ['village'],
  );

  // Defeating boss1 unlocks market (not library yet)
  assert.equal(isZoneUnlocked('market', ['boss1']), true);
  assert.equal(isZoneUnlocked('library', ['boss1']), false);
  assert.deepEqual(
    getUnlockedZones(['boss1']).map((z) => z.id),
    ['village', 'market'],
  );

  // Defeating boss_market without boss1 still unlocks only if sequential prerequisite is met
  assert.equal(isZoneUnlocked('library', ['boss1', 'boss_market']), true);
  assert.deepEqual(
    getUnlockedZones(['boss1', 'boss_market']).map((z) => z.id),
    ['village', 'market', 'library'],
  );

  assert.equal(getZoneById('unknown')?.id, 'village');
  assert.equal(getZoneForMonster('boss_market')?.id, 'market');
  assert.equal(getZoneForMonster('ink_slime')?.id, 'library');
});
