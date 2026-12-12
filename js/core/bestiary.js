// Pure bestiary (魔物圖鑑) tracker: records monster encounters and victories immutably.
// Must NOT import DOM or Three.js.

function cloneBestiary(map) {
  const out = {};
  if (!map || typeof map !== 'object') return out;
  for (const [k, v] of Object.entries(map)) {
    if (v && typeof v === 'object') {
      out[k] = {
        seen: Math.max(0, Math.floor(Number(v.seen) || 0)),
        wins: Math.max(0, Math.floor(Number(v.wins) || 0)),
        ...(typeof v.firstSeenAt === 'string' ? { firstSeenAt: v.firstSeenAt } : {}),
      };
    }
  }
  return out;
}

export function recordMonsterSeen(profile, monsterId, nowIso = new Date().toISOString()) {
  if (!profile || typeof profile !== 'object' || !monsterId) return profile;
  const nextBestiary = cloneBestiary(profile.bestiary);
  const prev = nextBestiary[monsterId] || { seen: 0, wins: 0 };
  nextBestiary[monsterId] = {
    seen: prev.seen + 1,
    wins: prev.wins,
    firstSeenAt: prev.firstSeenAt || nowIso,
  };
  return {
    ...profile,
    bestiary: nextBestiary,
  };
}

export function recordMonsterWin(profile, monsterId, nowIso = new Date().toISOString()) {
  if (!profile || typeof profile !== 'object' || !monsterId) return profile;
  const nextBestiary = cloneBestiary(profile.bestiary);
  const prev = nextBestiary[monsterId] || { seen: 0, wins: 0 };
  nextBestiary[monsterId] = {
    seen: Math.max(1, prev.seen),
    wins: prev.wins + 1,
    firstSeenAt: prev.firstSeenAt || nowIso,
  };
  return {
    ...profile,
    bestiary: nextBestiary,
  };
}

export function buildBestiaryEntries(monsters = [], bestiaryMap = {}) {
  const list = Array.isArray(monsters) ? monsters : [];
  const map = bestiaryMap && typeof bestiaryMap === 'object' ? bestiaryMap : {};
  return list.map((monster) => {
    const rec = map[monster.id];
    const seen = rec ? Math.max(0, Math.floor(Number(rec.seen) || 0)) : 0;
    const wins = rec ? Math.max(0, Math.floor(Number(rec.wins) || 0)) : 0;
    return {
      monster,
      discovered: seen > 0 || wins > 0,
      seen,
      wins,
      firstSeenAt: rec?.firstSeenAt || null,
    };
  });
}
