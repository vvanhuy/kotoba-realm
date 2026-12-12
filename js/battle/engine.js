// Pure battle engine: HP, Leitner-based damage, combo, crit, weakness, healing, and boss phases.
// Must NOT import DOM or Three.js.

const COMBO_TABLE = [1, 1, 1.5, 2, 3];
const DAMAGE_CAP_RATIO = 0.3;
const CRIT_TIME_RATIO = 0.4;
const TOPIC_WEAKNESS_MULT = 1.5;
const HEAL_STREAK_STEP = 4;
const HEAL_AMOUNT = 15;
const DEFAULT_PLAYER_MAX_HP = 100;

export const BOSS_PHASE2_HP_RATIO = 0.5;
export const BOSS_PHASE2_COUNTER_MULT = 1.4;
export const DEFAULT_DODGE_LIMIT_MS = 3000;
export const BOSS_PHASE2_DODGE_LIMIT_MS = 2500;
export const BOSS_AURA_COLORS = Object.freeze({
  phase1: '#a78bfa',
  phase2: '#ef4444',
});

export function isBossPhase2(state) {
  if (!state?.monster?.isBoss) return false;
  const maxHp = Math.max(1, Number(state.enemyMaxHp ?? state.monster.maxHp) || 1);
  const hp = Math.max(0, Number(state.enemyHp) || 0);
  if (hp <= 0) return false;
  return Boolean(state.bossPhase2) || hp / maxHp < BOSS_PHASE2_HP_RATIO;
}

export function counterDamageFor(state) {
  const base = Math.max(0, Number(state?.monster?.counterDamage) || 0);
  if (base <= 0) return 0;
  if (isBossPhase2(state)) {
    return Math.max(base + 1, Math.round(base * BOSS_PHASE2_COUNTER_MULT));
  }
  return base;
}

export function dodgeLimitMsFor(state) {
  return isBossPhase2(state) ? BOSS_PHASE2_DODGE_LIMIT_MS : DEFAULT_DODGE_LIMIT_MS;
}

export function bossAuraColorFor(state) {
  if (!state?.monster?.isBoss) return null;
  return isBossPhase2(state) ? BOSS_AURA_COLORS.phase2 : BOSS_AURA_COLORS.phase1;
}

/**
 * Maps player level to the typical Leitner box of active words (1..5),
 * used to derive monster HP directly from real engine damageFor().
 */
export function expectedBoxForPlayerLevel(playerLevel = 1) {
  const lv = Math.max(1, Math.floor(Number(playerLevel) || 1));
  if (lv <= 2) return 1;
  if (lv <= 4) return 2;
  if (lv <= 7) return 3;
  if (lv <= 10) return 4;
  return 5;
}

/**
 * Pure HP balancer: derives monster maxHp from target number of normal correct answers
 * using real engine damageFor() for the player's level (rounded to a multiple of 5, min 20).
 */
export function computeMonsterMaxHp({ targetTurns = 5, playerLevel = 1, box = null } = {}) {
  const turns = Math.max(1, Number(targetTurns) || 5);
  const resolvedBox =
    box !== null && box !== undefined
      ? Math.min(5, Math.max(1, Math.floor(Number(box) || 1)))
      : expectedBoxForPlayerLevel(playerLevel);
  const realNormalDmg = damageFor({
    box: resolvedBox,
    streak: 0,
    weakness: 1,
    fast: false,
    maxHp: 9999,
  });
  // For 5-turn targets (e.g. Slime), pad +0.55 normal hits so BOTH unstreaked normal hits
  // (ceil(HP/dmg) = 6) and consecutive streaked hits (combo 1+1+1.5+2 = 5.5 < 5.55 -> 5 hits)
  // land cleanly in the 5-6 question target window across every player level.
  const raw =
    turns <= 5
      ? Math.ceil((turns * realNormalDmg + realNormalDmg * 0.55) / 5) * 5
      : Math.round((turns * realNormalDmg) / 5) * 5;
  return Math.max(20, raw);
}

