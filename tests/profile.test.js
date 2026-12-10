import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createProfile,
  listProfiles,
  getActive,
  setActive,
  saveProfile,
  deleteProfile,
  exportSave,
  importSave,
} from '../js/core/profile.js';
import { levelOf, rankOf } from '../js/core/progression.js';
import {
  recordAttempt,
  getAttempts,
  getCardStat,
  save,
  load,
  profileKey,
} from '../js/core/storage.js';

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
    snapshot() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('new profile starts at F rank, level 1, 0 xp and validates name', () => {
  globalThis.localStorage = createMockStorage();

  assert.throws(
    () => createProfile({ name: '   ', hair: '#2c3e50', outfit: '#1e3a8a', job: 'swordsman' }),
    /請輸入角色名稱/,
  );
  assert.throws(
    () => createProfile({ name: '一二三四五六七八九十甲乙丙', hair: '#2c3e50', outfit: '#1e3a8a', job: 'swordsman' }),
    /名稱最多 12 個字/,
  );

  const p = createProfile({
    name: '  見習勇者  ',
    hair: '#2c3e50',
    outfit: '#1e3a8a',
    job: 'swordsman',
  });

  assert.equal(p.name, '見習勇者');
  assert.equal(p.xp, 0);
  assert.equal(levelOf(p.xp), 1);
  assert.equal(rankOf(p.xp, p.bossesDefeated), 'F');
  assert.deepEqual(p.stats, { vocab: 0, grammar: 0, listening: 0, talk: 0 });
  assert.deepEqual(p.bossesDefeated, []);
  assert.equal(getActive()?.id, p.id);
  assert.equal(listProfiles().length, 1);
});

test('setActive, saveProfile, and deleteProfile manage local profiles safely', () => {
  globalThis.localStorage = createMockStorage();

  const a = createProfile({ name: '勇者甲', hair: '#111111', outfit: '#222222', job: 'swordsman' });
  const b = createProfile({ name: '法師乙', hair: '#333333', outfit: '#444444', job: 'mage' });

  assert.equal(listProfiles().length, 2);
  setActive(a.id);
  assert.equal(getActive()?.id, a.id);

  const updatedA = { ...a, xp: 160 };
  saveProfile(updatedA);
  assert.equal(getActive()?.xp, 160);

  recordAttempt(a.id, { cardId: 'w001', correct: true, type: 'meaning' });
  deleteProfile(a.id);

  assert.equal(listProfiles().length, 1);
  assert.equal(listProfiles()[0].id, b.id);
  assert.equal(getActive(), null);
  assert.deepEqual(getAttempts(a.id), []);
});

test('profiles isolate learning data', () => {
  globalThis.localStorage = createMockStorage();

  const a = createProfile({ name: '角色A', hair: '#111111', outfit: '#222222', job: 'swordsman' });
  const b = createProfile({ name: '角色B', hair: '#333333', outfit: '#444444', job: 'archer' });

  recordAttempt(a.id, { cardId: 'w001', correct: true, type: 'meaning' });
  recordAttempt(a.id, { cardId: 'w001', correct: true, type: 'meaning' });

  assert.equal(getAttempts(a.id).length, 2);
  assert.equal(getCardStat(a.id, 'w001').box, 3);

  assert.deepEqual(getAttempts(b.id), []);
  assert.deepEqual(getCardStat(b.id, 'w001'), {
    box: 1,
    seen: 0,
    correct: 0,
    wrong: 0,
  });
});

test('export -> import round-trip keeps profile, attempts, cardStats, and userCards', () => {
  globalThis.localStorage = createMockStorage();

  const p = createProfile({ name: '小輝', hair: '#f1c40f', outfit: '#166534', job: 'mage' });
  const updated = {
    ...p,
    xp: 220,
    stats: { vocab: 150, grammar: 70, listening: 0, talk: 0 },
    hintScrolls: 5,
  };
  saveProfile(updated);

  recordAttempt(p.id, { cardId: 'w001', correct: true, type: 'meaning' });
  recordAttempt(p.id, { cardId: 'w002', correct: false, type: 'meaning' });
  const customCard = {
    id: 'u001',
    word: 'crystal',
    ipa: '/ˈkrɪstəl/',
    pos: 'n.',
    zh: '水晶',
    example: 'A glowing crystal lit the cave.',
    exampleZh: '一顆發光的水晶照亮了洞穴。',
    topic: 'magic',
    level: 1,
  };
  save(profileKey(p.id, 'userCards'), [customCard]);

  const exportedJson = exportSave(p.id);

  // Import into a brand new storage instance
  globalThis.localStorage = createMockStorage();
  const imported = importSave(exportedJson);

  assert.equal(imported.id, p.id);
  assert.equal(imported.name, '小輝');
  assert.equal(imported.xp, 220);
  assert.deepEqual(imported.stats, { vocab: 150, grammar: 70, listening: 0, talk: 0 });
  assert.equal(imported.hintScrolls, 5);
  assert.equal(getAttempts(imported.id).length, 2);
  assert.equal(getCardStat(imported.id, 'w001').box, 2);
  assert.equal(getCardStat(imported.id, 'w002').wrong, 1);
  assert.deepEqual(load(profileKey(imported.id, 'userCards'), []), [customCard]);
});

