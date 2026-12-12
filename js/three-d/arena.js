// 3D JRPG battle arena: forest grass clearing, gradient sky dome, warm afternoon light,
// ~25 deg side camera, preloaded reusable VRM hero with createHeroAnimator, and 3D monsters.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { getMonster } from '../../data/monsters.js';
import {
  DEFAULT_MODEL_ENTRIES,
  createLoadingProgressTracker,
} from '../core/loader-progress.js';
import {
  buildSlimeMesh,
  buildTree,
  createNameplate,
  makeToonMaterial,
  makeToonMesh,
} from '../world/actors.js';
import {
  ARENA_CONFIG,
  ARENA_FX_CONFIG,
  ARENA_GROUND_PROPS,
  BOW_ARROW_REST_OFFSET,
  GREATSWORD_SPEC,
  computeArenaCamera,
  computeHandCloseupCamera,
  computeSafeModelScale,
  createMonsterAnimController,
  createPerfMeter,
  getHandGripFingerPose,
  getWeaponGrip,
  isArenaPropClear,
  isBowArrowVisible,
  ndcToContainerPx,
  resolveJobId,
  resolveMonsterClipName,
  resolveWeaponId,
  sampleBookPageFlip,
  sampleCameraShake,
  sampleConvergingLetter,
  sampleDodgeRing,
  sampleFloatingBookOffset,
  sampleGolemParts,
  sampleHealParticle,
  sampleProjectileArc,
  sampleStraightArrow,
  sampleSwordRuneGlow,
} from './arena-math.js';
import { createHeroAnimator, selectAttackAnimationForJob } from './hero-animator.js';
import { createSlimeRig, randomSlimeLetter } from './slime-rig.js';
import { slimeVariantForMonster } from './slime-math.js';

const DEFAULT_HERO_VRM_URL = './assets/models/hero.vrm';
const DEFAULT_BOSS_GLB_URL = './assets/models/monsters/boss1.glb';
const DEFAULT_SLIME_GLB_URL = './assets/models/monsters/slime.glb';
const OUTLINE_COLOR = 0x101626;
const FLASH_COLOR = new THREE.Color(0xffffff);
const BOSS_PURPLE_TINT = new THREE.Color('#5a2a7a');
const BOSS_EYE_EMISSIVE = new THREE.Color('#a78bfa');
const SLIME_BLUE_TINT = new THREE.Color('#38bdf8');
const GOLEM_RUNE_COLOR = '#2ec4b6';

// Shared battle renderer & cached hero/monster models so shaders stay compiled across battles
// and the app keeps at most 2 WebGL contexts (village + battle).
let sharedRenderer = null;
let sharedCanvas = null;
let heroPreloadPromise = null;
let preloadedHeroVrm = null;
let heroPreloadFailed = false;
const preloadedMonsterGlbs = new Map();
const monsterGlbPromises = new Map();
const monsterGlbFailed = new Set();
const modelProgressTracker = createLoadingProgressTracker(DEFAULT_MODEL_ENTRIES);
const modelProgressListeners = new Set();

function notifyModelProgress() {
  const snap = modelProgressTracker.getSnapshot();
  for (const fn of Array.from(modelProgressListeners)) {
    try {
      fn(snap);
    } catch {
      // Ignore subscriber errors so loader never stalls
    }
  }
  return snap;
}

export function subscribeModelLoadProgress(fn) {
  if (typeof fn !== 'function') return () => {};
  modelProgressListeners.add(fn);
  try {
    fn(modelProgressTracker.getSnapshot());
  } catch {
    // Ignore initial callback error
  }
  return () => {
    modelProgressListeners.delete(fn);
  };
}

export function getModelLoadSnapshot() {
  return modelProgressTracker.getSnapshot();
}

export function areBattleModelsSettled() {
  return modelProgressTracker.getSnapshot().isComplete;
}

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

function buildSkyDome(theme = null) {
  const geo = new THREE.SphereGeometry(48, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(theme?.skyTop || '#3a78c4') },
      uMidColor: { value: new THREE.Color(theme?.skyMid || '#87c4f2') },
      uHorizonColor: { value: new THREE.Color(theme?.skyHorizon || '#ffd6a5') },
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

function buildClearingEnvironment(theme = null) {
  const group = new THREE.Group();
  const propStyle = theme?.propStyle || 'village';

  // Outer forest/zone floor
  const outerFloor = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_CONFIG.outerFloorRadius, 32),
    makeToonMaterial(theme?.outerFloor || '#3a6d43'),
  );
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.02;
  group.add(outerFloor);

  // Sunlit circular clearing
  const clearing = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_CONFIG.clearingRadius, 40),
    makeToonMaterial(theme?.clearing || '#5ea95b'),
  );
  clearing.rotation.x = -Math.PI / 2;
  clearing.position.y = 0;
  group.add(clearing);

  // Subtle center battle ground patch
  const centerPatch = new THREE.Mesh(
    new THREE.CircleGeometry(3.45, 32),
    makeToonMaterial(theme?.centerPatch || '#7eb865'),
  );
  centerPatch.rotation.x = -Math.PI / 2;
  centerPatch.position.y = 0.008;
  group.add(centerPatch);

  // Perimeter props vary by zone theme (trees in village, market lantern stalls in market, rune pillars in library)
  for (const [tx, tz, sc] of ARENA_CONFIG.trees) {
    if (propStyle === 'market') {
      const post = new THREE.Group();
      post.position.set(tx, 0, tz);
      post.scale.setScalar(sc);
      const pole = makeToonMesh(new THREE.CylinderGeometry(0.14, 0.18, 2.7, 8), '#7c4a2d');
      pole.position.y = 1.35;
      const canopy = makeToonMesh(new THREE.ConeGeometry(1.15, 0.72, 4), '#c2410c');
      canopy.position.y = 2.85;
      canopy.rotation.y = Math.PI / 4;
      const lantern = makeToonMesh(new THREE.OctahedronGeometry(0.24, 0), '#fde047', {
        emissive: '#f59e0b',
        emissiveIntensity: 0.7,
      });
      lantern.position.set(0.55, 2.2, 0);
      post.add(pole, canopy, lantern);
      group.add(post);
    } else if (propStyle === 'library') {
      const pillar = new THREE.Group();
      pillar.position.set(tx, 0, tz);
      pillar.scale.setScalar(sc);
      const col = makeToonMesh(new THREE.BoxGeometry(0.9, 3.6, 0.9), '#312e81');
      col.position.y = 1.8;
      const rune = makeToonMesh(new THREE.OctahedronGeometry(0.32, 0), '#2ec4b6', {
        emissive: '#2ec4b6',
        emissiveIntensity: 0.9,
      });
      rune.position.y = 4.05;
      pillar.add(col, rune);
      group.add(pillar);
    } else {
      group.add(buildTree(tx, tz, sc));
    }
  }

  // Low-poly accent stones around far right/back clearing edge ONLY
  // (Removed [-5.8, -4.6] which projected right beside hero's left foot from camera view)
  const rockCoords = [
    [5.6, -5.2, 0.65],
    [6.4, 0.8, 0.45],
  ];
  for (const [rx, rz, rs] of rockCoords) {
    const rock = makeToonMesh(new THREE.DodecahedronGeometry(rs, 0), '#8c959f');
    rock.position.set(rx, rs * 0.45, rz);
    rock.scale.set(1.2, 0.75, 1.0);
    rock.rotation.y = rx * 0.7;
    group.add(rock);
  }

  // Task 6 + Task 5 perf: Scatter low-poly grass tufts, wildflowers, and tiny pebbles,
  // merged per material via BufferGeometryUtils.mergeGeometries (72 draw calls -> 8 merged meshes).
  const grassMatA = makeToonMaterial('#4c9a4d');
  const grassMatB = makeToonMaterial('#68b85a');
  const stemMat = makeToonMaterial('#3f8a45');
  const pebbleMat = makeToonMaterial('#94a3b8');
  const grassBladeGeo = new THREE.ConeGeometry(0.055, 0.24, 4);
  const stemGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.16, 4);
  const petalGeo = new THREE.OctahedronGeometry(0.055, 0);
  const pebbleGeo = new THREE.DodecahedronGeometry(1, 0);

  const grassGeosA = [];
  const grassGeosB = [];
  const stemGeos = [];
  const pebbleGeos = [];
  const flowerGeosByColor = new Map();

  const parentObj = new THREE.Object3D();
  const childObj = new THREE.Object3D();
  const combinedMat = new THREE.Matrix4();

  const pushTransformed = (bucket, templateGeo) => {
    parentObj.updateMatrix();
    childObj.updateMatrix();
    combinedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
    const cloned = templateGeo.clone();
    cloned.applyMatrix4(combinedMat);
    bucket.push(cloned);
  };

  for (let i = 0; i < ARENA_GROUND_PROPS.length; i += 1) {
    const prop = ARENA_GROUND_PROPS[i];
    if (!isArenaPropClear(prop.x, prop.z)) continue;

    if (prop.kind === 'grass') {
      parentObj.position.set(prop.x, 0, prop.z);
      parentObj.rotation.set(0, prop.rot || 0, 0);
      parentObj.scale.set(1, 1, 1);
      const sc = prop.scale || 1;
      for (let b = 0; b < 3; b += 1) {
        const angle = (b / 3) * Math.PI * 2;
        childObj.position.set(Math.cos(angle) * 0.045 * sc, 0.1 * sc, Math.sin(angle) * 0.045 * sc);
        childObj.scale.set(sc, sc * (0.85 + b * 0.14), sc);
        childObj.rotation.set(0.12, 0, (b - 1) * 0.24);
        pushTransformed(b === 1 ? grassGeosB : grassGeosA, grassBladeGeo);
      }
    } else if (prop.kind === 'flower') {
      parentObj.position.set(prop.x, 0, prop.z);
      parentObj.rotation.set(0, prop.rot || 0, 0);
      parentObj.scale.set(1, 1, 1);
      const sc = prop.scale || 1;
      const col = prop.color || '#fef08a';
      if (!flowerGeosByColor.has(col)) flowerGeosByColor.set(col, []);
      const bloomBucket = flowerGeosByColor.get(col);
      for (let f = 0; f < 2; f += 1) {
        const ox = f === 0 ? -0.05 : 0.06;
        const oz = f === 0 ? 0.03 : -0.04;
        childObj.position.set(ox * sc, 0.08 * sc, oz * sc);
        childObj.rotation.set(0, 0, 0);
        childObj.scale.setScalar(sc);
        pushTransformed(stemGeos, stemGeo);

        childObj.position.set(ox * sc, 0.17 * sc, oz * sc);
        childObj.rotation.set(0, 0, 0);
        childObj.scale.set(sc * 1.15, sc * 0.65, sc * 1.15);
        pushTransformed(bloomBucket, petalGeo);
      }
    } else if (prop.kind === 'pebble') {
      const sc = Math.min(0.14, prop.scale || 0.12);
      parentObj.position.set(prop.x, sc * 0.38, prop.z);
      parentObj.rotation.set(0, prop.rot || 0, 0);
      parentObj.scale.set(sc * 1.25, sc * 0.55, sc);
      childObj.position.set(0, 0, 0);
      childObj.rotation.set(0, 0, 0);
      childObj.scale.set(1, 1, 1);
      pushTransformed(pebbleGeos, pebbleGeo);
    }
  }

  const addMerged = (geos, mat) => {
    if (geos.length === 0) return;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (merged) {
      group.add(new THREE.Mesh(merged, mat));
    }
  };

  addMerged(grassGeosA, grassMatA);
  addMerged(grassGeosB, grassMatB);
  addMerged(stemGeos, stemMat);
  for (const [col, geos] of flowerGeosByColor.entries()) {
    addMerged(geos, makeToonMaterial(col));
  }
  addMerged(pebbleGeos, pebbleMat);

  grassBladeGeo.dispose();
  stemGeo.dispose();
  petalGeo.dispose();
  pebbleGeo.dispose();

  return group;
}

function makeGrimoirePageTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e6fffb';
    ctx.fillRect(0, 0, 128, 192);
    ctx.strokeStyle = '#2ec4b6';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 112, 176);

    ctx.fillStyle = '#0f766e';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.textAlign = 'center';
    const lines = ['A B C D', 'W O R D', 'S P E L L', 'L I G H T', 'R U N E', 'K O T O B A'];
    lines.forEach((line, idx) => {
      ctx.fillText(line, 64, 38 + idx * 26);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBladeRuneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 512);
    // Engraved central teal channel + luminous English letters along the blade
    ctx.strokeStyle = 'rgba(46, 196, 182, 0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 24);
    ctx.lineTo(64, 488);
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = '#2ec4b6';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#5eead4';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = ['K', 'O', 'T', 'O', 'B', 'A', 'W', 'O', 'R', 'D'];
    chars.forEach((ch, i) => {
      ctx.fillText(ch, 64, 52 + i * 44);
    });
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildHeroWeapon(jobInput, forwardSign = 1) {
  const job = resolveJobId(jobInput);
  const grip = getWeaponGrip(job, forwardSign);
  const group = new THREE.Group();
  group.name = `kr-hero-weapon-${grip.weaponId}`;
  group.position.set(grip.position.x, grip.position.y, grip.position.z);
  group.rotation.set(grip.rotation.x, grip.rotation.y, grip.rotation.z);

  const tipMarker = new THREE.Object3D();
  tipMarker.name = 'kr-weapon-tip';
  const extraTextures = [];

  if (grip.weaponId === 'book') {
    // Open HORIZONTAL Kotoba Grimoire: spine at bottom along Z, two open glowing pages facing UP (+Y)
    // Tilted gently ~18 deg toward viewer by WEAPON_GRIPS.book.rotation so pages glow clearly to camera.
    const coverMat = makeToonMaterial('#1e2d45');
    const goldMat = makeToonMaterial('#d4a64a');
    const paperBlockMat = makeToonMaterial('#e2f5f3');
    const pageTex = makeGrimoirePageTexture();
    extraTextures.push(pageTex);

    const pageMat = new THREE.MeshStandardMaterial({
      color: '#ecfeff',
      map: pageTex,
      emissive: new THREE.Color('#2ec4b6'),
      emissiveMap: pageTex,
      emissiveIntensity: 0.78,
      roughness: 0.35,
      metalness: 0.05,
    });
    const flipPageMat = new THREE.MeshStandardMaterial({
      color: '#f0fdfa',
      map: pageTex,
      emissive: new THREE.Color('#2ec4b6'),
      emissiveMap: pageTex,
      emissiveIntensity: 0.9,
      side: THREE.DoubleSide,
      roughness: 0.3,
    });
    const sigilMat = new THREE.MeshStandardMaterial({
      color: '#2ec4b6',
      emissive: new THREE.Color('#2ec4b6'),
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.1,
    });

    const bookGroup = new THREE.Group();

    // Horizontal spine at the bottom running along Z
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.036, 0.285), goldMat);
    spine.position.set(0, 0, 0);
    bookGroup.add(spine);

    // Wide-open horizontal covers lying in XZ plane, lifted gently outward like a real open book
    const leftCover = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.02, 0.285), coverMat);
    leftCover.position.set(-0.105, 0.024, 0);
    leftCover.rotation.z = -0.22;
    bookGroup.add(leftCover);

    const rightCover = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.02, 0.285), coverMat);
    rightCover.position.set(0.105, 0.024, 0);
    rightCover.rotation.z = 0.22;
    bookGroup.add(rightCover);

    // Thick paper page blocks resting on top of each open cover
    const leftPages = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.026, 0.255), paperBlockMat);
    leftPages.position.set(-0.095, 0.044, 0);
    leftPages.rotation.z = -0.20;
    bookGroup.add(leftPages);

    const rightPages = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.026, 0.255), paperBlockMat);
    rightPages.position.set(0.095, 0.044, 0);
    rightPages.rotation.z = 0.20;
    bookGroup.add(rightPages);

    // Upward-facing (+Y normal) glowing teal rune/letter page surfaces on both open pages
    const leftSurface = new THREE.Mesh(new THREE.PlaneGeometry(0.174, 0.245), pageMat);
    leftSurface.rotation.x = -Math.PI / 2;
    leftSurface.position.set(0, 0.015, 0);
    leftPages.add(leftSurface);

    const rightSurface = new THREE.Mesh(new THREE.PlaneGeometry(0.174, 0.245), pageMat);
    rightSurface.rotation.x = -Math.PI / 2;
    rightSurface.position.set(0, 0.015, 0);
    rightPages.add(rightSurface);

    // 3 hinged flipping pages pivoted along the bottom Z spine (flip around Z axis from right page to left page)
    const flipPages = [];
    for (let i = 0; i < 3; i += 1) {
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.048 + i * 0.004, 0);
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.24), flipPageMat);
      leaf.rotation.x = -Math.PI / 2;
      leaf.position.set(0.085, 0, 0);
      pivot.add(leaf);
      pivot.rotation.z = 0.24 + i * 0.1;
      bookGroup.add(pivot);
      flipPages.push(pivot);
    }

    // Floating teal rune crystal & horizontal halo hovering ABOVE the open pages
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), sigilMat);
    crystal.position.set(0, 0.17, 0);
    bookGroup.add(crystal);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.01, 8, 22),
      new THREE.MeshBasicMaterial({ color: '#5eead4' }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 0.16, 0);
    bookGroup.add(halo);

    // Spell orb & rising converging letters gather directly ABOVE the open glowing pages
    tipMarker.position.set(0, 0.25, 0);
    bookGroup.add(tipMarker);
    group.add(bookGroup);
    return {
      group,
      tipMarker,
      animatedPart: crystal,
      flipPages,
      pageMat,
      extraTextures,
      grip,
    };
  }

  if (grip.weaponId === 'bow') {
    // Low-poly upright recurve bow centered on grip inside leftHand palm.
    // Arrow is HIDDEN at idle and only appears on the outer edge/shelf during cast/shoot.
    const woodMat = makeToonMaterial('#8a5a36');
    const goldMat = makeToonMaterial('#d4a64a');
    const stringMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
    const arrowMat = new THREE.MeshStandardMaterial({
      color: '#2ec4b6',
      emissive: new THREE.Color('#2ec4b6'),
      emissiveIntensity: 1.05,
      roughness: 0.25,
    });

    const bowGroup = new THREE.Group();

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 6), goldMat);
    bowGroup.add(handle);

    const upperLimb = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.018, 0.38, 6), woodMat);
    upperLimb.position.set(0, 0.24, -0.05);
    upperLimb.rotation.x = -0.34;
    bowGroup.add(upperLimb);

    const lowerLimb = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.013, 0.38, 6), woodMat);
    lowerLimb.position.set(0, -0.24, -0.05);
    lowerLimb.rotation.x = 0.34;
    bowGroup.add(lowerLimb);

    const upperTip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.08, 6), goldMat);
    upperTip.position.set(0, 0.43, -0.12);
    upperTip.rotation.x = -0.5;
    bowGroup.add(upperTip);

    const lowerTip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.08, 6), goldMat);
    lowerTip.position.set(0, -0.43, -0.12);
    lowerTip.rotation.x = Math.PI + 0.5;
    bowGroup.add(lowerTip);

    const bowString = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.84, 4), stringMat);
    bowString.position.set(0, 0, -0.13);
    bowGroup.add(bowString);

    // Nocked arrow positioned strictly on outer edge above curled fingers — HIDDEN at idle!
    const sideSign = forwardSign < 0 ? -1 : 1;
    const nockedArrow = new THREE.Group();
    nockedArrow.position.set(
      BOW_ARROW_REST_OFFSET.x * sideSign,
      BOW_ARROW_REST_OFFSET.y,
      BOW_ARROW_REST_OFFSET.z,
    );
    const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.56, 5), arrowMat);
    arrowShaft.rotation.x = Math.PI / 2;
    nockedArrow.add(arrowShaft);

    const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.095, 4), arrowMat);
    arrowHead.rotation.x = Math.PI / 2;
    arrowHead.position.set(0, 0, 0.3);
    nockedArrow.add(arrowHead);

    nockedArrow.visible = false; // Never visible when standing idle
    bowGroup.add(nockedArrow);

    tipMarker.position.set(
      BOW_ARROW_REST_OFFSET.x * sideSign,
      BOW_ARROW_REST_OFFSET.y,
      BOW_ARROW_REST_OFFSET.z + 0.34,
    );
    bowGroup.add(tipMarker);
    group.add(bowGroup);
    return {
      group,
      tipMarker,
      animatedPart: null,
      nockedArrow,
      nockedArrowBaseZ: BOW_ARROW_REST_OFFSET.z,
      bowString,
      extraTextures,
      grip,
    };
  }

  // Default: Swordsman (劍士) — Original Low-Poly Kotoba Greatsword (~1.1m dark steel blade #2b2f3a)
  const leatherMat = makeToonMaterial(GREATSWORD_SPEC.gripColor);
  const wrapMat = makeToonMaterial('#2d1b12');
  const guardMat = new THREE.MeshStandardMaterial({
    color: GREATSWORD_SPEC.guardColor,
    roughness: 0.32,
    metalness: 0.58,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: GREATSWORD_SPEC.bladeColor,
    emissive: new THREE.Color('#0f2c33'),
    emissiveIntensity: 0.18,
    roughness: 0.34,
    metalness: 0.62,
  });
  const bladeRuneTex = makeBladeRuneTexture();
  extraTextures.push(bladeRuneTex);
  const bladeRuneMat = new THREE.MeshStandardMaterial({
    color: GREATSWORD_SPEC.runeColor,
    map: bladeRuneTex,
    emissive: new THREE.Color(GREATSWORD_SPEC.runeColor),
    emissiveMap: bladeRuneTex,
    emissiveIntensity: 0.78,
    transparent: true,
    roughness: 0.2,
    metalness: 0.1,
    depthWrite: false,
  });
  const gemMat = new THREE.MeshStandardMaterial({
    color: GREATSWORD_SPEC.runeColor,
    emissive: new THREE.Color(GREATSWORD_SPEC.runeColor),
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });
  const critAuraMat = new THREE.MeshBasicMaterial({
    color: GREATSWORD_SPEC.runeColor,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const swordGroup = new THREE.Group();

  // Leather-wrapped handle centered at (0, 0, 0) inside curled right palm
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.22, 6), leatherMat);
  swordGroup.add(handle);
  for (const ry of [-0.07, -0.025, 0.02, 0.065]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0045, 5, 10), wrapMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = ry;
    swordGroup.add(band);
  }

  // Faceted bronze-gold pommel with teal crystal core
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), guardMat);
  pommel.position.set(0, -0.125, 0);
  swordGroup.add(pommel);
  const pommelGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.018, 0), gemMat);
  pommelGem.position.set(0, -0.15, 0);
  swordGroup.add(pommelGem);

  // Sculpted bronze-gold crossguard
  const guardCore = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.044, 0.056), guardMat);
  guardCore.position.set(0, 0.125, 0);
  swordGroup.add(guardCore);

  const guardWingL = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.09, 4), guardMat);
  guardWingL.position.set(-0.16, 0.14, 0);
  guardWingL.rotation.z = 1.25;
  swordGroup.add(guardWingL);

  const guardWingR = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.09, 4), guardMat);
  guardWingR.position.set(0.16, 0.14, 0);
  guardWingR.rotation.z = -1.25;
  swordGroup.add(guardWingR);

  const guardGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), gemMat);
  guardGem.position.set(0, 0.125, 0.03);
  swordGroup.add(guardGem);

  // Broad dark-steel greatsword blade (#2b2f3a), total blade length ~1.10m (0.90m body + 0.20m point)
  const bladeBodyLen = 0.9;
  const bladeTipLen = 0.2;
  const bladeBody = new THREE.Mesh(
    new THREE.BoxGeometry(GREATSWORD_SPEC.bladeWidthM, bladeBodyLen, 0.026),
    bladeMat,
  );
  bladeBody.position.set(0, 0.145 + bladeBodyLen / 2, 0);
  swordGroup.add(bladeBody);

  // Chamfered steel edge bevels for low-poly greatsword silhouette
  const bladeEdge = new THREE.Mesh(
    new THREE.BoxGeometry(GREATSWORD_SPEC.bladeWidthM + 0.024, bladeBodyLen - 0.02, 0.01),
    bladeMat,
  );
  bladeEdge.position.set(0, 0.145 + bladeBodyLen / 2, 0);
  swordGroup.add(bladeEdge);

  const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.096, bladeTipLen, 4), bladeMat);
  bladeTip.position.set(0, 0.145 + bladeBodyLen + bladeTipLen / 2, 0);
  bladeTip.rotation.y = Math.PI / 4;
  bladeTip.scale.set(1.0, 1.0, 0.24);
  swordGroup.add(bladeTip);

  // Engraved glowing teal English letters along BOTH sides of the dark-steel blade
  const runePlaneGeo = new THREE.PlaneGeometry(0.095, 0.8);
  const runeStripFront = new THREE.Mesh(runePlaneGeo, bladeRuneMat);
  runeStripFront.position.set(0, 0.16 + bladeBodyLen / 2, 0.0155);
  swordGroup.add(runeStripFront);

  const runeStripBack = new THREE.Mesh(runePlaneGeo, bladeRuneMat);
  runeStripBack.position.set(0, 0.16 + bladeBodyLen / 2, -0.0155);
  runeStripBack.rotation.y = Math.PI;
  swordGroup.add(runeStripBack);

  // Crit teal-gold aura shell (hidden at idle; flares on crit)
  const critAuraMesh = new THREE.Mesh(
    new THREE.BoxGeometry(GREATSWORD_SPEC.bladeWidthM + 0.07, bladeBodyLen + 0.16, 0.08),
    critAuraMat,
  );
  critAuraMesh.position.set(0, 0.18 + bladeBodyLen / 2, 0);
  critAuraMesh.visible = false;
  swordGroup.add(critAuraMesh);

  const baseMarker = new THREE.Object3D();
  baseMarker.name = 'kr-weapon-base';
  baseMarker.position.set(0, 0.18, 0);
  swordGroup.add(baseMarker);

  tipMarker.position.set(0, 0.145 + bladeBodyLen + bladeTipLen, 0);
  swordGroup.add(tipMarker);
  group.add(swordGroup);
  return {
    group,
    tipMarker,
    baseMarker,
    animatedPart: null,
    bladeRuneMat,
    critAuraMesh,
    critAuraMat,
    extraTextures,
    grip,
  };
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

