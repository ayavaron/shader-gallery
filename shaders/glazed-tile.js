import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
id: 'glazed-tile',
  name: 'Glazed Tile',
  family: 'Heightened materials',
  tagline: 'Cushion-edged ceramic tiles in a deep glossy glaze: pooled dark in the dips, breaking pale over the edges, crazed under the surface, set in deep grout',
  concepts: ['parallax occlusion of the grout grid', 'self-shadowing toward the light', 'cavity occlusion', 'glaze pooling and breaking from the height', 'crazing seen under the glaze (parallax offset)', 'Fresnel gloss of a studio'],
  perf: 'Moderate: up to 20 march steps, 8 shadow steps, one Voronoi for the crazing.',
  background: '#2f3a3c',
  floor: { uScale: 1.2, uDepth: 1.0 },
  params: {
    uGlaze: { type: 'color', value: '#1f7a7e', label: 'Glaze' },
    uPool: { type: 'color', value: '#0b3a46', label: 'Pooled glaze' },
    uGrout: { type: 'color', value: '#d3cdbf', label: 'Grout' },
    uScale: { type: 'float', value: 2.8, min: 0.8, max: 8, step: 0.01, label: 'Tiles per unit' },
    uDepth: { type: 'float', value: 1.5, min: 0.3, max: 3, step: 0.01, label: 'Depth exaggeration' },
    uCraze: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Crazing' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gloss' },
    uOutlineColor: { type: 'color', value: '#1b2628', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uGlaze;
uniform vec3 uPool;
uniform vec3 uGrout;
uniform float uScale;
uniform float uDepth;
uniform float uCraze;
uniform float uGloss;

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

vec3 gN;
const vec3 LAT_OFF = vec3(0.5, 0.27, 0.5);
float latticeEdge(vec3 p) {
  vec3 x = p * uScale + LAT_OFF;
  vec3 d = abs(fract(x + 0.5) - 0.5);
  vec3 s = sqrt(max(1.0 - gN * gN, 1e-3));
  vec3 sd = d / s;
  return min(sd.x, min(sd.y, sd.z));
}

// tile body: grout floor (0), a cushioned shoulder, a flat glazed top (1)
float tileX(float e) { return clamp((e - 0.045) / 0.2, 0.0, 1.0); }
float tileH(float e) {
  float x = tileX(e);
  return sqrt(1.0 - (1.0 - x) * (1.0 - x));
}
float Hm(vec3 p) { return tileH(latticeEdge(p)); }
float H(vec3 p) { return tileH(latticeEdge(p)); }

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
  float depth = 0.14 * cell * uDepth;
  float rd;
  vec3 ph = reliefMarch(o.P, o.N, o.V, depth, rd);
  float h;
  vec3 nb = reliefNormal(ph, o.N, depth, 0.003 * cell * 2.8, h);
  float sh = reliefShadow(ph, rd, o.N, o.L, depth);
  float e = latticeEdge(ph);
  float x = tileX(e);
  float tileM = smoothstep(0.0, 0.08, x);

  // slight orange-peel in the glaze
  vec3 q = ph * uScale;
  vec3 N = objToWorld(nb);
  vec3 V = o.Vw, L = o.Lw, I = -V;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float ndl = dot(N, L);

  // glaze thickness: pools at the foot of the shoulder, breaks thin over its crest
  float thick = 0.5 + 0.25 * (vnoise(q * 3.0) - 0.5);
  thick += 0.6 * (1.0 - smoothstep(0.0, 0.35, x));
  thick -= 0.4 * exp(-pow((x - 0.6) * 7.0, 2.0));
  vec3 breakC = mix(uGlaze, vec3(0.92, 0.9, 0.82), 0.38);
  vec3 glaze = mix(breakC, uGlaze, smoothstep(0.1, 0.45, thick));
  glaze = mix(glaze, uPool, smoothstep(0.5, 1.0, thick));

  // crazing: a crack network in the glaze, seen under its surface (offset along the refracted ray)
  vec3 r = refract(-o.V, nb, 1.0 / 1.5);
  vec3 pc = ph + r * (0.02 * uDepth * cell * 2.8) / max(-dot(r, nb), 0.25);
  vec3 cid; float f1;
  vec3 cp = pc * uScale * 2.6 + (vnoise(pc * uScale * 3.0) - 0.5) * 0.6;
  float border = voronoiBorder(cp, cid, f1);
  float aa = fwidth(border) + 1e-3;
  float crack = 1.0 - smoothstep(0.012, 0.012 + aa * 1.5, border);
  crack *= uCraze * tileM * step(hash13(cid), 0.85);
  glaze *= 1.0 - 0.5 * crack;

  float ao = mix(0.3, 1.0, smoothstep(0.0, 0.8, 1.0 - rd));
  vec3 bentW = objToWorld(normalize(mix(o.N, nb, 0.5)));
  vec3 lightT = studioAmb(bentW) * 0.65 * ao + uLightColor * max(ndl, 0.0) * sh;
  vec3 body = glaze * lightT;

  float F = clamp(schlick(ndv, 0.05) * uGloss * 1.3, 0.0, 1.0);
  vec3 refl = studio(vWorldPos, reflect(I, N), 0.0);
  body = mix(body, refl, F * mix(0.6, 1.0, sh));
  vec3 Hh = normalize(L + V);
  float ndh = max(dot(N, Hh), 0.0);
  body += uLightColor * uGloss * sh * (pow(ndh, 600.0) * 1.6 + pow(ndh, 60.0) * 0.06);

  float sand = vnoise(ph * 170.0) * 0.6 + vnoise(ph * 60.0) * 0.4;
  vec3 grout = uGrout * (0.82 + 0.25 * sand) * (studioAmb(N) * 0.6 * ao + uLightColor * max(ndl, 0.0) * sh * 0.9);

  vec3 col = mix(grout, body, tileM);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
