// 3D anime-toon actors and environment builders for Starting Village (起始之村).
// Uses Three.js r160 geometric primitives + MeshToonMaterial + inverted-hull black outlines (no shadows).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { monsterName, t } from '../core/i18n.js';
import {
  getHandGripFingerPose,
  resolveWeaponId,
  sampleBookPageFlip,
  sampleFloatingBookOffset,
} from '../three-d/arena-math.js';
import { createHeroAnimator } from '../three-d/hero-animator.js';
import { createSlimeRig } from '../three-d/slime-rig.js';
import { SLIME_VARIANTS, SLIME_VILLAGE_SCALE } from '../three-d/slime-math.js';
import {
  DAILY_GATE_CONFIG,
  NPC_PROPORTIONS,
  computeNpcAttention,
  sampleBirdCircle,
  sampleButterflyOrbit,
  sampleFountainSplash,
  sampleVillagerPatrol,
} from './world-math.js';
import { WORLD_SIGNS } from './world-english.js';
import {
  GAIT,
  advanceGaitPhase,
  blendTowards,
  sampleGaitAngles,
  smoothAngle,
  turnLeanAngle,
  wrapAngle,
} from '../three-d/gait.js';
import {
  UI_PALETTE,
  VILLAGERS,
  VILLAGER_PROPORTIONS,
  VILLAGER_WAVE_RADIUS,
  isHeroInWaveRange,
} from './villagers-data.js';

const OUTLINE_COLOR = 0x101626;

let sharedGradientMap = null;
let sharedOutlineMat = null;

export function getToonGradientMap() {
  if (sharedGradientMap) return sharedGradientMap;
  // Crisp 3-step anime cel-shading ramp in RGBAFormat (DataTexture, no external image).
  const data = new Uint8Array([
    98, 98, 98, 255,
    182, 182, 182, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedGradientMap = tex;
  return sharedGradientMap;
}

function getOutlineMaterial() {
  if (!sharedOutlineMat) {
    sharedOutlineMat = new THREE.MeshBasicMaterial({
      color: OUTLINE_COLOR,
      side: THREE.BackSide,
    });
  }
  return sharedOutlineMat;
}

export function makeToonMaterial(color, extra = {}) {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getToonGradientMap(),
    ...extra,
  });
}

export function addToonOutline(mesh, scale = 1.05, outlineMat = null) {
  const outline = new THREE.Mesh(mesh.geometry, outlineMat || getOutlineMaterial());
  outline.scale.setScalar(scale);
  outline.userData.isOutline = true;
  outline.raycast = () => {};
  mesh.add(outline);
  return outline;
}

export function makeToonMesh(
  geometry,
  color,
  { outline = true, outlineScale = 1.05, outlineMaterial = null, ...matOpts } = {},
) {
  const mesh = new THREE.Mesh(geometry, makeToonMaterial(color, matOpts));
  if (outline) {
    addToonOutline(mesh, outlineScale, outlineMaterial);
  }
  return mesh;
}

function normalizeGeometryForMerge(rawGeo) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  g.clearGroups();
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const posAttr = g.getAttribute('position');
  if (!g.getAttribute('uv') && posAttr) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  return g;
}

function mergeTransformedParts(parts) {
  const geos = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();
  for (const part of parts) {
    const g = normalizeGeometryForMerge(part.geo);
    pos.set(part.x || 0, part.y || 0, part.z || 0);
    euler.set(part.rx || 0, part.ry || 0, part.rz || 0);
    quat.setFromEuler(euler);
    scale.set(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1);
    mat4.compose(pos, quat, scale);
    g.applyMatrix4(mat4);
    geos.push(g);
  }
  const merged = geos.length > 0 ? mergeGeometries(geos, false) : null;
  for (const g of geos) g.dispose();
  return merged;
}

function getStaticMaterialBucketKey(mat, { isOutline, castShadow, receiveShadow }) {
  if (isOutline) return '__outline__';
  const colorHex = mat?.color ? mat.color.getHexString() : 'none';
  const emissiveHex = mat?.emissive ? mat.emissive.getHexString() : 'none';
  const emissiveInt = Number(mat?.emissiveIntensity || 0).toFixed(2);
  const mapId = mat?.map ? mat.map.uuid : 'nomap';
  const side = mat?.side ?? THREE.FrontSide;
  const transp = mat?.transparent ? 1 : 0;
  return `${mat?.type || 'mat'}|${colorHex}|${emissiveHex}|${emissiveInt}|${mapId}|s${side}|t${transp}|c${castShadow ? 1 : 0}|r${receiveShadow ? 1 : 0}`;
}

export function mergeStaticGroupByMaterial(sourceGroup, targetParent) {
  sourceGroup.updateMatrixWorld(true);
  const buckets = new Map();
  const lineSegmentsCoords = [];
  const disposableGeos = new Set();

  sourceGroup.traverse((obj) => {
    if (obj.isLine && obj.geometry) {
      const posAttr = obj.geometry.getAttribute('position');
      if (posAttr && posAttr.count >= 2) {
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        for (let i = 0; i < posAttr.count - 1; i += 1) {
          a.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
          b.fromBufferAttribute(posAttr, i + 1).applyMatrix4(obj.matrixWorld);
          lineSegmentsCoords.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
      disposableGeos.add(obj.geometry);
      return;
    }
    if (!obj.isMesh || !obj.geometry || !obj.material) return;
    if (Array.isArray(obj.material) || obj.material.visible === false) return;

    const isOutline = Boolean(obj.userData?.isOutline);
    const castShadow = isOutline ? false : Boolean(obj.castShadow);
    const receiveShadow = isOutline ? false : Boolean(obj.receiveShadow);
    const mat = isOutline ? getOutlineMaterial() : obj.material;
    const key = getStaticMaterialBucketKey(mat, { isOutline, castShadow, receiveShadow });

    const g = normalizeGeometryForMerge(obj.geometry);
    g.applyMatrix4(obj.matrixWorld);
    disposableGeos.add(obj.geometry);

    if (!buckets.has(key)) {
      buckets.set(key, {
        material: mat,
        castShadow,
        receiveShadow,
        isOutline,
        geos: [],
      });
    }
    buckets.get(key).geos.push(g);
  });

  const mergedMeshes = [];
  for (const bucket of buckets.values()) {
    const mergedGeo = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!mergedGeo) continue;
    const mesh = new THREE.Mesh(mergedGeo, bucket.material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    if (bucket.isOutline) mesh.userData.isOutline = true;
    mesh.raycast = () => {};
    targetParent.add(mesh);
    mergedMeshes.push(mesh);
  }

  if (lineSegmentsCoords.length > 0) {
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineSegmentsCoords, 3));
    const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x475569 }));
    lines.raycast = () => {};
    targetParent.add(lines);
  }

  for (const g of disposableGeos) {
    g.dispose?.();
  }

  return mergedMeshes;
}

export function createNameplate(label, accent = '#38bdf8') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Rounded dark pill background
    const x = 24;
    const y = 18;
    const w = canvas.width - 48;
    const h = canvas.height - 36;
    const r = 28;

    ctx.fillStyle = 'rgba(11, 17, 32, 0.86)';
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();

    ctx.lineWidth = 5;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 32px "Segoe UI", "Roboto", "Noto Sans", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2, w - 28);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.8, 0.62, 1);
  sprite.raycast = () => {};
  return { sprite, texture };
}

function buildChibiHumanoid({ hairColor, outfitColor, accentColor = '#f5b942', job = null, hasWizardHat = false }) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hairMat = makeToonMaterial(hairColor);
  const outfitMat = makeToonMaterial(outfitColor);
  const skinMat = makeToonMaterial('#fde2c4');
  const bootMat = makeToonMaterial('#2b2d3b');
  const accentMat = makeToonMaterial(accentColor);

  // Legs (with pivots for walk stride)
  const legGeo = new THREE.CapsuleGeometry(0.1, 0.22, 4, 8);
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.13, 0.34, 0);
  const leftLeg = new THREE.Mesh(legGeo, bootMat);
  leftLeg.position.y = -0.16;
  addToonOutline(leftLeg, 1.08);
  leftLegPivot.add(leftLeg);
  bodyPivot.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.13, 0.34, 0);
  const rightLeg = new THREE.Mesh(legGeo, bootMat);
  rightLeg.position.y = -0.16;
  addToonOutline(rightLeg, 1.08);
  rightLegPivot.add(rightLeg);
  bodyPivot.add(rightLegPivot);

  // Torso (capsule)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.36, 6, 12), outfitMat);
  torso.position.y = 0.72;
  addToonOutline(torso, 1.06);
  bodyPivot.add(torso);

  // Belt / scarf accent
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.295, 0.1, 12), accentMat);
  belt.position.y = 0.57;
  addToonOutline(belt, 1.05);
  bodyPivot.add(belt);

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.085, 0.22, 4, 8);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.34, 0.88, 0);
  const leftArm = new THREE.Mesh(armGeo, outfitMat);
  leftArm.position.y = -0.14;
  addToonOutline(leftArm, 1.08);
  leftArmPivot.add(leftArm);
  bodyPivot.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.34, 0.88, 0);
  const rightArm = new THREE.Mesh(armGeo, outfitMat);
  rightArm.position.y = -0.14;
  addToonOutline(rightArm, 1.08);
  rightArmPivot.add(rightArm);
  bodyPivot.add(rightArmPivot);

  // Head (chibi proportion)
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.38;
  bodyPivot.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.41, 16, 14), skinMat);
  addToonOutline(head, 1.05);
  headGroup.add(head);

  // Hair cap + front bangs + back hair volume
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.435, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  hairCap.position.y = 0.03;
  addToonOutline(hairCap, 1.045);
  headGroup.add(hairCap);

  const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.22), hairMat);
  backHair.position.set(0, -0.08, -0.28);
  addToonOutline(backHair, 1.05);
  headGroup.add(backHair);

  // Eyes (facing +Z)
  const eyeGeo = new THREE.SphereGeometry(0.052, 8, 8);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.14, -0.02, 0.38);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.14, -0.02, 0.38);
  headGroup.add(leftEye, rightEye);

  // Wizard hat for mentor NPC
  if (hasWizardHat) {
    const brim = makeToonMesh(new THREE.CylinderGeometry(0.62, 0.66, 0.07, 16), '#3b2466');
    brim.position.y = 0.36;
    const cone = makeToonMesh(new THREE.ConeGeometry(0.38, 0.72, 14), '#4c2d85');
    cone.position.y = 0.72;
    cone.rotation.z = -0.1;
    headGroup.add(brim, cone);
  }

  // Job equipment prop container
  const propGroup = new THREE.Group();
  bodyPivot.add(propGroup);

  function setJobProp(jobId) {
    while (propGroup.children.length > 0) {
      propGroup.remove(propGroup.children[0]);
    }
    if (jobId === 'mage') {
      const staff = makeToonMesh(new THREE.CylinderGeometry(0.035, 0.04, 1.25, 8), '#7c4a2d');
      staff.position.set(0.44, 0.88, 0.08);
      const orb = makeToonMesh(new THREE.OctahedronGeometry(0.14, 0), '#38bdf8', {
        emissive: '#0284c7',
        emissiveIntensity: 0.35,
      });
      orb.position.set(0.44, 1.56, 0.08);
      propGroup.add(staff, orb);
    } else if (jobId === 'archer') {
      const bow = makeToonMesh(new THREE.TorusGeometry(0.36, 0.038, 8, 14, Math.PI * 1.15), '#8c5a2b');
      bow.position.set(-0.08, 0.84, -0.34);
      bow.rotation.z = Math.PI * 0.4;
      propGroup.add(bow);
    } else if (jobId === 'swordsman') {
      const blade = makeToonMesh(new THREE.BoxGeometry(0.09, 0.92, 0.04), '#cbd5e1');
      blade.position.set(0.05, 0.96, -0.34);
      blade.rotation.z = -0.38;
      const hilt = makeToonMesh(new THREE.BoxGeometry(0.28, 0.07, 0.07), '#f5b942');
      hilt.position.set(-0.11, 0.58, -0.34);
      hilt.rotation.z = -0.38;
      propGroup.add(blade, hilt);
    }
  }

  if (job) {
    setJobProp(job);
  }

  return {
    root,
    bodyPivot,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
    hairMat,
    outfitMat,
    setJobProp,
  };
}

