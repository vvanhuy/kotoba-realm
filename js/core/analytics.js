// Local-only privacy-respecting usage analytics stored exclusively in localStorage.
// Tracks session duration, return days (no streak penalties), and learning accuracy.
// Never sends data over the network.

import { STORAGE_PREFIX } from './config.js';
import { load, save } from './storage.js';

export const ANALYTICS_KEY = `${STORAGE_PREFIX}analytics`;
const MAX_SESSIONS = 100;
const MAX_SESSION_SEC = 4 * 3600; // cap 4h so forgotten background tabs don't skew averages
const TAIPEI_OFFSET_MS = 8 * 3600 * 1000;

function taipeiDay(ms) {
  const d = new Date((Number.isFinite(ms) ? ms : Date.now()) + TAIPEI_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function loadAnalytics() {
  const raw = load(ANALYTICS_KEY, null);
  const visitDays = Array.isArray(raw?.visitDays)
    ? Array.from(new Set(raw.visitDays.filter((d) => typeof d === 'string' && d.trim()))).sort()
    : [];
  const sessions = Array.isArray(raw?.sessions)
    ? raw.sessions
        .filter((s) => s && typeof s === 'object' && Number.isFinite(s.durationSec))
        .slice(-MAX_SESSIONS)
    : [];
  return { visitDays, sessions };
}

export function recordVisitDay(nowMs = Date.now()) {
  const data = loadAnalytics();
  const today = taipeiDay(nowMs);
  if (!data.visitDays.includes(today)) {
    data.visitDays.push(today);
    data.visitDays.sort();
    save(ANALYTICS_KEY, data);
  }
  return data;
}

export function recordVisitAndSession({ startedAtMs = Date.now(), endedAtMs = Date.now() } = {}) {
  const data = loadAnalytics();
  const day = taipeiDay(startedAtMs);
  if (!data.visitDays.includes(day)) {
    data.visitDays.push(day);
    data.visitDays.sort();
  }
  const rawSec = Math.max(0, Math.round((endedAtMs - startedAtMs) / 1000));
  const durationSec = Math.min(MAX_SESSION_SEC, rawSec);
  data.sessions.push({
    day,
    startedAt: new Date(startedAtMs).toISOString(),
    durationSec,
  });
  if (data.sessions.length > MAX_SESSIONS) {
    data.sessions = data.sessions.slice(-MAX_SESSIONS);
  }
  save(ANALYTICS_KEY, data);
  return data;
}

export function computeAnalyticsSummary(analyticsData = null, attempts = []) {
  const data = analyticsData || loadAnalytics();
  const visitDays = Array.isArray(data?.visitDays) ? data.visitDays : [];
  const sessions = Array.isArray(data?.sessions) ? data.sessions : [];

  const totalSessions = sessions.length;
  const totalTimeSec = sessions.reduce((sum, s) => sum + Math.max(0, Number(s?.durationSec) || 0), 0);
  const avgSessionSec = totalSessions > 0 ? Math.round(totalTimeSec / totalSessions) : 0;
  const lastSessionSec = totalSessions > 0 ? Math.max(0, Number(sessions[totalSessions - 1]?.durationSec) || 0) : 0;

  const nonDodge = (Array.isArray(attempts) ? attempts : []).filter(
    (a) => a && typeof a === 'object' && a.type !== 'dodge',
  );
  const totalQuestions = nonDodge.length;
  const correctQuestions = nonDodge.filter((a) => Boolean(a.correct)).length;
  const overallAccuracy = totalQuestions > 0 ? Math.round((correctQuestions / totalQuestions) * 100) : 0;

  const recent20 = nonDodge.slice(-20);
  const recentCorrect = recent20.filter((a) => Boolean(a.correct)).length;
  const recentAccuracy = recent20.length > 0 ? Math.round((recentCorrect / recent20.length) * 100) : 0;

  return {
    returnDays: visitDays.length,
    visitDays: [...visitDays],
    totalSessions,
    totalTimeSec,
    avgSessionSec,
    lastSessionSec,
    totalQuestions,
    correctQuestions,
    overallAccuracy,
    recentAccuracy,
  };
}
