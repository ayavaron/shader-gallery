import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'xray-ghost',
  name: 'X-Ray Ghost',
  family: 'Signals & abstraction',
  tagline: 'Fresnel glow and hidden inner structure on a dark film negative',
  concepts: ['fresnel edge glow', 'fake thickness from N.V', 'ridged-noise inner structure', 'CT slicing planes', 'film-negative tint ramp', 'exposure tone curve'],
  perf: 'Cheap: 2 fbm taps.',
  background: '#02060b',
  floor: { uGlow: 0.15, uStructure: 0.3, uFresnel: 2.0, uSlices: 0.0, uExposure: 0.55 },
  params: {
    uGlow: { type: 'float', value: 1.15, min: 0, max: 2.5, step: 0.01, label: 'Edge glow' },
    uFresnel: { type: 'float', value: 2.4, min: 0.5, max: 6, step: 0.05, label: 'Fresnel power' },
    uStructure: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Inner structure' },
    uStructScale: { type: 'float', value: 2.2, min: 0.5, max: 8, step: 0.05, label: 'Structure scale' },
    uSlices: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Slice planes' },
    uExposure: { type: 'float', value: 1.5, min: 0.5, max: 3, step: 0.01, label: 'Exposure' },
    uDark: { type: 'color', value: '#030a12', label: 'Film base' },
    uMid: { type: 'color', value: '#1b6a94', label: 'Mid tone' },
    uHi: { type: 'color', value: '#e4fbff', label: 'Highlight' },
    uOutlineColor: { type: 'color', value: '#1a5f86', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.0, min: 0, max: 5, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uGlow;
uniform float uFresnel;
uniform float uStructure;
uniform float uStructScale;
uniform float uSlices;
uniform float uExposure;
uniform vec3 uDark;
uniform vec3 uMid;
uniform vec3 uHi;

float ridgeLine(float n, float halfWidth) {
  float aa = fwidth(n) * 1.2 + 1e-4;
  return 1.0 - smoothstep(halfWidth, halfWidth + aa, abs(n - 0.5));
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();

  float thick = pow(s.ndv, 1.2);                     // more matter along the view ray at the centre
  float fres = pow(1.0 - s.ndv, uFresnel);

  // "bones": thin ridges of two noise fields, fading with thickness
  float n1 = fbm(vObjPos * uStructScale + 3.1);
  float n2 = fbm(vObjPos * uStructScale * 2.4 + 11.7);
  float bones = ridgeLine(n1, 0.028) + 0.55 * ridgeLine(n2, 0.022);
  bones *= 0.3 + 0.7 * thick;

  // faint tomography slices
  float sy = vObjPos.y * 6.0;
  float sw = fwidth(sy) + 1e-4;
  float sd = abs(fract(sy) - 0.5);
  float slice = 1.0 - smoothstep(0.012, 0.012 + sw, sd);
  slice *= 1.0 - smoothstep(0.2, 0.45, sw);

  // soft body density haze, brighter where the light passes through
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float haze = 0.06 * thick + 0.08 * wrap * wrap;
  float cloud = 0.5 + 0.9 * fbm(vObjPos * 1.7 + 5.0);

  float g = fres * uGlow + uStructure * bones * (0.4 + 0.6 * wrap) + uSlices * 0.18 * slice * thick + haze * cloud;

  // exposure curve, then film-negative tint ramp (dark base, cyan mid, ice highlight)
  float t = 1.0 - exp(-g * uExposure);
  vec3 col = mix(uDark, uMid, smoothstep(0.0, 0.55, t));
  col = mix(col, uHi, smoothstep(0.5, 1.0, t));

  // slow scan sweep and film grain
  float sweep = exp(-pow((fract(px.y / 900.0 - uTime * 0.08) - 0.5) * 8.0, 2.0));
  col *= 1.0 + 0.12 * sweep;
  col += (hash13(vec3(floor(px), floor(uTime * 24.0))) - 0.5) * 0.02;

  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <colorspace_fragment>
}
`,
};