export function createPlayerActor(profile, { buildWeaponFn = null } = {}) {
  const root = new THREE.Group();
  const rig = buildChibiHumanoid({
    hairColor: profile?.hair || '#262b38',
    outfitColor: profile?.outfit || '#254a8a',
    accentColor: '#f5b942',
    job: profile?.job || 'swordsman',
  });
  root.add(rig.root);

  const vrmHost = new THREE.Group();
  vrmHost.name = 'kr-village-hero-vrm-host';
  root.add(vrmHost);

  // Ground indicator ring beneath player
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.38, 0.5, 24),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.raycast = () => {};
  root.add(ring);

  let activeJob = profile?.job || 'swordsman';
  let activeVrm = null;
  let vrmAnimator = null;
  let attachedWeapon = null;
  let weaponElapsed = 0;

  function disposeVillageWeapon() {
    if (!attachedWeapon) return;
    if (attachedWeapon.parentNode && attachedWeapon.group.parent === attachedWeapon.parentNode) {
      attachedWeapon.parentNode.remove(attachedWeapon.group);
    }
    attachedWeapon.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose?.();
      }
    });
    for (const tex of attachedWeapon.extraTextures || []) {
      tex?.dispose?.();
    }
    attachedWeapon = null;
  }

  function applyFingerGrip() {
    if (!activeVrm?.humanoid || !attachedWeapon?.fingerPose) return;
    for (const [boneName, rot] of Object.entries(attachedWeapon.fingerPose)) {
      const node = activeVrm.humanoid.getNormalizedBoneNode?.(boneName);
      if (node && node.rotation) {
        node.rotation.set(rot.x, rot.y, rot.z);
      }
    }
  }

  function mountWeaponForVrm(vrm, job) {
    disposeVillageWeapon();
    if (!vrm || typeof buildWeaponFn !== 'function') return;
    const forwardSign = vrm.meta?.metaVersion === '0' ? -1 : 1;
    const built = buildWeaponFn(job, forwardSign);
    const { grip } = built;
    let parentNode = null;
    if (grip.attachTarget === 'heroAnchor') {
      parentNode = vrmHost;
    } else if (vrm.humanoid) {
      parentNode =
        vrm.humanoid.getNormalizedBoneNode?.(grip.attachTarget) ||
        vrm.humanoid.getRawBoneNode?.(grip.attachTarget) ||
        null;
    }
    if (!parentNode) return;
    parentNode.add(built.group);
    const fingerPose = grip.gripHand ? getHandGripFingerPose(grip.gripHand, forwardSign) : null;
    attachedWeapon = {
      ...built,
      parentNode,
      fingerPose,
      basePos: { ...grip.position },
      baseRot: { ...grip.rotation },
      weaponId: resolveWeaponId(job),
    };
  }

  function attachVrm(vrm, jobOverride = null) {
    if (!vrm || !vrm.scene) {
      rig.root.visible = true;
      return false;
    }
    if (jobOverride) activeJob = jobOverride;
    if (vrm.scene.parent && vrm.scene.parent !== vrmHost) {
      vrm.scene.parent.remove(vrm.scene);
    }
    vrm.scene.position.set(0, 0, 0);
    vrm.scene.rotation.set(0, 0, 0);
    vrm.scene.traverse((obj) => {
      if (obj.isMesh && !obj.userData?.isOutline) {
        obj.castShadow = true;
      }
    });
    if (vrm.scene.parent !== vrmHost) {
      vrmHost.add(vrm.scene);
    }
    activeVrm = vrm;
    vrmAnimator = createHeroAnimator(vrm);
    mountWeaponForVrm(vrm, activeJob);
    vrmAnimator.update(0);
    applyFingerGrip();
    vrm.update?.(0);
    rig.root.visible = false;
    return true;
  }

  function ensureVrmAttached(vrm) {
    const candidate = vrm || activeVrm;
    if (!candidate || !candidate.scene) {
      rig.root.visible = true;
      return false;
    }
    if (candidate.scene.parent !== vrmHost || !vrmAnimator) {
      return attachVrm(candidate, activeJob);
    }
    if (!attachedWeapon || attachedWeapon.weaponId !== resolveWeaponId(activeJob)) {
      mountWeaponForVrm(candidate, activeJob);
    }
    rig.root.visible = false;
    return true;
  }

  function detachVrm() {
    disposeVillageWeapon();
    if (activeVrm?.scene && activeVrm.scene.parent === vrmHost) {
      vrmHost.remove(activeVrm.scene);
    }
    activeVrm = null;
    vrmAnimator = null;
    rig.root.visible = true;
  }

  return {
    group: root,
    vrmHost,
    attachVrm,
    ensureVrmAttached,
    detachVrm,
    hasVrm() {
      return Boolean(activeVrm && activeVrm.scene && activeVrm.scene.parent === vrmHost);
    },
    updateAppearance(nextProfile) {
      if (nextProfile?.hair) rig.hairMat.color.set(nextProfile.hair);
      if (nextProfile?.outfit) rig.outfitMat.color.set(nextProfile.outfit);
      if (nextProfile?.job) {
        const nextJob = nextProfile.job;
        rig.setJobProp(nextJob);
        if (nextJob !== activeJob) {
          activeJob = nextJob;
          if (activeVrm && activeVrm.scene?.parent === vrmHost) {
            mountWeaponForVrm(activeVrm, activeJob);
          }
        }
      }
    },
    update(dt, { moving = false, reducedMotion = false, speed, turnRate = 0 } = {}) {
      if (!activeVrm || !vrmAnimator || activeVrm.scene.parent !== vrmHost) return;
      vrmAnimator.setLocomotion({ moving: Boolean(moving), speed, turnRate });
      vrmAnimator.update(dt);
      applyFingerGrip();
      activeVrm.update?.(dt);

      if (attachedWeapon) {
        weaponElapsed += dt;
        const wId = attachedWeapon.grip?.weaponId;
        if (wId === 'book' && attachedWeapon.basePos && attachedWeapon.baseRot) {
          const off = sampleFloatingBookOffset(weaponElapsed, { reducedMotion });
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
              const ang = sampleBookPageFlip(weaponElapsed + idx * 0.16, {
                casting: false,
                reducedMotion,
              });
              pivot.rotation.z = 0.24 + idx * 0.1 + Math.abs(ang) * 0.65;
            });
          }
        }
        if (wId === 'bow' && attachedWeapon.nockedArrow) {
          attachedWeapon.nockedArrow.visible = false;
        }
        if (attachedWeapon.animatedPart && !reducedMotion) {
          attachedWeapon.animatedPart.rotation.y += dt * 2.2;
        }
      }
    },
    animateWalk(phase, moving) {
      if (vrmAnimator && activeVrm && activeVrm.scene.parent === vrmHost) {
        return; // VRM gait is driven by update() with real ground speed
      }
      if (!moving) {
        rig.leftLegPivot.rotation.x = 0;
        rig.rightLegPivot.rotation.x = 0;
        rig.leftArmPivot.rotation.x = 0;
        rig.rightArmPivot.rotation.x = 0;
        rig.bodyPivot.position.y = 0;
        return;
      }
      const swing = Math.sin(phase) * 0.65;
      rig.leftLegPivot.rotation.x = swing;
      rig.rightLegPivot.rotation.x = -swing;
      rig.leftArmPivot.rotation.x = -swing * 0.65;
      rig.rightArmPivot.rotation.x = swing * 0.65;
      rig.bodyPivot.position.y = Math.abs(Math.cos(phase)) * 0.08;
    },
  };
}

function buildStylizedNpcHumanoid({
  hairColor,
  outfitColor,
  accentColor = '#f5b942',
  hasWizardHat = false,
  scale = 1,
}) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  root.scale.setScalar(scale);

  const hairMat = makeToonMaterial(hairColor);
  const outfitMat = makeToonMaterial(outfitColor);
  const skinMat = makeToonMaterial('#fde2c4');
  const bootMat = makeToonMaterial('#2b2d3b');
  const pantsMat = makeToonMaterial('#334155');
  const accentMat = makeToonMaterial(accentColor);

  // Clear stylized legs (thighs + boots, ~0.62m tall; no tiny per-part outlines to keep draw calls low)
  const legUpperGeo = new THREE.CylinderGeometry(0.082, 0.072, 0.34, 8);
  const bootGeo = new THREE.CylinderGeometry(0.072, 0.084, 0.3, 8);

  const makeLeg = (xOff) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 0.62, 0);
    const thigh = new THREE.Mesh(legUpperGeo, pantsMat);
    thigh.position.y = -0.17;
    thigh.userData.skipShadow = true;
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.y = -0.47;
    boot.userData.skipShadow = true;
    pivot.add(thigh, boot);
    return pivot;
  };
  const leftLegPivot = makeLeg(-0.12);
  const rightLegPivot = makeLeg(0.12);
  bodyPivot.add(leftLegPivot, rightLegPivot);

  // Merged torso + tunic skirt into 1 draw call (with single toon outline + shadow caster)
  const torsoRaw = new THREE.CylinderGeometry(0.21, 0.17, 0.56, 10);
  const skirtRaw = new THREE.CylinderGeometry(0.19, 0.27, 0.24, 10);
  const tunicGeo = mergeTransformedParts([
    { geo: torsoRaw, y: 0.92 },
    { geo: skirtRaw, y: 0.64 },
  ]);
  torsoRaw.dispose();
  skirtRaw.dispose();
  const tunic = new THREE.Mesh(tunicGeo, outfitMat);
  addToonOutline(tunic, 1.045);
  bodyPivot.add(tunic);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 10), accentMat);
  belt.position.y = 0.76;
  belt.userData.skipShadow = true;
  bodyPivot.add(belt);

  // Clear shoulders, arms, and hands
  const armGeo = new THREE.CapsuleGeometry(0.062, 0.32, 4, 8);
  const handGeo = new THREE.SphereGeometry(0.064, 8, 8);
  const makeArm = (xOff) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 1.15, 0);
    const sleeve = new THREE.Mesh(armGeo, outfitMat);
    sleeve.position.y = -0.2;
    sleeve.userData.skipShadow = true;
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.43;
    hand.userData.skipShadow = true;
    pivot.add(sleeve, hand);
    return pivot;
  };
  const leftArmPivot = makeArm(-0.27);
  const rightArmPivot = makeArm(0.27);
  bodyPivot.add(leftArmPivot, rightArmPivot);

  // Neck + smaller refined head (NPC_PROPORTIONS.headRadius = 0.24)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 8), skinMat);
  neck.position.y = 1.24;
  neck.userData.skipShadow = true;
  bodyPivot.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.48;
  bodyPivot.add(headGroup);

  const r = NPC_PROPORTIONS.headRadius;
  const head = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), skinMat);
  addToonOutline(head, 1.05);
  headGroup.add(head);

  // Merged hair cap + back hair into 1 mesh
  const hairCapRaw = new THREE.SphereGeometry(r * 1.08, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const backHairRaw = new THREE.BoxGeometry(r * 1.65, r * 1.25, r * 0.6);
  const hairMergedGeo = mergeTransformedParts([
    { geo: hairCapRaw, y: 0.02 },
    { geo: backHairRaw, y: -0.05, z: -r * 0.68 },
  ]);
  hairCapRaw.dispose();
  backHairRaw.dispose();
  const hairMesh = new THREE.Mesh(hairMergedGeo, hairMat);
  hairMesh.userData.skipShadow = true;
  headGroup.add(hairMesh);

  // Merged pair of eyes into 1 mesh
  const eyeRaw = new THREE.SphereGeometry(0.032, 8, 8);
  const eyesGeo = mergeTransformedParts([
    { geo: eyeRaw, x: -0.085, y: -0.01, z: r * 0.92 },
    { geo: eyeRaw, x: 0.085, y: -0.01, z: r * 0.92 },
  ]);
  eyeRaw.dispose();
  const eyesMesh = new THREE.Mesh(eyesGeo, new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  eyesMesh.userData.skipShadow = true;
  headGroup.add(eyesMesh);

  if (hasWizardHat) {
    const brimRaw = new THREE.CylinderGeometry(0.46, 0.5, 0.06, 14);
    const coneRaw = new THREE.ConeGeometry(0.28, 0.58, 12);
    const hatGeo = mergeTransformedParts([
      { geo: brimRaw, y: r * 0.88 },
      { geo: coneRaw, y: r * 0.88 + 0.3, rz: -0.1 },
    ]);
    brimRaw.dispose();
    coneRaw.dispose();
    const hatMesh = new THREE.Mesh(hatGeo, makeToonMaterial('#4c2d85'));
    hatMesh.userData.skipShadow = true;
    headGroup.add(hatMesh);
  }

  return {
    root,
    bodyPivot,
    headGroup,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
  };
}

function createQuestExclamationMarker() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.save();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 7;
    ctx.font = '900 84px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText('!', 64, 68);
    ctx.fillText('!', 64, 68);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.75, 0.75, 1);
  sprite.raycast = () => {};
  return { sprite, texture };
}

