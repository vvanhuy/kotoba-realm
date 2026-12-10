import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeMeaningQuestion,
  makeOrderQuestion,
  isOrderCorrect,
  isAnswerCorrect,
  makeTalkQuestion,
  pickQuestionCard,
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
