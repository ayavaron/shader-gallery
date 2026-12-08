import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { TeapotGeometry } from 'three/addons/geometries/TeapotGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SHADERS } from '../shaders/index.js';
import { SHAPES, MODES, lfoOffset, createLfo, restoreLfo, stepLfo, shapeValue, speedFromSlider, sliderFromSpeed, formatSpeed } from './lfo.js';
import { EnvMapRig, ENV_MODES } from '../shaders/envmap.js';
import { createSharedUniforms, createMaterial, createOutlineMaterial, prepareOutlineGeometry } from '../shaders/material.js';

const $ = (id) => document.getElementById(id);

// ---------- renderer, camera, controls ----------
const viewport = $('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#222');
const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 200);
camera.position.set(6.5, 4.6, 8.4);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.8, 0);
orbit.enableDamping = true;

const shared = createSharedUniforms();

const tc = new TransformControls(camera, renderer.domElement);
tc.setSize(0.8);
tc.addEventListener('dragging-changed', (e) => { orbit.enabled = !e.value; });
scene.add(tc.getHelper());

// ---------- light gizmo ----------
const lightGroup = new THREE.Group();
lightGroup.position.copy(shared.uLightPos.value);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffe9a0 }));
const halo = new THREE.Mesh(new THREE.RingGeometry(0.19, 0.22, 48),
  new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
lightGroup.add(bulb, halo);
scene.add(lightGroup);

const dropGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
const dropLine = new THREE.Line(dropGeo, new THREE.LineBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.5 }));
const dropMark = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.14, 32),
  new THREE.MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
dropMark.rotation.x = -Math.PI / 2;
scene.add(dropLine, dropMark);

// ---------- geometry ----------
const GEOMS = {
  'Torus knot': () => new THREE.TorusKnotGeometry(0.6, 0.22, 240, 36),
  'Teapot': () => new TeapotGeometry(0.55, 14),
  'Sphere': () => new THREE.SphereGeometry(0.8, 96, 64),
  'Rounded box': () => new RoundedBoxGeometry(1.2, 1.2, 1.2, 6, 0.16),
  'Box': () => new THREE.BoxGeometry(1.2, 1.2, 1.2),
  'Torus': () => new THREE.TorusGeometry(0.65, 0.28, 48, 128),
  'Icosahedron': () => new THREE.IcosahedronGeometry(0.85, 0),
  'Geodesic': () => new THREE.IcosahedronGeometry(0.85, 2),
  'Dodecahedron': () => new THREE.DodecahedronGeometry(0.8, 0),
  'Cylinder': () => new THREE.CylinderGeometry(0.6, 0.6, 1.4, 64, 1),
  'Cone': () => new THREE.ConeGeometry(0.7, 1.5, 64, 1),
  'Capsule': () => new THREE.CapsuleGeometry(0.45, 0.8, 12, 48),
};
const addSelect = $('add-object');
for (const name of Object.keys(GEOMS)) addSelect.append(new Option(name, name));

const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 128), undefined);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// ---------- state ----------
// Every shader in use (the gallery shader plus any assigned per object or to the floor) has one
// material set. state.def / mat / floorMat / outlineMat / base / floorBase point at the FOCUS set:
// the one the Parameters panel edits (the selected object's own shader, otherwise the gallery shader).
const state = {
  index: 0, galleryDef: null,
  def: null, mat: null, floorMat: null, outlineMat: null,
  overrides: {}, // per shader id: { param: value }
  selected: null, mode: 'translate', orbitLight: false, orbitSpeed: 0.6,
  base: {}, floorBase: {}, // unmodulated param values for the current shader (sliders edit these)
  openMod: null,           // assignment key whose LFO picker is open
};
const lfos = [];
const assignments = new Map(); // 'shaderId:uParam' or 'scene:light.x' -> Map(LFO id -> strength 0..1)
const liveEls = new Map();     // assignment key -> DOM bits showing the live modulated value
const objects = [];

// ---------- cube map (for shaders with an env) ----------
const rig = new EnvMapRig(renderer, shared);
const ENV_IMAGE_KEY = 'shader-gallery:env-image' + (new URLSearchParams(location.search).get('save') ? ':' + new URLSearchParams(location.search).get('save').replace(/[^\w-]/g, '').slice(0, 40) : ''); // the uploaded image, kept apart from the 1 s autosave
const envUI = { imageDataUrl: null };

// any image → a JPEG data URL at most 2048 wide (small enough for saves and exports) → the rig
async function loadEnvImage(src, { remember = true } = {}) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, 2048 / img.naturalWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  envUI.imageDataUrl = c.toDataURL('image/jpeg', 0.9);
  rig.setImage(new THREE.CanvasTexture(c));
  if (remember) {
    try { localStorage.setItem(ENV_IMAGE_KEY, envUI.imageDataUrl); }
    catch { toast('Image too large to keep after reload'); }
  }
  renderEnvPanel();
}
function clearEnvImage() {
  envUI.imageDataUrl = null;
  rig.clearImage();
  localStorage.removeItem(ENV_IMAGE_KEY);
  renderEnvPanel();
}

const ENV_LABELS = { procedural: "Shader's own", image: 'Image', feedback: 'Feedback' };
const ENV_TIPS = {
  procedural: 'The environment the shader generates itself',
  image: 'Your uploaded image, read as a 360° panorama; the shader animates how it is mapped',
  feedback: "Each frame the shader rebuilds the cube map from the previous frame's (seeded from your image, or from its own environment if there is none)",
};
function renderEnvPanel() {
  const box = $('env-modes');
  box.innerHTML = '';
  for (const m of ENV_MODES) {
    const b = el('button', 'seg' + (rig.mode === m ? ' on' : ''), ENV_LABELS[m]);
    b.title = ENV_TIPS[m];
    b.disabled = m === 'image' && !rig.hasImage;
    b.onclick = () => { rig.setMode(m); renderEnvPanel(); };
    box.append(b);
  }
  $('env-status').textContent = rig.usesEnv
    ? `${rig.def.name} uses the cube map${rig.def.env.feedback ? ' and has its own feedback rule' : ''}.`
    : `No shader in use needs a cube map; these settings wait for one that does (family: Animated cube maps).`;
  $('env-thumb').hidden = !envUI.imageDataUrl;
  if (envUI.imageDataUrl) $('env-thumb').src = envUI.imageDataUrl;
  $('env-clear').hidden = !envUI.imageDataUrl;
  $('env-restart').disabled = rig.mode !== 'feedback';
}
$('env-upload').onclick = () => $('env-file').click();
$('env-file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    await loadEnvImage(url);
    rig.setMode('image');
    renderEnvPanel();
    toast(`Cube map from ${file.name}`);
  } catch (err) {
    console.warn(err);
    toast(`Couldn't read ${file.name} as an image`);
  } finally {
    URL.revokeObjectURL(url);
  }
};
$('env-clear').onclick = clearEnvImage;
$('env-restart').onclick = () => { rig.reset(); toast('Feedback restarted'); };

