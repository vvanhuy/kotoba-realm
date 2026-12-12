// Local profile management, character options, and validated JSON save export/import.

import { normalizeAudioSettings } from './audio-synth.js';
import { backfillBestiaryFromHistory } from './bestiary.js';
import { LIMITS, STORAGE_PREFIX } from './config.js';
import { isValidUserCard } from './data.js';
import { DEFAULT_LANG, getLang, normalizeLang, t } from './i18n.js';
import { load, profileKey, save } from './storage.js';

export const PROFILE_SCHEMA_VERSION = 4;

export const TEXT = {
  get emptyName() { return t('profile.emptyName'); },
  get nameTooLong() { return t('profile.nameTooLong'); },
  get invalidSave() { return t('profile.invalidSave'); },
  get profileNotFound() { return t('profile.notFound'); },
};

const PROFILES_KEY = `${STORAGE_PREFIX}profiles`;
const ACTIVE_PROFILE_KEY = `${STORAGE_PREFIX}activeProfile`;
const SAVE_VERSION = 1;
const DEFAULT_HINT_SCROLLS = 3;
const PROFILE_ID_RE = /^p_[a-z0-9_]+$/;
const ARENA_CHECK_ID_PREFIX = 'arena-check:';
const LEGACY_ARENA_CHECK_ID = 'arena-check-demo';

/**
 * Identify synthetic arena-check / test-hero profiles strictly by explicit flags or synthetic ID,
 * NEVER by display name (so a real player who names their character "檢驗勇者" is preserved).
 */
export function isArenaCheckProfile(profile) {
  if (!isPlainObject(profile)) return false;
  if (profile.isArenaCheck === true || profile.isTestHero === true) return true;
  if (typeof profile.id === 'string') {
    const id = profile.id.trim();
    if (id === LEGACY_ARENA_CHECK_ID || id.startsWith(ARENA_CHECK_ID_PREFIX)) {
      return true;
    }
  }
  return false;
}

function removeProfileSubKeys(id) {
  const ls = getStorage();
  if (!ls || typeof ls.removeItem !== 'function') return;
  for (const suffix of ['attempts', 'cardStats', 'userCards']) {
    try {
      ls.removeItem(profileKey(id, suffix));
    } catch {
      // Ignore storage removal errors
    }
  }
}

/**
 * Migration cleanup: remove any leaked arena-check/test-hero profiles from kr.v1.profiles
 * and clean up their activeProfile pointer & sub-keys.
 */
export function purgeArenaCheckProfiles() {
  const raw = load(PROFILES_KEY, {});
  if (!isPlainObject(raw)) return [];

  const removedIds = [];
  const cleaned = {};
  for (const [key, value] of Object.entries(raw)) {
    const isSyntheticKey =
      key === LEGACY_ARENA_CHECK_ID || key.startsWith(ARENA_CHECK_ID_PREFIX);
    if (isSyntheticKey || isArenaCheckProfile(value)) {
      removedIds.push(key);
      removeProfileSubKeys(key);
      if (isPlainObject(value) && typeof value.id === 'string' && value.id !== key) {
        removeProfileSubKeys(value.id);
      }
      continue;
    }
    cleaned[key] = value;
  }

  if (removedIds.length > 0) {
    save(PROFILES_KEY, cleaned);
    const activeId = load(ACTIVE_PROFILE_KEY, null);
    if (typeof activeId === 'string' && removedIds.includes(activeId)) {
      save(ACTIVE_PROFILE_KEY, null);
    }
  }

  return removedIds;
}

export const HAIR_COLORS = [
  { id: 'obsidian', name: '夜墨黑', hex: '#262b38' },
  { id: 'chestnut', name: '栗子棕', hex: '#7c4a2d' },
  { id: 'sunbeam', name: '晨曦金', hex: '#e5b84b' },
  { id: 'crimson', name: '緋紅焰', hex: '#c84b4b' },
  { id: 'azure', name: '蒼穹藍', hex: '#3b82c4' },
  { id: 'lilac', name: '星塵紫', hex: '#8b6bc6' },
];

