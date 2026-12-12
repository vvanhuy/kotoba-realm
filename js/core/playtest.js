// Pure quick-playtest guest profile factory, 3-battle feedback tracker, and localStorage feedback persistence.
// Must NOT import DOM or Three.js.

import { STORAGE_PREFIX } from './config.js';
import { normalizeLang } from './i18n.js';
import { HAIR_COLORS, JOBS, OUTFIT_COLORS, migrateProfile } from './profile.js';
import { load, save } from './storage.js';

export const PLAYTEST_FEEDBACK_THRESHOLD = 3;
export const PLAYTEST_FEEDBACK_KEY = `${STORAGE_PREFIX}playtestFeedback`;
const MAX_STORED_FEEDBACK = 50;
const MAX_COMMENT_LENGTH = 500;

let guestSeq = 0;

function clampRating(value) {
  const num = Math.floor(Number(value));
  if (!Number.isFinite(num) || num < 1) return 0;
  return Math.min(5, num);
}

/**
 * Create an ephemeral guest profile for Quick Playtest.
 * Marked with isGuest: true so saveProfile() never overwrites real local profiles.
 */
export function createGuestProfile({ lang = 'zh-TW', job = 'swordsman', now = new Date() } = {}) {
  guestSeq += 1;
  const resolvedLang = normalizeLang(lang) || 'zh-TW';
  const validJob = JOBS.some((j) => j.id === job) ? job : JOBS[0].id;
  const iso = now instanceof Date ? now.toISOString() : new Date().toISOString();

  return {
    ...migrateProfile({
      id: `guest_playtest_${Date.now().toString(36)}_${guestSeq}`,
      name: resolvedLang === 'vi' ? 'Khách Chơi Thử' : '試玩訪客',
      hair: HAIR_COLORS[4]?.hex || HAIR_COLORS[0].hex,
      outfit: OUTFIT_COLORS[2]?.hex || OUTFIT_COLORS[0].hex,
      job: validJob,
      xp: 0,
      createdAt: iso,
      lastPlayed: iso,
      stats: { vocab: 0, grammar: 0, listening: 0, talk: 0 },
      hintScrolls: 3,
      bossesDefeated: [],
      dailyQuest: { date: null, questId: null, progress: 0, done: false },
      introSeen: true,
      tutorialSeen: false,
      lang: resolvedLang,
    }),
    isGuest: true,
  };
}

export function createPlaytestTracker({ threshold = PLAYTEST_FEEDBACK_THRESHOLD } = {}) {
  const safeThreshold = Math.max(1, Math.floor(Number(threshold) || PLAYTEST_FEEDBACK_THRESHOLD));
  let battlesCompleted = 0;
  let feedbackShown = false;
  const history = [];

  return {
    recordBattleEnd({ monsterId = 'slime', won = false } = {}) {
      battlesCompleted += 1;
      history.push({ monsterId: String(monsterId || 'slime'), won: Boolean(won) });
      return battlesCompleted;
    },
    shouldShowFeedback() {
      return !feedbackShown && battlesCompleted >= safeThreshold;
    },
    markFeedbackShown() {
      feedbackShown = true;
    },
    get battlesCompleted() {
      return battlesCompleted;
    },
    get feedbackShown() {
      return feedbackShown;
    },
    get history() {
      return history.map((item) => ({ ...item }));
    },
  };
}

export function normalizeFeedbackSubmission({
  ratings = {},
  comment = '',
  lang = 'zh-TW',
  battlesCompleted = PLAYTEST_FEEDBACK_THRESHOLD,
  createdAt = new Date().toISOString(),
} = {}) {
  const fun = clampRating(ratings?.fun);
  const clarity = clampRating(ratings?.clarity);
  const learning = clampRating(ratings?.learning);
  const cleanComment = String(comment ?? '').trim().slice(0, MAX_COMMENT_LENGTH);
  const resolvedLang = normalizeLang(lang) || 'zh-TW';
  const isValid = fun >= 1 && clarity >= 1 && learning >= 1;

  return {
    isValid,
    entry: {
      createdAt: typeof createdAt === 'string' && createdAt ? createdAt : new Date().toISOString(),
      lang: resolvedLang,
      battlesCompleted: Math.max(0, Math.floor(Number(battlesCompleted) || 0)),
      ratings: { fun, clarity, learning },
      comment: cleanComment,
    },
  };
}

export function loadPlaytestFeedbackList() {
  const raw = load(PLAYTEST_FEEDBACK_KEY, []);
  return Array.isArray(raw) ? raw.filter((item) => item && typeof item === 'object') : [];
}

export function savePlaytestFeedback(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const list = loadPlaytestFeedbackList();
  list.push(entry);
  const trimmed = list.length > MAX_STORED_FEEDBACK ? list.slice(-MAX_STORED_FEEDBACK) : list;
  return save(PLAYTEST_FEEDBACK_KEY, trimmed);
}

function renderStars(score) {
  const n = Math.max(0, Math.min(5, Math.floor(Number(score) || 0)));
  return `${'★'.repeat(n)}${'☆'.repeat(5 - n)} (${n}/5)`;
}

export function formatFeedbackShareText(entry, lang = 'zh-TW') {
  const resolvedLang = normalizeLang(lang) || entry?.lang || 'zh-TW';
  const r = entry?.ratings || {};
  const comment = String(entry?.comment || '').trim();
  const battles = Math.max(0, Math.floor(Number(entry?.battlesCompleted) || 0));

  if (resolvedLang === 'vi') {
    return [
      '[Kotoba Realm — Phiếu góp ý chơi thử]',
      `• Số trận đã chơi: ${battles}`,
      `1. Độ thú vị: ${renderStars(r.fun)}`,
      `2. Độ dễ hiểu (UI & hướng dẫn): ${renderStars(r.clarity)}`,
      `3. Hữu ích học tiếng Anh: ${renderStars(r.learning)}`,
      `• Ý kiến thêm: ${comment || '(Không có)'}`,
    ].join('\n');
  }

  return [
    '【言靈之境 Kotoba Realm — 試玩回饋】',
    `・遊玩場數：${battles} 場`,
    `1. 遊戲趣味度：${renderStars(r.fun)}`,
    `2. 介面與教學清晰度：${renderStars(r.clarity)}`,
    `3. 英文學習幫助度：${renderStars(r.learning)}`,
    `・補充建議：${comment || '（無）'}`,
  ].join('\n');
}
