import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cushion-moss',
  name: 'Cushion Moss',
  family: 'Shenandoah: forest floor',
  tagline: 'A boulder under moss: plump pincushions on a sheet of feather moss, older pads gone bronze, dew catching the light',
  concepts: ['3D cell metaball cushions swelling out of a continuous carpet', 'ragged mat edge over lichen rock', 'fine tuft height noise bumped by screen derivatives', 'self-shadow toward the light', 'velvet rim scattering + wrapped diffuse', 'view-dependent dew sparkle that twinkles', 'age / species colour patches'],
  perf: 'Three height samples per pixel (1 + 2 shadow), three value-noise lookups each; 16 cells are hashed once per pixel and culled to the pads that can reach it.',
  background: '#141a16',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uMoss: { type: 'color', value: '#5f8527', label: 'Moss green' },
    uDeep: { type: 'color', value: '#1f3a14', label: 'Deep green' },
    uOld: { type: 'color', value: '#6b5424', label: 'Old growth' },
    uAge: { type: 'float', value: 0.25, min: 0, max: 1, step: 0.01, label: 'Brown patches' },
    uVelvet: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Velvet' },
    uDew: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Dew' },
    uOutlineColor: { type: 'color', value: '#0a120a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uMoss;
uniform vec3 uDeep;
uniform vec3 uOld;
uniform float uAge;
uniform float uVelvet;
uniform float uDew;

#define SCATTER_N 8
#define SCATTER_REACH 0.18
#define SCATTER_SHADOW_STEPS 2
#define SCATTER_SHADOW_HARD 3.5
#define SCATTER_STEEP 3.0
#define PAD_R 0.62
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

int gW;          // the pad that dominates the pixel, -1 = none
float gDome;
float gTuft;
float gLump;
float gFine;     // fades the tufts where they are too small on screen
float gMat;      // 1 under the moss mat, 0 on bare rock beyond its edge (set once per pixel)
vec3 gBend;      // a wobble, sampled once per pixel, that makes every pad a different shape

float heightAt(vec3 p) {
  float tuft = 0.6 * vnoise(p * 18.0) + 0.4 * vnoise(p * 42.0);
  float lump = vnoise(p * 2.6);
  vec3 pb = p + gBend;
  if (gRecord) { gW = -1; gTuft = tuft; gLump = lump; }
  // cushions are soft balls that run together where they touch
  float acc = 0.0, best = 0.0;
  for (int n = 0; n < gCount; n++) {
    vec3 d = pb - gPos[n];
    vec3 rnd = gRnd[n];
    float rad = 0.42 + 0.20 * rnd.x;
    float w = max(1.0 - dot(d, d) / (rad * rad), 0.0);
    w *= w * (0.6 + 0.6 * rnd.z);
    acc += w;
    if (w > best) { best = w; if (gRecord) gW = n; }
  }
  float dome = 1.0 - exp(-1.5 * acc);
  if (gRecord) gDome = dome;
  // a continuous carpet with the cushions swelling out of it; bare rock sits well below
  float moss = 0.36 + 0.12 * lump + 0.46 * dome + (0.12 * tuft - 0.06) * gFine;
  return clamp(mix(0.05 + 0.05 * lump + 0.02 * tuft, moss, gMat), 0.0, 1.0);
}

void main() {
  vec3 q0 = vObjPos * uScale * 1.7 + vec3(0.31, 0.17, 0.5);
  scatterInit(q0);
  gFine = 1.0 - smoothstep(0.03, 0.09, gPx);
  gBend = 0.22 * (vec3(vnoise(q0 * 1.7), vnoise(q0 * 1.7 + 3.1), vnoise(q0 * 1.7 + 6.7)) - 0.5);
  // the mat covers most of the boulder and ends in a ragged edge
  float mn = 0.6 * vnoise(q0 * 0.6 + 2.0) + 0.3 * vnoise(q0 * 1.7) + 0.1 * vnoise(q0 * 8.0);
  gMat = smoothstep(0.31, 0.35, mn);
  scatterAdd(0.0, q0 + gBend, vec3(9.5, 4.5, 13.5), PAD_R);
  scatterAdd(1.0, q0 + gBend, vec3(0.0), PAD_R);
  scatterFrames(vec3(0.3, 0.2, 0.1), 1.0, 0.0);
  Surf r = scatterSurf(q0, 0.42 * uDepth);

  // green all the way down: a little deeper between cushions, brightest on the crowns
  float feather = vnoise(q0 * vec3(26.0, 8.0, 26.0));
  vec3 alb = mix(mix(uDeep, uMoss, 0.45), uMoss, smoothstep(0.1, 0.8, gDome));
  alb *= mix(0.8 + 0.3 * feather, 1.0, smoothstep(0.0, 0.3, gDome));       // feathery sheet moss between cushions
  float pad = smoothstep(0.0, 0.3, gDome);
  float old = smoothstep(0.60, 0.46, 0.65 * vnoise(q0 * 0.9 + 3.0) + 0.35 * vnoise(q0 * 2.6) + 0.5 * (0.5 - uAge));
  if (gW >= 0) {
    vec3 rnd = gRnd[gW];
    // each cushion its own shade, some yellower, some bluer
    alb *= mix(1.0, 0.85 + 0.3 * rnd.z, pad);
    alb *= mix(vec3(1.0), mix(vec3(1.10, 1.02, 0.75), vec3(0.85, 1.0, 0.95), rnd.y), pad * 0.6);
    old *= mix(1.0, 0.3 + 1.0 * rnd.x, pad);
  }
  alb = mix(alb, uOld * (0.6 + 0.6 * gTuft), clamp(old, 0.0, 1.0) * uAge * 1.6);
  // leafy grain: the tufts' tips are yellow-green, the gaps between them darker
  alb *= 1.0 + (gTuft - 0.5) * 1.3 * gFine;
  alb += vec3(0.07, 0.08, 0.01) * smoothstep(0.6, 0.9, gTuft) * gFine * (1.0 - old * uAge);
  // lichen-crusted rock past the edge of the mat, shaded where the mat overhangs it
  float rn = 0.6 * vnoise(q0 * 3.0) + 0.4 * vnoise(q0 * 11.0);
  vec3 rock = vec3(0.15, 0.16, 0.16) * (0.6 + 0.8 * rn);
  rock = mix(rock, vec3(0.30, 0.35, 0.28), smoothstep(0.5, 0.6, vnoise(q0 * 4.0 + 4.0)) * 0.7);
  rock *= 0.4 + 0.6 * smoothstep(0.31, 0.22, mn);
  alb = mix(rock, alb, gMat);

  float cav = mix(1.0, smoothstep(0.25, 0.6, r.h), gMat);
  alb *= mix(0.55, 1.0, cav);
  float dif = surfDiffuse(r, 0.3);
  vec3 amb = surfAmbient(r, mix(0.7, 1.0, cav), vec3(0.42, 0.48, 0.46), vec3(0.18, 0.22, 0.13));
  vec3 col = alb * (amb + dif * 1.1 * uLightColor);

  // velvet: the leaf tips catch light at grazing angles
  float lit = surfLit(r);
  float ndv = max(dot(r.N, r.V), 0.0);
  float fuzz = pow(1.0 - ndv, 2.5);
  col += fuzz * uVelvet * (0.25 * lit + 0.06) * cav * gMat * mix(uMoss, vec3(0.8, 0.9, 0.5), 0.4) * uLightColor;

  // dew: beads sitting on the tufts, each one a tiny mirror with its own tilt, winking slowly
  vec3 dq = q0 * 22.0;
  vec3 di = floor(dq);
  vec3 dr = hash33(di);
  float bead = 1.0 - smoothstep(0.10, 0.22, length(dq - di - 0.3 - 0.4 * dr));
  bead *= step(1.0 - 0.45 * uDew, hash13(di + 5.5)) * gMat;
  bead *= 1.0 - smoothstep(0.02, 0.05, gPx);
  vec3 bn = normalize(r.N + (dr - 0.5) * 1.1);
  float wink = 0.65 + 0.35 * sin(uTime * (1.0 + 1.5 * dr.x) + 40.0 * dr.y);
  float glint = pow(max(dot(bn, r.H), 0.0), 60.0) * 2.2 * smoothstep(-0.1, 0.3, dot(r.Ng, r.L)) * r.shadow;
  col += bead * (glint * wink * uLightColor + 0.10 * vec3(0.7, 0.85, 1.0) * cav);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
