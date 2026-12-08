import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mosaic-tiles',
  name: 'Roman Mosaic',
  family: 'Materials & craft',
  tagline: 'Hand-set stone tesserae in dark grout, each tile tilted a little so it flashes differently, in a limited stone palette',
  concepts: ['dominant-axis tile grid', 'per-tile tilted normals', 'palette quantisation of a warped field', 'stepped tile lighting', 'rounded-tile bevel and gold tesserae'],
  perf: 'Light: one fbm warp and a few hashes per pixel.',
  background: '#2a2622',
  floor: { uSize: 4.5, uTilt: 0.18, uGold: 0, uSteps: 4 },
  params: {
    uGrout: { type: 'color', value: '#6d655a', label: 'Grout' },
    uSize: { type: 'float', value: 7, min: 3, max: 22, step: 0.1, label: 'Tiles per unit' },
    uTilt: { type: 'float', value: 0.28, min: 0, max: 0.8, step: 0.01, label: 'Tile tilt' },
    uGap: { type: 'float', value: 0.14, min: 0.03, max: 0.3, step: 0.005, label: 'Grout gap' },
    uSteps: { type: 'float', value: 5, min: 2, max: 10, step: 1, label: 'Tone steps' },
    uGold: { type: 'float', value: 0.06, min: 0, max: 0.3, step: 0.005, label: 'Gold tesserae' },
    uFlow: { type: 'float', value: 1.2, min: 0.3, max: 3, step: 0.05, label: 'Colour field scale' },
    uOutlineColor: { type: 'color', value: '#201a16', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uGrout;
uniform float uSize;
uniform float uTilt;
uniform float uGap;
uniform float uSteps;
uniform float uGold;
uniform float uFlow;

const vec3 STONE[7] = vec3[7](
  vec3(0.15, 0.25, 0.37),  // indigo
  vec3(0.29, 0.48, 0.47),  // verdigris
  vec3(0.79, 0.73, 0.54),  // sand
  vec3(0.91, 0.86, 0.75),  // cream
  vec3(0.81, 0.60, 0.24),  // ochre
  vec3(0.72, 0.33, 0.23),  // terracotta
  vec3(0.42, 0.18, 0.21)   // oxblood
);

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 on = abs(vObjNormal);

  // pick the dominant axis for the tile grid (patchwork seams are in character)
  vec2 uv; float axis;
  if (on.x > on.y && on.x > on.z) { uv = p.zy; axis = 0.0; }
  else if (on.y > on.z) { uv = p.xz; axis = 1.0; }
  else { uv = p.xy; axis = 2.0; }

  vec2 g = uv * uSize;
  vec2 cell = floor(g);
  vec3 cid = vec3(cell, axis);
  vec3 hh = hash33(cid + 3.1);
  float ang = (hh.x - 0.5) * 0.22;
  vec2 r = fract(g) - 0.5;
  r = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * r;
  float half_ = 0.5 - uGap * (0.5 + 0.7 * hh.y);
  float rad = 0.07;
  vec2 b = vec2(half_ - rad);
  vec2 dq = abs(r) - b;
  float d = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - rad;
  float aa = fwidth(g.x) * 0.8 + fwidth(g.y) * 0.8 + 0.01;
  float inTile = 1.0 - smoothstep(-aa, aa, d);
  float bevel = smoothstep(-0.14, 0.0, d);

  // colour field: warped bands, quantised to the palette, with ragged boundaries
  vec3 wq = p * uFlow;
  float fld = fbm(wq + 2.5 * vec3(fbm(wq * 0.8 + 4.0), fbm(wq * 0.8 + 9.0), 0.0)) * 1.15 + p.y * 0.12;
  float pi = floor(fld * 9.0 - 1.5 + (hh.z - 0.5) * 0.8);
  int k = int(clamp(mod(pi, 7.0), 0.0, 6.0));
  vec3 stone = srgbToLinear(STONE[k]);
  stone *= 0.9 + 0.2 * hash13(cid + 8.0);
  bool gold = hash13(cid + 17.0) < uGold;
  vec3 gcol = srgbToLinear(vec3(0.9, 0.7, 0.28));

  // tilted tile normal, plus bevel pushing outward at the rim
  vec3 N = s.N;
  vec3 t = (hash33(cid + 21.0) - 0.5) * 2.0 * uTilt;
  t -= N * dot(t, N);
  vec3 outward = (axis < 0.5) ? vec3(0.0, r.y, r.x) : ((axis < 1.5) ? vec3(r.x, 0.0, r.y) : vec3(r.x, r.y, 0.0));
  outward -= N * dot(outward, N);
  vec3 Nt = normalize(N + t + outward * bevel * 1.2);
  float ndl = dot(Nt, s.L);
  float ndh = max(dot(Nt, s.H), 0.0);

  // limited tone steps, softened a little so it doesn't band harshly
  float lit = 0.3 + 0.8 * smoothstep(-0.3, 0.9, ndl);
  float qd = floor(lit * uSteps + 0.5) / uSteps;
  lit = mix(qd, lit, 0.25);

  vec3 tile = gold ? gcol : stone;
  vec3 col = tile * lit * uLightColor;
  float flash = pow(ndh, gold ? 18.0 : 70.0) * (gold ? 1.3 : 0.55);
  col += (gold ? gcol : vec3(1.0)) * flash * uLightColor;
  col *= 1.0 - 0.22 * bevel;

  // grout: dark, gritty, sits lower
  float grit = vnoise(p * 90.0);
  vec3 gr = uGrout * (0.7 + 0.5 * grit) * (0.3 + 0.55 * smoothstep(-0.3, 0.9, s.ndl)) * uLightColor;
  gr *= 0.8 + 0.2 * smoothstep(0.3, 0.0, d + 0.12 * 0.0);

  col = mix(gr, col, inTile);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
