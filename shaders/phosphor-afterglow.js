import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'phosphor-afterglow',
  name: 'Phosphor Afterglow',
  family: 'Light & optics',
  tagline: 'Glow-in-the-dark paint: a torch beam spirals round each form and leaves a trail that cools from white-green to teal to deep blue',
  concepts: ['phosphorescent decay (exponential afterglow behind a moving beam)', 'spiral sweep age field', 'colour cooling with age', 'per-grain decay rates (sparkling tail)', 'steady charge from the scene light', 'dark body with rim'],
  perf: 'Light: three value-noise lookups.',
  background: '#03070a',
  floor: { uTurns: 0.0, uCharge: 0.12, uDecay: 0.03, uGlow: '#1c8a52' },
  params: {
    uHot: { type: 'color', value: '#e9ffd2', label: 'Fresh glow' },
    uGlow: { type: 'color', value: '#3dff8a', label: 'Afterglow' },
    uCold: { type: 'color', value: '#123a9c', label: 'Fading glow' },
    uBody: { type: 'color', value: '#16211f', label: 'Paint in the dark' },
    uSpeed: { type: 'float', value: 0.12, min: 0, max: 1, step: 0.005, label: 'Sweep speed' },
    uDecay: { type: 'float', value: 0.3, min: 0.03, max: 1, step: 0.01, label: 'Afterglow length' },
    uTurns: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.05, label: 'Spiral turns per unit' },
    uGrainy: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.02, label: 'Phosphor grain' },
    uCharge: { type: 'float', value: 0.45, min: 0, max: 2, step: 0.02, label: 'Charge from the light' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uHot;
uniform vec3 uGlow;
uniform vec3 uCold;
uniform vec3 uBody;
uniform float uSpeed;
uniform float uDecay;
uniform float uTurns;
uniform float uGrainy;
uniform float uCharge;

// colour of the glow as the stored light runs down: e = 1 fresh, 0 spent
vec3 glowRamp(float e) {
  vec3 c = mix(uCold * 0.5, uGlow, smoothstep(0.03, 0.45, e));
  return mix(c, uHot, smoothstep(0.6, 1.0, e));
}

void main() {
  NPR s = nprSetup();

  // phosphor crystals: each grain stores a bit more or less and lets go at its own rate
  float grain = vnoise(vObjPos * 55.0);
  float coarse = vnoise(vObjPos * 14.0 + 3.0);
  float gk = 1.0 + uGrainy * (grain - 0.5) * 1.6;

  // the torch: a beam spiralling round the object's Y axis. age = turns since it last passed here.
  float ang = atan(vObjPos.z, vObjPos.x) / 6.2831853;
  float age = fract(uTime * uSpeed - ang - vObjPos.y * uTurns * 0.5);
  float e = exp(-age / (uDecay * gk)) ;
  // the beam itself: a narrow hot head
  float head = 1.0 - smoothstep(0.0, 0.035, age);
  // a second, slower torch going the other way keeps the dark side interesting
  float age2 = fract(-uTime * uSpeed * 0.6 + ang + vObjPos.y * uTurns * 0.3 + 0.37);
  float e2 = exp(-age2 / (uDecay * 0.7 * gk)) * 0.75;

  // charge from the scene light: steady glow on the lit side, running down across the terminator
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float e3 = smoothstep(0.6, 1.0, wrap) * uCharge * (0.75 + 0.25 * gk);

  float energy = clamp(max(max(e, e2), e3 * 0.8), 0.0, 1.0);
  energy *= 0.85 + 0.3 * coarse;

  // body: barely visible greenish paint with a soft rim
  vec3 col = uBody * (0.35 + 0.8 * wrap);
  col += uBody * 1.5 * pow(1.0 - s.ndv, 3.0);

  // emission: flat, self-lit, slightly speckled as grains die at different times
  vec3 em = glowRamp(clamp(energy, 0.0, 1.0)) * (0.08 + 0.92 * energy);
  em *= 1.0 + uGrainy * 0.5 * (grain - 0.5) * (1.0 - energy);
  col += em;
  col = mix(col, uHot, head * 0.85);

  // faint light spilled along the rim by the glow
  col += uGlow * energy * pow(1.0 - s.ndv, 2.5) * 0.25;

  col = col / (1.0 + 0.2 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
