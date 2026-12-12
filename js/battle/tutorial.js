// Pure state machine for the ~60-second first-battle onboarding tutorial.
// Must NOT import DOM or Three.js.

export const TUTORIAL_STEPS = ['skill', 'answer', 'dodge', 'rune'];

export function resolveTutorialMode(profile, { skipTutorial = false } = {}) {
  if (skipTutorial || !profile || typeof profile !== 'object') {
    return 'none';
  }
  if (profile.tutorialSeen) {
    return 'none';
  }
  const xp = Math.max(0, Number(profile.xp) || 0);
  return xp > 0 ? 'prompt' : 'auto';
}

export function markTutorialSeen(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  return {
    ...profile,
    tutorialSeen: true,
  };
}

export function createTutorialState(mode = 'none') {
  let active = mode === 'auto' || mode === 'prompt';
  let prompting = mode === 'prompt';
  let stepIndex = 0;
  let completed = false;
  let skipped = false;

  return {
    get active() {
      return active;
    },
    get prompting() {
      return prompting;
    },
    get stepIndex() {
      return stepIndex;
    },
    get completed() {
      return completed;
    },
    get skipped() {
      return skipped;
    },
    get totalSteps() {
      return TUTORIAL_STEPS.length;
    },
    currentStep() {
      if (!active || prompting) return null;
      return TUTORIAL_STEPS[stepIndex] || null;
    },
    start() {
      if (!active) return;
      prompting = false;
      stepIndex = 0;
    },
    next() {
      if (!active || prompting) return;
      if (stepIndex + 1 >= TUTORIAL_STEPS.length) {
        active = false;
        completed = true;
      } else {
        stepIndex += 1;
      }
    },
    skip() {
      if (!active) return;
      active = false;
      prompting = false;
      skipped = true;
    },
  };
}
