import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'kintsugi',
  name: 'Kintsugi',
  family: 'Materials & craft',
  tagline: 'Dark satin ceramic mended with gold: wandering, tapering cracks and hairline branches, glinting as the light moves',
  concepts: ['wobbled 3D Voronoi cracks', 'noise-contour hairline branches', 'tapering by noise mask', 'raised-lip bump', 'faceted gold glints'],
  perf: 'Moderate: one 3D Voronoi plus about six fbm per pixel.',
  background: '#cfc7b8',
  floor: { uScale: 0.55, uWidth: 0.02, uBranch: 0.5, uGlint: 0.5 },
  params: {
    uCeramic: { type: 'color', value: '#2c2a3a', label: 'Ceramic' },
    uGold: { type: 'color', value: '#f2b838', label: 'Gold' },
    uScale: { type: 'float', value: 1.5, min: 0.5, max: 4, step: 0.05, label: 'Crack scale' },
    uWidth: { type: 'float', value: 0.03, min: 0.008, max: 0.14, step: 0.002, label: 'Crack width' },
    uBranch: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Hairline branches' },
    uGlint: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gold glints' },
    uSheen: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Ceramic satin' },
    uOutlineColor: { type: 'color', value: '#15131c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
// cheap crackle: nearest two of 8 jittered points, (F2-F1)/2 approximates the border distance
float crackF(vec3 x, out vec3 id) {
  vec3 b = floor(x - 0.5);
  float d1 = 9.0, d2 = 9.0;
  id = b;
  for (int k = 0; k < 2; k++) for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec3 g = b + vec3(float(i), float(j), float(k));
    float d = distance(x, g + 0.5 + (hash33(g) - 0.5) * 0.75);
    if (d < d1) { d2 = d1; d1 = d; id = g; } else { d2 = min(d2, d); }
  }
  return (d2 - d1) * 0.5;
}

uniform vec3 uCeramic;
uniform vec3 uGold;
uniform float uScale;
uniform float uWidth;
uniform float uBranch;
uniform float uGlint;
uniform float uSheen;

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
  float fp = fwidth(p.x) + fwidth(p.y) + fwidth(p.z) + 1e-5;

  // main fractures: Voronoi borders wandering with noise, tapering out where a mask dips
  vec3 wv = vec3(vnoise(p * 2.3), vnoise(p * 2.3 + 5.2), vnoise(p * 2.3 + 9.7)) - 0.5;
  vec3 q = p * uScale + wv * 0.55;
  vec3 cid;
  float border = crackF(q, cid);
  float mask = vnoise(p * 1.9 + 11.0) * 0.7 + vnoise(p * 4.1) * 0.3;
  float taper = smoothstep(0.38, 0.58, mask);
  float wid = uWidth * uScale * taper * (0.55 + 0.9 * hash13(cid));
  float aa = fwidth(border) * 1.1 + 1e-4;
  float main_ = 1.0 - smoothstep(wid - aa, wid + aa, border);
  float prof = clamp(1.0 - border / max(wid, 1e-4), 0.0, 1.0);

  // hairline branches: contours of a noise field, patchy
  float n2 = fbm(p * 5.3 + 3.0);
  float dn = abs(n2 - 0.47) * fp / (fwidth(n2) + 1e-4);
  float bmask = smoothstep(0.45, 0.65, vnoise(p * 2.3 + 21.0)) * uBranch;
  float hw = uWidth * 0.14;
  float hair = (1.0 - smoothstep(hw - fp, hw + fp, dn)) * clamp(bmask, 0.0, 1.0);

  float gold = max(main_, hair);
  float edge = clamp(1.0 - smoothstep(wid, wid + 0.05 * uScale, border), 0.0, 1.0) * taper;

  // ceramic body: dark, satin, tonally varied
  float tone = vnoise(p * 4.0) * 0.6 + vnoise(p * 9.0) * 0.4;
  vec3 body = uCeramic * (0.72 + 0.6 * tone);
  body *= 1.0 - 0.45 * edge * (1.0 - gold);
  float speck = step(0.93, vnoise(p * 140.0));
  body *= 1.0 + 0.5 * speck;

  float h = 0.007 * max(prof * main_, hair * 0.6) + (tone - 0.47) * 0.0015;
  vec3 N = bumpN(s.N, h);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);
  vec3 R = reflect(-s.V, N);

  float diff = mix(0.42, 1.15, smoothstep(-0.3, 0.9, ndl));
  float rim = pow(1.0 - s.ndv, 3.0);
  vec3 col = body * diff * uLightColor + uCeramic * vec3(1.1, 1.2, 1.7) * rim * 0.9;
  col += (pow(ndh, 28.0) * 0.18 + pow(ndh, 120.0) * 0.35) * uSheen * uLightColor;

  // gold: metal with a warm env, then sparkles from random facets
  float up = smoothstep(-0.5, 0.8, R.y);
  vec3 metal = uGold * (0.1 + 0.5 * max(ndl, 0.0)) * uLightColor;
  metal += uGold * mix(0.05, 1.2, up * up) * (0.7 + 0.5 * vnoise(R * 5.0)) * 0.6;
  metal += uGold * pow(ndh, 36.0) * 0.8;
  vec3 fn = normalize(N + (hash33(floor(p * 110.0)) - 0.5) * 1.4);
  float glint = pow(max(dot(fn, s.H), 0.0), 90.0);
  metal += vec3(1.0, 0.93, 0.7) * glint * 2.4 * uGlint;

  col = mix(col, metal, gold);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
