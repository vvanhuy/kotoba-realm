import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeMeaningQuestion,
  makeSpellQuestion,
  makeListenQuestion,
  makeOrderQuestion,
  isOrderCorrect,
  isSpellCorrect,
  isAnswerCorrect,
  makeTalkQuestion,
  pickQuestionCard,
  pickDodgeQuestion,
  judgeDodge,
  resolveSkillSlot,
  summarizeReviewedWords,
} from '../js/battle/questions.js';
import { WORDS } from '../data/words.js';
import { BOSS_DIALOGUES, BOSS_TAUNTS } from '../data/dialogues.js';

function makeSeqRng(values) {
  let i = 0;
  return () => {
    const v = values[i % values.length];
    i += 1;
    return v;
  };
}

test('meaning question has 4 distinct options, answer inside, and no phrases', () => {
  const rng = makeSeqRng([0.13, 0.71, 0.42, 0.89, 0.27]);
  const target = WORDS.find((w) => w.id === 'w001');
  const q = makeMeaningQuestion(target, WORDS, rng);

  assert.equal(q.type, 'meaning');
  assert.equal(q.prompt, target.zh);
  assert.equal(q.answer, target.word);
  assert.equal(q.cardId, target.id);
  assert.equal(q.options.length, 4);
  assert.equal(new Set(q.options).size, 4);
  assert.ok(q.options.includes(target.word));

  const phraseWords = new Set(WORDS.filter((w) => w.pos === 'phrase').map((w) => w.word));
  assert.ok(q.options.every((opt) => !phraseWords.has(opt)));
});

test("meaning question prefers cards from the monster's topic when >= 4 available", () => {
  const rng = makeSeqRng([0.2, 0.5, 0.8, 0.1, 0.6]);
  const pool = [
    { id: 't1', word: 'village', pos: 'n.', zh: '村莊', topic: 'town', example: 'Music filled the village.' },
    { id: 't2', word: 'market', pos: 'n.', zh: '市集', topic: 'town', example: 'Bread is at the market.' },
    { id: 't3', word: 'bridge', pos: 'n.', zh: '橋梁', topic: 'town', example: 'Cross the old bridge.' },
    { id: 't4', word: 'lantern', pos: 'n.', zh: '燈籠', topic: 'town', example: 'Light the warm lantern.' },
    { id: 'b1', word: 'sword', pos: 'n.', zh: '長劍', topic: 'battle', example: 'Draw your silver sword.' },
    { id: 'b2', word: 'shield', pos: 'n.', zh: '盾牌', topic: 'battle', example: 'Raise your heavy shield.' },
  ];

  const picked = pickQuestionCard(pool, { topic: 'town', rng });
  assert.equal(picked.topic, 'town');

  const q = makeMeaningQuestion(picked, pool, rng);
  const townWords = new Set(['village', 'market', 'bridge', 'lantern']);
  assert.equal(q.options.length, 4);
  assert.ok(q.options.every((opt) => townWords.has(opt)));
});

test('order question from "Jimmy was born in January." keeps ending "." and is solvable', () => {
  const card = {
    id: 'test-order-1',
    word: 'January',
    pos: 'n.',
    zh: '一月',
    example: 'Jimmy was born in January.',
  };
  const rng = makeSeqRng([0.3, 0.7, 0.2, 0.9, 0.4]);
  const q = makeOrderQuestion(card, rng);

  assert.equal(q.type, 'order');
  assert.equal(q.cardId, card.id);
  assert.equal(q.ending, '.');
  assert.equal(q.answer, 'Jimmy was born in January');
  assert.equal(q.tokens.length, 5);
  assert.deepEqual([...q.tokens].sort(), ['January', 'Jimmy', 'born', 'in', 'was']);
  // Ensure tokens are scrambled (not identical to solved order)
  assert.notEqual(q.tokens.join(' '), q.answer);
  assert.equal(isOrderCorrect(q.answer.split(' '), q.answer), true);
});

test('isOrderCorrect ignores case of first word only', () => {
  const answer = 'Jimmy was born in January';
  assert.equal(isOrderCorrect(['Jimmy', 'was', 'born', 'in', 'January'], answer), true);
  assert.equal(isOrderCorrect(['jimmy', 'was', 'born', 'in', 'January'], answer), true);
  assert.equal(isOrderCorrect(['JIMMY', 'was', 'born', 'in', 'January'], answer), true);
  assert.equal(isOrderCorrect(['Jimmy', 'was', 'born', 'in', 'january'], answer), false);
  assert.equal(isOrderCorrect(['Jimmy', 'Was', 'born', 'in', 'January'], answer), false);
  assert.equal(isOrderCorrect(['was', 'Jimmy', 'born', 'in', 'January'], answer), false);
  assert.equal(isOrderCorrect(['Jimmy', 'was', 'born', 'in'], answer), false);
});

