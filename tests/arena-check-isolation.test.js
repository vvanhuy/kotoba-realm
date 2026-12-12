import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createProfile,
  getActive,
  isArenaCheckProfile,
  listProfiles,
  purgeArenaCheckProfiles,
  saveProfile,
} from '../js/core/profile.js';
import { createArenaCheckProfile } from '../js/tools/arena-check-profile.js';
import { load, profileKey, recordAttempt, save } from '../js/core/storage.js';
import { STORAGE_PREFIX } from '../js/core/config.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
    keys() { return Array.from(map.keys()); },
  };
}

test('arena-check demo profile carries isArenaCheck/isTestHero flags and never writes to real profiles or localStorage', () => {
  const ls = createMockStorage();
  globalThis.localStorage = ls;

  const real = createProfile({ name: 'Huy', hair: '#262b38', outfit: '#254a8a', job: 'swordsman' });
  const fake = createArenaCheckProfile({ job: 'bow', lang: 'vi' });

  assert.equal(fake.isArenaCheck, true);
  assert.equal(fake.isTestHero, true);
  assert.equal(isArenaCheckProfile(fake), true);
  assert.equal(isArenaCheckProfile(real), false);

  // Attempting to save or record attempts for arena-check profile must NOT pollute real profiles
  assert.equal(saveProfile(fake), false);
  recordAttempt(fake.id, { cardId: 'w001', correct: true, type: 'meaning' });

  const profiles = listProfiles();
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].id, real.id);
  assert.equal(getActive()?.id, real.id);
  assert.equal(ls.getItem(profileKey(fake.id, 'attempts')), null);
  assert.equal(ls.getItem(profileKey(fake.id, 'cardStats')), null);
});

test('migration purges leaked arena-check profiles by flags/id WITHOUT deleting real profiles that share the same name', () => {
  const ls = createMockStorage();
  globalThis.localStorage = ls;

  // Real user who genuinely named their hero "檢驗勇者"
  const realSameName = createProfile({
    name: '檢驗勇者',
    hair: '#262b38',
    outfit: '#254a8a',
    job: 'swordsman',
  });

  // Simulate previously leaked fake profiles in kr.v1.profiles
  const profilesKey = `${STORAGE_PREFIX}profiles`;
  const rawMap = load(profilesKey, {});
  rawMap['arena-check-demo'] = {
    id: 'arena-check-demo',
    name: '檢驗勇者',
    hair: '#38bdf8',
    outfit: '#6366f1',
    job: 'swordsman',
    xp: 450,
    stats: { vocab: 80, grammar: 40, listening: 20, talk: 10 },
    hintScrolls: 3,
    bossesDefeated: [],
  };
  rawMap['p_flagged_fake'] = {
    id: 'p_flagged_fake',
    name: 'SomeOtherName',
    isTestHero: true,
    hair: '#38bdf8',
    outfit: '#6366f1',
    job: 'mage',
    xp: 100,
    stats: { vocab: 0, grammar: 0, listening: 0, talk: 0 },
    hintScrolls: 3,
    bossesDefeated: [],
  };
  save(profilesKey, rawMap);
  save(`${STORAGE_PREFIX}activeProfile`, 'arena-check-demo');
  save(profileKey('arena-check-demo', 'attempts'), [{ cardId: 'w001', correct: true }]);

  const removedIds = purgeArenaCheckProfiles();
  assert.ok(removedIds.includes('arena-check-demo'));
  assert.ok(removedIds.includes('p_flagged_fake'));
  assert.ok(!removedIds.includes(realSameName.id));

  // Real profile with name "檢驗勇者" MUST survive intact
  const remaining = listProfiles();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, realSameName.id);
  assert.equal(remaining[0].name, '檢驗勇者');
  assert.equal(getActive(), null);
  assert.equal(ls.getItem(profileKey('arena-check-demo', 'attempts')), null);
});
