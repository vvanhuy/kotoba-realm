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

const SESSION_GAP_MS = 5 * 60 * 1000; // 5 minutes between consecutive attempts = new battle session
const MIN_CORRECT_FOR_ESTIMATED_WIN = 3;

/**
 * Pure non-destructive backfill of bestiary entries from legacy attempt history and bossesDefeated.
 * Groups contiguous attempts against the same monsterId (within 5 min gap) into battle sessions;
 * counts each session as an encounter (seen) and estimates a historical win when a session has
 * >= 3 correct non-dodge answers (matching legacy 40 HP Slime battles) or boss is in bossesDefeated.
 * Never lowers any already-recorded seen/wins counts.
 */
export function backfillBestiaryFromHistory(
  existingBestiary = {},
  { attempts = [], bossesDefeated = [] } = {},
) {
  const merged = cloneBestiary(existingBestiary);
  const derived = {};

  const validAttempts = (Array.isArray(attempts) ? attempts : []).filter(
    (a) => a && typeof a === 'object' && typeof a.monsterId === 'string' && a.monsterId.trim(),
  );

  // Build sessions sequentially in attempt order
  let curMonster = null;
  let curLastTs = null;
  let curCorrect = 0;

  const finalizeSession = () => {
    if (!curMonster) return;
    const rec = derived[curMonster];
    if (rec) {
      rec.seen += 1;
      if (curCorrect >= MIN_CORRECT_FOR_ESTIMATED_WIN) {
        rec.wins += 1;
      }
    }
    curMonster = null;
    curLastTs = null;
    curCorrect = 0;
  };

  for (const att of validAttempts) {
    const mid = att.monsterId.trim();
    const ts = typeof att.at === 'string' ? Date.parse(att.at) : Number.NaN;
    const isNewSession =
      curMonster !== mid ||
      (Number.isFinite(ts) && Number.isFinite(curLastTs) && Math.abs(ts - curLastTs) > SESSION_GAP_MS);

    if (isNewSession) {
      finalizeSession();
      curMonster = mid;
      curLastTs = Number.isFinite(ts) ? ts : null;
      curCorrect = 0;
    } else if (Number.isFinite(ts)) {
      curLastTs = ts;
    }

    if (!derived[mid]) {
      derived[mid] = { seen: 0, wins: 0, firstSeenAt: null };
    }
    if (typeof att.at === 'string' && (!derived[mid].firstSeenAt || att.at < derived[mid].firstSeenAt)) {
      derived[mid].firstSeenAt = att.at;
    }
    if (att.type !== 'dodge' && Boolean(att.correct)) {
      curCorrect += 1;
    }
  }
  finalizeSession();

  // Bosses explicitly listed in bossesDefeated always have at least 1 seen & 1 win
  for (const bossId of Array.isArray(bossesDefeated) ? bossesDefeated : []) {
    if (typeof bossId !== 'string' || !bossId.trim()) continue;
    const id = bossId.trim();
    if (!derived[id]) {
      derived[id] = { seen: 1, wins: 1, firstSeenAt: null };
    } else {
      derived[id].seen = Math.max(1, derived[id].seen);
      derived[id].wins = Math.max(1, derived[id].wins);
    }
  }

  for (const [mid, d] of Object.entries(derived)) {
    const prev = merged[mid] || { seen: 0, wins: 0 };
    const firstSeenAt =
      prev.firstSeenAt && d.firstSeenAt
        ? prev.firstSeenAt < d.firstSeenAt
          ? prev.firstSeenAt
          : d.firstSeenAt
        : prev.firstSeenAt || d.firstSeenAt || undefined;
    merged[mid] = {
      seen: Math.max(prev.seen, d.seen),
      wins: Math.max(prev.wins, d.wins),
      ...(firstSeenAt ? { firstSeenAt } : {}),
    };
  }

  return merged;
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