export function damageFor({
  box,
  streak = 0,
  weakness = 1,
  fast = false,
  maxHp,
  skillMult = 1,
  runeMult = 1,
  applyCap = null,
}) {
  const safeBox = Math.min(5, Math.max(1, Math.floor(Number(box) || 1)));
  const safeStreak = Math.max(0, Math.floor(Number(streak) || 0));
  const safeMaxHp = Math.max(1, Number(maxHp) || 1);

  // Intentional trade-off: mastered words deal more damage but give less XP; weak words give more XP.
  // (Từ đã thuộc đánh mạnh hơn nhưng ít XP; từ yếu nhiều XP.)
  const base = 10 + 5 * safeBox;
  const combo = COMBO_TABLE[Math.min(safeStreak, COMBO_TABLE.length - 1)];
  const weakMult = Number(weakness) > 0 ? Number(weakness) : 1;
  const critMult = fast ? 2 : 1;
  const sMult = Number(skillMult) > 0 ? Number(skillMult) : 1;
  const rMult = Number(runeMult) > 0 ? Number(runeMult) : 1;

  const baseDamage = Math.round(base * combo * weakMult * critMult * rMult);
  const raw = Math.round(baseDamage * sMult);
  // 30% maxHp cap applies ONLY to 拼字斬 (skillMult > 1 or applyCap === true), and only when exceeding cap.
  const shouldCap = applyCap === null ? sMult > 1 : Boolean(applyCap);
  if (shouldCap) {
    const cap = Math.ceil(DAMAGE_CAP_RATIO * safeMaxHp);
    return Math.min(raw, cap);
  }
  return raw;
}

export function phaseOf(state) {
  if (state?.monster && state.monster.isBoss === false) {
    return 1;
  }
  const maxHp = Math.max(1, Number(state?.enemyMaxHp ?? state?.monster?.maxHp) || 1);
  const hp = Math.max(0, Number(state?.enemyHp) || 0);
  const ratio = hp / maxHp;

  if (ratio > 0.6) return 1;
  if (ratio > 0.3) return 2;
  return 3;
}

export function createBattle(monsterDef, playerHp = DEFAULT_PLAYER_MAX_HP) {
  const safeEnemyMax = Math.max(1, Number(monsterDef?.maxHp) || 1);
  const safePlayerHp = Math.max(1, Number(playerHp) || DEFAULT_PLAYER_MAX_HP);

  return {
    monster: { ...monsterDef },
    enemyHp: safeEnemyMax,
    enemyMaxHp: safeEnemyMax,
    playerHp: safePlayerHp,
    playerMaxHp: Math.max(DEFAULT_PLAYER_MAX_HP, safePlayerHp),
    streak: 0,
    maxStreak: 0,
    turn: 0,
    correctCount: 0,
    wrongCount: 0,
    phase: 1,
    bossPhase2: false,
    lastDamage: 0,
    lastCounterDamage: 0,
    status: 'ongoing',
  };
}

function activeWeaknessFor(state) {
  const phaseDef = state?.monster?.phases?.[state.phase];
  if (phaseDef && Object.prototype.hasOwnProperty.call(phaseDef, 'weakTo')) {
    return phaseDef.weakTo;
  }
  return state?.monster?.weakTo ?? null;
}

