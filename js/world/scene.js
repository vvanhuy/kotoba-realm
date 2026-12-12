// 3D world controller for Starting Village (起始之村):
// Render-on-demand Three.js r160 loop, 3/4 follow camera, tap-to-move, rank-gated spawns, and pauseWorld/resumeWorld.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { t } from '../core/i18n.js';
import { rankOf } from '../core/progression.js';
import { toast } from '../core/ui.js';
import { buildHeroWeapon, getPreloadedHeroVrm, preloadHeroVrm } from '../three-d/arena.js';
import { createPerfMeter } from '../three-d/arena-math.js';
import { slimeVariantForZone } from '../three-d/slime-math.js';
import { GAIT, blendTowards, chooseLocomotionSpeed, smoothAngle, wrapAngle } from '../three-d/gait.js';
import {
  createBossGate,
  createDailyGate,
  createEnglishSignposts,
  createMonsterSpawns,
  createPlayerActor,
  createStrollingVillagers,
  createVillageEnvironment,
  createVillageNpcs,
  setInteractHighlight,
} from './actors.js';
import { attachWorldInput } from './input.js';
import {
  VILLAGE_CAMERA_CONFIG,
  VILLAGE_SHADOW_CONFIG,
  clampCameraZoom,
  computeVillageCameraPose,
  hasNpcQuest,
  resolveAtmosphereProfile,
  sampleBloomHaloPulse,
  sampleVillageSlimeHop,
  stepCameraLerp,
} from './world-math.js';

const RANK_ORDER = { F: 0, E: 1, D: 2, C: 3, B: 4 };
const WORLD_BOUNDS = { minX: -14.8, maxX: 14.8, minZ: -14.8, maxZ: 10.6 };
const PLAYER_SPEED = GAIT.runSpeed; // fastest ground speed (units per second)
const PLAYER_RADIUS = 0.55;
const VILLAGE_MOTE_COUNT = 84; // Subtle daytime soft-dot motes (<= 300 cap)
const VILLAGE_CLOUD_SPAN = 96;

const interactListeners = new Set();
const signHoverListeners = new Set();

let runtime = null;

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function applyShadowFlags(root, { cast = false, receive = false } = {}) {
  if (!root) return;
  root.traverse((obj) => {
    if (!obj.isMesh || obj.userData?.isOutline) return;
    if (obj.material && obj.material.visible === false) return;
    if (cast && !obj.userData?.skipShadow) obj.castShadow = true;
    if (receive) obj.receiveShadow = true;
  });
}

function buildDistantMountains() {
  const group = new THREE.Group();
  group.name = 'kr-horizon-mountains';

  const farMat = new THREE.MeshBasicMaterial({ color: '#6b8ab8', fog: true });
  const midMat = new THREE.MeshBasicMaterial({ color: '#4f739e', fog: true });
  const capMat = new THREE.MeshBasicMaterial({ color: '#eef4ff', fog: true });
  const coneGeo = new THREE.ConeGeometry(1, 1, 5);

  const peaks = [
    // Northern & side skyline ring framed cleanly inside the upper sky band (15-25% top viewport)
    { x: -46, z: -46, r: 15, h: 12.5, far: true, snow: true },
    { x: -24, z: -54, r: 17, h: 15.0, far: true, snow: true },
    { x: 0, z: -58, r: 19, h: 16.5, far: true, snow: true },
    { x: 25, z: -53, r: 16, h: 14.5, far: true, snow: true },
    { x: 47, z: -44, r: 15, h: 12.0, far: true, snow: true },
    { x: -34, z: -38, r: 12, h: 9.5, far: false, snow: false },
    { x: -12, z: -42, r: 13, h: 10.5, far: false, snow: false },
    { x: 14, z: -41, r: 13, h: 10.2, far: false, snow: false },
    { x: 36, z: -36, r: 12, h: 9.2, far: false, snow: false },
    { x: -50, z: -14, r: 14, h: 11.0, far: true, snow: false },
    { x: 50, z: -12, r: 14, h: 11.0, far: true, snow: false },
  ];

  const farGeos = [];
  const midGeos = [];
  const capGeos = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const sc = new THREE.Vector3();

  for (const p of peaks) {
    const rotY = p.x * 0.13;
    euler.set(0, rotY, 0);
    quat.setFromEuler(euler);

    const g = coneGeo.clone();
    pos.set(p.x, p.h / 2 - 0.5, p.z);
    sc.set(p.r, p.h, p.r * 0.85);
    mat4.compose(pos, quat, sc);
    g.applyMatrix4(mat4);
    (p.far ? farGeos : midGeos).push(g);

    if (p.snow) {
      const cap = coneGeo.clone();
      pos.set(p.x, p.h * 0.84 - 0.5, p.z);
      sc.set(p.r * 0.32, p.h * 0.32, p.r * 0.28);
      mat4.compose(pos, quat, sc);
      cap.applyMatrix4(mat4);
      capGeos.push(cap);
    }
  }
  coneGeo.dispose();

  const mergedGeos = [];
  const addMerged = (list, material) => {
    if (list.length === 0) return;
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) return;
    mergedGeos.push(merged);
    const mesh = new THREE.Mesh(merged, material);
    mesh.raycast = () => {};
    group.add(mesh);
  };
  addMerged(farGeos, farMat);
  addMerged(midGeos, midMat);
  addMerged(capGeos, capMat);

  return { group, geos: mergedGeos, mats: [farMat, midMat, capMat] };
}

