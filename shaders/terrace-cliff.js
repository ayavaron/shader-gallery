import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'terrace-cliff',
  name: 'Terrace Cliff',
  family: 'Island Outpost',
  tagline: 'Layer-cake sedimentary cliff for low-poly islands: warm grey-brown strata, a dark shadow under every ledge, rain stains and moss capping the tops',
  concepts: ['object-space stratigraphy (warped bands)', 'faceted normals from screen derivatives', 'slope-masked moss cap', 'fake overhang contact shadow', 'per-band drip stains', 'warm key / teal sky-fill lighting'],
  perf: 'Light: one fbm and three value noises per pixel.',
  background: '#d6ebef',
  floor: { uMossCover: 0.0, uStrata: 0.12, uDrips: 0.0, uOverhang: 0.0, uRockDark: '#9c7f62' },
  params: {
    uRockLight: { type: 'color', value: '#cdb08a', label: 'Rock (light bands)' },
    uRockDark: { type: 'color', value: '#6c5848', label: 'Rock (dark bands)' },
    uMoss: { type: 'color', value: '#6f9a3c', label: 'Moss' },
    uStrata: { type: 'float', value: 2.6, min: 0.5, max: 8, step: 0.05, label: 'Strata per unit' },
    uMossCover: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Moss on ledges' },
    uOverhang: { type: 'float', value: 0.65, min: 0, max: 1, step: 0.01, label: 'Ledge shadow' },
    uDrips: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Drip streaks' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uRockLight;
uniform vec3 uRockDark;
uniform vec3 uMoss;
uniform float uStrata;
uniform float uMossCover;
uniform float uOverhang;
uniform float uDrips;
uniform float uFacet;

// shading normal pulled toward the flat triangle normal (camera side)
vec3 islandFacetN(vec3 Ns, vec3 V, float k) {
  vec3 Nf = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
  if (dot(Nf, V) < 0.0) Nf = -Nf;
  return normalize(mix(Ns, Nf, k));
}
// warm low sun, cool teal sky fill, a little warm ground bounce
vec3 islandLight(vec3 N, vec3 V, vec3 L, float occ) {
  float ndl = dot(N, L);
  float key = smoothstep(-0.04, 0.3, ndl);
  float lam = clamp(ndl, 0.0, 1.0);
  vec3 sun = vec3(1.0, 0.84, 0.64) * uLightColor * (0.52 * key + 0.3 * lam);
  // teal sky fill from above, warm ground bounce from the sides and below
  vec3 sky = mix(vec3(0.16, 0.24, 0.31), vec3(0.28, 0.41, 0.52), N.y * 0.5 + 0.5);
  sky += vec3(0.09, 0.05, 0.02) * (1.0 - max(N.y, 0.0));
  // warm rim where the sun is behind the surface
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * smoothstep(0.0, 0.7, dot(-V, L));
  return sky * (0.55 + 0.45 * occ) + sun * occ + vec3(1.0, 0.78, 0.5) * uLightColor * rim * 0.5;
}

vec3 bandTone(float id) {
  float h = hash13(vec3(id, 7.3, 1.9));
  vec3 c;
  if (h < 0.3) c = uRockLight;                                         // pale sandstone
  else if (h < 0.55) c = mix(uRockDark, uRockLight, 0.5);              // mid
  else if (h < 0.8) c = uRockDark;                                     // dark shale
  else c = mix(uRockDark, uRockLight, 0.65) * vec3(1.1, 0.9, 0.78);    // iron-red band
  return c;
}

// one sparse vertical stain per cell, hanging from the top of its band
float drip(float u, float f, float id) {
  float k = uStrata * 0.9;
  float cell = floor(u * k);
  float hh = hash13(vec3(cell, id, 3.3));
  if (hh > uDrips * 0.6) return 0.0;
  float len = 0.45 + 0.5 * fract(hh * 17.3);
  float along = clamp((f - (1.0 - len)) / len, 0.0, 1.0);    // 0 at the drip's tail, 1 at the ledge
  float w = (0.08 + 0.07 * fract(hh * 5.1)) * (0.35 + 0.65 * along);
  float x = abs(fract(u * k) - (0.25 + 0.5 * fract(hh * 7.1)));
  float aa = fwidth(u * k) + 1e-4;
  return (1.0 - smoothstep(w - aa, w + aa, x)) * smoothstep(0.0, 0.35, along);
}

void main() {
  NPR s = nprSetup();
  vec3 N = islandFacetN(s.N, s.V, uFacet);
  float ndl = dot(N, s.L);
  float ndv = clamp(dot(N, s.V), 0.0, 1.0);
  vec3 p = vObjPos;

  // gently warped strata
  float warp = (vnoise(p * 0.9 + 3.1) - 0.5) * 0.7 + (vnoise(p * 2.1 + 9.0) - 0.5) * 0.18;
  float y = p.y * uStrata + warp;
  float id = floor(y);
  float f = fract(y);
  float aa = fwidth(y) * 1.2 + 1e-4;

  float up = N.y;
  float steep = 1.0 - smoothstep(0.6, 0.9, up);

  // band colour, anti-aliased across the boundary to the band above
  vec3 rock = mix(bandTone(id), bandTone(id + 1.0), smoothstep(1.0 - aa, 1.0, f));
  // rounded fresh lip at the base of each band
  float lip = 1.0 - smoothstep(0.0, 0.16, f);
  rock *= 1.0 + 0.12 * lip * steep * (1.0 - smoothstep(1.0 - aa, 1.0, f));
  // darker weathered crust toward the top of the band
  rock *= 1.0 - 0.1 * smoothstep(0.4, 0.95, f);

  // drip stains on steep faces: pick the horizontal axis that lies across the face
  vec3 an = abs(vObjNormal);
  float wx = an.x / (an.x + an.z + 1e-4);
  float d = mix(drip(p.x, f, id), drip(p.z + 11.0, f, id), wx) * steep;
  rock = mix(rock, rock * vec3(0.55, 0.56, 0.62), d);

  // contact shadow under the overhang of the band above (darkens sun and sky alike)
  float under = smoothstep(0.8, 1.0, f);
  float occ = 1.0 - uOverhang * 0.92 * under * steep;

  // moss on upward faces with a soft, noisy edge and a darker thinning rim
  float n = fbm(p * 1.4 + 2.0) - 0.47;
  float thr = mix(1.08, 0.25, uMossCover);
  float m = up + n * 0.9 - thr;
  float mossA = smoothstep(-0.05, 0.07, m);
  vec3 mossCol = mix(uMoss, uMoss * vec3(1.18, 1.12, 0.72), vnoise(p * 2.5 + 4.0));
  mossCol *= 0.8 + 0.2 * smoothstep(0.0, 0.18, m);
  vec3 albedo = mix(rock, mossCol, mossA);
  // moss overhangs the ledge lip a little: dark fringe just under it
  occ *= 1.0 - 0.25 * smoothstep(-0.18, -0.02, m) * (1.0 - mossA);

  vec3 col = albedo * islandLight(N, s.V, s.L, occ);
  col += vec3(0.30, 0.42, 0.48) * pow(1.0 - ndv, 4.0) * 0.18;   // hazy sky rim

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
