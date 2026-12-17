import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'palm-frond',
  name: 'Palm Frond',
  family: 'Island Outpost',
  tagline: 'Long pointed palm leaflets laid side by side, each folded along a pale midrib: dark at the base, yellow-green at the tip, a few tips dried brown, blazing lime when the sun is behind',
  concepts: ['object-axis stripe layout (parallel, or radial for a palm crown)', 'tapered leaflet masks with staggered tips', 'folded-leaflet normal bend', 'two-band cel with waxy glint', 'vein-blocked backlit transmission'],
  perf: 'Light: a handful of hashes and two value noises per pixel.',
  background: '#cde6e6',
  floor: { uBlades: 1.6, uLength: 3.0, uDry: 0.1, uGlow: 0 },
  params: {
    uLeaf: { type: 'color', value: '#2f7333', label: 'Leaf base' },
    uTip: { type: 'color', value: '#b9cc4a', label: 'Sunlit tip' },
    uBlades: { type: 'float', value: 5.0, min: 1, max: 14, step: 0.1, label: 'Leaflets per unit' },
    uLength: { type: 'float', value: 1.3, min: 0.3, max: 4, step: 0.05, label: 'Leaflet length' },
    uDry: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Dry brown tips' },
    uGlow: { type: 'float', value: 1.3, min: 0, max: 3, step: 0.05, label: 'Backlit glow' },
    uRadial: { type: 'float', value: 0, min: 0, max: 1, step: 1, label: 'Radial around Y (palm crown)' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#173a1f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uLeaf;
uniform vec3 uTip;
uniform float uBlades;
uniform float uLength;
uniform float uDry;
uniform float uGlow;
uniform float uRadial;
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

void main() {
  NPR s = facetSetup(uFacet);
  vec3 p = vObjPos;

  // layout: across = which leaflet, along = base -> tip
  float across, along, aaA;
  vec3 acrossDir;
  if (uRadial > 0.5) {
    float a = atan(p.z, p.x);
    float r = length(p.xz);
    across = a * uBlades;                       // leaflets fan out from the crown
    along = r;
    acrossDir = vec3(-sin(a), 0.0, cos(a));
    aaA = length(vec2(length(dFdx(p.xz)), length(dFdy(p.xz)))) * uBlades / max(r, 1e-3);
  } else {
    vec2 ax = vec2(0.8, -0.6);
    across = dot(p.xz, ax) * uBlades;
    along = -p.y;                               // tips hang downward
    acrossDir = vec3(ax.x, 0.0, ax.y);
    aaA = fwidth(across);
  }
  aaA = min(aaA, 0.3) + 1e-4;

  float bi = floor(across);
  float t = fract(across) - 0.5;                // -0.5..0.5 across the leaflet
  float hb = hash13(vec3(bi, 1.3, 7.7));
  float sAl = along / uLength + hb * 0.83;
  float seg = floor(sAl);
  float sl = fract(sAl);                        // 0 at the base, 1 at the tip
  float hs = hash13(vec3(bi, seg, 2.9));

  // leaflet shape: full width along most of its length, drawn to a point at the tip
  float hw = 0.47 * (1.0 - 0.94 * smoothstep(0.5, 1.0, sl));
  float leaf = 1.0 - smoothstep(hw - aaA, hw + aaA, abs(t));
  float midrib = (1.0 - smoothstep(0.035 - aaA, 0.035 + aaA, abs(t))) * leaf * (1.0 - sl * 0.7);

  // folded along the midrib: one half faces the sun more than the other
  vec3 aw = normalize(mat3(modelMatrix) * acrossDir);
  vec3 Nf = normalize(s.N + aw * sign(t) * 0.45 * leaf);
  float ndl = dot(Nf, s.L);

  // colour along the leaflet; a few tips dried brown
  vec3 base = mix(uLeaf, uTip, pow(sl, 1.4) * (0.75 + 0.25 * hs));
  base *= 0.9 + 0.2 * hb;
  float dryEdge = 0.72 - 0.2 * hs + (vnoise(vec3(t * 9.0, sAl * 6.0, bi)) - 0.5) * 0.12;
  float dry = step(hs, uDry) * smoothstep(dryEdge - 0.02, dryEdge + 0.02, sl);
  base = mix(base, vec3(0.42, 0.25, 0.09), dry);
  base = mix(base, mix(uTip, vec3(0.9, 0.88, 0.6), 0.4), midrib * 0.75 * (1.0 - dry));

  // two cel bands: warm sun, cool teal shade
  float lit = smoothstep(-0.04, 0.04, ndl - 0.05);
  vec3 shade = base * vec3(0.36, 0.5, 0.56);
  vec3 sun = base * vec3(1.1, 1.02, 0.82) * uLightColor;
  vec3 col = mix(shade, sun, lit);
  // waxy glint, stepped
  float gl = smoothstep(0.86, 0.9, dot(Nf, s.H)) * lit * leaf * (1.0 - dry);
  col += vec3(0.55, 0.55, 0.35) * gl * 0.5 * uLightColor;

  // the dark layer beneath, seen between leaflets
  vec3 under = uLeaf * vec3(0.22, 0.32, 0.32);
  col = mix(under, col, leaf);

  // backlight: thin blades glow lime, midrib and gaps stay dark
  float tr = pow(clamp(dot(s.V, -s.L), 0.0, 1.0), 2.0) * clamp(0.6 - s.ndl * 0.6, 0.0, 1.0);
  float trans = tr * uGlow * leaf * (1.0 - midrib * 0.85) * (1.0 - dry * 0.6);
  vec3 glowCol = mix(uTip, vec3(0.6, 0.85, 0.1), 0.5) * uLightColor;
  col = mix(col, glowCol * (0.75 + 0.45 * sl), clamp(trans, 0.0, 0.85));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