function buildVillageSkyDome() {
  const geo = new THREE.SphereGeometry(96, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#2f72c4') },
      uMidColor: { value: new THREE.Color('#7ec4f6') },
      uHorizonColor: { value: new THREE.Color('#ffe0b5') },
      uSunColor: { value: new THREE.Color('#fff5d6') },
      uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
        col = mix(col, uTopColor, smoothstep(0.3, 0.9, h));
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 16.0) * 0.34;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.raycast = () => {};
  return { mesh, geo, mat };
}

function buildVillageClouds() {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(1, 10, 8);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfffaf2,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
  });

  const specs = [
    { x: -30, y: 12.8, z: -42, s: 2.3, speed: 0.42 },
    { x: -10, y: 14.5, z: -48, s: 2.7, speed: 0.35 },
    { x: 16, y: 13.2, z: -44, s: 2.2, speed: 0.48 },
    { x: 36, y: 15.0, z: -40, s: 2.5, speed: 0.38 },
    { x: -22, y: 11.8, z: -34, s: 1.9, speed: 0.52 },
    { x: 5, y: 13.8, z: -38, s: 2.2, speed: 0.44 },
    { x: 28, y: 12.6, z: -32, s: 2.0, speed: 0.46 },
  ];

  // Merge 4 sphere puffs into 1 shared cloud geometry (28 draw calls -> 7)
  const puffs = [
    [0, 0, 0, 1.45, 0.65, 1.0],
    [-1.1, -0.1, 0.2, 1.05, 0.55, 0.85],
    [1.15, -0.08, -0.15, 1.1, 0.58, 0.9],
    [0.2, 0.32, 0.1, 0.95, 0.55, 0.8],
  ];
  const puffGeos = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  for (const [px, py, pz, sx, sy, sz] of puffs) {
    const g = geo.clone();
    pos.set(px, py, pz);
    sc.set(sx, sy, sz);
    mat4.compose(pos, quat, sc);
    g.applyMatrix4(mat4);
    puffGeos.push(g);
  }
  geo.dispose();
  const mergedCloudGeo = mergeGeometries(puffGeos, false);
  for (const g of puffGeos) g.dispose();

  const items = specs.map((spec) => {
    const cloud = new THREE.Mesh(mergedCloudGeo, mat);
    cloud.position.set(spec.x, spec.y, spec.z);
    cloud.scale.setScalar(spec.s);
    cloud.raycast = () => {};
    group.add(cloud);
    return { node: cloud, speed: spec.speed };
  });

  return { group, items, geo: mergedCloudGeo, mat };
}