test('talk question has 3 distinct options with answer inside and dialogues bank has 12 fallback taunts', () => {
  assert.ok(BOSS_DIALOGUES.length >= 12);
  assert.ok(BOSS_TAUNTS.length >= 12);

  const rng = makeSeqRng([0.25, 0.6, 0.1, 0.8]);
  const q = makeTalkQuestion(rng);

  assert.equal(q.type, 'talk');
  assert.equal(typeof q.taunt, 'string');
  assert.ok(q.taunt.length > 0);
  assert.equal(q.options.length, 3);
  assert.equal(new Set(q.options).size, 3);
  assert.ok(q.options.includes(q.answer));
});

test('isAnswerCorrect evaluates meaning, talk, and order questions cleanly', () => {
  const meaningQ = { type: 'meaning', answer: 'shield', options: ['shield', 'sword', 'bow', 'helm'] };
  assert.equal(isAnswerCorrect(meaningQ, 'shield'), true);
  assert.equal(isAnswerCorrect(meaningQ, ' shield '), true);
  assert.equal(isAnswerCorrect(meaningQ, 'sword'), false);
  assert.equal(isAnswerCorrect(meaningQ, null), false);

  const talkQ = {
    type: 'talk',
    taunt: 'Silence!',
    answer: 'My words will break your spell!',
    options: ['My words will break your spell!', 'No.', 'Wait.'],
  };
  assert.equal(isAnswerCorrect(talkQ, 'My words will break your spell!'), true);
  assert.equal(isAnswerCorrect(talkQ, 'No.'), false);
  assert.equal(isAnswerCorrect(talkQ, 123), false);

  const orderQ = { type: 'order', answer: 'Jimmy was born in January', ending: '.' };
  assert.equal(isAnswerCorrect(orderQ, ['jimmy', 'was', 'born', 'in', 'January']), true);
  assert.equal(isAnswerCorrect(orderQ, ['Jimmy', 'was', 'born', 'in', 'january']), false);
  assert.equal(isAnswerCorrect(orderQ, 'Jimmy was born in January.'), true);
  assert.equal(isAnswerCorrect(null, 'shield'), false);
});

test('pickDodgeQuestion excludes excludeId, drops phrases, and pairs 50% true / 50% decoy zh', () => {
  const pool = [
    { id: 'w1', word: 'deliver', pos: 'v.', zh: '送到' },
    { id: 'w2', word: 'protect', pos: 'v.', zh: '保護' },
    { id: 'w3', word: 'ancient', pos: 'adj.', zh: '古老的' },
    { id: 'p1', word: 'look for', pos: 'phrase', zh: '尋找' },
  ];

  // rng() < 0.5 for truth roll -> isTrue === true
  const trueQ = pickDodgeQuestion(pool, 'w1', makeSeqRng([0.0, 0.2]));
  assert.equal(trueQ.type, 'dodge');
  assert.notEqual(trueQ.cardId, 'w1');
  assert.notEqual(trueQ.cardId, 'p1');
  assert.equal(trueQ.isTrue, true);
  assert.equal(trueQ.shownZh, trueQ.correctZh);
  assert.equal(trueQ.prompt, `${trueQ.word} = ${trueQ.shownZh}？`);

  // rng() >= 0.5 for truth roll -> isTrue === false with decoy zh from another word
  const falseQ = pickDodgeQuestion(pool, 'w1', makeSeqRng([0.0, 0.8, 0.0]));
  assert.equal(falseQ.type, 'dodge');
  assert.notEqual(falseQ.cardId, 'w1');
  assert.notEqual(falseQ.cardId, 'p1');
  assert.equal(falseQ.isTrue, false);
  assert.notEqual(falseQ.shownZh, falseQ.correctZh);
  assert.equal(falseQ.prompt, `${falseQ.word} = ${falseQ.shownZh}？`);

  // Never picks excluded card across many deterministic rolls
  for (let i = 0; i < 20; i += 1) {
    const q = pickDodgeQuestion(pool, 'w2', makeSeqRng([(i * 0.17) % 1, (i * 0.31) % 1, (i * 0.43) % 1]));
    assert.notEqual(q.cardId, 'w2');
    assert.notEqual(q.cardId, 'p1');
  }

  // Fallback to isTrue=true if only 1 eligible word exists and no distractor pool is provided
  const singleQ = pickDodgeQuestion([pool[0], pool[1]], 'w1', makeSeqRng([0.0, 0.9]));
  assert.equal(singleQ.cardId, 'w2');
  assert.equal(singleQ.isTrue, true);
  assert.equal(singleQ.shownZh, '保護');

  // Uses distractorPool when primary learned list has 1 card so decoy is still possible
  const decoyFromPoolQ = pickDodgeQuestion([pool[1]], 'w1', makeSeqRng([0.0, 0.9, 0.0]), pool);
  assert.equal(decoyFromPoolQ.cardId, 'w2');
  assert.equal(decoyFromPoolQ.isTrue, false);
  assert.notEqual(decoyFromPoolQ.shownZh, '保護');

  // Empty pool returns null cleanly
  assert.equal(pickDodgeQuestion([], 'w1', makeSeqRng([0.1])), null);
  assert.equal(pickDodgeQuestion([pool[0]], 'w1', makeSeqRng([0.1])), null);

  // Supports array/Set of excluded IDs (missed word + wrong choice + last dodge word)
  const pool4 = [
    ...pool.slice(0, 3),
    { id: 'w4', word: 'fountain', pos: 'n.', zh: '噴泉' },
  ];
  for (let i = 0; i < 12; i += 1) {
    const qArr = pickDodgeQuestion(
      pool4,
      ['w1', 'w2', 'w4'],
      makeSeqRng([(i * 0.23) % 1, (i * 0.37) % 1, (i * 0.51) % 1]),
    );
    assert.equal(qArr.cardId, 'w3');
  }
  const qSet = pickDodgeQuestion(pool4, new Set(['w1', 'w3', 'w4']), makeSeqRng([0.1, 0.2]));
  assert.equal(qSet.cardId, 'w2');
  assert.equal(pickDodgeQuestion(pool4, ['w1', 'w2', 'w3', 'w4'], makeSeqRng([0.1])), null);
});

