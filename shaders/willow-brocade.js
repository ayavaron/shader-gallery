import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'willow-brocade',
  name: 'Willow & Brocade',
  family: 'Fireworks',
  tagline: 'Slow golden shells whose stars arc over and hang in long glittering trails like willow branches, cooling to ember, with white-gold brocade crackle twinkling among them',
  concepts: ['object-space ray into a 3D cell volume (true parallax depth)', 'ballistic star paths with drag and gravity, traced as chained exact ray-to-segment trails', 'chord pre-test per star, then a shell lookup for the crackle (no long loops)', 'hashed glitter cells along each trail, re-rolled in time', 'blinking crackle lattice', 'gold-to-ember cooling ramp', 'dark glossy body lit by the show (coloured light spill gathering on the rim)', 'wet-ground mode for the floor: the same volume as a rippled, dimmed reflection'],
  perf: 'Moderate: up to 4 cells per pixel, each 28 cheap chord tests, a few 3-stroke trails and 2 crackle lookups; cells the ray misses cost three hashes.',
  background: '#050409',
  floor: { uScale: 0.6, uShells: 0.32, uWet: 1 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Speed' },
    uWet: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Wet-ground reflection' },
    uShells: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Shells in the air' },
    uGold: { type: 'color', value: '#ffb84a', label: 'Gold' },
    uEmber: { type: 'color', value: '#e2501a', label: 'Cooling ember' },
    uGlitter: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Glitter' },
    uOutlineColor: { type: 'color', value: '#3a2a12', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
#define SLOTS 1
// ---- spark kit (shared by the Fireworks and Pyrotechnics families; self-contained in each file) ----
// The surface is a window onto a dark 3D volume divided into unit cells, and each cell stages
// one effect. The view ray is followed a couple of cells under the surface in object space (no
// UVs, no vertex displacement), so sparks sit at true depths and slide by parallax. Sparks are
// never looped over: the ray is intersected with the sphere a spark must lie on, the direction
// found there is looked up in a jittered lattice on that sphere, and the one candidate spark is
// then measured exactly against the ray.
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uWet;      // 0 = a window onto the volume, 1 = wet ground: the same volume as a rippled, dimmed reflection

vec3 gO;      // ray origin, in cells
vec3 gD;      // ray direction, unit
vec3 gUp;     // world up, in object space (gravity pulls the other way)
float gPx;    // cells per pixel
float gT;     // seconds, scaled by the speed param
float gSeed;  // differs per object, so no two objects stage the same show
vec3 gSpill;  // coloured light the shows throw on the body

vec3 show(vec3 cell, float slot);   // this material's effect for one cell (SLOTS overlapping shows per cell), as emitted light

void rayInto(float cells, vec3 offset) {
  mat3 M = mat3(modelMatrix);
  mat3 inv = inverse(M);
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 No = normalize(Ng * M);
  vec3 Vo = normalize(inv * normalize(cameraPosition - vWorldPos));
  float nv = dot(Vo, No);
  // depth exaggeration scales the sideways part of the ray: 0 = painted on, 1 = true, 2 = deep
  gD = -normalize((Vo - No * nv) * uDepth + No * max(nv, 0.25));
  gO = vObjPos * cells + offset;
  gPx = length(fwidth(vObjPos)) * cells;
  gUp = normalize(inv * vec3(0.0, 1.0, 0.0));
  gT = uTime * uSpeed;
  gSeed = fract(floor(dot(modelMatrix[3].xyz, vec3(3.7, 1.3, 2.9)) * 2.0) * 0.618) * 40.0;
  gSpill = vec3(0.0);
  // wet ground: ripples smear the reflection, mostly along the line of sight
  vec3 rip = sin(gO.yzx * 53.0 + 2.5 * sin(gO.zxy * 29.0));
  vec3 along = Vo - No * nv;
  gD = normalize(gD + uWet * (0.04 * rip.x * along + 0.008 * rip));
}

// squared distance from the ray to a point; t = how far along the ray
float rayPoint(vec3 p, out float t) {
  vec3 v = p - gO;
  t = dot(v, gD);
  return dot(v, v) - t * t;
}
// squared distance from the ray to a segment; h = 0 at a .. 1 at b
float raySeg(vec3 a, vec3 b, out float h, out float t) {
  vec3 ao = a - gO, ab = b - a;
  vec3 ap = ao - gD * dot(ao, gD), bp = ab - gD * dot(ab, gD);
  h = clamp(-dot(ap, bp) / max(dot(bp, bp), 1e-9), 0.0, 1.0);
  vec3 q = ap + bp * h;
  t = dot(ao + ab * h, gD);
  return dot(q, q);
}
// where the ray meets a sphere (side -1 near, +1 far), as a unit direction from its centre;
// rays passing just outside (within margin) get the limb direction, so glows are not cut off
bool shellHit(vec3 ce, float rho, float side, float margin, out vec3 u) {
  rho = max(rho, 1e-3);
  vec3 oc = gO - ce;
  float b = dot(oc, gD);
  float disc = b * b - dot(oc, oc) + rho * rho;
  u = vec3(0.0, 1.0, 0.0);
  if (disc < -(2.0 * rho + margin) * margin) return false;
  u = normalize(oc + gD * (side * sqrt(max(disc, 0.0)) - b));
  return true;
}
// nearest spark direction to u: one jittered spark per cell of an n x n grid on each cube face
vec3 starDir(vec3 u, float n, float seed, float jit, out vec3 h) {
  vec3 a = abs(u);
  vec3 v = u;
  float face = 0.0;
  if (a.x >= a.y && a.x >= a.z) { v = u.yzx; face = 1.0; }
  else if (a.y >= a.z) { v = u.zxy; face = 2.0; }
  float sg = v.z < 0.0 ? -1.0 : 1.0;
  vec2 g = atan(v.xy / abs(v.z)) * (0.63662 * n);        // even angles: -n/2 .. n/2
  vec2 id = clamp(floor(g), -0.5 * n, 0.5 * n - 1.0);
  h = hash33(vec3(id.x + 31.0 + 9.0 * face * sg, id.y + 17.0, seed));
  vec2 j = tan((id + 0.5 + (h.xy - 0.5) * jit) * (1.5708 / n));
  vec3 r = normalize(vec3(j, sg));
  return face > 1.5 ? r.yzx : (face > 0.5 ? r.zxy : r);
}
// a crisp spark (flat core, steep edge) with a faint halo; never thinner than a pixel (dimmed, but less than its area: sparks are far brighter than white)
float spark(float d2, float r) {
  float rr = max(r, gPx * 0.9);
  float x = d2 / (rr * rr);
  return (exp(-x * x) + 0.03 * exp(-0.5 * x)) * r / rr;
}
// sparks fade in just under the surface and out toward the back of the volume, dimming with depth
float seen(float t) {
  return smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(1.2, 1.7, t)) * (1.0 - 0.25 * clamp(t, 0.0, 1.3));
}
// each cell runs its own clock: lt = 0..1 through the current show, hs = a fresh hash per show
void cellClock(vec3 cell, float slot, float period, out float lt, out vec3 hs) {
  vec3 h = hash33(cell + 3.1 + gSeed + slot * 11.7);
  float x = gT / (period * (0.85 + 0.3 * h.x)) + h.y * 9.0 + slot * 0.5;
  float k = floor(x);
  lt = x - k;
  hs = hash33(cell * 1.31 + k * 7.77 + 0.5 + gSeed + slot * 5.3);
}
// every cell the ray crosses on its way down (at most 4), each shown once
vec3 gather() {
  vec3 cell = floor(gO);
  vec3 stp = vec3(gD.x < 0.0 ? -1.0 : 1.0, gD.y < 0.0 ? -1.0 : 1.0, gD.z < 0.0 ? -1.0 : 1.0);
  vec3 inv = 1.0 / max(abs(gD), 1e-4);
  vec3 tNext = (0.5 + stp * (0.5 - (gO - cell))) * inv;     // ray distance to the next wall on each axis
  vec3 em = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    for (int s = 0; s < SLOTS; s++) em += show(cell, float(s));
    vec3 pickAxis = step(tNext, tNext.yzx) * step(tNext, tNext.zxy);
    if (dot(tNext, pickAxis) > 1.7) break;
    cell += stp * pickAxis;
    tNext += inv * pickAxis;
  }
  return em;
}
// light a show throws around itself: a soft coloured glow where the ray passes its centre
void spill(vec3 colour, float b2, float t) {
  gSpill += colour * pow(max(1.0 - b2 / 0.24, 0.0), 2.0) * seen(t);
}
// a dark glossy body: a faint rim that is always there, the scene light as a sharp glint,
// and the shows' own colours glowing in the body and gathering along the rim
vec3 glossBody(vec3 base) {
  NPR s = nprSetup();
  float fres = pow(1.0 - s.ndv, 3.0);
  vec3 col = base * (0.4 + 0.6 * (s.N.y * 0.5 + 0.5)) * (1.0 + max(s.ndl, 0.0) * uLightColor);
  col += (base * 2.5 + vec3(0.010, 0.012, 0.018)) * (fres + 0.15 * pow(1.0 - s.ndv, 1.5)) * (1.0 - 0.7 * uWet);
  col += gSpill * (0.3 + 1.2 * fres) * (1.0 - 0.75 * uWet);
  col += (0.3 * pow(s.ndh, 160.0) + 0.02 * pow(s.ndh, 14.0) * (1.0 + 0.6 * uWet)) * step(0.0, s.ndl) * uLightColor;
  // wet ground: a fine dark grain
  col *= 1.0 - 0.35 * uWet * hash13(floor(vObjPos * 90.0));
  return col;
}
// ---- end spark kit ----

