// Pure data for the strolling village folk (no DOM / Three.js).
// Clothing colours come from the UI token palette (css/ui-tokens.css).

export const UI_PALETTE = Object.freeze({
  navy: '#121c26',
  gold: '#c9a45c',
  goldLight: '#f0d28c',
  teal: '#2ec4b6',
  cream: '#f4f1ea',
  dim: '#b8b2a6',
});

// Head ≈ 1/5 of total height (less chibi than the old 1:3.6 rig)
export const VILLAGER_PROPORTIONS = Object.freeze({
  headRadius: 0.18,
  totalHeight: 1.8,
  legLength: 0.84,
  torsoHeight: 0.56,
  neckHeight: 0.06,
});

export const VILLAGER_WAVE_RADIUS = 3.4;

export const VILLAGERS = Object.freeze([
  {
    id: 'villager_a',
    hair: '#6b4226',
    skin: '#f6d5b5',
    tunic: UI_PALETTE.cream,
    cloak: UI_PALETTE.teal,
    trim: UI_PALETTE.gold,
    style: 'cloak',
    greeting: Object.freeze({
      en: 'Good morning, traveler!',
      zh: '早安，旅行者！',
      vi: 'Chào buổi sáng, lữ khách!',
    }),
  },
  {
    id: 'villager_b',
    hair: '#262b38',
    skin: '#e8be96',
    tunic: UI_PALETTE.navy,
    cloak: UI_PALETTE.cream,
    trim: UI_PALETTE.goldLight,
    style: 'apron',
    greeting: Object.freeze({
      en: 'Welcome to our village!',
      zh: '歡迎來到我們的村莊！',
      vi: 'Chào mừng đến làng của chúng tôi!',
    }),
  },
  {
    id: 'villager_c',
    hair: '#b5472f',
    skin: '#f6d5b5',
    tunic: UI_PALETTE.dim,
    cloak: UI_PALETTE.gold,
    trim: UI_PALETTE.teal,
    style: 'cloak',
    greeting: Object.freeze({
      en: 'Nice weather today!',
      zh: '今天天氣真好！',
      vi: 'Hôm nay trời đẹp quá!',
    }),
  },
]);

export function villagerHeadRatio() {
  return (VILLAGER_PROPORTIONS.headRadius * 2) / VILLAGER_PROPORTIONS.totalHeight;
}

export function getVillagerGreeting(index, lang = 'zh-TW') {
  const v = VILLAGERS[Math.abs(Number(index) || 0) % VILLAGERS.length];
  const g = v.greeting;
  return { id: v.id, en: g.en, translation: lang === 'vi' ? g.vi : g.zh };
}

/** Hero close enough → villager stops and waves. */
export function isHeroInWaveRange(villagerPos, heroPos, radius = VILLAGER_WAVE_RADIUS) {
  const dx = (Number(heroPos?.x) || 0) - (Number(villagerPos?.x) || 0);
  const dz = (Number(heroPos?.z) || 0) - (Number(villagerPos?.z) || 0);
  return Math.hypot(dx, dz) <= radius;
}