function buildGolemMesh() {
  const root = new THREE.Group();
  const outlineMat = new THREE.MeshBasicMaterial({
    color: OUTLINE_COLOR,
    side: THREE.BackSide,
  });
  const runeMats = [];

  const addOutlined = (parent, geo, color, extra = {}) => {
    const mesh = makeToonMesh(geo, color, { outlineMaterial: outlineMat, ...extra });
    mesh.traverse((o) => {
      if (o.material === outlineMat) o.userData.ownedOutline = true;
    });
    parent.add(mesh);
    return mesh;
  };

  const makeRuneMat = (intensity = 0.95) => {
    const mat = new THREE.MeshStandardMaterial({
      color: GOLEM_RUNE_COLOR,
      emissive: new THREE.Color(GOLEM_RUNE_COLOR),
      emissiveIntensity: intensity,
      roughness: 0.3,
      metalness: 0.1,
    });
    runeMats.push(mat);
    return mat;
  };

  // Torso (faceted stone block + armored shoulders + glowing teal rune sigil on chest)
  const torso = new THREE.Group();
  const torsoBase = { x: 0, y: 0.94, z: 0 };
  torso.position.set(torsoBase.x, torsoBase.y, torsoBase.z);

  addOutlined(torso, new THREE.BoxGeometry(0.84, 0.72, 0.56), '#586475');
  const waist = addOutlined(torso, new THREE.BoxGeometry(0.62, 0.24, 0.44), '#475569');
  waist.position.y = -0.38;

  const shoulderL = addOutlined(torso, new THREE.DodecahedronGeometry(0.24, 0), '#6c7a8e');
  shoulderL.position.set(-0.48, 0.28, 0);
  shoulderL.scale.set(1.15, 0.85, 1.0);

  const shoulderR = addOutlined(torso, new THREE.DodecahedronGeometry(0.24, 0), '#6c7a8e');
  shoulderR.position.set(0.48, 0.28, 0);
  shoulderR.scale.set(1.15, 0.85, 1.0);

  // Chest teal rune core + carved cross bars
  const chestRuneMat = makeRuneMat(1.0);
  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), chestRuneMat);
  chestCore.position.set(0, 0.04, 0.28);
  chestCore.scale.set(1.0, 1.35, 0.45);
  torso.add(chestCore);

  const runeBarH = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.04), chestRuneMat);
  runeBarH.position.set(0, 0.04, 0.29);
  torso.add(runeBarH);

  const runeBarV = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.4, 0.04), chestRuneMat);
  runeBarV.position.set(0, 0.04, 0.29);
  torso.add(runeBarV);

  root.add(torso);

  // Head (angular stone monolith + brow ridge + glowing teal eyes)
  const head = new THREE.Group();
  const headBase = { x: 0, y: 1.54, z: 0.04 };
  head.position.set(headBase.x, headBase.y, headBase.z);

  addOutlined(head, new THREE.BoxGeometry(0.46, 0.42, 0.44), '#64748b');
  const crownRock = addOutlined(head, new THREE.OctahedronGeometry(0.18, 0), '#4b5563');
  crownRock.position.set(0, 0.24, -0.02);
  crownRock.scale.set(1.25, 0.7, 1.1);

  const eyeMat = makeRuneMat(1.25);
  const eyeGeo = new THREE.BoxGeometry(0.11, 0.055, 0.05);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.11, 0.03, 0.22);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.11, 0.03, 0.22);
  head.add(eyeL, eyeR);

  root.add(head);

  // Heavy low-poly stone arms (left & right)
  const makeArm = (sideSign) => {
    const arm = new THREE.Group();
    const upper = addOutlined(arm, new THREE.BoxGeometry(0.28, 0.46, 0.28), '#586475');
    upper.position.set(0, -0.18, 0);
    const forearm = addOutlined(arm, new THREE.BoxGeometry(0.36, 0.5, 0.36), '#64748b');
    forearm.position.set(sideSign * 0.04, -0.58, 0.06);
    const wristRune = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.06, 0.38),
      makeRuneMat(0.85),
    );
    wristRune.position.set(sideSign * 0.04, -0.44, 0.06);
    arm.add(wristRune);
    return arm;
  };

  const leftArm = makeArm(-1);
  const leftArmBase = { x: -0.64, y: 1.24, z: 0.02 };
  leftArm.position.set(leftArmBase.x, leftArmBase.y, leftArmBase.z);
  root.add(leftArm);

  const rightArm = makeArm(1);
  const rightArmBase = { x: 0.64, y: 1.24, z: 0.02 };
  rightArm.position.set(rightArmBase.x, rightArmBase.y, rightArmBase.z);
  root.add(rightArm);

  // Short sturdy stone legs
  const makeLeg = () => {
    const leg = new THREE.Group();
    addOutlined(leg, new THREE.BoxGeometry(0.3, 0.44, 0.34), '#475569');
    return leg;
  };

  const leftLeg = makeLeg();
  const leftLegBase = { x: -0.24, y: 0.22, z: 0 };
  leftLeg.position.set(leftLegBase.x, leftLegBase.y, leftLegBase.z);
  root.add(leftLeg);

  const rightLeg = makeLeg();
  const rightLegBase = { x: 0.24, y: 0.22, z: 0 };
  rightLeg.position.set(rightLegBase.x, rightLegBase.y, rightLegBase.z);
  root.add(rightLeg);

  return {
    root,
    golemRig: {
      parts: { torso, head, leftArm, rightArm, leftLeg, rightLeg },
      base: {
        torso: torsoBase,
        head: headBase,
        leftArm: leftArmBase,
        rightArm: rightArmBase,
        leftLeg: leftLegBase,
        rightLeg: rightLegBase,
      },
      runeMats,
    },
  };
}

function tintMonsterMaterials(monsterId, sceneObj) {
  sceneObj.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    obj.frustumCulled = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      const name = String(mat.name || '');
      if (monsterId === 'boss1') {
        const isReddish =
          name === 'Demon_Main' ||
          (mat.color && mat.color.r > mat.color.g * 1.4 && mat.color.r > mat.color.b * 1.2);
        if (isReddish && mat.color) {
          mat.color.lerp(BOSS_PURPLE_TINT, 0.72);
        } else if (name === 'Eye_White' && mat.emissive) {
          mat.emissive.copy(BOSS_EYE_EMISSIVE);
          mat.emissiveIntensity = 0.35;
        }
      } else if (monsterId === 'slime') {
        const isGreenish =
          name === 'Green_Main' ||
          (mat.color && mat.color.g > mat.color.r * 1.25 && mat.color.g > mat.color.b * 1.15);
        if (isGreenish && mat.color) {
          mat.color.copy(SLIME_BLUE_TINT);
        }
      }
    }
  });
}

function collectMatRecords(root) {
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
        baseEmissiveIntensity:
          typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 0,
      });
    }
  });
  return matRecords;
}

function createGlbMonsterController(cached) {
  const mixer = new THREE.AnimationMixer(cached.scene);
  const clipNames = cached.animations.map((c) => c.name);
  const actions = {};
  const actionKeys = ['idle', 'attack', 'hit', 'die', 'windup', 'wave'];

  for (const key of actionKeys) {
    const clipName = resolveMonsterClipName(clipNames, key);
    if (!clipName) continue;
    const clip = cached.animations.find((c) => c.name === clipName);
    if (!clip) continue;
    const action = mixer.clipAction(clip);
    if (key === 'idle') {
      action.setLoop(THREE.LoopRepeat, Infinity);
    } else if (key === 'windup') {
      action.setLoop(THREE.LoopRepeat, Infinity);
      if (clipName.toLowerCase().endsWith('idle')) {
        action.timeScale = 0.45;
      }
    } else if (key === 'die') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
    }
    actions[key] = { action, duration: Math.max(0.25, clip.duration || 0.6) };
  }

  let currentKey = 'idle';
  let activePending = null; // { name, action, resolve, timerId }
  let defeated = false;

  function playIdle(fadeSec = 0.18) {
    const idleEntry = actions.idle;
    if (!idleEntry) return;
    idleEntry.action.reset();
    idleEntry.action.enabled = true;
    idleEntry.action.setEffectiveWeight(1);
    idleEntry.action.fadeIn(fadeSec).play();
    currentKey = 'idle';
  }

  function clearPending(interrupted) {
    if (!activePending) return;
    const prev = activePending;
    activePending = null;
    if (prev.timerId) clearTimeout(prev.timerId);
    prev.resolve({ name: prev.name, interrupted });
  }

  function onFinished(event) {
    if (!activePending || event.action !== activePending.action) return;
    const finished = activePending;
    activePending = null;
    if (finished.timerId) clearTimeout(finished.timerId);
    if (finished.name === 'die') {
      defeated = true;
    } else {
      playIdle(0.16);
    }
    finished.resolve({ name: finished.name, interrupted: false });
  }

  mixer.addEventListener('finished', onFinished);
  playIdle(0);

  function play(name) {
    const entry = actions[name];
    if (!entry) {
      return Promise.resolve({ name, interrupted: false });
    }

    if (activePending) {
      activePending.action.fadeOut(0.1);
      clearPending(true);
    } else if (actions.idle && actions.idle.action !== entry.action) {
      actions.idle.action.fadeOut(0.12);
    }

    defeated = false;
    currentKey = name;
    entry.action.reset();
    entry.action.enabled = true;
    entry.action.setEffectiveWeight(1);
    entry.action.fadeIn(0.1).play();

    if (name === 'windup') {
      // Looping telegraph until interrupted by attack or reset
      return new Promise((resolve) => {
        const timerId = setTimeout(() => {
          if (activePending && activePending.action === entry.action) {
            entry.action.fadeOut(0.12);
            clearPending(false);
            playIdle(0.14);
          }
        }, Math.round(ARENA_CONFIG.monsterAnim.windupDurationSec * 1000) + 120);
        activePending = { name, action: entry.action, resolve, timerId };
      });
    }

    return new Promise((resolve) => {
      const safetyMs = Math.round(entry.duration * 1000) + 220;
      const timerId = setTimeout(() => {
        if (activePending && activePending.action === entry.action) {
          const done = activePending;
          activePending = null;
          if (done.name === 'die') {
            defeated = true;
          } else {
            playIdle(0.16);
          }
          done.resolve({ name: done.name, interrupted: false });
        }
      }, safetyMs);
      activePending = { name, action: entry.action, resolve, timerId };
    });
  }

  function update(dt) {
    mixer.update(dt);
  }

  function reset() {
    clearPending(true);
    defeated = false;
    mixer.stopAllAction();
    playIdle(0);
  }

  function dispose() {
    clearPending(true);
    mixer.removeEventListener('finished', onFinished);
    mixer.stopAllAction();
    mixer.uncacheRoot(cached.scene);
  }

  return {
    play,
    update,
    reset,
    dispose,
    get current() {
      return currentKey;
    },
    get isDefeated() {
      return defeated;
    },
  };
}

