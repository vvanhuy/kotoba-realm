import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VILLAGE_SHADOW_CONFIG,
  resolveAtmosphereProfile,
  sampleBloomHaloPulse,
} from '../js/world/world-math.js';

test('VILLAGE_SHADOW_CONFIG uses a small shadow map (<= 512) and resolveAtmosphereProfile adapts to reducedMotion and lowFps', () => {
  assert.ok(VILLAGE_SHADOW_CONFIG.mapSize <= 512 && VILLAGE_SHADOW_CONFIG.mapSize >= 256);

  const normal = resolveAtmosphereProfile({ reducedMotion: false, lowFps: false });
  assert.equal(normal.shadowsEnabled, true);
  assert.equal(normal.bloomPulseEnabled, true);
  assert.equal(normal.motesEnabled, true);
  assert.ok(normal.motesCount > 40);

  // Reduced motion disables animated effects (motes, bloom pulse)
  const rm = resolveAtmosphereProfile({ reducedMotion: true, lowFps: false });
  assert.equal(rm.bloomPulseEnabled, false);
  assert.equal(rm.motesEnabled, false);
  assert.equal(rm.motesCount, 0);

  // Low FPS (<50) automatically drops shadows & trims particles to recover frame rate
  const low = resolveAtmosphereProfile({ reducedMotion: false, lowFps: true });
  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.bloomPulseEnabled, false);
  assert.ok(low.motesCount < normal.motesCount);
});

test('sampleBloomHaloPulse gently pulses scale/opacity and freezes under reducedMotion', () => {
  const staticSample = sampleBloomHaloPulse(1.2, { baseScale: 1.5, baseOpacity: 0.6, reducedMotion: true });
  assert.equal(staticSample.scale, 1.5);
  assert.equal(staticSample.opacity, 0.6);

  const a = sampleBloomHaloPulse(0.2, { baseScale: 1.5, baseOpacity: 0.6, reducedMotion: false });
  const b = sampleBloomHaloPulse(1.1, { baseScale: 1.5, baseOpacity: 0.6, reducedMotion: false });
  assert.notEqual(a.scale, b.scale);
  assert.ok(a.opacity > 0.3 && a.opacity <= 0.95);
});