function createSoftMoteTexture(size = 64) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.68, 'rgba(255, 255, 255, 0.16)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildVillageMotes(count = VILLAGE_MOTE_COUNT) {
  const safeCount = Math.min(300, Math.max(0, Math.floor(count)));
  const positions = new Float32Array(safeCount * 3);
  const colors = new Float32Array(safeCount * 3);
  const baseY = new Float32Array(safeCount);
  const phases = new Float32Array(safeCount);

  const teal = new THREE.Color('#2ec4b6');
  const gold = new THREE.Color('#fde047');

  for (let i = 0; i < safeCount; i += 1) {
    // Deterministic pseudo-random spread so startup looks balanced without jitter
    const h1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
    const r1 = h1 - Math.floor(h1);
    const h2 = Math.sin(i * 78.233 + 4.56) * 43758.5453;
    const r2 = h2 - Math.floor(h2);
    const h3 = Math.sin(i * 39.425 + 7.89) * 43758.5453;
    const r3 = h3 - Math.floor(h3);

    positions[i * 3] = (r1 - 0.5) * 32;
    const y = 0.6 + r2 * 5.8;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = -14.5 + r3 * 25.5;
    baseY[i] = y;
    phases[i] = r1 * Math.PI * 2;

    const c = i % 2 === 0 ? teal : gold;
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setDrawRange(0, safeCount);

  const map = createSoftMoteTexture(64);
  const mat = new THREE.PointsMaterial({
    size: 0.15,
    map,
    alphaTest: 0.01,
    vertexColors: true,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.raycast = () => {};
  return { points, geo, mat, map, positions, baseY, phases, totalCount: safeCount, activeCount: safeCount };
}

function clampToWorld(pos, colliders) {
  pos.x = Math.min(WORLD_BOUNDS.maxX, Math.max(WORLD_BOUNDS.minX, pos.x));
  pos.z = Math.min(WORLD_BOUNDS.maxZ, Math.max(WORLD_BOUNDS.minZ, pos.z));
  pos.y = 0;

  for (const col of colliders) {
    const dx = pos.x - col.x;
    const dz = pos.z - col.z;
    const minDist = col.r + PLAYER_RADIUS;
    const dist = Math.hypot(dx, dz);
    if (dist < minDist) {
      const nx = dist > 0.0001 ? dx / dist : 0;
      const nz = dist > 0.0001 ? dz / dist : 1;
      pos.x = col.x + nx * minDist;
      pos.z = col.z + nz * minDist;
    }
  }
  return pos;
}

function emitInteract(payload) {
  for (const cb of interactListeners) {
    try {
      cb(payload);
    } catch {
      // Prevent listener errors from breaking world controls.
    }
  }
}

function applyRankVisibility(rt, profile) {
  const rank = rankOf(profile?.xp || 0, profile?.bossesDefeated || []);
  const rankIdx = RANK_ORDER[rank] ?? 0;

  for (const spawn of rt.monsters) {
    const minIdx = RANK_ORDER[spawn.minRank] ?? 0;
    spawn.group.visible = rankIdx >= minIdx;
  }

  const gateUnlocked = rankIdx >= RANK_ORDER.D;
  rt.bossGate.setUnlocked(gateUnlocked);

  for (const npc of rt.npcs) {
    npc.setHasQuest?.(hasNpcQuest(npc.id, profile));
  }
}

function syncCamera(rt, immediate = false, dt = 0.016) {
  const aspect = rt.camera.aspect || 16 / 9;
  const pose = computeVillageCameraPose({
    playerPos: rt.player.group.position,
    zoom: rt.cameraZoom,
    aspect,
  });

  if (Math.abs(rt.camera.fov - pose.fov) > 0.05) {
    rt.camera.fov = pose.fov;
    rt.camera.updateProjectionMatrix();
  }

  if (immediate) {
    rt.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    rt.cameraLookAt.set(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
  } else {
    const nextPos = stepCameraLerp(rt.camera.position, pose.position, dt);
    const nextLook = stepCameraLerp(rt.cameraLookAt, pose.lookAt, dt);
    rt.camera.position.set(nextPos.x, nextPos.y, nextPos.z);
    rt.cameraLookAt.set(nextLook.x, nextLook.y, nextLook.z);
  }
  rt.camera.lookAt(rt.cameraLookAt);
  return pose;
}

function cancelScheduledFrame(rt) {
  if (rt && rt.rafId !== null) {
    cancelAnimationFrame(rt.rafId);
    rt.rafId = null;
  }
}

function clearResumeInputTimer(rt) {
  if (rt && rt.resumeInputTimer !== null) {
    clearTimeout(rt.resumeInputTimer);
    rt.resumeInputTimer = null;
  }
}

function scheduleFrame(rt) {
  if (!rt || rt.paused || rt.disposed || rt.rafId !== null) return;
  rt.lastFrameAt = performance.now();
  rt.rafId = requestAnimationFrame((now) => tick(rt, now));
}

function tick(rt, now) {
  rt.rafId = null;
  if (rt.paused || rt.disposed) return;

  const dt = Math.min(0.05, Math.max(0.001, (now - rt.lastFrameAt) / 1000));
  rt.lastFrameAt = now;

  let stillActive = false;

  // Player movement
  let turnRate = 0;
  if (rt.moveTarget) {
    const pos = rt.player.group.position;
    const dx = rt.moveTarget.x - pos.x;
    const dz = rt.moveTarget.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (rt.speedTargetRef !== rt.moveTarget) {
      // New destination: walk when close, run when farther than 4 m
      rt.speedTargetRef = rt.moveTarget;
      rt.locoTargetSpeed = chooseLocomotionSpeed(dist);
    }
    const stopRadius = rt.pendingInteract
      ? rt.pendingInteract.kind === 'gate'
        ? 3.1
        : 2.15
      : 0.14;

    if (dist <= stopRadius) {
      if (!rt.pendingInteract) {
        pos.x = rt.moveTarget.x;
        pos.z = rt.moveTarget.z;
      } else {
        // Face the interacted object
        rt.player.group.rotation.y = Math.atan2(dx, dz);
      }
      rt.moveTarget = null;
      rt.player.animateWalk(0, false);

      if (rt.pendingInteract) {
        const triggered = rt.pendingInteract;
        rt.pendingInteract = null;
        rt.renderer.render(rt.scene, rt.camera);
        emitInteract(triggered);
        return;
      }
    } else {
      const prevX = pos.x;
      const prevZ = pos.z;
      rt.moveSpeedCur = blendTowards(rt.moveSpeedCur || 0, rt.locoTargetSpeed || GAIT.walkSpeed, dt, GAIT.blendSec);
      const step = Math.min(dist, Math.max(0.4, rt.moveSpeedCur) * dt);
      pos.x += (dx / dist) * step;
      pos.z += (dz / dist) * step;
      clampToWorld(pos, rt.env.colliders);

      const moved = Math.hypot(pos.x - prevX, pos.z - prevZ);
      if (moved < step * 0.25) {
        // Slide tangentially around circular obstacle instead of stalling.
        pos.x = prevX + (-dz / dist) * step * 0.85;
        pos.z = prevZ + (dx / dist) * step * 0.85;
        clampToWorld(pos, rt.env.colliders);
        rt.stuckTime += dt;
        if (rt.stuckTime > 0.65) {
          rt.moveTarget = null;
          rt.pendingInteract = null;
          rt.stuckTime = 0;
          rt.player.animateWalk(0, false);
        } else {
          stillActive = true;
        }
      } else {
        rt.stuckTime = 0;
        stillActive = true;
      }

      const prevYaw = rt.player.group.rotation.y;
      rt.player.group.rotation.y = smoothAngle(prevYaw, Math.atan2(dx, dz), dt, 16);
      turnRate = wrapAngle(rt.player.group.rotation.y - prevYaw) / Math.max(dt, 0.001);
      rt.walkPhase += dt * 11;
      rt.player.animateWalk(rt.walkPhase, Boolean(rt.moveTarget));
    }
  }

  // Update procedural VRM idle breathing / walk stride & weapon floating
  if (!rt.moveTarget) {
    rt.moveSpeedCur = 0;
    rt.speedTargetRef = null;
  }
  rt.player.update?.(dt, {
    moving: Boolean(rt.moveTarget),
    speed: rt.locoTargetSpeed || GAIT.walkSpeed,
    turnRate,
    reducedMotion: !rt.ambientEnabled,
  });

  // Camera follow settle check (smooth exponential lerp)
  const camPose = syncCamera(rt, false, dt);
  const camDistErr = Math.hypot(
    rt.camera.position.x - camPose.position.x,
    rt.camera.position.y - camPose.position.y,
    rt.camera.position.z - camPose.position.z,
  );
  if (camDistErr > 0.025) {
    stillActive = true;
  }

  // Tap ring fade animation
  if (rt.tapMarkerTimer > 0) {
    rt.tapMarkerTimer = Math.max(0, rt.tapMarkerTimer - dt);
    const ratio = rt.tapMarkerTimer / 0.55;
    rt.env.tapMarker.visible = ratio > 0;
    rt.env.tapMarkerMat.opacity = ratio * 0.85;
    const scale = 1 + (1 - ratio) * 0.55;
    rt.env.tapMarker.scale.setScalar(scale);
    if (rt.tapMarkerTimer > 0) {
      stillActive = true;
    }
  }

  // Ambient Genshin-style sky clouds & floating teal-gold magic motes (disabled on reduced-motion)
  if (rt.ambientEnabled) {
    rt.ambientElapsed += dt;
    if (rt.clouds && rt.clouds.group.visible) {
      for (const c of rt.clouds.items) {
        c.node.position.x += c.speed * dt;
        if (c.node.position.x > VILLAGE_CLOUD_SPAN / 2) {
          c.node.position.x = -VILLAGE_CLOUD_SPAN / 2;
        }
      }
    }
    if (rt.motes && rt.motes.points.visible && rt.motes.activeCount > 0) {
      const posAttr = rt.motes.geo.getAttribute('position');
      const arr = posAttr.array;
      const n = rt.motes.activeCount;
      const t = rt.ambientElapsed;
      for (let i = 0; i < n; i += 1) {
        const ph = rt.motes.phases[i];
        arr[i * 3 + 1] = rt.motes.baseY[i] + Math.sin(t * 0.9 + ph) * 0.35;
        arr[i * 3] += Math.cos(t * 0.45 + ph) * 0.0025;
      }
      posAttr.needsUpdate = true;
    }
    rt.env.updateLivingPlaza?.(rt.ambientElapsed, dt, { reducedMotion: false });
    // Gentle additive bloom halo breathing on lanterns, fountain crystal, and gates
    if (Array.isArray(rt.bloomHalos)) {
      for (let i = 0; i < rt.bloomHalos.length; i += 1) {
        const h = rt.bloomHalos[i];
        if (!h?.sprite || !h.sprite.visible) continue;
        const s = sampleBloomHaloPulse(rt.ambientElapsed, {
          baseScale: h.baseScale,
          baseOpacity: h.baseOpacity,
          reducedMotion: false,
          phase: i * 1.1,
        });
        h.sprite.scale.set(s.scale, s.scale, 1);
        if (h.sprite.material) h.sprite.material.opacity = s.opacity;
      }
    }
    // NPCs breathe, wave & turn toward hero when nearby; strolling villagers walk around plaza
    for (const npc of rt.npcs) {
      npc.update?.(dt, rt.ambientElapsed, rt.player.group.position, { reducedMotion: false });
    }
    rt.strollers?.update?.(rt.ambientElapsed, {
      reducedMotion: false,
      heroPos: rt.player.group.position,
    });
    // Village slimes hop rhythmically in place
    for (let i = 0; i < rt.monsters.length; i += 1) {
      const m = rt.monsters[i];
      if (m.slimeRig && m.group.visible) {
        m.slimeRig.update('idle', 0, rt.ambientElapsed + i * 0.9, dt);
      }
    }
    stillActive = true;
  }

  // Adaptive FPS benchmark before/after ambient FX (logs 'village fps'; trims FX if drop > 20%)
  if (rt.fpsProbe && rt.fpsProbe.stage !== 'done') {
    const p = rt.fpsProbe;
    p.frames += 1;
    p.elapsed += dt;
    if (p.stage === 'before' && p.frames >= 20) {
      p.beforeFps = p.elapsed > 0 ? p.frames / p.elapsed : 60;
      console.log(`village fps: before=${p.beforeFps.toFixed(1)}`);
      p.stage = 'after';
      p.frames = 0;
      p.elapsed = 0;
      if (rt.clouds) rt.clouds.group.visible = true;
      if (rt.motes) rt.motes.points.visible = true;
    } else if (p.stage === 'after' && p.frames >= 35) {
      p.afterFps = p.elapsed > 0 ? p.frames / p.elapsed : 60;
      const dropRatio = p.beforeFps > 0 ? (p.beforeFps - p.afterFps) / p.beforeFps : 0;
      console.log(
        `village fps: before=${p.beforeFps.toFixed(1)} after=${p.afterFps.toFixed(1)} drop=${(dropRatio * 100).toFixed(1)}%`,
      );
      if (dropRatio > 0.2) {
        if (rt.motes) {
          rt.motes.activeCount = Math.floor(rt.motes.totalCount * 0.4);
          rt.motes.geo.setDrawRange(0, rt.motes.activeCount);
        }
        if (rt.clouds) {
          rt.clouds.group.visible = false;
        }
        console.log(
          `village fps: trimmed motes=${rt.motes ? rt.motes.activeCount : 0} clouds=off`,
        );
      }
      p.stage = 'done';
    }
  }

  rt.renderer.render(rt.scene, rt.camera);
  if (rt.perfMeter) {
    rt.perfMeter.sample(dt);
  }

  if (stillActive && !rt.paused && !rt.disposed) {
    scheduleFrame(rt);
  }
}

export function initWorld(canvas, profile) {
  if (runtime) {
    disposeWorld();
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'default',
    });
  } catch {
    toast(t('app.webglError'));
    return null;
  }

  const reducedMotion = prefersReducedMotion();
  const atmo = resolveAtmosphereProfile({ reducedMotion, lowFps: false });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = atmo.shadowsEnabled;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7ec4f6');
  // Warm sunlit horizon fog matching gradient sky dome & distant mountains
  scene.fog = new THREE.Fog('#f0d8b8', 36, 92);

  const width = canvas.clientWidth || window.innerWidth || 800;
  const height = canvas.clientHeight || window.innerHeight || 600;
  const camera = new THREE.PerspectiveCamera(VILLAGE_CAMERA_CONFIG.fovLandscape, width / height, 0.4, 165);
  renderer.setSize(width, height, false);

  // Warm golden-hour afternoon 3-light rig + compact 512px soft shadows for hero/NPC/houses
  const hemi = new THREE.HemisphereLight(0xfff1d6, 0x4c7c4e, 0.94);
  const sun = new THREE.DirectionalLight(0xffd9a0, 1.32);
  sun.position.set(15, 13, 10);
  sun.castShadow = atmo.shadowsEnabled;
  sun.shadow.mapSize.set(VILLAGE_SHADOW_CONFIG.mapSize, VILLAGE_SHADOW_CONFIG.mapSize);
  sun.shadow.bias = VILLAGE_SHADOW_CONFIG.bias;
  sun.shadow.radius = VILLAGE_SHADOW_CONFIG.radius;
  const sb = VILLAGE_SHADOW_CONFIG.bounds;
  sun.shadow.camera.left = -sb;
  sun.shadow.camera.right = sb;
  sun.shadow.camera.top = sb;
  sun.shadow.camera.bottom = -sb;
  sun.shadow.camera.near = VILLAGE_SHADOW_CONFIG.near;
  sun.shadow.camera.far = VILLAGE_SHADOW_CONFIG.far;
  const fill = new THREE.DirectionalLight(0xfff7eb, 0.56);
  fill.position.set(4, 8, 16);
  scene.add(hemi, sun, fill);

  const skyDome = buildVillageSkyDome();
  scene.add(skyDome.mesh);

  const mountains = buildDistantMountains();
  scene.add(mountains.group);

  const clouds = buildVillageClouds();
  const motes = atmo.motesEnabled ? buildVillageMotes(atmo.motesCount) : null;
  // Start hidden during the 20-frame baseline FPS probe (visible immediately if reduced-motion for static clouds)
  clouds.group.visible = reducedMotion;
  scene.add(clouds.group);
  if (motes) {
    motes.points.visible = false;
    scene.add(motes.points);
  }

  const env = createVillageEnvironment();
  scene.add(env.group);
  // Ground & plaza receive shadows; merged static meshes and instanced props configure shadows directly
  applyShadowFlags(env.ground, { receive: true });
  applyShadowFlags(env.plaza, { receive: true });
  for (const caster of env.shadowCasters || []) {
    applyShadowFlags(caster, { cast: true, receive: true });
  }

  const player = createPlayerActor(profile, { buildWeaponFn: buildHeroWeapon });
  player.group.position.set(0, 0, 3.6);
  player.group.rotation.y = Math.PI;
  applyShadowFlags(player.group, { cast: true });
  scene.add(player.group);

  // Mount preloaded hero.vrm immediately if ready, or hot-swap once preload finishes (fallback: chibi stays visible)
  const cachedHeroVrm = getPreloadedHeroVrm();
  if (cachedHeroVrm) {
    player.attachVrm(cachedHeroVrm, profile?.job);
  } else {
    preloadHeroVrm().then((loadedVrm) => {
      if (!loadedVrm || !runtime || runtime.disposed || runtime !== rt) return;
      if (!rt.paused) {
        rt.player.attachVrm(loadedVrm, rt.profileJob);
        rt.renderer.render(rt.scene, rt.camera);
        if (rt.ambientEnabled) scheduleFrame(rt);
      }
    });
  }

  const npcs = createVillageNpcs();
  for (const npc of npcs) {
    applyShadowFlags(npc.group, { cast: true });
    scene.add(npc.group);
  }

  const strollers = createStrollingVillagers();
  applyShadowFlags(strollers.group, { cast: true });
  scene.add(strollers.group);

  const monsters = createMonsterSpawns();
  for (const m of monsters) {
    scene.add(m.group);
  }

  const bossGate = createBossGate();
  scene.add(bossGate.group);

  const dailyGate = createDailyGate();
  scene.add(dailyGate.group);

  const signposts = createEnglishSignposts();
  for (const sp of signposts) {
    scene.add(sp.group);
  }

  const bloomHalos = [
    ...(env.bloomHalos || []),
    ...(bossGate.bloomHalo ? [bossGate.bloomHalo] : []),
    ...(dailyGate.bloomHalo ? [dailyGate.bloomHalo] : []),
  ];

  const rt = {
    canvas,
    renderer,
    scene,
    camera,
    sunLight: sun,
    fillLight: fill,
    bloomHalos,
    maxPixelRatio: 1.5,
    env,
    skyDome,
    mountains,
    clouds,
    motes,
    cameraZoom: 1,
    cameraLookAt: new THREE.Vector3(0, VILLAGE_CAMERA_CONFIG.lookY, 3.6 + VILLAGE_CAMERA_CONFIG.lookAheadZ),
    ambientEnabled: !reducedMotion,
    ambientElapsed: 0,
    fpsProbe: reducedMotion ? null : { stage: 'before', frames: 0, elapsed: 0, beforeFps: 0, afterFps: 0 },
    perfMeter: null,
    player,
    profileJob: profile?.job || 'swordsman',
    npcs,
    strollers,
    hoveredRoot: null,
    monsters,
    bossGate,
    dailyGate,
    signposts,
    moveTarget: null,
    pendingInteract: null,
    walkPhase: 0,
    stuckTime: 0,
    tapMarkerTimer: 0,
    paused: false,
    disposed: false,
    rafId: null,
    resumeInputTimer: null,
    lastFrameAt: performance.now(),
    input: null,
    onResize: null,
  };

  applyRankVisibility(rt, profile);
  syncCamera(rt, true);

  rt.input = attachWorldInput(canvas, {
    camera,
    ground: env.ground,
    getInteractables: () => [
      ...npcs.map((n) => n.group),
      ...monsters.map((m) => m.group),
      ...signposts.map((s) => s.group),
      ...strollers.villagers.map((v) => v.rig.root),
      bossGate.group,
      dailyGate.group,
    ],
    getHoverables: () => [
      ...signposts.map((s) => s.group),
      ...strollers.villagers.map((v) => v.rig.root),
    ],
    onHoverSign(sign, clientX, clientY) {
      for (const cb of signHoverListeners) {
        try {
          cb(sign, clientX, clientY);
        } catch {
          // Ignore hover listener errors
        }
      }
    },
    onHoverInteract(nextRoot) {
      if (rt.hoveredRoot && rt.hoveredRoot !== nextRoot) {
        setInteractHighlight(rt.hoveredRoot, false);
      }
      rt.hoveredRoot = nextRoot || null;
      if (rt.hoveredRoot) {
        setInteractHighlight(rt.hoveredRoot, true);
      }
      if (!rt.paused) {
        rt.renderer.render(rt.scene, rt.camera);
      }
    },
    onWheelZoom(deltaY) {
      if (rt.paused) return;
      const step = deltaY > 0 ? VILLAGE_CAMERA_CONFIG.zoomWheelStep : -VILLAGE_CAMERA_CONFIG.zoomWheelStep;
      rt.cameraZoom = clampCameraZoom(rt.cameraZoom + step);
      scheduleFrame(rt);
    },
    onGroundTap(point) {
      if (rt.paused) return;
      const target = clampToWorld(point.clone(), env.colliders);
      rt.pendingInteract = null;
      rt.moveTarget = target;
      rt.stuckTime = 0;
      rt.env.tapMarker.position.set(target.x, 0.045, target.z);
      rt.env.tapMarker.visible = true;
      rt.tapMarkerTimer = 0.55;
      scheduleFrame(rt);
    },
    onInteractTap(interact, targetPos) {
      if (rt.paused) return;
      if (interact.kind === 'sign') {
        emitInteract(interact);
        return;
      }
      rt.stuckTime = 0;
      const dist = rt.player.group.position.distanceTo(targetPos);
      const immediateRadius = interact.kind === 'gate' ? 3.2 : 2.25;
      if (dist <= immediateRadius) {
        rt.moveTarget = null;
        rt.pendingInteract = null;
        rt.player.animateWalk(0, false);
        const dx = targetPos.x - rt.player.group.position.x;
        const dz = targetPos.z - rt.player.group.position.z;
        rt.player.group.rotation.y = Math.atan2(dx, dz);
        rt.renderer.render(rt.scene, rt.camera);
        emitInteract(interact);
        return;
      }
      rt.pendingInteract = interact;
      rt.moveTarget = targetPos.clone();
      rt.env.tapMarker.position.set(targetPos.x, 0.045, targetPos.z);
      rt.env.tapMarker.visible = true;
      rt.tapMarkerTimer = 0.55;
      scheduleFrame(rt);
    },
  });

  rt.perfMeter = createPerfMeter({
    label: 'village',
    windowSec: 10,
    lowFpsThreshold: 50,
    onReport(report) {
      const calls = rt.renderer.info?.render?.calls ?? 0;
      const pr = rt.renderer.getPixelRatio();
      console.log(
        `perf ${report.label}: avgFps=${report.avgFps.toFixed(1)} window=${report.windowSec}s drawCalls=${calls} pixelRatio=${pr.toFixed(2)}`,
      );
    },
    onLowFps(report) {
      rt.maxPixelRatio = 1.0;
      rt.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, rt.maxPixelRatio));
      if (rt.sunLight) rt.sunLight.castShadow = false;
      rt.renderer.shadowMap.enabled = false;
      if (rt.fillLight) rt.fillLight.visible = false;
      if (rt.motes) {
        rt.motes.activeCount = Math.floor(rt.motes.totalCount * 0.35);
        rt.motes.geo.setDrawRange(0, rt.motes.activeCount);
      }
      if (rt.clouds) rt.clouds.group.visible = false;
      if (rt.env?.wildlife?.group) rt.env.wildlife.group.visible = false;
      if (rt.strollers?.group) rt.strollers.group.visible = false;
      if (rt.env?.dropletInst) {
        rt.env.dropletInst.count = 8;
      }
      console.log(
        `perf ${report.label}: lowFps=${report.avgFps.toFixed(1)} (<50) -> shadows=off, pixelRatio<=1.0, fillLight=off, wildlife=off, strollers=off, motes=${rt.motes ? rt.motes.activeCount : 0}`,
      );
    },
  });

  rt.onResize = () => {
    if (rt.disposed) return;
    const nextW = window.innerWidth || canvas.clientWidth || 800;
    const nextH = window.innerHeight || canvas.clientHeight || 600;
    rt.camera.aspect = nextW / nextH;
    syncCamera(rt, true);
    rt.camera.updateProjectionMatrix();
    rt.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, rt.maxPixelRatio));
    rt.renderer.setSize(nextW, nextH, false);
    if (!rt.paused) {
      rt.renderer.render(rt.scene, rt.camera);
    }
  };
  window.addEventListener('resize', rt.onResize);

  runtime = rt;
  // Render initial frame; start gentle ambient loop only when reduced-motion is off
  rt.renderer.render(rt.scene, rt.camera);
  if (rt.ambientEnabled) {
    scheduleFrame(rt);
  }

  return {
    pauseWorld,
    resumeWorld,
    updateWorldProfile,
    disposeWorld,
  };
}

