// 3D JRPG battle arena: forest grass clearing, gradient sky dome, warm afternoon light,
// ~25 deg side camera, preloaded reusable VRM hero with createHeroAnimator, and 3D monsters.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { getMonster } from '../../data/monsters.js';
import {
  buildSlimeMesh,
  buildTree,
  createNameplate,
  makeToonMaterial,
  makeToonMesh,
} from '../world/actors.js';
import {
  ARENA_CONFIG,
  computeArenaCamera,
  createMonsterAnimController,
} from './arena-math.js';
import { createHeroAnimator } from './hero-animator.js';

const DEFAULT_HERO_VRM_URL = './assets/models/hero.vrm';
const OUTLINE_COLOR = 0x101626;
const FLASH_COLOR = new THREE.Color(0xffffff);

// Shared battle renderer & cached hero VRM so shaders stay compiled across battles
// and the app keeps at most 2 WebGL contexts (village + battle).
let sharedRenderer = null;
let sharedCanvas = null;
let heroPreloadPromise = null;
let preloadedHeroVrm = null;
let heroPreloadFailed = false;

function getOrCreateArenaRenderer() {
  if (sharedRenderer && sharedCanvas) {
    return sharedRenderer;
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'arena-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    sharedRenderer = null;
    sharedCanvas = null;
  });

  sharedCanvas = canvas;
  sharedRenderer = renderer;
  return renderer;
}

function addArenaLights(scene) {
  const { hemi: hCfg, sun: sCfg, fill: fCfg } = ARENA_CONFIG.lights;

  const hemi = new THREE.HemisphereLight(hCfg.skyColor, hCfg.groundColor, hCfg.intensity);
  hemi.position.set(0, 12, 0);

  const sun = new THREE.DirectionalLight(sCfg.color, sCfg.intensity);
  sun.position.set(sCfg.position.x, sCfg.position.y, sCfg.position.z);

  const fill = new THREE.DirectionalLight(fCfg.color, fCfg.intensity);
  fill.position.set(fCfg.position.x, fCfg.position.y, fCfg.position.z);

  scene.add(hemi, sun, fill);
  return { hemi, sun, fill };
}

function buildSkyDome() {
  const geo = new THREE.SphereGeometry(48, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#3a78c4') },
      uMidColor: { value: new THREE.Color('#87c4f2') },
      uHorizonColor: { value: new THREE.Color('#ffd6a5') },
      uSunColor: { value: new THREE.Color('#fff3cc') },
      uSunDir: { value: new THREE.Vector3(0.6, 0.36, -0.7).normalize() },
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
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.32, h));
        col = mix(col, uTopColor, smoothstep(0.28, 0.92, h));
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 14.0) * 0.32;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function buildClearingEnvironment() {
  const group = new THREE.Group();

  // Outer forest floor
  const outerFloor = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_CONFIG.outerFloorRadius, 32),
    makeToonMaterial('#3a6d43'),
  );
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.02;
  group.add(outerFloor);

  // Sunlit circular grass clearing
  const clearing = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_CONFIG.clearingRadius, 40),
    makeToonMaterial('#5ea95b'),
  );
  clearing.rotation.x = -Math.PI / 2;
  clearing.position.y = 0;
  group.add(clearing);

  // Subtle center battle ground patch
  const centerPatch = new THREE.Mesh(
    new THREE.CircleGeometry(3.45, 32),
    makeToonMaterial('#7eb865'),
  );
  centerPatch.rotation.x = -Math.PI / 2;
  centerPatch.position.y = 0.008;
  group.add(centerPatch);

  // Perimeter trees reused from Starting Village
  for (const [tx, tz, sc] of ARENA_CONFIG.trees) {
    group.add(buildTree(tx, tz, sc));
  }

  // Low-poly accent stones around clearing edge
  const rockCoords = [
    [-5.8, -4.6, 0.55],
    [5.6, -5.2, 0.65],
    [-6.6, 1.4, 0.45],
    [6.4, 0.8, 0.5],
  ];
  for (const [rx, rz, rs] of rockCoords) {
    const rock = makeToonMesh(new THREE.DodecahedronGeometry(rs, 0), '#8c959f');
    rock.position.set(rx, rs * 0.45, rz);
    rock.scale.set(1.2, 0.75, 1.0);
    rock.rotation.y = rx * 0.7;
    group.add(rock);
  }

  return group;
}

