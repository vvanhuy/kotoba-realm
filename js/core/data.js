// Card loading, custom user cards, phrase filtering, and distractor selection.

import { WORDS } from '../../data/words.js';
import { ALLOWED_POS } from './config.js';
import { cardMeaning, t } from './i18n.js';
import { load, profileKey, save } from './storage.js';
import { shuffle } from './ui.js';

export const TEXT = {
  get emptyWord() { return t('data.emptyWord'); },
  get emptyZh() { return t('data.emptyZh'); },
  get duplicateWord() { return t('data.duplicateWord'); },
};

let userCardSeq = 0;

function norm(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidUserCard(card) {
  return (
    Boolean(card) &&
    typeof card === 'object' &&
    !Array.isArray(card) &&
    typeof card.id === 'string' &&
    card.id.trim().length > 0 &&
    typeof card.word === 'string' &&
    card.word.trim().length > 0 &&
    typeof card.zh === 'string' &&
    card.zh.trim().length > 0
  );
}

export function loadUserCards(profileId) {
  if (!profileId) return [];
  const rawUserCards = load(profileKey(profileId, 'userCards'), []);
  return Array.isArray(rawUserCards) ? rawUserCards.filter(isValidUserCard) : [];
}

export function loadCards(profileId) {
  const base = [...WORDS];
  if (!profileId) return base;
  return [...base, ...loadUserCards(profileId)];
}

export function addUserCard(profileId, { word, zh, pos = 'n.', example = '' } = {}) {
  const cleanWord = String(word ?? '').trim();
  if (!cleanWord) {
    throw new Error(TEXT.emptyWord);
  }

  const cleanZh = String(zh ?? '').trim();
  if (!cleanZh) {
    throw new Error(TEXT.emptyZh);
  }

  const existing = loadCards(profileId);
  const wordKey = norm(cleanWord);
  if (existing.some((card) => norm(card?.word) === wordKey)) {
    throw new Error(TEXT.duplicateWord);
  }

  const cleanPos = ALLOWED_POS.includes(String(pos ?? '').trim())
    ? String(pos).trim()
    : 'n.';
  const cleanExample = String(example ?? '').trim();

  userCardSeq += 1;
  const id = `u_${Date.now().toString(36)}_${userCardSeq}_${Math.random().toString(36).slice(2, 6)}`;

  const card = {
    id,
    word: cleanWord,
    ipa: '',
    pos: cleanPos,
    zh: cleanZh,
    example: cleanExample,
    exampleZh: '',
    topic: 'custom',
    level: 1,
    isCustom: true,
  };

  if (profileId) {
    const prev = loadUserCards(profileId);
    save(profileKey(profileId, 'userCards'), [...prev, card]);
  }

  return card;
}

export function gameCards(cards) {
  if (!Array.isArray(cards)) return [];
  return cards.filter((card) => card && card.pos !== 'phrase');
}

export function pickDistractors(
  card,
  n,
  pool,
  rng = Math.random,
  lang = 'zh-TW',
  mode = 'normal',
) {
  if (!card || n <= 0) return [];

  const playable = gameCards(pool);
  const usedIds = new Set([card.id]);
  const usedWords = new Set([norm(card.word)]);
  const usedMeanings = new Set([norm(cardMeaning(card, lang))]);

  const sameTopicAndPos = [];
  const sameTopicOnly = [];
  const samePosOnly = [];
  const diffBoth = [];

  for (const candidate of playable) {
    if (usedIds.has(candidate.id) || usedWords.has(norm(candidate.word))) {
      continue;
    }
    const topicMatch = Boolean(card.topic && candidate.topic === card.topic);
    const posMatch = Boolean(card.pos && candidate.pos === card.pos);
    if (topicMatch && posMatch) {
      sameTopicAndPos.push(candidate);
    } else if (topicMatch) {
      sameTopicOnly.push(candidate);
    } else if (posMatch) {
      samePosOnly.push(candidate);
    } else {
      diffBoth.push(candidate);
    }
  }

  let tiers;
  if (mode === 'hard') {
    tiers = [sameTopicAndPos, sameTopicOnly, samePosOnly, diffBoth];
  } else if (mode === 'easy') {
    tiers = [diffBoth, samePosOnly, sameTopicOnly, sameTopicAndPos];
  } else {
    tiers = [[...sameTopicAndPos, ...sameTopicOnly], samePosOnly, diffBoth];
  }

  const picked = [];
  for (const tier of tiers) {
    if (picked.length >= n) break;
    for (const candidate of shuffle(tier, rng)) {
      if (picked.length >= n) break;
      const wordKey = norm(candidate.word);
      const meaningKey = norm(cardMeaning(candidate, lang));
      if (usedIds.has(candidate.id) || usedWords.has(wordKey) || usedMeanings.has(meaningKey)) {
        continue;
      }
      usedIds.add(candidate.id);
      usedWords.add(wordKey);
      usedMeanings.add(meaningKey);
      picked.push(candidate);
    }
  }

  return picked;
}
