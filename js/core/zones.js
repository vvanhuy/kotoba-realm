// Pure zone unlock and lookup helpers (no DOM/Three.js).

import { ZONES, ZONE_LIST } from '../../data/zones.js';

export function getZoneById(zoneId) {
  if (typeof zoneId === 'string' && Object.prototype.hasOwnProperty.call(ZONES, zoneId)) {
    return ZONES[zoneId];
  }
  return ZONES.village;
}

export function isZoneUnlocked(zoneId, bossesDefeated = []) {
  const zone = ZONES[zoneId];
  if (!zone) return false;
  if (!zone.unlockRequiresBoss) return true;
  const defeated = new Set(Array.isArray(bossesDefeated) ? bossesDefeated : []);

  // Require sequential completion so later zones cannot be skipped
  for (const z of ZONE_LIST) {
    if (z.order > zone.order) break;
    if (z.unlockRequiresBoss && !defeated.has(z.unlockRequiresBoss)) {
      return false;
    }
  }
  return true;
}

export function getUnlockedZones(bossesDefeated = []) {
  return ZONE_LIST.filter((z) => isZoneUnlocked(z.id, bossesDefeated));
}

export function getZoneForMonster(monsterId) {
  if (!monsterId) return ZONES.village;
  for (const zone of ZONE_LIST) {
    if (zone.bossId === monsterId || zone.monsters.includes(monsterId)) {
      return zone;
    }
  }
  return ZONES.village;
}