export function setInteractHighlight(root, active) {
  if (!root) return;
  let halo = root.userData._krHoverHalo || null;
  if (active && !halo) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.96, 28),
      new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.055;
    ring.raycast = () => {};
    root.add(ring);
    halo = ring;
    root.userData._krHoverHalo = halo;
  }
  if (halo) {
    halo.visible = Boolean(active);
  }
  root.traverse((obj) => {
    if (!obj.isMesh || obj.userData?.isOutline || obj === halo || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || !mat.emissive) continue;
      if (active) {
        if (obj.userData._krBaseEmissive === undefined) {
          obj.userData._krBaseEmissive = mat.emissive.getHex();
          obj.userData._krBaseEmissiveInt = mat.emissiveIntensity || 0;
        }
        mat.emissive.setHex(0x2ec4b6);
        mat.emissiveIntensity = Math.max(0.42, obj.userData._krBaseEmissiveInt || 0);
      } else if (obj.userData._krBaseEmissive !== undefined) {
        mat.emissive.setHex(obj.userData._krBaseEmissive);
        mat.emissiveIntensity = obj.userData._krBaseEmissiveInt || 0;
      }
    }
  });
}

export function createVillageNpcs() {
  const specs = [
    {
      id: 'receptionist',
      labelKey: 'world.npcReceptionist',
      hairColor: '#e5b84b',
      outfitColor: '#9f2c38',
      accentColor: '#f5b942',
      position: new THREE.Vector3(-3.6, 0, -4.4),
      facingY: 0.45,
      hasWizardHat: false,
      badgeColor: '#f5b942',
    },
    {
      id: 'mentor',
      labelKey: 'world.npcMentor',
      hairColor: '#e2e8f0',
      outfitColor: '#4c2d85',
      accentColor: '#38bdf8',
      position: new THREE.Vector3(3.8, 0, -3.6),
      facingY: -0.5,
      hasWizardHat: true,
      badgeColor: '#a78bfa',
    },
  ];

  return specs.map((spec) => {
    const rig = buildStylizedNpcHumanoid({
      hairColor: spec.hairColor,
      outfitColor: spec.outfitColor,
      accentColor: spec.accentColor,
      hasWizardHat: spec.hasWizardHat,
    });
    rig.root.position.copy(spec.position);
    rig.root.rotation.y = spec.facingY;
    rig.root.userData.interact = { kind: 'npc', id: spec.id };

    const questMarker = createQuestExclamationMarker();
    const questBaseY = spec.hasWizardHat ? 2.95 : 2.62;
    questMarker.sprite.position.set(0, questBaseY, 0);
    questMarker.sprite.visible = spec.id === 'receptionist';
    rig.root.add(questMarker.sprite);

    let nameplateSprite = null;
    let nameplateTex = null;
    const setLabel = () => {
      if (nameplateSprite) {
        rig.root.remove(nameplateSprite);
        nameplateTex?.dispose();
      }
      const built = createNameplate(t(spec.labelKey), spec.badgeColor);
      nameplateSprite = built.sprite;
      nameplateTex = built.texture;
      nameplateSprite.position.set(0, spec.hasWizardHat ? 2.55 : 2.18, 0);
      rig.root.add(nameplateSprite);
    };
    setLabel();

    // Invisible tap hitbox cylinder so mobile taps are forgiving
    const hitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 2.2, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.y = 1.1;
    rig.root.add(hitbox);

    let currentFacingY = spec.facingY;

    return {
      id: spec.id,
      group: rig.root,
      position: spec.position,
      refreshLabel: setLabel,
      setHasQuest(flag) {
        questMarker.sprite.visible = Boolean(flag);
      },
      update(dt, elapsedSec, heroPos, { reducedMotion = false } = {}) {
        const attn = computeNpcAttention({
          npcPos: spec.position,
          heroPos,
          baseFacingY: spec.facingY,
          elapsedSec,
        });
        // Shortest-angle smooth turn toward hero when near
        let diff = attn.targetFacingY - currentFacingY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        currentFacingY += diff * Math.min(1, dt * 6.5);
        rig.root.rotation.y = currentFacingY;

        if (!reducedMotion) {
          rig.bodyPivot.position.y = attn.breathOffsetY;
          rig.rightArmPivot.rotation.z = attn.waveArmRaise
            ? attn.waveArmRaise + attn.waveSwing
            : 0.08 + Math.sin(elapsedSec * 1.7) * 0.04;
          rig.leftArmPivot.rotation.z = -0.08 - Math.sin(elapsedSec * 1.7) * 0.04;
          if (questMarker.sprite.visible) {
            questMarker.sprite.position.y = questBaseY + Math.sin(elapsedSec * 3.4) * 0.1;
          }
        }
      },
    };
  });
}

function mergeColoredParts(parts) {
  const geos = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();
  const col = new THREE.Color();
  for (const part of parts) {
    const g = normalizeGeometryForMerge(part.geo);
    pos.set(part.x || 0, part.y || 0, part.z || 0);
    euler.set(part.rx || 0, part.ry || 0, part.rz || 0);
    quat.setFromEuler(euler);
    scale.set(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1);
    mat4.compose(pos, quat, scale);
    g.applyMatrix4(mat4);
    col.set(part.color || '#ffffff');
    const n = g.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geos.push(g);
  }
  const merged = geos.length > 0 ? mergeGeometries(geos, false) : null;
  for (const g of geos) g.dispose();
  return merged;
}

/**
 * Village folk with ~1:5 head/body proportions, blocky hair, big eyes and a cloak or apron.
 * Joints: hip -> knee per leg, shoulder per arm, torso/head groups for twist, lean and nod.
 * Draw calls: 14 per villager (4 leg parts, 2 arms, tunic+outline, cloak/apron, head+outline, hair, eyes, belt).
 */
