// Pure C-lite directional dodge module (behind ?clite=1 flag, OFF by default).
// Must NOT import DOM or Three.js; accepts rng for deterministic testing.

export const CLITE_TELEGRAPH_MS = 800;
export const CLITE_DIRECTIONS = Object.freeze(['left', 'right']);

/**
 * Pure URL query flag check: enabled ONLY when query string contains clite=1.
 */
export function isCliteEnabled(search = '') {
  if (typeof search !== 'string' || !search) return false;
  try {
    const params = new URLSearchParams(search);
    return params.get('clite') === '1';
  } catch {
    return false;
  }
}

export function pickAttackDirection(rng = Math.random) {
  const val = typeof rng === 'function' ? Number(rng()) : Math.random();
  return Number.isFinite(val) && val < 0.5 ? 'left' : 'right';
}

export function oppositeDirection(dir) {
  if (dir === 'left') return 'right';
  if (dir === 'right') return 'left';
  return null;
}

export function normalizeDodgeKey(key) {
  if (typeof key !== 'string') return null;
  const k = key.trim();
  if (k === 'ArrowLeft' || k === 'left' || k === 'a' || k === 'A') return 'left';
  if (k === 'ArrowRight' || k === 'right' || k === 'd' || k === 'D') return 'right';
  return null;
}

/**
 * Evaluate a C-lite directional dodge attempt within the telegraph window.
 * Monster telegraphs an attack from attackDir ('left' | 'right');
 * player dodges by pressing the opposite direction within [0, telegraphMs].
 * Returns { dodged, timingMs, attackDir, safeDir, playerDir, reason }.
 */
export function judgeCliteDodge({
  attackDir,
  playerDir,
  elapsedMs,
  telegraphMs = CLITE_TELEGRAPH_MS,
} = {}) {
  const safeLimit =
    typeof telegraphMs === 'number' && Number.isFinite(telegraphMs) && telegraphMs > 0
      ? telegraphMs
      : CLITE_TELEGRAPH_MS;
  const safeDir = oppositeDirection(attackDir);
  const normPlayerDir = normalizeDodgeKey(playerDir);
  const validElapsed =
    typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) && elapsedMs >= 0;
  const timingMs = validElapsed ? Math.round(elapsedMs) : safeLimit;

  if (!safeDir || !validElapsed || elapsedMs > safeLimit || !normPlayerDir) {
    return {
      dodged: false,
      timingMs,
      attackDir: attackDir || null,
      safeDir,
      playerDir: normPlayerDir,
      reason: 'timeout',
    };
  }

  if (normPlayerDir === safeDir) {
    return {
      dodged: true,
      timingMs,
      attackDir,
      safeDir,
      playerDir: normPlayerDir,
      reason: 'dodged',
    };
  }

  return {
    dodged: false,
    timingMs,
    attackDir,
    safeDir,
    playerDir: normPlayerDir,
    reason: 'wrong-dir',
  };
}

/**
 * Create a single-use stateful C-lite dodge window (idempotent once resolved).
 */
export function createCliteDodge({
  attackDir = null,
  telegraphMs = CLITE_TELEGRAPH_MS,
  rng = Math.random,
} = {}) {
  const dir =
    attackDir === 'left' || attackDir === 'right' ? attackDir : pickAttackDirection(rng);
  const safeDir = oppositeDirection(dir);
  const limit =
    typeof telegraphMs === 'number' && Number.isFinite(telegraphMs) && telegraphMs > 0
      ? telegraphMs
      : CLITE_TELEGRAPH_MS;

  let resolvedResult = null;

  function submit(playerInput, elapsedMs) {
    if (resolvedResult) return resolvedResult;
    resolvedResult = judgeCliteDodge({
      attackDir: dir,
      playerDir: playerInput,
      elapsedMs,
      telegraphMs: limit,
    });
    return resolvedResult;
  }

  function timeout() {
    if (resolvedResult) return resolvedResult;
    resolvedResult = {
      dodged: false,
      timingMs: limit,
      attackDir: dir,
      safeDir,
      playerDir: null,
      reason: 'timeout',
    };
    return resolvedResult;
  }

  return {
    attackDir: dir,
    safeDir,
    telegraphMs: limit,
    submit,
    timeout,
    get resolved() {
      return Boolean(resolvedResult);
    },
    get result() {
      return resolvedResult;
    },
  };
}
