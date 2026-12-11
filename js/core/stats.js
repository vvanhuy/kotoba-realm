// Pure learning statistics: summary metrics, Asia/Taipei 7-day counts, and weak-card ranking.
// Must NOT import DOM or Three.js.

import { LIMITS } from './config.js';
import { load, profileKey } from './storage.js';

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function taipeiDayParts(epochMs) {
  const shifted = new Date(epochMs + TAIPEI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = pad2(shifted.getUTCMonth() + 1);
  const day = pad2(shifted.getUTCDate());
  return {
    key: `${year}-${month}-${day}`,
    label: `${month}/${day}`,
  };
}

function toEpochMs(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Date.parse(value);
  return Number.NaN;
}

export function summarize(attempts) {
  if (!Array.isArray(attempts) || attempts.length === 0) {
    return { total: 0, correct: 0, accuracy: 0 };
  }
  let total = 0;
  let correct = 0;
  for (const item of attempts) {
    if (!item || item.type === 'dodge') continue;
    total += 1;
    if (item.correct) {
      correct += 1;
    }
  }
  if (total === 0) {
    return { total: 0, correct: 0, accuracy: 0 };
  }
  const accuracy = Math.round((correct / total) * 100);
  return { total, correct, accuracy };
}

export function dodgeSummary(attempts) {
  if (!Array.isArray(attempts) || attempts.length === 0) {
    return { total: 0, dodged: 0, rate: 0 };
  }
  let total = 0;
  let dodged = 0;
  for (const item of attempts) {
    if (!item || item.type !== 'dodge') continue;
    total += 1;
    if (item.correct) {
      dodged += 1;
    }
  }
  if (total === 0) {
    return { total: 0, dodged: 0, rate: 0 };
  }
  return { total, dodged, rate: Math.round((dodged / total) * 100) };
}

export function dailyCounts(attempts, days = 7, now = new Date()) {
  const safeDays = Math.max(1, Math.floor(Number(days) || 7));
  const rawNowMs = toEpochMs(now);
  const nowMs = Number.isFinite(rawNowMs) ? rawNowMs : Date.now();

  // Anchor to the Asia/Taipei calendar day of `now` so DST or host timezone never skews buckets.
  const todayShifted = new Date(nowMs + TAIPEI_OFFSET_MS);
  const anchorUtcMidnight = Date.UTC(
    todayShifted.getUTCFullYear(),
    todayShifted.getUTCMonth(),
    todayShifted.getUTCDate(),
  );

  const buckets = [];
  const byKey = new Map();

  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const dayShiftedMs = anchorUtcMidnight - offset * DAY_MS;
    const parts = taipeiDayParts(dayShiftedMs - TAIPEI_OFFSET_MS);
    const entry = { label: parts.label, count: 0 };
    buckets.push(entry);
    byKey.set(parts.key, entry);
  }

  if (Array.isArray(attempts)) {
    for (const item of attempts) {
      if (!item || item.type === 'dodge') continue;
      const ts = toEpochMs(item.at);
      if (!Number.isFinite(ts)) continue;
      const { key } = taipeiDayParts(ts);
      const bucket = byKey.get(key);
      if (bucket) {
        bucket.count += 1;
      }
    }
  }

  return buckets;
}

export function weakCards(profileId, limit = 10) {
  if (!profileId) return [];
  const safeLimit = Math.max(0, Math.floor(Number(limit) || 10));
  if (safeLimit === 0) return [];

  const raw = load(profileKey(profileId, 'cardStats'), {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return [];
  }

  const list = [];
  for (const [cardId, stat] of Object.entries(raw)) {
    if (!stat || typeof stat !== 'object') continue;
    const wrong = Number.isFinite(stat.wrong) ? Math.max(0, Math.floor(stat.wrong)) : 0;
    if (wrong <= 0) continue;

    const rawBox = Number.isInteger(stat.box) ? stat.box : LIMITS.minBox;
    const box = Math.min(LIMITS.maxBox, Math.max(LIMITS.minBox, rawBox));
    list.push({ cardId, wrong, box });
  }

  list.sort((a, b) => {
    if (b.wrong !== a.wrong) return b.wrong - a.wrong;
    if (a.box !== b.box) return a.box - b.box;
    return String(a.cardId).localeCompare(String(b.cardId));
  });

  return list.slice(0, safeLimit);
}
