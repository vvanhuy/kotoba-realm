// Pure progression logic: Leitner-weighted XP, levels, guild ranks (F -> B), and skill stats.

import { BOX_MULT, HINT_MULT, LIMITS, RANK_THRESHOLDS } from './config.js';

const VALID_SKILLS = new Set(['vocab', 'grammar', 'listening', 'talk']);
const RANK_ORDER = { F: 0, E: 1, D: 2, C: 3, B: 4 };

export function xpFor(box, correct, hintLevel = 0) {
  if (!correct) return 0;

  const clampedBox = Number.isInteger(box)
    ? Math.min(LIMITS.maxBox, Math.max(LIMITS.minBox, box))
    : LIMITS.minBox;
  const boxMult = BOX_MULT[clampedBox] ?? BOX_MULT[LIMITS.minBox];
  const hintMult = Object.prototype.hasOwnProperty.call(HINT_MULT, hintLevel)
    ? HINT_MULT[hintLevel]
    : 0;

  return Math.round(10 * boxMult * hintMult);
}

export function levelOf(xp) {
  const safeXp = Math.max(0, Number(xp) || 0);
  return 1 + Math.floor(Math.sqrt(safeXp / 25));
}

export function xpForLevel(level) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  return (safeLevel - 1) * (safeLevel - 1) * 25;
}

export function rankOf(xp, bossesDefeated = []) {
  if (Array.isArray(bossesDefeated) && bossesDefeated.length > 0) {
    return 'B';
  }
  const safeXp = Math.max(0, Number(xp) || 0);
  if (safeXp >= RANK_THRESHOLDS.C) return 'C';
  if (safeXp >= RANK_THRESHOLDS.D) return 'D';
  if (safeXp >= RANK_THRESHOLDS.E) return 'E';
  return 'F';
}

export function applyResult(profile, { box, correct, hintLevel = 0, skill } = {}) {
  const gainedXp = xpFor(box, correct, hintLevel);
  const prevXp = Math.max(0, Number(profile?.xp) || 0);
  const prevBosses = Array.isArray(profile?.bossesDefeated)
    ? [...profile.bossesDefeated]
    : [];

  const prevLevel = levelOf(prevXp);
  const prevRank = rankOf(prevXp, prevBosses);

  const nextXp = prevXp + gainedXp;
  const nextStats = {
    vocab: Number(profile?.stats?.vocab) || 0,
    grammar: Number(profile?.stats?.grammar) || 0,
    listening: Number(profile?.stats?.listening) || 0,
    talk: Number(profile?.stats?.talk) || 0,
  };

  if (gainedXp > 0 && VALID_SKILLS.has(skill)) {
    nextStats[skill] += gainedXp;
  }

  const nextProfile = {
    ...profile,
    xp: nextXp,
    stats: nextStats,
    bossesDefeated: prevBosses,
  };

  const nextLevel = levelOf(nextXp);
  const nextRank = rankOf(nextXp, prevBosses);

  return {
    profile: nextProfile,
    gainedXp,
    levelUp: nextLevel > prevLevel,
    rankUp: RANK_ORDER[nextRank] > RANK_ORDER[prevRank],
  };
}

export function applyBossClear(profile, monster) {
  const prevBosses = Array.isArray(profile?.bossesDefeated)
    ? [...profile.bossesDefeated]
    : [];

  if (!monster || !monster.isBoss || typeof monster.id !== 'string' || !monster.id) {
    return {
      profile: { ...profile, bossesDefeated: prevBosses },
      firstClear: false,
      rankUp: false,
      hintScrollsGained: 0,
      title: null,
    };
  }

  if (prevBosses.includes(monster.id)) {
    return {
      profile: { ...profile, bossesDefeated: prevBosses },
      firstClear: false,
      rankUp: false,
      hintScrollsGained: 0,
      title: null,
    };
  }

  const prevRank = rankOf(profile?.xp, prevBosses);
  const nextBosses = [...prevBosses, monster.id];
  const scrollReward = Number.isFinite(monster.rewards?.hintScrolls)
    ? Math.max(0, Math.floor(monster.rewards.hintScrolls))
    : 3;
  const nextProfile = {
    ...profile,
    bossesDefeated: nextBosses,
    hintScrolls: (Number(profile?.hintScrolls) || 0) + scrollReward,
  };
  const nextRank = rankOf(nextProfile.xp, nextBosses);

  return {
    profile: nextProfile,
    firstClear: true,
    rankUp: RANK_ORDER[nextRank] > RANK_ORDER[prevRank],
    hintScrollsGained: scrollReward,
    title: monster.rewards?.title || '見習言靈師',
  };
}