test('judgeDodge evaluates boolean answer and 3000ms time limit accurately', () => {
  assert.deepEqual(judgeDodge(true, true, 1200, 3000), { dodged: true, reason: 'dodged' });
  assert.deepEqual(judgeDodge(false, false, 3000, 3000), { dodged: true, reason: 'dodged' });
  assert.deepEqual(judgeDodge(true, false, 900, 3000), { dodged: false, reason: 'wrong' });
  assert.deepEqual(judgeDodge(false, true, 1500, 3000), { dodged: false, reason: 'wrong' });
  assert.deepEqual(judgeDodge(true, true, 3001, 3000), { dodged: false, reason: 'timeout' });
  assert.deepEqual(judgeDodge(null, true, 3000, 3000), { dodged: false, reason: 'timeout' });
  assert.deepEqual(judgeDodge(undefined, false, 1000, 3000), { dodged: false, reason: 'timeout' });
  assert.deepEqual(judgeDodge(true, true, -5, 3000), { dodged: false, reason: 'timeout' });
});

test('B4 spell question and isSpellCorrect match case-insensitively with trim', () => {
  const target = WORDS.find((w) => w.id === 'w001');
  const q = makeSpellQuestion(target);
  assert.equal(q.type, 'spell');
  assert.equal(q.prompt, target.zh);
  assert.equal(q.answer, target.word);
  assert.equal(q.cardId, target.id);

  assert.equal(isSpellCorrect(target.word, target.word), true);
  assert.equal(isSpellCorrect(`  ${target.word.toUpperCase()}  `, target.word), true);
  assert.equal(isSpellCorrect(`${target.word}s`, target.word), false);
  assert.equal(isSpellCorrect('   ', target.word), false);
  assert.equal(isSpellCorrect(null, target.word), false);

  assert.equal(isAnswerCorrect(q, `  ${target.word.toUpperCase()} `), true);
  assert.equal(isAnswerCorrect(q, 'wrongword'), false);
});

test('B4 listen question builds 4 distinct zh options containing the answer', () => {
  const rng = makeSeqRng([0.19, 0.53, 0.81, 0.37, 0.64]);
  const target = WORDS.find((w) => w.id === 'w001');
  const q = makeListenQuestion(target, WORDS, rng);

  assert.equal(q.type, 'listen');
  assert.equal(q.prompt, target.word);
  assert.equal(q.answer, target.zh);
  assert.equal(q.cardId, target.id);
  assert.equal(q.options.length, 4);
  assert.equal(new Set(q.options).size, 4);
  assert.ok(q.options.includes(target.zh));
  assert.equal(isAnswerCorrect(q, target.zh), true);
  assert.equal(isAnswerCorrect(q, '肯定不是正確意思'), false);
});

