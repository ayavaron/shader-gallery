import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'hayscented-fern',
  name: 'Hay-scented Fern',
  family: 'Shenandoah: forest floor',
  tagline: 'A hay-scented fern glade seen from above: lacy twice-cut fronds arching over one another, bright green with the first few gone gold',
  concepts: ['scattered 3D cells with tangent-plane fern crowns (angle folded into seven fronds)', 'frond built from repeated toothed pinnae on a rachis', 'two stacked layers over deep shade', 'derivative bump + self-shadow toward the light', 'thin-leaf translucency when back-lit', 'breeze: crowns rock with time'],
  perf: 'Three height samples per pixel (1 + 2 shadow), one atan per frond test; 16 cells are hashed once per pixel and culled to the few crowns that can reach it.',
  background: '#0f140d',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uGreen: { type: 'color', value: '#8ccc38', label: 'Frond green' },
    uGold: { type: 'color', value: '#dcb13a', label: 'Turning gold' },
    uGround: { type: 'color', value: '#263a18', label: 'Shade beneath' },
    uTurn: { type: 'float', value: 0.25, min: 0, max: 1, step: 0.01, label: 'Fronds turned' },
    uGlow: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Back-light glow' },
    uBreeze: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Breeze' },
    uOutlineColor: { type: 'color', value: '#0a1208', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uGreen;
uniform vec3 uGold;
uniform vec3 uGround;
uniform float uTurn;
uniform float uGlow;
uniform float uBreeze;

#define SCATTER_N 8
#define SCATTER_REACH 0.18
#define SCATTER_SHADOW_STEPS 2
#define SCATTER_SHADOW_HARD 4.0
#define SCATTER_STEEP 2.5
#define CROWN_R 0.62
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

int gW;          // crown slot the pixel landed on, -1 = the shade beneath
float gT;        // 0 at the frond's base .. 1 at its tip
float gY;        // 0 on the rachis .. 1 at the pinna tips
float gRachis;
float gFrond;    // a random per frond
float gAA;       // edge softness in frond units

float heightAt(vec3 p) {
  float h = 0.04;
  if (gRecord) gW = -1;
  for (int n = 0; n < gCount; n++) {
    vec3 l = scatterUV(n, p, CROWN_R);
    float r2 = dot(l.xy, l.xy);
    if (l.z < 0.06 || r2 > 1.0) continue;
    vec3 rnd = gRnd[n];
    // fold the crown into seven fronds of different lengths
    float a = atan(l.y, l.x) / 0.8976 + 0.5 + rnd.y;
    float sec = floor(a);
    float af = (a - sec - 0.5) * 0.8976;
    float r = sqrt(r2);
    float fr = fract(sin(sec * 12.9898 + rnd.x * 78.233) * 43758.5453);
    float len = 0.62 + 0.38 * fr;
    float x = r * cos(af), y = r * sin(af), ay = abs(y);
    float t = x / len;
    if (t >= 1.0) continue;
    // the frond's outline: widest a third of the way up, drawn out to a long tip
    float L = 0.42 * len * smoothstep(0.0, 0.22, t) * pow(1.0 - t, 0.8);
    // pinnae leave the rachis leaning forward, alternating sides; their edges are cut into pinnules
    float P = 9.0;
    float pid = (x - 0.35 * ay) * P + 0.5 * step(0.0, y);
    float fp = abs(fract(pid) - 0.5);
    float along = ay / max(L, 1e-3);
    float taper = pow(max(1.0 - along, 0.0), 0.55);
    float cut = 0.62 + 0.38 * abs(cos(ay * P * 5.0));
    float s = (0.50 * taper * cut - fp) / P;
    s = min(s, (L - ay) * 0.5);
    float rach = 0.016 * (1.2 - t) - ay;
    s = max(s, rach);
    if (s <= 0.0) continue;
    float m = smoothstep(0.0, gAA, s);
    float eh = 0.18 + 0.36 * gCell[n].w + 0.16 * rnd.z + 0.26 * sin(t * 2.7) - 0.10 * along * along + 0.02 * step(0.0, rach);
    float hh = min(eh, 1.0) * m;
    if (hh > h) {
      h = hh;
      if (gRecord) { gW = n; gT = t; gY = along; gRachis = smoothstep(0.0, gAA, rach); gFrond = fr; }
    }
  }
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.3 + vec3(0.31, 0.17, 0.5);
  scatterInit(q0);
  gAA = max(0.004, 0.6 * gPx / CROWN_R);
  scatterAdd(0.5, q0, vec3(9.5, 4.5, 13.5), CROWN_R);
  scatterAdd(1.0, q0, vec3(0.0), CROWN_R);
  scatterFrames(vec3(0.3, 0.2, 0.1), 1.0, 0.07 * uBreeze);
  for (int n = 0; n < SCATTER_N; n++) gCell[n].w = step(0.75, gCell[n].w);     // layers back to 0 / 1
  Surf r = scatterSurf(q0, 0.30 * uDepth);

  // deep shade under the fronds, a blur of older greenery and leaf mould
  float gn = 0.6 * vnoise(q0 * 3.0) + 0.4 * vnoise(q0 * 9.0);
  vec3 alb = mix(uGround, uGreen * 0.5, smoothstep(0.35, 0.75, gn));
  float leaf = 0.0;
  if (gW >= 0) {
    vec3 rnd = gRnd[gW];
    float top = gCell[gW].w;
    leaf = 1.0;
    vec3 c = uGreen * (0.9 + 0.35 * rnd.y) * mix(vec3(1.0), vec3(0.85, 1.0, 0.8), rnd.z);
    // whole fronds turn gold from the tip down, then tan
    float turned = step(1.0 - uTurn, gFrond * 0.6 + rnd.x * 0.4);
    vec3 gold = mix(uGold, uGold * vec3(0.75, 0.55, 0.35), smoothstep(0.5, 1.0, gT) * rnd.y);
    c = mix(c, gold, turned * smoothstep(-0.2, 0.5, gT + 0.4 * rnd.z));
    c *= 0.85 + 0.25 * gY;                                           // pinna tips are thinner and brighter
    c = mix(c, mix(c, vec3(0.62, 0.55, 0.28), 0.6), gRachis);        // straw-coloured rachis
    c *= mix(0.62, 1.0, top);
    alb = c;
  }

  float cav = smoothstep(0.03, 0.55, r.h);
  alb *= mix(0.6, 1.0, cav);
  float dif = surfDiffuse(r, 0.3);
  vec3 amb = surfAmbient(r, mix(0.75, 1.0, cav), vec3(0.50, 0.58, 0.52), vec3(0.20, 0.27, 0.14));
  vec3 col = alb * (amb + dif * 1.1 * uLightColor);

  // fronds are thin: light from behind comes through yellow-green
  float back = max(dot(-r.Ng, r.L), 0.0);
  col += leaf * uGlow * alb * vec3(1.0, 1.0, 0.45) * (0.8 * back + 0.12 * (1.0 - dif)) * uLightColor;

  float lit = surfLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * lit * pow(ndh, 24.0) * 0.10 * leaf;
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.08 * cav * vec3(0.6, 0.75, 0.6);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
