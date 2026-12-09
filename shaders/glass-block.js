import { NPR_HEAD, NOISE } from './common.js';

export default {
id: 'glass-block',
  name: 'Glass Block',
  family: 'Heightened materials',
  tagline: 'A wall of pressed glass blocks: rounded faces sunk between deep mortar joints, fluted backs bending the world into stripes',
  concepts: ['parallax occlusion of the mortar joints', 'self-shadowing toward the light', 'cavity and joint occlusion', 'interior back-face parallax with cavity walls', 'fluted refraction offsets', 'Beer-law tint and Fresnel'],
  perf: 'Moderate: up to 20 march steps, 8 shadow steps, two studio lookups.',
  background: '#3f4a4c',
  floor: { uScale: 1.1, uDepth: 1.0 },
  params: {
    uGlass: { type: 'color', value: '#a8dcd2', label: 'Glass tint' },
    uGrout: { type: 'color', value: '#b8b2a6', label: 'Mortar' },
    uScale: { type: 'float', value: 2.6, min: 0.8, max: 8, step: 0.01, label: 'Blocks per unit' },
    uDepth: { type: 'float', value: 1.5, min: 0.3, max: 3, step: 0.01, label: 'Depth exaggeration' },
    uFlutes: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Flutes' },
    uRipple: { type: 'float', value: 0.6, min: 0, max: 2, step: 0.01, label: 'Front ripple' },
    uOutlineColor: { type: 'color', value: '#2b3534', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uGlass;
uniform vec3 uGrout;
uniform float uScale;
uniform float uDepth;
uniform float uFlutes;
uniform float uRipple;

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

vec3 gN;
const vec3 LAT_OFF = vec3(0.5, 0.27, 0.5);
float latticeEdge(vec3 p) {
  vec3 x = p * uScale + LAT_OFF;
  vec3 d = abs(fract(x + 0.5) - 0.5);
  vec3 s = sqrt(max(1.0 - gN * gN, 1e-3));
  vec3 sd = d / s;
  return min(sd.x, min(sd.y, sd.z));
}

// block face: flat, rolling over a rounded shoulder down to the mortar joint
float blockH(float e) {
  float x = clamp((e - 0.05) / 0.15, 0.0, 1.0);
  return sqrt(1.0 - (1.0 - x) * (1.0 - x));
}
float Hm(vec3 p) { return blockH(latticeEdge(p)); }
float H(vec3 p) { return blockH(latticeEdge(p)); }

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
  float cell = 1.0 / uScale;
  float depth = 0.16 * cell * uDepth;
  float rd;
  vec3 ph = reliefMarch(o.P, o.N, o.V, depth, rd);
  float h;
  vec3 nb = reliefNormal(ph, o.N, depth, 0.003 * cell * 2.6, h);
  float sh = reliefShadow(ph, rd, o.N, o.L, depth);
  float glassM = smoothstep(0.03, 0.2, h);

  vec3 V = o.Vw, L = o.Lw, I = -V;
  vec3 x = ph * uScale + LAT_OFF;
  vec3 w = 1.0 - gN * gN;   // how much each axis runs along the surface

  // front face ripple (horizontal waves) tilts the entry normal
  vec3 ripple = vec3(0.0, cos(x.y * 6.2831853 * 3.0) * w.y, 0.0) * 0.22 * uRipple * h;
  vec3 nf = normalize(nb + ripple - gN * dot(ripple, gN));
  vec3 r1 = refract(-o.V, nf, 1.0 / 1.5);

  // the hollow block: look through the front glass to the back face, one cavity depth further in
  float Db = 0.55 * cell * uDepth;
  float cosr = max(-dot(r1, gN), 0.2);
  vec3 pb = ph + (r1 - gN * dot(r1, gN)) / cosr * Db;
  vec3 xb = pb * uScale + LAT_OFF;
  float eb = latticeEdge(pb);
  vec3 same = step(abs(floor(xb) - floor(x)), vec3(0.5)) + gN * gN;
  float inCell = step(2.5, same.x + same.y + same.z) * smoothstep(0.1, 0.17, eb);

  // fluted back face: vertical flutes, crossed where the surface faces up
  float k = 6.2831853 * 4.0;
  vec3 fl = vec3(sin(xb.x * k) * w.x, 0.0, sin(xb.z * k) * w.z);
  float fluteShade = 0.75 + 0.25 * (abs(cos(xb.x * k)) * w.x + abs(cos(xb.z * k)) * w.z) / max(w.x + w.z, 0.2);
  vec3 dOut = normalize(r1 + fl * 0.55 * uFlutes);
  vec3 absorb = -log(clamp(uGlass, 0.02, 1.0));
  float path = 2.0 * Db / cosr + 0.25;
  vec3 backv = studio(vWorldPos, objToWorld(dOut), 0.0) * fluteShade;
  // cavity walls: the pressed sides of the block, seen edge-on, deep green-grey
  vec3 wallv = studio(vWorldPos, objToWorld(normalize(r1 + gN * 0.4)), 0.25) * 0.45 * uGlass;
  vec3 inside = mix(wallv, backv, inCell) * exp(-absorb * path * 1.4);
  vec3 toL = worldToObj(normalize(uLightPos - vWorldPos));
  inside += uLightColor * uGlass * pow(max(dot(dOut, toL), 0.0), 30.0) * 0.7 * inCell;

  vec3 N = objToWorld(nf);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float F = schlick(ndv, 0.05);
  vec3 glass = inside * (1.0 - F) + studio(vWorldPos, reflect(I, N), 0.0) * F;
  vec3 Hh = normalize(L + V);
  glass += uLightColor * pow(max(dot(N, Hh), 0.0), 500.0) * 1.8 * sh;
  glass *= mix(0.7, 1.0, sh);

  // mortar: sandy, sunk deep, shaded by the blocks
  vec3 Ng = objToWorld(nb);
  float ndl = max(dot(Ng, L), 0.0);
  float sand = vnoise(ph * 160.0) * 0.6 + vnoise(ph * 55.0) * 0.4;
  float ao = mix(0.35, 1.0, smoothstep(0.0, 0.6, 1.0 - rd));
  vec3 grout = uGrout * (0.85 + 0.25 * sand);
  grout *= (studioAmb(Ng) * 0.6 * ao + uLightColor * ndl * sh * 0.85);

  vec3 col = mix(grout, glass, glassM);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