export function pauseWorld() {
  if (!runtime || runtime.disposed) return;
  clearResumeInputTimer(runtime);
  runtime.paused = true;
  runtime.moveTarget = null;
  runtime.pendingInteract = null;
  runtime.player.animateWalk(0, false);
  runtime.input?.setEnabled(false);
  cancelScheduledFrame(runtime);
}

export function resumeWorld() {
  if (!runtime || runtime.disposed) return;
  const rt = runtime;
  clearResumeInputTimer(rt);
  rt.paused = false;
  rt.player.ensureVrmAttached?.(getPreloadedHeroVrm());
  rt.input?.setEnabled(false);
  rt.renderer.render(rt.scene, rt.camera);
  if (rt.ambientEnabled) {
    scheduleFrame(rt);
  }
  // Delay re-enabling canvas input briefly so double-clicks closing overlays do not bleed into the 3D world.
  rt.resumeInputTimer = setTimeout(() => {
    rt.resumeInputTimer = null;
    if (!rt.paused && !rt.disposed) {
      rt.input?.setEnabled(true);
    }
  }, 300);
}

export function isWorldPaused() {
  return runtime ? runtime.paused : true;
}

export function updateWorldProfile(profile) {
  if (!runtime || runtime.disposed) return;
  if (profile?.job) runtime.profileJob = profile.job;
  runtime.player.updateAppearance(profile);
  applyRankVisibility(runtime, profile);
  if (!runtime.paused) {
    runtime.renderer.render(runtime.scene, runtime.camera);
  }
}

