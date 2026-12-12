// Pure SRS question bank selector & adaptive difficulty (~85% target accuracy over 20-question window).
// Must NOT import DOM or Three.js; all randomness accepts an injected rng.

import { gameCards } from '../core/data.js';

export const SRS_INTERVAL_DAYS = {
  1: 0,
  2: 1,
  3: 3,
  4: 7,
  5: 14,
};

export const ADAPTIVE_WINDOW_SIZE = 20;
export const RUNE_TOPIC_WEIGHT_BONUS = 1.5;
const DAY_MS = 86400 * 1000;
const TRAILING_PUNCT_RE = /([.?!]+)$/;

function exampleWordCount(example) {
  if (typeof example !== 'string') return 0;
  const clean = example.trim().replace(TRAILING_PUNCT_RE, '').trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

function clampRng(rng) {
  const val = Number(typeof rng === 'function' ? rng() : Math.random());
  if (!Number.isFinite(val)) return 0;
  return Math.min(0.999999999, Math.max(0, val));
}

function pickFrom(list, rng) {
  const idx = Math.floor(clampRng(rng) * list.length) % list.length;
  return list[idx];
}

export function buildLastSeenMap(attempts = []) {
  const map = {};
  if (!Array.isArray(attempts)) return map;
  for (const item of attempts) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'dodge' || !item.cardId) continue;
    const ts = Date.parse(item.at);
    if (Number.isNaN(ts)) continue;
    if (map[item.cardId] === undefined || ts > map[item.cardId]) {
      map[item.cardId] = ts;
    }
  }
  return map;
}

export function isCardDue(cardId, cardStats = {}, lastSeenMap = {}, nowMs = Date.now()) {
  if (!cardId || !cardStats || typeof cardStats !== 'object') return false;
  const stat = cardStats[cardId];
  if (!stat || typeof stat !== 'object' || (Number(stat.seen) || 0) <= 0) {
    return false;
  }
  const box = Math.min(5, Math.max(1, Math.floor(Number(stat.box) || 1)));
  const intervalDays = SRS_INTERVAL_DAYS[box] ?? 0;
  if (intervalDays <= 0) return true;

  const lastAt = lastSeenMap[cardId];
  if (!Number.isFinite(lastAt)) return true;
  return nowMs - lastAt >= intervalDays * DAY_MS;
}

export function getDueCards(cards, cardStats = {}, attempts = [], nowMs = Date.now()) {
  const playable = gameCards(cards);
  const lastSeenMap = buildLastSeenMap(attempts);

  return playable
    .filter((card) => isCardDue(card.id, cardStats, lastSeenMap, nowMs))
    .sort((a, b) => {
      const sa = cardStats[a.id] || { box: 1, wrong: 0 };
      const sb = cardStats[b.id] || { box: 1, wrong: 0 };
      const boxDiff = (Number(sa.box) || 1) - (Number(sb.box) || 1);
      if (boxDiff !== 0) return boxDiff;
      return (Number(sb.wrong) || 0) - (Number(sa.wrong) || 0);
    });
}

export function computeAdaptiveProfile(attempts = [], windowSize = ADAPTIVE_WINDOW_SIZE) {
  const nonDodge = (Array.isArray(attempts) ? attempts : []).filter(
    (a) => a && typeof a === 'object' && a.type !== 'dodge',
  );
  const recent = nonDodge.slice(-Math.max(1, windowSize));
  const sampleCount = recent.length;

  if (sampleCount < 5) {
    return {
      tier: 'normal',
      accuracy: null,
      sampleCount,
      weights: { due: 0.5, equipped: 0.25, fresh: 0.25 },
      distractorMode: 'normal',
    };
  }

  const correctCount = recent.filter((a) => Boolean(a.correct)).length;
  const accuracy = correctCount / sampleCount;

  if (accuracy > 0.9) {
    return {
      tier: 'hard',
      accuracy,
      sampleCount,
      weights: { due: 0.35, equipped: 0.25, fresh: 0.4 },
      distractorMode: 'hard',
    };
  }

  if (accuracy < 0.75) {
    return {
      tier: 'easy',
      accuracy,
      sampleCount,
      weights: { due: 0.65, equipped: 0.25, fresh: 0.1 },
      distractorMode: 'easy',
    };
  }

  return {
    tier: 'normal',
    accuracy,
    sampleCount,
    weights: { due: 0.5, equipped: 0.25, fresh: 0.25 },
    distractorMode: 'normal',
  };
}

/**
 * Picks the next battle card using SRS due priority -> equipped runes -> fresh/other words,
 * adapts mix to target ~85% accuracy over the last 20 attempts, and avoids repeating lastCardId.
 */
