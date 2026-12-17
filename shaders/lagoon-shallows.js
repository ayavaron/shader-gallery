import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'lagoon-shallows',
  name: 'Lagoon Shallows',
  family: 'Island Outpost',
  tagline: 'Opaque tropical shallows seen from above: pale sandbars under turquoise, deepening to teal in soft steps, slow wave bands and a sparse twinkle of sun glitter',
  concepts: ['posterised depth ramp (three stops)', 'low-frequency sandbar noise', 'travelling wave bands as bump', 'screen-space twinkling glitter in the sun path', 'fresnel sky reflection', 'faceted normals from screen derivatives'],
  perf: 'Light: one fbm and four value noises per pixel.',
  background: '#cde9f0',
  floor: { uScale: 0.3, uWaves: 0.5 },
  params: {
    uSand: { type: 'color', value: '#e6dcb0', label: 'Sandbar' },
    uShallow: { type: 'color', value: '#3fd0c6', label: 'Shallow turquoise' },
    uDeep: { type: 'color', value: '#08607e', label: 'Deep teal' },
    uDepth: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Depth' },
    uSandbars: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Sandbars' },
    uScale: { type: 'float', value: 0.7, min: 0.1, max: 3, step: 0.01, label: 'Pattern scale' },
    uWaves: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Wave bands' },
    uGlitter: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Sun glitter' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSand;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform float uDepth;
uniform float uSandbars;
uniform float uScale;
uniform float uWaves;
uniform float uGlitter;
uniform float uFacet;

vec3 islandFacetN(vec3 Ns, vec3 V, float k) {
  vec3 Nf = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
  if (dot(Nf, V) < 0.0) Nf = -Nf;
  return normalize(mix(Ns, Nf, k));
}

void main() {
  NPR s = nprSetup();
  vec3 N = islandFacetN(s.N, s.V, uFacet);
  vec3 p = vObjPos * uScale;

  // depth field: base depth plus broad sandbars and channels
  float bars = fbm(p * 0.7 + 1.3) - 0.47;
  float d = uDepth + bars * uSandbars * 2.2;
  float daa = fwidth(d) * 1.2 + 1e-3;

  // wave bands: long crests drifting one way, slightly bent
  vec3 wdir = normalize(vec3(1.0, 0.3, 0.55));
  float wb = dot(p, wdir) * 1.6 + (vnoise(p * 0.6 + 6.0) - 0.5) * 1.6 - uTime * 0.35;
  float wave = sin(wb * 6.28318);
  float crest = smoothstep(0.55, 0.92, wave);          // bright crest lines
  float trough = smoothstep(-0.3, -0.95, wave);
  // the waves only show in the deeper water, they flatten over the bars
  float wmask = uWaves * smoothstep(0.1, 0.4, d);

  // posterised but soft ramp: sand -> pale aqua -> turquoise -> deep teal
  float dd = d - crest * 0.06 * wmask;
  vec3 aqua = mix(uSand, uShallow, 0.5);
  vec3 col = uSand;
  col = mix(col, aqua, smoothstep(0.0 - daa, 0.04 + daa, dd));
  col = mix(col, uShallow, smoothstep(0.14 - daa, 0.22 + daa, dd));
  col = mix(col, mix(uShallow, uDeep, 0.5), smoothstep(0.42 - daa, 0.5 + daa, dd));
  col = mix(col, uDeep, smoothstep(0.7 - daa, 0.8 + daa, dd));
  // the sandbar edge shows a thin brighter lip of very shallow water
  float lip = smoothstep(0.0, 0.04, dd) * (1.0 - smoothstep(0.06, 0.16, dd));
  col = mix(col, aqua * 1.15, lip * 0.5);

  // wave bump: tilt the normal across the crests
  vec3 Nw = normalize(N + wdir * cos(wb * 6.28318) * 0.12 * wmask);
  float ndl = dot(Nw, s.L);
  float ndv = clamp(dot(Nw, s.V), 0.0, 1.0);

  // lighting: water is mostly its own colour; the sun lifts it, a teal sky fills the rest
  float key = smoothstep(-0.2, 0.5, ndl);
  vec3 light = mix(vec3(0.52, 0.72, 0.80), vec3(1.05, 1.0, 0.92) * uLightColor, key);
  col *= light;
  // crests: lighter, greener aqua rather than grey
  col = mix(col, col * 1.3 + vec3(0.06, 0.12, 0.11), crest * wmask * 0.8);
  col = mix(col, col * vec3(0.8, 0.9, 0.95), trough * wmask * 0.6);

  // sky reflection, kept low so the water colour stays saturated
  vec3 R = reflect(-s.V, Nw);
  vec3 sky = mix(vec3(0.72, 0.88, 0.92), vec3(0.38, 0.68, 0.86), smoothstep(0.0, 0.7, R.y));
  float fres = 0.02 + 0.4 * pow(1.0 - ndv, 5.0);
  col = mix(col, sky, fres);

  // broad soft sun sheen
  float sunR = max(dot(R, s.L), 0.0);
  col += vec3(1.0, 0.92, 0.78) * uLightColor * pow(sunR, 40.0) * 0.35;

  // glitter: sparse screen-space sparks in the sun path that twinkle on and off
  vec2 sp = screenPx() / 7.0;
  vec2 cell = floor(sp);
  vec3 gh = hash33(vec3(cell, 4.0));
  float blink = floor(uTime * 3.0 + gh.z * 7.0);
  float on = step(0.86, hash13(vec3(cell, blink)));
  vec2 off = sp - cell - (0.3 + 0.4 * gh.xy);
  float star = max(1.0 - length(off) * 3.2, 0.0);
  star = star * star + max(1.0 - abs(off.x) * 14.0, 0.0) * max(1.0 - abs(off.y) * 2.6, 0.0) * 0.5
                     + max(1.0 - abs(off.y) * 14.0, 0.0) * max(1.0 - abs(off.x) * 2.6, 0.0) * 0.5;
  float path = smoothstep(0.7, 0.96, sunR) * smoothstep(0.08, 0.3, d);
  col += vec3(1.0, 0.97, 0.88) * uLightColor * star * on * path * uGlitter * 1.4;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
