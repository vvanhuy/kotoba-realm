// 3D world controller for Starting Village (起始之村):
// Render-on-demand Three.js r160 loop, 3/4 follow camera, tap-to-move, rank-gated spawns, and pauseWorld/resumeWorld.

import * as THREE from 'three';
import { rankOf } from '../core/progression.js';
import { toast } from '../core/ui.js';
import {
  createBossGate,
  createMonsterSpawns,
  createPlayerActor,
  createVillageEnvironment,
  createVillageNpcs,
} from './actors.js';
import { attachWorldInput } from './input.js';

const TEXT = {
  webglError: '無法啟動 3D 畫面，請確認瀏覽器支援 WebGL',
};

const RANK_ORDER = { F: 0, E: 1, D: 2, C: 3, B: 4 };
const WORLD_BOUNDS = { minX: -14.8, maxX: 14.8, minZ: -14.8, maxZ: 10.6 };
const PLAYER_SPEED = 6.2; // units per second
const PLAYER_RADIUS = 0.55;
const CAMERA_OFFSET = new THREE.Vector3(0, 10.4, 11.0);
const CAMERA_LOOK_OFFSET = new THREE.Vector3(0, 0.9, -0.4);

const interactListeners = new Set();

let runtime = null;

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
}

function syncCamera(rt, immediate = false) {
  const desiredPos = rt.player.group.position.clone().add(CAMERA_OFFSET);
  if (immediate) {
    rt.camera.position.copy(desiredPos);
  } else {
    rt.camera.position.lerp(desiredPos, 0.16);
  }
  const lookTarget = rt.player.group.position.clone().add(CAMERA_LOOK_OFFSET);
  rt.camera.lookAt(lookTarget);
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
  if (rt.moveTarget) {
    const pos = rt.player.group.position;
    const dx = rt.moveTarget.x - pos.x;
    const dz = rt.moveTarget.z - pos.z;
    const dist = Math.hypot(dx, dz);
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
      const step = Math.min(dist, PLAYER_SPEED * dt);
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

      rt.player.group.rotation.y = Math.atan2(dx, dz);
      rt.walkPhase += dt * 11;
      rt.player.animateWalk(rt.walkPhase, Boolean(rt.moveTarget));
    }
  }

  // Camera follow settle check
  const desiredCam = rt.player.group.position.clone().add(CAMERA_OFFSET);
  if (rt.camera.position.distanceTo(desiredCam) > 0.03) {
    syncCamera(rt, false);
    stillActive = true;
  } else {
    syncCamera(rt, true);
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

  rt.renderer.render(rt.scene, rt.camera);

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
    toast(TEXT.webglError);
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7bc6f7');
  scene.fog = new THREE.Fog('#9bd4f8', 24, 52);

  const width = canvas.clientWidth || window.innerWidth || 800;
  const height = canvas.clientHeight || window.innerHeight || 600;
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 110);
  renderer.setSize(width, height, false);

  // Soft anime daylight (no shadow maps)
  const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x3b6b4c, 0.92);
  const sun = new THREE.DirectionalLight(0xfff7e6, 0.95);
  sun.position.set(12, 18, 10);
  scene.add(hemi, sun);

  const env = createVillageEnvironment();
  scene.add(env.group);

  const player = createPlayerActor(profile);
  player.group.position.set(0, 0, 3.6);
  player.group.rotation.y = Math.PI;
  scene.add(player.group);

  const npcs = createVillageNpcs();
  for (const npc of npcs) {
    scene.add(npc.group);
  }

  const monsters = createMonsterSpawns();
  for (const m of monsters) {
    scene.add(m.group);
  }

  const bossGate = createBossGate();
  scene.add(bossGate.group);

  const rt = {
    canvas,
    renderer,
    scene,
    camera,
    env,
    player,
    npcs,
    monsters,
    bossGate,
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
      bossGate.group,
    ],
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

  rt.onResize = () => {
    if (rt.disposed) return;
    const nextW = window.innerWidth || canvas.clientWidth || 800;
    const nextH = window.innerHeight || canvas.clientHeight || 600;
    rt.camera.aspect = nextW / nextH;
    rt.camera.updateProjectionMatrix();
    rt.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    rt.renderer.setSize(nextW, nextH, false);
    if (!rt.paused) {
      rt.renderer.render(rt.scene, rt.camera);
    }
  };
  window.addEventListener('resize', rt.onResize);

  runtime = rt;
  // Render initial static frame (no perpetual loop while idle)
  rt.renderer.render(rt.scene, rt.camera);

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
  rt.input?.setEnabled(false);
  rt.renderer.render(rt.scene, rt.camera);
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
  runtime.player.updateAppearance(profile);
  applyRankVisibility(runtime, profile);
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

export function disposeWorld() {
  if (!runtime) return;
  const rt = runtime;
  runtime = null;
  rt.disposed = true;
  clearResumeInputTimer(rt);
  cancelScheduledFrame(rt);
  rt.input?.dispose();
  if (rt.onResize) {
    window.removeEventListener('resize', rt.onResize);
  }
  rt.renderer.dispose();
}
