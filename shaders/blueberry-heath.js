import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'blueberry-heath',
  name: 'Blueberry Heath',
  family: 'Shenandoah: forest floor',
  tagline: 'Big Meadows in October: lowbush blueberry gone scarlet and crimson, small glossy leaves on thin red twigs, a last few dusty-blue berries',
  concepts: ['scattered 3D cells with tangent-plane sprigs (alternate leaves along a twig)', 'per-leaf hashed colour, size and gaps', 'berries as domes with waxy bloom', 'derivative bump + self-shadow toward the light', 'glossy leaf specular + red back-light translucency', 'breeze: sprigs flutter with time'],
  perf: 'Three height samples per pixel (1 + 2 shadow); 16 cells are hashed once per pixel and culled to the few sprigs that can reach it.',
  background: '#15100f',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uScarlet: { type: 'color', value: '#dc2a1c', label: 'Scarlet' },
    uCrimson: { type: 'color', value: '#8e1226', label: 'Crimson' },
    uOrange: { type: 'color', value: '#ee6a1f', label: 'Orange' },
    uBerries: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Berries' },
    uGloss: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Leaf gloss' },
    uFlutter: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Flutter' },
    uOutlineColor: { type: 'color', value: '#12080a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uScarlet;
uniform vec3 uCrimson;
uniform vec3 uOrange;
uniform float uBerries;
uniform float uGloss;
uniform float uFlutter;

#define SCATTER_N 8
#define SCATTER_REACH 0.18
#define SCATTER_SHADOW_STEPS 2
#define SCATTER_SHADOW_HARD 4.0
#define SCATTER_STEEP 2.5
#define SPRIG_R 0.62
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

int gW;          // sprig slot the pixel landed on, -1 = the shade beneath
float gKind;     // 0 leaf, 1 twig, 2 berry
float gLu;       // along the leaf, 0 stem .. 1 tip
float gVv;       // across the leaf, 0 midrib .. 1 edge
float gLeaf;     // a random per leaf
vec2 gBerry;     // position on the berry, 0 = its crown

float heightAt(vec3 p) {
  float h = 0.04;
  if (gRecord) gW = -1;
  for (int n = 0; n < gCount; n++) {
    vec3 l = scatterUV(n, p, SPRIG_R);
    if (l.z < 0.06 || dot(l.xy, l.xy) > 1.0) continue;
    vec3 rnd = gRnd[n];
    float base = 0.16 + 0.34 * gCell[n].w + 0.16 * rnd.z;
    float x = l.x, ay = abs(l.y), side = step(0.0, l.y);
    // the leaf whose stalk leaves the twig nearest below this point, leaning 52 degrees forward
    float sp = 0.35;
    float pid = (x - ay * 0.78) / sp - 0.5 * side;
    float li = floor(pid + 0.5);
    float xi = (li + 0.5 * side) * sp;
    float lr = fract(sin((li * 2.0 + side) * 12.9898 + rnd.x * 78.233) * 43758.5453);
    vec2 q = vec2(x - xi, ay);
    float len = 0.58 + 0.14 * lr;
    float u = (q.x * 0.616 + q.y * 0.788) / len;
    float v = (-q.x * 0.788 + q.y * 0.616);
    float w = 0.235 * (0.8 + 0.4 * lr) * pow(max(4.0 * u * (1.0 - u), 0.0), 0.62);
    float s = (w - abs(v)) * step(abs(xi), 0.8) * step(0.12, lr);       // a few leaves have already dropped
    float kind = 0.0;
    vec2 bpos = vec2(0.0);
    float eh = base + 0.10 * u + 0.05 * abs(v) / max(w, 1e-3) - 0.03 * (1.0 - smoothstep(0.0, 0.02, abs(v)));
    // the twig
    float tw = 0.022 - ay;
    if (tw > s && abs(x) < 0.92) { s = tw; kind = 1.0; eh = base - 0.02; }
    // berries sit close to the twig on some sprigs
    if (rnd.y < uBerries * 0.6) {
      vec2 bq = l.xy - vec2(0.25 - 0.9 * step(0.5, rnd.z), 0.17 * (rnd.x > 0.5 ? 1.0 : -1.0));
      float bd = dot(bq, bq) / 0.03;
      if (bd < 1.0) { s = (1.0 - bd) * 0.2; kind = 2.0; eh = base + 0.10 + 0.26 * sqrt(1.0 - bd); bpos = bq / 0.173; }
    }
    if (s <= 0.0) continue;
    float hh = min(eh, 1.0) * smoothstep(0.0, 0.02, s);
    if (hh > h) {
      h = hh;
      if (gRecord) { gW = n; gKind = kind; gLu = u; gVv = abs(v) / max(w, 1e-3); gLeaf = lr; gBerry = bpos; }
    }
  }
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.8 + vec3(0.31, 0.17, 0.5);
  scatterInit(q0);
  float fine = 1.0 - smoothstep(0.02, 0.07, gPx);
  scatterAdd(0.5, q0, vec3(9.5, 4.5, 13.5), SPRIG_R);
  scatterAdd(1.0, q0, vec3(0.0), SPRIG_R);
  scatterFrames(vec3(0.3, 0.2, 0.1), 1.0, 0.06 * uFlutter);
  for (int n = 0; n < SCATTER_N; n++) gCell[n].w = step(0.75, gCell[n].w);     // layers back to 0 / 1
  Surf r = scatterSurf(q0, 0.28 * uDepth);

  // under the shrubs: shadow, old leaves, a glimpse of dry grass
  float gn = 0.6 * vnoise(q0 * 3.5) + 0.4 * vnoise(q0 * 11.0);
  vec3 alb = mix(vec3(0.035, 0.016, 0.014), uCrimson * 0.55, smoothstep(0.3, 0.7, gn));
  alb = mix(alb, srgbToLinear(vec3(0.42, 0.34, 0.20)), smoothstep(0.80, 0.86, vnoise(q0 * vec3(3.0, 14.0, 3.0))) * 0.5);
  float gloss = 0.0, leaf = 0.0, berry = 0.0;
  if (gW >= 0) {
    vec3 rnd = gRnd[gW];
    float top = gCell[gW].w;
    if (gKind < 0.5) {
      // each leaf its own red; a few lag behind in orange or keep a bronze-green flush
      float k = fract(gLeaf * 7.3 + rnd.y);
      vec3 c = mix(uScarlet, uCrimson, smoothstep(0.2, 0.75, k));
      c = mix(c, uOrange, step(0.84, k));
      c = mix(c, srgbToLinear(vec3(0.40, 0.36, 0.12)), step(0.95, k) * 0.7);
      c *= 0.8 + 0.4 * gLeaf;
      c *= 1.0 - 0.3 * gLu * gLu;                                               // deeper toward the tip
      c = mix(c, c * 1.5 + 0.03, (1.0 - smoothstep(0.0, 0.16, gVv)) * 0.5);    // pale midrib
      c *= 1.0 - 0.35 * smoothstep(0.7, 0.85, vnoise(q0 * 26.0)) * fine;      // spots
      alb = c;
      gloss = 1.0; leaf = 1.0;
    } else if (gKind < 1.5) {
      alb = mix(uCrimson, srgbToLinear(vec3(0.45, 0.20, 0.12)), 0.5) * 0.9;
      gloss = 0.3;
    } else {
      // berry: blue-black under a pale waxy bloom, with the little five-pointed crown
      float br = length(gBerry);
      vec3 c = mix(srgbToLinear(vec3(0.08, 0.09, 0.20)), srgbToLinear(vec3(0.36, 0.42, 0.62)), 0.35 + 0.5 * vnoise(q0 * 9.0));
      c = mix(c, vec3(0.012, 0.012, 0.03), (1.0 - smoothstep(0.16, 0.26, br)) * 0.9);
      alb = c;
      berry = 1.0; gloss = 0.5;
    }
    alb *= mix(0.68, 1.0, top);
  }

  float cav = smoothstep(0.03, 0.5, r.h);
  alb *= mix(0.42, 1.0, cav);
  float dif = surfDiffuse(r, 0.25);
  vec3 amb = surfAmbient(r, cav, vec3(0.44, 0.45, 0.50), vec3(0.24, 0.16, 0.13));
  vec3 col = alb * (amb + dif * 1.1 * uLightColor);

  // thin red leaves light up from behind
  float back = max(dot(-r.Ng, r.L), 0.0);
  col += leaf * alb * vec3(1.0, 0.5, 0.3) * (0.7 * back + 0.10 * (1.0 - dif)) * uLightColor;

  float lit = surfLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  col += gloss * uGloss * (uLightColor * lit * (pow(ndh, 48.0) * 0.6 + pow(ndh, 10.0) * 0.06) + fres * 0.10 * cav * vec3(0.6, 0.7, 0.9));
  col += berry * uLightColor * lit * pow(ndh, 8.0) * 0.12 * vec3(0.7, 0.8, 1.0);
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.06 * cav * vec3(0.7, 0.6, 0.7);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