export const OUTFIT_COLORS = [
  { id: 'cobalt', name: '騎士藍', hex: '#254a8a' },
  { id: 'scarlet', name: '公會紅', hex: '#9f2c38' },
  { id: 'emerald', name: '森林綠', hex: '#236b52' },
  { id: 'amethyst', name: '魔導紫', hex: '#5f3a8e' },
  { id: 'amber', name: '旅人棕', hex: '#9a5b25' },
  { id: 'slate', name: '鐵灰銀', hex: '#475569' },
];

export const JOBS = [
  {
    id: 'swordsman',
    name: '劍士',
    tagline: '以堅定語句斬開迷霧的前鋒',
    icon: '⚔️',
  },
  {
    id: 'mage',
    name: '法師',
    tagline: '熟讀古老魔導書的言靈詠唱者',
    icon: '✨',
  },
  {
    id: 'archer',
    name: '弓手',
    tagline: '精準鎖定弱點的迅捷斥候',
    icon: '🏹',
  },
];

let idSeq = 0;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function loadProfilesMap() {
  const raw = load(PROFILES_KEY, {});
  if (!isPlainObject(raw)) return {};

  // Auto-purge any leaked arena-check/test-hero profiles on load (never based on display name)
  let hasLeaked = false;
  for (const [key, value] of Object.entries(raw)) {
    if (
      key === LEGACY_ARENA_CHECK_ID ||
      key.startsWith(ARENA_CHECK_ID_PREFIX) ||
      isArenaCheckProfile(value)
    ) {
      hasLeaked = true;
      break;
    }
  }
  const source = hasLeaked ? (purgeArenaCheckProfiles(), load(PROFILES_KEY, {})) : raw;
  if (!isPlainObject(source)) return {};

  const out = {};
  for (const [key, value] of Object.entries(source)) {
    if (isPlainObject(value)) {
      const needsBestiaryBackfill =
        (Number(value.schemaVersion) || 1) < PROFILE_SCHEMA_VERSION ||
        !isPlainObject(value.bestiary) ||
        Object.keys(value.bestiary).length === 0;
      const attempts =
        needsBestiaryBackfill && typeof value.id === 'string' && value.id
          ? load(profileKey(value.id, 'attempts'), [])
          : [];
      out[key] = migrateProfile(value, { attempts });
    } else {
      out[key] = value;
    }
  }
  return out;
}

function normalizeBestiary(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const [monsterId, entry] of Object.entries(raw)) {
    if (!monsterId || !isPlainObject(entry)) continue;
    out[monsterId] = {
      seen: isNonNegativeFinite(entry.seen) ? Math.floor(entry.seen) : 0,
      wins: isNonNegativeFinite(entry.wins) ? Math.floor(entry.wins) : 0,
      ...(typeof entry.firstSeenAt === 'string' ? { firstSeenAt: entry.firstSeenAt } : {}),
    };
  }
  return out;
}

function normalizeRuneBoosts(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const [cardId, val] of Object.entries(raw)) {
    if (typeof cardId === 'string' && cardId && isNonNegativeFinite(val) && Math.floor(val) > 0) {
      out[cardId] = Math.min(4, Math.floor(val));
    }
  }
  return out;
}

function normalizeEquippedRunes(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const id of raw) {
    if (typeof id === 'string' && id.trim() && !seen.has(id.trim())) {
      seen.add(id.trim());
      out.push(id.trim());
      if (out.length >= 4) break;
    }
  }
  return out;
}

function normalizeDailyDungeon(raw) {
  if (!isPlainObject(raw)) {
    return { lastClearedDate: null, totalClears: 0 };
  }
  return {
    lastClearedDate: typeof raw.lastClearedDate === 'string' ? raw.lastClearedDate : null,
    totalClears: isNonNegativeFinite(raw.totalClears) ? Math.floor(raw.totalClears) : 0,
  };
}

/**
 * Pure versioned migration from legacy profile objects (v1 / unversioned) to PROFILE_SCHEMA_VERSION.
 * Never mutates input; preserves XP, stats, bossesDefeated, hintScrolls, and appearance verbatim.
 */