test('Task 2 skill grading handles case variations and extra whitespace across all 4 skills', () => {
  // Skill 1 (meaning): extra leading/trailing spaces & case-insensitive fallback
  const meaningQ = { type: 'meaning', answer: 'shield', options: ['shield', 'sword', 'bow', 'helm'] };
  assert.equal(isAnswerCorrect(meaningQ, '  shield  '), true);
  assert.equal(isAnswerCorrect(meaningQ, 'SHIELD'), true);
  assert.equal(isAnswerCorrect(meaningQ, '  ShIeLd '), true);
  assert.equal(isAnswerCorrect(meaningQ, '  '), false);

  // Skill 2 (spell): case-insensitive, trims outer spaces, collapses inner whitespace
  const spellQ = { type: 'spell', prompt: '盾牌', answer: 'shield', cardId: 'w1' };
  assert.equal(isSpellCorrect('  SHIELD  ', 'shield'), true);
  assert.equal(isSpellCorrect('Shield', 'shield'), true);
  assert.equal(isSpellCorrect('ice   cream', 'ice cream'), true);
  assert.equal(isAnswerCorrect(spellQ, '  sHiElD  '), true);
  assert.equal(isAnswerCorrect(spellQ, 'sheild'), false);
  assert.equal(isAnswerCorrect(spellQ, ''), false);

  // Skill 3 (listen): trims extra whitespace around Traditional Chinese meaning
  const listenQ = { type: 'listen', prompt: 'shield', answer: '盾牌', options: ['盾牌', '長劍', '弓箭', '頭盔'] };
  assert.equal(isAnswerCorrect(listenQ, '  盾牌  '), true);
  assert.equal(isAnswerCorrect(listenQ, '長劍'), false);
  assert.equal(isAnswerCorrect(listenQ, '   '), false);

  // Skill 4 (order): trims token spaces, ignores first-word case, enforces rest case & token order
  const orderQ = { type: 'order', answer: 'Jimmy was born in January', ending: '.' };
  assert.equal(isAnswerCorrect(orderQ, ['  jimmy ', ' was ', 'born', 'in', ' January']), true);
  assert.equal(isAnswerCorrect(orderQ, '  jimmy   was   born in January.  '), true);
  assert.equal(isAnswerCorrect(orderQ, ['Jimmy', 'was', 'born', 'in', 'january']), false);
  assert.equal(isAnswerCorrect(orderQ, ['was', 'Jimmy', 'born', 'in', 'January']), false);
});

test('Task 2 resolveSkillSlot maps 1..4 and skill IDs to canonical skill index (0..3)', () => {
  assert.equal(resolveSkillSlot(1), 0);
  assert.equal(resolveSkillSlot(2), 1);
  assert.equal(resolveSkillSlot(3), 2);
  assert.equal(resolveSkillSlot(4), 3);
  assert.equal(resolveSkillSlot('2'), 1);
  assert.equal(resolveSkillSlot('fireball'), 0);
  assert.equal(resolveSkillSlot('spellslash'), 1);
  assert.equal(resolveSkillSlot('spell'), 1);
  assert.equal(resolveSkillSlot('listen'), 2);
  assert.equal(resolveSkillSlot('order'), 3);
  assert.equal(resolveSkillSlot(0), -1);
  assert.equal(resolveSkillSlot(5), -1);
  assert.equal(resolveSkillSlot('unknown'), -1);
});

test('Task 3 summarizeReviewedWords deduplicates reviewed cards and tracks correct/wrong counts', () => {
  const entries = [
    { id: 'w1', word: 'shield', zh: '盾牌', correct: true },
    { id: 'w2', word: 'ancient', zh: '古老的', correct: false },
    { id: 'w1', word: 'shield', zh: '盾牌', correct: true },
    { id: 'w2', word: 'ancient', zh: '古老的', correct: true },
    { id: 'w3', word: 'river', zh: '河流', correct: false },
    null,
    { id: '', word: '', zh: '' },
  ];
  const summary = summarizeReviewedWords(entries);
  assert.equal(summary.length, 3);
  assert.deepEqual(summary[0], {
    id: 'w1',
    word: 'shield',
    zh: '盾牌',
    correctCount: 2,
    wrongCount: 0,
    hadWrong: false,
  });
  assert.deepEqual(summary[1], {
    id: 'w2',
    word: 'ancient',
    zh: '古老的',
    correctCount: 1,
    wrongCount: 1,
    hadWrong: true,
  });
  assert.deepEqual(summary[2], {
    id: 'w3',
    word: 'river',
    zh: '河流',
    correctCount: 0,
    wrongCount: 1,
    hadWrong: true,
  });
  assert.deepEqual(summarizeReviewedWords([]), []);
});
