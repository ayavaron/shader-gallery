import { NPR_HEAD, NOISE } from './common.js';

export default {
id: 'rusted-corrugated',
  name: 'Rusted Corrugated',
  family: 'Heightened materials',
  tagline: 'Corrugated steel sheet with deep ribs, old teal paint flaking off in curled patches, and rust blooming and running beneath',
  concepts: ['parallax occlusion of the corrugations', 'self-shadowing toward the light', 'cavity occlusion and bent-normal ambient', 'raised paint layer with flaked edges', 'rust blooms and run streaks'],
  perf: 'Moderate: up to 20 march steps (two noise each), 8 shadow steps.',
  background: '#3a3430',
  floor: { uScale: 0.6, uDepth: 1.0, uFlake: 0.6, uRust: '#6a3a22', uPaint: '#3d5752', uStreaks: 0.3 },
  params: {
    uPaint: { type: 'color', value: '#4d6b65', label: 'Paint' },
    uRust: { type: 'color', value: '#86411f', label: 'Rust' },
    uScale: { type: 'float', value: 1.3, min: 0.4, max: 4, step: 0.01, label: 'Rib scale' },
    uDepth: { type: 'float', value: 1.5, min: 0.2, max: 3, step: 0.01, label: 'Depth exaggeration' },
    uFlake: { type: 'float', value: 0.48, min: 0.2, max: 0.8, step: 0.01, label: 'Paint loss' },
    uStreaks: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Rust runs' },
    uOutlineColor: { type: 'color', value: '#2a1e18', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaint;
uniform vec3 uRust;
uniform float uScale;
uniform float uDepth;
uniform float uFlake;
uniform float uStreaks;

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

#define RELIEF_STEPS 16
const mat3 PROT = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.8, 0.6);
float gRibFade;  // ribs flatten where they get finer than a few pixels
float ribs(vec3 p) { return 0.5 + 0.5 * gRibFade * sin(p.y * uScale * 37.7); }   // ~6 ribs per unit at scale 1
float paintN(vec3 p) {
  vec3 q = PROT * p * uScale;
  return vnoise(q * 3.2) * 0.62 + vnoise(q * 9.0 + 3.0) * 0.38;
}
float paintOn(float n) { return smoothstep(uFlake - 0.012, uFlake + 0.012, n); }
// the march and shadow follow the ribs only (the paint step is left to the normal): cheap
float Hm(vec3 p) { return 0.8 * ribs(p) + 0.06; }
float H(vec3 p) {
  float pn = paintN(p);
  float on = paintOn(pn);
  float bloom = vnoise(p * uScale * 38.0);
  return 0.8 * ribs(p) + 0.12 * on + 0.08 * (1.0 - on) * bloom * bloom;
}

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
  gRibFade = 1.0 - smoothstep(0.25, 0.6, fwidth(vObjPos.y * uScale * 6.0));
  float depth = 0.05 * uDepth / max(uScale / 1.3, 0.3);
  float rd;
  vec3 ph = reliefMarch(o.P, o.N, o.V, depth, rd);
  float h;
  vec3 nb = reliefNormal(ph, o.N, depth, 0.002, h);
  float sh = reliefShadow(ph, rd, o.N, o.L, depth);
  vec3 N = objToWorld(nb);
  vec3 V = o.Vw, L = o.Lw;
  float ndl = dot(N, L);

  vec3 q = ph * uScale;
  float pn = paintN(ph);
  float on = paintOn(pn);
  float rib = ribs(ph);
  // curled flake edge: a pale band of primer just outside the paint
  float edge = smoothstep(uFlake - 0.035, uFlake - 0.01, pn) * (1.0 - on);
  // rust: orange blooms, dark scale in the troughs, runs streaking down the sheet
  float bloom = vnoise(q * 6.0 + 11.0);
  float fine = vnoise(q * 38.0);
  vec3 rust = mix(uRust * vec3(0.38, 0.3, 0.26), uRust, smoothstep(0.3, 0.8, bloom * 0.7 + fine * 0.3));
  rust = mix(rust, uRust * vec3(1.25, 1.05, 0.75), smoothstep(0.62, 0.85, fine * bloom + 0.3));
  rust *= 0.7 + 0.45 * rib;
  float run = vnoise(vec3(q.x * 26.0, q.y * 1.6, q.z * 26.0)) * vnoise(vec3(q.x * 7.0, q.y * 0.8, q.z * 7.0) + 4.0);
  vec3 paint = uPaint * (0.9 + 0.2 * vnoise(q * 14.0));
  paint = mix(paint, mix(paint, vec3(0.7, 0.74, 0.7), 0.3), smoothstep(0.55, 0.9, vnoise(q * 2.0 + 20.0)));  // chalky fade
  paint = mix(paint, uRust * 0.75, smoothstep(0.2, 0.55, run) * uStreaks * 0.75);
  vec3 alb = mix(rust, paint, on);
  alb = mix(alb, vec3(0.62, 0.58, 0.5), edge * 0.7);

  // occlusion from the height: troughs are dark, and the ambient comes from the open direction
  float ao = mix(0.28, 1.0, smoothstep(0.0, 0.9, h));
  vec3 bent = normalize(mix(o.N, nb, 0.5 + 0.5 * ao));
  vec3 amb = studioAmb(objToWorld(bent)) * 0.75 * ao;
  vec3 col = alb * (amb + uLightColor * max(ndl, 0.0) * sh * 0.95);
  vec3 Hh = normalize(L + V);
  col += uLightColor * on * pow(max(dot(N, Hh), 0.0), 24.0) * 0.08 * sh;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
