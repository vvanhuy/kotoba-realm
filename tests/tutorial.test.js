import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUTORIAL_STEPS,
  resolveTutorialMode,
  createTutorialState,
  markTutorialSeen,
} from '../js/battle/tutorial.js';

test('resolveTutorialMode returns auto for new players, prompt for existing XP players, and none when seen', () => {
  assert.deepEqual(TUTORIAL_STEPS, ['skill', 'answer', 'dodge', 'rune']);

  assert.equal(resolveTutorialMode({ xp: 0, tutorialSeen: false }), 'auto');
  assert.equal(resolveTutorialMode({ xp: 0 }), 'auto');
  assert.equal(resolveTutorialMode({ xp: 120, tutorialSeen: false }), 'prompt');
  assert.equal(resolveTutorialMode({ xp: 0, tutorialSeen: true }), 'none');
  assert.equal(resolveTutorialMode({ xp: 450, tutorialSeen: true }), 'none');
  assert.equal(resolveTutorialMode({ xp: 0, tutorialSeen: false }, { skipTutorial: true }), 'none');
});

test('createTutorialState advances through 4 steps cleanly and supports skipping from prompt or mid-flow', () => {
  const autoFlow = createTutorialState('auto');
  assert.equal(autoFlow.active, true);
  assert.equal(autoFlow.prompting, false);
  assert.equal(autoFlow.currentStep(), 'skill');

  autoFlow.next();
  assert.equal(autoFlow.currentStep(), 'answer');
  autoFlow.next();
  assert.equal(autoFlow.currentStep(), 'dodge');
  autoFlow.next();
  assert.equal(autoFlow.currentStep(), 'rune');
  autoFlow.next();
  assert.equal(autoFlow.active, false);
  assert.equal(autoFlow.completed, true);

  const promptFlow = createTutorialState('prompt');
  assert.equal(promptFlow.prompting, true);
  assert.equal(promptFlow.active, true);
  promptFlow.start();
  assert.equal(promptFlow.prompting, false);
  assert.equal(promptFlow.currentStep(), 'skill');
  promptFlow.skip();
  assert.equal(promptFlow.active, false);
  assert.equal(promptFlow.skipped, true);

  const base = { id: 'p_1', xp: 50, tutorialSeen: false };
  const updated = markTutorialSeen(base);
  assert.equal(base.tutorialSeen, false);
  assert.equal(updated.tutorialSeen, true);
});