function addObject(kind, x = 0, z = 0, opts = {}) {
  const geo = GEOMS[kind]();
  geo.computeBoundingBox();
  const mesh = new THREE.Mesh(geo, state.mat);
  mesh.name = kind;
  const same = objects.filter((o) => o.name === kind).length;
  mesh.userData.label = opts.label ?? (same ? `${kind} ${same + 1}` : kind);
  mesh.userData.shaderId = opts.shaderId ?? null; // null = follows the gallery shader
  const hull = new THREE.Mesh(prepareOutlineGeometry(geo), state.outlineMat);
  hull.raycast = () => {};
  mesh.add(hull);
  mesh.userData.hull = hull;
  mesh.position.set(x, opts.y ?? -geo.boundingBox.min.y, z);
  if (opts.pos) mesh.position.fromArray(opts.pos);
  if (opts.rot) mesh.rotation.set(...opts.rot);
  if (opts.scale) mesh.scale.fromArray(opts.scale);
  scene.add(mesh);
  objects.push(mesh);
  if (state.galleryDef) applyMaterials();
  renderObjectsPanel();
  return mesh;
}

function removeObject(mesh) {
  const i = objects.indexOf(mesh);
  if (i < 0) return;
  objects.splice(i, 1);
  if (state.selected === mesh) select(null);
  scene.remove(mesh);
  mesh.geometry.dispose();
  mesh.userData.hull.geometry.dispose();
  applyMaterials();
  renderObjectsPanel();
}

function syncHulls() {
  for (const o of objects) {
    const set = sets.get(shaderIdOf(o));
    o.userData.hull.visible = (set?.mat.uniforms.uOutlineWidth?.value ?? 0) > 0;
  }
}

// ---------- shaders ----------
const sets = new Map(); // shader id -> { def, mat, floorMat, outlineMat, base, floorBase }
const defById = (id) => SHADERS.find((d) => d.id === id);
const shaderIdOf = (target) => target.userData.shaderId ?? state.galleryDef.id; // an object or the floor
floor.userData.shaderId = null;
floor.userData.label = 'Floor';

function getSet(def) {
  let set = sets.get(def.id);
  if (set) return set;
  const ov = state.overrides[def.id] ??= {};
  const mat = createMaterial(def, { overrides: ov, shared });
  const floorMat = createMaterial(def, { overrides: { ...ov, ...(def.floor || {}) }, shared });
  set = { def, mat, floorMat, outlineMat: createOutlineMaterial(mat), base: {}, floorBase: {} };
  for (const key of Object.keys(def.params)) {
    set.base[key] = cloneVal(mat.uniforms[key].value);
    set.floorBase[key] = cloneVal(floorMat.uniforms[key].value);
  }
  sets.set(def.id, set);
  return set;
}
function dropSet(id) {
  const set = sets.get(id);
  if (!set) return;
  set.mat.dispose(); set.floorMat.dispose(); set.outlineMat.dispose();
  sets.delete(id);
}

// Give every object and the floor the material of its shader; drop sets nobody uses.
function applyMaterials() {
  const used = new Set([state.galleryDef.id]);
  for (const o of objects) {
    const set = getSet(defById(shaderIdOf(o)) ?? state.galleryDef);
    o.material = set.mat;
    o.userData.hull.material = set.outlineMat;
    used.add(set.def.id);
  }
  const floorSet = getSet(defById(shaderIdOf(floor)) ?? state.galleryDef);
  floor.material = floorSet.floorMat;
  used.add(floorSet.def.id);
  for (const id of [...sets.keys()]) if (!used.has(id)) dropSet(id);
  // one cube-map rig: the gallery shader's env if it has one, else the first env shader in use
  const envDef = [state.galleryDef, ...[...used].map(defById)].find((d) => d?.env) ?? state.galleryDef;
  const envSet = getSet(envDef);
  if (rig.def !== envDef || rig.surface !== envSet.mat) { rig.setShader(envDef, envSet.mat); rig.surface = envSet.mat; }
  syncHulls();
}

// Point the Parameters panel at the selected object's own shader, or the gallery shader.
function setFocus() {
  const t = state.selected;
  const own = t && t !== lightGroup && t.userData.shaderId ? defById(t.userData.shaderId) : null;
  const set = getSet(own ?? state.galleryDef);
  Object.assign(state, { def: set.def, mat: set.mat, floorMat: set.floorMat, outlineMat: set.outlineMat, base: set.base, floorBase: set.floorBase });
  state.openMod = null;
  renderInfo();
  renderParams();
  renderEnvPanel();
}

// gallery shader: everything without its own shader follows it
function setShader(i) {
  state.index = i;
  state.galleryDef = SHADERS[i];
  scene.background = new THREE.Color(state.galleryDef.background ?? '#222');
  applyMaterials();
  setFocus();
  renderShaderList();
  renderObjectsPanel();
}

// target = an object or the floor; id = shader id, or null to follow the gallery shader
function assignShader(target, id) {
  target.userData.shaderId = id || null; // a chosen shader is pinned, even if it matches the gallery shader
  applyMaterials();
  if (state.selected === target || !state.selected) setFocus();
  renderObjectsPanel();
  renderShaderList();
}

