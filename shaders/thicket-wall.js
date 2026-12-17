import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
  id: 'thicket-wall',
  name: 'Thicket Wall',
  family: 'Island Outpost',
  tagline: "Jungle undergrowth you can't see through: uneven dark leafy bumps whose gaps open onto a black-green interior that gets darker the deeper you look, a vine or two hanging down the sides",
  concepts: ['Voronoi leaf bumps shaded as domes', 'height-field skin with holes opening by depth', 'occlusion that deepens into the holes and toward the centre', 'parallax inner leaf layer (view ray in object space)', 'hanging vine strokes with end curls'],
  perf: 'Moderate: one 3D Voronoi, three value noises and a short vine function per pixel.',
  background: '#d3e8e4',
  floor: { uCover: 1, uClump: 0.4, uVines: 0, uDepth: 0 },
  params: {
    uSkin: { type: 'color', value: '#4f8a34', label: 'Leaf skin' },
    uDeep: { type: 'color', value: '#0f2a26', label: 'Interior' },
    uVine: { type: 'color', value: '#151a0d', label: 'Vines' },
    uCover: { type: 'float', value: 0.62, min: 0.1, max: 1, step: 0.01, label: 'Skin cover' },
    uClump: { type: 'float', value: 1.6, min: 0.4, max: 5, step: 0.05, label: 'Clumps per unit' },
    uDepth: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Interior depth' },
    uVines: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Vines' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#0c1d17', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uSkin;
uniform vec3 uDeep;
uniform vec3 uVine;
uniform float uCover;
uniform float uClump;
uniform float uDepth;
uniform float uVines;
uniform float uFacet;
uniform mat4 modelMatrix;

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

// a few vines hang around the object's vertical axis, each ending in a curl
float vineMask(vec3 p) {
  const float SECTORS = 7.0;
  float r = length(p.xz);
  float a = atan(p.z, p.x);
  float sec = (a / 6.2831853 + 0.5) * SECTORS;
  float id = floor(sec);
  float h = hash13(vec3(id, 3.7, 1.1));
  if (h > uVines * 0.75) return 0.0;
  float h2 = hash13(vec3(id, 9.1, 4.2));
  float u = (fract(sec) - 0.5) * 6.2831853 / SECTORS * r;   // arc length across the sector
  float yEnd = mix(-0.35, 0.35, h2);
  float c = (h2 - 0.5) * 0.25 + 0.05 * sin(p.y * 6.0 + h * 20.0);
  float w = 0.036;
  float dStroke = p.y > yEnd ? abs(u - c) : 1e3;
  // curl: a ring hooked off the end of the stroke, open at its upper inner quarter
  float sgn = h2 > 0.5 ? 1.0 : -1.0;
  float R = 0.1;
  float cEnd = (h2 - 0.5) * 0.25 + 0.05 * sin(yEnd * 6.0 + h * 20.0);
  vec2 q = vec2((u - cEnd - R * sgn) * sgn, p.y - yEnd);
  float th = atan(q.y, q.x);
  float dRing = abs(length(q) - R);
  if (th > 1.75) dRing = 1e3;
  float dist = min(dStroke, dRing) - w;
  float aa = fwidth(dist) + 1e-4;
  // keep vines off the underside
  return (1.0 - smoothstep(-aa, aa, dist)) * smoothstep(0.03, 0.12, r);
}

void main() {
  NPR s = facetSetup(uFacet);
  vec3 Vobj = normalize(transpose(mat3(modelMatrix)) * s.V);

  // --- outer skin: uneven leafy bumps (Voronoi cells shaded as domes) ---
  vec3 wp = vObjPos * uClump * 0.8;
  vec3 x = vObjPos * uClump + (vnoise(wp) - 0.5) * vec3(0.9, -0.7, 0.6);
  vec3 cid; float f1;
  float border = voronoiBorder(x, cid, f1);
  float h = hash13(cid);
  vec3 ow = mat3(modelMatrix) * (x - (cid + hash33(cid)));
  vec3 ot = ow - s.N * dot(ow, s.N);
  float Rw = 0.8 * length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  vec3 q = ot / Rw;
  float r2 = min(dot(q, q), 0.92);
  vec3 Nb = normalize(mix(s.N, normalize(q + s.N * sqrt(1.0 - r2)), 0.8));

  // height of the leaf surface: domes, lower at the seams, some bumps sunk,
  // and big soft regions where the skin thins and opens up
  float dome = (1.0 - r2) * smoothstep(0.0, 0.3, border);
  float open = vnoise(vObjPos * uClump * 0.9 + 4.0);
  float lvl = dome * (0.5 + 0.5 * h) + (open - 0.5) * 1.2;
  float thr = 1.3 * (1.0 - uCover);
  float above = lvl - thr;                          // > 0 skin, < 0 a hole
  float aa = fwidth(above) + 1e-4;
  float skin = smoothstep(-aa, aa, above);

  // skin light: the bump and the bush together, soft steps, darker and denser than a canopy
  float ndl = dot(Nb, s.L) * 0.6 + s.ndl * 0.4;
  float light = ndl * 0.55 + 0.3 + (h - 0.5) * 0.06;
  float y = clamp(light, 0.0, 0.999) * 3.0;
  float t = (floor(y) + smoothstep(0.32, 0.68, fract(y))) / 3.0;
  vec3 skinCol = mix(uDeep * 1.6 + uSkin * 0.12, uSkin * 0.62, smoothstep(0.0, 0.34, t));
  skinCol = mix(skinCol, uSkin * vec3(1.1, 1.02, 0.75) * uLightColor, smoothstep(0.3, 0.75, t));
  // leaves sinking toward a hole fall into its shadow
  float ao = smoothstep(0.0, 0.4, above);
  skinCol = mix(uDeep, skinCol, 0.35 + 0.65 * ao);

  // --- the holes: black-green, darker the deeper you look ---
  float depth = clamp(-above * 2.2, 0.0, 1.0);
  float core = pow(s.ndv, 1.5) * uDepth;            // looking straight in = looking deepest
  vec3 holeCol = uDeep * mix(1.0, 0.28, max(depth, core * 0.8));
  // a dim second layer of leaves just inside the rim, shifted along the view ray
  vec3 p2 = vObjPos - Vobj * 0.14 * uDepth;
  float inner = smoothstep(0.52, 0.6, vnoise(p2 * uClump * 2.6 + 11.0)) * (1.0 - depth);
  holeCol = mix(holeCol, uSkin * vec3(0.22, 0.32, 0.3), inner * 0.7);

  vec3 col = mix(holeCol, skinCol, skin);
  // the whole bush darkens underneath
  col *= mix(0.6, 1.0, smoothstep(-0.8, 0.2, s.N.y));

  // backlight: warm leak through the thin top of the skin at the silhouette
  float tr = pow(clamp(dot(s.V, -s.L), 0.0, 1.0), 2.0) * pow(1.0 - s.ndv, 1.2);
  col += uSkin * vec3(1.2, 1.05, 0.35) * uLightColor * tr * skin * ao * 1.2;

  // a few vines, only on the sides
  if (uVines > 0.0) col = mix(col, uVine, vineMask(vObjPos) * 0.9 * (1.0 - smoothstep(0.45, 0.7, abs(s.N.y))));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
