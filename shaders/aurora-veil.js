import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'aurora-veil',
  name: 'Aurora Veil',
  family: 'Light & optics',
  tagline: 'Dark night-glass wrapped in green-to-violet aurora curtains drifting through world space',
  concepts: ['world-space curtain field (warped sheets)', 'height colour ramp', 'vertical ray streaks', 'star flecks with twinkle', 'fresnel sky rim'],
  perf: 'Light-moderate: three fbm and a few value noises.',
  background: '#04050d',
  floor: { uSky: '#02030a', uGlow: 0.05, uStars: 0.3, uDim: 0.1 },
  params: {
    uSky: { type: 'color', value: '#060a1a', label: 'Night body' },
    uLow: { type: 'color', value: '#2dff9a', label: 'Aurora low' },
    uHigh: { type: 'color', value: '#9a4dff', label: 'Aurora high' },
    uGlow: { type: 'float', value: 1.3, min: 0, max: 2.5, step: 0.02, label: 'Aurora brightness' },
    uHeight0: { type: 'float', value: 0.2, min: -2, max: 3, step: 0.05, label: 'Ramp start (y)' },
    uHeight1: { type: 'float', value: 2.6, min: 0.5, max: 8, step: 0.05, label: 'Ramp end (y)' },
    uSharp: { type: 'float', value: 3.0, min: 1, max: 8, step: 0.1, label: 'Curtain sharpness' },
    uFlow: { type: 'float', value: 0.35, min: 0, max: 1.5, step: 0.01, label: 'Flow speed' },
    uDim: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Rim and body light' },
    uStars: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Stars' },
    uOutlineColor: { type: 'color', value: '#1a2a4a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSky;
uniform vec3 uLow;
uniform vec3 uHigh;
uniform float uGlow;
uniform float uHeight0;
uniform float uHeight1;
uniform float uSharp;
uniform float uFlow;
uniform float uStars;
uniform float uDim;

// one aurora layer at world position p; returns brightness 0..~1.5
float curtains(vec3 p, float t, float seed) {
  // warp the sheets slowly so they ripple and fold
  float w = fbm(vec3(p.x * 0.35 + seed, p.z * 0.35, t * 0.5));
  float w2 = vnoise(vec3(p.x * 0.9, p.z * 0.9 + seed, t * 0.7));
  float a = p.x * 0.55 + p.z * 0.35 + (w - 0.47) * 4.5 + (w2 - 0.5) * 0.8 + t;
  float band = 0.5 + 0.5 * cos(a * 2.6);
  band = pow(band, uSharp);
  // vertical rays inside each sheet
  float rays = vnoise(vec3(a * 9.0, p.y * 0.25, t * 2.0));
  rays = 0.45 + 0.9 * rays * rays;
  // bright lower hem, soft fade upward
  float hem = smoothstep(-1.2, 0.3, p.y + (w - 0.47) * 2.0) * (1.0 - 0.35 * smoothstep(0.5, 4.0, p.y));
  return band * rays * (0.35 + hem);
}

void main() {
  NPR s = nprSetup();
  float t = uTime * uFlow;
  vec3 wp = vWorldPos;

  float k = 0.75 * curtains(wp, t, 0.0) + 0.55 * curtains(wp * vec3(1.3, 1.0, 0.8) + 7.0, t * 1.4 + 3.0, 5.0);

  float hy = smoothstep(uHeight0, uHeight1, wp.y + (fbm(wp * 0.6 + t * 0.2) - 0.47) * 1.4);
  vec3 ac = mix(uLow, uHigh, hy);
  // hot green-white core where it is brightest, pink fringe at the top
  ac = mix(ac, vec3(0.8, 1.0, 0.9), smoothstep(0.7, 1.4, k) * 0.35 * (1.0 - hy));

  // curvature reading: brighter near the silhouette, still visible head-on
  float face = 0.6 + 0.4 * (1.0 - s.ndv);
  vec3 glow = ac * k * uGlow * face * (1.0 + 0.5 * (1.0 - s.ndv));

  // night body: deep blue with a faint lit side and cold sky rim
  vec3 body = uSky;
  body += vec3(0.02, 0.04, 0.09) * (0.5 + 0.5 * s.N.y);
  body += vec3(0.02, 0.05, 0.10) * max(s.ndl, 0.0);
  body += ac * 0.10 * k * uDim;
  body += mix(vec3(0.02, 0.10, 0.12), vec3(0.08, 0.04, 0.18), s.N.y * 0.5 + 0.5) * pow(1.0 - s.ndv, 3.0) * 1.2;

  // stars: tiny round flecks in object space, twinkling, hidden under bright aurora
  vec3 sp = vObjPos * 38.0;
  vec3 cell = floor(sp);
  float rh = hash13(cell);
  float d = length(fract(sp) - 0.5 - (hash33(cell) - 0.5) * 0.4);
  float fade = 1.0 - smoothstep(0.5, 1.2, length(fwidth(sp)));
  float star = smoothstep(0.17, 0.02, d) * step(0.88, rh) * fade;
  star *= 0.55 + 0.45 * sin(uTime * (1.0 + rh * 4.0) + rh * 60.0);
  vec3 starCol = mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.9, 0.7), hash13(cell + 3.3));
  vec3 col = body + glow + starCol * star * uStars * 1.5 * (1.0 - clamp(k, 0.0, 1.0) * 0.8);

  col = col / (1.0 + 0.3 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