// ---------- objects panel: a shader picker per object and the floor ----------
function shaderOptions(selectEl, currentId) {
  selectEl.append(new Option(`Gallery shader (${state.galleryDef.name})`, ''));
  let group = null, fam = null;
  for (const d of SHADERS) {
    if (d.family !== fam) { fam = d.family; group = el('optgroup'); group.label = fam ?? 'Other'; selectEl.append(group); }
    group.append(new Option(d.name, d.id, false, d.id === currentId));
  }
  if (!currentId) selectEl.value = '';
}
function renderObjectsPanel() {
  const box = $('objects-list');
  if (!box || !state.galleryDef) return;
  box.innerHTML = '';
  for (const t of [floor, ...objects]) {
    const row = el('div', 'obj-row' + (state.selected === t ? ' on' : ''));
    const name = el('button', 'obj-name', t.userData.label);
    name.title = t === floor ? 'Select the floor' : 'Select this object';
    name.onclick = () => select(state.selected === t ? null : t);
    const pick = el('select', 'obj-shader');
    shaderOptions(pick, t.userData.shaderId);
    pick.title = 'Shader for this object';
    pick.onchange = () => { assignShader(t, pick.value || null); pick.blur(); };
    row.append(name, pick);
    box.append(row);
  }
  const own = [floor, ...objects].filter((t) => t.userData.shaderId).length;
  $('objects-reset').disabled = !own;
}
$('objects-reset').onclick = () => {
  for (const t of [floor, ...objects]) t.userData.shaderId = null;
  applyMaterials();
  setFocus();
  renderObjectsPanel();
};

// The list is built once per filter change; switching shader only moves the highlight.
function buildShaderList() {
  const list = $('shader-list');
  const terms = $('shader-filter').value.toLowerCase().split(/\s+/).filter(Boolean);
  list.innerHTML = '';
  let family = null, shown = 0;
  SHADERS.forEach((def, i) => {
    const hay = [def.name, def.id, def.family, def.tagline, ...(def.concepts || [])].join(' ').toLowerCase();
    if (!terms.every((t) => hay.includes(t))) return;
    if (def.family !== family) {
      family = def.family;
      list.append(el('div', 'fam', family ?? 'Other'));
    }
    const b = el('button', 'shader-btn');
    b.dataset.index = i;
    b.title = def.tagline;
    b.append(el('span', 'num', String(i + 1)), el('span', 'nm', def.name));
    b.onclick = (e) => {
      const t = state.selected;
      if (e.shiftKey && t && t !== lightGroup) { assignShader(t, def.id); toast(`${t.userData.label}: ${def.name}`); }
      else setShader(i);
    };
    list.append(b);
    shown++;
  });
  if (!shown) list.append(el('div', 'no-match', 'No shaders match.'));
  renderShaderList();
}
function renderShaderList() {
  for (const b of $('shader-list').querySelectorAll('.shader-btn')) {
    const on = +b.dataset.index === state.index;
    b.classList.toggle('active', on);
    b.classList.toggle('used', !on && [floor, ...objects].some((t) => t.userData.shaderId === SHADERS[+b.dataset.index].id));
    if (on) b.scrollIntoView({ block: 'nearest' });
  }
}
$('shader-filter').oninput = buildShaderList;
$('shader-filter').onkeydown = (e) => {
  if (e.key === 'Enter') $('shader-list').querySelector('.shader-btn')?.click();
  if (e.key === 'Escape') { e.target.value = ''; buildShaderList(); e.target.blur(); }
};

function renderInfo() {
  const def = state.def;
  const info = $('info');
  info.innerHTML = `<h2>${def.name}</h2><p class="tagline"></p><div class="chips"></div><p class="perf"></p>`;
  info.querySelector('.tagline').textContent = def.tagline;
  for (const c of def.concepts) {
    const s = document.createElement('span');
    s.className = 'chip';
    s.textContent = c;
    info.querySelector('.chips').append(s);
  }
  info.querySelector('.perf').textContent = `Perf: ${def.perf}  ·  shaders/${def.id}.js`;
  const users = [floor, ...objects].filter((t) => shaderIdOf(t) === def.id).map((t) => t.userData.label);
  const who = el('p', 'users', def === state.galleryDef
    ? `Gallery shader · on ${users.length === objects.length + 1 ? 'everything' : users.join(', ') || 'nothing'}`
    : `Own shader of ${users.join(', ')}${users.length > 1 ? ' · edits apply to all of them' : ''}`);
  info.querySelector('h2').after(who);
}

const fmt = (v, step) => (step >= 1 ? v.toFixed(0) : step >= 0.1 ? v.toFixed(1) : v.toFixed(2));

const cloneVal = (v) => (v?.isColor ? v.clone() : v);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const paramKey = (key) => `${state.def.id}:${key}`;
const isModulated = (akey) => (assignments.get(akey)?.size ?? 0) > 0;

function renderParams() {
  const def = state.def;
  const box = $('params');
  box.innerHTML = '';
  for (const k of [...liveEls.keys()]) if (!k.startsWith('scene:')) liveEls.delete(k);
  for (const [key, p] of Object.entries(def.params)) {
    const akey = paramKey(key);
    const floorOwns = def.floor && key in def.floor;
    const row = el('div', p.type === 'color' ? 'row color' : 'row');
    const label = el('label', null, p.label ?? key);
    label.title = key;
    row.append(label);
    if (p.type === 'color') {
      const input = el('input');
      input.type = 'color';
      input.value = '#' + state.base[key].getHexString();
      input.oninput = () => {
        state.base[key].set(input.value);
        if (!floorOwns) state.floorBase[key].set(input.value);
        if (!isModulated(akey)) restoreParam(key);
        state.overrides[def.id][key] = input.value;
      };
      const swatch = el('span', 'live-swatch');
      swatch.title = 'Live (modulated) colour';
      row.append(input, swatch);
      liveEls.set(akey, { swatch });
    } else {
      const wrap = el('div', 'slider');
      const input = el('input');
      input.type = 'range';
      Object.assign(input, { min: p.min, max: p.max, step: p.step ?? 0.01, value: state.base[key] });
      const tick = el('span', 'live-tick');
      wrap.append(input, tick);
      const out = el('output', null, fmt(state.base[key], p.step ?? 0.01));
      input.oninput = () => {
        const v = parseFloat(input.value);
        state.base[key] = v;
        if (!floorOwns) state.floorBase[key] = v;
        if (!isModulated(akey)) restoreParam(key);
        out.textContent = fmt(v, p.step ?? 0.01);
        state.overrides[def.id][key] = v;
      };
      row.append(wrap, out);
      liveEls.set(akey, { tick, p });
    }
    row.append(modButton(akey, () => restoreParam(key)));
    row.classList.toggle('modulated', isModulated(akey));
    box.append(row);
    if (state.openMod === akey) box.append(modPicker(akey, () => restoreParam(key)));
  }
}

