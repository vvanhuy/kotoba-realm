// Pure math helpers for the 3D Starting Village (camera follow/zoom, ambient wildlife, NPC patrol).
// Zero DOM or Three.js imports so Node tests run directly.

const DEG2RAD = Math.PI / 180;

export const VILLAGE_CAMERA_CONFIG = Object.freeze({
  pitchDeg: 13.5, // Low third-person angle so top 15-25% shows sky, clouds, and distant mountains
  pitchPortraitDeg: 15.5, // Slight portrait lift while keeping >=10% sky visible at 375x812
  defaultDistance: 9.2,
  minZoom: 0.72,
  maxZoom: 1.55,
  zoomWheelStep: 0.08,
  portraitPullback: 1.28,
  fovLandscape: 50,
  fovPortrait: 58,
  lookY: 2.05,
  lookAheadZ: -2.0,
  lerpRate: 7.5,
});

function clamp01(t) {
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.min(1, t));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clampCameraZoom(zoom) {
  const num = Number(zoom);
  if (!Number.isFinite(num)) return 1;
  return Math.min(VILLAGE_CAMERA_CONFIG.maxZoom, Math.max(VILLAGE_CAMERA_CONFIG.minZoom, num));
}

export function computeVillageCameraPose({
  playerPos = { x: 0, y: 0, z: 0 },
  zoom = 1,
  aspect = 16 / 9,
} = {}) {
  const px = Number.isFinite(playerPos?.x) ? playerPos.x : 0;
  const py = Number.isFinite(playerPos?.y) ? playerPos.y : 0;
  const pz = Number.isFinite(playerPos?.z) ? playerPos.z : 0;

  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : 16 / 9;
  const portraitBlend = clamp01((1.05 - safeAspect) / (1.05 - 0.46));

  const safeZoom = clampCameraZoom(zoom);
  const pullback = lerp(1, VILLAGE_CAMERA_CONFIG.portraitPullback, portraitBlend);
  const distance = Number((VILLAGE_CAMERA_CONFIG.defaultDistance * safeZoom * pullback).toFixed(3));
  const pitchDeg = Number(
    lerp(VILLAGE_CAMERA_CONFIG.pitchDeg, VILLAGE_CAMERA_CONFIG.pitchPortraitDeg, portraitBlend).toFixed(2),
  );
  const pitchRad = pitchDeg * DEG2RAD;
  const fov = Number(
    lerp(VILLAGE_CAMERA_CONFIG.fovLandscape, VILLAGE_CAMERA_CONFIG.fovPortrait, portraitBlend).toFixed(2),
  );

  const lookAt = {
    x: px,
    y: py + VILLAGE_CAMERA_CONFIG.lookY,
    z: pz + VILLAGE_CAMERA_CONFIG.lookAheadZ,
  };

  const horizDist = Math.cos(pitchRad) * distance;
  const vertHeight = Math.sin(pitchRad) * distance;

  return {
    position: {
      x: lookAt.x,
      y: lookAt.y + vertHeight,
      z: lookAt.z + horizDist,
    },
    lookAt,
    fov,
    pitchDeg,
    distance,
  };
}

export function computeSkyFraction(pose, { obstacleHeight = 5.2, obstacleDistance = 22 } = {}) {
  const dy = (pose?.position?.y ?? 4) - (pose?.lookAt?.y ?? 2);
  const dz = Math.max(0.01, Math.abs((pose?.position?.z ?? 10) - (pose?.lookAt?.z ?? 0)));
  const pitchRad = Math.atan2(dy, dz);
  const pitchDeg = (pitchRad * 180) / Math.PI;
  const fovDeg = Number.isFinite(pose?.fov) ? pose.fov : VILLAGE_CAMERA_CONFIG.fovLandscape;
  const halfFovRad = (fovDeg * 0.5) * DEG2RAD;
  const tanHalfFov = Math.max(0.001, Math.tan(halfFovRad));

  const topRayElevationDeg = fovDeg * 0.5 - pitchDeg;
  const horizonNdcY = Math.tan(pitchRad) / tanHalfFov;
  const horizonSkyFraction = clamp01((1 - horizonNdcY) / 2);

  const camY = pose?.position?.y ?? 4;
  const obsElevRad = Math.max(0, Math.atan2(obstacleHeight - camY, Math.max(1, obstacleDistance)));
  const obsAxisAngle = pitchRad + obsElevRad;
  const obsNdcY = Math.tan(obsAxisAngle) / tanHalfFov;
  const clearSkyFraction = clamp01((1 - obsNdcY) / 2);

  return {
    pitchDeg: Number(pitchDeg.toFixed(2)),
    topRayElevationDeg: Number(topRayElevationDeg.toFixed(2)),
    horizonSkyFraction: Number(horizonSkyFraction.toFixed(4)),
    clearSkyFraction: Number(clearSkyFraction.toFixed(4)),
  };
}

