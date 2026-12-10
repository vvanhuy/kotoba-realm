// Card loading, phrase filtering, and distractor selection.

import { WORDS } from '../../data/words.js';
import { load, profileKey } from './storage.js';
import { shuffle } from './ui.js';

function norm(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function loadCards(profileId) {
  const base = [...WORDS];
  if (!profileId) return base;
  const rawUserCards = load(profileKey(profileId, 'userCards'), []);
  const userCards = Array.isArray(rawUserCards) ? rawUserCards : [];
  return [...base, ...userCards];
}

export function gameCards(cards) {
  if (!Array.isArray(cards)) return [];
  return cards.filter((card) => card && card.pos !== 'phrase');
}

export function pickDistractors(card, n, pool, rng = Math.random) {
  if (!card || n <= 0) return [];

  const playable = gameCards(pool);
  const usedIds = new Set([card.id]);
  const usedWords = new Set([norm(card.word)]);
  const usedZhs = new Set([norm(card.zh)]);

  const sameTopic = [];
  const samePos = [];
  const rest = [];

  for (const candidate of playable) {
    if (usedIds.has(candidate.id) || usedWords.has(norm(candidate.word))) {
      continue;
    }
    if (card.topic && candidate.topic === card.topic) {
      sameTopic.push(candidate);
    } else if (card.pos && candidate.pos === card.pos) {
      samePos.push(candidate);
    } else {
      rest.push(candidate);
    }
  }

  const picked = [];
  for (const tier of [sameTopic, samePos, rest]) {
    if (picked.length >= n) break;
    for (const candidate of shuffle(tier, rng)) {
      if (picked.length >= n) break;
      const wordKey = norm(candidate.word);
      const zhKey = norm(candidate.zh);
      if (usedIds.has(candidate.id) || usedWords.has(wordKey) || usedZhs.has(zhKey)) {
        continue;
      }
      usedIds.add(candidate.id);
      usedWords.add(wordKey);
      usedZhs.add(zhKey);
      picked.push(candidate);
    }
  }

  return picked;
}
