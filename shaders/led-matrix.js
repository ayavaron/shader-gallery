import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'led-matrix',
  name: 'LED Matrix',
  family: 'Signals & abstraction',
  tagline: 'A dot-matrix billboard: round LEDs on a screen grid, stepped brightness, unlit diodes still glowing faintly',
  concepts: ['screen-space dot grid', 'per-LED sampling by derivative extrapolation', 'brightness quantisation', 'ember-to-white heat ramp', 'per-LED colour jitter', 'bloom halo', 'specular lens dot on dead LEDs'],
  perf: 'Cheap: no noise, one hash per pixel.',
  background: '#08080c',
  floor: { uBright: 0.3, uLevels: 4, uPitch: 11, uOff: 0.14 },
  params: {
    uPitch: { type: 'float', value: 9, min: 4, max: 24, step: 1, label: 'LED pitch (px)' },
    uSize: { type: 'float', value: 0.82, min: 0.4, max: 1.0, step: 0.01, label: 'LED size' },
    uLevels: { type: 'float', value: 5, min: 2, max: 10, step: 1, label: 'Brightness levels' },
    uBright: { type: 'float', value: 1.0, min: 0.4, max: 1.6, step: 0.01, label: 'Brightness' },
    uOff: { type: 'float', value: 0.16, min: 0, max: 0.4, step: 0.01, label: 'Unlit glow' },
    uJitter: { type: 'float', value: 0.12, min: 0, max: 0.5, step: 0.01, label: 'Per-LED colour jitter' },
    uHalo: { type: 'float', value: 0.7, min: 0, max: 2, step: 0.01, label: 'Halo' },
    uShift: { type: 'float', value: 0, min: 0, max: 1, step: 0.01, label: 'Colour shift' },
    uOutlineColor: { type: 'color', value: '#050508', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.6, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uPitch;
uniform float uSize;
uniform float uLevels;
uniform float uBright;
uniform float uOff;
uniform float uJitter;
uniform float uHalo;
uniform float uShift;

// LED colour for a brightness step, in sRGB: violet, magenta, orange, amber, warm white
vec3 ledRamp(float t) {
  const vec3 P[5] = vec3[5](
    vec3(0.30, 0.10, 0.85),
    vec3(0.95, 0.15, 0.62),
    vec3(1.00, 0.42, 0.12),
    vec3(1.00, 0.78, 0.20),
    vec3(1.00, 0.97, 0.82)
  );
  float x = clamp(t, 0.0, 0.9999) * 4.0;
  int i = int(floor(x));
  return mix(P[i], P[i + 1], fract(x));
}

void main() {
  NPR s = nprSetup();
  vec2 p = screenPx() / uPitch;
  vec2 cell = floor(p);
  vec2 lc = fract(p) - 0.5;                       // -0.5..0.5 inside the LED cell

  // brightness of the surface here
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float b = pow(wrap, 1.5) * 0.85 + 0.55 * pow(s.ndh, 28.0);
  b += 0.12 * pow(1.0 - s.ndv, 3.0);
  b = (b + 0.02) * uBright;

  // move the sample to the LED centre with the screen-space gradient, so each LED reads one value
  float px = uPitch * uDpr;
  vec2 gr = vec2(dFdx(b), dFdy(b));
  float bc = b - (gr.x * lc.x + gr.y * lc.y) * px;
  bc = clamp(bc, b - 0.3, b + 0.3);

  // quantise to LED steps; step 0 is a dead (dim) LED
  float L = uLevels;
  float stepI = floor(clamp(bc, 0.0, 0.999) * L + 0.5);
  float q = stepI / L;

  float hid = hash13(vec3(cell, 4.0));
  vec3 jit = 1.0 + (hash33(vec3(cell, 1.0)) - 0.5) * uJitter * 2.0;
  float tw = 1.0 - 0.06 * sin(uTime * 3.0 + hid * 40.0);        // faint electrical shimmer

  float d = length(lc);
  float r = uSize * 0.5;
  float aa = fwidth(d) * 1.1 + 1e-4;
  float disc = 1.0 - smoothstep(r - aa, r + aa, d);
  float lens = clamp(1.0 - d / r, 0.0, 1.0);

  // lit LED colour
  vec3 lit = ledRamp(fract(q * 0.9 + uShift * 0.9 + 0.0)) * jit;
  lit = mix(ledRamp(q * 0.85 + 0.1), lit, 0.35);
  lit *= (0.7 + 0.5 * q) * (0.8 + 0.2 * smoothstep(0.0, 0.8, lens)) * tw;

  // dead LED: dim cool diode with a little lens glint
  vec3 dead = vec3(0.14, 0.15, 0.26) * (uOff * 2.0) * (0.6 + 0.8 * lens) * jit;
  float glint = 1.0 - smoothstep(0.0, 0.07, length(lc - vec2(-0.12, 0.12)));
  dead += vec3(0.5, 0.55, 0.8) * glint * uOff * 1.2;

  vec3 ledCol = stepI < 0.5 ? dead : lit;

  // black housing with a faint bevel, plus halo bleeding over it
  float rim = smoothstep(r - 2.5 * aa, r, d) * (1.0 - smoothstep(r, r + 3.0 * aa, d));
  vec3 housing = vec3(0.025, 0.025, 0.035) * (0.6 + 0.8 * wrap) + vec3(0.04) * rim;
  vec3 halo = (stepI < 0.5 ? vec3(0.0) : lit) * exp(-d * d * 7.0) * uHalo * 0.22 * q;

  vec3 col = mix(housing + halo, ledCol, disc);
  col = srgbToLinear(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
