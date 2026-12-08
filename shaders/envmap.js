// Cube-map sources for env shaders (definitions with an `env` field).
//
//   const rig = new EnvMapRig(renderer, shared);   // shared = createSharedUniforms()
//   rig.setShader(def, surfaceMaterial);           // whenever the env shader changes
//   rig.setImage(texture);                         // any image, read as an equirectangular panorama
//   rig.setMode('procedural' | 'image' | 'feedback');
//   rig.update(dt);                                // every frame, before rendering the scene
//
// 'feedback' keeps two cube render targets and each frame renders the shader's envFeedback(dir)
// into one while reading the other through prevEnv(dir), then swaps them.
import * as THREE from 'three';
import { NOISE, ENV_FEEDBACK_HEAD, ENV_FEEDBACK_TAIL, DEFAULT_ENV_FEEDBACK, ENV_FEEDBACK_MAIN } from './common.js';

const BOX_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const EQUIRECT_FRAGMENT = /* glsl */ `
uniform sampler2D uImage;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec2 uv = vec2(atan(d.z, d.x) / 6.28318530718 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359 + 0.5);
  gl_FragColor = vec4(texture(uImage, uv).rgb, 1.0);
}
`;

export const ENV_MODES = ['procedural', 'image', 'feedback'];

export class EnvMapRig {
  constructor(renderer, shared, { feedbackSize = 256, imageSize = 1024 } = {}) {
    this.renderer = renderer;
    this.shared = shared;
    shared.uEnvMap ??= { value: null };
    shared.uEnvMapMode ??= { value: 0 };
    const opts = { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
    this.imageSize = imageSize;
    this.targetOptions = opts;
    this.read = new THREE.WebGLCubeRenderTarget(feedbackSize, opts);
    this.write = new THREE.WebGLCubeRenderTarget(feedbackSize, opts);
    this.imageTarget = null;
    this.scene = new THREE.Scene();
    this.box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    this.scene.add(this.box);
    this.camera = new THREE.CubeCamera(0.05, 10, this.read);
    this.mode = 'procedural';
    this.def = null;
    this.feedbackMaterial = null;
    this.needsSeed = true;
  }

  get hasImage() { return !!this.imageTarget; }
  get usesEnv() { return !!this.def?.env; }

  setImage(texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false; // the atan seam would show in mip lookups
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uImage: { value: texture } },
      vertexShader: BOX_VERTEX,
      fragmentShader: EQUIRECT_FRAGMENT,
      side: THREE.BackSide,
    });
    this.imageTarget?.dispose();
    this.imageTarget = new THREE.WebGLCubeRenderTarget(this.imageSize, this.targetOptions);
    this.renderWith(mat, this.imageTarget);
    mat.dispose();
    texture.dispose();
    this.needsSeed = true;
    this.apply();
  }

  clearImage() {
    this.imageTarget?.dispose();
    this.imageTarget = null;
    if (this.mode === 'image') this.mode = 'procedural';
    this.needsSeed = true;
    this.apply();
  }

  setShader(def, surfaceMaterial) {
    this.feedbackMaterial?.dispose();
    this.feedbackMaterial = null;
    this.def = def;
    if (def?.env) {
      this.feedbackMaterial = new THREE.ShaderMaterial({
        name: `${def.id}-env-feedback`,
        uniforms: {
          ...surfaceMaterial.uniforms, // params and shared uniforms, same objects as the surface material
          uDelta: { value: 1 / 60 },
          uEnvPrev: { value: null },
          uEnvImage: { value: null },
          uHasImage: { value: 0 },
          uSeed: { value: 1 },
        },
        vertexShader: BOX_VERTEX,
        fragmentShader: ENV_FEEDBACK_HEAD + NOISE + def.env.code + ENV_FEEDBACK_TAIL
          + (def.env.feedback ?? DEFAULT_ENV_FEEDBACK) + ENV_FEEDBACK_MAIN,
        side: THREE.BackSide,
      });
    }
    this.needsSeed = true;
    this.apply();
  }

  setMode(mode) {
    this.mode = ENV_MODES.includes(mode) ? mode : 'procedural';
    if (this.mode === 'feedback') this.needsSeed = true;
    this.apply();
  }

  reset() { this.needsSeed = true; }

  // point the shared uniforms at the right source
  apply() {
    const s = this.shared;
    if (this.mode === 'image' && this.imageTarget) { s.uEnvMap.value = this.imageTarget.texture; s.uEnvMapMode.value = 1; }
    else if (this.mode === 'feedback' && this.feedbackMaterial) { s.uEnvMap.value = this.read.texture; s.uEnvMapMode.value = 2; }
    else { s.uEnvMap.value = null; s.uEnvMapMode.value = 0; }
  }

  update(dt) {
    if (this.mode !== 'feedback' || !this.feedbackMaterial) return;
    const u = this.feedbackMaterial.uniforms;
    u.uEnvImage.value = this.imageTarget?.texture ?? null;
    u.uHasImage.value = this.imageTarget ? 1 : 0;
    u.uDelta.value = dt;
    if (this.needsSeed) {
      u.uSeed.value = 1;
      this.renderWith(this.feedbackMaterial, this.read);
      this.renderWith(this.feedbackMaterial, this.write);
      u.uSeed.value = 0;
      this.needsSeed = false;
    } else {
      u.uEnvPrev.value = this.read.texture;
      this.renderWith(this.feedbackMaterial, this.write);
      [this.read, this.write] = [this.write, this.read];
    }
    u.uEnvPrev.value = null;
    this.apply();
  }

  renderWith(material, target) {
    this.box.material = material;
    this.camera.renderTarget = target;
    this.camera.update(this.renderer, this.scene);
  }

  dispose() {
    this.read.dispose();
    this.write.dispose();
    this.imageTarget?.dispose();
    this.feedbackMaterial?.dispose();
    this.box.geometry.dispose();
  }
}
