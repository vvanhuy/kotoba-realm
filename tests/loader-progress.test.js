import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MODEL_ENTRIES,
  LOADING_TIPS,
  createLoadingProgressTracker,
  pickLoadingTip,
} from '../js/core/loader-progress.js';

test('LOADING_TIPS provides bilingual zh-TW and vi English learning tips and pickLoadingTip honors lang & rng', () => {
  assert.ok(Array.isArray(LOADING_TIPS) && LOADING_TIPS.length >= 6);
  for (const tip of LOADING_TIPS) {
    assert.ok(typeof tip.id === 'string' && tip.id.length > 0);
    assert.ok(typeof tip.zh === 'string' && tip.zh.trim().length > 8);
    assert.ok(typeof tip.vi === 'string' && tip.vi.trim().length > 8);
  }

  const firstZh = pickLoadingTip('zh-TW', () => 0);
  const firstVi = pickLoadingTip('vi', () => 0);
  assert.equal(firstZh.id, LOADING_TIPS[0].id);
  assert.equal(firstZh.text, LOADING_TIPS[0].zh);
  assert.equal(firstVi.id, LOADING_TIPS[0].id);
  assert.equal(firstVi.text, LOADING_TIPS[0].vi);

  // excludeId avoids picking the same tip twice in a row
  const nextZh = pickLoadingTip('zh-TW', () => 0, firstZh.id);
  assert.notEqual(nextZh.id, firstZh.id);
});

test('createLoadingProgressTracker computes real weighted % across hero.vrm and monster GLBs', () => {
  assert.equal(DEFAULT_MODEL_ENTRIES.length, 3);
  const tracker = createLoadingProgressTracker([
    { key: 'hero', fallbackTotal: 1000 },
    { key: 'boss1', fallbackTotal: 500 },
    { key: 'slime', fallbackTotal: 500 },
  ]);

  let snap = tracker.getSnapshot();
  assert.equal(snap.percent, 0);
  assert.equal(snap.isComplete, false);
  assert.equal(snap.hasFailures, false);

  // Real onProgress event updates bytes & percent monotonically
  tracker.update('hero', 500, 1000);
  snap = tracker.getSnapshot();
  assert.equal(snap.percent, 25); // 500 / 2000

  // Smaller regressive progress does not move bar backward
  tracker.update('hero', 300, 1000);
  snap = tracker.getSnapshot();
  assert.equal(snap.percent, 25);

  // Unknown total (lengthComputable=false) falls back safely and caps below 100% until complete
  tracker.update('boss1', 600, 0);
  snap = tracker.getSnapshot();
  assert.ok(snap.percent > 25 && snap.percent < 100);

  tracker.complete('hero');
  tracker.complete('boss1');
  tracker.complete('slime');
  snap = tracker.getSnapshot();
  assert.equal(snap.percent, 100);
  assert.equal(snap.isComplete, true);
  assert.equal(snap.failedCount, 0);
});

test('createLoadingProgressTracker never blocks completion when a model fails to load (2D fallback)', () => {
  const tracker = createLoadingProgressTracker([
    { key: 'hero', fallbackTotal: 11179892 },
    { key: 'boss1', fallbackTotal: 485516 },
    { key: 'slime', fallbackTotal: 74812 },
  ]);

  tracker.update('hero', 2000000, 11179892);
  tracker.complete('hero', { failed: true });
  tracker.complete('boss1', { failed: false });
  tracker.complete('slime', { failed: true });

  const snap = tracker.getSnapshot();
  assert.equal(snap.isComplete, true);
  assert.equal(snap.percent, 100);
  assert.equal(snap.hasFailures, true);
  assert.equal(snap.failedCount, 2);
});