export function answer(
  state,
  {
    correct,
    box = 1,
    questionType,
    cardTopic = null,
    runeMult = 1,
    elapsedMs,
    limitMs,
    hintLevel = 0,
    dodged = false,
    skillMult = 1,
  } = {},
) {
  if (!state || state.status !== 'ongoing') {
    return { state: state ? { ...state } : state, events: [] };
  }

  const nextTurn = (state.turn || 0) + 1;
  const events = [];

  if (!correct) {
    events.push('counter');

    if (dodged) {
      events.push('dodge');
      return {
        state: {
          ...state,
          playerHp: state.playerHp,
          streak: 0,
          turn: nextTurn,
          wrongCount: (state.wrongCount || 0) + 1,
          lastDamage: 0,
          status: 'ongoing',
        },
        events,
      };
    }

    const counterDamage = counterDamageFor(state);
    const nextPlayerHp = Math.max(0, state.playerHp - counterDamage);

    const status = nextPlayerHp <= 0 ? 'lose' : 'ongoing';
    if (status === 'lose') {
      events.push('lose');
    }

    return {
      state: {
        ...state,
        playerHp: nextPlayerHp,
        streak: 0,
        turn: nextTurn,
        wrongCount: (state.wrongCount || 0) + 1,
        lastDamage: 0,
        lastCounterDamage: counterDamage,
        status,
      },
      events,
    };
  }

  // Hint level >= 2 breaks combo per design section 6.2
  const brokeCombo = Number(hintLevel) >= 2;
  const effectiveStreak = brokeCombo ? 0 : state.streak || 0;

  const weakTarget = activeWeaknessFor(state);
  const typeWeakMult = questionType && weakTarget && questionType === weakTarget ? 3 : 1;
  const topicWeakMatch = Boolean(
    cardTopic && state.monster?.weakTopic && cardTopic === state.monster.weakTopic,
  );
  const topicWeakMult = topicWeakMatch ? TOPIC_WEAKNESS_MULT : 1;
  const weakness = Math.max(typeWeakMult, topicWeakMult);
  const safeRuneMult = Number(runeMult) > 1 ? Number(runeMult) : 1;

  const fast =
    typeof limitMs === 'number' &&
    limitMs > 0 &&
    typeof elapsedMs === 'number' &&
    elapsedMs >= 0 &&
    elapsedMs <= limitMs * CRIT_TIME_RATIO;

  const damage = damageFor({
    box,
    streak: effectiveStreak,
    weakness,
    fast,
    maxHp: state.enemyMaxHp,
    skillMult,
    runeMult: safeRuneMult,
    applyCap: questionType === 'spell' || Number(skillMult) > 1,
  });

  const nextEnemyHp = Math.max(0, state.enemyHp - damage);
  events.push('hit');
  if (fast) events.push('crit');
  if (weakness > 1) events.push('weak');
  if (topicWeakMatch) events.push('topicWeak');
  if (safeRuneMult > 1) events.push('rune');

  const nextStreak = brokeCombo ? 0 : (state.streak || 0) + 1;
  const nextMaxStreak = Math.max(state.maxStreak || 0, nextStreak);

  let nextPlayerHp = state.playerHp;
  if (nextStreak > 0 && nextStreak % HEAL_STREAK_STEP === 0) {
    nextPlayerHp = Math.min(state.playerMaxHp || DEFAULT_PLAYER_MAX_HP, state.playerHp + HEAL_AMOUNT);
    events.push('heal');
  }

  const nextPhase = phaseOf({ ...state, enemyHp: nextEnemyHp });
  const wasBossPhase2 = Boolean(state.bossPhase2);
  const nextBossPhase2 =
    nextEnemyHp > 0 && isBossPhase2({ ...state, enemyHp: nextEnemyHp, bossPhase2: wasBossPhase2 });
  let status = 'ongoing';
  if (nextEnemyHp <= 0) {
    status = 'win';
    events.push('win');
  } else {
    if (nextPhase !== state.phase) {
      events.push('phase');
    }
    if (!wasBossPhase2 && nextBossPhase2) {
      events.push('bossPhase2');
    }
  }

  return {
    state: {
      ...state,
      enemyHp: nextEnemyHp,
      playerHp: nextPlayerHp,
      streak: nextStreak,
      maxStreak: nextMaxStreak,
      turn: nextTurn,
      correctCount: (state.correctCount || 0) + 1,
      phase: nextPhase,
      bossPhase2: nextBossPhase2,
      lastDamage: damage,
      lastCounterDamage: 0,
      status,
    },
    events,
  };
}
