import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_SIGNS,
  GUILD_QUEST_OPTIONS,
  getSignTranslation,
  evaluateGuildChoice,
} from '../js/world/world-english.js';

test('WORLD_SIGNS entries have non-empty English text and zh-TW / vi translations', () => {
  assert.ok(Array.isArray(WORLD_SIGNS) && WORLD_SIGNS.length >= 4);
  for (const sign of WORLD_SIGNS) {
    assert.ok(typeof sign.id === 'string' && sign.id.length > 0);
    assert.ok(typeof sign.en === 'string' && sign.en.length > 0);
    assert.ok(typeof sign.zh === 'string' && sign.zh.length > 0);
    assert.ok(typeof sign.vi === 'string' && sign.vi.length > 0);
    assert.equal(getSignTranslation(sign, 'zh-TW'), sign.zh);
    assert.equal(getSignTranslation(sign, 'vi'), sign.vi);
  }
});

test('evaluateGuildChoice unlocks quest on contextual English reply and gives gentle non-punitive hint on wrong choice', () => {
  assert.equal(GUILD_QUEST_OPTIONS.length, 3);
  const correctOpt = GUILD_QUEST_OPTIONS.find((o) => o.correct);
  assert.ok(correctOpt && /register/i.test(correctOpt.text));

  const ok = evaluateGuildChoice(correctOpt.id);
  assert.equal(ok.correct, true);
  assert.equal(ok.penalty, 0);

  const wrongOpt = GUILD_QUEST_OPTIONS.find((o) => !o.correct);
  const wrong = evaluateGuildChoice(wrongOpt.id);
  assert.equal(wrong.correct, false);
  assert.equal(wrong.penalty, 0);
  assert.ok(typeof wrong.hintKey === 'string' && wrong.hintKey.length > 0);
});
