import { NPR_HEAD, NOISE } from './common.js';

export default {
id: 'veined-marble',
  name: 'Veined Marble',
  family: 'Heightened materials',
  tagline: 'Polished Carrara: soft grey veins branching at every scale, crisp at the top and clouding away in layers deep under a glassy polish',
  concepts: ['four vein layers by refracted parallax', 'per-layer blur and colour shift with depth', 'branching vein networks from warped noise zero-crossings', 'constant-width veins from screen derivatives', 'Fresnel clear-coat mirror of a studio', 'wrap lighting and thin-edge translucency'],
  perf: 'Moderate: four vein layers of three value noises each, one studio lookup.',
  background: '#3a3836',
  floor: { uScale: 0.65, uDepth: 1.2, uPolish: 0.9, uBase: '#e0dbd3' },
  params: {
    uBase: { type: 'color', value: '#eeebe6', label: 'Stone' },
    uVein: { type: 'color', value: '#6c7079', label: 'Vein' },
    uDeep: { type: 'color', value: '#a7a9ad', label: 'Deep vein' },
    uScale: { type: 'float', value: 1.7, min: 0.3, max: 5, step: 0.01, label: 'Vein scale' },
    uDepth: { type: 'float', value: 1.5, min: 0, max: 3, step: 0.01, label: 'Depth exaggeration' },
    uWidth: { type: 'float', value: 0.045, min: 0.01, max: 0.15, step: 0.005, label: 'Vein width' },
    uPolish: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Polish' },
    uOutlineColor: { type: 'color', value: '#3a3836', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBase;
uniform vec3 uVein;
uniform vec3 uDeep;
uniform float uScale;
uniform float uDepth;
uniform float uWidth;
uniform float uPolish;

const vec3 ST_TOP = vec3(0.24, 0.25, 0.28);
const vec3 ST_HOR = vec3(0.55, 0.54, 0.52);
const vec3 ST_WIN = vec3(1.05, 1.03, 0.98);
const vec3 ST_BOX = vec3(1.25, 1.21, 1.12);
const vec3 ST_GA = vec3(0.14, 0.13, 0.12);
const vec3 ST_GB = vec3(0.30, 0.29, 0.27);

uniform mat4 modelMatrix; // three.js sets this for every program

// Object-space frame: the relief is mapped on vObjPos, so view and light go to object space too
// (exact for rotation and uniform scale).
struct OS { vec3 P; vec3 N; vec3 V; vec3 L; vec3 Nw; vec3 Vw; vec3 Lw; };
OS osSetup() {
  OS o;
  mat3 mi = transpose(mat3(modelMatrix));
  o.Nw = normalize(vWorldNormal);
  o.N = normalize(vObjNormal);
  if (!gl_FrontFacing) { o.N = -o.N; o.Nw = -o.Nw; }
  o.Vw = normalize(cameraPosition - vWorldPos);
  o.Lw = normalize(uLightPos - vWorldPos);
  o.V = normalize(mi * o.Vw);
  o.L = normalize(mi * o.Lw);
  o.P = vObjPos;
  return o;
}
vec3 objToWorld(vec3 d) { return normalize(mat3(modelMatrix) * d); }
vec3 worldToObj(vec3 d) { return normalize(transpose(mat3(modelMatrix)) * d); }
float schlick(float ndv, float f0) { return f0 + (1.0 - f0) * pow(1.0 - clamp(ndv, 0.0, 1.0), 5.0); }

// Studio surroundings in world space: sky gradient, a ring of tall mullioned windows on the
// horizon, an overhead softbox and a tiled ground below. blur widens every edge (0 = sharp).
vec3 studio(vec3 ro, vec3 d, float blur) {
  float b = 0.004 + blur;
  vec3 col = mix(ST_HOR, ST_TOP, smoothstep(0.0, 0.8, d.y));
  float az = atan(d.z, d.x) * 1.9099 + 0.25;  // 12 bays
  float fa = abs(fract(az) - 0.5);
  float wa = b * 1.9099 / max(length(d.xz), 0.1);
  float pa = 1.0 - smoothstep(0.36 - wa, 0.36 + wa, fa);
  float pv = smoothstep(0.03 - b, 0.03 + b, d.y) * (1.0 - smoothstep(0.42 - b, 0.42 + b, d.y));
  float tr = 1.0 - smoothstep(0.012 - b, 0.012 + b, abs(d.y - 0.24));
  float win = pa * pv * (1.0 - tr);
  col = mix(col, ST_WIN * (0.8 + 0.35 * smoothstep(0.03, 0.42, d.y)), win);
  if (d.y > 0.05) {
    float t = (6.0 - ro.y) / d.y;
    vec2 g = ro.xz + d.xz * t;
    vec2 q = abs(g - vec2(-0.5, 0.3)) - vec2(2.6, 1.3);
    float w = b * t + 0.02;
    col = mix(col, ST_BOX, 1.0 - smoothstep(-w, w, max(q.x, q.y)));
  }
  if (d.y < 0.0) {
    float t = (-0.6 - ro.y) / min(d.y, -1e-3);
    vec2 g = ro.xz + d.xz * t;
    float w = b * t * 3.0 + 0.02;
    float cx = smoothstep(-w, w, sin(g.x * 2.2));
    float cz = smoothstep(-w, w, sin(g.y * 2.2));
    vec3 gc = mix(ST_GA, ST_GB, cx * cz + (1.0 - cx) * (1.0 - cz));
    vec2 lp = g - uLightPos.xz;
    gc *= 0.6 + 0.8 * exp(-dot(lp, lp) * 0.05);
    col = mix(ST_HOR * 0.8, gc, exp(-t * 0.04) * smoothstep(0.0, -0.08, d.y));
  }
  return col;
}
vec3 studioAmb(vec3 n) {
  return mix(mix(ST_GA, ST_GB, 0.5) * 0.8, mix(ST_HOR, ST_TOP, 0.4) * 1.1, n.y * 0.5 + 0.5);
}

// distance (object units) to the zero set of f, from its screen-space rate of change: veins keep
// their width even where the vein sheet lies nearly flat in the surface
float zeroDist(float f) {
  float px = length(fwidth(vObjPos)) * 0.577 + 1e-6;
  return abs(f) / max(fwidth(f) / px, 0.4);
}

const mat3 VROT = mat3(0.64, 0.6, -0.48, -0.6, 0.78, 0.18, 0.48, 0.18, 0.86);
// one layer of veins: x = line strength, y = cloudy halo around the main veins
vec2 veinLayer(vec3 p, float blur) {
  vec3 q = p * uScale;
  float w = vnoise(q * 0.8 + 3.1);
  vec3 qw = VROT * (q + vec3(1.7, 1.2, -1.4) * w);
  // stretched noise: its zero set runs as long streams along the stretch, not cells
  float n1 = vnoise(qw * vec3(0.35, 1.1, 1.1)) - 0.5;          // main veins
  float n2 = vnoise(qw * vec3(1.0, 3.0, 3.0) + 7.0) - 0.5;     // branches
  float d1 = zeroDist(n1), d2 = zeroDist(n2);
  float wd = uWidth / uScale * (0.35 + 1.3 * w * w);   // veins pinch and swell
  float main = 1.0 - smoothstep(0.0, wd * (1.0 + 1.2 * blur), d1);
  main *= 0.55 + 0.45 * smoothstep(0.2, 0.7, w);   // veins swell and fade along their length
  float halo = exp(-d1 / (wd * (3.0 + 5.0 * blur)));
  // fine branches cluster around the main veins, a few stray
  float near = smoothstep(0.11, 0.01, abs(n1));
  float fine = (1.0 - smoothstep(0.0, uWidth / uScale * 0.35 * (1.0 + blur), d2)) * near;
  return vec2(max(main, fine * 0.8), halo * (0.4 + 0.6 * w));
}

void main() {
  OS o = osSetup();
  vec3 V = o.Vw, L = o.Lw, I = -V;
  vec3 N = o.Nw;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float ndl = dot(N, L);

  // refracted ray into the stone (object space): each layer sits further along it
  vec3 r = refract(-o.V, o.N, 1.0 / 1.55);
  float cosr = max(-dot(r, o.N), 0.3);
  vec3 cp = o.P * uScale + r * 0.25 * uDepth;
  float cloud = vnoise(cp * 1.2 + 9.0) * 0.6 + vnoise(cp * 3.1 + 2.0) * 0.4;
  vec3 col = mix(uBase, mix(uBase, uDeep, 0.35), smoothstep(0.45, 0.85, cloud));

  for (int i = 3; i >= 0; i--) {
    float fi = float(i);
    float d = (0.016 * fi + 0.012 * fi * fi) * uDepth;
    vec2 v = veinLayer(o.P + r * d / cosr + fi * 0.37, fi);
    // deeper: softer, paler, a little cooler, seen through more stone
    vec3 vc = mix(uVein, uDeep, fi / 3.0);
    float a = mix(0.85, 0.4, fi / 3.0);
    col = mix(col, mix(col, vc, 0.5), v.y * 0.35);
    col = mix(col, vc, v.x * a);
  }

  // translucent stone: soft wrap light, never plaster-flat, warm glow at thin edges from behind
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  vec3 diff = studioAmb(N) * 0.45 + uLightColor * (0.2 + 0.62 * wrap);
  float back = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0) * (0.3 + 0.7 * pow(1.0 - ndv, 1.5));
  col = col * diff + uBase * vec3(1.0, 0.88, 0.75) * back * 0.4 * uLightColor;

  // glassy polish: a clear-coat mirror of the studio over the stone
  float F = clamp((0.06 + 0.94 * pow(1.0 - ndv, 5.0)) * uPolish, 0.0, 1.0);
  vec3 refl = studio(vWorldPos, reflect(I, N), 0.0);
  col = mix(col, refl, F);
  vec3 Hh = normalize(L + V);
  float ndh = max(dot(N, Hh), 0.0);
  col += uLightColor * uPolish * (pow(ndh, 1500.0) * 1.5 + pow(ndh, 90.0) * 0.07);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