export function refreshWorldLabels() {
  if (!runtime || runtime.disposed) return;
  for (const npc of runtime.npcs) {
    npc.refreshLabel?.();
  }
  for (const m of runtime.monsters) {
    m.refreshLabel?.();
  }
  runtime.bossGate?.refreshLabel?.();
  runtime.dailyGate?.refreshLabel?.();
  if (!runtime.paused) {
    runtime.renderer.render(runtime.scene, runtime.camera);
  }
}

export function setWorldZoneTheme(zone) {
  if (!runtime || runtime.disposed || !zone?.worldTheme) return;
  const theme = zone.worldTheme;
  if (runtime.skyDome?.mat?.uniforms) {
    runtime.skyDome.mat.uniforms.uTopColor.value.set(theme.skyTop);
    runtime.skyDome.mat.uniforms.uMidColor.value.set(theme.skyMid);
    runtime.skyDome.mat.uniforms.uHorizonColor.value.set(theme.skyHorizon);
  }
  if (runtime.scene.background) {
    runtime.scene.background.set(theme.skyMid);
  }
  if (runtime.scene.fog) {
    runtime.scene.fog.color.set(theme.fogColor);
  }
  if (zone.id) {
    const variant = slimeVariantForZone(zone.id);
    for (const m of runtime.monsters || []) m.slimeRig?.setVariant(variant);
  }
  if (runtime.env?.ground?.material?.color && theme.groundColor) {
    runtime.env.ground.material.color.set(theme.groundColor);
  }
  if (!runtime.paused) {
    runtime.renderer.render(runtime.scene, runtime.camera);
  }
}