// put a param's uniforms back to its unmodulated base values (focus set unless given)
function restoreParam(key, set = sets.get(state.def.id)) {
  if (!set) return;
  const u = set.mat.uniforms[key], fu = set.floorMat.uniforms[key];
  if (!u) return;
  if (u.value.isColor) { u.value.copy(set.base[key]); fu.value.copy(set.floorBase[key]); }
  else { u.value = set.base[key]; fu.value = set.floorBase[key]; }
  if (key === 'uOutlineWidth') syncHulls();
}

// ---------- LFO assignment UI ----------
function modButton(akey, onCleared) {
  const b = el('button', 'mod-btn');
  b.title = 'Assign LFOs';
  const ids = assignments.get(akey);
  const assigned = lfos.filter((l) => ids?.has(l.id));
  if (assigned.length) {
    for (const l of assigned) {
      const d = el('span', 'mod-dot', l.name);
      d.style.background = l.color;
      b.append(d);
    }
  } else b.textContent = '∿';
  b.classList.toggle('open', state.openMod === akey);
  b.onclick = () => { state.openMod = state.openMod === akey ? null : akey; renderModUI(); };
  return b;
}

function modPicker(akey, onCleared) {
  const pop = el('div', 'mod-pop');
  if (!lfos.length) {
    pop.append(el('span', 'mod-empty', 'No LFOs yet.'));
    const add = el('button', 'small', '+ Add LFO');
    add.onclick = () => { const l = addLfo(); toggleAssign(akey, l.id, onCleared); };
    pop.append(add);
    return pop;
  }
  for (const l of lfos) {
    const links = assignments.get(akey);
    const on = links?.has(l.id);
    const line = el('div', 'mod-line');
    const c = el('button', 'lfo-chip' + (on ? ' on' : ''), `LFO ${l.name}`);
    c.style.setProperty('--c', l.color);
    c.title = on ? 'Unassign' : 'Assign';
    c.onclick = () => toggleAssign(akey, l.id, onCleared);
    line.append(c);
    if (on) {
      const input = el('input');
      input.type = 'range';
      Object.assign(input, { min: 0, max: 1, step: 0.01, value: links.get(l.id) });
      input.title = `Strength of LFO ${l.name} on this parameter`;
      input.style.setProperty('accent-color', l.color);
      const out = el('output', null, `${Math.round(links.get(l.id) * 100)}%`);
      input.oninput = () => {
        links.set(l.id, parseFloat(input.value));
        out.textContent = `${Math.round(input.value * 100)}%`;
      };
      input.onchange = () => renderLfos(); // refresh the strengths listed on the LFO card
      line.append(input, out);
    } else line.append(el('span', 'mod-empty', 'not assigned'));
    pop.append(line);
  }
  return pop;
}

function toggleAssign(akey, id, onCleared) {
  let set = assignments.get(akey);
  if (!set) assignments.set(akey, (set = new Map()));
  if (set.has(id)) set.delete(id); else set.set(id, 1);
  if (!set.size) { assignments.delete(akey); onCleared?.(); }
  renderModUI();
}

function renderModUI() {
  renderParams();
  renderLightRows();
  renderLfos();
}

// ---------- modulation ----------
// Every LFO on a parameter contributes lfoOffset (a fraction of the range, shaped by its mode)
// times that link's strength; contributions add.
const hsl = { h: 0, s: 0, l: 0 };
function modSum(akey) {
  const links = assignments.get(akey);
  if (!links?.size) return null;
  let s = 0;
  for (const l of lfos) if (links.has(l.id)) s += lfoOffset(l) * links.get(l.id);
  return s;
}
function modFloat(p, base, s) {
  let v = base + s * (p.max - p.min);
  v = Math.min(p.max, Math.max(p.min, v));
  if ((p.step ?? 0) >= 1) v = Math.round(v / p.step) * p.step;
  return v;
}
// colours: the LFO turns the hue; a colour's range is one full turn of the hue wheel
function modColor(target, base, s) {
  base.getHSL(hsl, THREE.SRGBColorSpace);
  target.setHSL(hsl.h + s - Math.floor(hsl.h + s), hsl.s, hsl.l, THREE.SRGBColorSpace);
}

const LIGHT_AXES = ['x', 'y', 'z'];
const LIGHT_RANGE = 6; // the light's range per axis: center mode at depth 1 moves it +-3 units
const lightOffset = new THREE.Vector3();

function applyModulation() {
  let hulls = false;
  for (const set of sets.values()) {
    const def = set.def;
    for (const [key, p] of Object.entries(def.params)) {
      const akey = `${def.id}:${key}`;
      const s = modSum(akey);
      if (s === null) continue;
      const u = set.mat.uniforms[key], fu = set.floorMat.uniforms[key];
      const live = def === state.def ? liveEls.get(akey) : null;
      if (p.type === 'color') {
        modColor(u.value, set.base[key], s);
        modColor(fu.value, set.floorBase[key], s);
        if (live) live.swatch.style.background = '#' + u.value.getHexString();
      } else {
        u.value = modFloat(p, set.base[key], s);
        fu.value = modFloat(p, set.floorBase[key], s);
        if (live) live.tick.style.left = `${((u.value - p.min) / (p.max - p.min)) * 100}%`;
      }
      if (key === 'uOutlineWidth') hulls = true;
    }
  }
  if (hulls) syncHulls();

  for (const ax of LIGHT_AXES) {
    const akey = `scene:light.${ax}`;
    const s = modSum(akey);
    lightOffset[ax] = s === null ? 0 : s * LIGHT_RANGE;
    const live = liveEls.get(akey);
    if (live) live.out.textContent = (lightGroup.position[ax] + lightOffset[ax]).toFixed(2);
  }
  bulb.position.copy(lightOffset);
  halo.position.copy(lightOffset);
  shared.uLightPos.value.copy(lightGroup.position).add(lightOffset);
}