export function stepCameraLerp(currentPos, desiredPos, dt = 0.016, rate = VILLAGE_CAMERA_CONFIG.lerpRate) {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const alpha = 1 - Math.exp(-Math.max(0.1, rate) * safeDt);
  return {
    x: lerp(currentPos.x, desiredPos.x, alpha),
    y: lerp(currentPos.y, desiredPos.y, alpha),
    z: lerp(currentPos.z, desiredPos.z, alpha),
  };
}

// --- Task 3: Living Plaza, Fountain, Wildlife & Village Slime Samplers ---

export const DAILY_GATE_CONFIG = Object.freeze({
  position: Object.freeze({ x: -3.8, y: 0, z: -9.8 }),
  scale: 0.6,
  rotY: 0.22,
  bloomScale: 1.65,
  labelOffsetY: 3.4, // above the gate and clear of the Guild Counter nameplate on screen
  labelScale: Object.freeze({ x: 2.8, y: 0.62 }), // same readable size as the other nameplates
});

export function sampleFountainSplash(index = 0, total = 18, elapsedSec = 0) {
  const safeTotal = Math.max(1, total);
  const phase = (elapsedSec * 0.95 + index / safeTotal) % 1;
  const t = phase < 0 ? phase + 1 : phase;
  const angle = (index / safeTotal) * Math.PI * 2 + Math.floor(elapsedSec * 0.3) * 0.25;
  const radius = lerp(0.18, 1.08, t);
  const y = 0.54 + Math.sin(t * Math.PI) * 1.12;
  return {
    x: Math.cos(angle) * radius,
    y,
    z: Math.sin(angle) * radius,
    scale: 0.65 + Math.sin(t * Math.PI) * 0.45,
  };
}

export function sampleButterflyOrbit(index = 0, elapsedSec = 0) {
  const anchors = [
    { x: -4.2, z: 2.1 },
    { x: 4.5, z: 1.6 },
    { x: -3.6, z: -4.8 },
    { x: 3.9, z: -4.4 },
  ];
  const anchor = anchors[Math.abs(index) % anchors.length];
  const t = elapsedSec * (1.1 + (index % 3) * 0.18) + index * 1.7;
  const dx = Math.sin(t) * 1.45;
  const dz = Math.sin(t * 2) * 0.72;
  const vx = Math.cos(t) * 1.45;
  const vz = Math.cos(t * 2) * 1.44;
  return {
    x: anchor.x + dx,
    y: 1.05 + Math.sin(t * 2.7 + index) * 0.32,
    z: anchor.z + dz,
    rotY: Math.atan2(vx, vz),
    wingAngle: Math.sin(elapsedSec * 18 + index * 2.1) * 0.85,
  };
}

export function sampleBirdCircle(index = 0, elapsedSec = 0) {
  const radius = 14.5 + (index % 3) * 3.8;
  const speed = 0.28 + (index % 3) * 0.06;
  const angle = elapsedSec * speed + index * 2.15;
  const x = Math.cos(angle) * radius;
  const z = -6.0 + Math.sin(angle) * radius * 0.78;
  const vx = -Math.sin(angle) * radius;
  const vz = Math.cos(angle) * radius * 0.78;
  return {
    x,
    y: 8.6 + (index % 3) * 1.4 + Math.sin(elapsedSec * 0.8 + index) * 0.55,
    z,
    rotY: Math.atan2(vx, vz),
    wingAngle: Math.sin(elapsedSec * 7.5 + index * 1.4) * 0.42,
  };
}

export function sampleVillageSlimeHop(elapsedSec = 0, phaseOffset = 0) {
  const cycle = (elapsedSec * 1.35 + phaseOffset) % 1;
  const t = cycle < 0 ? cycle + 1 : cycle;
  if (t < 0.22) {
    // Anticipation squish before jumping
    const u = Math.sin((t / 0.22) * Math.PI);
    return {
      offsetY: 0,
      scaleX: 1 + u * 0.14,
      scaleY: 1 - u * 0.18,
      scaleZ: 1 + u * 0.14,
    };
  }
  if (t < 0.72) {
    // Airborne hop arc
    const u = (t - 0.22) / 0.5;
    const arc = Math.sin(u * Math.PI);
    const stretch = Math.sin(u * Math.PI) * 0.12;
    return {
      offsetY: arc * 0.34,
      scaleX: 1 - stretch * 0.6,
      scaleY: 1 + stretch,
      scaleZ: 1 - stretch * 0.6,
    };
  }
  // Landing squish & settle
  const u = (t - 0.72) / 0.28;
  const damp = Math.sin(u * Math.PI) * (1 - u * 0.45);
  return {
    offsetY: 0,
    scaleX: 1 + damp * 0.13,
    scaleY: 1 - damp * 0.16,
    scaleZ: 1 + damp * 0.13,
  };
}

