import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYTEST_FEEDBACK_KEY,
  PLAYTEST_FEEDBACK_THRESHOLD,
  createGuestProfile,
  createPlaytestTracker,
  formatFeedbackShareText,
  loadPlaytestFeedbackList,
  normalizeFeedbackSubmission,
  savePlaytestFeedback,
} from '../js/core/playtest.js';
import { createProfile, getActive, listProfiles, saveProfile } from '../js/core/profile.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

test('createGuestProfile builds a temporary guest profile without touching or overwriting real profiles', () => {
  globalThis.localStorage = createMockStorage();
  const real = createProfile({ name: 'Huy', hair: '#262b38', outfit: '#254a8a', job: 'swordsman' });
  const beforeList = listProfiles();
  assert.equal(beforeList.length, 1);
  assert.equal(getActive()?.id, real.id);

  const guest = createGuestProfile({ lang: 'vi', job: 'archer' });
  assert.equal(guest.isGuest, true);
  assert.equal(guest.xp, 0);
  assert.equal(guest.tutorialSeen, false);
  assert.equal(guest.introSeen, true);
  assert.equal(guest.job, 'archer');
  assert.equal(guest.lang, 'vi');

  // saveProfile must ignore guest profiles so real profiles & activeProfile are untouched
  assert.equal(saveProfile({ ...guest, xp: 999 }), false);
  assert.equal(listProfiles().length, 1);
  assert.equal(listProfiles()[0].id, real.id);
  assert.equal(getActive()?.id, real.id);
});

test('createPlaytestTracker triggers feedback form after 3 completed battles (once)', () => {
  assert.equal(PLAYTEST_FEEDBACK_THRESHOLD, 3);
  const tracker = createPlaytestTracker();
  assert.equal(tracker.battlesCompleted, 0);
  assert.equal(tracker.shouldShowFeedback(), false);

  tracker.recordBattleEnd({ monsterId: 'slime', won: true });
  assert.equal(tracker.shouldShowFeedback(), false);

  tracker.recordBattleEnd({ monsterId: 'slime', won: false });
  assert.equal(tracker.shouldShowFeedback(), false);

  tracker.recordBattleEnd({ monsterId: 'golem', won: true });
  assert.equal(tracker.battlesCompleted, 3);
  assert.equal(tracker.shouldShowFeedback(), true);

  tracker.markFeedbackShown();
  assert.equal(tracker.shouldShowFeedback(), false);
});

test('feedback validation, localStorage persistence, and bilingual copy text formatting work cleanly', () => {
  globalThis.localStorage = createMockStorage();

  const invalid = normalizeFeedbackSubmission({
    ratings: { fun: 5, clarity: 0, learning: 4 },
    comment: 'Missing clarity rating',
    lang: 'vi',
  });
  assert.equal(invalid.isValid, false);

  const valid = normalizeFeedbackSubmission({
    ratings: { fun: 5, clarity: 4, learning: 5 },
    comment: '  Đánh boss giai đoạn 2 rất kịch tính!  ',
    lang: 'vi',
    battlesCompleted: 3,
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.entry.comment, 'Đánh boss giai đoạn 2 rất kịch tính!');
  assert.deepEqual(valid.entry.ratings, { fun: 5, clarity: 4, learning: 5 });

  assert.equal(savePlaytestFeedback(valid.entry), true);
  const stored = loadPlaytestFeedbackList();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].ratings.fun, 5);
  assert.ok(globalThis.localStorage.getItem(PLAYTEST_FEEDBACK_KEY));

  const viText = formatFeedbackShareText(valid.entry, 'vi');
  assert.ok(viText.includes('5/5'));
  assert.ok(viText.includes('4/5'));
  assert.ok(viText.includes('Đánh boss giai đoạn 2 rất kịch tính!'));

  const zhText = formatFeedbackShareText(valid.entry, 'zh-TW');
  assert.ok(zhText.includes('5/5'));
  assert.ok(zhText.includes('言靈之境'));
});
