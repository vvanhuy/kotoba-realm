// Pure math helpers for the 3D Starting Village (camera follow/zoom, ambient wildlife, NPC patrol).
// Zero DOM or Three.js imports so Node tests run directly.

const DEG2RAD = Math.PI / 180;

export const VILLAGE_CAMERA_CONFIG = Object.freeze({
  pitchDeg: 32, // Low third-person angle (~30-35 deg) so sky, clouds, and distant mountains are visible
  defaultDistance: 11.8,
  minZoom: 0.72,
  maxZoom: 1.55,
  zoomWheelStep: 0.08,
  portraitPullback: 1.32,
  fovLandscape: 46,
  fovPortrait: 54,
  lookY: 1.55,
  lookAheadZ: -1.4,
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
  const pitchDeg = VILLAGE_CAMERA_CONFIG.pitchDeg;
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

export function stepCameraLerp(currentPos, desiredPos, dt = 0.016, rate = VILLAGE_CAMERA_CONFIG.lerpRate) {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const alpha = 1 - Math.exp(-Math.max(0.1, rate) * safeDt);
  return {
    x: lerp(currentPos.x, desiredPos.x, alpha),
    y: lerp(currentPos.y, desiredPos.y, alpha),
    z: lerp(currentPos.z, desiredPos.z, alpha),
  };
}
