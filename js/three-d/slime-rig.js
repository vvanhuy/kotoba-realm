// Code-built jelly slime rig (original design; no external assets).
// Translucent fresnel body, glossy highlight streak, big eyes + blush, glowing letter inside.
import * as THREE from 'three';
import {
  SLIME_VARIANTS,
  sampleSlimeBlink,
  sampleSlimePose,
} from './slime-math.js';

const LETTERS = 'ABCDEFGHIJKLMNOPRSTUWY';
const BODY_CENTER_Y = 0.4;

let sharedBodyGeo = null;
let sharedFaceGeo = null;
let sharedLetterGeo = null;
let sharedPuddleGeo = null;

function getBodyGeometry() {
  if (sharedBodyGeo) return sharedBodyGeo;
  const g = new THREE.SphereGeometry(0.5, 28, 20);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // flattened, slightly wider base
    if (y < -0.3) {
      const k = Math.min(1, (-0.3 - y) / 0.1);
      x *= 1 + 0.1 * k;
      z *= 1 + 0.1 * k;
    }
    y = Math.max(y, -0.4);
    // gentle droplet tip on top
    if (y > 0.22) {
      const f = Math.min(1, (y - 0.22) / 0.28);
      y += 0.12 * f * f;
      x *= 1 - 0.16 * f;
      z *= 1 - 0.16 * f;
    }
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  sharedBodyGeo = g;
  return g;
}

function getFaceGeometry() {
  if (sharedFaceGeo) return sharedFaceGeo;
  // curved patch hugging the front of the body (+Z)
  sharedFaceGeo = new THREE.SphereGeometry(0.508, 20, 10, Math.PI / 2 - 0.62, 1.24, Math.PI / 2 - 0.5, 0.78);
  return sharedFaceGeo;
}

function getLetterGeometry() {
  if (!sharedLetterGeo) sharedLetterGeo = new THREE.PlaneGeometry(0.34, 0.34);
  return sharedLetterGeo;
}

function getPuddleGeometry() {
  if (!sharedPuddleGeo) {
    sharedPuddleGeo = new THREE.CircleGeometry(0.62, 22);
    sharedPuddleGeo.rotateX(-Math.PI / 2);
  }
  return sharedPuddleGeo;
}

