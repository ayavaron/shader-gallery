import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'shadow-lame',
  name: 'Shadow Lamé',
  family: 'Couture fabrics',
  tagline: 'Matte black crêpe wherever the light lands, molten gold lamé in its own shadow and in the trough of every fold',
  concepts: ['inverted lighting (metal lives in the shadow term)', 'procedural drape folds (derivative bump)', 'crinkled lamé micro-normals with matcap-style gold', 'crisp crinkle-thresholded boundary between the two cloths', 'grained crêpe with faint sheen', 'woven weft ribbons fading with distance', 'slow molten pulse'],
  perf: 'Light: one fbm and three value-noise per pixel.',
  background: '#17120c',
  floor: { uFolds: 1.3, uFoldScale: 0.9, uGlow: 0.75 },
  params: {
    uMatte: { type: 'color', value: '#1c1a21', label: 'Matte black' },
    uGold: { type: 'color', value: '#f0b032', label: 'Lamé gold' },
    uGoldDeep: { type: 'color', value: '#6b2c08', label: 'Gold depths' },
    uEdge: { type: 'float', value: 0.22, min: -0.5, max: 1, step: 0.01, label: 'Shadow edge' },
    uSoft: { type: 'float', value: 0.16, min: 0.02, max: 0.6, step: 0.01, label: 'Edge softness' },
    uFolds: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Fold depth' },
    uFoldScale: { type: 'float', value: 3.0, min: 0.3, max: 6, step: 0.05, label: 'Fold scale' },
    uCrinkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Lamé crinkle' },
    uThreads: { type: 'float', value: 110.0, min: 30, max: 300, step: 1, label: 'Threads per unit' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gold brightness' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uMatte;
uniform vec3 uGold;
uniform vec3 uGoldDeep;
uniform float uEdge;
uniform float uSoft;
uniform float uFolds;
uniform float uFoldScale;
uniform float uCrinkle;
uniform float uThreads;
uniform float uGlow;

vec3 bumpN(vec3 N, float h) {
  vec3 dpdx = dFdx(vWorldPos), dpdy = dFdy(vWorldPos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - grad);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // drape: long folds running down the cloth
  float f = fbm(p * uFoldScale * vec3(1.0, 0.22, 1.0) + vec3(0.0, uTime * 0.02, 0.0));
  vec3 Nf = bumpN(s.N, f * 0.62 * uFolds / uFoldScale);
  float ndl = dot(Nf, s.L);

  // the weave: flat metal weft ribbons over a fine dark warp
  float wy = p.y * uThreads * 6.2831853;
  float wx = (p.x + p.z * 0.9) * uThreads * 3.1415927;
  float lod = 1.0 - smoothstep(1.0, 3.0, fwidth(wy));
  float weft = 0.5 + 0.5 * sin(wy);
  float warp = 0.5 + 0.5 * sin(wx);
  float thread = mix(0.6, weft * (0.65 + 0.35 * warp), lod);

  // crinkle, shared by the boundary and the foil
  float ck = 0.65 * vnoise(p * 34.0) + 0.35 * vnoise(p * 78.0 + 2.3);
  float clod = 1.0 - smoothstep(0.5, 1.6, length(fwidth(p * 34.0)));

  // gold lives where the light does not reach: the shaded side, and the trough of every fold
  float shadow = 1.0 - smoothstep(uEdge - uSoft, uEdge + uSoft, ndl);
  float trough = smoothstep(0.48, 0.36, f) * clamp(uFolds, 0.0, 1.0);
  float g = max(shadow, trough) + (ck - 0.5) * 0.34 + (weft - 0.5) * 0.1 * lod;
  float ga = fwidth(g) * 0.7 + 0.025;
  float gold = smoothstep(0.5 - ga, 0.5 + ga, g);

  // matte black crepe: pebbly grain, soft diffuse and only the faintest sheen
  float gr = vnoise(p * 150.0);
  float glod = 1.0 - smoothstep(0.5, 1.5, length(fwidth(p * 150.0)));
  vec3 Nm = bumpN(Nf, gr * 0.0022 * glod);
  float lit = clamp(dot(Nm, s.L), 0.0, 1.0);
  vec3 matte = uMatte * (0.5 + 1.9 * lit) * (0.86 + 0.28 * mix(0.5, gr, glod));
  vec3 sheenC = mix(uMatte * 6.0, vec3(0.5, 0.48, 0.6), 0.6);
  matte += sheenC * (pow(1.0 - s.ndv, 3.0) * 0.1 + pow(max(dot(Nm, s.H), 0.0), 9.0) * 0.1 * smoothstep(0.0, 0.3, ndl));
  matte *= 0.75 + 0.25 * smoothstep(0.36, 0.52, f);                    // folds read in the black too

  // lame: crinkled foil threads
  vec3 Nc = bumpN(Nf, ck * 0.014 * uCrinkle * (0.25 + 0.75 * clod));
  vec3 R = reflect(-s.V, Nc);
  // a warm imaginary room, brightest above and from behind the light
  float band = smoothstep(-0.25, 0.75, R.y) * 0.6 + 0.4 * smoothstep(0.2, 0.95, dot(R, -s.L) * 0.5 + 0.5);
  float glint = pow(max(dot(Nc, normalize(s.V + vec3(0.0, 0.55, 0.0))), 0.0), 26.0);
  float pulse = 0.5 + 0.5 * sin(uTime * 0.7 + f * 14.0);
  vec3 lame = mix(uGoldDeep, uGold, clamp(band * 1.15, 0.0, 1.0)) * (0.35 + 0.85 * band);
  lame += mix(uGold, vec3(1.0, 0.95, 0.8), 0.5) * glint * 0.9;
  lame += uGold * 0.12 * pulse;
  lame *= thread * 1.25 * uGlow;
  // deepest in the fold it runs to dark bronze
  lame *= 0.6 + 0.5 * smoothstep(0.2, 0.44, f);
  lame += uGoldDeep * pow(1.0 - s.ndv, 3.0) * 0.5 * uGlow;
  // a hot rim right at the boundary, like foil catching the edge of the light
  lame += uGold * (1.0 - smoothstep(0.5, 0.72, g)) * 0.35 * uGlow;

  vec3 col = mix(matte, lame, gold);
  col = col / (1.0 + 0.3 * max(col - 0.75, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
