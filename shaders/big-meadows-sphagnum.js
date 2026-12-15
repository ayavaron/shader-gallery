import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'big-meadows-sphagnum',
  name: 'Big Meadows Sphagnum',
  family: 'Shenandoah: forest floor',
  tagline: 'The Big Meadows bog underfoot: spongy peat-moss hummocks, green up the sides and gold and wine red on top, glistening wet, tea-dark water in the hollows',
  concepts: ['3D cell metaball hummocks sliced by the surface', 'colour following the relief (green sides, gold shoulders, wine-red crowns)', 'water plane flooding the hollows of the height field', 'derivative bump + self-shadow toward the light', 'packed-head grain with five-rayed star detail up close', 'wet glints + fresnel sky, rippling pools', 'cranberry runners from a noise iso-line'],
  perf: 'Three height samples per pixel (1 + 2 shadow), three value-noise lookups each; 16 cells are hashed once per pixel and culled to the few hummocks that can reach it.',
  background: '#161a17',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uGreen: { type: 'color', value: '#7c983c', label: 'Green moss' },
    uGold: { type: 'color', value: '#b59a3c', label: 'Gold moss' },
    uRed: { type: 'color', value: '#8a2f3a', label: 'Red moss' },
    uWater: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Water level' },
    uSheen: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Wet sheen' },
    uRipple: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Ripples' },
    uOutlineColor: { type: 'color', value: '#0b0f0b', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uGreen;
uniform vec3 uGold;
uniform vec3 uRed;
uniform float uWater;
uniform float uSheen;
uniform float uRipple;

#define SCATTER_N 8
#define SCATTER_REACH 0.18
#define SCATTER_SHADOW_STEPS 2
#define SCATTER_SHADOW_HARD 5.5
#define SCATTER_STEEP 2.5
// ---- scatter kit (shared by the 'Shenandoah: forest floor' family; self-contained in each file) ----
// Things lying on a surface (leaves, brackets, fronds) are scattered as jittered 3D cells in object
// space. Each one gets a flat 2D frame in the surface's tangent plane, so its outline is drawn as a
// 2D shape while the pattern still sticks to the object without UVs. The cells around the pixel are
// hashed once (scatterPrepare); height lookups after that only measure against them. Depth comes
// from the height field: a bump normal from the height's screen derivatives and a self-shadow from a few taps
// toward the light.
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

vec3 gPos[SCATTER_N];
vec3 gRnd[SCATTER_N];   // three randoms per element
vec3 gU[SCATTER_N];
vec3 gV[SCATTER_N];
vec4 gCell[SCATTER_N];  // xyz = cell, w = layer
float gKeep[SCATTER_N]; // 0..1 size from the cluster noise (scatterCluster)
int gCount;      // how many elements can reach this pixel (the rest are culled before any lookup)
vec3 gNo;        // object-space surface normal
float gPx;       // pattern units per pixel
bool gRecord;    // heightAt() notes what it hit only while this is set

float heightAt(vec3 p);     // this material's height, 0 (deepest) .. 1 (top), in pattern space

void scatterInit(vec3 q0) {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  gNo = normalize(Ng * mat3(modelMatrix));
  gPx = length(fwidth(q0));
  gRecord = false;
  gCount = 0;
}

// how much of an element whose centre sits dn above or below the surface still reaches it
float scatterReach(float dn) { float k = dn * dn / 0.2; return sqrt(max(1.0 - k * k, 0.0)); }

// Add the elements of one layer: the 8 cells around x (cells shifted by 'off' so layers differ),
// keeping only those whose disc of 'radius' can touch the pixel or its shadow taps.
void scatterAdd(float layer, vec3 x, vec3 off, float radius) {
  vec3 b = floor(x + off - 0.5);
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 pos = c + 0.5 + (hash33(c) - 0.5) * 0.4 - off;
    vec3 d = x - pos;
    float dn = dot(d, gNo);
    float reach = radius * scatterReach(dn) + SCATTER_REACH;
    if (abs(dn) < 0.44 && dot(d, d) - dn * dn < reach * reach && gCount < SCATTER_N) {
      gPos[gCount] = pos;
      gCell[gCount] = vec4(c, layer);
      gCount++;
    }
  }
}
// Give the kept elements their randoms and frames. Each element's x axis is 'axis' laid into the
// surface, turned at random by up to 'spin' (1 = any direction) and rocked by 'sway' radians.
void scatterFrames(vec3 axis, float spin, float sway) {
  for (int n = 0; n < SCATTER_N; n++) {
    if (n >= gCount) break;
    vec3 c = gCell[n].xyz;
    vec3 r2 = hash33(c + 7.3);
    vec3 a = axis + spin * 3.0 * (hash33(c + 3.1) - 0.5);
    vec3 u = a - gNo * dot(a, gNo);
    u = normalize(u + vec3(1e-4, 2e-4, -1e-4));
    vec3 v = cross(gNo, u);
    float w = sway * gCell[n].w * sin(uTime * (0.6 + 0.9 * r2.x) + 6.283 * r2.y);
    gRnd[n] = r2;
    gU[n] = u * cos(w) + v * sin(w);
    gV[n] = v * cos(w) - u * sin(w);
  }
}

