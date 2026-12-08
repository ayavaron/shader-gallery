import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'blacklight-fluor',
  name: 'Blacklight',
  family: 'Light & optics',
  tagline: 'Under a UV tube: violet-black forms, splashed fluorescent paint that emits its own flat glow, and blue-white lint',
  concepts: ['fluorescent emission (UV irradiance in, flat colour out)', 'layered drip-stretched splatter masks', 'glow spill past paint edges', 'violet UV sheen and rim', 'lint specks', 'thick-paint hot cores'],
  perf: 'Moderate: two fbm, two value-noise and two hash cells per pixel.',
  background: '#07031a',
  floor: { uCover: 0.1, uScale: 0.7, uGlow: 0.7, uLint: 0.4, uUv: '#24105c', uBody: '#120830' },
  params: {
    uPaintA: { type: 'color', value: '#ff2bd1', label: 'Paint A' },
    uPaintB: { type: 'color', value: '#45ff4f', label: 'Paint B' },
    uPaintC: { type: 'color', value: '#ff9a1c', label: 'Paint C' },
    uBody: { type: 'color', value: '#1b0c45', label: 'Body under UV' },
    uUv: { type: 'color', value: '#6a35ff', label: 'UV violet' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Fluorescence' },
    uCover: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Paint cover' },
    uScale: { type: 'float', value: 1.8, min: 0.4, max: 6, step: 0.05, label: 'Splash scale' },
    uSpill: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.02, label: 'Glow spill' },
    uLint: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Lint' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaintA;
uniform vec3 uPaintB;
uniform vec3 uPaintC;
uniform vec3 uBody;
uniform vec3 uUv;
uniform float uGlow;
uniform float uCover;
uniform float uScale;
uniform float uSpill;
uniform float uLint;

// paint layer: x = mask, y = thickness past the edge, z = spill glow outside the edge
vec3 splash(float n, float th) {
  float aa = fwidth(n) * 1.2 + 0.003;
  float m = smoothstep(th - aa, th + aa, n);
  float thick = smoothstep(th, th + 0.1, n);
  float spill = exp(-max(th - n, 0.0) * 22.0) * (1.0 - m);
  return vec3(m, thick, spill);
}

void main() {
  NPR s = nprSetup();
  // drips: the splashes are stretched downward
  vec3 p = vObjPos * uScale * vec3(1.0, 0.5, 1.0);
  float th = mix(0.72, 0.4, uCover);
  vec3 a = splash(fbm(p), th);
  vec3 b = splash(fbm(p * 1.3 + 11.0), th + 0.03);
  vec3 pc3 = p * 0.9 + 23.0;
  vec3 c = splash((vnoise(pc3) + 0.5 * vnoise(pc3 * 2.3)) / 1.5, th + 0.12);

  // flecks thrown off the brush
  vec3 dp = vObjPos * uScale * 9.0;
  vec3 dc = floor(dp);
  float dh = hash13(dc);
  float dd = length(fract(dp) - 0.5 - (hash33(dc) - 0.5) * 0.5);
  float dr = 0.22 * fract(dh * 17.0) + 0.05;
  float da = fwidth(dd) + 1e-4;
  float dot1 = step(1.0 - 0.3 * uCover, dh) * (1.0 - smoothstep(dr - da, dr + da, dd));
  vec3 dotCol = dh > 0.94 ? uPaintA : (dh > 0.88 ? uPaintB : uPaintC);

  // UV reaching the surface. Fluorescence leaves in every direction, so it reads flat and self-lit.
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float E = 0.3 + 0.7 * smoothstep(0.15, 0.75, wrap);

  // body: almost nothing visible comes back except violet
  vec3 col = uBody * (0.35 + 0.75 * wrap);
  col += uUv * (pow(1.0 - s.ndv, 2.5) * 0.55 + pow(s.ndh, 24.0) * 0.45 * step(0.0, s.ndl));

  // spill: paint lights the dark surface next to it
  vec3 spill = uPaintC * c.z + uPaintB * b.z + uPaintA * a.z;
  col += spill * uSpill * 0.28 * E * uGlow;

  // paint, bottom layer first; thick cores run a little hotter and whiter
  vec3 pc = uPaintC * (0.72 + 0.4 * c.y);
  vec3 pb = uPaintB * (0.72 + 0.4 * b.y);
  vec3 pa = uPaintA * (0.72 + 0.4 * a.y);
  vec3 em = vec3(0.0);
  float cov = 0.0;
  em = mix(em, pc, c.x); cov = max(cov, c.x);
  em = mix(em, pb, b.x); cov = max(cov, b.x);
  em = mix(em, pa, a.x); cov = max(cov, a.x);
  em = mix(em, dotCol * 1.05, dot1); cov = max(cov, dot1);
  em += vec3(0.12) * max(max(a.y * a.x, b.y * b.x), c.y * c.x);
  col = mix(col, em * E * uGlow * 1.15, cov * clamp(uGlow * 4.0, 0.0, 1.0));

  // lint: tiny optical-brightener specks
  vec3 lp = vObjPos * 85.0;
  vec3 lc = floor(lp);
  float lh = hash13(lc);
  float lfade = 1.0 - smoothstep(0.3, 0.8, length(fwidth(lp)));
  float ld = length(fract(lp) - 0.5);
  col += vec3(0.6, 0.82, 1.0) * step(0.985, lh) * smoothstep(0.3, 0.1, ld) * lfade * uLint * E;

  col = col / (1.0 + 0.15 * max(col - 0.7, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
