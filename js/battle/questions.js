// Pure question builders for meaning, sentence ordering, and boss phase 3 dialogue.
// Must NOT import DOM or Three.js.

import { BOSS_DIALOGUES } from '../../data/dialogues.js';
import { gameCards, pickDistractors } from '../core/data.js';
import { shuffle } from '../core/ui.js';

const TRAILING_PUNCT_RE = /([.?!]+)$/;

function exampleWordCount(example) {
  if (typeof example !== 'string') return 0;
  const clean = example.trim().replace(TRAILING_PUNCT_RE, '').trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

export function pickQuestionCard(
  pool,
  { topic, topics, rng = Math.random, requireExample = false } = {},
) {
  let playable = gameCards(pool);
  if (requireExample) {
    playable = playable.filter((card) => {
      const count = exampleWordCount(card?.example);
      return count >= 4 && count <= 10;
    });
  }
  if (playable.length === 0) {
    throw new Error('沒有可用的題目單字');
  }

  const preferredTopics = [];
  if (topic) preferredTopics.push(topic);
  if (Array.isArray(topics)) {
    for (const t of topics) {
      if (t && !preferredTopics.includes(t)) preferredTopics.push(t);
    }
  }

  let candidates = playable;
  if (preferredTopics.length > 0) {
    const topicSet = new Set(preferredTopics);
    const matching = playable.filter((card) => topicSet.has(card.topic));
    if (matching.length >= 4) {
      candidates = matching;
    }
  }

  const idx = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[idx];
}

export function makeMeaningQuestion(card, pool, rng = Math.random) {
  if (!card || card.pos === 'phrase') {
    throw new Error('題目單字不可為空或片語');
  }

  const distractors = pickDistractors(card, 3, pool, rng);
  const options = shuffle([card.word, ...distractors.map((d) => d.word)], rng);

  return {
    type: 'meaning',
    prompt: card.zh,
    options,
    answer: card.word,
    cardId: card.id,
  };
}

export function makeOrderQuestion(card, rng = Math.random) {
  if (!card || card.pos === 'phrase' || typeof card.example !== 'string' || !card.example.trim()) {
    throw new Error('缺少可用於重組的例句');
  }

  const trimmed = card.example.trim();
  const punctMatch = trimmed.match(TRAILING_PUNCT_RE);
  const ending = punctMatch ? punctMatch[1] : '';
  const body = ending ? trimmed.slice(0, -ending.length).trim() : trimmed;
  const originalTokens = body.split(/\s+/).filter(Boolean);

  if (originalTokens.length < 2) {
    throw new Error('例句字數不足');
  }

  let tokens = shuffle(originalTokens, rng);
  const hasDistinctTokens = new Set(originalTokens).size > 1;
  if (hasDistinctTokens) {
    for (let attempt = 0; attempt < 5 && tokens.join(' ') === body; attempt += 1) {
      tokens = shuffle(originalTokens, rng);
    }
    if (tokens.join(' ') === body) {
      tokens = [...originalTokens.slice(1), originalTokens[0]];
    }
  }

  return {
    type: 'order',
    tokens,
    ending,
    answer: body,
    cardId: card.id,
  };
}

export function isOrderCorrect(tokens, answer) {
  if (!Array.isArray(tokens) || typeof answer !== 'string') return false;

  const cleanAnswer = answer.trim().replace(TRAILING_PUNCT_RE, '').trim();
  if (!cleanAnswer) return false;

  const expected = cleanAnswer.split(/\s+/);
  const given = tokens.map((token) => String(token ?? '').trim()).filter(Boolean);
  if (given.length !== expected.length) return false;

  for (let i = 0; i < expected.length; i += 1) {
    if (i === 0) {
      if (given[i].toLowerCase() !== expected[i].toLowerCase()) return false;
    } else if (given[i] !== expected[i]) {
      return false;
    }
  }

  return true;
}

export function isAnswerCorrect(question, given) {
  if (!question || typeof question !== 'object') return false;

  if (question.type === 'order') {
    if (Array.isArray(given)) {
      return isOrderCorrect(given, question.answer);
    }
    if (typeof given === 'string') {
      const clean = given.trim().replace(TRAILING_PUNCT_RE, '').trim();
      const tokens = clean ? clean.split(/\s+/).filter(Boolean) : [];
      return isOrderCorrect(tokens, question.answer);
    }
    return false;
  }

  if (question.type === 'meaning' || question.type === 'talk') {
    if (typeof given !== 'string' || typeof question.answer !== 'string') {
      return false;
    }
    return given.trim() === question.answer.trim();
  }

  return false;
}

export function makeTalkQuestion(rng = Math.random) {
  const idx = Math.floor(rng() * BOSS_DIALOGUES.length) % BOSS_DIALOGUES.length;
  const entry = BOSS_DIALOGUES[idx];
  const options = shuffle(entry.options, rng);

  return {
    type: 'talk',
    taunt: entry.taunt,
    options,
    answer: entry.answer,
  };
}
