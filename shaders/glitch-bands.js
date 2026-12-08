import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'glitch-bands',
  name: 'Glitch Bands',
  family: 'Signals & abstraction',
  tagline: 'Datamosh: horizontal bands slide the shading sideways, channels split, blocks crush in bursts',
  concepts: ['screen-band world-space shifting', 'per-channel lookup offset', 'burst envelope timing', 'blocky posterise and colour swap', 'cel lighting with slanted world stripes', 'scanline dropout'],
  perf: 'Cheap: three small shading evaluations and hashes.',
  background: '#07050e',
  floor: { uShift: 25, uSplit: 4, uBlocky: 0.35, uBurst: 0.55, uLit: '#5a4bb0', uShadowCol: '#0d0820' },
  params: {
    uBandH: { type: 'float', value: 30, min: 6, max: 120, step: 1, label: 'Band height (px)' },
    uShift: { type: 'float', value: 70, min: 0, max: 240, step: 1, label: 'Shift (px)' },
    uSplit: { type: 'float', value: 7, min: 0, max: 30, step: 0.5, label: 'RGB split (px)' },
    uBlocky: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Block corruption' },
    uBlock: { type: 'float', value: 24, min: 6, max: 80, step: 1, label: 'Block size (px)' },
    uBurst: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Burst frequency' },
    uLit: { type: 'color', value: '#dfe7ff', label: 'Lit colour' },
    uShadowCol: { type: 'color', value: '#1a0b45', label: 'Shadow colour' },
    uAccent: { type: 'color', value: '#ff2d95', label: 'Accent' },
    uOutlineColor: { type: 'color', value: '#00e5ff', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.4, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uBandH;
uniform float uShift;
uniform float uSplit;
uniform float uBlocky;
uniform float uBlock;
uniform float uBurst;
uniform vec3 uLit;
uniform vec3 uShadowCol;
uniform vec3 uAccent;

// cel-shaded base evaluated at a shifted world position
vec3 shadeAt(vec3 wp, vec3 N) {
  vec3 L = normalize(uLightPos - wp);
  float wrap = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
  float cel = floor(wrap * 4.0 + 0.5) / 4.0;
  vec3 col = mix(uShadowCol, uLit, cel);

  // slanted world-space stripes: easy to see sliding sideways
  float sp = dot(wp, vec3(1.0, 0.45, 0.8)) * 7.0;
  float sw = fwidth(sp) + 1e-4;
  float stripe = 1.0 - smoothstep(0.1, 0.1 + sw, abs(fract(sp) - 0.5) * 2.0 - 0.7);
  stripe *= 1.0 - smoothstep(0.3, 0.8, sw);
  col = mix(col, uAccent, stripe * (1.0 - cel) * 0.8);
  col += uAccent * stripe * cel * 0.12;
  return col;
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();
  float T = uTime;

  // burst envelope: a glitch fires in some 1/3 s slots and decays
  float slot = floor(T * 3.0);
  float fire = step(1.0 - uBurst * 0.75, hash13(vec3(slot, 7.0, 1.0)));
  float env = max(0.25, fire * (1.0 - fract(T * 3.0) * 0.7));

  // coarse and fine horizontal bands
  float by = floor(px.y / uBandH + hash13(vec3(slot, 3.0, 2.0)) * 9.0);
  float tick = floor(T * 12.0);
  float r1 = hash13(vec3(by, tick, 1.0)) - 0.5;
  float on1 = step(0.55, hash13(vec3(by, slot, 2.0)));
  float by2 = floor(px.y / (uBandH * 0.22));
  float r2 = hash13(vec3(by2, tick, 5.0)) - 0.5;
  float on2 = step(0.8, hash13(vec3(by2, slot, 6.0)));

  float shift = (r1 * 2.0 * on1 + r2 * 0.8 * on2) * env * uShift;
  float split = uSplit * (0.35 + env * 1.4) * (0.5 + 0.5 * hash13(vec3(by, slot, 8.0)) + on1);

  // world-space step of one screen pixel to the right
  vec3 dx = dFdx(vWorldPos);
  vec3 N = s.N;
  vec3 c;
  c.r = shadeAt(vWorldPos + dx * (shift - split), N).r;
  c.g = shadeAt(vWorldPos + dx * shift, N).g;
  c.b = shadeAt(vWorldPos + dx * (shift + split), N).b;

  // specular glint stays crisp and splits too
  c += vec3(1.0, 0.9, 1.0) * smoothstep(0.93, 0.95, pow(s.ndh, 80.0) * 0.5 + 0.5) * 0.9;

  // blocky corruption
  vec2 bc = floor(px / vec2(uBlock * 1.6, uBlock));
  float bh = hash13(vec3(bc, floor(T * 8.0)));
  float hit = step(1.0 - uBlocky * env * 0.55, bh);
  vec3 crushed = floor(c * 3.0 + 0.5) / 3.0;
  float pick = hash13(vec3(bc, 11.0));
  vec3 swapped = pick < 0.33 ? crushed.gbr : (pick < 0.66 ? crushed.brg : crushed.rrr * vec3(1.0, 0.2, 0.8));
  c = mix(c, swapped, hit);

  // dropout scanlines inside active bands, then faint CRT-ish row dim
  float row = step(0.5, hash13(vec3(floor(px.y), tick, 3.0)));
  c *= 1.0 - 0.45 * row * on1 * env;
  c *= 0.93 + 0.07 * sin(px.y * 3.14159);

  gl_FragColor = vec4(srgbToLinear(clamp(c, 0.0, 1.3)), 1.0);
  #include <colorspace_fragment>
}
`,
};
