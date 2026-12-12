import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VILLAGE_CAMERA_CONFIG,
  clampCameraZoom,
  computeVillageCameraPose,
  stepCameraLerp,
} from '../js/world/world-math.js';

test('computeVillageCameraPose uses a 30-35 deg third-person angle showing horizon/sky and clamps zoom', () => {
  const pose = computeVillageCameraPose({
    playerPos: { x: 0, y: 0, z: 3.6 },
    zoom: 1,
    aspect: 1280 / 800,
  });

  // Low third-person angle strictly in [30, 35] deg so sky, clouds, and distant mountains are visible
  assert.ok(pose.pitchDeg >= 30 && pose.pitchDeg <= 35, `Expected 30-35 deg pitch, got ${pose.pitchDeg}`);
  const dy = pose.position.y - pose.lookAt.y;
  const dz = pose.position.z - pose.lookAt.z;
  const actualPitchDeg = (Math.atan2(dy, dz) * 180) / Math.PI;
  assert.ok(
    actualPitchDeg >= 26 && actualPitchDeg <= 36,
    `Expected camera viewing pitch near 30-35 deg, got ${actualPitchDeg.toFixed(1)}`,
  );

  // Zoom clamping respects [minZoom, maxZoom]
  assert.equal(clampCameraZoom(0.1), VILLAGE_CAMERA_CONFIG.minZoom);
  assert.equal(clampCameraZoom(5.0), VILLAGE_CAMERA_CONFIG.maxZoom);
  const zoomedIn = computeVillageCameraPose({ playerPos: { x: 0, y: 0, z: 0 }, zoom: 0.75, aspect: 16 / 9 });
  const zoomedOut = computeVillageCameraPose({ playerPos: { x: 0, y: 0, z: 0 }, zoom: 1.5, aspect: 16 / 9 });
  assert.ok(zoomedIn.distance < pose.distance);
  assert.ok(zoomedOut.distance > pose.distance);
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