// ---------- light position as modulation targets ----------
function renderLightRows() {
  const box = $('light-mod');
  box.innerHTML = '';
  for (const ax of LIGHT_AXES) {
    const akey = `scene:light.${ax}`;
    const row = el('div', 'row light');
    row.append(el('label', null, `Light ${ax.toUpperCase()}`));
    const out = el('output', null, (lightGroup.position[ax] + lightOffset[ax]).toFixed(2));
    row.append(el('span', 'dim-note', 'drag the light to set'), out, modButton(akey));
    row.classList.toggle('modulated', isModulated(akey));
    box.append(row);
    liveEls.set(akey, { out });
    if (state.openMod === akey) box.append(modPicker(akey));
  }
}

// ---------- LFO panel ----------
function addLfo() {
  const l = createLfo(lfos.map((x) => x.name));
  lfos.push(l);
  return l;
}

function removeLfo(lfo) {
  lfos.splice(lfos.indexOf(lfo), 1);
  for (const [akey, set] of [...assignments]) {
    if (!set.delete(lfo.id) || set.size) continue;
    assignments.delete(akey);
    const [owner, key] = akey.split(':');
    if (sets.has(owner)) restoreParam(key, sets.get(owner));
  }
  renderModUI();
}

function describeTarget(akey) {
  const [owner, key] = akey.split(':');
  if (owner === 'scene') return `Light ${key.slice(-1).toUpperCase()}`;
  const def = SHADERS.find((d) => d.id === owner);
  const label = def?.params[key]?.label ?? key;
  return owner === state.def.id ? label : `${def?.name ?? owner}: ${label}`;
}

function lfoSlider(labelText, min, max, step, value, format, onInput) {
  const row = el('div', 'row');
  row.append(el('label', null, labelText));
  const input = el('input');
  input.type = 'range';
  Object.assign(input, { min, max, step, value });
  const out = el('output', null, format(value));
  input.oninput = () => { const v = parseFloat(input.value); onInput(v); out.textContent = format(v); };
  row.append(input, out);
  return row;
}

function renderLfos() {
  const box = $('lfo-list');
  box.innerHTML = '';
  for (const l of lfos) {
    const card = el('div', 'lfo');
    card.style.setProperty('--c', l.color);
    const head = el('div', 'lfo-head');
    head.append(el('span', 'lfo-name', `LFO ${l.name}`));
    const shape = el('select');
    for (const sh of SHAPES) shape.append(new Option(sh, sh, false, sh === l.shape));
    shape.onchange = () => { l.shape = shape.value; shape.blur(); };
    const del = el('button', 'lfo-del', '×');
    del.title = 'Remove LFO';
    del.onclick = () => removeLfo(l);
    head.append(shape, del);
    const modes = el('div', 'lfo-modes');
    modes.append(el('span', 'lfo-modes-label', 'Relative to setting'));
    const MODE_TIPS = {
      negative: 'Only pulls the parameter down: the setting is the top',
      center: 'Swings both ways around the setting',
      positive: 'Only pushes the parameter up: the setting is the bottom',
    };
    for (const m of MODES) {
      const b = el('button', 'lfo-mode' + (l.mode === m ? ' on' : ''), m);
      b.title = MODE_TIPS[m];
      b.onclick = () => { l.mode = m; renderLfos(); };
      modes.append(b);
    }
    const canvas = el('canvas', 'lfo-scope');
    canvas.width = 560;
    canvas.height = 80;
    l._canvas = canvas;
    card.append(head, modes, canvas,
      lfoSlider('Speed', 0, 1, 0.001, sliderFromSpeed(l.speed), (x) => formatSpeed(speedFromSlider(x)), (x) => (l.speed = speedFromSlider(x))),
      lfoSlider('Depth', 0, 1, 0.01, l.depth, (x) => x.toFixed(2), (x) => (l.depth = x)),
      lfoSlider('Phase', 0, 1, 0.01, l.phase, (x) => `${Math.round(x * 360)}°`, (x) => (l.phase = x)));
    const targets = [...assignments].filter(([, links]) => links.has(l.id)).map(([k, links]) => {
      const st = links.get(l.id);
      return st < 1 ? `${describeTarget(k)} ${Math.round(st * 100)}%` : describeTarget(k);
    });
    card.append(el('div', 'lfo-targets', targets.length ? `→ ${targets.join(', ')}` : 'Not assigned: use ∿ on any parameter'));
    box.append(card);
  }
}

// scrolling scope: two cycles, now in the middle, scaled by depth.
// The bright horizontal line is the parameter's setting: middle for center, bottom for positive, top for negative.
function drawScopes() {
  for (const l of lfos) {
    const c = l._canvas;
    if (!c?.isConnected) continue;
    const g = c.getContext('2d');
    const W = c.width, H = c.height, mid = H / 2, amp = H * 0.42;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, mid - amp); g.lineTo(W, mid - amp);
    g.moveTo(0, mid + amp); g.lineTo(W, mid + amp);
    g.moveTo(0, mid); g.lineTo(W, mid);
    g.moveTo(W / 2, 0); g.lineTo(W / 2, H);
    g.stroke();
    // map an LFO value (-1..1) to a y position for this mode
    const yOf = l.mode === 'positive' ? (v) => mid + amp - (v + 1) * amp * l.depth
      : l.mode === 'negative' ? (v) => mid - amp + (v + 1) * amp * l.depth
      : (v) => mid - v * amp * l.depth;
    const baseY = l.mode === 'positive' ? mid + amp : l.mode === 'negative' ? mid - amp : mid;
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, baseY); g.lineTo(W, baseY); g.stroke();
    const P = l.acc + l.phase;
    g.strokeStyle = l.color;
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i <= W; i += 2) {
      const y = yOf(shapeValue(l.shape, P - 1 + (2 * i) / W, l.seed));
      i ? g.lineTo(i, y) : g.moveTo(i, y);
    }
    g.stroke();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(W / 2, yOf(l.value), 6, 0, Math.PI * 2);
    g.fill();
  }
}

