import { NPR_HEAD, NOISE } from './common.js';

export default {
id: 'frosted-glass',
  name: 'Frosted Glass',
  family: 'Heightened materials',
  tagline: 'Sandblasted glass with interlocking rings and medallions cut deep and polished clear, the world sharp only inside the cuts',
  concepts: ['parallax occlusion of cut channels', 'self-shadowing toward the light', 'cavity darkening', 'blurred vs sharp refraction (frost vs polish)', 'Beer-law tint', 'Fresnel and wall glints'],
  perf: 'Moderate: up to 20 march steps, 8 shadow steps, cheap height.',
  background: '#3b4650',
  floor: { uScale: 0.7, uDepth: 1.0, uFrostAmt: 0.5 },
  params: {
    uFrost: { type: 'color', value: '#dce6ea', label: 'Frost' },
    uTint: { type: 'color', value: '#b9d9d6', label: 'Glass tint' },
    uScale: { type: 'float', value: 2.2, min: 0.5, max: 6, step: 0.01, label: 'Pattern scale' },
    uDepth: { type: 'float', value: 1.5, min: 0.3, max: 3, step: 0.01, label: 'Depth exaggeration' },
    uCut: { type: 'float', value: 1.0, min: 0.4, max: 2.2, step: 0.01, label: 'Cut width' },
    uFrostAmt: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Frost opacity' },
    uOutlineColor: { type: 'color', value: '#2a3a44', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uFrost;
uniform vec3 uTint;
uniform float uScale;
uniform float uDepth;
uniform float uCut;
uniform float uFrostAmt;

const vec3 ST_TOP = vec3(0.20, 0.25, 0.31);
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

// rounded (olive) cut profile: 1 at the bottom of the channel, 0 at its lip
float cutBand(float d, float r, float hw) {
  float x = clamp(abs(d - r) / hw, 0.0, 1.0);
  return 1.0 - x * x;
}
// rings and medallions around two interleaved 3D lattices, so the pattern wraps any shape
float cutMask(vec3 p) {
  vec3 q = p * uScale + vec3(0.5, 0.27, 0.13);
  float d1 = length(fract(q) - 0.5);
  float d2 = length(fract(q + 0.5) - 0.5);
  float hw = 0.04 * uCut;
  float m = cutBand(d1, 0.40, hw);
  m = max(m, cutBand(d1, 0.25, hw * 0.75));
  m = max(m, cutBand(d1, 0.0, hw * 1.7));
  m = max(m, cutBand(d2, 0.31, hw * 0.65));
  return m;
}
float Hm(vec3 p) { return 1.0 - cutMask(p); }
float H(vec3 p) { return 1.0 - cutMask(p); }

// Parallax occlusion: march the height field below the surface along the view ray.
// Height 1 = surface, 0 = full depth. Returns the hit point; rd = hit depth (0..1).
#ifndef RELIEF_STEPS
#define RELIEF_STEPS 20
#endif
vec3 reliefMarch(vec3 P, vec3 N, vec3 V, float depth, out float rd) {
  float ndv = max(dot(N, V), 0.22);
  vec3 lat = -(V - N * dot(N, V)) / ndv * depth;
  float n = floor(mix(float(RELIEF_STEPS), 10.0, ndv));
  float stp = 1.0 / n;
  float r0 = 0.0, s0 = 1.0 - Hm(P);
  float r1 = 0.0, s1 = s0;
  for (int i = 0; i < RELIEF_STEPS; i++) {
    if (r1 >= s1) break;
    r0 = r1; s0 = s1;
    r1 += stp;
    s1 = 1.0 - Hm(P + lat * r1);
  }
  float a = s0 - r0, b = r1 - s1;
  rd = mix(r0, r1, clamp(a / max(a + b, 1e-5), 0.0, 1.0));
  return P + lat * rd;
}
// Self-shadow: from the hit point, walk up toward the light and see if the relief blocks it.
float reliefShadow(vec3 Ph, float rd, vec3 N, vec3 L, float depth) {
  float ndl = dot(N, L);
  if (ndl <= 0.0 || rd < 1e-3) return 1.0;
  vec3 lat = (L - N * ndl) / max(ndl, 0.15) * depth;
  float sh = 1.0;
  for (int i = 1; i <= 8; i++) {
    float f = float(i) / 8.0;
    float r = rd * (1.0 - f);
    float s = 1.0 - Hm(Ph + lat * (rd * f));
    sh = min(sh, clamp(1.0 + (s - r) * 14.0, 0.0, 1.0));
  }
  return sh;
}
// Normal from the full height field (central-ish differences, tangential part only).
vec3 reliefNormal(vec3 p, vec3 N, float depth, float e, out float h0) {
  h0 = H(p);
  vec3 g = (vec3(H(p + vec3(e, 0.0, 0.0)), H(p + vec3(0.0, e, 0.0)), H(p + vec3(0.0, 0.0, e))) - h0) / e;
  g -= N * dot(g, N);
  return normalize(N - g * depth);
}

void main() {
  OS o = osSetup();
  float depth = 0.028 * uDepth / max(uScale / 2.2, 0.3);
  float rd;
  vec3 ph = reliefMarch(o.P, o.N, o.V, depth, rd);
  float h;
  vec3 nb = reliefNormal(ph, o.N, depth, 0.0015, h);
  float sh = reliefShadow(ph, rd, o.N, o.L, depth);
  vec3 N = objToWorld(nb);
  vec3 V = o.Vw, L = o.Lw, I = -V;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float ndl = dot(N, L);
  float cut = smoothstep(0.0, 0.06, 1.0 - h);   // 1 inside a polished cut
  vec3 absorb = -log(clamp(uTint, 0.02, 1.0));

  // polished cut: sharp refraction through the bent channel floor
  GlassRay g = glassThrough(vWorldPos, N, I, 1.5, 0.8);
  vec3 clear = studio(g.e, g.d, 0.0) * exp(-absorb * g.path * uDepth);
  // the walls and floor sit in the frost's shadow and darken toward the corners
  float cav = mix(0.55, 1.0, smoothstep(0.0, 0.9, 1.0 - rd));
  clear *= mix(0.62, 1.0, sh) * cav;

  // frosted field: the far side seen blurred, plus light scattered in the ground surface
  GlassRay gf = glassThrough(vWorldPos, o.Nw, I, 1.5, 0.8);
  vec3 blurred = studio(gf.e, gf.d, 0.32) * exp(-absorb * gf.path * uDepth);
  float wrap = clamp(dot(o.Nw, L) * 0.5 + 0.5, 0.0, 1.0);
  float back = pow(clamp(dot(V, -L), 0.0, 1.0), 2.0);
  float grain = vnoise(o.P * 420.0) * 0.5 + vnoise(o.P * 170.0) * 0.5;
  vec3 milk = uFrost * (studioAmb(o.Nw) * 0.75 + uLightColor * (0.42 * wrap + 0.5 * back));
  milk *= 0.93 + 0.1 * grain;
  vec3 frost = mix(blurred, milk, uFrostAmt);

  vec3 col = mix(frost, clear, cut);

  float F = schlick(ndv, 0.045);
  vec3 refl = studio(vWorldPos, reflect(I, N), 0.0);
  col += refl * F * mix(0.25, 1.0, cut);

  // crisp glints on the polished walls of the cuts
  vec3 Hh = normalize(L + V);
  float ndh = max(dot(N, Hh), 0.0);
  float wall = 1.0 - abs(dot(nb, o.N));
  col += uLightColor * cut * (pow(ndh, 400.0) * 2.0 + wall * max(ndl, 0.0) * 0.35 * sh);
  col += uLightColor * (1.0 - cut) * pow(max(dot(o.Nw, Hh), 0.0), 30.0) * 0.08;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
