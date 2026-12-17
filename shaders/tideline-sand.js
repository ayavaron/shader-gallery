import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'tideline-sand',
  name: 'Tideline Sand',
  family: 'Island Outpost',
  tagline: 'Sun-warm beach sand banded by height: bright and dry above, a dark glossy wet band holding the sky, and a lacy foam line sliding slowly up and down it',
  concepts: ['height-banded zones (object y)', 'animated swash line', 'ridged-noise foam lace', 'fresnel sky reflection on wet sand', 'faceted normals from screen derivatives', 'sparse shell and coral flecks'],
  perf: 'Light: one fbm, five value noises and one fleck cell per pixel.',
  background: '#d3ecf2',
  floor: { uWaterLine: -1.5, uSwash: 1.2, uWetBand: 1.0 },
  params: {
    uDry: { type: 'color', value: '#f2cf9a', label: 'Dry sand' },
    uWet: { type: 'color', value: '#b88a5a', label: 'Wet sand' },
    uFoam: { type: 'color', value: '#fbf8ee', label: 'Foam' },
    uSky: { type: 'color', value: '#8fcbe0', label: 'Sky reflection' },
    uWaterLine: { type: 'float', value: -0.25, min: -2, max: 2, step: 0.01, label: 'Water line (height)' },
    uSwash: { type: 'float', value: 0.22, min: 0, max: 2, step: 0.01, label: 'Swash reach' },
    uWetBand: { type: 'float', value: 0.32, min: 0, max: 2, step: 0.01, label: 'Wet band above' },
    uFlecks: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Shells & coral' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uDry;
uniform vec3 uWet;
uniform vec3 uFoam;
uniform vec3 uSky;
uniform float uWaterLine;
uniform float uSwash;
uniform float uWetBand;
uniform float uFlecks;
uniform float uFacet;

vec3 islandFacetN(vec3 Ns, vec3 V, float k) {
  vec3 Nf = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
  if (dot(Nf, V) < 0.0) Nf = -Nf;
  return normalize(mix(Ns, Nf, k));
}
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

void main() {
  NPR s = nprSetup();
  vec3 N = islandFacetN(s.N, s.V, uFacet);
  float ndl = dot(N, s.L);
  float ndv = clamp(dot(N, s.V), 0.0, 1.0);
  vec3 p = vObjPos;
  float h = p.y;

  // the shoreline is not straight: it bulges in slow lobes along the beach
  vec2 shore = vec2(p.x, p.z);
  float lobe = (vnoise(vec3(shore * 0.8, 0.5)) - 0.5) * 0.35 + (vnoise(vec3(shore * 2.2, 3.0)) - 0.5) * 0.08;

  // swash: the wash runs up quickly-ish and drains back slowly
  float ph = fract(uTime * 0.09);
  float run = ph < 0.4 ? smoothstep(0.0, 0.4, ph) : 1.0 - smoothstep(0.4, 1.0, ph);
  float reachTop = uWaterLine + uSwash;                       // highest the wash gets
  float edge = uWaterLine + uSwash * run + lobe * (0.3 + uSwash);  // where the foam is now
  float topLine = reachTop + lobe * (0.3 + uSwash) * 0.9;     // last high-water mark

  float aa = fwidth(h) * 1.5 + 1e-4;
  // zones: under the wash / wet band / dry
  float under = 1.0 - smoothstep(edge - aa, edge + aa, h);
  float wetTop = topLine + uWetBand;
  float wet = 1.0 - smoothstep(wetTop - 0.12 - aa, wetTop + 0.06 + aa, h + (vnoise(p * 3.0) - 0.5) * 0.12);

  // sand body with broad mottling (no fine grain at gameplay distance)
  float mott = fbm(p * 1.3 + 4.0) - 0.47;
  vec3 dry = uDry * (1.0 + mott * 0.22);
  vec3 wetC = uWet * (1.0 + mott * 0.15);
  // the wet band darkens toward the water
  float toWater = clamp((h - edge) / max(uWetBand + uSwash, 0.05), 0.0, 1.0);
  wetC = mix(wetC * 0.82, wetC * 1.08, toWater);
  vec3 albedo = mix(dry, wetC, wet);

  // shell and coral flecks: big soft dots, sparse
  // each cell holds at most one dot, kept inside its cell, so one lookup is enough
  // (x, z + y): flat on a y-up beach, and still 2D on xy-plane meshes and steep faces
  vec2 q = vec2(p.x, p.z + p.y) * 4.0;
  vec2 c = floor(q);
  vec3 bh = hash33(vec3(c, 5.0));
  vec2 dv = q - (c + 0.3 + 0.4 * hash33(vec3(c, 1.0)).xy);
  float best = bh.x < uFlecks * 0.24 ? length(dv) / (0.11 + 0.09 * bh.y) : 1.5;
  best = min(best, 1.5);
  float faa = fwidth(best) + 1e-4;
  float fleck = (1.0 - smoothstep(1.0 - faa, 1.0 + faa, best)) * (1.0 - under);
  vec3 fleckCol = bh.z < 0.45 ? vec3(0.93, 0.50, 0.42) : (bh.z < 0.75 ? vec3(0.95, 0.90, 0.82) : vec3(0.88, 0.70, 0.78));
  fleckCol *= 1.1 - 0.3 * best;
  albedo = mix(albedo, fleckCol, fleck);

  vec3 col = albedo * islandLight(N, s.V, s.L, 1.0);

  // wet sand (and the thin water sheet) mirrors the sky at grazing angles, with a sun glint
  vec3 R = reflect(-s.V, N);
  vec3 skyR = mix(vec3(0.80, 0.88, 0.88), uSky, smoothstep(-0.1, 0.6, R.y));
  float fres = pow(1.0 - ndv, 3.0);
  float gloss = max(wet * (1.0 - fleck) * (0.25 + 0.75 * (1.0 - toWater)), under);
  float refl = gloss * (0.12 + 0.6 * fres) * (0.6 + 0.4 * under);
  col = mix(col, skyR, refl);
  col += vec3(1.0, 0.9, 0.75) * uLightColor * pow(max(dot(R, s.L), 0.0), 60.0) * gloss * 0.6;

  // the sheet of water under the wash: tinted turquoise, deeper further down
  float depth = clamp((edge - h) / 0.5, 0.0, 1.0);
  vec3 sheet = mix(col * vec3(0.85, 1.0, 1.02), vec3(0.18, 0.55, 0.58) * islandLight(N, s.V, s.L, 1.0) * 0.8, depth * 0.75);
  col = mix(col, sheet, under);

  // foam lace: a ridged network riding just below the wash edge, thinning downward
  float t = uTime * 0.15;
  vec3 lp = vec3(shore * 4.0, h * 5.0 - t);
  float lace = abs(vnoise(lp) - 0.5) * 2.0;
  lace = min(lace, abs(vnoise(lp * 1.9 + 7.0) - 0.5) * 2.0 + 0.1);
  float below = edge - h;                                    // 0 at the edge, grows downward
  float band = smoothstep(-aa, aa, below) * (1.0 - smoothstep(0.02, 0.28, below));
  float laceW = mix(0.55, 0.05, smoothstep(0.0, 0.25, below));
  float lAA = fwidth(lace) + 1e-3;
  float foam = band * (1.0 - smoothstep(laceW - lAA, laceW + lAA, lace));
  // solid crest right at the edge
  foam = max(foam, smoothstep(-aa, aa, below) * (1.0 - smoothstep(0.015, 0.045 + aa, below)));
  // faint scalloped line of dried foam at the last high-water mark
  float mark = 1.0 - smoothstep(0.0, 0.02 + aa, abs(h - topLine - 0.01));
  vec3 foamCol = uFoam * (0.62 + 0.38 * smoothstep(-0.2, 0.4, ndl)) + vec3(0.05, 0.09, 0.1) * (1.0 - smoothstep(-0.2, 0.4, ndl));
  col = mix(col, foamCol, foam);
  col = mix(col, col * 0.86 + uFoam * 0.16, mark * 0.7 * (1.0 - under));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
