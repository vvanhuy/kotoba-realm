import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLITE_DIRECTIONS,
  CLITE_TELEGRAPH_MS,
  createCliteDodge,
  isCliteEnabled,
  judgeCliteDodge,
  normalizeDodgeKey,
  oppositeDirection,
  pickAttackDirection,
} from '../js/battle/clite.js';

test('isCliteEnabled defaults to false and enables only when ?clite=1', () => {
  assert.equal(isCliteEnabled(''), false);
  assert.equal(isCliteEnabled('?debug=1'), false);
  assert.equal(isCliteEnabled('?clite=0'), false);
  assert.equal(isCliteEnabled('?clite=true'), false);
  assert.equal(isCliteEnabled('?clite=1'), true);
  assert.equal(isCliteEnabled('?debug=1&clite=1'), true);
  assert.equal(isCliteEnabled(null), false);
});

test('pickAttackDirection, oppositeDirection, and normalizeDodgeKey behave deterministically', () => {
  assert.deepEqual(CLITE_DIRECTIONS, ['left', 'right']);
  assert.equal(CLITE_TELEGRAPH_MS, 800);

  assert.equal(pickAttackDirection(() => 0.1), 'left');
  assert.equal(pickAttackDirection(() => 0.49), 'left');
  assert.equal(pickAttackDirection(() => 0.5), 'right');
  assert.equal(pickAttackDirection(() => 0.99), 'right');

  assert.equal(oppositeDirection('left'), 'right');
  assert.equal(oppositeDirection('right'), 'left');
  assert.equal(oppositeDirection('up'), null);

  assert.equal(normalizeDodgeKey('ArrowLeft'), 'left');
  assert.equal(normalizeDodgeKey('ArrowRight'), 'right');
  assert.equal(normalizeDodgeKey('left'), 'left');
  assert.equal(normalizeDodgeKey('right'), 'right');
  assert.equal(normalizeDodgeKey('a'), 'left');
  assert.equal(normalizeDodgeKey('D'), 'right');
  assert.equal(normalizeDodgeKey('Enter'), null);
  assert.equal(normalizeDodgeKey(null), null);
});

test('judgeCliteDodge evaluates direction and 800ms telegraph window and returns {dodged, timingMs}', () => {
  // Attack from left -> dodging right within 800ms succeeds
  const okRight = judgeCliteDodge({
    attackDir: 'left',
    playerDir: 'ArrowRight',
    elapsedMs: 320.4,
  });
  assert.equal(okRight.dodged, true);
  assert.equal(okRight.timingMs, 320);
  assert.equal(okRight.reason, 'dodged');
  assert.equal(okRight.safeDir, 'right');

  // Attack from right -> dodging left at exact boundary 800ms succeeds
  const okBoundary = judgeCliteDodge({
    attackDir: 'right',
    playerDir: 'ArrowLeft',
    elapsedMs: 800,
  });
  assert.equal(okBoundary.dodged, true);
  assert.equal(okBoundary.timingMs, 800);
  assert.equal(okBoundary.reason, 'dodged');

  // Wrong direction (dodging into attack) fails
  const wrongDir = judgeCliteDodge({
    attackDir: 'left',
    playerDir: 'ArrowLeft',
    elapsedMs: 250,
  });
  assert.equal(wrongDir.dodged, false);
  assert.equal(wrongDir.timingMs, 250);
  assert.equal(wrongDir.reason, 'wrong-dir');

  // Late response (> 800ms) times out
  const late = judgeCliteDodge({
    attackDir: 'left',
    playerDir: 'ArrowRight',
    elapsedMs: 801,
  });
  assert.equal(late.dodged, false);
  assert.equal(late.timingMs, 801);
  assert.equal(late.reason, 'timeout');

  // Invalid key or negative elapsed time fails cleanly
  const badKey = judgeCliteDodge({
    attackDir: 'right',
    playerDir: 'Space',
    elapsedMs: 200,
  });
  assert.equal(badKey.dodged, false);
  assert.equal(badKey.reason, 'timeout');

  const negTime = judgeCliteDodge({
    attackDir: 'right',
    playerDir: 'ArrowLeft',
    elapsedMs: -10,
  });
  assert.equal(negTime.dodged, false);
  assert.equal(negTime.reason, 'timeout');
});

test('createCliteDodge stateful session resolves once (idempotent) on submit or timeout', () => {
  const session = createCliteDodge({ rng: () => 0.2 }); // attackDir='left', safeDir='right'
  assert.equal(session.attackDir, 'left');
  assert.equal(session.safeDir, 'right');
  assert.equal(session.telegraphMs, 800);
  assert.equal(session.resolved, false);

  const first = session.submit('ArrowRight', 415);
  assert.equal(first.dodged, true);
  assert.equal(first.timingMs, 415);
  assert.equal(session.resolved, true);

  // Subsequent submit or timeout returns the exact first result
  const second = session.submit('ArrowLeft', 500);
  assert.deepEqual(second, first);
  const afterTimeout = session.timeout();
  assert.deepEqual(afterTimeout, first);

  // Separate session timing out
  const timedOutSession = createCliteDodge({ rng: () => 0.8 }); // attackDir='right', safeDir='left'
  assert.equal(timedOutSession.attackDir, 'right');
  assert.equal(timedOutSession.safeDir, 'left');
  const tRes = timedOutSession.timeout();
  assert.equal(tRes.dodged, false);
  assert.equal(tRes.timingMs, 800);
  assert.equal(tRes.reason, 'timeout');
  assert.equal(timedOutSession.resolved, true);
});