export function migrateProfile(rawProfile, { defaultLang = DEFAULT_LANG, attempts = [] } = {}) {
  if (!isPlainObject(rawProfile)) return rawProfile;
  const now = new Date().toISOString();
  const stats = isPlainObject(rawProfile.stats) ? rawProfile.stats : {};
  const lang = normalizeLang(rawProfile.lang) || normalizeLang(defaultLang) || DEFAULT_LANG;
  const bossesDefeated = Array.isArray(rawProfile.bossesDefeated)
    ? rawProfile.bossesDefeated.filter((b) => typeof b === 'string')
    : [];
  const baseBestiary = normalizeBestiary(rawProfile.bestiary);
  const bestiary =
    (Array.isArray(attempts) && attempts.length > 0) || bossesDefeated.length > 0
      ? backfillBestiaryFromHistory(baseBestiary, { attempts, bossesDefeated })
      : baseBestiary;

  return {
    ...rawProfile,
    schemaVersion: PROFILE_SCHEMA_VERSION,
    xp: isNonNegativeFinite(rawProfile.xp) ? rawProfile.xp : 0,
    hintScrolls: isNonNegativeFinite(rawProfile.hintScrolls)
      ? rawProfile.hintScrolls
      : DEFAULT_HINT_SCROLLS,
    stats: {
      vocab: isNonNegativeFinite(stats.vocab) ? stats.vocab : 0,
      grammar: isNonNegativeFinite(stats.grammar) ? stats.grammar : 0,
      listening: isNonNegativeFinite(stats.listening) ? stats.listening : 0,
      talk: isNonNegativeFinite(stats.talk) ? stats.talk : 0,
    },
    bossesDefeated,
    dailyQuest: isPlainObject(rawProfile.dailyQuest)
      ? {
          date: rawProfile.dailyQuest.date ?? null,
          questId: rawProfile.dailyQuest.questId ?? null,
          progress: Number.isFinite(rawProfile.dailyQuest.progress) ? rawProfile.dailyQuest.progress : 0,
          done: Boolean(rawProfile.dailyQuest.done),
        }
      : { date: null, questId: null, progress: 0, done: false },
    createdAt: typeof rawProfile.createdAt === 'string' ? rawProfile.createdAt : now,
    lastPlayed: typeof rawProfile.lastPlayed === 'string' ? rawProfile.lastPlayed : now,
    introSeen: Boolean(rawProfile.introSeen),
    lang,
    equippedRunes: normalizeEquippedRunes(rawProfile.equippedRunes),
    runeVisualBoosts: normalizeRuneBoosts(rawProfile.runeVisualBoosts),
    runeDust: isNonNegativeFinite(rawProfile.runeDust) ? Math.floor(rawProfile.runeDust) : 0,
    bestiary,
    tutorialSeen: Boolean(rawProfile.tutorialSeen),
    currentZone:
      typeof rawProfile.currentZone === 'string' && rawProfile.currentZone.trim()
        ? rawProfile.currentZone.trim()
        : 'village',
    dailyDungeon: normalizeDailyDungeon(rawProfile.dailyDungeon),
    guildRegistered: Boolean(rawProfile.guildRegistered),
    audio: normalizeAudioSettings(rawProfile.audio),
  };
}

function makeProfileId() {
  idSeq += 1;
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 7);
  return `p_${timePart}_${idSeq}_${randPart}`;
}

function validateName(name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) {
    throw new Error(TEXT.emptyName);
  }
  if (Array.from(trimmed).length > LIMITS.maxNameLength) {
    throw new Error(TEXT.nameTooLong);
  }
  return trimmed;
}

