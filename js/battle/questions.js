// Pure question builders for meaning, sentence ordering, and boss phase 3 dialogue.
// Must NOT import DOM or Three.js.

import { BOSS_DIALOGUES } from '../../data/dialogues.js';
import { gameCards, pickDistractors } from '../core/data.js';
import { cardMeaning } from '../core/i18n.js';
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

export function makeMeaningQuestion(
  card,
  pool,
  rng = Math.random,
  lang = 'zh-TW',
  distractorMode = 'normal',
) {
  if (!card || card.pos === 'phrase') {
    throw new Error('題目單字不可為空或片語');
  }

  const distractors = pickDistractors(card, 3, pool, rng, lang, distractorMode);
  const options = shuffle([card.word, ...distractors.map((d) => d.word)], rng);

  return {
    type: 'meaning',
    prompt: cardMeaning(card, lang),
    options,
    answer: card.word,
    cardId: card.id,
  };
}

export function makeSpellQuestion(card, lang = 'zh-TW') {
  if (!card || card.pos === 'phrase' || typeof card.word !== 'string' || !card.word.trim()) {
    throw new Error('題目單字不可為空或片語');
  }
  return {
    type: 'spell',
    prompt: cardMeaning(card, lang),
    answer: card.word.trim(),
    cardId: card.id,
  };
}

export function isSpellCorrect(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false;
  const cleanGiven = given.trim().replace(/\s+/g, ' ').toLowerCase();
  const cleanExpected = expected.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!cleanGiven || !cleanExpected) return false;
  return cleanGiven === cleanExpected;
}