// --- Task 4: NPC Proportions, Attention/Wave, Quest Beacon & Villager Patrol ---

export const NPC_PROPORTIONS = Object.freeze({
  headRadius: 0.24,
  torsoHeight: 0.56,
  legLength: 0.62,
  armLength: 0.48,
  totalHeight: 1.72,
});

export function computeNpcAttention({
  npcPos = { x: 0, z: 0 },
  heroPos = { x: 0, z: 10 },
  baseFacingY = 0,
  engageRadius = 4.2,
  elapsedSec = 0,
} = {}) {
  const dx = (Number(heroPos?.x) || 0) - (Number(npcPos?.x) || 0);
  const dz = (Number(heroPos?.z) || 0) - (Number(npcPos?.z) || 0);
  const dist = Math.hypot(dx, dz);
  const isNear = dist <= engageRadius;
  const targetFacingY = isNear ? Math.atan2(dx, dz) : Number(baseFacingY) || 0;
  const breathOffsetY = Math.sin(elapsedSec * 2.1) * 0.018;
  const waveArmRaise = isNear ? 2.45 : 0;
  const waveSwing = isNear ? Math.sin(elapsedSec * 6.8) * 0.35 : 0;
  return {
    dist,
    isNear,
    targetFacingY,
    breathOffsetY,
    waveArmRaise,
    waveSwing,
  };
}

export function hasNpcQuest(npcId, profile) {
  if (npcId !== 'receptionist') return false;
  if (!profile || typeof profile !== 'object') return true;
  if (!profile.guildRegistered) return true;
  if (!profile.dailyQuest || !profile.dailyQuest.done) return true;
  return false;
}

// Smooth closed cobblestone-plaza walkway loop (radius ~3.4..3.8m around fountain at (0, -1.6))
export const VILLAGER_PATROL_LOOP = Object.freeze([
  Object.freeze({ x: -3.2, z: -3.4 }),
  Object.freeze({ x: 0.0, z: -4.9 }),
  Object.freeze({ x: 3.3, z: -3.2 }),
  Object.freeze({ x: 3.5, z: 0.5 }),
  Object.freeze({ x: 2.0, z: 2.6 }),
  Object.freeze({ x: -2.2, z: 2.5 }),
  Object.freeze({ x: -3.6, z: 0.2 }),
]);

export function sampleVillagerPatrol(index = 0, elapsedSec = 0, loop = VILLAGER_PATROL_LOOP) {
  const pts = Array.isArray(loop) && loop.length >= 2 ? loop : VILLAGER_PATROL_LOOP;
  const speed = 1.15 + (Math.abs(index) % 3) * 0.14;
  // Compute segment lengths
  let totalLen = 0;
  const segs = [];
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.max(0.01, Math.hypot(b.x - a.x, b.z - a.z));
    segs.push({ a, b, len });
    totalLen += len;
  }

  const offsetFrac = (Math.abs(index) % 3) / 3;
  const rawDist = (elapsedSec * speed + offsetFrac * totalLen) % totalLen;
  let d = rawDist < 0 ? rawDist + totalLen : rawDist;

  let chosen = segs[0];
  for (const seg of segs) {
    if (d <= seg.len) {
      chosen = seg;
      break;
    }
    d -= seg.len;
  }

  const u = chosen.len > 0 ? d / chosen.len : 0;
  const x = lerp(chosen.a.x, chosen.b.x, u);
  const z = lerp(chosen.a.z, chosen.b.z, u);
  const rotY = Math.atan2(chosen.b.x - chosen.a.x, chosen.b.z - chosen.a.z);
  const walkPhase = elapsedSec * speed * 5.5 + index * 2.1;

  return { x, z, rotY, walkPhase };
}

// --- Task 5: Warm Sunlight, Small Soft Shadow Map, Bloom Halo Pulse & Auto-Downgrade ---

export const VILLAGE_SHADOW_CONFIG = Object.freeze({
  mapSize: 512,
  bias: -0.0008,
  radius: 3,
  bounds: 19,
  near: 2,
  far: 48,
});