$('add-lfo').onclick = () => { addLfo(); renderModUI(); };
$('sync-lfos').onclick = () => { for (const l of lfos) l.acc = 0; toast('LFOs restarted in sync'); };

function currentParams() {
  const out = {};
  for (const [key, p] of Object.entries(state.def.params)) {
    const v = state.base[key];
    out[key] = p.type === 'color' ? '#' + v.getHexString() : v;
  }
  return out;
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.style.opacity = 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.style.opacity = 0), 1400);
}

$('copy-params').onclick = async () => {
  const json = JSON.stringify({ shader: state.def.id, overrides: currentParams() }, null, 2);
  try { await navigator.clipboard.writeText(json); toast('Params copied'); }
  catch { console.log(json); toast('Clipboard blocked: params logged to console'); }
};
$('reset-params').onclick = () => {
  state.overrides[state.def.id] = {};
  dropSet(state.def.id);
  applyMaterials();
  setFocus();
};

// ---------- selection & transform ----------
function select(target) {
  const prevFocus = state.def;
  state.selected = target;
  if (!target || target === floor) tc.detach();
  else if (target === lightGroup) { tc.attach(lightGroup); tc.setMode('translate'); }
  else { tc.attach(target); tc.setMode(state.mode); }
  renderToolbar();
  renderObjectsPanel();
  if (state.galleryDef) {
    const own = target && target !== lightGroup && target.userData.shaderId ? defById(target.userData.shaderId) : state.galleryDef;
    if (own !== prevFocus) setFocus();
  }
}

function setMode(mode) {
  state.mode = mode;
  if (state.selected && state.selected !== lightGroup) tc.setMode(mode);
  renderToolbar();
}

function renderToolbar() {
  const isLight = state.selected === lightGroup, isFloor = state.selected === floor;
  for (const m of ['translate', 'rotate', 'scale']) {
    const b = $('mode-' + m);
    b.classList.toggle('on', isLight ? m === 'translate' : state.mode === m);
    b.disabled = (isLight && m !== 'translate') || isFloor;
  }
  $('delete-object').disabled = !state.selected || isLight || isFloor;
  $('select-light').classList.toggle('on', isLight);
  $('orbit-light').classList.toggle('on', state.orbitLight);
  $('toggle-floor').classList.toggle('on', floor.visible);
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, onGizmo: tc.axis !== null }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const onGizmo = down.onGizmo;
  down = null;
  if (moved > 4 || onGizmo || e.button !== 0) return;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects([...objects, bulb, ...(floor.visible ? [floor] : [])], false)[0];
  select(hit ? (hit.object === bulb ? lightGroup : hit.object) : null);
});

addSelect.onchange = () => {
  if (!addSelect.value) return;
  const a = Math.random() * Math.PI * 2;
  const m = addObject(addSelect.value, Math.cos(a) * 1.6, Math.sin(a) * 1.6);
  addSelect.value = '';
  addSelect.blur();
  select(m);
};
$('mode-translate').onclick = () => setMode('translate');
$('mode-rotate').onclick = () => setMode('rotate');
$('mode-scale').onclick = () => setMode('scale');
$('delete-object').onclick = () => state.selected && state.selected !== lightGroup && state.selected !== floor && removeObject(state.selected);
$('select-light').onclick = () => select(state.selected === lightGroup ? null : lightGroup);
$('orbit-light').onclick = () => { state.orbitLight = !state.orbitLight; renderToolbar(); };
$('toggle-floor').onclick = () => { floor.visible = !floor.visible; renderToolbar(); };
$('light-color').oninput = (e) => shared.uLightColor.value.set(e.target.value);
$('orbit-speed').oninput = (e) => {
  state.orbitSpeed = parseFloat(e.target.value);
  $('orbit-speed-out').textContent = state.orbitSpeed.toFixed(2);
};

window.addEventListener('keydown', (e) => {
  const t = e.target instanceof Element ? e.target : document.body;
  if (t.closest('textarea, select') || (t.tagName === 'INPUT' && !['range', 'color', 'checkbox'].includes(t.type))) return;
  const k = e.key.toLowerCase();
  const n = SHADERS.length;
  const bracket = e.code === 'BracketLeft' || k === '[' || k === '{' ? -1 : e.code === 'BracketRight' || k === ']' || k === '}' ? 1 : 0;
  const sel = state.selected;
  if (bracket && e.shiftKey && sel && sel !== lightGroup) {
    const cur = SHADERS.findIndex((d) => d.id === shaderIdOf(sel));
    const next = SHADERS[(cur + bracket + n) % n];
    assignShader(sel, next.id);
    toast(`${sel.userData.label}: ${next.name}`);
  } else if (bracket) setShader((state.index + bracket + n) % n);
  else if (k === 'w') setMode('translate');
  else if (k === 'e') setMode('rotate');
  else if (k === 'r') setMode('scale');
  else if (k === 'l') select(state.selected === lightGroup ? null : lightGroup);
  else if (k === 'o') $('orbit-light').click();
  else if (k === 'f') $('toggle-floor').click();
  else if (k === 'escape') select(null);
  else if ((k === 'delete' || k === 'backspace') && state.selected && state.selected !== lightGroup && state.selected !== floor) removeObject(state.selected);
});

// ---------- resize ----------
const bufSize = new THREE.Vector2();
function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  shared.uResolution.value.copy(renderer.getDrawingBufferSize(bufSize));
  shared.uDpr.value = renderer.getPixelRatio();
}
new ResizeObserver(resize).observe(viewport);

// ---------- start ----------
// ---------- save / restore (localStorage) ----------
// Keeps LFOs, their assignments, every shader's parameter tweaks and the current shader.
// ?save=name gives a tab its own save slot (two tabs on the same slot overwrite each other)
const SLOT = new URLSearchParams(location.search).get('save')?.replace(/[^\w-]/g, '').slice(0, 40) || '';
const SAVE_KEY = 'shader-gallery:v1' + (SLOT ? ':' + SLOT : '');
let lastSaved = null;
let pendingObjectShaders = {}; // label -> shader id (older saves without a scene)
let pendingScene = null;       // the saved scene, applied once the gallery shader exists

