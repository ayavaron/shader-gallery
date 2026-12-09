import { NPR_HEAD, NOISE } from './common.js';

export default {
id: 'crown-glass',
  name: 'Crown Glass',
  family: 'Heightened materials',
  tagline: 'Old hand-blown window glass: wavy, streaked with ream lines, full of tiny seeds at every depth, faintly lilac',
  concepts: ['wavy surface height bending refraction and reflection', 'ream-line striations', 'ray-traced seed bubbles at three depths (parallax)', 'local-sphere thick-glass refraction', 'Beer-law tint by path length', 'Fresnel'],
  perf: 'Moderate: four height samples for the normal, three bubble cells.',
  background: '#3d3a46',
  floor: { uScale: 0.5, uDensity: 0.3, uDepth: 1.0 },
  params: {
    uTint: { type: 'color', value: '#d9cbee', label: 'Tint (try amber #e6c58a)' },
    uDensity: { type: 'float', value: 0.45, min: 0, max: 3, step: 0.01, label: 'Tint density' },
    uScale: { type: 'float', value: 1.2, min: 0.3, max: 4, step: 0.01, label: 'Pattern scale' },
    uDepth: { type: 'float', value: 1.5, min: 0.3, max: 3, step: 0.01, label: 'Depth exaggeration' },
    uWave: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Waviness' },
    uReams: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Ream lines' },
    uSeeds: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Seeds' },
    uOutlineColor: { type: 'color', value: '#2c2238', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uTint;
uniform float uDensity;
uniform float uScale;
uniform float uDepth;
uniform float uWave;
uniform float uReams;
uniform float uSeeds;

const vec3 ST_TOP = vec3(0.22, 0.23, 0.31);
const vec3 ST_HOR = vec3(0.50, 0.55, 0.58);
const vec3 ST_WIN = vec3(1.05, 1.06, 1.02);
const vec3 ST_BOX = vec3(1.25, 1.22, 1.15);
const vec3 ST_GA = vec3(0.15, 0.16, 0.17);
const vec3 ST_GB = vec3(0.32, 0.33, 0.33);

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

// Thick glass: refract in, cross a local sphere of radius R (world units) under the surface,
// refract out on the far side. Total internal reflection falls back to a mirror bounce.
struct GlassRay { vec3 r1; vec3 e; vec3 eN; vec3 d; float path; };
GlassRay glassThrough(vec3 P, vec3 N, vec3 I, float eta, float R) {
  GlassRay g;
  g.r1 = refract(I, N, 1.0 / eta);
  float t1 = 2.0 * R * max(-dot(g.r1, N), 0.05);
  vec3 c = P - N * R;
  g.e = P + g.r1 * t1;
  g.eN = normalize(g.e - c);
  g.d = refract(g.r1, -g.eN, eta);
  if (dot(g.d, g.d) < 1e-4) g.d = reflect(g.r1, -g.eN);
  g.path = t1;
  return g;
}

// surface height: slow waves plus narrow ream ridges streaming around the form
float crownH(vec3 p) {
  vec3 q = p * uScale;
  float w = vnoise(q * 1.6) * 0.65 + vnoise(q * 3.7 + 7.0) * 0.35;
  float u = q.y * 11.0 + w * 6.0 + q.x * 1.3;
  float s = sin(u);
  float ream = exp(-s * s * 10.0) * (0.4 + 0.6 * vnoise(q * vec3(5.0, 0.7, 5.0) + 3.0));
  return w * uWave + ream * 0.35 * uReams;
}

// one seed (bubble) cell crossed by the ray: returns coverage, x = 0 centre .. 1 rim
float seed(vec3 P, vec3 r, float dep, float cells, float k, out float x) {
  vec3 o = P * cells + k * 17.3;
  vec3 c = floor(o + r * dep * cells);
  vec3 h = hash33(c + k);
  vec3 ctr = c + 0.3 + 0.4 * hash33(c * 1.7 + k + 3.1);
  float rad = 0.07 + 0.12 * h.y * h.y;
  // seeds are drawn out along the reams: squash space vertically so they look stretched sideways
  vec3 S = vec3(1.0, 2.3, 1.0);
  vec3 dc = (ctr - o) * S;
  vec3 rs = normalize(r * S);
  float tc = dot(dc, rs);
  x = length(dc - rs * tc) / rad;
  float aa = fwidth(x) + 0.02;
  float m = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, x);
  return m * step(h.x, uSeeds) * step(0.0, tc);
}

void main() {
  OS o = osSetup();
  vec3 V = o.Vw, L = o.Lw, I = -V;

  // wavy normal from the height field (object space, then world)
  float e = 0.004;
  float h0 = crownH(o.P);
  vec3 g = (vec3(crownH(o.P + vec3(e, 0.0, 0.0)), crownH(o.P + vec3(0.0, e, 0.0)), crownH(o.P + vec3(0.0, 0.0, e))) - h0) / e;
  g -= o.N * dot(g, o.N);
  vec3 nb = normalize(o.N - g * 0.012 * uDepth);
  vec3 N = objToWorld(nb);
  float ndv = clamp(dot(N, V), 0.0, 1.0);

  GlassRay gr = glassThrough(vWorldPos, N, I, 1.5, 0.75);
  float rim = pow(1.0 - ndv, 1.8);
  float path = (gr.path + rim * 2.0) * uDepth;
  vec3 absorb = -log(clamp(uTint, 0.02, 1.0)) * uDensity;
  vec3 tr = exp(-absorb * path);
  vec3 col = studio(gr.e, gr.d, 0.0) * tr;

  // seeds at three depths along the refracted ray: true parallax under the surface
  vec3 ro = worldToObj(gr.r1);
  float cells = uScale * 7.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float x;
    float m = seed(o.P, ro, (0.03 + 0.09 * fi * fi + 0.04 * fi) * uDepth, cells, fi, x);
    float ring = smoothstep(0.45, 0.95, x);
    float fade = 1.0 - 0.25 * fi;
    vec3 inside = col * 1.25 + vec3(0.07) * tr;
    col = mix(col, mix(inside, col * 0.25, ring), m * fade);
  }

  float F = schlick(ndv, 0.05);
  vec3 refl = studio(vWorldPos, reflect(I, N), 0.0);
  col = col * (1.0 - F) + refl * F;

  vec3 Hh = normalize(L + V);
  float ndh = max(dot(N, Hh), 0.0);
  col += uLightColor * (pow(ndh, 700.0) * 2.0 + pow(ndh, 90.0) * 0.1);
  col += uLightColor * pow(max(dot(gr.d, normalize(uLightPos - gr.e)), 0.0), 160.0) * 1.2 * tr;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