function buildMonsterVisual(monsterId) {
  const def = getMonster(monsterId);
  const label = def?.name || String(monsterId || '魔物');
  const modelType = def?.modelType || monsterId;
  const tintColor = def?.tintColor || null;
  const root = new THREE.Group();
  let extraTextures = [];
  let golemRig = null;
  let slimeRig = null;
  let glbCtrl = null;
  let isCachedGlb = false;
  let targetHeight = null;

  const cachedGlb = preloadedMonsterGlbs.get(modelType);

  if (modelType === 'boss1' && cachedGlb) {
    if (cachedGlb.wrapper.parent) {
      cachedGlb.wrapper.parent.remove(cachedGlb.wrapper);
    }
    cachedGlb.wrapper.position.set(0, 0, 0);
    cachedGlb.wrapper.rotation.set(0, 0, 0);
    cachedGlb.wrapper.scale.set(1, 1, 1);
    cachedGlb.wrapper.visible = true;
    root.add(cachedGlb.wrapper);
    glbCtrl = createGlbMonsterController(cachedGlb);
    isCachedGlb = true;
    targetHeight = cachedGlb.targetHeight;
  } else if (modelType === 'slime') {
    // Code-built jelly slime (slime.glb is kept on disk but no longer used).
    slimeRig = createSlimeRig({
      variant: slimeVariantForMonster(monsterId),
      letter: randomSlimeLetter(),
      seed: Math.random() * 10,
    });
    root.add(slimeRig.root);
  } else if (modelType === 'golem') {
    const built = buildGolemMesh();
    root.add(built.root);
    golemRig = built.golemRig;
  } else if (modelType === 'boss1') {
    const built = buildPlaceholderBlock({
      width: 1.18,
      height: ARENA_CONFIG.monster.bossHeight,
      depth: 1.0,
      bodyColor: tintColor || '#3b1d5a',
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
      bodyColor: tintColor || '#475569',
      accentColor: '#38bdf8',
      label,
      crown: false,
    });
    root.add(built.group);
    extraTextures = built.extraTextures;
  }

  const matRecords = slimeRig ? [] : collectMatRecords(root);
  if (tintColor && (modelType === 'golem' || isCachedGlb)) {
    const tint = new THREE.Color(tintColor);
    for (const rec of matRecords) {
      if (rec.mat?.color && !rec.mat.isMeshBasicMaterial) {
        rec.mat.color.lerp(tint, 0.35);
      }
    }
  }
  return { root, matRecords, extraTextures, golemRig, slimeRig, glbCtrl, isCachedGlb, targetHeight, modelType };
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
export function preloadHeroVrm(url = DEFAULT_HERO_VRM_URL, { onProgress } = {}) {
  if (preloadedHeroVrm) {
    modelProgressTracker.complete('hero', { failed: false });
    const snap = notifyModelProgress();
    if (typeof onProgress === 'function') onProgress(snap);
    return Promise.resolve(preloadedHeroVrm);
  }
  if (heroPreloadPromise) {
    if (typeof onProgress === 'function') {
      const unsub = subscribeModelLoadProgress(onProgress);
      heroPreloadPromise.finally(unsub);
    }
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
          modelProgressTracker.complete('hero', { failed: true });
          const snap = notifyModelProgress();
          if (typeof onProgress === 'function') onProgress(snap);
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
        modelProgressTracker.complete('hero', { failed: false });
        const snap = notifyModelProgress();
        if (typeof onProgress === 'function') onProgress(snap);
        resolve(vrm);
      },
      (progressEvt) => {
        const loaded = Number(progressEvt?.loaded) || 0;
        const total = Number(progressEvt?.total) || 0;
        modelProgressTracker.update('hero', loaded, total);
        const snap = notifyModelProgress();
        if (typeof onProgress === 'function') onProgress(snap);
      },
      () => {
        heroPreloadFailed = true;
        heroPreloadPromise = null;
        modelProgressTracker.complete('hero', { failed: true });
        const snap = notifyModelProgress();
        if (typeof onProgress === 'function') onProgress(snap);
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

/**
 * Preload & warm-compile a GLB monster (boss1 or slime) once on village entry.
 * Never throws; resolves null on failure so fallback procedural visuals stay intact.
 */
export function preloadMonsterGlb(monsterId, customUrl = null, { onProgress } = {}) {
  const trackKey = monsterId === 'boss1' || monsterId === 'slime' ? monsterId : null;
  if (preloadedMonsterGlbs.has(monsterId)) {
    if (trackKey) {
      modelProgressTracker.complete(trackKey, { failed: false });
      const snap = notifyModelProgress();
      if (typeof onProgress === 'function') onProgress(snap);
    }
    return Promise.resolve(preloadedMonsterGlbs.get(monsterId));
  }
  if (monsterGlbPromises.has(monsterId)) {
    const existing = monsterGlbPromises.get(monsterId);
    if (typeof onProgress === 'function') {
      const unsub = subscribeModelLoadProgress(onProgress);
      existing.finally(unsub);
    }
    return existing;
  }

  const url =
    customUrl ||
    (monsterId === 'boss1'
      ? DEFAULT_BOSS_GLB_URL
      : monsterId === 'slime'
        ? DEFAULT_SLIME_GLB_URL
        : null);
  if (!url) return Promise.resolve(null);

  const targetHeight =
    monsterId === 'boss1'
      ? ARENA_CONFIG.hero.approxHeight * 1.2
      : ARENA_CONFIG.hero.approxHeight * 0.6;

  const promise = new Promise((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        if (!gltf || !gltf.scene) {
          monsterGlbFailed.add(monsterId);
          monsterGlbPromises.delete(monsterId);
          if (trackKey) {
            modelProgressTracker.complete(trackKey, { failed: true });
            const snap = notifyModelProgress();
            if (typeof onProgress === 'function') onProgress(snap);
          }
          resolve(null);
          return;
        }

        const model = gltf.scene;
        tintMonsterMaterials(monsterId, model);

        // Update full world matrices (including armature/bone hierarchy) BEFORE measuring SkinnedMesh bounds.
        // Without updateMatrixWorld(true), Quaternius rigs with armature scale=100 report ~100x inflated bind-pose bboxes.
        model.traverse((obj) => {
          if (obj.isSkinnedMesh) {
            obj.boundingBox = null;
          }
        });
        model.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(model, true);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        console.log(
          `[arena] GLB "${monsterId}" raw bbox: size=(${size.x.toFixed(3)}, ${size.y.toFixed(3)}, ${size.z.toFixed(3)}) min=(${box.min.x.toFixed(3)}, ${box.min.y.toFixed(3)}, ${box.min.z.toFixed(3)}) max=(${box.max.x.toFixed(3)}, ${box.max.y.toFixed(3)}, ${box.max.z.toFixed(3)})`,
        );

        const scaleInfo = computeSafeModelScale(size.y, targetHeight);
        if (scaleInfo.clamped) {
          const rawLabel = Number.isFinite(scaleInfo.rawScale)
            ? scaleInfo.rawScale.toFixed(4)
            : 'NaN';
          console.warn(
            `[arena] GLB "${monsterId}" scale out of reasonable range (${scaleInfo.reason}): rawHeight=${size.y.toFixed(3)} targetHeight=${targetHeight.toFixed(3)} rawScale=${rawLabel} -> clamped=${scaleInfo.scale.toFixed(4)}`,
          );
        }
        const scale = scaleInfo.scale;
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

        const wrapper = new THREE.Group();
        wrapper.add(model);
        wrapper.updateMatrixWorld(true);

        const finalBox = new THREE.Box3().setFromObject(wrapper, true);
        const finalSize = new THREE.Vector3();
        finalBox.getSize(finalSize);
        console.log(
          `[arena] GLB "${monsterId}" normalized: scale=${scale.toFixed(4)} targetHeight=${targetHeight.toFixed(3)} finalSize=(${finalSize.x.toFixed(3)}, ${finalSize.y.toFixed(3)}, ${finalSize.z.toFixed(3)})`,
        );

        // Warm-compile shaders on the shared battle WebGL renderer
        try {
          const renderer = getOrCreateArenaRenderer();
          const warmupScene = new THREE.Scene();
          addArenaLights(warmupScene);
          warmupScene.add(wrapper);
          const camSpec = computeArenaCamera(ARENA_CONFIG);
          const warmupCam = new THREE.PerspectiveCamera(
            camSpec.fov,
            16 / 9,
            camSpec.near,
            camSpec.far,
          );
          warmupCam.position.set(camSpec.position.x, camSpec.position.y, camSpec.position.z);
          warmupCam.lookAt(camSpec.target.x, camSpec.target.y, camSpec.target.z);
          renderer.compile(warmupScene, warmupCam);
          warmupScene.remove(wrapper);
        } catch {
          // Safe to ignore warmup errors; createArena compiles on mount as well.
        }

        const entry = {
          wrapper,
          scene: model,
          animations: Array.isArray(gltf.animations) ? gltf.animations : [],
          targetHeight,
        };
        preloadedMonsterGlbs.set(monsterId, entry);
        monsterGlbFailed.delete(monsterId);
        if (trackKey) {
          modelProgressTracker.complete(trackKey, { failed: false });
          const snap = notifyModelProgress();
          if (typeof onProgress === 'function') onProgress(snap);
        }
        resolve(entry);
      },
      (progressEvt) => {
        if (!trackKey) return;
        const loaded = Number(progressEvt?.loaded) || 0;
        const total = Number(progressEvt?.total) || 0;
        modelProgressTracker.update(trackKey, loaded, total);
        const snap = notifyModelProgress();
        if (typeof onProgress === 'function') onProgress(snap);
      },
      () => {
        monsterGlbFailed.add(monsterId);
        monsterGlbPromises.delete(monsterId);
        if (trackKey) {
          modelProgressTracker.complete(trackKey, { failed: true });
          const snap = notifyModelProgress();
          if (typeof onProgress === 'function') onProgress(snap);
        }
        resolve(null);
      },
    );
  });

  monsterGlbPromises.set(monsterId, promise);
  return promise;
}

export function preloadBattleModels({ onProgress } = {}) {
  const unsub = typeof onProgress === 'function' ? subscribeModelLoadProgress(onProgress) : null;
  const all = Promise.all([
    preloadHeroVrm(),
    preloadMonsterGlb('boss1'),
  ]);
  if (unsub) {
    all.finally(unsub);
  }
  return all;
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
export function createArena(container, { heroVrm = null, heroJob = 'swordsman', zoneTheme = null } = {}) {
  if (!container) {
    throw new Error('Arena container is required');
  }

  const renderer = getOrCreateArenaRenderer();
  const canvas = renderer.domElement;

  container.textContent = '';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(zoneTheme?.skyMid || '#87c4f2');
  scene.fog = new THREE.Fog(zoneTheme?.fogColor || '#e9c89f', 15, 40);

  const initialW = Math.max(container.clientWidth || 780, 1);
  const initialH = Math.max(container.clientHeight || Math.round((initialW * 9) / 16), 1);
  const camSpec = computeArenaCamera(ARENA_CONFIG, initialW / initialH);

  const camera = new THREE.PerspectiveCamera(
    camSpec.fov,
    initialW / initialH,
    camSpec.near,
    camSpec.far,
  );
  const baseCamPos = new THREE.Vector3(camSpec.position.x, camSpec.position.y, camSpec.position.z);
  const baseCamTarget = new THREE.Vector3(camSpec.target.x, camSpec.target.y, camSpec.target.z);
  camera.position.copy(baseCamPos);
  camera.lookAt(baseCamTarget);

  let maxPixelRatio = 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
  renderer.setSize(initialW, initialH, false);

  const arenaLights = addArenaLights(scene);
  const skyDome = buildSkyDome(zoneTheme);
  const environment = buildClearingEnvironment(zoneTheme);
  scene.add(skyDome, environment);

  const perfMeter = createPerfMeter({
    label: 'battle',
    windowSec: 10,
    lowFpsThreshold: 50,
    onReport(report) {
      const calls = renderer.info?.render?.calls ?? 0;
      const pr = renderer.getPixelRatio();
      console.log(
        `perf ${report.label}: avgFps=${report.avgFps.toFixed(1)} window=${report.windowSec}s drawCalls=${calls} pixelRatio=${pr.toFixed(2)}`,
      );
    },
    onLowFps(report) {
      maxPixelRatio = 1.0;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
      if (arenaLights.fill) {
        arenaLights.fill.visible = false;
      }
      console.log(
        `perf ${report.label}: lowFps=${report.avgFps.toFixed(1)} (<50) -> pixelRatio<=1.0, fillLight=off`,
      );
    },
  });

  // Hero anchor on the left facing right
  const heroAnchor = new THREE.Group();
  heroAnchor.position.set(ARENA_CONFIG.hero.x, ARENA_CONFIG.hero.y, ARENA_CONFIG.hero.z);
  heroAnchor.rotation.y = ARENA_CONFIG.hero.facingY;
  scene.add(heroAnchor);

  let animator = createNoopAnimator();
  let attachedWeapon = null; // { group, tipMarker, animatedPart, parentBone, grip, fingerPose, ... }
  let weaponElapsed = 0;
  let arrowInFlight = false;
  let swordGlowPulse = null; // { elapsed, duration, crit, reducedMotion }
  const SWORD_TEAL_COLOR = new THREE.Color(GREATSWORD_SPEC.runeColor);
  const SWORD_GOLD_COLOR = new THREE.Color(GREATSWORD_SPEC.critAuraColor);
  const SWORD_TMP_COLOR = new THREE.Color();
  const heroForwardSign = heroVrm && heroVrm.meta && heroVrm.meta.metaVersion === '0' ? -1 : 1;

  function pulseWeaponGlow({ crit = false, reducedMotion = false } = {}) {
    if (disposed || !attachedWeapon) return;
    swordGlowPulse = {
      elapsed: 0,
      duration: GREATSWORD_SPEC.glowDurationSec,
      crit: Boolean(crit),
      reducedMotion: Boolean(reducedMotion),
    };
  }

  function applyHandFingerGrip() {
    if (!heroVrm?.humanoid || !attachedWeapon?.fingerPose) return;
    for (const [boneName, rot] of Object.entries(attachedWeapon.fingerPose)) {
      const node = heroVrm.humanoid.getNormalizedBoneNode?.(boneName);
      if (node && node.rotation) {
        node.rotation.set(rot.x, rot.y, rot.z);
      }
    }
  }

  if (heroVrm && heroVrm.scene) {
    if (heroVrm.scene.parent) {
      heroVrm.scene.parent.remove(heroVrm.scene);
    }
    heroVrm.scene.position.set(0, 0, 0);
    heroAnchor.add(heroVrm.scene);
    animator = createHeroAnimator(heroVrm);

    // Mount weapon per job grip spec:
    // - book (mage): floats on heroAnchor beside right hip (never attached to hand)
    // - bow (archer): attached to leftHand normalized bone, vertical + left fist curl
    // - sword (swordsman): attached to rightHand normalized bone, blade angled down + right fist curl
    const builtWeapon = buildHeroWeapon(heroJob, heroForwardSign);
    const { grip } = builtWeapon;
    let parentNode = null;
    if (grip.attachTarget === 'heroAnchor') {
      parentNode = heroAnchor;
    } else if (heroVrm.humanoid) {
      parentNode =
        heroVrm.humanoid.getNormalizedBoneNode?.(grip.attachTarget) ||
        heroVrm.humanoid.getRawBoneNode?.(grip.attachTarget) ||
        null;
    }
    if (parentNode) {
      parentNode.add(builtWeapon.group);
      const fingerPose = grip.gripHand
        ? getHandGripFingerPose(grip.gripHand, heroForwardSign)
        : null;
      attachedWeapon = {
        ...builtWeapon,
        parentBone: parentNode,
        fingerPose,
        basePos: { ...grip.position },
        baseRot: { ...grip.rotation },
      };
    }

    animator.update(0);
    applyHandFingerGrip();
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
  let bossAura = null; // { group, ringMat, haloMat, phase2, elapsed }

  function clearBossAura() {
    if (!bossAura) return;
    monsterAnchor.remove(bossAura.group);
    disposeObjectSubtree(bossAura.group);
    bossAura = null;
  }

  function buildBossAura() {
    clearBossAura();
    const group = new THREE.Group();
    group.name = 'kr-boss-aura';

    const ringGeo = new THREE.RingGeometry(0.95, 1.38, 40);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.04;
    group.add(ringMesh);

    const haloGeo = new THREE.CylinderGeometry(1.05, 1.25, 1.9, 24, 1, true);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.y = 0.98;
    group.add(haloMesh);

    monsterAnchor.add(group);
    bossAura = { group, ringMesh, haloMesh, ringMat, haloMat, phase2: false, elapsed: 0 };
  }

  function setBossPhase2(enabled) {
    if (disposed) return false;
    const active = Boolean(enabled);
    if (!bossAura && activeMonster && getMonster(activeMonster.id)?.isBoss) {
      buildBossAura();
    }
    if (bossAura) {
      bossAura.phase2 = active;
      const colorHex = active ? 0xef4444 : 0xa78bfa;
      bossAura.ringMat.color.setHex(colorHex);
      bossAura.haloMat.color.setHex(colorHex);
      bossAura.ringMat.opacity = active ? 0.82 : 0.55;
      bossAura.haloMat.opacity = active ? 0.28 : 0.14;
    }
    if (activeMonster && Array.isArray(activeMonster.matRecords)) {
      const enrageEmissive = new THREE.Color('#dc2626');
      for (const rec of activeMonster.matRecords) {
        if (!rec.mat?.emissive) continue;
        if (active) {
          rec.mat.emissive.copy(enrageEmissive);
          rec.mat.emissiveIntensity = Math.max(rec.baseEmissiveIntensity, 0.36);
        } else if (rec.baseEmissive) {
          rec.mat.emissive.copy(rec.baseEmissive);
          rec.mat.emissiveIntensity = rec.baseEmissiveIntensity;
        }
      }
    }
    return active;
  }

  function clearActiveMonster() {
    clearBossAura();
    if (!activeMonster) return;
    if (activeMonster.glbCtrl) {
      activeMonster.glbCtrl.dispose();
    }
    monsterAnchor.remove(activeMonster.root);
    if (activeMonster.isCachedGlb) {
      // Restore base material states and detach cached GLB without disposing GPU resources
      for (const rec of activeMonster.matRecords) {
        rec.mat.transparent = rec.baseTransparent;
        rec.mat.opacity = rec.baseOpacity;
        if (rec.baseEmissive && rec.mat.emissive) {
          rec.mat.emissive.copy(rec.baseEmissive);
          rec.mat.emissiveIntensity = rec.baseEmissiveIntensity;
        }
      }
      const cached = preloadedMonsterGlbs.get(activeMonster.modelType || activeMonster.id);
      if (cached && cached.wrapper.parent === activeMonster.root) {
        activeMonster.root.remove(cached.wrapper);
      }
    } else {
      if (activeMonster.slimeRig) {
        activeMonster.slimeRig.dispose();
      } else {
        disposeObjectSubtree(activeMonster.root, activeMonster.extraTextures);
      }
      for (const rec of activeMonster.matRecords) {
        if (rec.mat && typeof rec.mat.dispose === 'function') {
          rec.mat.dispose();
        }
      }
    }
    activeMonster = null;
  }

  function applyGolemPartsPose(rig, animName, progress, elapsedSec) {
    const pose = sampleGolemParts(animName, progress, elapsedSec);
    const keys = ['torso', 'head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
    for (const k of keys) {
      const grp = rig.parts[k];
      const base = rig.base[k];
      const p = pose[k];
      if (!grp || !base || !p) continue;
      grp.position.set(base.x + p.x, base.y + p.y, base.z + p.z);
      grp.rotation.set(p.rotX, p.rotY, p.rotZ);
    }
    for (const rMat of rig.runeMats) {
      rMat.emissiveIntensity = pose.runeIntensity;
    }
    return pose.opacity;
  }

  function applyMonsterSample(sample, dt = 0) {
    if (!activeMonster || !sample) return;
    const { root, matRecords, golemRig, glbCtrl, slimeRig } = activeMonster;

    if (slimeRig) {
      const animName = monsterAnimCtrl.isDefeated ? 'die' : monsterAnimCtrl.current;
      const progress = monsterAnimCtrl.isDefeated ? 1 : monsterAnimCtrl.progress;
      const pose = slimeRig.update(animName, progress, monsterAnimCtrl.idleElapsed, dt);
      monsterAnchor.position.set(
        ARENA_CONFIG.monster.x + pose.offsetX,
        ARENA_CONFIG.monster.y,
        ARENA_CONFIG.monster.z,
      );
      monsterAnchor.rotation.y = ARENA_CONFIG.monster.facingY;
      root.rotation.set(0, 0, 0);
      root.scale.set(1, 1, 1);
      root.visible = true;
      return;
    }

    if (glbCtrl) {
      glbCtrl.update(dt);
      // Keep GLB anchored cleanly at rest spot (clips drive full skeletal motion)
      monsterAnchor.position.set(
        ARENA_CONFIG.monster.x,
        ARENA_CONFIG.monster.y,
        ARENA_CONFIG.monster.z,
      );
      monsterAnchor.rotation.y = ARENA_CONFIG.monster.facingY;
      root.rotation.set(0, 0, 0);
      root.scale.set(1, 1, 1);
      root.visible = true;
      return;
    }

    let finalOpacity = sample.opacity;
    if (golemRig) {
      const animName = monsterAnimCtrl.isDefeated ? 'die' : monsterAnimCtrl.current;
      finalOpacity = applyGolemPartsPose(
        golemRig,
        animName,
        monsterAnimCtrl.progress,
        monsterAnimCtrl.idleElapsed,
      );
      // Keep anchor grounded for die/hit so stone blocks scatter in-place instead of floating up
      const anchorOffsetY = animName === 'die' ? 0 : sample.offsetY;
      const anchorScale = animName === 'die' ? 1 : sample.scaleX;
      monsterAnchor.position.set(
        ARENA_CONFIG.monster.x + (animName === 'die' ? 0 : sample.offsetX),
        ARENA_CONFIG.monster.y + anchorOffsetY,
        ARENA_CONFIG.monster.z + sample.offsetZ,
      );
      monsterAnchor.rotation.y = ARENA_CONFIG.monster.facingY + (animName === 'die' ? 0 : sample.rotY);
      root.rotation.z = animName === 'die' ? 0 : sample.rotZ;
      root.scale.set(anchorScale, animName === 'die' ? 1 : sample.scaleY, anchorScale);
    } else {
      // Offsets are in arena world X/Y/Z; anchor is rotated around Y so move anchor position cleanly
      monsterAnchor.position.set(
        ARENA_CONFIG.monster.x + sample.offsetX,
        ARENA_CONFIG.monster.y + sample.offsetY,
        ARENA_CONFIG.monster.z + sample.offsetZ,
      );
      monsterAnchor.rotation.y = ARENA_CONFIG.monster.facingY + sample.rotY;
      root.rotation.z = sample.rotZ;
      root.scale.set(sample.scaleX, sample.scaleY, sample.scaleZ);
    }

    root.visible = finalOpacity > 0.01;

    for (const rec of matRecords) {
      const targetOpacity = rec.baseOpacity * finalOpacity;
      if (finalOpacity < 0.999) {
        rec.mat.transparent = true;
        rec.mat.opacity = targetOpacity;
      } else {
        rec.mat.transparent = rec.baseTransparent;
        rec.mat.opacity = rec.baseOpacity;
      }
      if (rec.baseEmissive && rec.mat.emissive && (!golemRig || !golemRig.runeMats.includes(rec.mat))) {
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
    perfMeter.reset(`battle(${monsterId})`);
    monsterAnimCtrl.setMonsterId(monsterId);
    const built = buildMonsterVisual(monsterId);
    activeMonster = { id: monsterId, ...built };
    monsterAnchor.add(built.root);
    if (getMonster(monsterId)?.isBoss) {
      buildBossAura();
    }
    applyMonsterSample(monsterAnimCtrl.update(0), 0);

    const mType = built.modelType || monsterId;
    if (
      mType === 'boss1' &&
      !built.isCachedGlb &&
      !monsterGlbFailed.has(mType)
    ) {
      preloadMonsterGlb(mType).then((loaded) => {
        if (disposed || !loaded || !activeMonster || activeMonster.id !== monsterId) return;
        if (activeMonster.isCachedGlb) return;
        setMonster(monsterId);
      });
    }
  }

  function monsterAnim(name) {
    if (disposed) {
      return Promise.resolve({ name, interrupted: true });
    }
    if (activeMonster?.glbCtrl) {
      return activeMonster.glbCtrl.play(name);
    }
    if (name === 'wave') {
      return Promise.resolve({ name, interrupted: false });
    }
    return monsterAnimCtrl.play(name);
  }

  // --- 3D Battle FX (spell projectile, heal sparkles, dodge ring, camera shake, screen projection) ---
  const activeFx = new Set();
  const projVec = new THREE.Vector3();
  let cameraShake = null; // { elapsed, duration, amplitude }
  let activeDodgeRing = null;

  function getMonsterHeight(monsterId) {
    if (activeMonster?.id === monsterId && Number.isFinite(activeMonster.targetHeight)) {
      return activeMonster.targetHeight;
    }
    if (monsterId === 'slime') {
      return ARENA_CONFIG.monster.slimeRawHeight * ARENA_CONFIG.monster.slimeScale;
    }
    if (monsterId === 'golem') return ARENA_CONFIG.monster.golemHeight;
    if (monsterId === 'boss1') return ARENA_CONFIG.monster.bossHeight;
    return 1.5;
  }

  function getHeroRightHandWorldPos() {
    if (attachedWeapon && attachedWeapon.tipMarker) {
      scene.updateMatrixWorld(true);
      const tipPos = new THREE.Vector3();
      attachedWeapon.tipMarker.getWorldPosition(tipPos);
      return { x: tipPos.x, y: tipPos.y, z: tipPos.z };
    }
    if (heroVrm && heroVrm.humanoid) {
      const hand =
        heroVrm.humanoid.getRawBoneNode?.('rightHand') ||
        heroVrm.humanoid.getNormalizedBoneNode?.('rightHand');
      if (hand) {
        scene.updateMatrixWorld(true);
        const pos = new THREE.Vector3();
        hand.getWorldPosition(pos);
        return { x: pos.x, y: pos.y, z: pos.z };
      }
    }
    return {
      x: ARENA_CONFIG.hero.x + 0.55,
      y: 1.15,
      z: ARENA_CONFIG.hero.z + 0.25,
    };
  }

  function getHeroHeadWorldPos() {
    if (heroVrm && heroVrm.humanoid) {
      const head =
        heroVrm.humanoid.getRawBoneNode?.('head') ||
        heroVrm.humanoid.getNormalizedBoneNode?.('head');
      if (head) {
        scene.updateMatrixWorld(true);
        const pos = new THREE.Vector3();
        head.getWorldPosition(pos);
        pos.y += 0.3;
        return pos;
      }
    }
    return new THREE.Vector3(
      ARENA_CONFIG.hero.x,
      ARENA_CONFIG.hero.approxHeight + 0.14,
      ARENA_CONFIG.hero.z,
    );
  }

  function makeLetterTexture(char, colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 64, 64);
      ctx.save();
      ctx.shadowColor = colorHex;
      ctx.shadowBlur = 12;
      ctx.fillStyle = colorHex;
      ctx.font = 'bold 42px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(char || 'A').slice(0, 1).toUpperCase(), 32, 34);
      ctx.restore();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function spawnSwordSlashTrail({ crit = false, reducedMotion = false } = {}) {
    if (disposed) return Promise.resolve();

    const duration = reducedMotion ? 0.16 : 0.36;
    const mainColor = crit ? ARENA_FX_CONFIG.projectileCritColor : 0x2ec4b6;
    const glowColor = crit ? ARENA_FX_CONFIG.projectileCritGlow : 0x99f6e4;

    const fxGroup = new THREE.Group();

    // Dynamic blade ribbon following tipMarker & baseMarker during diagonal slash
    const maxSamples = 14;
    const ribbonPositions = new Float32Array(maxSamples * 2 * 3);
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPositions, 3));
    const ribbonIndices = [];
    for (let i = 0; i < maxSamples - 1; i += 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ribbonIndices.push(a, b, c, b, d, c);
    }
    ribbonGeo.setIndex(ribbonIndices);
    ribbonGeo.setDrawRange(0, 0);

    const ribbonMat = new THREE.MeshBasicMaterial({
      color: mainColor,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.frustumCulled = false;
    fxGroup.add(ribbonMesh);

    // Diagonal teal slash crescent traveling from sword arc to monster
    const start = getHeroRightHandWorldPos();
    const monsterH = getMonsterHeight(activeMonster?.id);
    const end = {
      x: ARENA_CONFIG.monster.x,
      y: Math.max(0.55, monsterH * 0.52),
      z: ARENA_CONFIG.monster.z,
    };
    const crescentGeo = new THREE.RingGeometry(0.42, 0.56, 20, 1, -Math.PI * 0.38, Math.PI * 0.76);
    const crescentMat = new THREE.MeshBasicMaterial({
      color: glowColor,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const crescentMesh = new THREE.Mesh(crescentGeo, crescentMat);
    crescentMesh.position.set(start.x, start.y, start.z);
    crescentMesh.lookAt(end.x, end.y, end.z);
    crescentMesh.rotateZ(-0.55); // diagonal slash angle
    fxGroup.add(crescentMesh);

    scene.add(fxGroup);
    const samples = [];
    const tmpTip = new THREE.Vector3();
    const tmpBase = new THREE.Vector3();

    return new Promise((resolve) => {
      let elapsed = 0;
      const fx = {
        update(dt) {
          elapsed += dt;
          const progress = Math.min(1, elapsed / Math.max(0.01, duration));

          if (attachedWeapon?.tipMarker && attachedWeapon?.baseMarker) {
            scene.updateMatrixWorld(true);
            attachedWeapon.tipMarker.getWorldPosition(tmpTip);
            attachedWeapon.baseMarker.getWorldPosition(tmpBase);
            samples.push({
              base: { x: tmpBase.x, y: tmpBase.y, z: tmpBase.z },
              tip: { x: tmpTip.x, y: tmpTip.y, z: tmpTip.z },
            });
            if (samples.length > maxSamples) samples.shift();
            if (samples.length >= 2) {
              const attr = ribbonGeo.getAttribute('position');
              for (let i = 0; i < samples.length; i += 1) {
                const s = samples[i];
                attr.setXYZ(i * 2, s.base.x, s.base.y, s.base.z);
                attr.setXYZ(i * 2 + 1, s.tip.x, s.tip.y, s.tip.z);
              }
              attr.needsUpdate = true;
              ribbonGeo.setDrawRange(0, (samples.length - 1) * 6);
            }
          }
          ribbonMat.opacity = Math.max(0, 0.82 * (1 - progress * 0.85));

          // Crescent launches during the sweep half of the slash
          const waveT = Math.min(1, Math.max(0, (progress - 0.18) / 0.82));
          const pos = sampleStraightArrow(start, end, waveT);
          crescentMesh.position.set(pos.x, pos.y, pos.z);
          const sc = 0.85 + Math.sin(waveT * Math.PI) * (crit ? 0.75 : 0.45);
          crescentMesh.scale.setScalar(sc);
          crescentMat.opacity = waveT <= 0 ? 0 : Math.sin(waveT * Math.PI) * 0.9;

          if (progress >= 1) {
            fx.cleanup();
            return true;
          }
          return false;
        },
        cleanup() {
          if (!activeFx.has(fx)) return;
          activeFx.delete(fx);
          scene.remove(fxGroup);
          ribbonGeo.dispose();
          ribbonMat.dispose();
          crescentGeo.dispose();
          crescentMat.dispose();
          resolve();
        },
      };
      activeFx.add(fx);
    });
  }

  function launchArrow({ crit = false, reducedMotion = false } = {}) {
    if (disposed) return Promise.resolve();

    const start = getHeroRightHandWorldPos();
    const monsterH = getMonsterHeight(activeMonster?.id);
    const end = {
      x: ARENA_CONFIG.monster.x,
      y: Math.max(0.55, monsterH * 0.52),
      z: ARENA_CONFIG.monster.z,
    };

    const duration = reducedMotion ? 0.12 : 0.26;
    const shaftColor = crit ? ARENA_FX_CONFIG.projectileCritColor : 0x2ec4b6;
    const glowColor = crit ? ARENA_FX_CONFIG.projectileCritGlow : 0x99f6e4;

    const fxGroup = new THREE.Group();
    const arrowHolder = new THREE.Group();

    const shaftGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.68, 6);
    shaftGeo.rotateX(Math.PI / 2);
    const shaftMat = new THREE.MeshBasicMaterial({ color: glowColor });
    const shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
    arrowHolder.add(shaftMesh);

    const headGeo = new THREE.ConeGeometry(0.042, 0.15, 5);
    headGeo.rotateX(Math.PI / 2);
    const headMat = new THREE.MeshBasicMaterial({ color: shaftColor });
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.position.z = 0.39;
    arrowHolder.add(headMesh);

    const streakGeo = new THREE.CylinderGeometry(0.008, 0.032, 0.85, 6);
    streakGeo.rotateX(Math.PI / 2);
    const streakMat = new THREE.MeshBasicMaterial({
      color: shaftColor,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const streakMesh = new THREE.Mesh(streakGeo, streakMat);
    streakMesh.position.z = -0.52;
    arrowHolder.add(streakMesh);

    arrowHolder.position.set(start.x, start.y, start.z);
    arrowHolder.lookAt(end.x, end.y, end.z);
    if (crit) arrowHolder.scale.setScalar(1.3);
    fxGroup.add(arrowHolder);
    scene.add(fxGroup);

    const nocked = attachedWeapon?.nockedArrow || null;
    arrowInFlight = true;
    if (nocked) nocked.visible = false;

    return new Promise((resolve) => {
      let elapsed = 0;
      const fx = {
        update(dt) {
          elapsed += dt;
          const progress = Math.min(1, elapsed / Math.max(0.01, duration));
          const pos = sampleStraightArrow(start, end, progress);
          arrowHolder.position.set(pos.x, pos.y, pos.z);
          streakMat.opacity = 0.65 * (1 - progress * 0.4);
          if (progress >= 1) {
            fx.cleanup();
            return true;
          }
          return false;
        },
        cleanup() {
          if (!activeFx.has(fx)) return;
          activeFx.delete(fx);
          arrowInFlight = false;
          if (nocked) nocked.visible = isBowArrowVisible(animator.current);
          scene.remove(fxGroup);
          shaftGeo.dispose();
          shaftMat.dispose();
          headGeo.dispose();
          headMat.dispose();
          streakGeo.dispose();
          streakMat.dispose();
          resolve();
        },
      };
      activeFx.add(fx);
    });
  }

  function spawnBookLettersGather({ word = '', crit = false, reducedMotion = false } = {}) {
    if (disposed) return Promise.resolve();

    const duration = reducedMotion ? 0.08 : 0.28;
    const origin = getHeroRightHandWorldPos();
    const colorStr = crit ? '#facc15' : '#5eead4';
    const cleanChars = String(word || 'KOTOBA')
      .replace(/[^a-zA-Z]/g, '')
      .toUpperCase();
    const letters = (cleanChars.length >= 3 ? cleanChars : 'KOTOBA').slice(0, 6).split('');

    const fxGroup = new THREE.Group();
    fxGroup.position.set(origin.x, origin.y, origin.z);

    const sprites = [];
    for (let i = 0; i < letters.length; i += 1) {
      const tex = makeLetterTexture(letters[i], colorStr);
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      fxGroup.add(sprite);
      sprites.push({ sprite, mat, tex });
    }

    const coreGeo = new THREE.SphereGeometry(crit ? 0.18 : 0.13, 12, 10);
    const coreMat = new THREE.MeshBasicMaterial({
      color: crit ? ARENA_FX_CONFIG.projectileCritColor : ARENA_FX_CONFIG.projectileNormalColor,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.scale.setScalar(0.1);
    fxGroup.add(coreMesh);

    scene.add(fxGroup);

    return new Promise((resolve) => {
      let elapsed = 0;
      const fx = {
        update(dt) {
          elapsed += dt;
          const progress = Math.min(1, elapsed / Math.max(0.01, duration));
          for (let i = 0; i < sprites.length; i += 1) {
            const s = sampleConvergingLetter(i, sprites.length, progress);
            const item = sprites[i];
            item.sprite.position.set(s.x, s.y, s.z);
            const sz = 0.24 * s.scale;
            item.sprite.scale.set(sz, sz, 1);
            item.mat.opacity = s.opacity;
          }
          coreMesh.scale.setScalar(0.15 + progress * 0.95);
          coreMat.opacity = 0.2 + progress * 0.7;

          if (progress >= 1) {
            fx.cleanup();
            return true;
          }
          return false;
        },
        cleanup() {
          if (!activeFx.has(fx)) return;
          activeFx.delete(fx);
          scene.remove(fxGroup);
          coreGeo.dispose();
          coreMat.dispose();
          for (const item of sprites) {
            item.mat.dispose();
            item.tex.dispose();
          }
          resolve();
        },
      };
      activeFx.add(fx);
    });
  }

  async function launchClassAttack({ job = heroJob, crit = false, reducedMotion = false, word = '' } = {}) {
    if (disposed) return;
    const spec = selectAttackAnimationForJob(job, { reducedMotion });
    if (spec.fxType === 'slashTrail') {
      await spawnSwordSlashTrail({ crit, reducedMotion });
      return;
    }
    if (spec.fxType === 'arrow') {
      await launchArrow({ crit, reducedMotion });
      return;
    }
    await spawnBookLettersGather({ word, crit, reducedMotion });
    if (disposed) return;
    await launchProjectile({ crit, reducedMotion });
  }

  function launchProjectile({ crit = false, reducedMotion = false } = {}) {
    if (disposed) return Promise.resolve();

    const start = getHeroRightHandWorldPos();
    const monsterH = getMonsterHeight(activeMonster?.id);
    const end = {
      x: ARENA_CONFIG.monster.x,
      y: Math.max(0.55, monsterH * 0.52),
      z: ARENA_CONFIG.monster.z,
    };

    const duration = reducedMotion
      ? ARENA_FX_CONFIG.projectileDurationReducedSec
      : ARENA_FX_CONFIG.projectileDurationSec;
    const coreColor = crit
      ? ARENA_FX_CONFIG.projectileCritColor
      : ARENA_FX_CONFIG.projectileNormalColor;
    const glowColor = crit
      ? ARENA_FX_CONFIG.projectileCritGlow
      : ARENA_FX_CONFIG.projectileNormalGlow;

    const fxGroup = new THREE.Group();
    const coreGeo = new THREE.SphereGeometry(crit ? 0.2 : 0.15, 14, 12);
    const coreMat = new THREE.MeshBasicMaterial({ color: glowColor });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);

    const haloGeo = new THREE.SphereGeometry(crit ? 0.36 : 0.28, 12, 10);
    const haloMat = new THREE.MeshBasicMaterial({
      color: coreColor,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    coreMesh.add(haloMesh);
    fxGroup.add(coreMesh);

    // Luminous trail spheres following behind along the arc
    const trailCount = ARENA_FX_CONFIG.projectileTrailCount;
    const trailGeo = new THREE.SphereGeometry(crit ? 0.14 : 0.11, 10, 8);
    const trails = [];
    for (let i = 0; i < trailCount; i += 1) {
      const frac = 1 - (i + 1) / (trailCount + 1);
      const tMat = new THREE.MeshBasicMaterial({
        color: coreColor,
        transparent: true,
        opacity: frac * 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tMesh = new THREE.Mesh(trailGeo, tMat);
      tMesh.scale.setScalar(frac * 0.9);
      fxGroup.add(tMesh);
      trails.push({ mesh: tMesh, mat: tMat, lag: (i + 1) * 0.065 });
    }

    coreMesh.position.set(start.x, start.y, start.z);
    for (const tr of trails) {
      tr.mesh.position.set(start.x, start.y, start.z);
    }
    scene.add(fxGroup);

    return new Promise((resolve) => {
      let elapsed = 0;
      const fx = {
        update(dt) {
          elapsed += dt;
          const progress = Math.min(1, elapsed / Math.max(0.01, duration));
          const pos = sampleProjectileArc(start, end, progress);
          coreMesh.position.set(pos.x, pos.y, pos.z);
          const pulse = 1 + Math.sin(progress * Math.PI * 4) * 0.12;
          coreMesh.scale.setScalar(pulse);

          for (const tr of trails) {
            const tp = Math.max(0, progress - tr.lag);
            const tPos = sampleProjectileArc(start, end, tp);
            tr.mesh.position.set(tPos.x, tPos.y, tPos.z);
            tr.mesh.visible = progress > tr.lag * 0.5;
          }

          if (progress >= 1) {
            fx.cleanup();
            return true;
          }
          return false;
        },
        cleanup() {
          if (!activeFx.has(fx)) return;
          activeFx.delete(fx);
          scene.remove(fxGroup);
          coreGeo.dispose();
          coreMat.dispose();
          haloGeo.dispose();
          haloMat.dispose();
          trailGeo.dispose();
          for (const tr of trails) {
            tr.mat.dispose();
          }
          resolve();
        },
      };
      activeFx.add(fx);
    });
  }

  function spawnHealParticles({ reducedMotion = false } = {}) {
    if (disposed) return Promise.resolve();

    const duration = reducedMotion
      ? ARENA_FX_CONFIG.healDurationReducedSec
      : ARENA_FX_CONFIG.healDurationSec;
    const count = ARENA_FX_CONFIG.healParticleCount;

    const fxGroup = new THREE.Group();
    fxGroup.position.set(ARENA_CONFIG.hero.x, ARENA_CONFIG.hero.y, ARENA_CONFIG.hero.z);
    const geo = new THREE.OctahedronGeometry(0.085, 0);
    const particles = [];

    for (let i = 0; i < count; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? ARENA_FX_CONFIG.healColor : ARENA_FX_CONFIG.healGlow,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      fxGroup.add(mesh);
      particles.push({ mesh, mat });
    }
    scene.add(fxGroup);

    return new Promise((resolve) => {
      let elapsed = 0;
      const fx = {
        update(dt) {
          elapsed += dt;
          const progress = Math.min(1, elapsed / Math.max(0.01, duration));
          for (let i = 0; i < count; i += 1) {
            const s = sampleHealParticle(i, count, progress);
            const p = particles[i];
            p.mesh.position.set(s.x, s.y, s.z);
            p.mesh.scale.setScalar(s.scale);
            p.mesh.rotation.y += dt * 4;
            p.mat.opacity = s.opacity;
            p.mesh.visible = s.opacity > 0.01;
          }
          if (progress >= 1) {
            fx.cleanup();
            return true;
          }
          return false;
        },
        cleanup() {
          if (!activeFx.has(fx)) return;
          activeFx.delete(fx);
          scene.remove(fxGroup);
          geo.dispose();
          for (const p of particles) {
            p.mat.dispose();
          }
          resolve();
        },
      };
      activeFx.add(fx);
    });
  }

  function stopDodgeRing() {
    if (activeDodgeRing) {
      activeDodgeRing.cleanup();
      activeDodgeRing = null;
    }
  }

  function startDodgeRing(durationMs = ARENA_FX_CONFIG.dodgeLimitMs, { reducedMotion = false } = {}) {
    stopDodgeRing();
    if (disposed) return;

    const durationSec = Math.max(0.1, (Number(durationMs) || ARENA_FX_CONFIG.dodgeLimitMs) / 1000);
    const fxGroup = new THREE.Group();
    fxGroup.position.set(ARENA_CONFIG.hero.x, ARENA_CONFIG.hero.y + 0.03, ARENA_CONFIG.hero.z);

    // Main shrinking crimson ring (NormalBlending so red stays pure crimson over green grass)
    const ringGeo = new THREE.RingGeometry(0.9, 1.12, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: ARENA_FX_CONFIG.dodgeRingColor,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    fxGroup.add(ringMesh);

    // Darker red outer border ring for strong contrast against grass
    const borderGeo = new THREE.RingGeometry(1.12, 1.22, 48);
    const borderMat = new THREE.MeshBasicMaterial({
      color: ARENA_FX_CONFIG.dodgeRingBorderColor,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const borderMesh = new THREE.Mesh(borderGeo, borderMat);
    borderMesh.rotation.x = -Math.PI / 2;
    fxGroup.add(borderMesh);

    // Static inner target ring around hero feet so shrink target is legible
    const innerGeo = new THREE.RingGeometry(0.22, 0.28, 32);
    const innerMat = new THREE.MeshBasicMaterial({
      color: ARENA_FX_CONFIG.dodgeRingBorderColor,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.rotation.x = -Math.PI / 2;
    fxGroup.add(innerMesh);

    scene.add(fxGroup);

    let elapsed = 0;
    const fx = {
      update(dt) {
        elapsed += dt;
        const progress = Math.min(1, elapsed / durationSec);
        const s = sampleDodgeRing(progress, { reducedMotion });
        ringMesh.scale.setScalar(s.outerScale);
        borderMesh.scale.setScalar(s.outerScale);
        ringMat.opacity = s.opacity;
        borderMat.opacity = s.borderOpacity;
        return false;
      },
      cleanup() {
        if (!activeFx.has(fx)) return;
        activeFx.delete(fx);
        if (activeDodgeRing === fx) activeDodgeRing = null;
        scene.remove(fxGroup);
        ringGeo.dispose();
        ringMat.dispose();
        borderGeo.dispose();
        borderMat.dispose();
        innerGeo.dispose();
        innerMat.dispose();
      },
    };

    const initial = sampleDodgeRing(0, { reducedMotion });
    ringMesh.scale.setScalar(initial.outerScale);
    borderMesh.scale.setScalar(initial.outerScale);
    ringMat.opacity = initial.opacity;
    borderMat.opacity = initial.borderOpacity;

    activeDodgeRing = fx;
    activeFx.add(fx);
  }

  function shakeCamera({
    durationSec = ARENA_FX_CONFIG.cameraShakeDurationSec,
    amplitude = ARENA_FX_CONFIG.cameraShakeAmplitude,
  } = {}) {
    if (disposed || durationSec <= 0 || amplitude <= 0) return;
    cameraShake = { elapsed: 0, duration: durationSec, amplitude };
  }

  function measureObjectScreenMetrics(obj, fallbackHeight = 1.5, fallbackWidth = 0.8) {
    const width = Math.max(container.clientWidth || 1, 1);
    const height = Math.max(container.clientHeight || 1, 1);
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);

    let box = new THREE.Box3();
    if (obj) {
      box.setFromObject(obj, true);
    }
    if (box.isEmpty()) {
      const origin = obj ? obj.position : new THREE.Vector3();
      box = new THREE.Box3(
        new THREE.Vector3(origin.x - fallbackWidth / 2, origin.y, origin.z - fallbackWidth / 2),
        new THREE.Vector3(origin.x + fallbackWidth / 2, origin.y + fallbackHeight, origin.z + fallbackWidth / 2),
      );
    }

    const size = new THREE.Vector3();
    box.getSize(size);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const corner = new THREE.Vector3();
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          corner.set(x, y, z).project(camera);
          const px = (corner.x * 0.5 + 0.5) * width;
          const py = (-corner.y * 0.5 + 0.5) * height;
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
      }
    }

    const screenRect = {
      left: Number(minX.toFixed(1)),
      top: Number(minY.toFixed(1)),
      right: Number(maxX.toFixed(1)),
      bottom: Number(maxY.toFixed(1)),
      width: Number(Math.max(0, maxX - minX).toFixed(1)),
      height: Number(Math.max(0, maxY - minY).toFixed(1)),
    };

    return {
      heightM: Number(size.y.toFixed(3)),
      widthM: Number(size.x.toFixed(3)),
      depthM: Number(size.z.toFixed(3)),
      boxMin: {
        x: Number(box.min.x.toFixed(3)),
        y: Number(box.min.y.toFixed(3)),
        z: Number(box.min.z.toFixed(3)),
      },
      boxMax: {
        x: Number(box.max.x.toFixed(3)),
        y: Number(box.max.y.toFixed(3)),
        z: Number(box.max.z.toFixed(3)),
      },
      screenRect,
      screenHeightPx: screenRect.height,
    };
  }

  function getDebugMetrics() {
    const width = Math.max(container.clientWidth || 1, 1);
    const height = Math.max(container.clientHeight || 1, 1);
    const heroTarget = heroVrm && heroVrm.scene ? heroVrm.scene : heroAnchor;
    const heroMetrics = measureObjectScreenMetrics(heroTarget, ARENA_CONFIG.hero.approxHeight, 0.7);
    const monsterTarget = activeMonster ? activeMonster.root : monsterAnchor;
    const monsterMetrics = measureObjectScreenMetrics(
      monsterTarget,
      getMonsterHeight(activeMonster?.id),
      1.2,
    );

    return {
      viewport: { width, height },
      hero: heroMetrics,
      monster: {
        id: activeMonster?.id || null,
        isGlb: Boolean(activeMonster?.isCachedGlb),
        ...monsterMetrics,
      },
      heightRatio:
        heroMetrics.heightM > 0
          ? Number((monsterMetrics.heightM / heroMetrics.heightM).toFixed(3))
          : 0,
    };
  }

  function projectToScreen(targetKind) {
    const width = Math.max(container.clientWidth || 1, 1);
    const height = Math.max(container.clientHeight || 1, 1);

    if (targetKind === 'heroHead') {
      projVec.copy(getHeroHeadWorldPos());
    } else {
      const mH = getMonsterHeight(activeMonster?.id);
      projVec.set(
        monsterAnchor.position.x,
        monsterAnchor.position.y + mH + 0.18,
        monsterAnchor.position.z,
      );
    }

    camera.updateMatrixWorld(true);
    projVec.project(camera);
    const px = ndcToContainerPx(projVec.x, projVec.y, width, height);
    return { x: px.x, y: px.y, visible: projVec.z >= -1 && projVec.z <= 1 };
  }

  let handCloseupActive = false;
  const closeupTargetVec = new THREE.Vector3();

  function isReducedMotionPreferred() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function applyHandCloseupCamera() {
    if (!handCloseupActive) return;
    if (attachedWeapon?.group) {
      attachedWeapon.group.updateWorldMatrix(true, false);
      attachedWeapon.group.getWorldPosition(closeupTargetVec);
    } else {
      closeupTargetVec.set(ARENA_CONFIG.hero.x, 0.95, ARENA_CONFIG.hero.z);
    }
    const weaponId = attachedWeapon?.grip?.weaponId || resolveWeaponId(heroJob);
    const camCfg = computeHandCloseupCamera(closeupTargetVec, { weaponId });
    camera.fov = camCfg.fov;
    camera.position.set(camCfg.position.x, camCfg.position.y, camCfg.position.z);
    camera.lookAt(camCfg.lookAt.x, camCfg.lookAt.y, camCfg.lookAt.z);
    camera.updateProjectionMatrix();
  }

  function setHandCloseup(enabled) {
    handCloseupActive = Boolean(enabled);
    if (handCloseupActive) {
      applyHandCloseupCamera();
    } else {
      syncSize();
    }
    if (!disposed) {
      renderer.render(scene, camera);
    }
    return handCloseupActive;
  }

  // Responsive sizing via ResizeObserver + window fallback (adapts portrait camera FOV/distance automatically)
  function syncSize() {
    if (disposed) return;
    const w = Math.max(container.clientWidth || 0, 1);
    const h = Math.max(container.clientHeight || 0, 1);
    if (w <= 1 || h <= 1) return;
    const aspect = w / h;
    const nextCam = computeArenaCamera(ARENA_CONFIG, aspect);
    camera.aspect = aspect;
    baseCamPos.set(nextCam.position.x, nextCam.position.y, nextCam.position.z);
    baseCamTarget.set(nextCam.target.x, nextCam.target.y, nextCam.target.z);
    if (handCloseupActive) {
      applyHandCloseupCamera();
    } else {
      camera.fov = nextCam.fov;
      if (!cameraShake) {
        camera.position.copy(baseCamPos);
        camera.lookAt(baseCamTarget);
      }
      camera.updateProjectionMatrix();
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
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
    const reducedMotion = isReducedMotionPreferred();

    // Hero animator -> finger grip override -> vrm.update(delta) so idle/cast never overwrite curled fingers
    animator.update(delta);
    applyHandFingerGrip();
    if (heroVrm) {
      heroVrm.update(delta);
    }
    if (attachedWeapon) {
      weaponElapsed += delta;
      const wId = attachedWeapon.grip?.weaponId;
      const curState = animator.current;

      if (wId === 'book' && attachedWeapon.basePos && attachedWeapon.baseRot) {
        const isBookCasting = curState === 'castBook' || curState === 'cast';
        const targetCastBlend = isBookCasting ? 1 : 0;
        const prevCastBlend = Number(attachedWeapon.castBlend) || 0;
        const nextCastBlend =
          reducedMotion
            ? targetCastBlend
            : prevCastBlend + (targetCastBlend - prevCastBlend) * Math.min(1, delta * 8.5);
        attachedWeapon.castBlend = nextCastBlend;

        const off = sampleFloatingBookOffset(weaponElapsed, {
          reducedMotion,
          castBlend: nextCastBlend,
        });
        attachedWeapon.group.position.set(
          attachedWeapon.basePos.x + off.dx,
          attachedWeapon.basePos.y + off.dy,
          attachedWeapon.basePos.z + off.dz,
        );
        attachedWeapon.group.rotation.set(
          attachedWeapon.baseRot.x,
          attachedWeapon.baseRot.y + off.dRotY,
          attachedWeapon.baseRot.z + off.dRotZ,
        );
        if (Array.isArray(attachedWeapon.flipPages)) {
          attachedWeapon.flipPages.forEach((pivot, idx) => {
            if (isBookCasting && !reducedMotion) {
              // Rapid full page flips sweeping from right page (+0.22) over top to left page (PI - 0.22)
              const phase = (weaponElapsed * 5.2 + idx * 0.33) % 1;
              pivot.rotation.z = 0.22 + phase * (Math.PI - 0.44);
            } else {
              const angle = sampleBookPageFlip(weaponElapsed + idx * 0.16, {
                casting: isBookCasting,
                reducedMotion,
              });
              pivot.rotation.z = 0.24 + idx * 0.1 + Math.abs(angle) * 0.65;
            }
          });
        }
        if (attachedWeapon.pageMat) {
          attachedWeapon.pageMat.emissiveIntensity = isBookCasting ? 1.5 : 0.78;
        }
      }

      if (wId === 'bow' && attachedWeapon.nockedArrow) {
        const showArrow = isBowArrowVisible(curState) && !arrowInFlight;
        attachedWeapon.nockedArrow.visible = showArrow;
        if (showArrow && Number.isFinite(attachedWeapon.nockedArrowBaseZ)) {
          const drawPull = reducedMotion ? 0 : Math.sin(weaponElapsed * 10) * 0.035;
          attachedWeapon.nockedArrow.position.z = attachedWeapon.nockedArrowBaseZ - Math.abs(drawPull);
        }
      }

      if (wId === 'sword' && attachedWeapon.bladeRuneMat) {
        let glowSample;
        if (swordGlowPulse) {
          swordGlowPulse.elapsed += delta;
          glowSample = sampleSwordRuneGlow(swordGlowPulse.elapsed, {
            durationSec: swordGlowPulse.duration,
            crit: swordGlowPulse.crit,
            reducedMotion: swordGlowPulse.reducedMotion || reducedMotion,
          });
          if (swordGlowPulse.elapsed >= swordGlowPulse.duration) {
            swordGlowPulse = null;
          }
        } else {
          glowSample = sampleSwordRuneGlow(-1);
        }
        attachedWeapon.bladeRuneMat.emissiveIntensity = glowSample.emissiveIntensity;
        SWORD_TMP_COLOR.copy(SWORD_TEAL_COLOR).lerp(SWORD_GOLD_COLOR, glowSample.critBlend);
        attachedWeapon.bladeRuneMat.emissive.copy(SWORD_TMP_COLOR);

        if (attachedWeapon.critAuraMesh && attachedWeapon.critAuraMat) {
          const showAura = glowSample.auraOpacity > 0.01;
          attachedWeapon.critAuraMesh.visible = showAura;
          if (showAura) {
            attachedWeapon.critAuraMat.opacity = glowSample.auraOpacity;
            attachedWeapon.critAuraMat.color.copy(SWORD_TMP_COLOR);
            attachedWeapon.critAuraMesh.scale.set(glowSample.auraScale, 1, glowSample.auraScale);
          }
        }
      }

      if (attachedWeapon.animatedPart && !reducedMotion) {
        attachedWeapon.animatedPart.rotation.y += delta * 2.2;
      }
    }

    if (activeMonster) {
      applyMonsterSample(monsterAnimCtrl.update(delta), delta);
    }

    if (bossAura) {
      bossAura.elapsed += delta;
      if (!reducedMotion) {
        const speed = bossAura.phase2 ? 5.2 : 2.2;
        const pulse = Math.sin(bossAura.elapsed * speed);
        const baseScale = bossAura.phase2 ? 1.12 : 1.0;
        bossAura.ringMesh.scale.setScalar(baseScale + pulse * (bossAura.phase2 ? 0.1 : 0.05));
        bossAura.haloMesh.rotation.y += delta * (bossAura.phase2 ? 1.8 : 0.6);
        bossAura.ringMat.opacity = (bossAura.phase2 ? 0.76 : 0.5) + pulse * 0.14;
      }
    }

    if (activeFx.size > 0) {
      for (const fx of Array.from(activeFx)) {
        fx.update(delta);
      }
    }

    if (handCloseupActive) {
      applyHandCloseupCamera();
    } else if (cameraShake) {
      cameraShake.elapsed += delta;
      if (cameraShake.elapsed >= cameraShake.duration) {
        cameraShake = null;
        camera.position.copy(baseCamPos);
      } else {
        const off = sampleCameraShake(
          cameraShake.elapsed,
          cameraShake.duration,
          cameraShake.amplitude,
        );
        camera.position.set(baseCamPos.x + off.x, baseCamPos.y + off.y, baseCamPos.z);
      }
      camera.lookAt(baseCamTarget);
    }

    renderer.render(scene, camera);
    perfMeter.sample(rawDelta);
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
    cameraShake = null;
    stopDodgeRing();
    for (const fx of Array.from(activeFx)) {
      fx.cleanup();
    }
    activeFx.clear();
    clearActiveMonster();

    // Detach and dispose temporary job weapon before detaching reusable VRM
    if (attachedWeapon) {
      if (attachedWeapon.parentBone && attachedWeapon.group.parent === attachedWeapon.parentBone) {
        attachedWeapon.parentBone.remove(attachedWeapon.group);
      }
      disposeObjectSubtree(attachedWeapon.group, attachedWeapon.extraTextures || []);
      attachedWeapon = null;
    }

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
    launchProjectile,
    launchArrow,
    spawnSwordSlashTrail,
    spawnBookLettersGather,
    launchClassAttack,
    spawnHealParticles,
    startDodgeRing,
    stopDodgeRing,
    shakeCamera,
    projectToScreen,
    getDebugMetrics,
    setHandCloseup,
    setBossPhase2,
    pulseWeaponGlow,
    dispose,
  };
}