// Gather the elements into clusters: low-frequency noise at each element's own centre gives it a
// size from 0 (absent) to 1 (full), so clusters thin out toward their edges. cover = share kept.
void scatterCluster(float freq, float cover) {
  for (int n = 0; n < SCATTER_N; n++) {
    if (n >= gCount) break;
    float c = 0.7 * vnoise(gPos[n] * freq + 11.3) + 0.3 * gRnd[n].y;
    gKeep[n] = smoothstep(-0.03, 0.10, c - mix(0.72, 0.28, cover));
  }
}

// element n seen from p: xy = position in its own plane (1 = its rim), z = its reach (0..1)
vec3 scatterUV(int n, vec3 p, float radius) {
  vec3 d = p - gPos[n];
  float sc = scatterReach(dot(d, gNo));
  return vec3(vec2(dot(d, gU[n]), dot(d, gV[n])) / (radius * max(sc, 0.05)), sc);
}

struct Surf {
  float h;       // height at the pixel
  vec3 N;        // world bump normal
  vec3 Ng;       // world geometric normal
  vec3 V;
  vec3 L;
  vec3 H;
  float shadow;  // 1 lit .. 0 inside a cast shadow
};

Surf scatterSurf(vec3 q, float depth) {
  Surf s;
  mat3 M = mat3(modelMatrix);
  mat3 inv = inverse(M);
  s.Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) s.Ng = -s.Ng;
  s.V = normalize(cameraPosition - vWorldPos);
  s.L = normalize(uLightPos - vWorldPos);
  s.H = normalize(s.L + s.V);
  gRecord = true;
  s.h = heightAt(q);
  gRecord = false;
  // bump normal from the height's screen-space derivatives (no extra height lookups)
  vec3 dpx = dFdx(q), dpy = dFdy(q);
  vec3 r1 = cross(dpy, gNo), r2 = cross(gNo, dpx);
  float det = dot(dpx, r1);
  vec3 g = (dFdx(s.h) * r1 + dFdy(s.h) * r2) * (sign(det) / max(abs(det), 1e-9));
  g *= min(1.0, SCATTER_STEEP / max(length(g) * depth, 1e-4));   // keeps one-pixel cliffs from going black
  s.N = normalize(normalize(gNo - g * depth) * inv);
  // self-shadow: walk toward the light and see what stands above the line of sight to it
  vec3 Lo = normalize(inv * s.L);
  float cl = dot(Lo, gNo);
  float occ = 0.0;
  if (cl > 0.0 && depth > 2.0 * gPx) {
    vec3 lv = (Lo - gNo * cl) * (depth / max(cl, 0.3));
    lv *= min(1.0, SCATTER_REACH / max(length(lv), 1e-4));   // stay among the prepared elements
    float df = 1.0 - s.h;
    for (int j = 1; j <= SCATTER_SHADOW_STEPS; j++) {
      float c = df * float(j) / float(SCATTER_SHADOW_STEPS);
      occ = max(occ, (heightAt(q + lv * c) - s.h - c) / (0.3 + c));
    }
  }
  s.shadow = 1.0 - clamp(occ * SCATTER_SHADOW_HARD, 0.0, 1.0);
  return s;
}