export function pickAdaptiveCard(
  pool,
  {
    topic,
    topics,
    prioritizeTopic = null,
    cardStats = {},
    attempts = [],
    equippedRunes = [],
    lastCardId = null,
    nowMs = Date.now(),
    rng = Math.random,
    requireExample = false,
    dueOnly = false,
  } = {},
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

  const adaptive = computeAdaptiveProfile(attempts);
  const equippedSet = new Set(Array.isArray(equippedRunes) ? equippedRunes : []);

  const preferredTopics = [];
  if (topic) preferredTopics.push(topic);
  if (Array.isArray(topics)) {
    for (const t of topics) {
      if (t && !preferredTopics.includes(t)) preferredTopics.push(t);
    }
  }

  let candidates = playable;
  if (!dueOnly && preferredTopics.length > 0) {
    const topicSet = new Set(preferredTopics);
    const matching = playable.filter(
      (card) => topicSet.has(card.topic) || equippedSet.has(card.id),
    );
    if (matching.length >= 4) {
      candidates = matching;
    }
  }

  // Never repeat the exact same word two questions in a row (unless only 1 card exists)
  const nonRepeating =
    lastCardId && candidates.length > 1
      ? candidates.filter((c) => c.id !== lastCardId)
      : candidates;
  let activePool = nonRepeating.length > 0 ? nonRepeating : candidates;

  // Boss Phase 2 topic focus: prioritize words matching boss's weakTopic whenever available
  let priorityApplied = false;
  if (!dueOnly && prioritizeTopic) {
    const priorityMatches = activePool.filter((c) => c.topic === prioritizeTopic);
    if (priorityMatches.length >= 2) {
      activePool = priorityMatches;
      priorityApplied = true;
    }
  }

  // Multi-topic zone distribution: split evenly across zone topics, while equipped runes
  // boost the probability of drawing words from their topic (+RUNE_TOPIC_WEIGHT_BONUS per rune).
  if (!dueOnly && !priorityApplied && preferredTopics.length >= 2) {
    const topicWeights = new Map();
    for (const tp of preferredTopics) {
      topicWeights.set(tp, 1);
    }
    for (const card of playable) {
      if (equippedSet.has(card.id) && card.topic) {
        topicWeights.set(
          card.topic,
          (topicWeights.get(card.topic) || 0) + RUNE_TOPIC_WEIGHT_BONUS,
        );
      }
    }
    const availableTopics = [];
    for (const [tp, weight] of topicWeights.entries()) {
      const cardsInTopic = activePool.filter((c) => c.topic === tp);
      if (cardsInTopic.length > 0 && weight > 0) {
        availableTopics.push({ topic: tp, weight, items: cardsInTopic });
      }
    }
    if (availableTopics.length >= 2) {
      const totalTopicWeight = availableTopics.reduce((sum, entry) => sum + entry.weight, 0);
      const topicRoll = clampRng(rng) * totalTopicWeight;
      let topicAcc = 0;
      let chosenTopic = availableTopics[availableTopics.length - 1];
      for (const entry of availableTopics) {
        topicAcc += entry.weight;
        if (topicRoll < topicAcc) {
          chosenTopic = entry;
          break;
        }
      }
      activePool = chosenTopic.items;
    }
  }

  const lastSeenMap = buildLastSeenMap(attempts);
  const dueBucket = [];
  const equippedBucket = [];
  const freshBucket = [];
  const otherBucket = [];

  for (const card of activePool) {
    const stat = cardStats[card.id];
    const seen = Number(stat?.seen) || 0;
    const due = isCardDue(card.id, cardStats, lastSeenMap, nowMs);
    const equipped = equippedSet.has(card.id);

    if (due) {
      dueBucket.push(card);
    } else if (equipped) {
      equippedBucket.push(card);
    } else if (seen <= 0) {
      freshBucket.push(card);
    } else {
      otherBucket.push(card);
    }
  }

  if (dueOnly) {
    if (dueBucket.length > 0) {
      return { card: pickFrom(dueBucket, rng), bucket: 'due', adaptive };
    }
    return { card: pickFrom(activePool, rng), bucket: 'fallback', adaptive };
  }

  const effectiveFresh = freshBucket.length > 0 ? freshBucket : otherBucket;
  const buckets = [
    { name: 'due', items: dueBucket, weight: adaptive.weights.due },
    { name: 'equipped', items: equippedBucket, weight: adaptive.weights.equipped },
    { name: 'fresh', items: effectiveFresh, weight: adaptive.weights.fresh },
  ].filter((b) => b.items.length > 0);

  if (buckets.length === 0) {
    return { card: pickFrom(activePool, rng), bucket: 'fallback', adaptive };
  }

  const totalWeight = buckets.reduce((sum, b) => sum + b.weight, 0);
  const roll = clampRng(rng) * totalWeight;
  let acc = 0;
  let chosenBucket = buckets[buckets.length - 1];
  for (const b of buckets) {
    acc += b.weight;
    if (roll < acc) {
      chosenBucket = b;
      break;
    }
  }

  return {
    card: pickFrom(chosenBucket.items, rng),
    bucket: chosenBucket.name,
    adaptive,
  };
}