function isNonNegativeFinite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function validateImportedProfile(profile) {
  if (!isPlainObject(profile)) return null;

  if (typeof profile.id !== 'string') return null;
  const trimmedId = profile.id.trim();
  if (!PROFILE_ID_RE.test(trimmedId)) return null;
  if (typeof profile.name !== 'string') return null;
  const trimmedName = profile.name.trim();
  if (!trimmedName || Array.from(trimmedName).length > LIMITS.maxNameLength) {
    return null;
  }
  if (typeof profile.hair !== 'string' || !profile.hair.trim()) return null;
  if (typeof profile.outfit !== 'string' || !profile.outfit.trim()) return null;
  if (typeof profile.job !== 'string' || !profile.job.trim()) return null;
  if (!isNonNegativeFinite(profile.xp)) return null;
  if (!isNonNegativeFinite(profile.hintScrolls)) return null;

  if (!isPlainObject(profile.stats)) return null;
  const { vocab, grammar, listening, talk } = profile.stats;
  if (
    !isNonNegativeFinite(vocab) ||
    !isNonNegativeFinite(grammar) ||
    !isNonNegativeFinite(listening) ||
    !isNonNegativeFinite(talk)
  ) {
    return null;
  }

  if (
    !Array.isArray(profile.bossesDefeated) ||
    !profile.bossesDefeated.every((b) => typeof b === 'string')
  ) {
    return null;
  }

  if (profile.dailyQuest !== null && profile.dailyQuest !== undefined && !isPlainObject(profile.dailyQuest)) {
    return null;
  }

  const now = new Date().toISOString();
  return migrateProfile({
    ...profile,
    id: trimmedId,
    name: trimmedName,
    hair: profile.hair,
    outfit: profile.outfit,
    job: profile.job,
    xp: profile.xp,
    createdAt: typeof profile.createdAt === 'string' ? profile.createdAt : now,
    lastPlayed: typeof profile.lastPlayed === 'string' ? profile.lastPlayed : now,
    stats: { vocab, grammar, listening, talk },
    hintScrolls: profile.hintScrolls,
    bossesDefeated: [...profile.bossesDefeated],
    dailyQuest: isPlainObject(profile.dailyQuest)
      ? {
          date: profile.dailyQuest.date ?? null,
          questId: profile.dailyQuest.questId ?? null,
          progress: Number.isFinite(profile.dailyQuest.progress) ? profile.dailyQuest.progress : 0,
          done: Boolean(profile.dailyQuest.done),
        }
      : { date: null, questId: null, progress: 0, done: false },
    introSeen: Boolean(profile.introSeen),
  });
}

export function createProfile({ name, hair, outfit, job, lang } = {}) {
  const cleanName = validateName(name);
  const now = new Date().toISOString();

  const profile = migrateProfile(
    {
      id: makeProfileId(),
      name: cleanName,
      hair: typeof hair === 'string' && hair.trim() ? hair.trim() : HAIR_COLORS[0].hex,
      outfit: typeof outfit === 'string' && outfit.trim() ? outfit.trim() : OUTFIT_COLORS[0].hex,
      job: typeof job === 'string' && job.trim() ? job.trim() : JOBS[0].id,
      xp: 0,
      createdAt: now,
      lastPlayed: now,
      stats: { vocab: 0, grammar: 0, listening: 0, talk: 0 },
      hintScrolls: DEFAULT_HINT_SCROLLS,
      bossesDefeated: [],
      dailyQuest: { date: null, questId: null, progress: 0, done: false },
      introSeen: false,
      lang: normalizeLang(lang) || getLang(),
    },
    { defaultLang: getLang() },
  );

  const profiles = loadProfilesMap();
  profiles[profile.id] = profile;
  save(PROFILES_KEY, profiles);
  save(ACTIVE_PROFILE_KEY, profile.id);

  return profile;
}

export function listProfiles() {
  const profiles = loadProfilesMap();
  return Object.values(profiles)
    .filter((item) => isPlainObject(item) && typeof item.id === 'string')
    .sort((a, b) => String(b.lastPlayed || '').localeCompare(String(a.lastPlayed || '')));
}

export function getActive() {
  const activeId = load(ACTIVE_PROFILE_KEY, null);
  if (typeof activeId !== 'string' || !activeId) return null;
  const profiles = loadProfilesMap();
  const profile = profiles[activeId];
  return isPlainObject(profile) ? profile : null;
}

export function setActive(id) {
  if (id === null) {
    save(ACTIVE_PROFILE_KEY, null);
    return null;
  }
  const profiles = loadProfilesMap();
  if (!isPlainObject(profiles[id])) return null;
  save(ACTIVE_PROFILE_KEY, id);
  return profiles[id];
}

