// Pure rune system & topic metadata: every learned word (seen > 0) becomes a rune
// whose real level equals its Leitner box (1-5). Max 4 runes equipped at once (+5%/level).
// Must NOT import DOM or Three.js.

export const MAX_EQUIPPED_RUNES = 4;
export const RUNE_BONUS_PER_LEVEL = 0.05;
export const TOPIC_WEAKNESS_MULT = 1.5;

export const TOPIC_META = {
  battle: { id: 'battle', icon: '⚔️', color: '#f87171' },
  town: { id: 'town', icon: '🏘️', color: '#f5b942' },
  magic: { id: 'magic', icon: '✨', color: '#a78bfa' },
  adventure: { id: 'adventure', icon: '🧭', color: '#fb923c' },
  nature: { id: 'nature', icon: '🌿', color: '#4ade80' },
  feelings: { id: 'feelings', icon: '💫', color: '#38bdf8' },
  custom: { id: 'custom', icon: '📜', color: '#94a3b8' },
};

export function clampBox(box) {
  const n = Math.floor(Number(box) || 1);
  return Math.min(5, Math.max(1, n));
}

export function isRuneUnlocked(cardStat) {
  return Boolean(cardStat && typeof cardStat === 'object' && Number(cardStat.seen) > 0);
}

export function getRuneLevel(cardStat) {
  if (!isRuneUnlocked(cardStat)) return 0;
  return clampBox(cardStat.box);
}

/**
 * Display level adds cosmetic Rune Dust boosts (capped at 5) WITHOUT modifying real Leitner box.
 */
export function getRuneDisplayLevel(cardStat, visualBoost = 0) {
  const base = getRuneLevel(cardStat);
  if (base <= 0) return 0;
  const boost = Math.max(0, Math.floor(Number(visualBoost) || 0));
  return Math.min(5, base + boost);
}

export function getUnlockedRunes(cards, cardStats = {}, runeVisualBoosts = {}) {
  if (!Array.isArray(cards)) return [];
  const stats = cardStats && typeof cardStats === 'object' ? cardStats : {};
  const boosts = runeVisualBoosts && typeof runeVisualBoosts === 'object' ? runeVisualBoosts : {};
  const list = [];

  for (const card of cards) {
    if (!card || !card.id || card.pos === 'phrase') continue;
    const st = stats[card.id];
    if (!isRuneUnlocked(st)) continue;
    const level = getRuneLevel(st);
    const visualBoost = Math.max(0, Math.floor(Number(boosts[card.id]) || 0));
    list.push({
      card,
      cardId: card.id,
      level,
      visualBoost,
      displayLevel: getRuneDisplayLevel(st, visualBoost),
      seen: Number(st.seen) || 0,
      correct: Number(st.correct) || 0,
      wrong: Number(st.wrong) || 0,
    });
  }

  return list;
}

export function equipRune(equippedRunes = [], cardId, cardStats = {}) {
  const current = Array.isArray(equippedRunes) ? [...equippedRunes] : [];
  if (typeof cardId !== 'string' || !cardId.trim()) return current;
  const cleanId = cardId.trim();
  if (current.includes(cleanId)) return current;
  if (current.length >= MAX_EQUIPPED_RUNES) return current;
  const st = cardStats && typeof cardStats === 'object' ? cardStats[cleanId] : null;
  if (!isRuneUnlocked(st)) return current;
  return [...current, cleanId];
}

export function unequipRune(equippedRunes = [], cardId) {
  if (!Array.isArray(equippedRunes)) return [];
  return equippedRunes.filter((id) => id !== cardId);
}

export function runeDamageMultiplier(cardId, equippedRunes = [], cardStats = {}) {
  if (!cardId || !Array.isArray(equippedRunes) || !equippedRunes.includes(cardId)) {
    return 1;
  }
  const st = cardStats && typeof cardStats === 'object' ? cardStats[cardId] : null;
  const level = getRuneLevel(st);
  if (level <= 0) return 1;
  return Number((1 + RUNE_BONUS_PER_LEVEL * level).toFixed(4));
}

export function isTopicWeakness(cardTopic, monsterWeakTopic) {
  return Boolean(
    typeof cardTopic === 'string' &&
      typeof monsterWeakTopic === 'string' &&
      cardTopic.trim() &&
      monsterWeakTopic.trim() &&
      cardTopic.trim() === monsterWeakTopic.trim(),
  );
}
