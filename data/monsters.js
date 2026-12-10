// Monster and boss definitions for Kotoba Realm (pure data, no DOM/Three.js).

export const MONSTERS = {
  slime: {
    id: 'slime',
    name: '詞彙史萊姆',
    nameEn: 'Word Slime',
    maxHp: 40,
    counterDamage: 8,
    questionTypes: ['meaning'],
    timeLimitMs: 8000,
    weakTo: null,
    topic: 'town',
    topics: ['town', 'battle'],
    skill: 'vocab',
    minRank: 'F',
    isBoss: false,
  },
  golem: {
    id: 'golem',
    name: '亂序石像',
    nameEn: 'Order Golem',
    maxHp: 60,
    counterDamage: 12,
    questionTypes: ['order'],
    timeLimitMs: 0,
    weakTo: null,
    topic: 'nature',
    topics: ['nature', 'battle'],
    skill: 'grammar',
    minRank: 'E',
    isBoss: false,
  },
  boss1: {
    id: 'boss1',
    name: '沉默魔王的使徒',
    nameEn: 'Apostle of Silence',
    maxHp: 300,
    counterDamage: 15,
    questionTypes: ['meaning', 'order', 'talk'],
    timeLimitMs: 8000,
    weakTo: 'order',
    topic: 'battle',
    topics: ['battle', 'magic'],
    skill: 'talk',
    minRank: 'D',
    isBoss: true,
    phases: {
      1: {
        name: '詞彙',
        questionType: 'meaning',
        timeLimitMs: 8000,
        weakTo: null,
      },
      2: {
        name: '文法',
        questionType: 'order',
        timeLimitMs: 0,
        weakTo: 'order',
        weaknessLabel: '怕語序',
      },
      3: {
        name: '會話',
        questionType: 'talk',
        timeLimitMs: 0,
        weakTo: null,
      },
    },
    rewards: {
      title: '見習言靈師',
      hintScrolls: 3,
    },
  },
};

export const MONSTER_LIST = Object.values(MONSTERS);

export function getMonster(id) {
  return MONSTERS[id] || null;
}
