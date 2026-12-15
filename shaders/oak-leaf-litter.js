import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'oak-leaf-litter',
  name: 'Oak Leaf Litter',
  family: 'Shenandoah: forest floor',
  tagline: 'October on the trail: white oak, red oak and maple leaves fallen in layers, curled at the edges, the damp ones dark underneath',
  concepts: ['scattered 3D cells with tangent-plane leaf frames', 'lobed leaf outlines (pinnate oak, palmate maple) with veins', 'three stacked layers, the highest leaf winning', 'crumple noise, face-down undersides, skeletonised bottom layer', 'height-field bump + self-shadow toward the light', 'thin-leaf translucency when back-lit', 'cavity occlusion'],
  perf: 'Two height samples per pixel (1 + 1 shadow), bump from screen derivatives; one value-noise lookup each; 24 cells are hashed once per pixel and culled to the few leaves that can reach it.',
  background: '#15130f',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uTan: { type: 'color', value: '#b7935f', label: 'Oak tan' },
    uRust: { type: 'color', value: '#94562c', label: 'Rust' },
    uRed: { type: 'color', value: '#a23a26', label: 'Maple red' },
    uGold: { type: 'color', value: '#c9a03c', label: 'Gold' },
    uDamp: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Damp under-layer' },
    uStir: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Leaves stirring' },
    uOutlineColor: { type: 'color', value: '#120d08', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uTan;
uniform vec3 uRust;
uniform vec3 uRed;
uniform vec3 uGold;
uniform float uDamp;
uniform float uStir;

#define SCATTER_N 10
#define SCATTER_REACH 0.18
#define SCATTER_SHADOW_STEPS 1
#define SCATTER_SHADOW_HARD 5.0
#define SCATTER_STEEP 2.5
#define LEAF_R 0.62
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

// what the pixel's own height lookup hit
int gW;          // leaf slot, -1 = bare ground
vec2 gUV;
float gS;        // distance inside the leaf's edge
float gVein;

// a leaf in its own frame: stem at -x, tip at +x. Returns > 0 inside.
float leafShape(vec2 uv, vec3 rnd, out float vein) {
  float s;
  if (rnd.y < 0.2) {
    // maple: five pointed lobes fanning from where the stem joins
    vec2 p = uv + vec2(0.3, 0.0);
    float r = length(p) / 1.3;
    float k = atan(p.y, p.x) / 0.9;
    float ak = abs(k);
    float f = abs(fract(k + 0.5) - 0.5) * 2.0;              // 0 on a lobe's axis, 1 in the sinus
    float len = mix(1.0, 0.58, smoothstep(1.2, 2.0, ak));    // the two basal lobes are short
    float R = len * mix(1.0, 0.42, pow(f, 0.8));
    R += 0.10 * len * (abs(fract(f * 2.5) - 0.5) - 0.25);   // teeth
    R *= 1.0 - smoothstep(2.45, 2.9, ak);                    // the notch at the stem
    s = (R - r) * 0.8;
    vein = (1.0 - smoothstep(0.008, 0.03, r * f * 0.45)) * step(ak, 2.5);
    s = max(s, min(0.022 - abs(uv.y), -p.x) * step(-1.05, uv.x));   // stem
  } else {
    // oak: a long blade with lobes down both sides; white oak rounded, red oak pointed
    float y = abs(uv.y);
    float t = clamp((uv.x + 0.8) / 1.78, 0.0, 1.0);
    float env = 1.3 * pow(t, 0.55) * pow(1.0 - t, 0.45);
    float ph = t * 10.5 + 0.5 * sin(t * 7.0 + rnd.x * 6.0) + 0.9 * step(0.0, uv.y);
    float lobe = abs(cos(ph));
    float sharp = rnd.y < 0.68 ? 0.45 : 1.6;
    s = env * mix(0.42, 1.0, pow(lobe, sharp)) - y;
    vein = max(1.0 - smoothstep(0.008, 0.026, y), 0.7 * pow(abs(cos(ph - y * 2.6)), 24.0) * smoothstep(0.0, 0.1, s));
    s = max(s, min(0.022 - y, -0.75 - uv.x) * step(-1.1, uv.x));    // stem
  }
  return s;
}

float heightAt(vec3 p) {
  float h = 0.05;
  float crumple = vnoise(p * 4.5) - 0.5;
  if (gRecord) gW = -1;
  for (int n = 0; n < gCount; n++) {
    vec3 l = scatterUV(n, p, LEAF_R);
    if (l.z < 0.06 || dot(l.xy, l.xy) > 1.5) continue;
    vec3 rnd = gRnd[n];
    float vein;
    float s = leafShape(l.xy, rnd, vein);
    if (s <= 0.0) continue;
    float m = smoothstep(0.0, 0.04, s);
    float curl = 1.0 - smoothstep(0.0, 0.28, s);
    float layer = 0.10 + 0.24 * gCell[n].w + 0.22 * rnd.z;
    float eh = layer + 0.20 * curl * (0.3 + rnd.x) + 0.04 * sin(l.x * 4.0 + rnd.x * 6.0) - 0.05 * vein
             + 0.16 * crumple * (rnd.x > 0.5 ? 1.0 : -1.0);
    eh = clamp(eh, 0.06, 1.0);
    float hh = eh * m;
    if (hh > h) {
      h = hh;
      if (gRecord) { gW = n; gUV = l.xy; gS = s; gVein = vein; }
    }
  }
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 1.7 + vec3(0.31, 0.17, 0.5);
  scatterInit(q0);
  float fine = 1.0 - smoothstep(0.02, 0.07, gPx);
  vec3 axis = vec3(0.3, 0.2, 0.1);
  scatterAdd(0.0, q0, vec3(9.5, 4.5, 13.5), LEAF_R);
  scatterAdd(1.0, q0, vec3(5.2, 11.4, 3.3), LEAF_R);
  scatterAdd(2.0, q0, vec3(0.0), LEAF_R);
  scatterFrames(axis, 1.0, 0.07 * uStir);      // only the upper leaves stir
  Surf r = scatterSurf(q0, 0.24 * uDepth);

  // leaf mould under everything
  // old leaves gone to mould under everything: brown blotches, never bare black
  float soilN = 0.6 * vnoise(q0 * 5.0) + 0.4 * vnoise(q0 * 17.0);
  vec3 mould = mix(srgbToLinear(vec3(0.24, 0.17, 0.12)), srgbToLinear(vec3(0.46, 0.34, 0.22)), smoothstep(0.3, 0.7, soilN));
  vec3 alb = mould;
  float top = 0.0, damp = 0.5 * uDamp;
  if (gW >= 0) {
    vec3 rnd = gRnd[gW];
    bool maple = rnd.y < 0.2;
    float k = rnd.x;
    vec3 c = maple
      ? (k < 0.45 ? uRed : (k < 0.8 ? uGold : mix(uRed, uGold, 0.5)))
      : (k < 0.40 ? uTan : (k < 0.66 ? srgbToLinear(vec3(0.42, 0.28, 0.17)) : (k < 0.92 ? uRust : uGold * 0.85)));
    c *= 0.8 + 0.4 * fract(rnd.z * 7.3);
    vec3 brown = srgbToLinear(vec3(0.33, 0.20, 0.11));
    // blotches where the leaf is going brown, freckles, a drier edge, paler veins
    float mott = vnoise(q0 * 6.0 + rnd * 4.0);
    c = mix(c, brown, smoothstep(0.45, 0.8, mott) * 0.75);
    float freck = vnoise(q0 * 30.0 + rnd * 3.0);
    c *= 1.0 - 0.45 * smoothstep(0.68, 0.85, freck) * fine;
    c = mix(c, brown * 0.8, (1.0 - smoothstep(0.0, 0.16, gS)) * 0.55);
    // some lie face-down: the underside is paler and greyer, its veins standing dark
    float down = step(0.72, fract(rnd.z * 13.7));
    c = mix(c, mix(vec3(luma(c)) * vec3(1.08, 1.0, 0.86), c, 0.5) * 1.08 + 0.01, down);
    c = mix(c, mix(c * 1.3 + 0.04, c * 0.6, down), gVein * 0.6 * fine);
    top = min(gCell[gW].w, 1.0);
    // the bottom layer is rotting to lace: the blade goes, the veins stay
    float lace = smoothstep(0.42, 0.6, vnoise(q0 * 15.0 + rnd * 2.0)) * (1.0 - gVein) * (1.0 - top);
    c = mix(c, mould * 0.55, lace * 0.85);
    // the buried layer is wet: darker, richer, glossy
    vec3 wetC = c * c * 1.1 + c * 0.12;
    c = mix(c, mix(c * 0.6, wetC * 0.7, uDamp), 1.0 - top);
    damp = (1.0 - top) * uDamp;
    alb = c;
  }

  float cav = smoothstep(0.0, 0.45, r.h);
  alb *= mix(0.5, 1.0, cav);
  float dif = surfDiffuse(r, 0.2);
  vec3 amb = surfAmbient(r, cav, vec3(0.42, 0.44, 0.48), vec3(0.24, 0.19, 0.13));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);

  // light coming through a thin dry leaf from behind
  float thru = max(dot(-r.Ng, r.L), 0.0) * top;
  col += alb * alb * 1.6 * thru * 0.35 * uLightColor;

  float lit = surfLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * lit * mix(pow(ndh, 18.0) * 0.05, pow(ndh, 70.0) * 0.45, damp);
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.07 * cav * vec3(0.6, 0.66, 0.8);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