// ---------- scene: objects, floor, light, camera ----------
const DEFAULT_SCENE = {
  objects: [
    { kind: 'Torus knot', pos: [0, 1.35, 0], rot: [0.3, 0, 0] },
    { kind: 'Teapot', pos: [-2.2, null, 0.7] },
    { kind: 'Sphere', pos: [2.2, null, 0.2] },
    { kind: 'Icosahedron', pos: [0.4, null, -2.3], rot: [0.4, 0.6, 0] },
  ],
};
const r3 = (v) => Math.round(v * 1000) / 1000;
function sceneData() {
  return {
    objects: objects.map((o) => ({
      kind: o.name,
      label: o.userData.label,
      pos: o.position.toArray().map(r3),
      rot: [o.rotation.x, o.rotation.y, o.rotation.z].map(r3),
      scale: o.scale.toArray().map(r3),
      shader: o.userData.shaderId,
    })),
    floor: { visible: floor.visible, shader: floor.userData.shaderId },
    light: {
      pos: lightGroup.position.toArray().map(r3),
      color: '#' + shared.uLightColor.value.getHexString(),
      orbit: state.orbitLight,
      orbitSpeed: state.orbitSpeed,
    },
    camera: { pos: camera.position.toArray().map(r3), target: orbit.target.toArray().map(r3) },
  };
}
// Replace the scene. With no saved scene: the default objects, keeping per-object shaders by label (older saves).
function applyScene(sc) {
  select(null);
  for (const o of [...objects]) removeObject(o);
  const valid = (id) => (defById(id) ? id : null);
  for (const x of sc?.objects ?? DEFAULT_SCENE.objects) {
    if (!GEOMS[x.kind]) continue;
    const [px, py, pz] = x.pos ?? [0, null, 0];
    addObject(x.kind, px, pz, {
      y: py ?? undefined, rot: x.rot, scale: x.scale, label: x.label,
      shaderId: valid(sc ? x.shader : pendingObjectShaders[x.label ?? x.kind]),
    });
  }
  if (sc) {
    floor.visible = sc.floor?.visible ?? true;
    floor.userData.shaderId = valid(sc.floor?.shader);
    if (sc.light?.pos) lightGroup.position.fromArray(sc.light.pos);
    if (sc.light?.color) { shared.uLightColor.value.set(sc.light.color); $('light-color').value = sc.light.color; }
    state.orbitLight = !!sc.light?.orbit;
    if (sc.light?.orbitSpeed) {
      state.orbitSpeed = sc.light.orbitSpeed;
      $('orbit-speed').value = state.orbitSpeed;
      $('orbit-speed-out').textContent = state.orbitSpeed.toFixed(2);
    }
    if (sc.camera?.pos) camera.position.fromArray(sc.camera.pos);
    if (sc.camera?.target) orbit.target.fromArray(sc.camera.target);
    orbit.update();
  }
  applyMaterials();
  setFocus();
  renderShaderList();
  renderObjectsPanel();
  renderToolbar();
}
function resetSceneDefaults() {
  floor.visible = true;
  floor.userData.shaderId = null;
  lightGroup.position.set(2.5, 3.5, 2.0);
  shared.uLightColor.value.set('#ffffff'); $('light-color').value = '#ffffff';
  state.orbitLight = false;
  state.orbitSpeed = 0.6; $('orbit-speed').value = 0.6; $('orbit-speed-out').textContent = '0.60';
  camera.position.set(6.5, 4.6, 8.4);
  orbit.target.set(0, 0.8, 0);
  applyScene(null);
}
// Replaces LFOs, assignments and overrides with a save's contents; returns the saved shader's index.
function applySaveData(d) {
  if (!d || typeof d !== 'object' || (d.app && d.app !== 'shader-gallery') || !Array.isArray(d.lfos ?? []) || !Array.isArray(d.assignments ?? []))
    throw new Error('not a shader gallery save');
  lfos.length = 0;
  assignments.clear();
  for (const k of Object.keys(state.overrides)) delete state.overrides[k];
  Object.assign(state.overrides, d.overrides || {});
  for (const x of d.lfos || []) lfos.push(restoreLfo(x));
  const ids = new Set(lfos.map((l) => l.id));
  for (const [akey, arr] of d.assignments || []) {
    // v2: [[id, strength], ...]; v1: [id, ...] at full strength
    const links = new Map();
    for (const x of arr || []) {
      const [id, strength] = Array.isArray(x) ? x : [x, 1];
      if (ids.has(id)) links.set(id, Math.min(1, Math.max(0, Number(strength) || 0)));
    }
    if (links.size) assignments.set(akey, links);
  }
  state.openMod = null;
  rig.setMode(d.envMode ?? 'procedural');
  pendingObjectShaders = d.objectShaders ?? {};
  pendingScene = d.scene ?? null;
  for (const t of [floor, ...objects]) t.userData.shaderId = defById(pendingObjectShaders[t.userData.label]) ? pendingObjectShaders[t.userData.label] : null;
  for (const id of [...sets.keys()]) dropSet(id); // overrides changed: rebuild materials
  return Math.max(0, SHADERS.findIndex((s) => s.id === d.shader));
}
function loadSaved() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return 0;
    lastSaved = raw;
    return applySaveData(JSON.parse(raw));
  } catch (err) {
    console.warn('Saved gallery state ignored:', err);
    return 0;
  }
}
function saveJson(withImage = false) {
  return JSON.stringify({
    app: 'shader-gallery',
    version: 2,
    shader: state.galleryDef.id,
    objectShaders: Object.fromEntries([floor, ...objects].filter((t) => t.userData.shaderId).map((t) => [t.userData.label, t.userData.shaderId])),
    scene: sceneData(),
    overrides: state.overrides,
    lfos: lfos.map(({ id, name, color, shape, speed, depth, phase, mode, seed }) => ({ id, name, color, shape, speed, depth, phase, mode, seed })),
    assignments: [...assignments].map(([akey, links]) => [akey, [...links]]),
    envMode: rig.mode,
    ...(withImage && envUI.imageDataUrl ? { envImage: envUI.imageDataUrl } : {}),
  }, null, 2);
}
function saveState() {
  const json = saveJson();
  if (json === lastSaved) return;
  try { localStorage.setItem(SAVE_KEY, json); lastSaved = json; } catch (err) { console.warn('Could not save:', err); }
}
setInterval(saveState, 1000);

