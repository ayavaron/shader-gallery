import { NPR_HEAD, NOISE } from './common.js';

export default {
id: 'brushed-aluminium',
  name: 'Brushed Aluminium',
  family: 'Heightened materials',
  tagline: 'Brushed aluminium plate: a highlight smeared across the grain, fly-cut arcs from the mill, and deep dents that bend the reflections',
  concepts: ['anisotropic Ward highlight along the brushing', 'anisotropic blurred studio reflection', 'parallax occlusion of dents', 'self-shadowing toward the light', 'cavity occlusion from the height', 'machining-arc grooves'],
  perf: 'Moderate: up to 20 march steps, 8 shadow steps, five studio lookups.',
  background: '#33373c',
  floor: { uScale: 0.6, uDents: 0.12, uDepth: 0.8, uArcs: 0.2 },
  params: {
    uMetal: { type: 'color', value: '#c8ccd2', label: 'Metal' },
    uScale: { type: 'float', value: 2.0, min: 0.5, max: 6, step: 0.01, label: 'Pattern scale' },
    uDepth: { type: 'float', value: 1.5, min: 0, max: 3, step: 0.01, label: 'Depth exaggeration' },
    uDents: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Dents' },
    uArcs: { type: 'float', value: 0.45, min: 0, max: 1.5, step: 0.01, label: 'Machining marks' },
    uAniso: { type: 'float', value: 1.0, min: 0.2, max: 2, step: 0.01, label: 'Brushing' },
    uOutlineColor: { type: 'color', value: '#22262b', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uMetal;
uniform float uScale;
uniform float uDepth;
uniform float uDents;
uniform float uArcs;
uniform float uAniso;

const vec3 ST_TOP = vec3(0.20, 0.25, 0.31);
const vec3 ST_HOR = vec3(0.50, 0.55, 0.58);
const vec3 ST_WIN = vec3(1.15, 1.16, 1.12);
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

vec3 gN;
// one dent per lattice cell (some cells empty); measured across the surface so every dent shows
// full size; compact, so cells never clip
float dentCell(vec3 q, float seed) {
  vec3 c = floor(q);
  vec3 h = hash33(c + seed);
  vec3 ctr = c + 0.4 + 0.2 * hash33(c * 1.31 + seed + 5.0);
  float r = 0.22 + 0.17 * h.y;
  vec3 dq = q - ctr;
  float d = length(dq - gN * dot(dq, gN)) / r;
  float k = 1.0 - smoothstep(0.0, 1.0, d);
  return k * k * step(h.x, uDents) * (0.5 + 0.5 * h.z);
}
float dents(vec3 p) {
  return max(dentCell(p * uScale * 0.9, 0.0), 0.6 * dentCell(p * uScale * 2.1 + 3.3, 7.0));
}
// fly-cutter passes along x: each pass leaves concentric arcs
float arcs(vec3 p) {
  float pw = 0.75 / uScale;
  float k = floor(p.x / pw + 0.5);
  vec2 c = vec2(k * pw, -1.3 / uScale);
  float rr = length(vec2(p.x - c.x, p.y + p.z * 0.35 - c.y));
  float ph = rr * uScale * 30.0;
  float s = sin(ph);
  return s * s * (1.0 - smoothstep(0.4, 1.2, fwidth(ph)));
}
float Hm(vec3 p) { return 1.0 - dents(p); }
float H(vec3 p) { return 1.0 - dents(p) - 0.025 * uArcs * arcs(p); }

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
  gN = o.N;
  float depth = 0.045 * uDepth / max(uScale / 2.0, 0.3);
  float rd;
  vec3 ph = reliefMarch(o.P, o.N, o.V, depth, rd);
  float h;
  vec3 nb = reliefNormal(ph, o.N, depth, 0.0015, h);
  float sh = reliefShadow(ph, rd, o.N, o.L, depth);

  vec3 N = objToWorld(nb);
  vec3 V = o.Vw, L = o.Lw;
  // brushing runs along object x, laid into the (bent) surface
  vec3 To = vec3(1.0, 0.0, 0.0) - nb * nb.x + vec3(0.0, 0.0, 1e-3);
  vec3 T = objToWorld(normalize(To));
  vec3 B = normalize(cross(N, T));
  T = cross(B, N);
  float ndv = max(dot(N, V), 1e-3);
  float ndl = dot(N, L);

  // brush streaks: long along the grain, tight across it
  vec3 sp = ph * uScale;
  float streak = vnoise(vec3(sp.x * 1.5, sp.y * 70.0, sp.z * 70.0)) * 0.6
               + vnoise(vec3(sp.x * 4.0, sp.y * 190.0, sp.z * 190.0)) * 0.4;

  // studio smeared across the grain
  vec3 env = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float t = (float(i) - 2.0) / 2.0;
    vec3 Ni = normalize(N + B * (t * 0.2 + (streak - 0.5) * 0.08) * uAniso);
    env += studio(vWorldPos, reflect(-V, Ni), 0.09);
  }
  env /= 5.0;
  vec3 F = uMetal + (1.0 - uMetal) * pow(1.0 - ndv, 5.0);
  float ao = mix(0.7, 1.0, smoothstep(0.0, 0.85, h)) * mix(1.0, 0.9, uArcs * arcs(ph));
  vec3 col = env * F * ao * (0.8 + 0.35 * streak);

  // Ward anisotropic highlight: tight along the grain, wide across it
  vec3 Hh = normalize(L + V);
  float ax = 0.05, ay = 0.22 * uAniso;
  float ht = dot(Hh, T) / ax, hbv = dot(Hh, B) / ay, hn = max(dot(Hh, N), 1e-3);
  float ward = exp(-(ht * ht + hbv * hbv) / (hn * hn)) / (12.566 * ax * ay * sqrt(max(ndl, 1e-3) * ndv));
  col += uLightColor * F * ward * max(ndl, 0.0) * sh * 0.3 * (0.75 + 0.5 * streak);
  col += uMetal * uLightColor * max(ndl, 0.0) * sh * 0.06;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