function buildVillagerRig(cfg) {
  const P = VILLAGER_PROPORTIONS;
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group(); // bob + forward lean + bank (pivot at hips)
  bodyPivot.position.y = P.legLength;
  root.add(bodyPivot);
  const hipsGroup = new THREE.Group(); // pelvis twist (legs hang from it)
  const torsoGroup = new THREE.Group(); // chest twist (torso, arms, head)
  bodyPivot.add(hipsGroup, torsoGroup);

  const legColored = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradientMap() });
  const tunicMat = makeToonMaterial(cfg.tunic);
  const cloakMat = makeToonMaterial(cfg.cloak, { side: THREE.DoubleSide });
  const trimMat = makeToonMaterial(cfg.trim);
  const hairMat = makeToonMaterial(cfg.hair);
  const skinMat = makeToonMaterial(cfg.skin);

  const thighLen = P.legLength * 0.5;
  const shinLen = P.legLength * 0.5;
  const thighGeo = mergeColoredParts([
    { geo: new THREE.CylinderGeometry(0.075, 0.062, thighLen, 8), y: -thighLen / 2, color: '#2b3a4c' },
  ]);
  const shinGeo = mergeColoredParts([
    { geo: new THREE.CylinderGeometry(0.058, 0.05, shinLen * 0.72, 8), y: -shinLen * 0.36, color: '#2b3a4c' },
    { geo: new THREE.CylinderGeometry(0.06, 0.075, shinLen * 0.3, 8), y: -shinLen * 0.85, color: '#3a2a22' },
    { geo: new THREE.BoxGeometry(0.1, 0.05, 0.19), y: -shinLen + 0.025, z: 0.04, color: '#3a2a22' },
  ]);
  const makeLeg = (x) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0, 0);
    const thigh = new THREE.Mesh(thighGeo, legColored);
    const knee = new THREE.Group();
    knee.position.y = -thighLen;
    const shin = new THREE.Mesh(shinGeo, legColored);
    thigh.userData.skipShadow = true;
    shin.userData.skipShadow = true;
    hip.add(thigh, knee);
    knee.add(shin);
    hipsGroup.add(hip);
    return { hip, knee };
  };
  const leftLeg = makeLeg(0.1);
  const rightLeg = makeLeg(-0.1);

  // Tunic (torso + short skirt) with outline
  const tunicGeo = mergeTransformedParts([
    { geo: new THREE.CylinderGeometry(0.17, 0.15, P.torsoHeight, 10), y: P.torsoHeight / 2 },
    { geo: new THREE.CylinderGeometry(0.155, 0.22, 0.22, 10), y: -0.02 },
  ]);
  const tunic = new THREE.Mesh(tunicGeo, tunicMat);
  addToonOutline(tunic, 1.04);
  torsoGroup.add(tunic);

  // Belt / sash in trim colour
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.06, 10), trimMat);
  belt.position.y = 0.1;
  belt.userData.skipShadow = true;
  torsoGroup.add(belt);

  // Cloak (open back drape) or apron (front panel)
  let overlayGeo;
  if (cfg.style === 'apron') {
    overlayGeo = mergeTransformedParts([
      { geo: new THREE.BoxGeometry(0.27, 0.62, 0.035), y: 0.2, z: 0.18, rx: 0.06 },
      { geo: new THREE.BoxGeometry(0.2, 0.2, 0.035), y: 0.56, z: 0.16 },
    ]);
  } else {
    overlayGeo = mergeTransformedParts([
      {
        geo: new THREE.CylinderGeometry(0.23, 0.34, 0.95, 12, 1, true, 1.44, 3.46),
        y: 0.12,
        z: -0.02,
      },
      { geo: new THREE.CylinderGeometry(0.2, 0.2, 0.07, 10), y: 0.56 },
    ]);
  }
  const overlay = new THREE.Mesh(overlayGeo, cloakMat);
  overlay.userData.skipShadow = true;
  torsoGroup.add(overlay);

  // Arms (sleeve + hand merged with vertex colours) hanging from shoulder pivots
  const armLen = 0.5;
  const armGeo = mergeColoredParts([
    { geo: new THREE.CapsuleGeometry(0.05, armLen * 0.7, 4, 8), y: -armLen * 0.36, color: cfg.cloak },
    { geo: new THREE.SphereGeometry(0.056, 8, 8), y: -armLen * 0.86, color: cfg.skin },
  ]);
  const armMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradientMap() });
  const makeArm = (x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, P.torsoHeight - 0.05, 0);
    const mesh = new THREE.Mesh(armGeo, armMat);
    mesh.userData.skipShadow = true;
    pivot.add(mesh);
    torsoGroup.add(pivot);
    return pivot;
  };
  const leftArmPivot = makeArm(0.23);
  const rightArmPivot = makeArm(-0.23);

  // Neck + head
  const headGroup = new THREE.Group();
  const r = P.headRadius;
  headGroup.position.y = P.torsoHeight + P.neckHeight + r * 0.9;
  torsoGroup.add(headGroup);
  const head = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), skinMat);
  addToonOutline(head, 1.05);
  headGroup.add(head);

  // Blocky hair: top block, back block, fringe and side locks
  const hairGeo = mergeTransformedParts([
    { geo: new THREE.BoxGeometry(r * 2.2, r * 0.7, r * 2.2), y: r * 0.78 },
    { geo: new THREE.BoxGeometry(r * 2.2, r * 1.5, r * 0.7), y: r * 0.05, z: -r * 0.85 },
    { geo: new THREE.BoxGeometry(r * 1.9, r * 0.28, r * 0.45), y: r * 0.5, z: r * 0.86 },
    { geo: new THREE.BoxGeometry(r * 0.32, r * 0.95, r * 1.2), x: r * 1.0, y: r * 0.18, z: -r * 0.1 },
    { geo: new THREE.BoxGeometry(r * 0.32, r * 0.95, r * 1.2), x: -r * 1.0, y: r * 0.18, z: -r * 0.1 },
  ]);
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.userData.skipShadow = true;
  headGroup.add(hair);

  // Large eyes with highlights (vertex-coloured, one draw call)
  const eyeGeoA = new THREE.SphereGeometry(0.044, 10, 10);
  const eyeGeoB = new THREE.SphereGeometry(0.014, 6, 6);
  const eyeParts = [];
  for (const sx of [-1, 1]) {
    eyeParts.push({ geo: eyeGeoA, x: sx * r * 0.42, y: -r * 0.05, z: r * 0.9, sz: 0.5, sy: 1.35, color: '#101626' });
    eyeParts.push({ geo: eyeGeoB, x: sx * r * 0.42 + 0.014, y: r * 0.06, z: r * 0.98, color: '#ffffff' });
  }
  const eyesMesh = new THREE.Mesh(
    mergeColoredParts(eyeParts),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  );
  eyesMesh.userData.skipShadow = true;
  headGroup.add(eyesMesh);

  return {
    root,
    bodyPivot,
    hipsGroup,
    torsoGroup,
    headGroup,
    leftLeg,
    rightLeg,
    leftArmPivot,
    rightArmPivot,
  };
}

function createSpeechBubble(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = 480;
    const h = 84;
    const x = 16;
    const y = 8;
    const rad = 26;
    ctx.fillStyle = UI_PALETTE.cream;
    ctx.strokeStyle = UI_PALETTE.gold;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.lineTo(x + w / 2 + 22, y + h);
    ctx.lineTo(x + w / 2, y + h + 22);
    ctx.lineTo(x + w / 2 - 12, y + h);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = UI_PALETTE.navy;
    ctx.font = '700 34px "Segoe UI", "Roboto", "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2 + 2, w - 40);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.2, 0.55, 1);
  sprite.raycast = () => {};
  return { sprite, texture };
}

export function createStrollingVillagers() {
  const group = new THREE.Group();
  group.name = 'kr-strolling-villagers';

  const villagers = VILLAGERS.map((cfg, idx) => {
    const rig = buildVillagerRig(cfg);
    const initPos = sampleVillagerPatrol(idx, 0);
    rig.root.position.set(initPos.x, 0, initPos.z);
    rig.root.rotation.y = initPos.rotY;
    rig.root.traverse((obj) => {
      obj.raycast = () => {};
    });

    const bubble = createSpeechBubble(cfg.greeting.en);
    bubble.sprite.position.set(0, VILLAGER_PROPORTIONS.totalHeight + 0.55, 0);
    bubble.sprite.visible = false;
    rig.root.add(bubble.sprite);

    // Forgiving hit area (hover shows bilingual translation; tap on touch screens)
    const hitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.6, 2.0, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.y = 1.0;
    rig.root.add(hitbox);
    const sign = { id: cfg.id, en: cfg.greeting.en, zh: cfg.greeting.zh, vi: cfg.greeting.vi };
    rig.root.userData.hoverSign = sign;
    rig.root.userData.interact = { kind: 'sign', id: cfg.id, sign };

    group.add(rig.root);
    return {
      rig,
      index: idx,
      bubble,
      localTime: 0,
      speedFactor: 1,
      phase: idx * 1.3,
      yaw: initPos.rotY,
      waveT: 0,
      lastElapsed: null,
    };
  });

  function pose(v, speed, turnLean) {
    const a = sampleGaitAngles(v.phase, speed, turnLean);
    const rig = v.rig;
    const w = Math.min(1, speed / (GAIT.walkSpeed * 0.5));
    rig.bodyPivot.position.y = VILLAGER_PROPORTIONS.legLength + a.hipsY * w;
    rig.bodyPivot.rotation.set(a.spineLean * w, 0, a.spineRoll * w);
    rig.hipsGroup.rotation.set(0, a.hipsYaw * w, a.hipsRoll * w);
    rig.torsoGroup.rotation.set(a.chestLean * w, a.chestYaw * w, a.chestRoll * w);
    rig.headGroup.rotation.set(a.headPitch * w, a.headYaw * w, a.headRoll * w);
    rig.leftLeg.hip.rotation.x = a.leftLeg * w;
    rig.rightLeg.hip.rotation.x = a.rightLeg * w;
    rig.leftLeg.knee.rotation.x = a.leftKnee * w;
    rig.rightLeg.knee.rotation.x = a.rightKnee * w;
    rig.leftArmPivot.rotation.set(a.leftArm * w, 0, 0.09);
    rig.rightArmPivot.rotation.set(a.rightArm * w, 0, -0.09);
  }

  function update(elapsedSec, { reducedMotion = false, heroPos = null } = {}) {
    if (reducedMotion || !group.visible) return;
    for (const v of villagers) {
      const dt = v.lastElapsed === null ? 0 : Math.min(0.1, Math.max(0, elapsedSec - v.lastElapsed));
      v.lastElapsed = elapsedSec;
      const near = heroPos
        ? isHeroInWaveRange(v.rig.root.position, heroPos, VILLAGER_WAVE_RADIUS)
        : false;

      // Stop smoothly while the hero is nearby; resume afterwards
      v.speedFactor = blendTowards(v.speedFactor, near ? 0 : 1, dt, 0.35);
      if (near && v.speedFactor < 0.02) v.speedFactor = 0;
      const patrol = sampleVillagerPatrol(v.index, v.localTime);
      const patrolNext = sampleVillagerPatrol(v.index, v.localTime + 0.5);
      const patrolSpeed = Math.hypot(patrolNext.x - patrol.x, patrolNext.z - patrol.z) / 0.5;
      v.localTime += dt * v.speedFactor;
      const walkSpeed = patrolSpeed * v.speedFactor;

      const s = sampleVillagerPatrol(v.index, v.localTime);
      v.rig.root.position.set(s.x, 0, s.z);

      // Face the hero when waving, otherwise face the walking direction
      let targetYaw = s.rotY;
      if (near && heroPos) {
        targetYaw = Math.atan2(heroPos.x - s.x, heroPos.z - s.z);
      }
      const prevYaw = v.yaw;
      v.yaw = smoothAngle(v.yaw, targetYaw, dt, near ? 5 : 8);
      v.rig.root.rotation.y = v.yaw;
      const turnRate = dt > 0 ? wrapAngle(v.yaw - prevYaw) / dt : 0;

      v.phase = advanceGaitPhase(v.phase, walkSpeed, dt);
      pose(v, walkSpeed, turnLeanAngle(turnRate, walkSpeed));

      // Breathing when standing still + wave with the right arm when the hero passes by
      if (walkSpeed < 0.05) {
        v.rig.bodyPivot.position.y = VILLAGER_PROPORTIONS.legLength + Math.sin(elapsedSec * 2.1 + v.index) * 0.012;
      }
      v.waveT = near && v.speedFactor < 0.3 ? v.waveT + dt : 0;
      if (v.waveT > 0) {
        const raise = Math.min(1, v.waveT / 0.25);
        v.rig.rightArmPivot.rotation.set(0, 0, -(0.09 + raise * 2.35) - Math.sin(v.waveT * 8) * 0.3 * raise);
      }
      v.bubble.sprite.visible = near;
    }
  }

  return { group, villagers, update };
}
export function buildSlimeMesh(colorHex, { ownOutline = false } = {}) {
  const group = new THREE.Group();
  const outlineMaterial = ownOutline
    ? new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide })
    : null;

  const body = makeToonMesh(new THREE.SphereGeometry(0.72, 16, 12), colorHex, { outlineMaterial });
  body.scale.set(1.12, 0.82, 1.08);
  body.position.y = 0.56;
  group.add(body);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const eyeGeo = new THREE.SphereGeometry(0.085, 8, 8);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.22, 0.62, 0.68);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.22, 0.62, 0.68);
  group.add(leftEye, rightEye);

  // Crown crystal
  const gem = makeToonMesh(new THREE.OctahedronGeometry(0.18, 0), '#e0f2fe', { outlineMaterial });
  gem.position.set(0, 1.24, 0);
  group.add(gem);

  return group;
}

