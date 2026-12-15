import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sulphur-shelf',
  name: 'Sulphur Shelf',
  family: 'Shenandoah: forest floor',
  tagline: 'Chicken of the woods: fat orange brackets with sulphur-yellow lips, stacked and ruffled on dark wet oak bark',
  concepts: ['scattered 3D cells with tangent-plane shelf brackets, gathered into clusters by noise', 'rolled-rim height profile with ruffles and wrinkles', 'derivative bump + self-shadow toward the light', 'fleshy subsurface glow (wrap + back-light through thin rims)', 'contact shadow on the bark under each lip', 'wet bark specular vs suede flesh', 'drifting canopy sun dapple'],
  perf: 'Three height samples per pixel (1 + 2 shadow), two value-noise lookups each; 16 cells are hashed once per pixel and culled to the few shelves that can reach it.',
  background: '#12100d',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uOrange: { type: 'color', value: '#e2701c', label: 'Shelf orange' },
    uYellow: { type: 'color', value: '#f3cc4a', label: 'Sulphur rim' },
    uBark: { type: 'color', value: '#4a3d33', label: 'Bark' },
    uWet: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Bark wetness' },
    uGlow: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Flesh glow' },
    uDapple: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Sun dapple' },
    uOutlineColor: { type: 'color', value: '#0d0805', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uOrange;
uniform vec3 uYellow;
uniform vec3 uBark;
uniform float uWet;
uniform float uGlow;
uniform float uDapple;

#define SCATTER_N 8
#define SCATTER_REACH 0.18
#define SCATTER_SHADOW_STEPS 2
#define SCATTER_SHADOW_HARD 4.0
#define SCATTER_STEEP 2.5
#define SHELF_R 0.62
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
// sunlight through the canopy: soft patches of light that drift a little as the leaves overhead move
float sunDapple(float amount) {
  vec3 d = vWorldPos * 1.15 + vec3(0.22 * sin(uTime * 0.23), 0.0, 0.18 * cos(uTime * 0.19));
  float n = 0.65 * vnoise(d) + 0.35 * vnoise(d * 2.3 + vec3(0.0, uTime * 0.05, 0.0));
  return mix(1.0, 0.35 + 0.85 * smoothstep(0.36, 0.6, n), amount);
}

int gW;          // shelf slot the pixel landed on, -1 = bark
float gS;        // distance inside the shelf's lip
float gRr;       // 0 at the attachment .. 1 at the lip
float gSn;
float gBark;
float gNear;     // how far outside the nearest shelf's lip the pixel is (for contact shadow)

float heightAt(vec3 p) {
  float bark = 1.0 - abs(2.0 * vnoise(p * vec3(7.0, 1.3, 7.0)) - 1.0);          // ridges with furrows between, running along the trunk
  bark = 0.75 * bark + 0.25 * vnoise(p * vec3(22.0, 5.0, 22.0));
  float h = 0.03 + 0.12 * bark;
  if (gRecord) { gW = -1; gBark = bark; gNear = 1.0; }
  for (int n = 0; n < gCount; n++) {
    if (gKeep[n] < 0.05) continue;
    vec3 rnd = gRnd[n];
    vec3 l = scatterUV(n, p, SHELF_R * (0.5 + 0.5 * gKeep[n]) * (0.8 + 0.2 * rnd.y));
    if (l.z < 0.06) continue;
    vec2 f = l.xy + vec2(0.55, 0.0);           // measured from where the shelf joins the wood
    float r = length(f) / 1.5;
    if (r > 1.3) continue;
    vec2 dir = f / max(r * 1.5, 1e-3);
    float c = dir.x, sn = dir.y;
    float c5 = c * (16.0 * c * c * c * c - 20.0 * c * c + 5.0);
    float s3 = sn * (3.0 - 4.0 * sn * sn);
    float R = 0.88 + 0.07 * (rnd.x - 0.5) * 2.0 * s3 + 0.06 * c5 * (0.4 + rnd.y);
    float s = min(R - r, (c + 0.02) * (0.5 + r) + 0.04);
    if (s <= 0.0) { if (gRecord) gNear = min(gNear, -s); continue; }
    float m = smoothstep(0.0, 0.11, s);
    m = sqrt(m * (2.0 - m));                    // a thick lip rolled over
    float rr = r / R;
    float eh = 0.22 + 0.22 * rnd.z + 0.46 * sqrt(rr)
             + 0.06 * rr * rr * c5                              // ruffles
             + 0.022 * sin(rr * 15.0 + rnd.y * 6.0)             // growth zones
             + 0.016 * sin(sn * 26.0 + rnd.x * 6.0) * rr;      // radial wrinkles
    float hh = min(eh, 1.0) * m;
    if (hh > h) {
      h = hh;
      if (gRecord) { gW = n; gS = s; gRr = rr; gSn = sn; }
    }
  }
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 1.25 + vec3(0.31, 0.17, 0.5);
  scatterInit(q0);
  float fine = 1.0 - smoothstep(0.02, 0.07, gPx);
  scatterAdd(0.0, q0, vec3(9.5, 4.5, 13.5), SHELF_R);
  scatterAdd(1.0, q0, vec3(0.0), SHELF_R);
  scatterFrames(vec3(0.55, -0.75, 0.45), 0.16, 0.0);
  scatterCluster(0.55, 0.55);
  Surf r = scatterSurf(q0, 0.26 * uDepth);

  // dark furrowed bark with moss in it
  vec3 alb = uBark * mix(0.35, 1.5, smoothstep(0.25, 0.85, gBark));
  alb = mix(alb, srgbToLinear(vec3(0.42, 0.44, 0.38)), smoothstep(0.55, 0.68, vnoise(q0 * 3.1 + 6.0)) * smoothstep(0.4, 0.7, gBark) * 0.55);   // grey lichen on the ridges
  alb = mix(alb, srgbToLinear(vec3(0.20, 0.28, 0.10)), smoothstep(0.55, 0.72, vnoise(q0 * 1.9 + 3.0)) * 0.6);                             // moss
  alb = mix(alb, alb * 0.6, uWet);
  alb *= 1.0 - 0.75 * exp(-gNear * 9.0);                 // each shelf shades the bark under its lip
  float shelf = 0.0, thin = 0.0;
  if (gW >= 0) {
    vec3 rnd = gRnd[gW];
    shelf = 1.0;
    // orange flesh in soft zones, paling to the sulphur lip; older shelves fade toward salmon
    float zone = 0.5 + 0.5 * sin(gRr * 15.0 + rnd.y * 6.0 + 1.5 * gSn);
    vec3 c = uOrange * mix(0.62, 1.12, zone);
    c = mix(c, mix(uOrange, uYellow, 0.55), smoothstep(0.55, 1.0, gRr) * 0.6);
    c = mix(c, uYellow, 1.0 - smoothstep(0.04, 0.24, gS));
    c = mix(c, srgbToLinear(vec3(0.93, 0.62, 0.42)), step(0.8, rnd.x) * 0.5);
    c *= 0.86 + 0.28 * (0.6 * vnoise(q0 * 30.0) + 0.4 * vnoise(q0 * 9.0)) * fine;                      // suede
    c *= 0.78 + 0.22 * smoothstep(0.0, 0.35, gRr);
    thin = 1.0 - smoothstep(0.0, 0.3, gS);
    alb = c;
  }

  float cav = mix(smoothstep(0.0, 0.13, r.h), smoothstep(0.03, 0.5, r.h), shelf);
  alb *= mix(mix(0.55, 0.35, shelf), 1.0, cav);
  float sun = sunDapple(uDapple);
  float dif = surfDiffuse(r, mix(0.2, 0.45, shelf)) * sun;
  vec3 amb = surfAmbient(r, cav, vec3(0.42, 0.44, 0.48), vec3(0.24, 0.18, 0.12));
  vec3 col = alb * (amb + dif * 1.1 * uLightColor);

  // flesh lets light through: a warm glow in the shadowed side and at the thin lips when back-lit
  float back = max(dot(-r.Ng, r.L), 0.0);
  float shade = 1.0 - surfDiffuse(r, 0.45);
  col += shelf * uGlow * alb * vec3(1.0, 0.55, 0.25) * (0.16 * shade + back * (0.25 + 0.5 * thin)) * uLightColor * sun;

  float lit = surfLit(r) * sun;
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  vec3 barkSpec = uLightColor * pow(ndh, 70.0) * 0.6 * lit + fres * 0.10 * cav * vec3(0.6, 0.7, 0.9);
  vec3 fleshSpec = uLightColor * pow(ndh, 14.0) * 0.07 * lit;
  col += mix(barkSpec * uWet, fleshSpec, shelf);
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.07 * cav * vec3(0.6, 0.66, 0.8);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
