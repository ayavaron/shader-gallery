import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'glyph-mosaic',
  name: 'Glyph Mosaic',
  family: 'Print & graphic',
  tagline: 'Text-mode art: every screen cell holds a distance-field glyph chosen by brightness, tinted per cell',
  concepts: ['screen cells sampled at cell centre (derivative shift)', 'SDF glyph set indexed by brightness', 'per-cell hash palette', 'cell dither jitter', 'rim-glow glyph boost'],
  perf: 'Cheap: one glyph SDF branch per pixel, a hash per cell.',
  background: '#07090f',
  floor: { uBright: 0.2, uContrast: 1.0, uVariety: 0.0, uColA: '#2f4fd0' },
  params: {
    uBg: { type: 'color', value: '#101629', label: 'Cell background' },
    uColA: { type: 'color', value: '#6f5cff', label: 'Shadow glyph colour' },
    uColB: { type: 'color', value: '#ffa23a', label: 'Light glyph colour' },
    uCell: { type: 'float', value: 12, min: 5, max: 28, step: 0.5, label: 'Cell width (px)' },
    uAspect: { type: 'float', value: 1.6, min: 1, max: 2.4, step: 0.05, label: 'Cell aspect' },
    uContrast: { type: 'float', value: 1.15, min: 0.5, max: 1.8, step: 0.02, label: 'Contrast' },
    uBright: { type: 'float', value: 0.82, min: 0.1, max: 1.5, step: 0.02, label: 'Brightness' },
    uVariety: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.02, label: 'Per-cell colour variety' },
    uOutlineColor: { type: 'color', value: '#07090f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 4, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBg;
uniform vec3 uColA;
uniform vec3 uColB;
uniform float uCell;
uniform float uAspect;
uniform float uContrast;
uniform float uVariety;
uniform float uBright;

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

// glyph k in 0..8, ordered by ink amount; p in [-1,1]^2; returns signed distance
float glyph(int k, vec2 p) {
  if (k <= 0) return 1.0;
  if (k == 1) return length(p) - 0.2;                                                 // .
  if (k == 2) return min(length(p - vec2(0.0, 0.5)) - 0.17, length(p + vec2(0.0, 0.5)) - 0.17); // :
  if (k == 3) return min(sdBox(p, vec2(0.62, 0.12)), sdBox(p, vec2(0.12, 0.62)));     // +
  if (k == 4) return min(sdBox(p - vec2(0.0, 0.4), vec2(0.66, 0.13)), sdBox(p + vec2(0.0, 0.4), vec2(0.66, 0.13))); // =
  if (k == 5) return abs(length(p) - 0.52) - 0.13;                                    // o
  if (k == 6) {                                                                       // x
    vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.70711;
    return min(sdBox(q, vec2(0.85, 0.13)), sdBox(q, vec2(0.13, 0.85)));
  }
  if (k == 7) {                                                                       // #
    float h = max(abs(abs(p.y) - 0.4) - 0.12, abs(p.x) - 0.8);
    float v = max(abs(abs(p.x) - 0.4) - 0.12, abs(p.y) - 0.8);
    return min(h, v);
  }
  return sdBox(p, vec2(0.84));                                                        // block
}

vec3 palette(float t) {
  return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67)));
}

float shiftTo(float v, vec2 offDev) {
  float d = dot(vec2(dFdx(v), dFdy(v)), offDev);
  return v + clamp(d, -0.35, 0.35);
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();

  vec2 csz = vec2(uCell, uCell * uAspect);
  vec2 id = floor(px / csz);
  vec2 centre = (id + 0.5) * csz;
  vec2 offDev = (centre - px) * uDpr;
  vec2 local = (px - centre) / (csz * 0.5);     // -1..1 in both axes

  // brightness at the cell centre
  float lit = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  lit = smoothstep(0.05, 0.95, lit);
  float fres = 1.0 - s.ndv;
  float spec = pow(s.ndh, 24.0);
  float b = lit * 0.95 + 0.8 * pow(fres, 2.2) + 0.35 * spec + 0.12;
  b = shiftTo(b * uBright, offDev);
  b = clamp(pow(clamp(b, 0.0, 1.0), 1.0 / uContrast), 0.0, 1.0);

  float hc = hash13(vec3(id, 3.0));
  float level = floor(b * 7.6 + (hc - 0.5) * 0.6);
  int k = int(clamp(level, 0.0, 8.0));

  float d = glyph(k, local) - 0.1;   // bolder strokes
  float aa = 1.3 / (uCell * uDpr);
  float cov = 1.0 - smoothstep(-aa, aa, d);
  cov *= step(0.5, float(k));

  // colour ramp by brightness: violet shadow, hot pink mid, warm light, cream top;
  // each cell nudges its own hue and brightness a little
  vec3 pink = srgbToLinear(vec3(1.0, 0.31, 0.6));
  vec3 cream = srgbToLinear(vec3(1.0, 0.95, 0.8));
  vec3 gc = mix(uColA, pink, smoothstep(0.1, 0.5, b));
  gc = mix(gc, uColB, smoothstep(0.4, 0.8, b));
  gc = mix(gc, cream, smoothstep(0.9, 1.0, b));
  vec3 jit = srgbToLinear(palette(hc + b * 0.3));
  gc = mix(gc, jit, uVariety * 0.35);
  gc *= 0.85 + 0.3 * hash13(vec3(id, 8.0));

  vec3 col = uBg;
  col = mix(col, gc, cov);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
