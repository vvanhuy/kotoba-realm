// Pure Daily Review Dungeon logic (~5-minute 3-battle gauntlet using due review words).
// Awards +1 Rune Dust once per Asia/Taipei calendar day; skipping days incurs ZERO penalty.
// Rune Dust raises cosmetic display level ONLY — never alters true Leitner box.
// Must NOT import DOM or Three.js.

import { gameCards } from '../core/data.js';
import { getDueCards } from './srs.js';

export const DAILY_DUNGEON_STAGES = ['slime', 'golem', 'slime'];
const TAIPEI_OFFSET_MS = 8 * 3600 * 1000;

export function taipeiDateKey(nowMs = Date.now()) {
  const safeMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const d = new Date(safeMs + TAIPEI_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function canClaimDailyReward(profile, nowMs = Date.now()) {
  const today = taipeiDateKey(nowMs);
  const last = profile?.dailyDungeon?.lastClearedDate || null;
  return last !== today;
}

export function buildDailyDungeonPool(
  cards,
  cardStats = {},
  attempts = [],
  { minSize = 8, nowMs = Date.now() } = {},
) {
  const playable = gameCards(cards);
  const stats = cardStats && typeof cardStats === 'object' ? cardStats : {};
  const dueCards = getDueCards(playable, stats, attempts, nowMs);
  const pickedIds = new Set(dueCards.map((c) => c.id));
  const pool = [...dueCards];

  if (pool.length < minSize) {
    const remaining = playable
      .filter((c) => !pickedIds.has(c.id))
      .sort((a, b) => {
        const sa = stats[a.id];
        const sb = stats[b.id];
        const wrongA = Number(sa?.wrong) || 0;
        const wrongB = Number(sb?.wrong) || 0;
        if (wrongB !== wrongA) return wrongB - wrongA;

        const seenA = Number(sa?.seen) || 0;
        const seenB = Number(sb?.seen) || 0;
        // Prefer learned cards over unseen cards when supplementing weakest words
        if (seenA > 0 && seenB === 0) return -1;
        if (seenB > 0 && seenA === 0) return 1;

        const boxA = Number(sa?.box) || 1;
        const boxB = Number(sb?.box) || 1;
        if (boxA !== boxB) return boxA - boxB;

        return String(a.id).localeCompare(String(b.id));
      });

    for (const card of remaining) {
      if (pool.length >= minSize) break;
      pool.push(card);
      pickedIds.add(card.id);
    }
  }

  return {
    pool,
    dueCount: dueCards.length,
    supplementedCount: Math.max(0, pool.length - dueCards.length),
  };
}

export function applyDailyDungeonClear(profile, nowMs = Date.now()) {
  if (!profile || typeof profile !== 'object') {
    return { profile, rewardClaimed: false, dustGained: 0 };
  }
  const today = taipeiDateKey(nowMs);
  const prevDaily = profile.dailyDungeon || { lastClearedDate: null, totalClears: 0 };
  const eligible = prevDaily.lastClearedDate !== today;

  if (!eligible) {
    return {
      profile: {
        ...profile,
        dailyDungeon: { ...prevDaily },
      },
      rewardClaimed: false,
      dustGained: 0,
    };
  }

  const prevDust = Math.max(0, Math.floor(Number(profile.runeDust) || 0));
  const prevClears = Math.max(0, Math.floor(Number(prevDaily.totalClears) || 0));

  return {
    profile: {
      ...profile,
      runeDust: prevDust + 1,
      dailyDungeon: {
        lastClearedDate: today,
        totalClears: prevClears + 1,
      },
    },
    rewardClaimed: true,
    dustGained: 1,
  };
}

/**
 * Spends 1 Rune Dust to boost a rune's cosmetic display level (+1, capped at display Lv.5).
 * NEVER modifies the card's true Leitner box in cardStats.
 */
export function spendRuneDustVisualUpgrade(profile, cardId, cardStats = {}) {
  if (!profile || typeof profile !== 'object' || !cardId) {
    return { profile, upgraded: false };
  }
  const dust = Math.max(0, Math.floor(Number(profile.runeDust) || 0));
  if (dust < 1) return { profile, upgraded: false };

  const stat = cardStats && typeof cardStats === 'object' ? cardStats[cardId] : null;
  if (!stat || (Number(stat.seen) || 0) <= 0) {
    return { profile, upgraded: false };
  }

  const realBox = Math.min(5, Math.max(1, Math.floor(Number(stat.box) || 1)));
  const prevBoosts = profile.runeVisualBoosts && typeof profile.runeVisualBoosts === 'object'
    ? { ...profile.runeVisualBoosts }
    : {};
  const curBoost = Math.max(0, Math.floor(Number(prevBoosts[cardId]) || 0));
  if (realBox + curBoost >= 5) {
    return { profile, upgraded: false };
  }

  prevBoosts[cardId] = curBoost + 1;
  return {
    profile: {
      ...profile,
      runeDust: dust - 1,
      runeVisualBoosts: prevBoosts,
    },
    upgraded: true,
  };
}

/**
 * Pure aggregator for the end-of-run Daily Review Dungeon summary screen (after stage 3).
 * Deduplicates reviewed words across all 3 battles and totals XP and Rune Dust.
 */
export function summarizeDailyDungeonRun({
  stageResults = [],
  rewardClaimed = false,
  dustGained = 0,
  totalDust = 0,
} = {}) {
  const stages = Array.isArray(stageResults) ? stageResults : [];
  const wordMap = new Map();
  let totalXp = 0;

  for (const res of stages) {
    if (!res || typeof res !== 'object') continue;
    totalXp += Math.max(0, Number(res.gainedXp) || 0);
    const words = Array.isArray(res.reviewedWords) ? res.reviewedWords : [];
    for (const entry of words) {
      if (!entry || typeof entry !== 'object') continue;
      const key = String(entry.id || entry.word || '').trim();
      if (!key) continue;
      const prev = wordMap.get(key) || {
        id: entry.id || key,
        word: entry.word || key,
        zh: entry.zh || '',
        vi: entry.vi || '',
        correct: 0,
        wrong: 0,
      };
      prev.correct += Math.max(0, Number(entry.correct) || 0);
      prev.wrong += Math.max(0, Number(entry.wrong) || 0);
      if (!prev.zh && entry.zh) prev.zh = entry.zh;
      if (!prev.vi && entry.vi) prev.vi = entry.vi;
      wordMap.set(key, prev);
    }
  }

  return {
    stagesCleared: stages.length,
    totalStages: DAILY_DUNGEON_STAGES.length,
    totalXp,
    rewardClaimed: Boolean(rewardClaimed),
    dustGained: Math.max(0, Math.floor(Number(dustGained) || 0)),
    totalDust: Math.max(0, Math.floor(Number(totalDust) || 0)),
    reviewedWords: Array.from(wordMap.values()),
  };
}