function buildPlaceholderBlock({ width, height, depth, bodyColor, accentColor, label, crown = false }) {
  const group = new THREE.Group();
  const outlineMaterial = new THREE.MeshBasicMaterial({
    color: OUTLINE_COLOR,
    side: THREE.BackSide,
  });

  const body = makeToonMesh(
    new THREE.BoxGeometry(width, height, depth),
    bodyColor,
    { outlineMaterial },
  );
  body.position.y = height / 2;
  group.add(body);

  const band = makeToonMesh(
    new THREE.BoxGeometry(width * 1.04, height * 0.14, depth * 1.04),
    accentColor,
    { outline: false, emissive: accentColor, emissiveIntensity: 0.35 },
  );
  band.position.y = height * 0.62;
  group.add(band);

  if (crown) {
    const gem = makeToonMesh(
      new THREE.OctahedronGeometry(0.32, 0),
      '#f5b942',
      { outlineMaterial, emissive: '#b45309', emissiveIntensity: 0.35 },
    );
    gem.position.y = height + 0.42;
    group.add(gem);
  }

  const { sprite, texture } = createNameplate(label, accentColor);
  sprite.scale.set(2.4, 0.54, 1);
  sprite.position.set(0, height + (crown ? 1.05 : 0.65), 0);
  group.add(sprite);

  return { group, extraTextures: [texture] };
}

function buildMonsterVisual(monsterId) {
  const def = getMonster(monsterId);
  const label = def?.name || String(monsterId || '魔物');
  const root = new THREE.Group();
  let extraTextures = [];

  if (monsterId === 'slime') {
    const slime = buildSlimeMesh('#38bdf8', { ownOutline: true });
    slime.scale.setScalar(ARENA_CONFIG.monster.slimeScale);
    root.add(slime);
  } else if (monsterId === 'golem') {
    const built = buildPlaceholderBlock({
      width: 1.05,
      height: ARENA_CONFIG.monster.golemHeight,
      depth: 0.95,
      bodyColor: '#64748b',
      accentColor: '#f59e0b',
      label,
      crown: false,
    });
    root.add(built.group);
    extraTextures = built.extraTextures;
  } else if (monsterId === 'boss1') {
    const built = buildPlaceholderBlock({
      width: 1.18,
      height: ARENA_CONFIG.monster.bossHeight,
      depth: 1.0,
      bodyColor: '#3b1d5a',
      accentColor: '#a78bfa',
      label,
      crown: true,
    });
    root.add(built.group);
    extraTextures = built.extraTextures;
  } else {
    const built = buildPlaceholderBlock({
      width: 1.1,
      height: 1.5,
      depth: 1.0,
      bodyColor: '#475569',
      accentColor: '#38bdf8',
      label,
      crown: false,
    });
    root.add(built.group);
    extraTextures = built.extraTextures;
  }

  // Collect owned materials so monsterAnim can fade opacity & flash safely
  const matRecords = [];
  const seenMats = new Set();
  root.traverse((obj) => {
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (seenMats.has(mat)) continue;
      seenMats.add(mat);
      matRecords.push({
        mat,
        baseTransparent: Boolean(mat.transparent),
        baseOpacity: typeof mat.opacity === 'number' ? mat.opacity : 1,
        baseEmissive: mat.emissive ? mat.emissive.clone() : null,
        baseEmissiveIntensity: typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 0,
      });
    }
  });

  return { root, matRecords, extraTextures };
}

function disposeObjectSubtree(root, extraTextures = []) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set();

  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        // Never dispose the village's shared toon gradient map or shared outline material
        if (m && m.side === THREE.BackSide && m.isMeshBasicMaterial && !obj.userData?.ownedOutline) {
          // Outline materials created by buildTree use village's sharedOutlineMat
          continue;
        }
        materials.add(m);
      }
    }
  });

  for (const geo of geometries) {
    geo.dispose();
  }
  for (const mat of materials) {
    if (mat && typeof mat.dispose === 'function') {
      mat.dispose();
    }
  }
  for (const tex of extraTextures) {
    tex?.dispose();
  }
}

/**
 * Preload hero.vrm once (when entering the village) and warm-compile its shaders
 * on the reusable battle WebGLRenderer. Never throws; returns null on failure.
 */
