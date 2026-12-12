// Bilingual i18n module (zh-TW / vi) for Kotoba Realm.
// Pure core with safe optional browser sync; falls back to zh-TW on missing keys.

import { STORAGE_PREFIX } from './config.js';
import { ZH_TW } from '../i18n/zh-TW.js';
import { VI } from '../i18n/vi.js';

export const SUPPORTED_LANGS = ['zh-TW', 'vi'];
export const DEFAULT_LANG = 'zh-TW';
export const LANG_STORAGE_KEY = `${STORAGE_PREFIX}lang`;

const DICTIONARIES = {
  'zh-TW': ZH_TW,
  vi: VI,
};

let currentLang = DEFAULT_LANG;
const langListeners = new Set();

function isDebugQuery() {
  try {
    const search = globalThis.location?.search ?? '';
    return new URLSearchParams(search).get('debug') === '1';
  } catch {
    return false;
  }
}

export function normalizeLang(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;
  if (clean === 'vi' || clean.startsWith('vi-') || clean.startsWith('vi_')) {
    return 'vi';
  }
  if (clean === 'zh-tw' || clean === 'zh-hant' || clean === 'zh-hant-tw' || clean.startsWith('zh')) {
    return 'zh-TW';
  }
  return null;
}

export function detectBrowserLang(navLang) {
  const candidate =
    navLang !== undefined
      ? navLang
      : typeof globalThis.navigator !== 'undefined'
        ? globalThis.navigator?.language || globalThis.navigator?.languages?.[0] || ''
        : '';
  if (typeof candidate === 'string' && candidate.trim().toLowerCase().startsWith('vi')) {
    return 'vi';
  }
  return DEFAULT_LANG;
}

export function getLang() {
  return currentLang;
}

function syncDocumentLang(lang) {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = lang === 'vi' ? 'vi' : 'zh-Hant-TW';
      document.documentElement.dataset.lang = lang;
    }
  } catch {
    // Ignore in non-DOM test environments.
  }
}

export function setLang(lang, { persist = true, notify = true } = {}) {
  const next = normalizeLang(lang) || DEFAULT_LANG;
  const changed = next !== currentLang;
  currentLang = next;
  syncDocumentLang(next);

  if (persist) {
    try {
      globalThis.localStorage?.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors when persisting language.
    }
  }

  if (notify && changed) {
    for (const cb of langListeners) {
      try {
        cb(next);
      } catch {
        // Never allow listener errors to break language switch.
      }
    }
  }
  return next;
}

export function initLang({
  search = typeof globalThis.location !== 'undefined' ? globalThis.location?.search || '' : '',
  profileLang = null,
  storedLang = undefined,
  navLang = undefined,
  persist = false,
} = {}) {
  let urlLang = null;
  try {
    if (search) {
      urlLang = normalizeLang(new URLSearchParams(search).get('lang'));
    }
  } catch {
    urlLang = null;
  }

  let savedLang = storedLang;
  if (savedLang === undefined) {
    try {
      savedLang = globalThis.localStorage?.getItem(LANG_STORAGE_KEY) || null;
    } catch {
      savedLang = null;
    }
  }

  const resolved =
    urlLang ||
    normalizeLang(profileLang) ||
    normalizeLang(savedLang) ||
    detectBrowserLang(navLang) ||
    DEFAULT_LANG;

  return setLang(resolved, { persist, notify: false });
}

export function onLangChange(cb) {
  if (typeof cb !== 'function') return () => {};
  langListeners.add(cb);
  return () => {
    langListeners.delete(cb);
  };
}

function interpolate(template, params) {
  if (!params || typeof params !== 'object') return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
    if (Object.prototype.hasOwnProperty.call(params, name) && params[name] !== undefined && params[name] !== null) {
      return String(params[name]);
    }
    return match;
  });
}

export function t(key, params = null, langOverride = null) {
  const lang = normalizeLang(langOverride) || currentLang;
  const dict = DICTIONARIES[lang] || ZH_TW;

  if (Object.prototype.hasOwnProperty.call(dict, key)) {
    return interpolate(dict[key], params);
  }

  if (isDebugQuery()) {
    console.warn(`[i18n] Missing translation key "${key}" for lang "${lang}"`);
  }

  if (Object.prototype.hasOwnProperty.call(ZH_TW, key)) {
    return interpolate(ZH_TW[key], params);
  }

  return key;
}

export function cardMeaning(card, lang = getLang()) {
  if (!card || typeof card !== 'object') return '';
  const resolved = normalizeLang(lang) || DEFAULT_LANG;
  if (resolved === 'vi' && typeof card.vi === 'string' && card.vi.trim()) {
    return card.vi.trim();
  }
  return typeof card.zh === 'string' ? card.zh.trim() : '';
}

export function cardExampleTranslation(card, lang = getLang()) {
  if (!card || typeof card !== 'object') return '';
  const resolved = normalizeLang(lang) || DEFAULT_LANG;
  if (resolved === 'vi' && typeof card.exampleVi === 'string' && card.exampleVi.trim()) {
    return card.exampleVi.trim();
  }
  return typeof card.exampleZh === 'string' ? card.exampleZh.trim() : '';
}

export function topicName(topicKey, lang = getLang()) {
  if (!topicKey) return '';
  const key = `topic.${topicKey}`;
  const dict = DICTIONARIES[normalizeLang(lang) || DEFAULT_LANG] || ZH_TW;
  if (Object.prototype.hasOwnProperty.call(dict, key)) {
    return dict[key];
  }
  if (Object.prototype.hasOwnProperty.call(ZH_TW, key)) {
    return ZH_TW[key];
  }
  return String(topicKey);
}

export function monsterName(monster, lang = getLang()) {
  if (!monster) return '';
  const id = typeof monster === 'string' ? monster : monster.id;
  const key = `monster.${id}.name`;
  const dict = DICTIONARIES[normalizeLang(lang) || DEFAULT_LANG] || ZH_TW;
  if (Object.prototype.hasOwnProperty.call(dict, key)) {
    return dict[key];
  }
  if (typeof monster === 'object' && typeof monster.name === 'string') {
    return monster.name;
  }
  return String(id || '');
}

export function formatRank(rank, lang = getLang()) {
  const resolved = normalizeLang(lang) || DEFAULT_LANG;
  if (resolved === 'vi') {
    return `Hạng ${rank}`;
  }
  return `${rank}級`;
}

export function formatRankAdventurer(rank, lang = getLang()) {
  return t('status.rankAdventurer', { rank }, lang);
}