uniform float uShells;
uniform vec3 uGold;
uniform vec3 uEmber;
uniform float uGlitter;

vec3 gC;      // where the shell broke
float gG;     // gravity

// a star's path: thrown out along s, stopped by drag at radius rm, pulled down all the while
vec3 pathAt(vec3 s, float rm, float a) { return gC + s * rm * (1.0 - exp(-4.0 * a)) - gUp * gG * a * a; }

vec3 show(vec3 cell, float slot) {
  #define PERIOD 9.0
  #define LIFT 0.13

  float lt; vec3 hs;
  cellClock(cell, slot, PERIOD, lt, hs);
  vec3 h2 = hash33(cell * 2.17 + hs * 31.0);
  if (h2.z > uShells) return vec3(0.0);
  float size = 0.7 + 0.3 * h2.y;                 // shells come in different calibres
  vec3 c = cell + 0.5 + (h2 - 0.5) * 0.22 + gUp * LIFT * size;
  vec3 oc = c - gO;
  float tc = dot(oc, gD);
  float b2 = dot(oc, oc) - tc * tc;
  if (b2 > 0.23 * size * size + 0.01) return vec3(0.0);
  float t, h;

  float r0 = 0.0045;
  if (lt < 0.1) {
    float s = 1.0 - lt / 0.1;
    vec3 p = c - gUp * 0.45 * size * s * s;
    float d2 = raySeg(p - gUp * (0.02 + 0.09 * s), p, h, t);
    return uGold * spark(d2, r0 * (0.3 + 0.7 * h)) * h * h * seen(t);
  }
  float tau = (lt - 0.1) / 0.82;
  if (tau > 1.0) return vec3(0.0);
  gC = c;
  gG = 0.3;
  float seed = hs.y * 57.0;
  const float LEN = 0.8;                      // how much of its past a trail keeps glowing
  float a0 = max(tau - LEN, 0.0);
  float fadeAll = 1.0 - smoothstep(0.72, 1.0, tau);
  vec3 col = vec3(0.0);
  float reach = 0.3 * size * (1.0 - exp(-4.0 * tau)) + 0.5 * gG * tau * tau + 0.03;
  bool inReach = rayPoint(c - gUp * 0.5 * gG * tau * tau, t) < reach * reach;
  // few enough stars to visit each one: a cheap test against the trail's chord first,
  // then the trail itself as three chained strokes
  for (int i = 0; i < (inReach ? 28 : 0); i++) {
    float fi = float(i);
    vec3 hh = hash33(vec3(fi, seed, 3.0));
    float z = 1.0 - (2.0 * fi + 1.0) / 28.0;
    float az = fi * 2.39996 + seed + hh.x * 0.6;
    vec3 s = vec3(sqrt(1.0 - z * z) * vec2(cos(az), sin(az)), z);
    float rm = (0.2 + 0.1 * hh.y) * size;
    vec3 P0 = pathAt(s, rm, a0), P3 = pathAt(s, rm, tau);
    if (raySeg(P0, P3, h, t) > 0.006) continue;
    vec3 P1 = pathAt(s, rm, mix(a0, tau, 0.333)), P2 = pathAt(s, rm, mix(a0, tau, 0.667));
    float d2 = raySeg(P0, P1, h, t);
    float w = h, len = length(P1 - P0);
    float hb, tb;
    float e2 = raySeg(P1, P2, hb, tb);
    if (e2 < d2) { d2 = e2; w = 1.0 + hb; t = tb; len = length(P2 - P1); }
    e2 = raySeg(P2, P3, hb, tb);
    if (e2 < d2) { d2 = e2; w = 2.0 + hb; t = tb; len = length(P3 - P2); }
    w /= 3.0;                                                    // 0 at the oldest ember, 1 at the star
    float a = mix(a0, tau, w);
    float young = clamp(1.0 - (tau - a) / LEN, 0.0, 1.0);
    // glitter: cells along the trail, each with a glint that is re-rolled several times a second
    float ga = a * 50.0 + hh.z * 10.0;
    float roll = hash13(vec3(floor(ga), fi + seed, floor(gT * 9.0 + hh.x * 7.0)));
    float along = (fract(ga) - 0.5) / 50.0 * len * 3.0 / max(tau - a0, 1e-3);
    float glint = spark(d2 + along * along, r0) * pow(roll, 6.0) * 7.0 * uGlitter * (0.3 + 0.7 * young);
    float line = spark(d2, r0 * 0.6) * 0.8 * young * young;
    float head = spark(d2 + (1.0 - w) * (1.0 - w) * 9.0 * len * len, r0 * 1.2) * 1.6;
    col += (mix(uEmber, uGold, young) * line + mix(uGold, vec3(1.0), 0.45) * (glint + head)) * seen(t);
  }
  // brocade crackle: a lattice of points on the star sphere that blink at random late in the burn
  for (int i = 0; i < 2; i++) {
    vec3 u, sh;
    float R = 0.24 * size * (1.0 - exp(-4.0 * tau));
    vec3 ce = c - gUp * gG * tau * tau;
    if (shellHit(ce, R, float(i) * 2.0 - 1.0, 0.03, u)) {
      vec3 s = starDir(u, 10.0, seed + 3.0, 0.7, sh);
      float d2 = rayPoint(ce + s * R, t);
      float on = step(0.88, hash13(vec3(sh.xy * 40.0, floor(gT * 12.0 + sh.z * 5.0))));
      col += vec3(1.0, 0.93, 0.76) * spark(d2, r0 * 1.2) * on * 2.2 * smoothstep(0.3, 0.55, tau) * seen(t);
    }
  }
  col *= fadeAll * 1.5;
  float vis = seen(tc);
  col += vec3(1.0, 0.9, 0.7) * exp(-22.0 * tau) * pow(max(1.0 - b2 / 0.06, 0.0), 6.0) * vis;
  spill(uGold * (0.28 * fadeAll + 0.5 * exp(-9.0 * tau)), b2 / (size * size), tc);
  return col;
}

void main() {
  rayInto(0.5 * uScale, vec3(0.5, 0.46, 0.55) + vec3(0.0, 0.0, 0.33) * uWet);   // wet ground: the shows sit wholly under it
  vec3 em = gather();
  vec3 col = glossBody(vec3(0.0010, 0.0013, 0.0050)) + (1.0 - exp(-1.4 * em)) * (1.0 - 0.45 * uWet);
  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
