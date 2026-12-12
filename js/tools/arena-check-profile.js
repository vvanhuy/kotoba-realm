// Ephemeral in-memory profile factory for arena-check.html (pure, never touches localStorage).

export const ARENA_CHECK_PROFILE_PREFIX = 'arena-check:';

export function createArenaCheckProfile({ job = 'swordsman', lang = 'zh-TW' } = {}) {
  return {
    id: `${ARENA_CHECK_PROFILE_PREFIX}demo`,
    name: '檢驗勇者',
    hair: '#38bdf8',
    outfit: '#6366f1',
    job: job || 'swordsman',
    xp: 450,
    stats: { vocab: 80, grammar: 40, listening: 20, talk: 10 },
    hintScrolls: 3,
    bossesDefeated: [],
    tutorialSeen: true,
    lang: lang || 'zh-TW',
    isArenaCheck: true,
    isTestHero: true,
  };
}
