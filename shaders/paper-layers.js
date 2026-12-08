import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'paper-layers',
  name: 'Paper Layers',
  family: 'Materials & craft',
  tagline: 'The form cut into stacked sheets of tinted paper: lit flat ledges, pale cut edges and soft shadows under every step',
  concepts: ['height quantisation into sheets', 'slope-driven ledge vs wall split', 'light-direction edge shadows', 'per-sheet tint cycle', 'paper fibre and cut-edge fibres'],
  perf: 'Light: three noise reads and one fbm per pixel.',
  background: '#efe6d8',
  floor: { uLayers: 0, uFiber: 0.7, uPaperA: '#dcc4a0' },
  params: {
    uPaperA: { type: 'color', value: '#f6e3c4', label: 'Paper A' },
    uPaperB: { type: 'color', value: '#e8725e', label: 'Paper B' },
    uPaperC: { type: 'color', value: '#3b4f86', label: 'Paper C' },
    uLayers: { type: 'float', value: 9, min: 0, max: 24, step: 1, label: 'Sheets per unit (0 = flat)' },
    uShadow: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Edge shadow' },
    uFiber: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Paper fibre' },
    uWobble: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Hand-cut wobble' },
    uOutlineColor: { type: 'color', value: '#6b4a3a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 5, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaperA;
uniform vec3 uPaperB;
uniform vec3 uPaperC;
uniform float uLayers;
uniform float uShadow;
uniform float uFiber;
uniform float uWobble;

vec3 sheetTint(float idx) {
  float t = fract(idx * 0.075 + 0.015 * hash13(vec3(idx, 1.0, 2.0))) * 3.0;
  vec3 c = t < 1.0 ? mix(uPaperA, uPaperB, smoothstep(0.0, 1.0, t))
         : (t < 2.0 ? mix(uPaperB, uPaperC, smoothstep(0.0, 1.0, t - 1.0))
                    : mix(uPaperC, uPaperA, smoothstep(0.0, 1.0, t - 2.0)));
  return c * (0.94 + 0.12 * hash13(vec3(idx, 5.0, 9.0)));
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 Nw = s.N;

  // paper fibre: short random strokes plus soft mottling
  float fib = vnoise(vec3(p.x * 110.0, p.y * 24.0, p.z * 110.0)) * 0.5 + vnoise(vec3(p.x * 30.0, p.y * 130.0, p.z * 60.0)) * 0.5;
  float mott = fbm(p * 14.0);
  float paper = 1.0 + uFiber * (0.1 * (fib - 0.5) + 0.07 * (mott - 0.47));

  vec3 col;
  if (uLayers < 0.5) {
    vec3 tint = uPaperA;
    float diff = 0.45 + 0.6 * smoothstep(-0.3, 0.9, s.ndl);
    col = tint * paper * diff * uLightColor;
  } else {
    float by = (p.y + uWobble * 0.03 * (fbm(p * 5.0) - 0.47)) * uLayers;
    float idx = floor(by);
    float fy = fract(by);
    float aa = fwidth(by) * 1.1 + 0.004;
    vec3 tint = sheetTint(idx);

    // steep surface = wall of the stack, flat surface = ledge showing a sheet's top
    float lam = clamp(abs(Nw.y), 0.0, 1.0);
    lam = smoothstep(0.08, 0.92, lam);
    float split = 1.0 - lam;
    float ledge = smoothstep(split - aa, split + aa, fy);
    float wall = smoothstep(0.0, aa, fy) * (1.0 - ledge);

    vec3 Nh = normalize(vec3(Nw.x, 0.0, Nw.z) + vec3(1e-4, 0.0, 0.0));
    vec3 Lh = normalize(vec3(s.L.x, 0.0, s.L.z) + vec3(1e-4, 0.0, 0.0));

    // ledge: lit top face with a soft shadow under the wall of the sheet above
    float topLit = 0.5 + 0.55 * smoothstep(-0.2, 0.9, s.L.y);
    float lw = max(lam, 0.05);
    float edgeD = (1.0 - fy) / lw;
    float behind = smoothstep(0.35, -0.5, dot(Nh, Lh));
    float sh = (1.0 - smoothstep(0.0, 0.5, edgeD)) * (0.35 + 0.55 * behind) * uShadow;
    vec3 ledgeCol = tint * topLit * (1.0 - sh) * 1.04;

    // wall: the cut edge, lighter and fibrous, shaded by its horizontal normal
    float wl = 0.38 + 0.6 * smoothstep(-0.4, 0.9, dot(Nh, Lh) * 0.8 + 0.25 * s.L.y);
    float cutFib = vnoise(vec3(p.x * 160.0, by * 9.0, p.z * 160.0));
    vec3 wallCol = mix(tint, vec3(luma(tint)) * 1.1 + 0.15, 0.4) * wl * (0.88 + 0.22 * cutFib);
    wallCol *= 1.0 - 0.28 * uShadow * smoothstep(0.35, 0.0, fy) * smoothstep(-0.2, 0.7, -dot(Nh, Lh) + 0.5);

    col = mix(ledgeCol, wallCol, wall) * paper * uLightColor;
  }

  // dry paper: only the faintest sheen
  col += pow(s.ndh, 40.0) * 0.04 * uLightColor;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