function buildGolemMesh() {
  const group = new THREE.Group();

  const legs = makeToonMesh(new THREE.BoxGeometry(0.9, 0.55, 0.65), '#475569');
  legs.position.y = 0.28;
  const torso = makeToonMesh(new THREE.DodecahedronGeometry(0.78, 0), '#64748b');
  torso.position.y = 1.12;
  const core = makeToonMesh(new THREE.OctahedronGeometry(0.24, 0), '#38bdf8', {
    emissive: '#0284c7',
    emissiveIntensity: 0.45,
  });
  core.position.set(0, 1.12, 0.68);

  const leftShoulder = makeToonMesh(new THREE.BoxGeometry(0.48, 0.52, 0.48), '#526075');
  leftShoulder.position.set(-0.96, 1.32, 0);
  const rightShoulder = makeToonMesh(new THREE.BoxGeometry(0.48, 0.52, 0.48), '#526075');
  rightShoulder.position.set(0.96, 1.32, 0);

  const head = makeToonMesh(new THREE.BoxGeometry(0.62, 0.44, 0.54), '#7b8aa1');
  head.position.set(0, 1.92, 0.05);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf5b942 });
  const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), eyeMat);
  leftEye.position.set(-0.14, 1.94, 0.34);
  const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), eyeMat);
  rightEye.position.set(0.14, 1.94, 0.34);

  group.add(legs, torso, core, leftShoulder, rightShoulder, head, leftEye, rightEye);
  return group;
}

export function createMonsterSpawns() {
  const specs = [
    {
      spawnId: 'slime_west',
      monsterId: 'slime',
      color: '#2ec4b6',
      letter: 'A',
      position: new THREE.Vector3(-4.4, 0, 1.6),
      minRank: 'F',
    },
    {
      spawnId: 'slime_east',
      monsterId: 'slime',
      color: '#2ec4b6',
      letter: 'E',
      position: new THREE.Vector3(4.4, 0, 2.0),
      minRank: 'F',
    },
    {
      spawnId: 'golem_forest',
      monsterId: 'golem',
      color: '#64748b',
      position: new THREE.Vector3(8.2, 0, -6.2),
      minRank: 'E',
    },
  ];

  return specs.map((spec) => {
    let slimeRig = null;
    let group;
    if (spec.monsterId === 'golem') {
      group = buildGolemMesh();
    } else {
      group = new THREE.Group();
      slimeRig = createSlimeRig({
        variant: SLIME_VARIANTS.village,
        letter: spec.letter || 'A',
        seed: spec.position.x,
        baseScale: SLIME_VILLAGE_SCALE,
      });
      group.add(slimeRig.root);
    }
    group.position.copy(spec.position);
    group.userData.interact = {
      kind: 'monster',
      id: spec.monsterId,
      spawnId: spec.spawnId,
    };

    let nameplateSprite = null;
    let nameplateTex = null;
    const setLabel = () => {
      if (nameplateSprite) {
        group.remove(nameplateSprite);
        nameplateTex?.dispose();
      }
      const built = createNameplate(
        monsterName(spec.monsterId),
        spec.monsterId === 'golem' ? '#f59e0b' : '#38bdf8',
      );
      nameplateSprite = built.sprite;
      nameplateTex = built.texture;
      nameplateSprite.position.set(0, spec.monsterId === 'golem' ? 2.75 : 1.2, 0);
      group.add(nameplateSprite);
    };
    setLabel();

    const hitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 2.4, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.y = 1.1;
    group.add(hitbox);

    return {
      spawnId: spec.spawnId,
      monsterId: spec.monsterId,
      minRank: spec.minRank,
      group,
      slimeRig,
      position: spec.position,
      refreshLabel: setLabel,
    };
  });
}

export function createBossGate() {
  const position = new THREE.Vector3(0, 0, -13.2);
  const group = new THREE.Group();
  group.position.copy(position);
  group.userData.interact = { kind: 'gate', id: 'boss1' };

  const frameSource = new THREE.Group();
  const pillarGeo = new THREE.BoxGeometry(0.95, 4.4, 0.95);
  const leftPillar = makeToonMesh(pillarGeo, '#475569');
  leftPillar.position.set(-2.1, 2.2, 0);
  const rightPillar = makeToonMesh(pillarGeo, '#475569');
  rightPillar.position.set(2.1, 2.2, 0);

  const lintel = makeToonMesh(new THREE.BoxGeometry(5.6, 0.9, 1.25), '#334155');
  lintel.position.set(0, 4.55, 0);

  const crest = makeToonMesh(new THREE.OctahedronGeometry(0.45, 0), '#f5b942');
  crest.position.set(0, 5.25, 0.2);
  frameSource.add(leftPillar, rightPillar, lintel, crest);
  mergeStaticGroupByMaterial(frameSource, group);

  const portalRingMat = makeToonMaterial('#64748b');
  const portalRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.14, 10, 24), portalRingMat);
  portalRing.position.set(0, 2.15, 0);
  addToonOutline(portalRing, 1.05);

  const portalDiscMat = new THREE.MeshBasicMaterial({
    color: 0x334155,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const portalDisc = new THREE.Mesh(new THREE.CircleGeometry(1.48, 24), portalDiscMat);
  portalDisc.position.set(0, 2.15, 0);

  const gateBloom = createSoftGlowSprite('rgba(167, 139, 250, 0.72)', 3.6, 0.45);
  gateBloom.sprite.position.set(0, 2.25, 0.15);
  gateBloom.sprite.visible = false;

  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 4.6, 1.8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitbox.position.set(0, 2.3, 0);

  group.add(portalRing, portalDisc, gateBloom.sprite, hitbox);

  let nameplateSprite = null;
  let nameplateTex = null;
  let lastUnlocked = false;

  function setUnlocked(unlocked) {
    lastUnlocked = Boolean(unlocked);
    group.userData.interact = { kind: 'gate', id: 'boss1', unlocked: lastUnlocked };
    if (lastUnlocked) {
      portalRingMat.color.set('#a78bfa');
      portalDiscMat.color.set(0x7c3aed);
      portalDiscMat.opacity = 0.62;
      gateBloom.sprite.visible = true;
    } else {
      portalRingMat.color.set('#64748b');
      portalDiscMat.color.set(0x334155);
      portalDiscMat.opacity = 0.32;
      gateBloom.sprite.visible = false;
    }

    if (nameplateSprite) {
      group.remove(nameplateSprite);
      nameplateTex?.dispose();
    }
    const built = createNameplate(
      lastUnlocked ? t('world.gateUnlocked') : t('world.gateLocked'),
      lastUnlocked ? '#f5b942' : '#94a3b8',
    );
    nameplateSprite = built.sprite;
    nameplateTex = built.texture;
    nameplateSprite.scale.set(3.8, 0.78, 1);
    nameplateSprite.position.set(0, 6.1, 0);
    group.add(nameplateSprite);
  }

  setUnlocked(false);

  return {
    id: 'boss1',
    group,
    position,
    bloomHalo: { sprite: gateBloom.sprite, baseScale: 3.6, baseOpacity: 0.45 },
    setUnlocked,
    refreshLabel: () => setUnlocked(lastUnlocked),
  };
}

export function createDailyGate() {
  // Compact (~60% scale) at rear-left edge behind plaza (never between camera and hero)
  const { position: posCfg, scale, rotY, bloomScale, labelOffsetY, labelScale } = DAILY_GATE_CONFIG;
  const position = new THREE.Vector3(posCfg.x, posCfg.y, posCfg.z);
  const group = new THREE.Group();
  group.position.copy(position);
  group.rotation.y = rotY;
  group.userData.interact = { kind: 'dailyGate', id: 'daily_dungeon' };

  const archSource = new THREE.Group();
  archSource.scale.setScalar(scale);

  const pillarGeo = new THREE.BoxGeometry(0.65, 3.3, 0.65);
  const leftPillar = makeToonMesh(pillarGeo, '#1e3a5f');
  leftPillar.position.set(-1.45, 1.65, 0);
  const rightPillar = makeToonMesh(pillarGeo, '#1e3a5f');
  rightPillar.position.set(1.45, 1.65, 0);

  const arch = makeToonMesh(new THREE.BoxGeometry(3.8, 0.65, 0.85), '#0f2942');
  arch.position.set(0, 3.45, 0);

  const ring = makeToonMesh(new THREE.TorusGeometry(1.12, 0.11, 10, 22), '#2ec4b6', {
    emissive: '#0d9488',
    emissiveIntensity: 0.45,
  });
  ring.position.set(0, 1.68, 0);
  archSource.add(leftPillar, rightPillar, arch, ring);
  mergeStaticGroupByMaterial(archSource, group);

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.06 * scale, 20),
    new THREE.MeshBasicMaterial({
      color: 0x2ec4b6,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
    }),
  );
  disc.position.set(0, 1.68 * scale, 0);

  const dailyBloom = createSoftGlowSprite('rgba(46, 196, 182, 0.72)', bloomScale, 0.45);
  dailyBloom.sprite.position.set(0, 1.75 * scale, 0.12);

  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(3.8 * scale + 0.5, 3.6 * scale + 0.4, 1.4),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitbox.position.set(0, 1.8 * scale, 0);

  group.add(disc, dailyBloom.sprite, hitbox);

  let nameplateSprite = null;
  let nameplateTex = null;
  const refreshLabel = () => {
    if (nameplateSprite) {
      group.remove(nameplateSprite);
      nameplateTex?.dispose();
    }
    const built = createNameplate(t('daily.gatePlate'), '#2ec4b6');
    nameplateSprite = built.sprite;
    nameplateTex = built.texture;
    nameplateSprite.scale.set(labelScale.x, labelScale.y, 1);
    nameplateSprite.position.set(0, labelOffsetY, 0);
    group.add(nameplateSprite);
  };
  refreshLabel();

  return {
    id: 'daily_dungeon',
    group,
    position,
    bloomHalo: { sprite: dailyBloom.sprite, baseScale: bloomScale, baseOpacity: 0.45 },
    refreshLabel,
  };
}

function createWoodenSignTexture(englishText) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Warm carved wood plank board
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle wood grain stripes
    ctx.fillStyle = 'rgba(30, 16, 8, 0.2)';
    for (let y = 18; y < canvas.height; y += 26) {
      ctx.fillRect(0, y, canvas.width, 6);
    }

    // Gold DQ-style double trim border
    ctx.strokeStyle = '#e5c07b';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    ctx.strokeStyle = 'rgba(244, 241, 234, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

    // Crisp English lettering
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 54px "Georgia", "Segoe UI", "Roboto", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 3;
    ctx.fillText(englishText, canvas.width / 2, canvas.height / 2 + 2, canvas.width - 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createEnglishSignposts() {
  return WORLD_SIGNS.map((sign) => {
    const group = new THREE.Group();
    group.position.set(sign.x, 0, sign.z);
    group.rotation.y = sign.rotY || 0;
    group.userData.interact = { kind: 'sign', id: sign.id, sign };
    group.userData.hoverSign = sign;

    const post = makeToonMesh(new THREE.CylinderGeometry(0.08, 0.1, 1.55, 8), '#4a2e19');
    post.position.y = 0.78;
    group.add(post);

    const tex = createWoodenSignTexture(sign.en);
    const boardMat = new THREE.MeshBasicMaterial({ map: tex });
    const sideMat = makeToonMaterial('#4a2e19');
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.66, 0.12), [
      sideMat,
      sideMat,
      sideMat,
      sideMat,
      boardMat,
      boardMat,
    ]);
    board.position.y = 1.56;
    group.add(board);

    const hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 1.9, 0.7),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitbox.position.y = 1.1;
    group.add(hitbox);

    return {
      id: sign.id,
      sign,
      group,
      texture: tex,
    };
  });
}