test('importSave rejects wrong version, missing profile, invalid fields, or non-JSON without touching storage', () => {
  const ls = createMockStorage();
  globalThis.localStorage = ls;

  const existing = createProfile({ name: '既有角色', hair: '#111111', outfit: '#222222', job: 'archer' });
  recordAttempt(existing.id, { cardId: 'w001', correct: true, type: 'meaning' });
  const before = ls.snapshot();

  const badPayloads = [
    '{not-json',
    'null',
    JSON.stringify({ version: 2, profile: existing, attempts: [], cardStats: {}, userCards: [] }),
    JSON.stringify({ version: 1, attempts: [], cardStats: {}, userCards: [] }),
    JSON.stringify({ version: 1, profile: { id: 'x' }, attempts: [], cardStats: {}, userCards: [] }),
    JSON.stringify({ version: 1, profile: existing, attempts: 'bad', cardStats: {}, userCards: [] }),
    JSON.stringify({ version: 1, profile: existing, attempts: [], cardStats: [], userCards: [] }),
    JSON.stringify({ version: 1, profile: existing, attempts: [], cardStats: {}, userCards: null }),
  ];

  for (const payload of badPayloads) {
    assert.throws(() => importSave(payload), /存檔格式錯誤/);
    assert.deepEqual(ls.snapshot(), before);
  }
});

test('importSave rejects malformed userCards and invalid profile ids without touching storage', () => {
  const ls = createMockStorage();
  globalThis.localStorage = ls;

  const existing = createProfile({ name: '既有角色', hair: '#111111', outfit: '#222222', job: 'archer' });
  const before = ls.snapshot();

  const badCardPayloads = [
    JSON.stringify({ version: 1, profile: existing, attempts: [], cardStats: {}, userCards: [{ id: 'u1', zh: '無英文' }] }),
    JSON.stringify({ version: 1, profile: existing, attempts: [], cardStats: {}, userCards: [{ id: 'u1', word: 'gem', zh: '  ' }] }),
    JSON.stringify({ version: 1, profile: existing, attempts: [], cardStats: {}, userCards: [{ id: '', word: 'gem', zh: '寶石' }] }),
    JSON.stringify({ version: 1, profile: existing, attempts: [], cardStats: {}, userCards: [{ id: 'u1', word: 42, zh: '寶石' }] }),
  ];

  for (const payload of badCardPayloads) {
    assert.throws(() => importSave(payload), /存檔格式錯誤/);
    assert.deepEqual(ls.snapshot(), before);
  }

  const badIdPayloads = [
    '__proto__',
    'constructor',
    'prototype',
    'bad-id',
    'hero1',
    'p_UPPER',
    'p_../x',
  ].map((badId) =>
    JSON.stringify({
      version: 1,
      profile: { ...existing, id: badId },
      attempts: [],
      cardStats: {},
      userCards: [],
    }),
  );

  for (const payload of badIdPayloads) {
    assert.throws(() => importSave(payload), /存檔格式錯誤/);
    assert.deepEqual(ls.snapshot(), before);
  }
});

test('importSave assigns a new profile id when imported id collides with an existing profile', () => {
  const ls = createMockStorage();
  globalThis.localStorage = ls;

  const original = createProfile({ name: '原始角色', hair: '#111111', outfit: '#222222', job: 'swordsman' });
  recordAttempt(original.id, { cardId: 'w001', correct: true, type: 'meaning' });

  const exported = exportSave(original.id);
  const parsed = JSON.parse(exported);
  parsed.profile.name = '匯入角色';
  parsed.profile.xp = 300;
  parsed.userCards = [{ id: 'u_imp_1', word: 'relic', zh: '遺物', pos: 'n.', topic: 'custom' }];

  const imported = importSave(JSON.stringify(parsed));

  assert.notEqual(imported.id, original.id);
  assert.match(imported.id, /^p_[a-z0-9_]+$/);
  assert.equal(imported.name, '匯入角色');
  assert.equal(imported.xp, 300);

  // Both profiles exist and original data was not overwritten
  const all = listProfiles();
  assert.equal(all.length, 2);
  const stillOriginal = all.find((p) => p.id === original.id);
  assert.equal(stillOriginal?.name, '原始角色');
  assert.equal(stillOriginal?.xp, 0);
  assert.equal(getAttempts(original.id).length, 1);
  assert.equal(load(profileKey(imported.id, 'userCards'), []).length, 1);
});