const VERT = `
varying vec3 vN;
varying vec3 vV;
void main() {
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = `
uniform vec3 uColor;
uniform vec3 uRim;
uniform float uOpacity;
uniform float uFlash;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 2.4);
  float lit = dot(n, normalize(vec3(-0.4, 0.75, 0.55)));
  float band = lit > 0.5 ? 1.08 : (lit > -0.1 ? 0.92 : 0.78);
  vec3 col = uColor * band + uRim * fres * 0.75 + vec3(uFlash * 0.7);
  // glossy highlight streak (upper-left) + small dot
  vec2 q = n.xy - vec2(-0.42, 0.52);
  float streak = 1.0 - smoothstep(0.085, 0.11, length(vec2(q.x * 1.7, q.y * 0.75)));
  vec2 d = n.xy - vec2(-0.2, 0.72);
  float dotH = 1.0 - smoothstep(0.035, 0.05, length(d));
  float hi = max(streak, dotH);
  col = mix(col, vec3(1.0), hi * 0.85);
  float alpha = clamp(uOpacity * (0.72 + fres * 0.26 + hi * 0.2), 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

function drawFaceFrame(ctx, ox, blink, blush) {
  // frame size 256x160
  const w = 256;
  const h = 160;
  ctx.save();
  ctx.translate(ox, 0);
  ctx.fillStyle = blush;
  ctx.globalAlpha = 0.55;
  for (const cx of [42, w - 42]) {
    ctx.beginPath();
    ctx.ellipse(cx, 100, 22, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const cx of [w * 0.32, w * 0.68]) {
    const cy = 70;
    if (blink) {
      ctx.strokeStyle = '#13213a';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy + 6, 20, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#13213a';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 20, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - 7, cy - 10, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 8, cy + 9, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // tiny smile
  ctx.strokeStyle = '#13213a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(w / 2, 108, 11, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
  void h;
}

function makeFaceTexture(variant) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  drawFaceFrame(ctx, 0, false, variant.blush);
  drawFaceFrame(ctx, 256, true, variant.blush);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(0.5, 1);
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return { tex, canvas };
}

function makeLetterTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return { tex, canvas };
}

function paintLetter(canvas, tex, letter, glow) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = '900 92px "Trebuchet MS", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = glow;
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(letter, 64, 70);
  ctx.shadowBlur = 8;
  ctx.fillText(letter, 64, 70);
  tex.needsUpdate = true;
}

export function randomSlimeLetter(rng = Math.random) {
  return LETTERS[Math.floor(rng() * LETTERS.length) % LETTERS.length];
}

/**
 * @param {{variant?: object, letter?: string, seed?: number, baseScale?: number}} opts
 */
export function createSlimeRig({ variant = SLIME_VARIANTS.village, letter = 'A', seed = 0, baseScale = 1 } = {}) {
  const root = new THREE.Group();
  root.userData.isSlimeRig = true;
  const body = new THREE.Group(); // scaled for squash & stretch, pivot at ground
  root.add(body);

  const bodyMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(variant.body) },
      uRim: { value: new THREE.Color(variant.rim) },
      uOpacity: { value: 1 },
      uFlash: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  const bodyMesh = new THREE.Mesh(getBodyGeometry(), bodyMat);
  bodyMesh.position.y = BODY_CENTER_Y;
  bodyMesh.renderOrder = 1;
  bodyMesh.frustumCulled = false;
  body.add(bodyMesh);

  const face = makeFaceTexture(variant);
  const faceMat = new THREE.MeshBasicMaterial({
    map: face.tex,
    transparent: true,
    depthWrite: false,
  });
  const faceMesh = new THREE.Mesh(getFaceGeometry(), faceMat);
  faceMesh.position.y = BODY_CENTER_Y;
  faceMesh.renderOrder = 3;
  faceMesh.frustumCulled = false;
  body.add(faceMesh);

  const letterTex = makeLetterTexture();
  const letterMat = new THREE.MeshBasicMaterial({
    map: letterTex.tex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const letterMesh = new THREE.Mesh(getLetterGeometry(), letterMat);
  letterMesh.position.set(0, BODY_CENTER_Y + 0.02, 0);
  letterMesh.renderOrder = 2;
  letterMesh.frustumCulled = false;
  body.add(letterMesh);

  const puddleMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(variant.puddle),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const puddle = new THREE.Mesh(getPuddleGeometry(), puddleMat);
  puddle.position.y = 0.012;
  puddle.visible = false;
  puddle.renderOrder = 0;
  puddle.frustumCulled = false;
  root.add(puddle);

  let currentVariant = variant;
  let currentLetter = letter;
  let letterAngle = seed * 1.7;
  let disposed = false;
  root.scale.setScalar(baseScale);

  function setLetter(ch) {
    currentLetter = String(ch || 'A').slice(0, 1).toUpperCase();
    paintLetter(letterTex.canvas, letterTex.tex, currentLetter, currentVariant.glow);
  }

  function setVariant(next) {
    currentVariant = next || SLIME_VARIANTS.village;
    bodyMat.uniforms.uColor.value.set(currentVariant.body);
    bodyMat.uniforms.uRim.value.set(currentVariant.rim);
    puddleMat.color.set(currentVariant.puddle);
    const ctx = face.canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 160);
    drawFaceFrame(ctx, 0, false, currentVariant.blush);
    drawFaceFrame(ctx, 256, true, currentVariant.blush);
    face.tex.needsUpdate = true;
    setLetter(currentLetter);
  }

  /** Apply a pose from sampleSlimePose. Returns the anchor offset {x,y} for the caller. */
  function applyPose(pose, elapsedSec, dt = 0) {
    const sx = pose.scaleX;
    const sy = pose.scaleY;
    const sz = pose.scaleZ;
    body.scale.set(sx, sy, sz);
    body.position.y = pose.offsetY;
    bodyMat.uniforms.uOpacity.value = pose.opacity;
    bodyMat.uniforms.uFlash.value = Math.max(pose.flash, pose.letterFlash * 0.35);
    faceMat.opacity = pose.opacity;
    letterAngle += dt * 0.9 * (pose.letterSpeed ?? 1);
    letterMesh.rotation.y = Math.sin(letterAngle) * 1.15;
    letterMesh.position.y = BODY_CENTER_Y + 0.02 + Math.sin(elapsedSec * 2.1 + seed) * 0.025;
    const pulse = 0.78 + 0.12 * Math.sin(elapsedSec * 3 + seed);
    letterMat.opacity = Math.min(1, pulse + pose.letterFlash * 0.6) * pose.opacity;
    const ls = 1 + pose.letterFlash * 0.45;
    letterMesh.scale.set(ls, ls, 1);
    const blink = sampleSlimeBlink(elapsedSec, seed);
    face.tex.offset.x = blink > 0.5 ? 0.5 : 0;
    if (pose.puddle > 0.01) {
      puddle.visible = true;
      const r = 0.7 + 0.5 * pose.puddle;
      puddle.scale.set(r, 1, r);
      puddleMat.opacity = Math.min(0.85, pose.puddle * 0.85) * Math.min(1, pose.opacity * 1.2);
    } else {
      puddle.visible = false;
    }
    body.visible = pose.opacity > 0.01 && sy > 0.05;
    root.visible = pose.opacity > 0.01 || puddle.visible;
  }

  function update(name, progress, idleElapsed, dt) {
    const pose = sampleSlimePose(name, progress, idleElapsed);
    applyPose(pose, idleElapsed, dt);
    return pose;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    bodyMat.dispose();
    faceMat.dispose();
    face.tex.dispose();
    letterMat.dispose();
    letterTex.tex.dispose();
    puddleMat.dispose();
  }

  setLetter(currentLetter);
  applyPose(sampleSlimePose('idle', 0, 0), 0, 0);

  return {
    root,
    height: 1.02 * baseScale,
    setLetter,
    setVariant,
    applyPose,
    update,
    dispose,
    get letter() {
      return currentLetter;
    },
  };
}
