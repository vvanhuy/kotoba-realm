import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recordMonsterSeen,
  recordMonsterWin,
  buildBestiaryEntries,
} from '../js/core/bestiary.js';
import { MONSTER_LIST } from '../data/monsters.js';

test('recordMonsterSeen and recordMonsterWin track encounters and victories immutably', () => {
  const baseProfile = { id: 'p_1', name: 'Hero', bestiary: {} };

  const seen1 = recordMonsterSeen(baseProfile, 'slime', '2026-12-12T10:00:00Z');
  assert.deepEqual(baseProfile.bestiary, {}, 'input profile must not be mutated');
  assert.equal(seen1.bestiary.slime.seen, 1);
  assert.equal(seen1.bestiary.slime.wins, 0);
  assert.equal(seen1.bestiary.slime.firstSeenAt, '2026-12-12T10:00:00Z');

  const won1 = recordMonsterWin(seen1, 'slime', '2026-12-12T10:05:00Z');
  assert.equal(won1.bestiary.slime.seen, 1);
  assert.equal(won1.bestiary.slime.wins, 1);
  assert.equal(won1.bestiary.slime.firstSeenAt, '2026-12-12T10:00:00Z');

  // Winning directly without prior seen still marks seen >= 1
  const directWin = recordMonsterWin(baseProfile, 'golem', '2026-12-12T11:00:00Z');
  assert.equal(directWin.bestiary.golem.seen, 1);
  assert.equal(directWin.bestiary.golem.wins, 1);
});

test('buildBestiaryEntries hides undiscovered monsters behind discovered=false', () => {
  const profile = recordMonsterWin(
    recordMonsterSeen({ id: 'p_1', bestiary: {} }, 'slime'),
    'slime',
  );
  const entries = buildBestiaryEntries(MONSTER_LIST, profile.bestiary);
  assert.equal(entries.length, MONSTER_LIST.length);

  const slimeEntry = entries.find((e) => e.monster.id === 'slime');
  const golemEntry = entries.find((e) => e.monster.id === 'golem');
  assert.equal(slimeEntry.discovered, true);
  assert.equal(slimeEntry.wins, 1);
  assert.equal(golemEntry.discovered, false);
  assert.equal(golemEntry.wins, 0);
});