export function resolveAtmosphereProfile({ reducedMotion = false, lowFps = false } = {}) {
  if (lowFps) {
    return {
      shadowsEnabled: false,
      shadowMapSize: VILLAGE_SHADOW_CONFIG.mapSize,
      bloomPulseEnabled: false,
      motesEnabled: !reducedMotion,
      motesCount: reducedMotion ? 0 : 30,
    };
  }
  if (reducedMotion) {
    return {
      shadowsEnabled: true,
      shadowMapSize: VILLAGE_SHADOW_CONFIG.mapSize,
      bloomPulseEnabled: false,
      motesEnabled: false,
      motesCount: 0,
    };
  }
  return {
    shadowsEnabled: true,
    shadowMapSize: VILLAGE_SHADOW_CONFIG.mapSize,
    bloomPulseEnabled: true,
    motesEnabled: true,
    motesCount: 84,
  };
}

export function sampleBloomHaloPulse(
  elapsedSec = 0,
  { baseScale = 1.4, baseOpacity = 0.55, reducedMotion = false, phase = 0 } = {},
) {
  if (reducedMotion || !Number.isFinite(elapsedSec)) {
    return { scale: baseScale, opacity: baseOpacity };
  }
  const wave = Math.sin(elapsedSec * 2.4 + phase);
  return {
    scale: Number((baseScale * (1 + wave * 0.08)).toFixed(3)),
    opacity: Number(Math.max(0.15, Math.min(0.95, baseOpacity + wave * 0.1)).toFixed(3)),
  };
}

// --- Static Geometry Batching & Draw-Call Budget Planning ---

export const DRAW_CALL_BUDGET = 200;

export function planMaterialBuckets(entries = []) {
  const list = Array.isArray(entries) ? entries : [];
  const buckets = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    if (item.isOutline) {
      buckets.add('__outline__');
    } else {
      const key = `${item.materialKey || 'default'}|c${item.castShadow ? 1 : 0}|r${item.receiveShadow ? 1 : 0}`;
      buckets.add(key);
    }
  }
  const inputMeshCount = list.length;
  const mergedDrawCalls = buckets.size;
  const reductionRatio =
    inputMeshCount > 0 ? Number(((inputMeshCount - mergedDrawCalls) / inputMeshCount).toFixed(4)) : 0;
  return {
    inputMeshCount,
    mergedDrawCalls,
    reductionRatio,
  };
}

export function estimateVillageDrawCalls({
  staticMergedBuckets = 0,
  staticShadowBuckets = 0,
  instancedGroups = 0,
  dynamicActorsAndUi = 0,
  dynamicShadowCasters = 0,
} = {}) {
  const totalDrawCalls =
    Math.max(0, Math.round(staticMergedBuckets)) +
    Math.max(0, Math.round(staticShadowBuckets)) +
    Math.max(0, Math.round(instancedGroups)) +
    Math.max(0, Math.round(dynamicActorsAndUi)) +
    Math.max(0, Math.round(dynamicShadowCasters));
  return {
    totalDrawCalls,
    budget: DRAW_CALL_BUDGET,
    withinBudget: totalDrawCalls < DRAW_CALL_BUDGET,
  };
}

/**
 * Project a camera-facing label (billboard) into normalised screen space for a given hero position.
 * Returns { cx, cy, hw, hh } in NDC (x/y in [-1,1]); used to keep world labels from overlapping.
 */
export function projectBillboardRect(center, size, heroPos, { aspect = 16 / 9, zoom = 1 } = {}) {
  const pose = computeVillageCameraPose({ playerPos: heroPos, zoom, aspect });
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
  const norm = (a) => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  };
  const f = norm(sub(pose.lookAt, pose.position));
  const right = norm(cross(f, { x: 0, y: 1, z: 0 }));
  const up = cross(right, f);
  const v = sub(center, pose.position);
  const zc = Math.max(0.05, dot(v, f));
  const tanH = Math.tan((pose.fov * 0.5) * DEG2RAD);
  return {
    cx: dot(v, right) / (zc * tanH * aspect),
    cy: dot(v, up) / (zc * tanH),
    hw: size.x / 2 / (zc * tanH * aspect),
    hh: size.y / 2 / (zc * tanH),
  };
}

export function labelRectsOverlap(a, b, pad = 0) {
  return Math.abs(a.cx - b.cx) < a.hw + b.hw + pad && Math.abs(a.cy - b.cy) < a.hh + b.hh + pad;
}
