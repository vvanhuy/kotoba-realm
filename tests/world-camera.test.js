import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VILLAGE_CAMERA_CONFIG,
  clampCameraZoom,
  computeSkyFraction,
  computeVillageCameraPose,
  stepCameraLerp,
} from '../js/world/world-math.js';

test('computeVillageCameraPose frames 15-25% sky/clouds/mountains at 1280x800 and >=10% at 375x812', () => {
  const landscape = computeVillageCameraPose({
    playerPos: { x: 0, y: 0, z: 3.6 },
    zoom: 1,
    aspect: 1280 / 800,
  });

  // Camera looks slightly upward relative to top frustum so horizon and sky are clearly visible
  const dy = landscape.position.y - landscape.lookAt.y;
  const dz = landscape.position.z - landscape.lookAt.z;
  const actualPitchDeg = (Math.atan2(dy, dz) * 180) / Math.PI;
  assert.ok(
    actualPitchDeg > 6 && actualPitchDeg < landscape.fov / 2 - 6,
    `Expected low third-person pitch below half-FOV, got pitch=${actualPitchDeg.toFixed(1)}, fov=${landscape.fov}`,
  );

  // At 1280x800, 15-25% of viewport height above rooftop/treeline silhouette must be sky + clouds + mountains
  const sky1280 = computeSkyFraction(landscape, { obstacleHeight: 5.2, obstacleDistance: 22 });
  assert.ok(
    sky1280.topRayElevationDeg >= 8,
    `Top camera ray must look above horizon (>=8 deg), got ${sky1280.topRayElevationDeg.toFixed(1)}`,
  );
  assert.ok(
    sky1280.clearSkyFraction >= 0.15 && sky1280.clearSkyFraction <= 0.25,
    `Expected 15-25% sky above rooftops/trees at 1280x800, got ${(sky1280.clearSkyFraction * 100).toFixed(1)}%`,
  );
  assert.ok(
    sky1280.horizonSkyFraction >= 0.15 && sky1280.horizonSkyFraction <= 0.30,
    `Expected horizon sky band in 15-30% at 1280x800, got ${(sky1280.horizonSkyFraction * 100).toFixed(1)}%`,
  );

  // At 375x812 portrait, at least 10% of top frame must show sky
  const portrait = computeVillageCameraPose({
    playerPos: { x: 0, y: 0, z: 3.6 },
    zoom: 1,
    aspect: 375 / 812,
  });
  const sky375 = computeSkyFraction(portrait, { obstacleHeight: 5.2, obstacleDistance: 22 });
  assert.ok(
    sky375.clearSkyFraction >= 0.10,
    `Expected >=10% sky at 375x812, got ${(sky375.clearSkyFraction * 100).toFixed(1)}%`,
  );

  // Zoom clamping respects [minZoom, maxZoom]
  assert.equal(clampCameraZoom(0.1), VILLAGE_CAMERA_CONFIG.minZoom);
  assert.equal(clampCameraZoom(5.0), VILLAGE_CAMERA_CONFIG.maxZoom);
  const zoomedIn = computeVillageCameraPose({ playerPos: { x: 0, y: 0, z: 0 }, zoom: 0.75, aspect: 16 / 9 });
  const zoomedOut = computeVillageCameraPose({ playerPos: { x: 0, y: 0, z: 0 }, zoom: 1.5, aspect: 16 / 9 });
  assert.ok(zoomedIn.distance < landscape.distance);
  assert.ok(zoomedOut.distance > landscape.distance);
});

test('portrait 375x812 automatically pulls camera back and widens FOV compared to 1280x800', () => {
  const landscape = computeVillageCameraPose({
    playerPos: { x: 0, y: 0, z: 3.6 },
    zoom: 1,
    aspect: 1280 / 800,
  });
  const portrait = computeVillageCameraPose({
    playerPos: { x: 0, y: 0, z: 3.6 },
    zoom: 1,
    aspect: 375 / 812,
  });

  assert.ok(portrait.distance > landscape.distance * 1.15, 'Portrait 375px must pull camera back');
  assert.ok(portrait.fov > landscape.fov, 'Portrait 375px must widen FOV');
});

test('stepCameraLerp smoothly moves camera toward desired position without overshooting', () => {
  const cur = { x: 0, y: 6, z: 10 };
  const dst = { x: 4, y: 8, z: 14 };
  const next = stepCameraLerp(cur, dst, 0.016);
  assert.ok(next.x > cur.x && next.x < dst.x);
  assert.ok(next.y > cur.y && next.y < dst.y);
  assert.ok(next.z > cur.z && next.z < dst.z);
});