function buildHouse({ x, z, width, height, depth, wallColor, roofColor, rotY = 0 }) {
  const house = new THREE.Group();
  house.position.set(x, 0, z);
  house.rotation.y = rotY;

  const wall = makeToonMesh(new THREE.BoxGeometry(width, height, depth), wallColor);
  wall.position.y = height / 2;
  house.add(wall);

  const roof = makeToonMesh(
    new THREE.ConeGeometry(Math.max(width, depth) * 0.78, height * 0.72, 4),
    roofColor,
  );
  roof.position.y = height + (height * 0.72) / 2 - 0.05;
  roof.rotation.y = Math.PI / 4;
  house.add(roof);

  const door = makeToonMesh(new THREE.BoxGeometry(1.1, 1.75, 0.14), '#6b4226');
  door.position.set(0, 0.88, depth / 2 + 0.04);
  house.add(door);

  const winMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const winGeo = new THREE.BoxGeometry(0.65, 0.65, 0.12);
  const leftWin = new THREE.Mesh(winGeo, winMat);
  leftWin.position.set(-width * 0.28, height * 0.56, depth / 2 + 0.04);
  const rightWin = new THREE.Mesh(winGeo, winMat);
  rightWin.position.set(width * 0.28, height * 0.56, depth / 2 + 0.04);
  house.add(leftWin, rightWin);

  return house;
}

export function buildTree(x, z, scale = 1) {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);

  const trunk = makeToonMesh(new THREE.CylinderGeometry(0.24, 0.34, 1.35, 8), '#7c4a2d');
  trunk.position.y = 0.68;
  const crownLow = makeToonMesh(new THREE.ConeGeometry(1.35, 1.9, 8), '#2e7d4f');
  crownLow.position.y = 2.0;
  const crownHigh = makeToonMesh(new THREE.ConeGeometry(0.95, 1.5, 8), '#3da368');
  crownHigh.position.y = 3.05;

  tree.add(trunk, crownLow, crownHigh);
  return tree;
}

function createCobblestoneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = 256;
    const cy = 256;
    ctx.fillStyle = '#c8b896';
    ctx.fillRect(0, 0, 512, 512);

    // Concentric radial cobblestone rings with warm varied stone tones
    const palette = ['#e4dcc7', '#dcd1b6', '#d3c5a6', '#e8e0ce', '#cfc1a1'];
    const rings = [42, 78, 114, 152, 190, 228];
    rings.forEach((r, rIdx) => {
      const count = 12 + rIdx * 6;
      const step = (Math.PI * 2) / count;
      for (let i = 0; i < count; i += 1) {
        const a0 = i * step + (rIdx % 2) * (step * 0.5);
        const a1 = a0 + step * 0.9;
        const rIn = rIdx === 0 ? 18 : rings[rIdx - 1] + 3;
        const rOut = r - 3;
        ctx.beginPath();
        ctx.arc(cx, cy, rOut, a0, a1);
        ctx.arc(cx, cy, rIn, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = palette[(i + rIdx * 3) % palette.length];
        ctx.fill();
        ctx.strokeStyle = 'rgba(110, 94, 68, 0.36)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });

    // Subtle teal-gold inlaid decorative ring
    ctx.strokeStyle = 'rgba(46, 196, 182, 0.45)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 152, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(212, 166, 74, 0.5)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 236, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterRippleTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
    ctx.lineWidth = 4;
    for (let y = 16; y < 256; y += 32) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 16) {
        const wy = y + Math.sin((x / 256) * Math.PI * 4) * 6;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(186, 230, 253, 0.35)';
    for (let i = 0; i < 18; i += 1) {
      ctx.beginPath();
      ctx.arc(((i * 67) % 240) + 8, ((i * 97) % 240) + 8, 6 + (i % 4) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createStripedAwningTexture(colorA, colorB) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const stripeW = 32;
    for (let x = 0; x < 256; x += stripeW) {
      ctx.fillStyle = (x / stripeW) % 2 === 0 ? colorA : colorB;
      ctx.fillRect(x, 0, stripeW, 128);
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(0, 114, 256, 14);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftGlowSprite(colorHex, scale = 1.15, opacity = 0.52) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.35, colorHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.raycast = () => {};
  return { sprite, tex };
}

function buildStoneBench(x, z, rotY = 0) {
  const bench = new THREE.Group();
  bench.position.set(x, 0, z);
  bench.rotation.y = rotY;
  const seat = makeToonMesh(new THREE.BoxGeometry(1.55, 0.14, 0.52), '#d6d3c9');
  seat.position.y = 0.44;
  const legL = makeToonMesh(new THREE.BoxGeometry(0.18, 0.42, 0.44), '#94a3b8');
  legL.position.set(-0.56, 0.21, 0);
  const legR = makeToonMesh(new THREE.BoxGeometry(0.18, 0.42, 0.44), '#94a3b8');
  legR.position.set(0.56, 0.21, 0);
  const back = makeToonMesh(new THREE.BoxGeometry(1.55, 0.34, 0.1), '#cbd5e1');
  back.position.set(0, 0.66, -0.22);
  bench.add(seat, legL, legR, back);
  return bench;
}

function buildFlowerbedBase(x, z, rotY = 0) {
  const bed = new THREE.Group();
  bed.position.set(x, 0, z);
  bed.rotation.y = rotY;
  const rim = makeToonMesh(new THREE.BoxGeometry(1.85, 0.28, 0.72), '#b8a98f');
  rim.position.y = 0.14;
  const soil = makeToonMesh(new THREE.BoxGeometry(1.62, 0.22, 0.52), '#5c4033', { outline: false });
  soil.position.y = 0.18;
  bed.add(rim, soil);
  return bed;
}

function buildInstancedTrees(treeCoords) {
  const count = treeCoords.length;
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.34, 1.35, 8);
  const crownLowGeo = new THREE.ConeGeometry(1.35, 1.9, 8);
  const crownHighGeo = new THREE.ConeGeometry(0.95, 1.5, 8);
  const outlineGeo = mergeTransformedParts([
    { geo: trunkGeo, y: 0.68, sx: 1.05, sy: 1.05, sz: 1.05 },
    { geo: crownLowGeo, y: 2.0, sx: 1.05, sy: 1.05, sz: 1.05 },
    { geo: crownHighGeo, y: 3.05, sx: 1.05, sy: 1.05, sz: 1.05 },
  ]);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, makeToonMaterial('#7c4a2d'), count);
  const crownLowInst = new THREE.InstancedMesh(crownLowGeo, makeToonMaterial('#2e7d4f'), count);
  const crownHighInst = new THREE.InstancedMesh(crownHighGeo, makeToonMaterial('#3da368'), count);
  const outlineInst = new THREE.InstancedMesh(outlineGeo, getOutlineMaterial(), count);
  outlineInst.userData.isOutline = true;

  trunkInst.castShadow = true;
  crownLowInst.castShadow = true;

  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const sc = new THREE.Vector3();

  for (let i = 0; i < count; i += 1) {
    const [tx, tz, s] = treeCoords[i];
    sc.set(s, s, s);

    pos.set(tx, 0.68 * s, tz);
    mat.compose(pos, quat, sc);
    trunkInst.setMatrixAt(i, mat);

    pos.set(tx, 2.0 * s, tz);
    mat.compose(pos, quat, sc);
    crownLowInst.setMatrixAt(i, mat);

    pos.set(tx, 3.05 * s, tz);
    mat.compose(pos, quat, sc);
    crownHighInst.setMatrixAt(i, mat);

    pos.set(tx, 0, tz);
    mat.compose(pos, quat, sc);
    outlineInst.setMatrixAt(i, mat);
  }
  for (const inst of [trunkInst, crownLowInst, crownHighInst, outlineInst]) {
    inst.instanceMatrix.needsUpdate = true;
    inst.raycast = () => {};
  }
  return [trunkInst, crownLowInst, crownHighInst, outlineInst];
}

function buildInstancedLanterns(lanternPositions, extraTextures, bloomHalos) {
  const count = lanternPositions.length;
  const baseRaw = new THREE.CylinderGeometry(0.18, 0.24, 0.28, 6);
  const poleRaw = new THREE.CylinderGeometry(0.06, 0.08, 2.7, 6);
  const armRaw = new THREE.BoxGeometry(0.42, 0.06, 0.06);
  const capRaw = new THREE.ConeGeometry(0.2, 0.16, 6);

  const slateGeo = mergeTransformedParts([
    { geo: baseRaw, y: 0.14 },
    { geo: capRaw, x: 0.34, y: 2.66 },
  ]);
  const darkGeo = mergeTransformedParts([
    { geo: poleRaw, y: 1.48 },
    { geo: armRaw, x: 0.18, y: 2.75 },
  ]);
  const outlineGeo = mergeTransformedParts([
    { geo: baseRaw, y: 0.14, sx: 1.05, sy: 1.05, sz: 1.05 },
    { geo: poleRaw, y: 1.48, sx: 1.06, sy: 1.02, sz: 1.06 },
    { geo: armRaw, x: 0.18, y: 2.75, sx: 1.05, sy: 1.06, sz: 1.06 },
    { geo: capRaw, x: 0.34, y: 2.66, sx: 1.05, sy: 1.05, sz: 1.05 },
  ]);
  baseRaw.dispose();
  poleRaw.dispose();
  armRaw.dispose();
  capRaw.dispose();

  const globeGeo = new THREE.OctahedronGeometry(0.16, 1);
  const globeMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: new THREE.Color('#f59e0b'),
    emissiveIntensity: 1.45,
    roughness: 0.2,
  });

  const slateInst = new THREE.InstancedMesh(slateGeo, makeToonMaterial('#334155'), count);
  const darkInst = new THREE.InstancedMesh(darkGeo, makeToonMaterial('#1e293b'), count);
  const outlineInst = new THREE.InstancedMesh(outlineGeo, getOutlineMaterial(), count);
  const globeInst = new THREE.InstancedMesh(globeGeo, globeMat, count);
  outlineInst.userData.isOutline = true;
  darkInst.castShadow = true;

  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const sc = new THREE.Vector3(1, 1, 1);
  const glowSprites = [];

  for (let i = 0; i < count; i += 1) {
    const [lx, lz] = lanternPositions[i];
    pos.set(lx, 0, lz);
    mat.compose(pos, quat, sc);
    slateInst.setMatrixAt(i, mat);
    darkInst.setMatrixAt(i, mat);
    outlineInst.setMatrixAt(i, mat);

    pos.set(lx + 0.34, 2.46, lz);
    mat.compose(pos, quat, sc);
    globeInst.setMatrixAt(i, mat);

    const glow = createSoftGlowSprite('rgba(251, 191, 36, 0.78)', 1.35, 0.58);
    glow.sprite.position.set(lx + 0.34, 2.46, lz);
    extraTextures.push(glow.tex);
    bloomHalos.push({ sprite: glow.sprite, baseScale: 1.35, baseOpacity: 0.58 });
    glowSprites.push(glow.sprite);
  }

  for (const inst of [slateInst, darkInst, outlineInst, globeInst]) {
    inst.instanceMatrix.needsUpdate = true;
    inst.raycast = () => {};
  }

  return [slateInst, darkInst, outlineInst, globeInst, ...glowSprites];
}

function buildInstancedFlora(flowerbeds, meadowFlowers) {
  const bushPositions = [];
  const bloomEntries = [];
  const bedColors = ['#f472b6', '#facc15', '#38bdf8', '#fb7185', '#a7f3d0'];

  for (const [bx, bz, brot] of flowerbeds) {
    const cos = Math.cos(brot);
    const sin = Math.sin(brot);
    for (let i = 0; i < 5; i += 1) {
      const lx = -0.62 + i * 0.31;
      const lz = (i % 2 === 0 ? 1 : -1) * 0.1;
      const wx = bx + lx * cos + lz * sin;
      const wz = bz - lx * sin + lz * cos;
      bushPositions.push([wx, 0.36, wz]);
      bloomEntries.push({ x: wx, y: 0.52, z: wz, sy: 1, color: bedColors[i % bedColors.length] });
    }
  }
  for (const [fx, fz, col] of meadowFlowers) {
    bloomEntries.push({ x: fx + 0.12, y: 0.24, z: fz + 0.08, sy: 0.65, color: col });
  }

  const bushInst = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.2, 0),
    makeToonMaterial('#3fa35b'),
    bushPositions.length,
  );
  const tuftInst = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.12, 0.3, 4),
    makeToonMaterial('#47994b'),
    meadowFlowers.length,
  );
  const bloomInst = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.12, 0),
    makeToonMaterial('#ffffff'),
    bloomEntries.length,
  );

  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const sc = new THREE.Vector3(1, 1, 1);
  const tmpColor = new THREE.Color();

  bushPositions.forEach(([x, y, z], i) => {
    pos.set(x, y, z);
    sc.set(1, 1, 1);
    mat.compose(pos, quat, sc);
    bushInst.setMatrixAt(i, mat);
  });

  meadowFlowers.forEach(([fx, fz], i) => {
    pos.set(fx, 0.14, fz);
    sc.set(1, 1, 1);
    mat.compose(pos, quat, sc);
    tuftInst.setMatrixAt(i, mat);
  });

  bloomEntries.forEach((b, i) => {
    pos.set(b.x, b.y, b.z);
    sc.set(1, b.sy, 1);
    mat.compose(pos, quat, sc);
    bloomInst.setMatrixAt(i, mat);
    tmpColor.set(b.color);
    bloomInst.setColorAt(i, tmpColor);
  });

  for (const inst of [bushInst, tuftInst, bloomInst]) {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.raycast = () => {};
  }
  return [bushInst, tuftInst, bloomInst];
}

