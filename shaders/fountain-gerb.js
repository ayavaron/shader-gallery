import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'fountain-gerb',
  name: 'Fountain Gerb',
  family: 'Pyrotechnics',
  tagline: 'A tall gerb in each object: dense silver sparks driven straight up from a white-hot throat, slowing, arcing over and raining back down under gravity',
  concepts: ['object-space ray into a 3D cell volume (true parallax depth)', 'axis-aligned billboard sheet per fountain (ray-plane hit, turns to face the ray)', 'inverse ballistics: the age of each row and the pixel position pick the one spark of that row to measure (no spark search)', 'velocity-aligned streaks', 'hot throat glow and lit plume', 'silver-to-ember cooling with per-spark burn-out', 'dark glossy body lit by the show (coloured light spill gathering on the rim)', 'wet-ground mode for the floor: the same volume as a rippled, dimmed reflection'],
  perf: 'Moderate: up to 4 cells per pixel, each one ray-plane hit and 26 row tests (a hash and a 2D segment for the rows that pass); cells the ray misses cost three hashes.',
  background: '#04050a',
  floor: { uScale: 0.6, uCount: 0.32, uWet: 1 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Speed' },
    uWet: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Wet-ground reflection' },
    uCount: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Fountains lit' },
    uSpark: { type: 'color', value: '#e6efff', label: 'Sparks' },
    uBase: { type: 'color', value: '#ffa54a', label: 'Hot base' },
    uHeight: { type: 'float', value: 1.0, min: 0.5, max: 1.25, step: 0.01, label: 'Height' },
    uOutlineColor: { type: 'color', value: '#2a3040', label: 'Outline' },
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

uniform float uCount;
uniform vec3 uSpark;
uniform vec3 uBase;
uniform float uHeight;

vec3 show(vec3 cell, float slot) {
  float lt; vec3 hs;
  cellClock(cell, slot, 16.0, lt, hs);
  vec3 h2 = hash33(cell * 2.17 + hs * 31.0);
  if (h2.z > uCount) return vec3(0.0);
  vec3 c = cell + 0.5 + (h2 - 0.5) * 0.1;
  vec3 oc = c - gO;
  float tc = dot(oc, gD);
  if (dot(oc, oc) - tc * tc > 0.25) return vec3(0.0);
  float burn = smoothstep(0.0, 0.08, lt) * (1.0 - smoothstep(0.84, 0.92, lt));
  if (burn <= 0.0) return vec3(0.0);
  vec3 e = c - gUp * 0.44;                                  // the throat
  vec3 axis = normalize(gUp + (hs - 0.5) * 0.22);
  // the spray is drawn on a sheet through the throat that turns about the fountain's axis to face the ray
  vec3 nb = gD - axis * dot(gD, axis);
  float nl = length(nb);
  nb /= max(nl, 1e-3);
  vec3 sideways = cross(axis, nb);
  float t = dot(e - gO, nb) / max(nl, 1e-3);
  vec3 x = gO + gD * t - e;
  vec2 p = vec2(dot(x, sideways), dot(x, axis));
  float facing = smoothstep(0.05, 0.25, nl) * seen(t);

  const float G = 3.6;
  const float RATE = 26.0;                                  // rows of sparks leaving per second
  const float STREAK = 0.022;
  float top = 2.3 * sqrt(uHeight) * (0.6 + 0.4 * burn);     // fastest launch speed
  float dx = top * 0.02;                         // sideways speed step between sparks of a row
  float clock = (gT + h2.x * 8.0) * RATE;
  float row0 = floor(clock);
  vec3 col = vec3(0.0);
  // one candidate per row: the age of the row and the pixel's position give the sideways speed
  // a spark would need to be here, which picks the one spark of that row worth measuring
  for (int k = 0; k < 26; k++) {
    float row = row0 - float(k);
    float ar = max((clock - row - 0.5) / RATE, 0.03);
    float need = (p.y + 0.5 * G * ar * ar) / ar;            // launch speed a spark of this age needs to be this high
    float lane = floor(p.x / ar / dx + 0.5);
    if (need < top * 0.5 || need > top * 1.25 || abs(lane) > 9.5) continue;
    vec3 hh = hash33(vec3(mod(row, 512.0), lane + 8.0, h2.y * 40.0));
    float a = (clock - row - hh.x) / RATE;
    if (a <= 0.0 || hh.z > exp(-lane * lane * 0.022)) continue;     // fewer sparks out at the edges
    float vx = (lane + (hh.y - 0.5) * 0.7) * dx;
    float vy = top * (0.66 + 0.34 * fract(hh.z * 17.0 + hh.x * 5.0));
    vec2 P = vec2(vx * a, vy * a - 0.5 * G * a * a);
    vec2 back = -vec2(vx, vy - G * a) * STREAK;
    vec2 pa = p - P;
    float h = clamp(dot(pa, back) / dot(back, back), 0.0, 1.0);
    vec2 dd = pa - back * h;
    float tw = 0.55 + 0.45 * step(0.3, fract(hh.y * 31.0 + gT * 6.0));
    float lum = spark(dot(dd, dd), 0.004 * (1.0 - 0.6 * h)) * (1.0 - 0.8 * h) * tw * (1.0 - smoothstep(0.5, 1.0, a + 0.35 * hh.y - 0.15));
    col += mix(uBase, uSpark, smoothstep(0.0, 0.2, a)) * lum * 2.6;
  }
  col *= facing;
  // the throat: white-hot, with a glowing jet above it
  float h;
  float d2 = rayPoint(e, t);
  float vis = seen(t);
  col += mix(uBase, vec3(1.0), 0.6) * (spark(d2, 0.011) * 3.0 + 0.4 * exp(-d2 / 0.0012)) * vis;
  d2 = raySeg(e, e + axis * 0.2 * sqrt(uHeight), h, t);
  col += mix(uBase, uSpark, h) * (1.0 - h) * (0.7 * exp(-d2 / 0.0002) + 0.2 * exp(-d2 / 0.002)) * vis;
  spill(mix(uBase, uSpark, 0.5) * 0.36, dot(c - gO, c - gO) - tc * tc, tc);
  return col * burn;
}

void main() {
  rayInto(0.5 * uScale, vec3(0.5, 0.46, 0.55) + vec3(0.0, 0.0, 0.33) * uWet);   // wet ground: the shows sit wholly under it
  vec3 em = gather();
  vec3 col = glossBody(vec3(0.0008, 0.001, 0.0042)) + (1.0 - exp(-1.4 * em)) * (1.0 - 0.45 * uWet);
  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
