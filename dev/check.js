// Shader check page: dev/check.html?ids=a,b,c (shader file names in shaders/, registered or not).
// With no ids it checks every registered shader. For each shader it reports definition problems,
// GLSL compile errors (with source lines), a flat-output warning, GPU cost at 1920x1080,
// and renders a front-lit and a back-lit thumbnail of the gallery scene.
import * as THREE from 'three';
import { TeapotGeometry } from 'three/addons/geometries/TeapotGeometry.js';
import { EnvMapRig } from '../shaders/envmap.js';
import { createSharedUniforms, createMaterial, createOutlineMaterial, prepareOutlineGeometry } from '../shaders/material.js';

// With ?ids the registry isn't loaded at all, so a broken shaders/index.js can't stop a check.
const q = new URLSearchParams(location.search);
const T0 = q.has('t') ? Number(q.get('t')) : 1.7; // ?t=3.2 renders the thumbnails at another time
const ids = q.get('ids')
  ? q.get('ids').split(',').map((s) => s.trim()).filter(Boolean)
  : (await import('../shaders/index.js')).SHADERS.map((s) => s.id);
const W = 640, H = 400;
const report = document.getElementById('report');
const grid = document.getElementById('grid');
const lines = [];
const log = (s) => { lines.push(s); report.textContent = lines.join('\n'); };

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);

let shaderErrors = [];
renderer.debug.onShaderError = (gl, program, vs, fs) => {
  for (const [kind, sh] of [['vertex', vs], ['fragment', fs]]) {
    const info = gl.getShaderInfoLog(sh)?.trim();
    if (!info) continue;
    const src = gl.getShaderSource(sh).split('\n');
    const ctx = [];
    for (const m of info.matchAll(/ERROR: \d+:(\d+)/g)) {
      const n = +m[1];
      for (let i = Math.max(1, n - 3); i <= Math.min(src.length, n + 2); i++) ctx.push(`${i === n ? '>' : ' '}${String(i).padStart(5)}| ${src[i - 1]}`);
      ctx.push('');
    }
    shaderErrors.push(`${kind} shader:\n${info}\n${ctx.join('\n')}`);
  }
  const link = gl.getProgramInfoLog(program)?.trim();
  if (link) shaderErrors.push(`link: ${link}`);
};

// gallery scene
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, W / H, 0.05, 100);
camera.position.set(5.6, 3.6, 7.0);
camera.lookAt(0, 0.75, 0);
const shared = createSharedUniforms();
shared.uTime.value = T0;

const meshes = [];
function addMesh(geo, x, z, y, rot) {
  geo.computeBoundingBox();
  const m = new THREE.Mesh(geo);
  m.position.set(x, y ?? -geo.boundingBox.min.y, z);
  if (rot) m.rotation.set(...rot);
  const hull = new THREE.Mesh(prepareOutlineGeometry(geo));
  m.add(hull);
  m.userData.hull = hull;
  scene.add(m);
  meshes.push(m);
}
addMesh(new THREE.TorusKnotGeometry(0.6, 0.22, 240, 36), 0, 0, 1.35, [0.3, 0, 0]);
addMesh(new TeapotGeometry(0.55, 14), -2.2, 0.7);
addMesh(new THREE.SphereGeometry(0.8, 96, 64), 2.2, 0.2);
addMesh(new THREE.IcosahedronGeometry(0.85, 0), 0.4, -2.3, undefined, [0.4, 0.6, 0]);
const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 128));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// cube-map sources for env shaders, with a generated test panorama for the image source
const rig = new EnvMapRig(renderer, shared);
function testPanorama() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#1b2a6b'); sky.addColorStop(0.7, '#e88a5a'); sky.addColorStop(1, '#ffd59a');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 256);
  g.fillStyle = '#fff4c2'; g.beginPath(); g.arc(256, 170, 30, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#3c2a55';
  g.beginPath(); g.moveTo(0, 256);
  for (let x = 0; x <= 1024; x += 32) g.lineTo(x, 220 - 30 * Math.abs(Math.sin(x * 0.013)) - 15 * Math.sin(x * 0.05));
  g.lineTo(1024, 256); g.fill();
  for (let y = 256; y < 512; y += 32) for (let x = 0; x < 1024; x += 32) {
    g.fillStyle = ((x + y) / 32) % 2 ? '#2f8f6f' : '#e6e1c8';
    g.fillRect(x, y, 32, 32);
  }
  ['#ff4d6d', '#ffd23f', '#3bceac', '#4d7cff', '#c77dff', '#ff8c42', '#ffffff', '#111111'].forEach((col, i) => {
    g.fillStyle = col; g.fillRect(i * 128 + 54, 120, 20, 220);
  });
  const t = new THREE.CanvasTexture(c);
  return t;
}
rig.setImage(testPanorama());