$('export-save').onclick = () => {
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([saveJson(true)], { type: 'text/plain' }));
  a.download = `shader-gallery-save-${stamp}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Save exported');
};
$('import-save').onclick = () => $('import-file').click();
$('import-file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const index = applySaveData(data);
    if (data.envImage) await loadEnvImage(data.envImage);
    rig.setMode(data.envMode ?? 'procedural'); // after the image exists
    setShader(index);
    if (data.scene) applyScene(data.scene); // older saves keep the current scene
    renderModUI();
    saveState();
    toast(`Loaded ${file.name}`);
  } catch (err) {
    console.warn(err);
    toast(`Couldn't load ${file.name}: it isn't a shader gallery save`);
  }
};
$('clear-save').onclick = () => {
  if (!confirm("Clear everything? This deletes all LFOs, their assignments, every shader's parameter changes and the scene (objects, light, camera). Export first if you want to keep them.")) return;
  applySaveData({});
  clearEnvImage();
  setShader(state.index);
  resetSceneDefaults();
  renderModUI();
  localStorage.removeItem(SAVE_KEY);
  lastSaved = null;
  saveState();
  toast('Cleared');
};
window.addEventListener('pagehide', saveState);

buildShaderList();
const savedEnvImage = localStorage.getItem(ENV_IMAGE_KEY);
if (savedEnvImage) await loadEnvImage(savedEnvImage, { remember: false }).catch((err) => console.warn('Saved cube map image ignored:', err));
setShader(loadSaved());
applyScene(pendingScene);
resize();
renderToolbar();
renderLightRows();
renderLfos();

const clock = new THREE.Clock();
const hud = $('hud');
let frames = 0, acc = 0;

function loop() {
  const dt = Math.min(clock.getDelta(), 0.1);
  shared.uTime.value += dt;
  if (state.orbitLight) {
    const p = lightGroup.position;
    const a = Math.atan2(p.z, p.x) + dt * state.orbitSpeed;
    const r = Math.hypot(p.x, p.z);
    p.set(Math.cos(a) * r, p.y, Math.sin(a) * r);
  }
  for (const l of lfos) stepLfo(l, dt);
  applyModulation();
  rig.update(dt);
  drawScopes();
  halo.quaternion.copy(camera.quaternion);
  const lp = shared.uLightPos.value;
  const arr = dropGeo.attributes.position.array;
  arr.set([lp.x, lp.y, lp.z, lp.x, 0.005, lp.z]);
  dropGeo.attributes.position.needsUpdate = true;
  dropMark.position.set(lp.x, 0.006, lp.z);
  dropLine.visible = dropMark.visible = floor.visible;

  orbit.update();
  renderer.render(scene, camera);

  frames++; acc += dt;
  if (acc >= 0.5) {
    hud.textContent = `${Math.round(frames / acc)} fps · ${shared.uResolution.value.x}×${shared.uResolution.value.y}`;
    frames = 0; acc = 0;
  }
}
renderer.setAnimationLoop(loop);

// ---------- benchmark ----------
// Renders each shader back-to-back into a fixed 1920x1080 target with a forced GPU sync,
// so the GPU runs flat out and the numbers compare across shaders (vsync'd fps can't).
async function benchmark({ width = 1920, height = 1080, frames = 120 } = {}) {
  const target = new THREE.WebGLRenderTarget(width, height, { samples: 4 });
  const cam = camera.clone();
  cam.aspect = width / height;
  cam.updateProjectionMatrix();
  const prevRes = shared.uResolution.value.clone(), prevDpr = shared.uDpr.value, prevIndex = state.index;
  const own = [floor, ...objects].map((t) => [t, t.userData.shaderId]);
  for (const [t] of own) t.userData.shaderId = null; // measure each shader on the whole scene
  shared.uResolution.value.set(width, height);
  shared.uDpr.value = 1;
  const pixel = new Uint8Array(4);
  const sync = () => renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel);
  const results = [];
  renderer.setAnimationLoop(null);
  renderer.setRenderTarget(target);
  tc.getHelper().visible = false;
  for (let f = 0; f < 300; f++) renderer.render(scene, cam); // let the GPU clock up first
  sync();
  for (let i = 0; i < SHADERS.length; i++) {
    setShader(i);
    for (let f = 0; f < 20; f++) renderer.render(scene, cam); // compile + warm up
    sync();
    const t0 = performance.now();
    for (let f = 0; f < frames; f++) { shared.uTime.value += 1 / 60; renderer.render(scene, cam); }
    sync();
    results.push({ shader: SHADERS[i].id, msPerFrame: +((performance.now() - t0) / frames).toFixed(2) });
    await new Promise((r) => setTimeout(r, 0));
  }
  renderer.setRenderTarget(null);
  tc.getHelper().visible = true;
  target.dispose();
  shared.uResolution.value.copy(prevRes);
  shared.uDpr.value = prevDpr;
  for (const [t, id] of own) t.userData.shaderId = id;
  setShader(prevIndex);
  renderer.setAnimationLoop(loop);
  console.table(results);
  return results;
}
$('run-bench').onclick = async () => {
  const out = $('bench-out');
  out.textContent = 'Running…';
  const r = await benchmark();
  out.textContent = r.map((x) => `${x.shader.padEnd(15)} ${x.msPerFrame.toFixed(2)} ms`).join('\n');
};

// for console tinkering
window.gallery = { sceneData, applyScene, sets, floor, assignShader, select, applyMaterials, saveState, lfos, assignments, addLfo, toggleAssign, renderModUI, benchmark, THREE, scene, camera, renderer, shared, state, objects, setShader, addObject };
