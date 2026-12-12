// Monster and boss definitions for Kotoba Realm (pure data, no DOM/Three.js).

import { computeMonsterMaxHp } from '../js/battle/engine.js';

export const MONSTERS = {
  slime: {
    id: 'slime',
    name: '詞彙史萊姆',
    nameEn: 'Word Slime',
    maxHp: computeMonsterMaxHp({ targetTurns: 5, avgDamage: 26 }),
    targetTurns: 5,
    counterDamage: 8,
    questionTypes: ['meaning'],
    timeLimitMs: 8000,
    weakTo: null,
    weakTopic: 'town',
    topic: 'town',
    topics: ['town'],
    zone: 'village',
    skill: 'vocab',
    minRank: 'F',
    isBoss: false,
  },
  golem: {
    id: 'golem',
    name: '亂序石像',
    nameEn: 'Order Golem',
    maxHp: computeMonsterMaxHp({ targetTurns: 6, avgDamage: 27 }),
    targetTurns: 6,
    counterDamage: 12,
    questionTypes: ['order'],
    timeLimitMs: 0,
    weakTo: null,
    weakTopic: 'nature',
    topic: 'nature',
    topics: ['nature', 'battle'],
    zone: 'village',
    skill: 'grammar',
    minRank: 'E',
    isBoss: false,
  },
  boss1: {
    id: 'boss1',
    name: '沉默魔王的使徒',
    nameEn: 'Apostle of Silence',
    maxHp: computeMonsterMaxHp({ targetTurns: 10, avgDamage: 30 }),
    targetTurns: 10,
    counterDamage: 15,
    questionTypes: ['meaning', 'order', 'talk'],
    timeLimitMs: 8000,
    weakTo: 'order',
    weakTopic: 'magic',
    topic: 'battle',
    topics: ['battle', 'magic'],
    zone: 'village',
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
