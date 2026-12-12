import test from 'node:test';
import assert from 'node:assert/strict';
import {
  t,
  getLang,
  setLang,
  detectBrowserLang,
  initLang,
  cardMeaning,
  cardExampleTranslation,
  SUPPORTED_LANGS,
} from '../js/core/i18n.js';
import { ZH_TW } from '../js/i18n/zh-TW.js';
import { VI } from '../js/i18n/vi.js';
import { WORDS } from '../data/words.js';
import {
  makeMeaningQuestion,
  makeSpellQuestion,
  makeListenQuestion,
  pickDodgeQuestion,
} from '../js/battle/questions.js';
import { migrateProfile, PROFILE_SCHEMA_VERSION } from '../js/core/profile.js';

function makeSeqRng(values) {
  let i = 0;
  return () => {
    const v = values[i % values.length];
    i += 1;
    return v;
  };
}

test('i18n supports zh-TW and vi, detects browser language, and interpolates params', () => {
  assert.deepEqual(SUPPORTED_LANGS, ['zh-TW', 'vi']);
  assert.equal(detectBrowserLang('vi'), 'vi');
  assert.equal(detectBrowserLang('vi-VN'), 'vi');
  assert.equal(detectBrowserLang('VI-vn'), 'vi');
  assert.equal(detectBrowserLang('zh-TW'), 'zh-TW');
  assert.equal(detectBrowserLang('en-US'), 'zh-TW');
  assert.equal(detectBrowserLang(''), 'zh-TW');

  setLang('zh-TW', { persist: false });
  assert.equal(getLang(), 'zh-TW');
  assert.equal(t('battle.skill.fireball'), '火球');
  assert.equal(t('battle.skill.spellslash'), '拼字斬');
  assert.equal(t('battle.skill.listen'), '聆聽');
  assert.equal(t('battle.skill.order'), '重組');

  setLang('vi', { persist: false });
  assert.equal(getLang(), 'vi');
  assert.equal(t('battle.skill.fireball'), 'Cầu Lửa');
  assert.equal(t('battle.skill.spellslash'), 'Chém Chính Tả');
  assert.equal(t('battle.skill.listen'), 'Lắng Nghe');
  assert.equal(t('battle.skill.order'), 'Sắp Xếp Câu');

  assert.equal(initLang({ search: '?lang=vi', navLang: 'zh-TW' }), 'vi');
  assert.equal(initLang({ search: '?lang=zh-TW', navLang: 'vi-VN' }), 'zh-TW');
  assert.equal(initLang({ search: '', navLang: 'vi-VN' }), 'vi');

  // Reset to default zh-TW so other tests stay isolated
  setLang('zh-TW', { persist: false });
});

test('i18n falls back to zh-TW on missing key and warns only when ?debug=1', () => {
  const origWarn = console.warn;
  const origLocation = globalThis.location;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));

  try {
    setLang('vi', { persist: false });
    globalThis.location = { search: '' };
    const missingNonDebug = t('__nonexistent_key_test__');
    assert.equal(missingNonDebug, '__nonexistent_key_test__');
    assert.equal(warnings.length, 0);

    globalThis.location = { search: '?debug=1' };
    t('__nonexistent_key_test__');
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = origWarn;
    if (origLocation === undefined) delete globalThis.location;
    else globalThis.location = origLocation;
    setLang('zh-TW', { persist: false });
  }
});

test('zh-TW and vi dictionaries have matching keys with non-empty strings', () => {
  const zhKeys = Object.keys(ZH_TW).sort();
  const viKeys = Object.keys(VI).sort();
  assert.deepEqual(viKeys, zhKeys, 'VI and ZH_TW dictionaries must have identical key sets');

  for (const key of zhKeys) {
    assert.equal(typeof ZH_TW[key], 'string', `ZH_TW[${key}] must be string`);
    assert.ok(ZH_TW[key].trim().length > 0, `ZH_TW[${key}] must be non-empty`);
    assert.equal(typeof VI[key], 'string', `VI[${key}] must be string`);
    assert.ok(VI[key].trim().length > 0, `VI[${key}] must be non-empty`);
  }
});

