// Safe localStorage wrapper, per-profile keys, attempt history, and Leitner stats.

import { PROFILE_PREFIX, LIMITS } from './config.js';
import { t } from './i18n.js';
import { toast } from './ui.js';

function getStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function profileKey(profileId, name) {
  return `${PROFILE_PREFIX}${profileId}.${name}`;
}

export function load(key, fallback) {
  const ls = getStorage();
  if (!ls) return fallback;
  try {
    const raw = ls.getItem(key);
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  const ls = getStorage();
  if (!ls) {
    toast(t('app.storageError'));
    return false;
  }
  try {
    ls.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    toast(t('app.storageError'));
    return false;
  }
}

const ephemeralMemoryStore = new Map();

export function isEphemeralProfileId(profileId) {
  if (typeof profileId !== 'string') return false;
  const trimmed = profileId.trim();
  return trimmed === 'arena-check-demo' || trimmed.startsWith('arena-check:');
}

function loadProfileData(profileId, name, fallback) {
  const key = profileKey(profileId, name);
  if (isEphemeralProfileId(profileId)) {
    return ephemeralMemoryStore.has(key) ? ephemeralMemoryStore.get(key) : fallback;
  }
  return load(key, fallback);
}

function saveProfileData(profileId, name, value) {
  const key = profileKey(profileId, name);
  if (isEphemeralProfileId(profileId)) {
    ephemeralMemoryStore.set(key, value);
    return true;
  }
  return save(key, value);
}

function defaultCardStat() {
  return { box: LIMITS.minBox, seen: 0, correct: 0, wrong: 0 };
}

function loadCardStatsMap(profileId) {
  const raw = loadProfileData(profileId, 'cardStats', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

export function getCardStats(profileId) {
  return loadCardStatsMap(profileId);
}

export function getCardStat(profileId, cardId) {
  const statsMap = loadCardStatsMap(profileId);
  const entry = statsMap[cardId];
  if (!entry || typeof entry !== 'object') {
    return defaultCardStat();
  }
  const box = Number.isInteger(entry.box)
    ? Math.min(LIMITS.maxBox, Math.max(LIMITS.minBox, entry.box))
    : LIMITS.minBox;
  return {
    box,
    seen: Number.isFinite(entry.seen) ? entry.seen : 0,
    correct: Number.isFinite(entry.correct) ? entry.correct : 0,
    wrong: Number.isFinite(entry.wrong) ? entry.wrong : 0,
  };
}

export function recordAttempt(profileId, attempt) {
  const isDodge = attempt?.type === 'dodge';
  const hintLevel = Number(attempt?.hintLevel) || 0;
  const markedReview = !isDodge && (Boolean(attempt?.markedReview) || hintLevel >= 3);
  // Design rule: hint level 3 reveals the answer, so it counts as wrong for Leitner review.
  const isCorrect = !isDodge && hintLevel >= 3 ? false : Boolean(attempt?.correct);
  const cardId = attempt?.cardId;

  const statsMap = loadCardStatsMap(profileId);
  const prev = cardId ? getCardStat(profileId, cardId) : defaultCardStat();
  // Dodge QTE is purely defensive: never alters Leitner boxes or card mastery counts.
  const nextBox = isDodge
    ? prev.box
    : isCorrect
      ? Math.min(LIMITS.maxBox, prev.box + 1)
      : LIMITS.minBox;

  if (cardId && !isDodge) {
    statsMap[cardId] = {
      box: nextBox,
      seen: prev.seen + 1,
      correct: prev.correct + (isCorrect ? 1 : 0),
      wrong: prev.wrong + (isCorrect ? 0 : 1),
    };
    saveProfileData(profileId, 'cardStats', statsMap);
  }

  const rawAttempts = loadProfileData(profileId, 'attempts', []);
  const attempts = Array.isArray(rawAttempts) ? [...rawAttempts] : [];
  attempts.push({
    ...attempt,
    correct: isCorrect,
    ...(markedReview ? { markedReview: true } : {}),
    at: attempt?.at || new Date().toISOString(),
  });

  const trimmed =
    attempts.length > LIMITS.maxAttempts
      ? attempts.slice(-LIMITS.maxAttempts)
      : attempts;
  saveProfileData(profileId, 'attempts', trimmed);

  return { box: nextBox };
}

export function getAttempts(profileId, filter) {
  const raw = loadProfileData(profileId, 'attempts', []);
  const attempts = Array.isArray(raw) ? raw : [];

  if (!filter) return [...attempts];
  if (typeof filter === 'function') return attempts.filter(filter);

  return attempts.filter((item) => {
    if (filter.cardId !== undefined && item.cardId !== filter.cardId) {
      return false;
    }
    if (filter.type !== undefined && item.type !== filter.type) {
      return false;
    }
    if (filter.correct !== undefined && Boolean(item.correct) !== filter.correct) {
      return false;
    }
    if (filter.since !== undefined) {
      const itemTime = Date.parse(item.at);
      const sinceTime =
        typeof filter.since === 'number' ? filter.since : Date.parse(filter.since);
      if (Number.isNaN(itemTime) || itemTime < sinceTime) {
        return false;
      }
    }
    return true;
  });
}
