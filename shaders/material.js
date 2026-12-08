// Turns a shader definition (see any file in this folder) into three.js materials.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NPR_VERTEX, OUTLINE_VERTEX, OUTLINE_FRAGMENT } from './common.js';

// One set per scene: share it between materials and update it once per frame.
export function createSharedUniforms() {
  return {
    uLightPos: { value: new THREE.Vector3(2.5, 3.5, 2.0) },
    uLightColor: { value: new THREE.Color(1, 1, 1) },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: 1 },
    uEnvMap: { value: null },  // cube map for env shaders (see envmap.js)
    uEnvMapMode: { value: 0 }, // 0 procedural, 1 image, 2 feedback
  };
}

// Uniforms for a definition's params; overrides take '#rrggbb' strings for colours.
export function paramUniforms(def, overrides = {}) {
  const u = {};
  for (const [key, p] of Object.entries(def.params)) {
    const v = overrides[key] ?? p.value;
    u[key] = { value: p.type === 'color' ? new THREE.Color(v) : v };
  }
  return u;
}

export function createMaterial(def, { overrides = {}, shared = createSharedUniforms() } = {}) {
  return new THREE.ShaderMaterial({
    name: def.id,
    uniforms: { ...shared, ...paramUniforms(def, overrides) },
    vertexShader: def.vertexShader ?? NPR_VERTEX,
    fragmentShader: def.fragmentShader,
    ...(def.materialOptions || {}),
  });
}

// Outline material that reads uOutlineColor / uOutlineWidth from the surface material,
// so editing those params on one updates both.
export function createOutlineMaterial(surfaceMaterial) {
  const u = surfaceMaterial.uniforms;
  return new THREE.ShaderMaterial({
    name: `${surfaceMaterial.name}-outline`,
    uniforms: {
      uOutlineColor: u.uOutlineColor ?? { value: new THREE.Color(0x000000) },
      uOutlineWidth: u.uOutlineWidth ?? { value: 0 },
      uResolution: u.uResolution,
      uDpr: u.uDpr,
    },
    vertexShader: OUTLINE_VERTEX,
    fragmentShader: OUTLINE_FRAGMENT,
    side: THREE.BackSide,
  });
}

// Hull geometry with welded, smoothed normals so hard-edged meshes (boxes) don't crack.
export function prepareOutlineGeometry(geometry) {
  let g = geometry.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  return g;
}