test('WORDS entries all have non-empty zh, vi, exampleZh, and exampleVi', () => {
  for (const entry of WORDS) {
    assert.equal(typeof entry.zh, 'string', `${entry.id} missing zh`);
    assert.ok(entry.zh.trim().length > 0, `${entry.id} empty zh`);
    assert.equal(typeof entry.vi, 'string', `${entry.id} missing vi`);
    assert.ok(entry.vi.trim().length > 0, `${entry.id} empty vi`);
    assert.equal(typeof entry.exampleVi, 'string', `${entry.id} missing exampleVi`);
    assert.ok(entry.exampleVi.trim().length > 0, `${entry.id} empty exampleVi`);
  }
});

test('question builders display meaning according to selected language (zh-TW vs vi)', () => {
  const rng = makeSeqRng([0.13, 0.71, 0.42, 0.89, 0.27]);
  const card = WORDS.find((w) => w.id === 'w001');

  assert.equal(cardMeaning(card, 'zh-TW'), card.zh);
  assert.equal(cardMeaning(card, 'vi'), card.vi);
  assert.equal(cardExampleTranslation(card, 'zh-TW'), card.exampleZh);
  assert.equal(cardExampleTranslation(card, 'vi'), card.exampleVi);

  const mqVi = makeMeaningQuestion(card, WORDS, rng, 'vi');
  assert.equal(mqVi.prompt, card.vi);

  const sqVi = makeSpellQuestion(card, 'vi');
  assert.equal(sqVi.prompt, card.vi);

  const lqVi = makeListenQuestion(card, WORDS, rng, 'vi');
  assert.equal(lqVi.answer, card.vi);
  assert.ok(lqVi.options.includes(card.vi));
  assert.equal(new Set(lqVi.options).size, 4);

  const dqVi = pickDodgeQuestion(WORDS.slice(0, 10), 'w001', makeSeqRng([0.0, 0.1]), WORDS, 'vi');
  assert.ok(dqVi);
  assert.equal(dqVi.shownZh, WORDS.find((w) => w.id === dqVi.cardId).vi);
});

test('migrateProfile safely upgrades legacy profiles (dsad / sád / Huy) without losing XP or data', () => {
  const legacyProfiles = [
    {
      id: 'p_old_dsad',
      name: 'dsad',
      hair: '#262b38',
      outfit: '#254a8a',
      job: 'swordsman',
      xp: 85,
      stats: { vocab: 60, grammar: 25, listening: 0, talk: 0 },
      hintScrolls: 2,
      bossesDefeated: [],
      introSeen: true,
    },
    {
      id: 'p_old_sad',
      name: 'sád',
      hair: '#e5b84b',
      outfit: '#9f2c38',
      job: 'mage',
      xp: 210,
      stats: { vocab: 120, grammar: 90, listening: 0, talk: 0 },
      hintScrolls: 3,
      bossesDefeated: [],
      introSeen: true,
    },
    {
      id: 'p_old_huy',
      name: 'Huy',
      hair: '#3b82c4',
      outfit: '#236b52',
      job: 'archer',
      xp: 520,
      stats: { vocab: 250, grammar: 150, listening: 70, talk: 50 },
      hintScrolls: 6,
      bossesDefeated: ['boss1'],
      introSeen: true,
    },
  ];

  for (const legacy of legacyProfiles) {
    const migrated = migrateProfile(legacy);
    assert.equal(migrated.schemaVersion, PROFILE_SCHEMA_VERSION);
    assert.equal(migrated.id, legacy.id);
    assert.equal(migrated.name, legacy.name);
    assert.equal(migrated.xp, legacy.xp);
    assert.deepEqual(migrated.stats, legacy.stats);
    assert.deepEqual(migrated.bossesDefeated, legacy.bossesDefeated);
    assert.equal(migrated.hintScrolls, legacy.hintScrolls);
    assert.equal(migrated.lang, 'zh-TW');
    assert.deepEqual(migrated.equippedRunes, []);
    assert.equal(migrated.runeDust, 0);
    assert.deepEqual(migrated.runeVisualBoosts, {});
    const expectedBestiary = legacy.bossesDefeated.length
      ? Object.fromEntries(legacy.bossesDefeated.map((b) => [b, { seen: 1, wins: 1 }]))
      : {};
    assert.deepEqual(migrated.bestiary, expectedBestiary);
    assert.equal(migrated.tutorialSeen, false);
    assert.equal(migrated.currentZone, 'village');
    assert.deepEqual(migrated.dailyDungeon, { lastClearedDate: null, totalClears: 0 });
    assert.equal(migrated.guildRegistered, false);
  }
});
