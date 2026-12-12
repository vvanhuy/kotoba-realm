// Pure data and evaluation helpers for in-world English signposts and Guild Receptionist quest dialogue.
// Must NOT import DOM or Three.js.

export const WORLD_SIGNS = [
  {
    id: 'guild_hall',
    en: 'Guild Hall',
    zh: '冒險者公會大廳',
    vi: 'Đại Sảnh Công Hội',
    x: -5.2,
    z: -5.4,
    rotY: 0.35,
  },
  {
    id: 'magic_library',
    en: 'Magic Library',
    zh: '魔法圖書館',
    vi: 'Thư Viện Phép Thuật',
    x: 4.8,
    z: -7.8,
    rotY: -0.45,
  },
  {
    id: 'daily_trial',
    en: 'Daily Trial',
    zh: '每日試煉之門',
    vi: 'Cổng Thử Thách Mỗi Ngày',
    x: -2.1,
    z: -8.2,
    rotY: 0.22,
  },
  {
    id: 'town_square',
    en: 'Town Square',
    zh: '起始之村廣場',
    vi: 'Quảng Trường Thị Trấn',
    x: 2.4,
    z: 1.5,
    rotY: -0.28,
  },
];

export const GUILD_QUEST_OPTIONS = [
  {
    id: 'register',
    text: "I'd like to register for a quest.",
    correct: true,
    hintKey: null,
  },
  {
    id: 'weather',
    text: 'The weather is very sunny today.',
    correct: false,
    hintKey: 'guild.hintWeather',
  },
  {
    id: 'apples',
    text: 'Where can I buy three apples?',
    correct: false,
    hintKey: 'guild.hintApples',
  },
];

export function getSignTranslation(sign, lang = 'zh-TW') {
  if (!sign || typeof sign !== 'object') return '';
  if (lang === 'vi' && typeof sign.vi === 'string' && sign.vi.trim()) {
    return sign.vi.trim();
  }
  return typeof sign.zh === 'string' ? sign.zh.trim() : '';
}

export function evaluateGuildChoice(optionId) {
  const found = GUILD_QUEST_OPTIONS.find((opt) => opt.id === optionId);
  if (!found) {
    return { correct: false, hintKey: 'guild.hintDefault', penalty: 0 };
  }
  if (found.correct) {
    return { correct: true, hintKey: null, penalty: 0, scrollReward: 1 };
  }
  return {
    correct: false,
    hintKey: found.hintKey || 'guild.hintDefault',
    penalty: 0,
  };
}
