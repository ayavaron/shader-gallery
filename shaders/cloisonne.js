import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cloisonne',
  name: 'Cloisonné',
  family: 'Materials & craft',
  tagline: 'Glassy enamel poured between raised gold wire, flowing in warped gyroid cells with deep, jewel-dark centres',
  concepts: ['warped gyroid contour cells', 'screen-derivative bump for round wire', 'metal env reflection', 'enamel depth gradient', 'gold aventurine flecks'],
  perf: 'Light: two gyroids, four fbm, derivative bump per pixel.',
  background: '#1a1420',
  floor: { uScale: 0.9, uWarp: 0.8, uGloss: 0.45, uSat: 0.55, uFleck: 0, uWire: 0.06 },
  params: {
    uGold: { type: 'color', value: '#e8b23c', label: 'Wire gold' },
    uScale: { type: 'float', value: 2.6, min: 0.6, max: 5, step: 0.05, label: 'Cell scale' },
    uWire: { type: 'float', value: 0.042, min: 0.006, max: 0.05, step: 0.001, label: 'Wire width' },
    uWarp: { type: 'float', value: 0.55, min: 0, max: 1.2, step: 0.01, label: 'Flow warp' },
    uSat: { type: 'float', value: 1.0, min: 0, max: 1.4, step: 0.01, label: 'Enamel saturation' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Gloss' },
    uFleck: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Gold flecks' },
    uPalette: { type: 'float', value: 0, min: 0, max: 1, step: 0.01, label: 'Palette shift' },
    uOutlineColor: { type: 'color', value: '#2a1a08', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uGold;
uniform float uScale;
uniform float uWire;
uniform float uWarp;
uniform float uSat;
uniform float uGloss;
uniform float uFleck;
uniform float uPalette;

vec3 bumpN(vec3 N, float h) {
  vec3 dpdx = dFdx(vWorldPos), dpdy = dFdy(vWorldPos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - grad);
}

float gyroid(vec3 q) { return sin(q.x) * cos(q.y) + sin(q.y) * cos(q.z) + sin(q.z) * cos(q.x); }

vec3 enamel(float h) {
  int i = int(floor(fract(h + uPalette) * 7.999));
  if (i == 0) return srgbToLinear(vec3(0.10, 0.62, 0.62));  // turquoise
  if (i == 1) return srgbToLinear(vec3(0.10, 0.25, 0.70));  // cobalt
  if (i == 2) return srgbToLinear(vec3(0.82, 0.16, 0.12));  // vermilion
  if (i == 3) return srgbToLinear(vec3(0.93, 0.88, 0.74));  // ivory
  if (i == 4) return srgbToLinear(vec3(0.13, 0.55, 0.30));  // jade
  if (i == 5) return srgbToLinear(vec3(0.42, 0.18, 0.62));  // amethyst
  if (i == 6) return srgbToLinear(vec3(0.95, 0.60, 0.12));  // amber
  return srgbToLinear(vec3(0.10, 0.12, 0.40));              // midnight
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  vec3 q = p * uScale;
  vec3 wv = vec3(fbm(q * 0.45), fbm(q * 0.45 + 7.1), fbm(q * 0.45 + 13.3)) - 0.47;
  q += wv * uWarp * 4.0;
  float F = gyroid(q) * 2.4;
  float G = gyroid(q.yzx * 0.62 + 1.7) * 2.4;
  vec2 id = vec2(floor(F), floor(G));

  float fp = fwidth(p.x) + fwidth(p.y) + fwidth(p.z) + 1e-5;
  float fd = min(fract(F), 1.0 - fract(F));
  float gd = min(fract(G), 1.0 - fract(G));
  float dF = fd * fp / (fwidth(F) + 1e-4);
  float dG = gd * fp / (fwidth(G) + 1e-4);
  float d = min(dF, dG);

  // raised round wire
  float wireMask = 1.0 - smoothstep(uWire - fp, uWire + fp, d);
  float prof = sqrt(max(0.0, 1.0 - (d / uWire) * (d / uWire)));
  float depth = smoothstep(0.0, 0.1, d);
  float h = 0.016 * prof * wireMask - 0.006 * depth;
  vec3 N = bumpN(s.N, h);

  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);
  vec3 R = reflect(-s.V, N);
  float fres = pow(1.0 - clamp(dot(N, s.V), 0.0, 1.0), 4.0);

  // enamel
  float hc = hash13(vec3(id, 3.7));
  vec3 base = enamel(hc);
  base = mix(vec3(luma(base)), base, uSat);
  float swirl = fbm(q * 1.3 + hc * 20.0);
  base *= 0.88 + 0.28 * swirl;
  // deeper enamel = darker and more saturated, thin and bright at the wire
  vec3 deep = base * base * 1.1;
  vec3 en = mix(base * 1.25, deep, depth * 0.75);
  float diff = mix(0.38, 1.05, smoothstep(-0.25, 0.85, ndl));
  float glow = pow(clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0), 3.0) * 0.5;
  vec3 col = en * (diff + glow * depth) * uLightColor;
  vec3 sky = mix(vec3(0.15, 0.13, 0.2), vec3(1.0, 0.97, 0.92), smoothstep(-0.3, 0.8, R.y));
  col = col * (1.0 - 0.15 * uGloss) + sky * (0.04 + 0.4 * fres) * uGloss;
  col += (pow(ndh, 220.0) * 1.5 + pow(ndh, 30.0) * 0.1) * uGloss * uLightColor;
  // aventurine flecks
  float fl = step(0.965, hash13(floor(p * 70.0))) * step(0.5, hc) * uFleck;
  col = mix(col, uGold * (0.6 + 0.8 * pow(ndh, 4.0)), fl * 0.8);

  // gold wire: lit as a metal, tinted by a warm/dark environment
  vec3 envG = uGold * mix(0.18, 1.3, smoothstep(-0.5, 0.7, R.y)) * (0.8 + 0.4 * fbm(R * 3.0));
  vec3 gold = uGold * (0.18 + 0.55 * max(ndl, 0.0)) * uLightColor + envG * 0.55;
  gold += uGold * pow(ndh, 40.0) * 0.9 + vec3(1.0, 0.95, 0.8) * pow(ndh, 260.0) * 1.6;

  col = mix(col, gold, wireMask);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
