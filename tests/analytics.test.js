import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYTICS_KEY,
  loadAnalytics,
  recordVisitAndSession,
  computeAnalyticsSummary,
} from '../js/core/analytics.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

test('local analytics tracks unique return days, session durations, and accuracy purely in localStorage', () => {
  globalThis.localStorage = createMockStorage();
  assert.equal(ANALYTICS_KEY, 'kr.v1.analytics');

  const d1Start = Date.parse('2026-12-10T02:00:00Z');
  const d1End = d1Start + 180 * 1000; // 180s
  recordVisitAndSession({ startedAtMs: d1Start, endedAtMs: d1End });

  const d1Again = Date.parse('2026-12-10T05:00:00Z');
  recordVisitAndSession({ startedAtMs: d1Again, endedAtMs: d1Again + 120 * 1000 }); // 120s same day

  const d2Start = Date.parse('2026-12-12T03:00:00Z');
  recordVisitAndSession({ startedAtMs: d2Start, endedAtMs: d2Start + 300 * 1000 }); // 300s new day

  const raw = loadAnalytics();
  assert.equal(raw.visitDays.length, 2);
  assert.equal(raw.sessions.length, 3);

  const attempts = [
    { type: 'meaning', correct: true },
    { type: 'meaning', correct: true },
    { type: 'meaning', correct: false },
    { type: 'spell', correct: true },
    { type: 'dodge', correct: false }, // excluded from learning accuracy
  ];
  const summary = computeAnalyticsSummary(raw, attempts);
  assert.equal(summary.returnDays, 2);
  assert.equal(summary.totalSessions, 3);
  assert.equal(summary.avgSessionSec, 200); // (180 + 120 + 300) / 3
  assert.equal(summary.totalTimeSec, 600);
  assert.equal(summary.totalQuestions, 4);
  assert.equal(summary.overallAccuracy, 75);
  assert.equal(summary.recentAccuracy, 75);
});
