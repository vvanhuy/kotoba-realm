import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recordMonsterSeen,
  recordMonsterWin,
  buildBestiaryEntries,
  backfillBestiaryFromHistory,
} from '../js/core/bestiary.js';
import { migrateProfile, PROFILE_SCHEMA_VERSION } from '../js/core/profile.js';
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

test('backfillBestiaryFromHistory and migrateProfile reconstruct legacy encounters and wins without losing existing counts', () => {
  const attempts = [
    // Session 1 vs slime (4 correct answers -> 1 win)
    { monsterId: 'slime', type: 'meaning', correct: true, at: '2026-12-10T10:00:00Z' },
    { monsterId: 'slime', type: 'meaning', correct: true, at: '2026-12-10T10:00:10Z' },
    { monsterId: 'slime', type: 'meaning', correct: false, at: '2026-12-10T10:00:20Z' },
    { monsterId: 'slime', type: 'dodge', correct: true, at: '2026-12-10T10:00:23Z' },
    { monsterId: 'slime', type: 'meaning', correct: true, at: '2026-12-10T10:00:30Z' },
    // Session 2 vs slime 10 minutes later (3 correct answers -> 2nd win)
    { monsterId: 'slime', type: 'meaning', correct: true, at: '2026-12-10T10:15:00Z' },
    { monsterId: 'slime', type: 'meaning', correct: true, at: '2026-12-10T10:15:12Z' },
    { monsterId: 'slime', type: 'meaning', correct: true, at: '2026-12-10T10:15:25Z' },
    // Partial encounter vs golem (only 1 attempt, not enough to count as win, still discovered)
    { monsterId: 'golem', type: 'order', correct: false, at: '2026-12-10T11:00:00Z' },
    // Malformed / missing monsterId ignored safely
    { type: 'meaning', correct: true, at: '2026-12-10T11:05:00Z' },
  ];

  const rebuilt = backfillBestiaryFromHistory({}, { attempts, bossesDefeated: ['boss1'] });
  assert.equal(rebuilt.slime.seen, 2);
  assert.equal(rebuilt.slime.wins, 2);
  assert.equal(rebuilt.slime.firstSeenAt, '2026-12-10T10:00:00Z');
  assert.equal(rebuilt.golem.seen, 1);
  assert.equal(rebuilt.golem.wins, 0);
  assert.equal(rebuilt.boss1.seen, 1);
  assert.equal(rebuilt.boss1.wins, 1);

  // Never lowers already-recorded higher bestiary counts
  const merged = backfillBestiaryFromHistory(
    { slime: { seen: 12, wins: 9, firstSeenAt: '2026-12-09T08:00:00Z' } },
    { attempts, bossesDefeated: [] },
  );
  assert.equal(merged.slime.seen, 12);
  assert.equal(merged.slime.wins, 9);
  assert.equal(merged.slime.firstSeenAt, '2026-12-09T08:00:00Z');

  // Legacy v2 profile (e.g. Huy) with empty bestiary migrates cleanly using attempts
  const legacyV2 = {
    id: 'p_huy',
    name: 'Huy',
    schemaVersion: 2,
    xp: 220,
    bossesDefeated: ['boss1'],
    bestiary: {},
  };
  const migrated = migrateProfile(legacyV2, { attempts });
  assert.equal(migrated.schemaVersion, PROFILE_SCHEMA_VERSION);
  assert.equal(migrated.xp, 220);
  assert.equal(migrated.bestiary.slime.wins, 2);
  assert.equal(migrated.bestiary.golem.seen, 1);
  assert.equal(migrated.bestiary.boss1.wins, 1);
});
