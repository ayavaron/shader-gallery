import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
  id: 'jaguar-coat',
  name: 'Jaguar Coat',
  family: 'Island Outpost',
  tagline: 'A big-cat coat sized to read across a clearing: golden-orange fur, broken black rosettes round darker-gold hearts, a cream belly and a shadowed spine',
  concepts: ['object-space Voronoi rosettes with noise-broken rings', 'belly and spine masks from the object normal', 'three-band cel fur with a jagged terminator', 'fur sheen band and backlit rim halo', 'derivative face normals for flat facets'],
  perf: 'Moderate: one 3D Voronoi (54 hashes) and six value noises per pixel.',
  background: '#d8e8d4',
  floor: { uSpots: 1.1, uSpine: 0, uRing: 0.3 },
  params: {
    uBase: { type: 'color', value: '#dc922f', label: 'Coat' },
    uCenter: { type: 'color', value: '#b8691d', label: 'Rosette heart' },
    uInk: { type: 'color', value: '#22150e', label: 'Rosette ink' },
    uBelly: { type: 'color', value: '#efe1c2', label: 'Belly cream' },
    uSpots: { type: 'float', value: 1.8, min: 0.8, max: 8, step: 0.05, label: 'Rosettes per unit' },
    uRing: { type: 'float', value: 0.55, min: 0.1, max: 1, step: 0.01, label: 'Ring weight' },
    uSpine: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Spine darkening' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#2a170c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uBase;
uniform vec3 uCenter;
uniform vec3 uInk;
uniform vec3 uBelly;
uniform float uSpots;
uniform float uRing;
uniform float uSpine;
uniform float uFacet;

NPR facetSetup(float k) {
  NPR s = nprSetup();
  vec3 fn = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  float fl = length(fn);
  if (fl > 1e-12) {
    fn /= fl;
    if (dot(fn, s.V) < 0.0) fn = -fn;
    s.N = normalize(mix(s.N, fn, k));
  }
  s.ndl = dot(s.N, s.L);
  s.ndv = clamp(dot(s.N, s.V), 0.0, 1.0);
  s.ndh = max(dot(s.N, s.H), 0.0);
  return s;
}

void main() {
  NPR s = facetSetup(uFacet);

  // ---- rosettes ----
  vec3 wp = vObjPos * 1.7;
  vec3 warp = (vnoise(wp) - 0.5) * vec3(1.0, -0.8, 0.6) + (vnoise(wp * 0.7 + 5.1) - 0.5) * vec3(-0.5, 0.7, 1.0);
  vec3 x = vObjPos * uSpots + warp * 0.45;
  vec3 cid; float f1;
  float border = voronoiBorder(x, cid, f1);
  float h = hash13(cid);
  vec3 d = x - (cid + hash33(cid));

  float R = mix(0.27, 0.36, h);
  float th = mix(0.04, 0.12, uRing);
  float rr = f1 + (vnoise(x * 2.3 + 5.0) - 0.5) * 0.12;
  float ringD = abs(rr - R) - th;
  // break the ring into 3-5 thick crescents
  float br = vnoise(normalize(d + 1e-5) * 2.4 + h * 17.0);
  ringD += smoothstep(0.6, 0.7, br) * 0.3;
  // rings that would run into the neighbour stay inside their cell
  ringD += (1.0 - smoothstep(0.02, 0.08, border)) * 0.2;
  float aa = fwidth(rr) + 1e-4;
  float ring = 1.0 - smoothstep(-aa, aa, ringD);
  float heart = 1.0 - smoothstep(R - th - aa, R - th + aa, rr);
  // ---- body masks from the object normal ----
  float belly = smoothstep(-0.25, -0.7, vObjNormal.y + (vnoise(vObjPos * 3.0) - 0.5) * 0.2);
  float spine = smoothstep(0.6, 0.95, vObjNormal.y) * uSpine;

  vec3 coat = uBase;
  coat = mix(coat, uCenter * 0.95, spine * 0.6);
  coat = mix(coat, uBelly, belly);
  vec3 pal = mix(coat, mix(uCenter, uBelly, belly * 0.7), heart * (1.0 - belly * 0.5));
  float inkAmt = ring * (1.0 - belly * 0.55);
  pal = mix(pal, uInk, inkAmt);

  // ---- three-band cel fur with a jagged terminator ----
  float jag = (vnoise(vObjPos * vec3(22.0, 9.0, 22.0)) - 0.5) * 0.22;
  float l = s.ndl + jag;
  float b1 = smoothstep(-0.03, 0.03, l + 0.05);
  float b2 = smoothstep(-0.03, 0.03, l - 0.45);
  float tone = 0.42 + 0.4 * b1 + 0.22 * b2;
  vec3 shadeTint = mix(mix(vec3(0.7, 0.64, 0.74), vec3(0.8, 0.78, 0.8), belly), vec3(1.0), b1);       // cool teal in the shade
  vec3 col = pal * tone * shadeTint * mix(vec3(1.0), uLightColor * vec3(1.05, 0.98, 0.85), b1);

  // sheen band near the silhouette on the lit side
  float sheen = smoothstep(0.52, 0.58, 1.0 - s.ndv) * (1.0 - smoothstep(0.8, 0.86, 1.0 - s.ndv)) * b1;
  col += mix(uBase, vec3(1.0, 0.9, 0.6), 0.5) * sheen * 0.22 * (1.0 - inkAmt) * uLightColor;

  // backlit fur halo
  float tr = pow(clamp(dot(s.V, -s.L), 0.0, 1.0), 2.0);
  float halo = smoothstep(0.62, 0.7, 1.0 - s.ndv) * tr;
  col = mix(col, vec3(1.0, 0.78, 0.38) * uLightColor, halo * 0.75 * (1.0 - inkAmt * 0.5));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
