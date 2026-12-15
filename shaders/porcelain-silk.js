import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
  id: 'porcelain-silk',
  name: 'Porcelain Silk',
  family: 'Couture fabrics',
  tagline: 'Celadon silk satin that turns to glazed porcelain wherever it bends, crazing into shards mended with gold kintsugi seams',
  concepts: ['curvature from screen-space normal derivatives', 'procedural drape folds (derivative bump)', '3D Voronoi crackle (border distance)', 'anisotropic satin strand sheen', 'glaze clearcoat on tilted shards', 'metallic gold seams with a travelling glint'],
  perf: 'Moderate: one 3D Voronoi (54 hashes), one fbm and two value-noise per pixel. About 1 ms.',
  background: '#27323a',
  floor: { uSilk: '#5f9a90', uCurv: 4.2, uFoldScale: 0.45, uCells: 3.5, uSheenAmt: 0.5 },
  params: {
    uSilk: { type: 'color', value: '#8fd2c2', label: 'Silk' },
    uGlaze: { type: 'color', value: '#f3f7f4', label: 'Porcelain' },
    uGold: { type: 'color', value: '#e2a83a', label: 'Kintsugi gold' },
    uCraze: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Crazing amount' },
    uCurv: { type: 'float', value: 5.5, min: 0.5, max: 12, step: 0.05, label: 'Bend needed to craze' },
    uCells: { type: 'float', value: 8.0, min: 2, max: 24, step: 0.1, label: 'Shards per unit' },
    uSeam: { type: 'float', value: 0.055, min: 0.005, max: 0.15, step: 0.001, label: 'Gold seam width' },
    uFolds: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Fold depth' },
    uFoldScale: { type: 'float', value: 1.5, min: 0.2, max: 5, step: 0.05, label: 'Fold scale' },
    uSheenAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Satin sheen' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uSilk;
uniform vec3 uGlaze;
uniform vec3 uGold;
uniform float uCraze;
uniform float uCurv;
uniform float uCells;
uniform float uSeam;
uniform float uFolds;
uniform float uFoldScale;
uniform float uSheenAmt;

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

  // drape folds, running down the cloth
  float f = fbm(p * uFoldScale * vec3(1.0, 0.4, 1.0) + vec3(0.0, uTime * 0.015, 0.0));
  vec3 Nf = bumpN(s.N, f * 0.2 * uFolds / uFoldScale);
  float crest = smoothstep(0.09, 0.2, abs(f - 0.47));         // the tight parts of each fold

  // how sharply the surface itself bends here
  float k = length(fwidth(s.N)) / max(length(fwidth(vWorldPos)), 1e-5);
  float wn = vnoise(p * 2.6 + 1.0);
  float bend = k + crest * uFolds * uCurv * 1.15 + (wn - 0.5) * uCurv * 0.8;
  float mask = clamp(smoothstep(uCurv * 0.55, uCurv * 1.35, bend) * uCraze, 0.0, 1.0);

  // crackle
  vec3 cid; float f1;
  vec3 wq = p * uCells + vec3(wn - 0.5, 0.47 - f, 0.5 - wn) * vec3(0.5, 1.2, 0.4);
  float border = voronoiBorder(wq, cid, f1);
  float aa = fwidth(border) * 1.1 + 1e-4;
  float hair = (1.0 - smoothstep(0.012, 0.012 + aa * 1.5, border)) * smoothstep(0.03, 0.25, mask);
  float sw = uSeam * smoothstep(0.3, 0.85, mask) * (0.6 + 0.8 * hash13(cid + 2.0));
  float seam = (1.0 - smoothstep(sw - aa, sw + aa, border)) * step(1e-4, sw);
  float porc = smoothstep(0.12, 0.5, mask);

  // ---- silk satin: long floats give a bright strand highlight across the thread direction
  vec3 Tt = normalize(cross(Nf, vec3(0.0, 1.0, 0.0)) + vec3(1e-3, 0.0, 2e-3));
  float tw = dot(p, vec3(1.0, 1.0, 1.0)) * 260.0;
  float tl = 1.0 - smoothstep(1.0, 3.0, fwidth(tw));
  float twill = sin(tw) * tl;
  float ndl = dot(Nf, s.L);
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  vec3 deep = pow(uSilk, vec3(2.2)) * 0.5;
  vec3 silk = mix(deep, uSilk * 0.9, wrap * wrap) * (0.97 + 0.03 * twill);
  float th = dot(Tt, s.H);
  float sinTH = sqrt(max(1.0 - th * th, 0.0));
  float lit = smoothstep(-0.25, 0.35, ndl);
  float nh = max(dot(Nf, s.H), 0.0);
  float lobe = pow(sinTH, 70.0) * pow(nh, 2.0) * 0.9 + pow(sinTH, 10.0) * pow(nh, 1.5) * 0.3;
  silk += mix(uSilk, vec3(1.0), 0.6) * lobe * lit * uSheenAmt * (0.9 + 0.1 * twill);
  silk += uSilk * pow(1.0 - s.ndv, 3.0) * 0.3 * uSheenAmt;

  // ---- porcelain: each shard a slightly tilted glazed tile
  vec3 hc = hash33(cid);
  vec3 Ns = normalize(mix(Nf, s.N, 0.5) + (hc - 0.5) * 0.22);
  float pd = clamp(dot(Ns, s.L) * 0.5 + 0.5, 0.0, 1.0);
  vec3 glaze = uGlaze * mix(uSilk, vec3(1.0), 0.75) * (0.3 + 0.72 * pd * pd) * (0.95 + 0.08 * hc.x);
  float pnh = max(dot(Ns, s.H), 0.0);
  glaze += vec3(1.0) * (pow(pnh, 160.0) * 0.9 + pow(pnh, 24.0) * 0.1) * smoothstep(-0.1, 0.3, dot(Ns, s.L));
  vec3 Rr = reflect(-s.V, Ns);
  float fres = 0.04 + 0.5 * pow(1.0 - clamp(dot(Ns, s.V), 0.0, 1.0), 4.0);
  glaze += mix(uSilk * 0.5, vec3(0.75, 0.85, 0.95), smoothstep(-0.2, 0.7, Rr.y)) * fres * 0.6;
  // glaze pools a little darker toward the cracks
  glaze *= 0.86 + 0.14 * smoothstep(0.0, 0.12, border);

  vec3 col = mix(silk, glaze, porc);
  col = mix(col, col * vec3(0.38, 0.45, 0.5), hair * 0.8);

  // ---- gold seams
  float gn = vnoise(p * 50.0);
  vec3 Ng = normalize(Nf + (hc - 0.5) * 0.3 + (vec3(gn, fract(gn * 7.0), fract(gn * 13.0)) - 0.5) * 0.4);
  float gh = pow(max(dot(Ng, s.H), 0.0), 18.0);
  float glint = pow(0.5 + 0.5 * sin(dot(p, vec3(3.0, 5.0, 2.0)) - uTime * 1.1), 20.0);
  vec3 Rg = reflect(-s.V, Ng);
  vec3 gold = uGold * (0.32 + 0.5 * smoothstep(-0.3, 0.8, Rg.y) + 0.35 * clamp(dot(Ng, s.L), 0.0, 1.0));
  gold += mix(uGold, vec3(1.0, 0.96, 0.85), 0.6) * (gh * 1.1 + glint * 0.5);
  gold *= 0.75 + 0.25 * smoothstep(0.0, sw, border);          // raised bead, darker at its lip
  col = mix(col, gold, seam);

  col = col / (1.0 + 0.3 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