export function preloadHeroVrm(url = DEFAULT_HERO_VRM_URL) {
  if (preloadedHeroVrm) {
    return Promise.resolve(preloadedHeroVrm);
  }
  if (heroPreloadPromise) {
    return heroPreloadPromise;
  }

  heroPreloadPromise = new Promise((resolve) => {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    loader.load(
      url,
      (gltf) => {
        const vrm = gltf && gltf.userData && gltf.userData.vrm;
        if (!vrm) {
          heroPreloadFailed = true;
          heroPreloadPromise = null;
          resolve(null);
          return;
        }

        VRMUtils.rotateVRM0(vrm);
        vrm.scene.traverse((obj) => {
          if (obj.isMesh) {
            obj.frustumCulled = false;
          }
        });

        // Warm-compile shaders on the battle WebGL context so first battle opens without stutter
        try {
          const renderer = getOrCreateArenaRenderer();
          const warmupScene = new THREE.Scene();
          addArenaLights(warmupScene);
          warmupScene.add(vrm.scene);
          const camSpec = computeArenaCamera(ARENA_CONFIG);
          const warmupCam = new THREE.PerspectiveCamera(camSpec.fov, 16 / 9, camSpec.near, camSpec.far);
          warmupCam.position.set(camSpec.position.x, camSpec.position.y, camSpec.position.z);
          warmupCam.lookAt(camSpec.target.x, camSpec.target.y, camSpec.target.z);
          renderer.compile(warmupScene, warmupCam);
          warmupScene.remove(vrm.scene);
        } catch {
          // If WebGL warmup fails here, createArena will report/fallback cleanly later.
        }

        preloadedHeroVrm = vrm;
        heroPreloadFailed = false;
        resolve(vrm);
      },
      undefined,
      () => {
        heroPreloadFailed = true;
        heroPreloadPromise = null;
        resolve(null);
      },
    );
  });

  return heroPreloadPromise;
}

export function getPreloadedHeroVrm() {
  return preloadedHeroVrm;
}

export function isHeroVrmFailed() {
  return heroPreloadFailed;
}

function createNoopAnimator() {
  return {
    play: () => Promise.resolve({ name: 'idle', interrupted: false }),
    update: () => {},
    get current() {
      return 'idle';
    },
  };
}

/**
 * Mount the 3D battle arena inside `container`.
 * Returns { setMonster(id), animator, monsterAnim(name), dispose() }.
 */