export function onInteract(cb) {
  if (typeof cb !== 'function') return () => {};
  interactListeners.add(cb);
  return () => {
    interactListeners.delete(cb);
  };
}

export function getVillagePerfStats() {
  if (!runtime || runtime.disposed) return null;
  return {
    lastReport: runtime.perfMeter?.lastReport || null,
    drawCalls: runtime.renderer?.info?.render?.calls ?? 0,
    triangles: runtime.renderer?.info?.render?.triangles ?? 0,
    shadowsEnabled: Boolean(runtime.renderer?.shadowMap?.enabled),
    heroVrmActive: Boolean(runtime.player?.hasVrm?.()),
    cameraZoom: runtime.cameraZoom,
    motesActive: runtime.motes ? runtime.motes.activeCount : 0,
    ambientEnabled: Boolean(runtime.ambientEnabled),
  };
}

export function setVillageZoom(zoom) {
  if (!runtime || runtime.disposed) return null;
  runtime.cameraZoom = clampCameraZoom(zoom);
  syncCamera(runtime, true);
  if (!runtime.paused) {
    runtime.renderer.render(runtime.scene, runtime.camera);
  }
  return runtime.cameraZoom;
}

export function onSignHover(cb) {
  if (typeof cb !== 'function') return () => {};
  signHoverListeners.add(cb);
  return () => {
    signHoverListeners.delete(cb);
  };
}

export function disposeWorld() {
  if (!runtime) return;
  const rt = runtime;
  runtime = null;
  rt.disposed = true;
  clearResumeInputTimer(rt);
  cancelScheduledFrame(rt);
  rt.player?.detachVrm?.();
  rt.input?.dispose();
  if (rt.onResize) {
    window.removeEventListener('resize', rt.onResize);
  }
  if (rt.skyDome) {
    rt.scene.remove(rt.skyDome.mesh);
    rt.skyDome.geo.dispose();
    rt.skyDome.mat.dispose();
  }
  if (rt.mountains) {
    rt.scene.remove(rt.mountains.group);
    for (const g of rt.mountains.geos || []) g.dispose();
    for (const m of rt.mountains.mats) m.dispose();
  }
  if (rt.clouds) {
    rt.scene.remove(rt.clouds.group);
    rt.clouds.geo.dispose();
    rt.clouds.mat.dispose();
  }
  if (rt.motes) {
    rt.scene.remove(rt.motes.points);
    rt.motes.geo.dispose();
    rt.motes.mat.dispose();
    rt.motes.map?.dispose();
  }
  rt.renderer.dispose();
}
