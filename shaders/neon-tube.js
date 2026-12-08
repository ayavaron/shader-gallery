import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'neon-tube',
  name: 'Neon Tube',
  family: 'Light & optics',
  tagline: 'Pink and cyan neon tubing traced along object-space contours on a dark glossy body',
  concepts: ['object-space iso-contour lines', 'pixel-distance glow halo', 'cylindrical tube shading with white-hot core', 'flicker and dead segments', 'coloured light spill onto the body'],
  perf: 'Light: two fbm-free contour fields, a few value noises.',
  background: '#05050a',
  floor: { uFreqA: 0.35, uHalo: 0.15, uSpill: 0.1, uTubeDim: 0.1 },
  params: {
    uBody: { type: 'color', value: '#0a0a14', label: 'Body' },
    uColA: { type: 'color', value: '#ff2fa8', label: 'Tube A' },
    uColB: { type: 'color', value: '#1ee3ff', label: 'Tube B' },
    uFreqA: { type: 'float', value: 1.5, min: 0.4, max: 4, step: 0.02, label: 'Tube density' },
    uWidth: { type: 'float', value: 2.6, min: 0.8, max: 8, step: 0.1, label: 'Tube width (px)' },
    uGlowR: { type: 'float', value: 16, min: 2, max: 50, step: 0.5, label: 'Halo radius (px)' },
    uHalo: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.02, label: 'Halo strength' },
    uSpill: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Light spill on body' },
    uTubeDim: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Tube brightness' },
    uFlicker: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Flicker' },
    uOutlineColor: { type: 'color', value: '#000000', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBody;
uniform vec3 uColA;
uniform vec3 uColB;
uniform float uFreqA;
uniform float uWidth;
uniform float uGlowR;
uniform float uHalo;
uniform float uSpill;
uniform float uFlicker;
uniform float uTubeDim;

// returns vec3(tube coverage, white-hot core, halo) for a contour field f
vec3 tube(float f) {
  float dist = abs(fract(f) - 0.5);
  float px = dist / max(fwidth(f), 1e-4) / uDpr;
  float x = px / uWidth;
  float body = 1.0 - smoothstep(0.85, 1.15, x);
  float core = 1.0 - smoothstep(0.0, 0.55, x);
  float halo = exp(-max(px - uWidth, 0.0) / uGlowR);
  halo = halo * halo * 0.9 + halo * 0.15;
  return vec3(body, core, halo);
}

float flick(float id) {
  float t = uTime;
  float slot = floor(t * 9.0 + id * 3.0);
  float drop = step(0.965, hash13(vec3(slot, id, 1.7)));              // brief stutter
  float slow = 0.5 + 0.5 * sin(t * 0.6 + id * 5.0);
  float dip = smoothstep(0.985, 1.0, sin(t * 0.37 + id * 9.0)) ;       // occasional long dim
  return 1.0 - uFlicker * (0.85 * drop + 0.5 * dip) - uFlicker * 0.04 * slow
         - uFlicker * 0.03 * sin(t * 100.0);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // two families of gently wavering contours
  float fA = p.y * uFreqA * 2.0 + 0.5 * sin(p.x * 2.1 + p.z * 1.6) + 0.25 * sin(p.z * 3.7 - p.x * 1.3);
  float fB = (p.x * 0.8 - p.z * 0.6) * uFreqA * 1.6 + 0.6 * sin(p.y * 2.4 + 1.0) + 0.3 * sin(p.z * 3.1);

  // tube B only runs in some regions; both have dim, "dead" stretches
  float regB = smoothstep(0.42, 0.58, vnoise(p * 0.9 + 4.0));
  float deadA = 0.35 + 0.65 * smoothstep(0.15, 0.3, vnoise(p * 1.7 + 11.0));
  float deadB = 0.35 + 0.65 * smoothstep(0.15, 0.3, vnoise(p * 1.7 + 21.0));

  vec3 tA = tube(fA);
  vec3 tB = tube(fB);
  float ia = flick(0.0) * deadA;
  float ib = flick(1.0) * deadB * regB;

  vec3 cA = uColA, cB = uColB;
  // glass tube shading: saturated edge, white-hot centre
  vec3 tubeA = mix(cA * 1.3, vec3(1.0, 0.92, 0.96), tA.y) * ia;
  vec3 tubeB = mix(cB * 1.3, vec3(0.92, 0.98, 1.0), tB.y) * ib;

  // body: near-black glossy surface lit by the neon around it
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = uBody * (0.5 + 0.9 * wrap);
  vec3 spill = cA * tA.z * ia + cB * tB.z * ib * 1.0;
  col += spill * uSpill * 0.35 * (0.5 + 0.5 * s.ndv) + spill * uHalo * 0.3;
  col += (cA * 0.06 + cB * 0.05) * pow(1.0 - s.ndv, 2.5);              // rim picks up both colours
  col += vec3(0.6, 0.65, 0.9) * pow(s.ndh, 60.0) * 0.18;

  // tubes sit on top of the halo; coverage is anti-aliased by the fwidth ratio
  col = mix(col, tubeA, tA.x * min(ia * 2.0, 1.0) * mix(0.0, 1.0, uTubeDim) * mix(0.55, 1.0, uTubeDim));
  col = mix(col, tubeB, tB.x * min(ib * 2.0, 1.0) * step(0.001, regB) * uTubeDim * mix(0.55, 1.0, uTubeDim));

  col = col / (1.0 + 0.18 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