export function createArena(container, { heroVrm = null } = {}) {
  if (!container) {
    throw new Error('Arena container is required');
  }

  const renderer = getOrCreateArenaRenderer();
  const canvas = renderer.domElement;

  container.textContent = '';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#87c4f2');
  scene.fog = new THREE.Fog('#e9c89f', 15, 40);

  const camSpec = computeArenaCamera(ARENA_CONFIG);
  const initialW = Math.max(container.clientWidth || 780, 1);
  const initialH = Math.max(container.clientHeight || Math.round((initialW * 9) / 16), 1);

  const camera = new THREE.PerspectiveCamera(
    camSpec.fov,
    initialW / initialH,
    camSpec.near,
    camSpec.far,
  );
  camera.position.set(camSpec.position.x, camSpec.position.y, camSpec.position.z);
  camera.lookAt(camSpec.target.x, camSpec.target.y, camSpec.target.z);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(initialW, initialH, false);

  addArenaLights(scene);
  const skyDome = buildSkyDome();
  const environment = buildClearingEnvironment();
  scene.add(skyDome, environment);

  // Hero anchor on the left facing right
  const heroAnchor = new THREE.Group();
  heroAnchor.position.set(ARENA_CONFIG.hero.x, ARENA_CONFIG.hero.y, ARENA_CONFIG.hero.z);
  heroAnchor.rotation.y = ARENA_CONFIG.hero.facingY;
  scene.add(heroAnchor);

  let animator = createNoopAnimator();
  if (heroVrm && heroVrm.scene) {
    if (heroVrm.scene.parent) {
      heroVrm.scene.parent.remove(heroVrm.scene);
    }
    heroVrm.scene.position.set(0, 0, 0);
    heroAnchor.add(heroVrm.scene);
    animator = createHeroAnimator(heroVrm);
    heroVrm.update(0);
  }

  // Monster anchor on the right facing left
  const monsterAnchor = new THREE.Group();
  monsterAnchor.position.set(
    ARENA_CONFIG.monster.x,
    ARENA_CONFIG.monster.y,
    ARENA_CONFIG.monster.z,
  );
  monsterAnchor.rotation.y = ARENA_CONFIG.monster.facingY;
  scene.add(monsterAnchor);

  const monsterAnimCtrl = createMonsterAnimController('slime');
  let activeMonster = null; // { id, root, matRecords, extraTextures }

  function clearActiveMonster() {
    if (!activeMonster) return;
    monsterAnchor.remove(activeMonster.root);
    disposeObjectSubtree(activeMonster.root, activeMonster.extraTextures);
    for (const rec of activeMonster.matRecords) {
      if (rec.mat && typeof rec.mat.dispose === 'function') {
        rec.mat.dispose();
      }
    }
    activeMonster = null;
  }

  function applyMonsterSample(sample) {
    if (!activeMonster || !sample) return;
    const { root, matRecords } = activeMonster;

    // Offsets are in arena world X/Y/Z; anchor is rotated around Y so move anchor position cleanly
    monsterAnchor.position.set(
      ARENA_CONFIG.monster.x + sample.offsetX,
      ARENA_CONFIG.monster.y + sample.offsetY,
      ARENA_CONFIG.monster.z + sample.offsetZ,
    );
    monsterAnchor.rotation.y = ARENA_CONFIG.monster.facingY + sample.rotY;
    root.rotation.z = sample.rotZ;
    root.scale.set(sample.scaleX, sample.scaleY, sample.scaleZ);
    root.visible = sample.opacity > 0.01;

    for (const rec of matRecords) {
      const targetOpacity = rec.baseOpacity * sample.opacity;
      if (sample.opacity < 0.999) {
        rec.mat.transparent = true;
        rec.mat.opacity = targetOpacity;
      } else {
        rec.mat.transparent = rec.baseTransparent;
        rec.mat.opacity = rec.baseOpacity;
      }
      if (rec.baseEmissive && rec.mat.emissive) {
        if (sample.flash > 0.01) {
          rec.mat.emissive.copy(rec.baseEmissive).lerp(FLASH_COLOR, sample.flash);
          rec.mat.emissiveIntensity = Math.max(rec.baseEmissiveIntensity, sample.flash * 0.9);
        } else {
          rec.mat.emissive.copy(rec.baseEmissive);
          rec.mat.emissiveIntensity = rec.baseEmissiveIntensity;
        }
      }
    }
  }

  function setMonster(monsterId) {
    if (disposed) return;
    clearActiveMonster();
    monsterAnimCtrl.setMonsterId(monsterId);
    const built = buildMonsterVisual(monsterId);
    activeMonster = { id: monsterId, ...built };
    monsterAnchor.add(built.root);
    applyMonsterSample(monsterAnimCtrl.update(0));
  }

  function monsterAnim(name) {
    if (disposed) {
      return Promise.resolve({ name, interrupted: true });
    }
    return monsterAnimCtrl.play(name);
  }

  // Responsive sizing via ResizeObserver + window fallback
  function syncSize() {
    if (disposed) return;
    const w = Math.max(container.clientWidth || 0, 1);
    const h = Math.max(container.clientHeight || 0, 1);
    if (w <= 1 || h <= 1) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
  }

  let resizeObserver = null;
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(container);
  }
  window.addEventListener('resize', syncSize);

  // Compile arena shaders once before starting rAF
  renderer.compile(scene, camera);

  let disposed = false;
  let rafId = null;
  let lastFrameAt = performance.now();

  function renderFrame(now) {
    if (disposed) return;
    rafId = window.requestAnimationFrame(renderFrame);

    const rawDelta = Math.max(0, (now - lastFrameAt) / 1000);
    lastFrameAt = now;
    const delta = Math.min(rawDelta, 0.1);

    // Hero animator MUST update before vrm.update(delta)
    animator.update(delta);
    if (heroVrm) {
      heroVrm.update(delta);
    }

    if (activeMonster) {
      applyMonsterSample(monsterAnimCtrl.update(delta));
    }

    renderer.render(scene, camera);
  }

  // Render first frame synchronously so stage never flashes empty
  renderer.render(scene, camera);
  rafId = window.requestAnimationFrame(renderFrame);

  function dispose() {
    if (disposed) return;
    disposed = true;

    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    window.removeEventListener('resize', syncSize);

    monsterAnimCtrl.reset();
    clearActiveMonster();

    // Detach VRM scene WITHOUT disposing it so it can be reused in the next battle
    if (heroVrm && heroVrm.scene && heroVrm.scene.parent === heroAnchor) {
      heroAnchor.remove(heroVrm.scene);
    }

    scene.remove(skyDome, environment);
    skyDome.geometry.dispose();
    skyDome.material.dispose();
    disposeObjectSubtree(environment);

    if (canvas.parentElement === container) {
      container.removeChild(canvas);
    }
  }

  return {
    setMonster,
    animator,
    monsterAnim,
    dispose,
  };
}