export function makeListenQuestion(
  card,
  pool,
  rng = Math.random,
  lang = 'zh-TW',
  distractorMode = 'normal',
) {
  if (!card || card.pos === 'phrase') {
    throw new Error('題目單字不可為空或片語');
  }
  const distractors = pickDistractors(card, 3, pool, rng, lang, distractorMode);
  const answerMeaning = cardMeaning(card, lang);
  const options = shuffle([answerMeaning, ...distractors.map((d) => cardMeaning(d, lang))], rng);
  return {
    type: 'listen',
    prompt: card.word,
    options,
    answer: answerMeaning,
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

  if (question.type === 'spell') {
    return isSpellCorrect(given, question.answer);
  }

  if (question.type === 'meaning') {
    if (typeof given !== 'string' || typeof question.answer !== 'string') {
      return false;
    }
    const cleanGiven = given.trim().toLowerCase();
    const cleanAnswer = question.answer.trim().toLowerCase();
    return Boolean(cleanGiven && cleanAnswer) && cleanGiven === cleanAnswer;
  }

  if (question.type === 'talk' || question.type === 'listen') {
    if (typeof given !== 'string' || typeof question.answer !== 'string') {
      return false;
    }
    const cleanGiven = given.trim();
    const cleanAnswer = question.answer.trim();
    return Boolean(cleanGiven && cleanAnswer) && cleanGiven === cleanAnswer;
  }

  return false;
}

const SKILL_SLOT_ALIASES = {
  fireball: 0,
  meaning: 0,
  spellslash: 1,
  spell: 1,
  listen: 2,
  order: 3,
};

/**
 * Pure mapper from 1-based slot (1..4) or skill ID string to 0-based BATTLE_SKILLS index (0..3).
 * Returns -1 for invalid inputs.
 */
export function resolveSkillSlot(input) {
  if (typeof input === 'number' && Number.isInteger(input)) {
    return input >= 1 && input <= 4 ? input - 1 : -1;
  }
  const raw = String(input ?? '').trim().toLowerCase();
  if (!raw) return -1;
  if (/^[1-4]$/.test(raw)) {
    return Number(raw) - 1;
  }
  return Object.prototype.hasOwnProperty.call(SKILL_SLOT_ALIASES, raw)
    ? SKILL_SLOT_ALIASES[raw]
    : -1;
}

/**
 * Pure aggregator for words reviewed during a battle session.
 * Deduplicates by card id while preserving first-seen order and counting correct/wrong attempts.
 */
export function summarizeReviewedWords(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const byId = new Map();
  const ordered = [];

  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const word = typeof item.word === 'string' ? item.word.trim() : '';
    const zh = typeof item.zh === 'string' ? item.zh.trim() : '';
    const id = item.id ? String(item.id) : word;
    if (!id || !word) continue;

    let rec = byId.get(id);
    if (!rec) {
      rec = {
        id,
        word,
        zh,
        correctCount: 0,
        wrongCount: 0,
        hadWrong: false,
      };
      byId.set(id, rec);
      ordered.push(rec);
    }
    if (item.correct) {
      rec.correctCount += 1;
    } else {
      rec.wrongCount += 1;
      rec.hadWrong = true;
    }
  }

  return ordered;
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

function isDodgeCard(card) {
  return (
    Boolean(card) &&
    typeof card === 'object' &&
    card.pos !== 'phrase' &&
    typeof card.word === 'string' &&
    card.word.trim().length > 0 &&
    typeof card.zh === 'string' &&
    card.zh.trim().length > 0
  );
}

function pickRandomItem(list, rng) {
  const raw = Number(rng());
  const clamped = Number.isFinite(raw) ? Math.min(0.999999999, Math.max(0, raw)) : 0;
  return list[Math.floor(clamped * list.length) % list.length];
}

function normalizeExcludeSet(excludeId) {
  const set = new Set();
  if (excludeId === null || excludeId === undefined) return set;
  if (excludeId instanceof Set || Array.isArray(excludeId)) {
    for (const id of excludeId) {
      if (id !== null && id !== undefined && id !== '') set.add(id);
    }
  } else if (excludeId !== '') {
    set.add(excludeId);
  }
  return set;
}

export function pickDodgeQuestion(
  words,
  excludeId = null,
  rng = Math.random,
  distractorPool = null,
  lang = 'zh-TW',
) {
  const excludedSet = normalizeExcludeSet(excludeId);
  const candidates = (Array.isArray(words) ? words : []).filter(
    (card) => isDodgeCard(card) && !excludedSet.has(card.id),
  );
  if (candidates.length === 0) return null;

  const target = pickRandomItem(candidates, rng);
  const wantTrue = rng() < 0.5;

  const targetMeaning = cardMeaning(target, lang);
  const targetMeaningNorm = targetMeaning.trim().toLowerCase();
  const decoySource = Array.isArray(distractorPool) && distractorPool.length > 0 ? distractorPool : words;
  const decoys = (Array.isArray(decoySource) ? decoySource : []).filter(
    (card) =>
      isDodgeCard(card) &&
      card.id !== target.id &&
      !excludedSet.has(card.id) &&
      cardMeaning(card, lang).trim().toLowerCase() !== targetMeaningNorm,
  );

  const isTrue = wantTrue || decoys.length === 0;
  const shownMeaning = isTrue ? targetMeaning : cardMeaning(pickRandomItem(decoys, rng), lang);
  const qMark = lang === 'vi' ? '?' : '？';

  return {
    type: 'dodge',
    cardId: target.id,
    word: target.word,
    shownZh: shownMeaning,
    correctZh: targetMeaning,
    isTrue,
    prompt: `${target.word} = ${shownMeaning}${qMark}`,
  };
}

export function judgeDodge(answer, isTrue, elapsedMs, limitMs = 3000) {
  const validLimit = typeof limitMs === 'number' && Number.isFinite(limitMs) && limitMs > 0;
  const validElapsed =
    typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) && elapsedMs >= 0;

  if (!validLimit || !validElapsed || elapsedMs > limitMs || typeof answer !== 'boolean') {
    return { dodged: false, reason: 'timeout' };
  }

  if (answer === Boolean(isTrue)) {
    return { dodged: true, reason: 'dodged' };
  }
  return { dodged: false, reason: 'wrong' };
}
