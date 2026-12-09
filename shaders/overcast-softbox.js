import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'overcast-softbox',
  name: 'Overcast Softbox',
  family: 'Cinematic lighting',
  tagline: 'Scandinavian-drama daylight: one huge soft source overhead, gentle wrap, dark contact with the ground, colour held back',
  concepts: ['large overhead source with deep wrap', 'sky-dome ambient', 'floor-plane contact occlusion', 'ground bounce fill', 'rectangular softbox reflection', 'cool shadow tint', 'muted colour grade'],
  perf: 'Light: one fbm, an analytic box reflection, no loops.',
  background: '#7d8789',
  floor: { uSurface: '#8d9697', uRough: 0.75 },
  params: {
    uSky: { type: 'color', value: '#e9eff2', label: 'Source colour' },
    uSurface: { type: 'color', value: '#6f8a86', label: 'Surface colour' },
    uShadow: { type: 'color', value: '#33434d', label: 'Shadow tint' },
    uWrap: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Wrap' },
    uFill: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Bounce fill strength' },
    uOcclusion: { type: 'float', value: 0.8, min: 0, max: 1.2, step: 0.01, label: 'Contact shadow' },
    uRough: { type: 'float', value: 0.3, min: 0.05, max: 1, step: 0.01, label: 'Roughness' },
    uMute: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Muted grade' },
    uOutlineColor: { type: 'color', value: '#1c2428', label: 'Outline colour' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSky;
uniform vec3 uSurface;
uniform vec3 uShadow;
uniform float uWrap;
uniform float uFill;
uniform float uOcclusion;
uniform float uRough;
uniform float uMute;

// wrapped diffuse: w = 0 is Lambert, larger = bigger, softer source
float wrapDiff(float ndl, float w) {
  float x = clamp((ndl + w) / (1.0 + w), 0.0, 1.0);
  return x * mix(1.0, x, 0.5);
}
// filmic shoulder (ACES fit): highlights roll off instead of clipping
vec3 filmic(vec3 x) {
  return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  NPR s = nprSetup();
  vec3 P = vWorldPos;
  vec3 N = s.N;
  float tex = fbm(vObjPos * 4.0);
  vec3 alb = uSurface * (0.94 + 0.12 * tex);
  vec3 sky = uSky * uLightColor;

  // key: a softbox the size of the ceiling, leaning toward the light handle
  vec3 Ls = normalize(mix(vec3(0.0, 1.0, 0.0), s.L, 0.3));
  float d = wrapDiff(dot(N, Ls), uWrap);
  float hemi = 0.5 + 0.5 * N.y;

  // contact occlusion from the floor plane: surfaces near the ground that face down or sideways
  // see less sky; the ground under the group of objects darkens too
  float h = max(P.y, 0.0);
  float occ = exp(-h * 2.4) * (1.0 - smoothstep(-0.2, 0.95, N.y)) * 0.85;
  occ += exp(-h * 9.0) * (1.0 - smoothstep(0.0, 0.8, N.y)) * 0.4;
  occ += exp(-h * 12.0) * smoothstep(0.9, 1.0, N.y) * exp(-dot(P.xz, P.xz) * 0.09) * 0.4;
  float ao = 1.0 - clamp(occ * uOcclusion, 0.0, 0.92);

  vec3 light = sky * d * 0.95;
  light += uShadow * (0.35 + 0.75 * hemi);                      // cool sky-dome ambient
  light += sky * vec3(0.9, 0.95, 1.0) * (0.5 - 0.5 * N.y) * uFill * 0.16 * (1.0 - exp(-h * 1.5) * 0.6);   // bounce
  vec3 col = alb * light * ao;

  // the softbox itself, mirrored in glossy surfaces: a soft-edged rectangle overhead
  vec3 R = reflect(-s.V, N);
  float ry = max(R.y, 0.02);
  vec2 hit = P.xz + R.xz * ((6.0 - P.y) / ry) - uLightPos.xz * 0.8;
  float e = 0.2 + uRough * 3.0;
  float box = (1.0 - smoothstep(3.2 - e, 3.2 + e, abs(hit.x))) * (1.0 - smoothstep(2.0 - e, 2.0 + e, abs(hit.y))) * smoothstep(0.0, 0.15, R.y);
  float fres = 0.04 + 0.96 * pow(1.0 - s.ndv, 5.0);
  col += sky * box * fres * (1.0 - uRough * 0.75) * 2.4 * mix(1.0, ao, 0.7);

  // grade: hold the colour back, let the darks carry the shadow tint
  float l = luma(col);
  col = mix(col, vec3(l), uMute * 0.6);
  col = mix(col, uShadow * l * 3.0, uMute * 0.35 * (1.0 - smoothstep(0.0, 0.35, l)));

  col = filmic(col * 0.9);
  col = mix(col, vec3(0.2051, 0.2423, 0.2502), smoothstep(4.0, 8.8, length(P.xz)));   // = background

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