function buildPennantBunting(pA, pB, count = 9) {
  const group = new THREE.Group();
  const ropePts = [];
  const sag = 0.52;
  for (let i = 0; i <= 12; i += 1) {
    const t = i / 12;
    const x = pA.x + (pB.x - pA.x) * t;
    const y = pA.y + (pB.y - pA.y) * t - Math.sin(t * Math.PI) * sag;
    const z = pA.z + (pB.z - pA.z) * t;
    ropePts.push(new THREE.Vector3(x, y, z));
  }
  const ropeGeo = new THREE.BufferGeometry().setFromPoints(ropePts);
  const ropeMat = new THREE.LineBasicMaterial({ color: 0x475569 });
  const rope = new THREE.Line(ropeGeo, ropeMat);
  rope.raycast = () => {};
  group.add(rope);

  const flagGeo = new THREE.ConeGeometry(0.15, 0.3, 3);
  const tealMat = makeToonMaterial('#2ec4b6', { side: THREE.DoubleSide });
  const goldMat = makeToonMaterial('#f5b942', { side: THREE.DoubleSide });
  const heading = Math.atan2(pB.x - pA.x, pB.z - pA.z);

  for (let i = 1; i <= count; i += 1) {
    const t = i / (count + 1);
    const x = pA.x + (pB.x - pA.x) * t;
    const y = pA.y + (pB.y - pA.y) * t - Math.sin(t * Math.PI) * sag;
    const z = pA.z + (pB.z - pA.z) * t;
    const flag = new THREE.Mesh(flagGeo, i % 2 === 0 ? tealMat : goldMat);
    flag.position.set(x, y - 0.14, z);
    flag.rotation.x = Math.PI;
    flag.rotation.y = heading;
    flag.raycast = () => {};
    group.add(flag);
  }
  return group;
}

function buildMarketStall({ x, z, rotY = 0, stripeA = '#dc2626', stripeB = '#fef3c7', extraTextures = [] }) {
  const stall = new THREE.Group();
  stall.position.set(x, 0, z);
  stall.rotation.y = rotY;

  // Wooden counter & legs
  const counter = makeToonMesh(new THREE.BoxGeometry(2.5, 0.92, 1.15), '#8c5830');
  counter.position.y = 0.46;
  stall.add(counter);

  const postGeo = new THREE.CylinderGeometry(0.065, 0.075, 2.35, 6);
  for (const [px, pz] of [[-1.12, -0.46], [1.12, -0.46], [-1.12, 0.46], [1.12, 0.46]]) {
    const p = makeToonMesh(postGeo, '#5c3a21');
    p.position.set(px, 1.18, pz);
    stall.add(p);
  }

  // Striped fabric awning roof
  const awningTex = createStripedAwningTexture(stripeA, stripeB);
  extraTextures.push(awningTex);
  const awningMat = makeToonMaterial('#ffffff', { map: awningTex });
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.14, 1.65), awningMat);
  awning.position.set(0, 2.36, 0.08);
  awning.rotation.x = 0.22;
  addToonOutline(awning, 1.03);
  stall.add(awning);

  // Goods on counter + stacked cargo crates & barrel beside stall
  const crateA = makeToonMesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), '#a8703b');
  crateA.position.set(1.52, 0.28, 0.22);
  const crateB = makeToonMesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), '#935f30');
  crateB.position.set(1.48, 0.78, 0.16);
  crateB.rotation.y = 0.35;
  const barrel = makeToonMesh(new THREE.CylinderGeometry(0.28, 0.26, 0.68, 8), '#7c4a2d');
  barrel.position.set(-1.5, 0.34, 0.25);

  // Fruit/potion props on counter top
  const itemColors = ['#f59e0b', '#ef4444', '#2ec4b6', '#a78bfa'];
  for (let i = 0; i < 4; i += 1) {
    const prop = makeToonMesh(new THREE.OctahedronGeometry(0.14, 0), itemColors[i], { outline: false });
    prop.position.set(-0.78 + i * 0.52, 1.06, 0.1);
    stall.add(prop);
  }

  stall.add(crateA, crateB, barrel);
  return stall;
}

function buildLivingWildlife() {
  const group = new THREE.Group();
  const butterflies = [];
  const birds = [];

  const bColors = ['#facc15', '#38bdf8', '#f472b6', '#5eead4'];
  const wingGeo = new THREE.PlaneGeometry(0.18, 0.14);
  for (let i = 0; i < 4; i += 1) {
    const b = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: bColors[i], side: THREE.DoubleSide });
    const leftWing = new THREE.Mesh(wingGeo, mat);
    leftWing.position.x = -0.09;
    const rightWing = new THREE.Mesh(wingGeo, mat);
    rightWing.position.x = 0.09;
    leftWing.raycast = () => {};
    rightWing.raycast = () => {};
    b.add(leftWing, rightWing);
    group.add(b);
    butterflies.push({ group: b, leftWing, rightWing, index: i });
  }

  const birdWingGeo = new THREE.BoxGeometry(0.52, 0.04, 0.2);
  const birdMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  for (let i = 0; i < 3; i += 1) {
    const bird = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 5), birdMat);
    body.rotation.x = Math.PI / 2;
    const lw = new THREE.Mesh(birdWingGeo, birdMat);
    lw.position.x = -0.26;
    const rw = new THREE.Mesh(birdWingGeo, birdMat);
    rw.position.x = 0.26;
    body.raycast = () => {};
    lw.raycast = () => {};
    rw.raycast = () => {};
    bird.add(body, lw, rw);
    group.add(bird);
    birds.push({ group: bird, leftWing: lw, rightWing: rw, index: i });
  }

  return { group, butterflies, birds };
}