export function saveProfile(profile) {
  if (!isPlainObject(profile) || typeof profile.id !== 'string' || !profile.id.trim()) {
    return false;
  }
  if (profile.isGuest || isArenaCheckProfile(profile)) {
    return false;
  }
  const profiles = loadProfilesMap();
  profiles[profile.id] = migrateProfile({
    ...profile,
    lastPlayed: profile.lastPlayed || new Date().toISOString(),
  });
  return save(PROFILES_KEY, profiles);
}

export function deleteProfile(id) {
  if (typeof id !== 'string' || !id) return false;
  const profiles = loadProfilesMap();
  if (!Object.prototype.hasOwnProperty.call(profiles, id)) {
    return false;
  }

  delete profiles[id];
  save(PROFILES_KEY, profiles);

  const activeId = load(ACTIVE_PROFILE_KEY, null);
  if (activeId === id) {
    save(ACTIVE_PROFILE_KEY, null);
  }

  const ls = getStorage();
  if (ls && typeof ls.removeItem === 'function') {
    for (const suffix of ['attempts', 'cardStats', 'userCards']) {
      try {
        ls.removeItem(profileKey(id, suffix));
      } catch {
        // Ignore storage removal errors
      }
    }
  }

  return true;
}

export function exportSave(id) {
  const profiles = loadProfilesMap();
  const profile = profiles[id];
  if (!isPlainObject(profile)) {
    throw new Error(TEXT.profileNotFound);
  }

  const rawAttempts = load(profileKey(id, 'attempts'), []);
  const rawCardStats = load(profileKey(id, 'cardStats'), {});
  const rawUserCards = load(profileKey(id, 'userCards'), []);

  const payload = {
    version: SAVE_VERSION,
    profile,
    attempts: Array.isArray(rawAttempts) ? rawAttempts : [],
    cardStats: isPlainObject(rawCardStats) ? rawCardStats : {},
    userCards: Array.isArray(rawUserCards) ? rawUserCards : [],
  };

  return JSON.stringify(payload, null, 2);
}

export function exportFilename(profile, now = new Date()) {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const safeName = String(profile?.name || 'hero')
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .slice(0, 20);
  return `kotoba-save-${safeName}-${yyyy}${mm}${dd}.json`;
}

export function importSave(json) {
  let parsed;
  try {
    parsed = typeof json === 'string' ? JSON.parse(json) : null;
  } catch {
    throw new Error(TEXT.invalidSave);
  }

  if (!isPlainObject(parsed) || parsed.version !== SAVE_VERSION) {
    throw new Error(TEXT.invalidSave);
  }

  const profile = validateImportedProfile(parsed.profile);
  if (!profile) {
    throw new Error(TEXT.invalidSave);
  }

  if (!Array.isArray(parsed.attempts) || !parsed.attempts.every((a) => isPlainObject(a))) {
    throw new Error(TEXT.invalidSave);
  }

  if (!isPlainObject(parsed.cardStats)) {
    throw new Error(TEXT.invalidSave);
  }

  if (!Array.isArray(parsed.userCards) || !parsed.userCards.every(isValidUserCard)) {
    throw new Error(TEXT.invalidSave);
  }

  const trimmedAttempts =
    parsed.attempts.length > LIMITS.maxAttempts
      ? parsed.attempts.slice(-LIMITS.maxAttempts)
      : parsed.attempts;

  const profiles = loadProfilesMap();
  let targetId = profile.id;
  if (Object.prototype.hasOwnProperty.call(profiles, targetId)) {
    do {
      targetId = makeProfileId();
    } while (Object.prototype.hasOwnProperty.call(profiles, targetId));
  }
  const migratedImported = migrateProfile(
    targetId === profile.id ? profile : { ...profile, id: targetId },
    { attempts: trimmedAttempts },
  );
  const finalProfile = migratedImported;
  profiles[finalProfile.id] = finalProfile;

  save(PROFILES_KEY, profiles);
  save(profileKey(finalProfile.id, 'attempts'), trimmedAttempts);
  save(profileKey(finalProfile.id, 'cardStats'), parsed.cardStats);
  save(profileKey(finalProfile.id, 'userCards'), parsed.userCards);
  save(ACTIVE_PROFILE_KEY, finalProfile.id);

  return finalProfile;
}