// wrapped diffuse with the cast shadow and the form's own terminator
float surfDiffuse(Surf s, float wrap) {
  float d = clamp((dot(s.N, s.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.25, 0.25, dot(s.Ng, s.L));
  return d * form * mix(1.0, s.shadow, form);
}
// hemisphere ambient on a normal bent back toward the open side in cavities
vec3 surfAmbient(Surf s, float cavity, vec3 sky, vec3 ground) {
  vec3 nb = normalize(mix(s.Ng, s.N, cavity));
  return mix(ground, sky, nb.y * 0.5 + 0.5) * cavity;
}
// how much direct light reaches the bumped surface (for highlights)
float surfLit(Surf s) {
  return max(dot(s.N, s.L), 0.0) * s.shadow * smoothstep(-0.1, 0.2, dot(s.Ng, s.L));
}
// ---- end scatter kit ----

int gW;          // the hummock that dominates the pixel, -1 = none
float gDome;     // 0 in a hollow .. 1 on a hummock crown
float gHead;     // the pebbly grain of packed moss heads
float gLevel;    // the water's height (set once per pixel)
float gMoss;     // the moss height before the water covered it
float gFine;
float gLand;     // slow rise and fall of the bog surface (set once per pixel)
vec3 gBend;      // a wobble, sampled once per pixel, that makes every hummock a different shape

float heightAt(vec3 p) {
  float head = 0.6 * vnoise(p * 17.0) + 0.4 * vnoise(p * 40.0);
  float lump = vnoise(p * 2.3);
  vec3 pb = p + gBend;
  if (gRecord) { gW = -1; gHead = head; }
  // hummocks are soft mounds that run together
  float acc = 0.0, best = 0.0;
  for (int n = 0; n < gCount; n++) {
    vec3 d = pb - gPos[n];
    vec3 rnd = gRnd[n];
    float rad = 0.47 + 0.17 * rnd.x;
    float w = max(1.0 - dot(d, d) / (rad * rad), 0.0);
    w *= w * (0.5 + 0.7 * rnd.z);
    acc += w;
    if (w > best) { best = w; if (gRecord) gW = n; }
  }
  float dome = 1.0 - exp(-1.4 * acc);
  float moss = 0.06 + 0.08 * lump + 0.24 * gLand + 0.60 * dome + (0.09 * head - 0.045) * gFine;
  if (gRecord) { gDome = dome; gMoss = moss; }
  return clamp(max(moss, gLevel), 0.0, 1.0);
}

void main() {
  vec3 q0 = vObjPos * uScale * 1.4 + vec3(0.31, 0.17, 0.5);
  scatterInit(q0);
  gFine = 1.0 - smoothstep(0.03, 0.09, gPx);
  gBend = 0.24 * (vec3(vnoise(q0 * 1.6), vnoise(q0 * 1.6 + 3.1), vnoise(q0 * 1.6 + 6.7)) - 0.5);
  gLand = smoothstep(0.3, 0.7, 0.6 * vnoise(q0 * 0.55 + 1.0) + 0.4 * vnoise(q0 * 1.4));
  gLevel = (0.04 + 0.36 * uWater) * step(0.001, uWater);
  scatterAdd(0.0, q0 + gBend, vec3(9.5, 4.5, 13.5), 0.62);
  scatterAdd(1.0, q0 + gBend, vec3(0.0), 0.62);
  scatterFrames(vec3(0.3, 0.2, 0.1), 1.0, 0.0);
  Surf r = scatterSurf(q0, 0.55 * uDepth);

  // colour follows the relief: green in the wet hollows and up the sides, gold on the shoulders,
  // wine red only on the driest crowns (and not on every hummock); a little grain frays the bands
  vec3 rnd = gW >= 0 ? gRnd[gW] : vec3(0.5);
  float t = gDome + 0.10 * (gHead - 0.5) + 0.14 * (vnoise(q0 * 3.0 + 5.0) - 0.5) + 0.12 * (rnd.x - 0.5);
  vec3 alb = mix(uGreen * mix(0.8, 1.0, smoothstep(0.1, 0.5, t)), uGold, smoothstep(0.52, 0.78, t));
  alb = mix(alb, uRed, smoothstep(0.70, 0.86, t) * step(0.3, rnd.y) * 0.9);
  alb *= 0.8 + 0.3 * rnd.z;
  // packed heads: a pebbly grain from far off, little five-rayed stars with pale buds up close
  alb *= 0.72 + 0.56 * gHead * gFine + 0.28 * (1.0 - gFine);
  vec3 sq = q0 * 13.0;
  vec3 si = floor(sq);
  vec3 sr = hash33(si);
  vec3 sd = sq - si - 0.3 - 0.4 * sr;
  vec3 T = normalize(cross(gNo, abs(gNo.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec2 sp = vec2(dot(sd, T), dot(sd, cross(gNo, T)));
  float srr = length(sp) / 0.42;
  float star = 0.5 + 0.5 * cos(5.0 * atan(sp.y, sp.x) + 6.283 * sr.z);
  float headM = 1.0 - smoothstep(0.55, 1.0, srr);
  float close = 1.0 - smoothstep(0.012, 0.035, gPx);
  alb *= 1.0 + close * headM * (0.45 * star * smoothstep(0.15, 0.6, srr) + 0.5 * (1.0 - smoothstep(0.0, 0.3, srr)) - 0.2);
  // cranberry runners thread across the moss: a thin wine stem with small dark leaves
  float rnN = vnoise(q0 * 1.3 + 7.0);
  float leafy = step(0.55, vnoise(q0 * 16.0 + 1.0));
  float runner = 1.0 - smoothstep(0.0, 1.0, abs(rnN - 0.5) / (fwidth(rnN) * 1.2 + 0.004 + 0.016 * leafy));
  runner *= smoothstep(0.45, 0.6, vnoise(q0 * 0.7 + 9.0));
  alb = mix(alb, mix(srgbToLinear(vec3(0.35, 0.10, 0.10)), srgbToLinear(vec3(0.16, 0.24, 0.10)), leafy), runner * 0.85);

  float cav = smoothstep(0.15, 0.6, gMoss);
  alb *= mix(0.28, 1.0, cav);

  // standing water in the hollows: tea-dark, the moss under it fading with depth
  float deep = gLevel - gMoss;
  float water = smoothstep(0.0, 0.015, deep);
  vec3 tea = srgbToLinear(vec3(0.16, 0.10, 0.05));
  alb = mix(alb, mix(alb * vec3(0.55, 0.42, 0.25), tea * 0.45, smoothstep(0.0, 0.14, deep)), water);
  // the moss is soaked dark just above the waterline
  alb *= 1.0 - 0.35 * (1.0 - water) * (1.0 - smoothstep(0.0, 0.10, -deep));

  vec3 N = r.N;
  if (water > 0.0) {
    vec3 wq = q0 * 11.0;
    float tt = uTime * 0.7;
    vec3 rip = vec3(sin(wq.x * 1.3 + wq.z * 0.7 + tt), sin(wq.y * 1.1 - wq.x * 0.6 + tt * 1.3), sin(wq.z * 1.2 + wq.y * 0.8 - tt * 0.9));
    N = normalize(mix(r.N, normalize(r.Ng + 0.06 * uRipple * rip), water));
  }
  float form = smoothstep(-0.25, 0.25, dot(r.Ng, r.L));
  float dif = clamp((dot(N, r.L) + 0.25) / 1.25, 0.0, 1.0) * form * mix(1.0, r.shadow, form);
  vec3 amb = surfAmbient(r, mix(cav, 1.0, water), vec3(0.42, 0.47, 0.50), vec3(0.20, 0.20, 0.12));
  vec3 col = alb * (amb + dif * 1.1 * uLightColor);

  // everything is wet: tight glints on the moss heads, a mirror on the pools
  float lit = max(dot(N, r.L), 0.0) * r.shadow * smoothstep(-0.1, 0.2, dot(r.Ng, r.L));
  float ndh = max(dot(N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(N, r.V), 0.0), 4.0);
  vec3 sky = mix(vec3(0.30, 0.36, 0.40), vec3(0.62, 0.72, 0.85), smoothstep(-0.2, 0.8, reflect(-r.V, N).y));
  vec3 mossSpec = uLightColor * (pow(ndh, 50.0) * 0.3 * (0.4 + 1.2 * gHead) + pow(ndh, 10.0) * 0.07) * lit + fres * 0.14 * cav * sky;
  vec3 poolSpec = uLightColor * min(pow(ndh, 180.0), 1.0) * 0.55 * lit + (0.04 + 0.6 * fres) * sky * vec3(0.75, 0.66, 0.52) * 0.55;
  col += mix(mossSpec, poolSpec, water) * uSheen;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