export function createVillageEnvironment() {
  const group = new THREE.Group();
  const colliders = [];
  const extraTextures = [];
  const bloomHalos = [];

  // Static geometry batch container: houses, stalls, benches, flowerbed rims, bunting, roads, fountain stone
  const staticBatchSource = new THREE.Group();

  const markStaticShadows = (obj, { cast = false, receive = false } = {}) => {
    obj.traverse((child) => {
      if (!child.isMesh || child.userData?.isOutline) return;
      if (cast) child.castShadow = true;
      if (receive) child.receiveShadow = true;
    });
  };

  // Main meadow ground (raycast target for tap-to-move)
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 76),
    makeToonMaterial('#62b25c'),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'kr-ground';
  group.add(ground);

  // Canvas-textured cobblestone village plaza with radial stonework & teal-gold trim
  const cobbleTex = createCobblestoneTexture();
  extraTextures.push(cobbleTex);
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(6.5, 36),
    makeToonMaterial('#ffffff', { map: cobbleTex }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, 0.02, -0.5);
  plaza.receiveShadow = true;
  plaza.raycast = () => {};
  group.add(plaza);

  // Static stonework (plaza rim + roads) batched into staticBatchSource
  const plazaRim = new THREE.Mesh(
    new THREE.RingGeometry(6.25, 6.65, 36),
    makeToonMaterial('#bfa984'),
  );
  plazaRim.rotation.x = -Math.PI / 2;
  plazaRim.position.set(0, 0.023, -0.5);
  plazaRim.receiveShadow = true;
  staticBatchSource.add(plazaRim);

  const northRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 13),
    makeToonMaterial('#d6c6a5'),
  );
  northRoad.rotation.x = -Math.PI / 2;
  northRoad.position.set(0, 0.025, -8.4);
  northRoad.receiveShadow = true;
  staticBatchSource.add(northRoad);

  const eastRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(9.5, 2.2),
    makeToonMaterial('#d6c6a5'),
  );
  eastRoad.rotation.x = -Math.PI / 2;
  eastRoad.position.set(5.4, 0.022, -4.6);
  eastRoad.rotation.z = 0.25;
  eastRoad.receiveShadow = true;
  staticBatchSource.add(eastRoad);

  // Central Word Crystal Fountain: static stone merged, animated water/crystal/droplet InstancedMesh dynamic
  const fountainStatic = new THREE.Group();
  fountainStatic.position.set(0, 0, -1.6);
  const basin = makeToonMesh(new THREE.CylinderGeometry(1.5, 1.65, 0.55, 14), '#94a3b8');
  basin.position.y = 0.28;
  const pedestal = makeToonMesh(new THREE.CylinderGeometry(0.38, 0.48, 1.2, 10), '#cbd5e1');
  pedestal.position.y = 0.9;
  fountainStatic.add(basin, pedestal);
  markStaticShadows(fountainStatic, { cast: true, receive: true });
  staticBatchSource.add(fountainStatic);

  const fountain = new THREE.Group();
  fountain.position.set(0, 0, -1.6);
  const waterTex = createWaterRippleTexture();
  extraTextures.push(waterTex);
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(1.28, 1.28, 0.45, 16),
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      map: waterTex,
      emissive: new THREE.Color('#0284c7'),
      emissiveIntensity: 0.22,
      roughness: 0.2,
    }),
  );
  water.position.y = 0.38;
  water.receiveShadow = true;
  const crystal = makeToonMesh(new THREE.OctahedronGeometry(0.55, 0), '#7dd3fc', {
    emissive: '#2ec4b6',
    emissiveIntensity: 0.85,
  });
  crystal.position.y = 2.15;
  const crystalGlow = createSoftGlowSprite('rgba(46, 196, 182, 0.72)', 1.75, 0.55);
  crystalGlow.sprite.position.y = 2.15;
  extraTextures.push(crystalGlow.tex);
  bloomHalos.push({ sprite: crystalGlow.sprite, baseScale: 1.75, baseOpacity: 0.55 });

  // Fountain water splash droplets as a single InstancedMesh (1 draw call instead of 16)
  const DROPLET_TOTAL = 16;
  const dropletInst = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.065, 0),
    new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.85,
    }),
    DROPLET_TOTAL,
  );
  dropletInst.raycast = () => {};
  const dropMat4 = new THREE.Matrix4();
  const dropPos = new THREE.Vector3();
  const dropQuat = new THREE.Quaternion();
  const dropScale = new THREE.Vector3();
  for (let i = 0; i < DROPLET_TOTAL; i += 1) {
    const s = sampleFountainSplash(i, DROPLET_TOTAL, 0);
    dropPos.set(s.x, s.y, s.z);
    dropScale.setScalar(s.scale);
    dropMat4.compose(dropPos, dropQuat, dropScale);
    dropletInst.setMatrixAt(i, dropMat4);
  }
  dropletInst.instanceMatrix.needsUpdate = true;

  fountain.add(water, crystal, crystalGlow.sprite, dropletInst);
  group.add(fountain);
  colliders.push({ x: 0, z: -1.6, r: 1.9 });

  // Flowerbed stone rims & soil (static merged) + InstancedMesh bushes & flowers below
  const flowerbeds = [
    [-5.8, -1.6, 1.4],
    [5.8, -1.4, -1.4],
    [4.1, 3.6, -0.75],
  ];
  for (const [bx, bz, brot] of flowerbeds) {
    const bed = buildFlowerbedBase(bx, bz, brot);
    markStaticShadows(bed, { receive: true });
    staticBatchSource.add(bed);
    colliders.push({ x: bx, z: bz, r: 0.95 });
  }

  // Stone benches (static merged)
  const benches = [
    [-4.8, 0.4, 1.35],
    [4.9, 0.2, -1.35],
    [0.0, 5.2, Math.PI],
  ];
  for (const [sx, sz, srot] of benches) {
    const bench = buildStoneBench(sx, sz, srot);
    markStaticShadows(bench, { cast: true, receive: true });
    staticBatchSource.add(bench);
    colliders.push({ x: sx, z: sz, r: 0.85 });
  }

  // Lantern posts (InstancedMesh: 4 draw calls total instead of 36)
  const lanternPositions = [
    [-4.9, -4.2],
    [5.0, -3.8],
    [-4.6, 2.2],
    [4.8, 2.4],
  ];
  for (const [lx, lz] of lanternPositions) {
    colliders.push({ x: lx, z: lz, r: 0.35 });
  }
  for (const obj of buildInstancedLanterns(lanternPositions, extraTextures, bloomHalos)) {
    group.add(obj);
  }

  // Teal-gold bunting lines (merged flags + merged rope segments)
  staticBatchSource.add(
    buildPennantBunting({ x: -5.2, y: 3.1, z: -6.2 }, { x: -4.9, y: 2.8, z: -4.2 }, 6),
    buildPennantBunting({ x: -4.9, y: 2.8, z: -4.2 }, { x: 5.0, y: 2.8, z: -3.8 }, 11),
    buildPennantBunting({ x: 5.0, y: 2.8, z: -3.8 }, { x: 4.8, y: 2.9, z: -9.2 }, 8),
  );

  // 2 Striped-Awning Market Stalls + cargo crates (static merged)
  const stallWest = buildMarketStall({
    x: -9.4,
    z: -2.2,
    rotY: 1.15,
    stripeA: '#dc2626',
    stripeB: '#fef3c7',
    extraTextures,
  });
  const stallEast = buildMarketStall({
    x: 9.5,
    z: -1.2,
    rotY: -1.25,
    stripeA: '#0d9488',
    stripeB: '#fde68a',
    extraTextures,
  });
  markStaticShadows(stallWest, { cast: true, receive: true });
  markStaticShadows(stallEast, { cast: true, receive: true });
  staticBatchSource.add(stallWest, stallEast);
  colliders.push({ x: -9.4, z: -2.2, r: 1.85 }, { x: 9.5, z: -1.2, r: 1.85 });

  // Living wildlife: butterflies over plaza & circling birds overhead
  const wildlife = buildLivingWildlife();
  group.add(wildlife.group);

  // Adventurer's Guild Hall (west-north) & Mentor's Grimoire Cottage (east-north) — static merged
  const guildHall = buildHouse({
    x: -7.4,
    z: -7.8,
    width: 4.8,
    height: 3.1,
    depth: 3.8,
    wallColor: '#f3e8d2',
    roofColor: '#b83b45',
    rotY: 0.3,
  });
  markStaticShadows(guildHall, { cast: true, receive: true });
  staticBatchSource.add(guildHall);
  colliders.push({ x: -7.4, z: -7.8, r: 3.2 });

  const mentorHouse = buildHouse({
    x: 6.4,
    z: -10.8,
    width: 3.8,
    height: 2.8,
    depth: 3.4,
    wallColor: '#e2e8f0',
    roofColor: '#4c3a8a',
    rotY: -0.45,
  });
  markStaticShadows(mentorHouse, { cast: true, receive: true });
  staticBatchSource.add(mentorHouse);
  colliders.push({ x: 6.4, z: -10.8, r: 2.7 });

  // Merge ALL static village geometry by material (houses, stalls, benches, flowerbeds, bunting, roads, fountain stone)
  const mergedStaticMeshes = mergeStaticGroupByMaterial(staticBatchSource, group);

  // Perimeter trees as InstancedMesh (4 draw calls for 12 trees instead of 72)
  const treeCoords = [
    [-12.5, -11.5, 1.15],
    [-13.2, -5.0, 1.05],
    [-12.0, 2.0, 1.1],
    [-10.8, 7.6, 0.95],
    [-4.8, 9.6, 1.0],
    [4.6, 9.8, 1.05],
    [11.2, 7.2, 1.1],
    [12.6, 1.2, 1.0],
    [13.0, -4.4, 1.2],
    [12.4, -10.2, 1.15],
    [-5.4, -13.4, 1.05],
    [4.8, -14.2, 1.1],
  ];
  for (const [tx, tz, sc] of treeCoords) {
    colliders.push({ x: tx, z: tz, r: 1.05 * sc });
  }
  for (const inst of buildInstancedTrees(treeCoords)) {
    group.add(inst);
  }

  // Back-layer treeline for depth against distant horizon mountains (single merged mesh)
  const backTreeSpots = [
    [-22, -20, 1.2], [-16, -22, 1.3], [-10, -23, 1.15], [-3, -24, 1.2],
    [4, -24, 1.2], [11, -22, 1.3], [17, -20, 1.15], [23, -17, 1.25],
    [-21, -11, 1.2], [-20, -2, 1.15], [21, -8, 1.25], [20, 2, 1.15],
  ];
  const backCrownGeo = new THREE.ConeGeometry(1.65, 3.6, 6);
  const backGeos = [];
  const bMat = new THREE.Matrix4();
  const bPos = new THREE.Vector3();
  const bQuat = new THREE.Quaternion();
  const bScale = new THREE.Vector3();
  for (const [bx, bz, bsc] of backTreeSpots) {
    const clone = backCrownGeo.clone();
    bPos.set(bx, 1.8 * bsc, bz);
    bScale.set(bsc, bsc, bsc);
    bMat.compose(bPos, bQuat, bScale);
    clone.applyMatrix4(bMat);
    backGeos.push(clone);
  }
  const mergedBackTrees = mergeGeometries(backGeos, false);
  for (const g of backGeos) g.dispose();
  backCrownGeo.dispose();
  if (mergedBackTrees) {
    const backTreeMesh = new THREE.Mesh(mergedBackTrees, makeToonMaterial('#256643'));
    backTreeMesh.raycast = () => {};
    group.add(backTreeMesh);
  }

  // InstancedMesh for ALL flowerbed bushes + meadow grass tufts + colored blooms (3 draw calls for 50 props)
  const flowerSpots = [
    [-8.2, -2.1, '#fef08a'],
    [-7.8, 5.4, '#f9a8d4'],
    [-3.4, 7.6, '#ffffff'],
    [3.8, 7.4, '#fef08a'],
    [8.8, 5.6, '#93c5fd'],
    [9.4, -1.6, '#f9a8d4'],
    [-4.2, -10.8, '#ffffff'],
    [3.9, -11.2, '#fef08a'],
    [-9.6, -8.4, '#93c5fd'],
    [10.2, -8.6, '#fef08a'],
  ];
  for (const inst of buildInstancedFlora(flowerbeds, flowerSpots)) {
    group.add(inst);
  }

  // Destination tap marker ring
  const tapMarkerMat = new THREE.MeshBasicMaterial({
    color: 0xf5b942,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
  });
  const tapMarker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.46, 20), tapMarkerMat);
  tapMarker.rotation.x = -Math.PI / 2;
  tapMarker.position.y = 0.045;
  tapMarker.visible = false;
  tapMarker.raycast = () => {};
  group.add(tapMarker);

  function updateLivingPlaza(elapsedSec, dt, { reducedMotion = false } = {}) {
    if (reducedMotion) return;
    waterTex.offset.x = (waterTex.offset.x + dt * 0.14) % 1;
    waterTex.offset.y = (waterTex.offset.y + dt * 0.1) % 1;
    crystal.rotation.y += dt * 0.65;
    crystal.position.y = 2.15 + Math.sin(elapsedSec * 1.8) * 0.08;
    crystalGlow.sprite.position.y = crystal.position.y;

    if (dropletInst.visible && dropletInst.count > 0) {
      const n = dropletInst.count;
      for (let i = 0; i < n; i += 1) {
        const s = sampleFountainSplash(i, DROPLET_TOTAL, elapsedSec);
        dropPos.set(s.x, s.y, s.z);
        dropScale.setScalar(s.scale);
        dropMat4.compose(dropPos, dropQuat, dropScale);
        dropletInst.setMatrixAt(i, dropMat4);
      }
      dropletInst.instanceMatrix.needsUpdate = true;
    }

    if (wildlife.group.visible) {
      for (const b of wildlife.butterflies) {
        const s = sampleButterflyOrbit(b.index, elapsedSec);
        b.group.position.set(s.x, s.y, s.z);
        b.group.rotation.y = s.rotY;
        b.leftWing.rotation.y = s.wingAngle;
        b.rightWing.rotation.y = -s.wingAngle;
      }
      for (const bird of wildlife.birds) {
        const s = sampleBirdCircle(bird.index, elapsedSec);
        bird.group.position.set(s.x, s.y, s.z);
        bird.group.rotation.y = s.rotY;
        bird.leftWing.rotation.z = s.wingAngle;
        bird.rightWing.rotation.z = -s.wingAngle;
      }
    }
  }

  return {
    group,
    ground,
    plaza,
    mergedStaticCount: mergedStaticMeshes.length,
    shadowCasters: [],
    colliders,
    tapMarker,
    tapMarkerMat,
    dropletInst,
    wildlife,
    bloomHalos,
    extraTextures,
    updateLivingPlaza,
  };
}