const FRONT = new THREE.Vector3(2.5, 3.5, 2.0);
const BACK = new THREE.Vector3(-1.2, 2.2, -4.0);

function validate(def, id) {
  const issues = [];
  if (def.id !== id) issues.push(`id "${def.id}" does not match file name "${id}"`);
  for (const f of ['name', 'tagline', 'perf', 'background', 'family', 'fragmentShader']) if (!def[f]) issues.push(`missing ${f}`);
  if (!Array.isArray(def.concepts) || def.concepts.length < 3) issues.push('concepts needs 3 or more entries');
  const fs = def.fragmentShader || '';
  for (const [k, p] of Object.entries(def.params || {})) {
    if (!/^u[A-Z]/.test(k)) issues.push(`${k}: name should be uCamelCase`);
    if (!p.label) issues.push(`${k}: no label`);
    const outlineParam = k === 'uOutlineColor' || k === 'uOutlineWidth'; // read by the outline material, not the fragment shader
    if (p.type === 'color') {
      if (!/^#[0-9a-f]{6}$/i.test(p.value)) issues.push(`${k}: colour value must be '#rrggbb'`);
      if (!outlineParam && !new RegExp(`uniform\\s+vec3\\s+${k}\\s*;`).test(fs)) issues.push(`${k}: fragment shader lacks "uniform vec3 ${k};"`);
    } else if (p.type === 'float') {
      for (const f of ['min', 'max', 'step']) if (typeof p[f] !== 'number') issues.push(`${k}: missing ${f}`);
      if (!(p.value >= p.min && p.value <= p.max)) issues.push(`${k}: default ${p.value} outside ${p.min}..${p.max}`);
      if (!outlineParam && !new RegExp(`uniform\\s+float\\s+${k}\\s*;`).test(fs)) issues.push(`${k}: fragment shader lacks "uniform float ${k};"`);
    } else issues.push(`${k}: type must be 'float' or 'color'`);
  }
  for (const k of Object.keys(def.floor || {})) if (!(k in (def.params || {}))) issues.push(`floor.${k} is not a param`);
  if (!fs.includes('#include <colorspace_fragment>')) issues.push('fragment shader must end with #include <colorspace_fragment>');
  if (def.env) {
    if (!/vec3\s+proceduralEnv\s*\(/.test(def.env.code || '')) issues.push('env.code must define vec3 proceduralEnv(vec3 dir)');
    if (!fs.includes('envLookup')) issues.push('env shader never calls envLookup()');
    if (/\b(vWorldPos|vWorldNormal|vObjPos|vObjNormal|vUv|screenPx|uResolution|uDpr)\b/.test(def.env.code || '')) issues.push('env.code uses a varying or screen uniform; it also runs in the feedback pass');
    if (def.env.feedback && !/vec3\s+envFeedback\s*\(/.test(def.env.feedback)) issues.push('env.feedback must define vec3 envFeedback(vec3 dir)');
  }
  if (('uOutlineColor' in (def.params || {})) !== ('uOutlineWidth' in (def.params || {}))) issues.push('uOutlineColor and uOutlineWidth must come as a pair');
  return issues;
}

function snapshot(light, caption) {
  shared.uLightPos.value.copy(light);
  shared.uResolution.value.set(W, H);
  shared.uDpr.value = 1;
  renderer.setRenderTarget(null);
  renderer.render(scene, camera);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.drawImage(renderer.domElement, 0, 0);
  // flat-output check on a coarse grid of the object region
  const data = g.getImageData(0, 0, W, H).data;
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 60; y < H - 40; y += 7) for (let x = 60; x < W - 60; x += 7) {
    const i = (y * W + x) * 4, l = (data[i] + data[i + 1] + data[i + 2]) / 3;
    sum += l; sum2 += l * l; n++;
  }
  const mean = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const wrap = document.createElement('div');
  wrap.append(c);
  const cap = document.createElement('div');
  cap.className = 'cap';
  cap.textContent = caption;
  wrap.append(cap);
  return { wrap, mean, sd };
}

function timeIt(feedback = false) {
  const tw = 1920, th = 1080;
  const target = new THREE.WebGLRenderTarget(tw, th, { samples: 4 });
  const cam = camera.clone();
  cam.aspect = tw / th;
  cam.updateProjectionMatrix();
  shared.uResolution.value.set(tw, th);
  shared.uLightPos.value.copy(FRONT);
  const px = new Uint8Array(4);
  renderer.setRenderTarget(target);
  for (let i = 0; i < 30; i++) renderer.render(scene, cam);
  renderer.readRenderTargetPixels(target, 0, 0, 1, 1, px);
  const t0 = performance.now();
  for (let i = 0; i < 90; i++) {
    shared.uTime.value += 1 / 60;
    if (feedback) { rig.update(1 / 60); renderer.setRenderTarget(target); }
    renderer.render(scene, cam);
  }
  renderer.readRenderTargetPixels(target, 0, 0, 1, 1, px);
  const ms = (performance.now() - t0) / 90;
  renderer.setRenderTarget(null);
  target.dispose();
  shared.uTime.value = T0;
  return ms;
}

async function run() {
  log(`Checking ${ids.length} shader(s): ${ids.join(', ')}\nGPU cost: 1920x1080, 4x MSAA, gallery scene, ms per frame (reference: existing shaders 0.25-0.65 ms).\n`);
  let warmed = false;
  const summary = [];
  for (const id of ids) {
    let def;
    try {
      def = (await import(`../shaders/${id}.js?t=${Date.now()}`)).default;
    } catch (err) {
      log(`✗ ${id}: could not import shaders/${id}.js: ${err.message}\n`);
      summary.push(`✗ ${id}`);
      continue;
    }
    const issues = validate(def, id);
    shaderErrors = [];
    let mat, floorMat, outline;
    try {
      mat = createMaterial(def, { shared });
      floorMat = createMaterial(def, { shared, overrides: def.floor || {} });
      outline = createOutlineMaterial(mat);
    } catch (err) {
      log(`✗ ${id}: createMaterial threw: ${err.message}\n`);
      summary.push(`✗ ${id}`);
      continue;
    }
    for (const m of meshes) { m.material = mat; m.userData.hull.material = outline; m.userData.hull.visible = (mat.uniforms.uOutlineWidth?.value ?? 0) > 0; }
    floor.material = floorMat;
    scene.background = new THREE.Color(def.background || '#222');
    rig.setShader(def, mat);
    rig.setMode('procedural');
    renderer.compile(scene, camera);
    const front = snapshot(FRONT, def.env ? "front-lit · the shader's own environment" : 'front-lit');
    const back = snapshot(BACK, 'back-lit (light behind the objects)');
    let envRow = null, feedbackMs = null;
    if (def.env) {
      rig.setMode('image');
      const img = snapshot(FRONT, 'front-lit · test panorama image');
      rig.setMode('feedback');
      for (let i = 0; i < 120; i++) { shared.uTime.value += 1 / 60; rig.update(1 / 60); }
      const fb = snapshot(FRONT, 'front-lit · feedback after 2 s (seeded from the image)');
      shared.uTime.value = T0;
      envRow = [img, fb];
    }
    if (shaderErrors.length) {
      log(`✗ ${id}: GLSL ERRORS\n${shaderErrors.join('\n')}${issues.map((s) => `\n    - ${s}`).join('')}\n`);
      summary.push(`✗ ${id} (compile)`);
      continue;
    }
    if (!warmed) { timeIt(); timeIt(); warmed = true; }
    const ms = timeIt();
    if (def.env) { rig.setMode('feedback'); feedbackMs = timeIt(true); rig.setMode('procedural'); }
    if (front.sd < 2) issues.push(`front-lit render is nearly flat (mean ${front.mean.toFixed(0)}, sd ${front.sd.toFixed(1)}): check for black/NaN output`);
    const flag = issues.length ? '⚠' : '✓';
    log(`${flag} ${id} "${def.name}"  ${ms.toFixed(2)} ms${ms > 1.5 ? '  ← heavy' : ''}${feedbackMs != null ? `  (feedback source: ${feedbackMs.toFixed(2)} ms)` : ''}${issues.map((s) => `\n    - ${s}`).join('')}`);
    summary.push(`${flag} ${id} ${ms.toFixed(2)} ms`);
    const card = document.createElement('div');
    card.className = 'card';
    const h = document.createElement('h3');
    h.textContent = `${def.name} (${id}) · ${ms.toFixed(2)} ms`;
    const pair = document.createElement('div');
    pair.className = 'pair';
    pair.append(front.wrap, back.wrap);
    if (envRow) pair.append(envRow[0].wrap, envRow[1].wrap);
    card.append(h, pair);
    grid.append(card);
    mat.dispose(); floorMat.dispose(); outline.dispose();
  }
  log(`\nDONE\n${summary.join('\n')}`);
  document.title = 'Shader check: done';
}
run();
