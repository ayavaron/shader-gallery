import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
  id: 'canopy-clump',
  name: 'Canopy Clump',
  family: 'Island Outpost',
  tagline: 'A low-poly jungle crown read at a distance: a few big rounded leaf lobes, each lit like a little dome from sun-gold to deep green, teal in the creases, glowing warm at the rim against the sun',
  concepts: ['object-space Voronoi lobes shaded as hemispherical bumps', 'soft-stepped cel ramp (teal, deep green, leaf, sun-gold)', 'derivative face normals for flat facets', 'crease occlusion between lobes', 'rim-weighted backlit translucency'],
  perf: 'Moderate: one 3D Voronoi (54 hashes) and two value noises per pixel.',
  background: '#cfe7ea',
  floor: { uLobes: 0.4, uBulge: 0.2, uCrease: 0.15, uGlow: 0, uSun: '#6fa743' },
  params: {
    uSun: { type: 'color', value: '#ecc25a', label: 'Sunlit gold' },
    uLeaf: { type: 'color', value: '#4c9338', label: 'Leaf green' },
    uShade: { type: 'color', value: '#155850', label: 'Core shade (teal)' },
    uLobes: { type: 'float', value: 1.5, min: 0.3, max: 6, step: 0.05, label: 'Lobes per unit' },
    uBulge: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Lobe roundness' },
    uCrease: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Crease depth' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.05, label: 'Backlit glow' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#16302a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uSun;
uniform vec3 uLeaf;
uniform vec3 uShade;
uniform float uLobes;
uniform float uBulge;
uniform float uCrease;
uniform float uGlow;
uniform float uFacet;
uniform mat4 modelMatrix;

// blend the shading normal toward the true flat face normal (from screen derivatives)
NPR facetSetup(float k) {
  NPR s = nprSetup();
  vec3 fn = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  float fl = length(fn);
  if (fl > 1e-12) {
    fn /= fl;
    if (dot(fn, s.V) < 0.0) fn = -fn;   // a visible face always faces the eye
    s.N = normalize(mix(s.N, fn, k));
  }
  s.ndl = dot(s.N, s.L);
  s.ndv = clamp(dot(s.N, s.V), 0.0, 1.0);
  s.ndh = max(dot(s.N, s.H), 0.0);
  return s;
}

// soft staircase: n steps between 0 and 1 with gentle, wide risers
float softSteps(float x, float n) {
  float y = clamp(x, 0.0, 0.999) * n;
  float w = 0.18 + fwidth(y);
  return (floor(y) + smoothstep(0.5 - w, 0.5 + w, fract(y))) / n;
}

vec3 canopyRamp(float t) {
  vec3 deep = uLeaf * vec3(0.45, 0.6, 0.55) + uShade * 0.2;
  if (t < 0.34) return mix(uShade * 0.8, deep, t / 0.34);
  if (t < 0.8) return mix(deep, uLeaf, (t - 0.34) / 0.46);
  return mix(uLeaf, uSun, (t - 0.8) / 0.2 * 0.8);
}

void main() {
  NPR s = facetSetup(uFacet);

  // big lobes: Voronoi cells, borders gently wobbled
  vec3 wp = vObjPos * uLobes * 0.8;
  vec3 warp = (vnoise(wp) - 0.5) * vec3(1.0, -0.7, 0.6) + (vnoise(wp * 1.3 + 7.3) - 0.5) * vec3(-0.6, 0.8, 1.0);
  vec3 x = vObjPos * uLobes + warp * 0.5;
  vec3 cid; float f1;
  float border = voronoiBorder(x, cid, f1);
  float h = hash13(cid);
  vec3 o = x - (cid + hash33(cid));                 // offset from the lobe centre, cell units

  // each lobe is a hemisphere sitting on the surface: its normal tilts away from the centre
  vec3 ow = mat3(modelMatrix) * o;
  vec3 ot = ow - s.N * dot(ow, s.N);                // along the surface
  float Rw = 0.8 * length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  vec3 q = ot / Rw;
  float r2 = min(dot(q, q), 0.92);
  vec3 Nb = normalize(q + s.N * sqrt(1.0 - r2));
  Nb = normalize(mix(s.N, Nb, uBulge));

  // lighting follows the bump and the crown together; colour follows the light
  float ndl = dot(Nb, s.L) * 0.55 + s.ndl * 0.45;
  float light = ndl * 0.56 + 0.42 + (h - 0.5) * 0.06;    // small per-lobe jitter
  // creases between lobes: dark only right at the seam
  float crease = 1.0 - smoothstep(0.0, 0.13, border);
  light *= 1.0 - crease * uCrease * 0.55;
  float t = softSteps(light, 4.0);

  vec3 col = canopyRamp(t);
  col *= mix(vec3(1.0), uLightColor, t);
  col = mix(col, uShade * vec3(0.4, 0.5, 0.46), crease * crease * uCrease * 0.5);

  // backlight: thin lobe edges and the silhouette glow warm
  float tr = pow(clamp(dot(s.V, -s.L), 0.0, 1.0), 2.5);
  float rim = pow(1.0 - s.ndv, 1.3);
  float g = tr * (0.18 * r2 + 0.85 * rim * rim) * uGlow * (1.0 - crease);
  g = g * 0.4 + smoothstep(0.3, 0.36, g) * 0.4;
  vec3 glowCol = mix(uSun, vec3(0.45, 0.78, 0.06), 0.45) * uLightColor * 1.25;
  col = col * (1.0 - clamp(g, 0.0, 1.0) * 0.55) + glowCol * g;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
