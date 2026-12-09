import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sparkler',
  name: 'Sparkler',
  family: 'Pyrotechnics',
  tagline: 'One big sparkler burning down its wire inside each object: white-gold sparks shoot straight out, then fork into branches and twigs and wink out, over a glowing ember wire and warm smoke',
  concepts: ['object-space ray into a 3D cell volume (true parallax depth)', 'shell lookup of spark directions in staggered emission batches (no spark loop)', 'two-level forking: each spark splits into branches, each branch into twigs, as exact ray-to-segment streaks', 'burn point travelling down a wire with cooling afterglow', 'drifting noise smoke lit by the core', 'white-hot soft clipping', 'dark glossy body lit by the show (coloured light spill gathering on the rim)', 'wet-ground mode for the floor: the same volume as a rippled, dimmed reflection'],
  perf: 'Moderate: up to 4 cells per pixel, each 4 to 8 spark lookups with 1 to 9 short streaks apiece and two noise taps; cells the ray misses cost three hashes.',
  background: '#070504',
  floor: { uScale: 0.6, uCount: 0.32, uWet: 1 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Speed' },
    uWet: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Wet-ground reflection' },
    uCount: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Sparklers lit' },
    uSpark: { type: 'color', value: '#ffe2ae', label: 'Sparks' },
    uEmber: { type: 'color', value: '#ff5a14', label: 'Ember' },
    uFork: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Forking' },
    uOutlineColor: { type: 'color', value: '#3a2410', label: 'Outline' },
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
uniform vec3 uEmber;
uniform float uFork;

float flight(float a) { return 0.32 * a * (1.7 - 0.7 * a); }   // how far a spark of age a has flown

vec3 show(vec3 cell, float slot) {
  float lt; vec3 hs;
  cellClock(cell, slot, 11.0, lt, hs);
  vec3 h2 = hash33(cell * 2.17 + hs * 31.0);
  if (h2.z > uCount) return vec3(0.0);
  vec3 c = cell + 0.5 + (h2 - 0.5) * 0.1;
  vec3 oc = c - gO;
  float tc = dot(oc, gD);
  if (dot(oc, oc) - tc * tc > 0.25) return vec3(0.0);
  float t, h;
  float r0 = 0.0019;

  // the wire leans a little; the burn point walks down it, leaving a cooling ember
  vec3 w = normalize(gUp + (hs - 0.5) * 1.1);
  float burn = min(lt / 0.9, 1.0);
  float lit = smoothstep(0.0, 0.02, lt) * (1.0 - smoothstep(0.9, 0.92, lt));
  vec3 top = c + w * 0.11, core = c + w * (0.11 - 0.22 * burn);
  vec3 col = vec3(0.0);
  float d2 = raySeg(core, top, h, t);
  float cool = exp(-h * 0.22 * burn / 0.05) * (0.25 + 0.75 * lit) + 0.04;
  col += mix(uEmber * vec3(0.7, 0.25, 0.2), uEmber, cool) * spark(d2, 0.004) * cool * 1.5 * seen(t);
  d2 = raySeg(c - w * 0.3, core, h, t);
  col += vec3(0.09, 0.08, 0.08) * spark(d2, 0.0035) * (0.3 + 2.0 * lit * h * h * h) * seen(t);
  d2 = rayPoint(core, t);
  if (d2 > 0.16) return col;                 // nothing of a sparkler reaches further than this
  float vis = seen(t);
  float flick = 0.8 + 0.4 * hash13(vec3(floor(gT * 24.0), h2.xy * 30.0));
  col += mix(uSpark, vec3(1.0), 0.5) * (spark(d2, 0.014) * 4.0 + 0.5 * exp(-d2 / 0.0015) + 0.1 * pow(max(1.0 - d2 / 0.14, 0.0), 4.0)) * lit * flick * vis;
  // smoke climbing off the burn point, lit from below
  vec3 pc = gO + gD * tc;
  vec3 q = pc - core - gUp * 0.09;
  float sm = 0.65 * vnoise(pc * 7.0 - gUp * gT * 0.5 + h2 * 9.0) + 0.35 * vnoise(pc * 16.0 - gUp * gT * 0.8);
  col += uEmber * vec3(1.0, 0.75, 0.6) * 1.0 * 0.3 * sm * sm * pow(max(1.0 - dot(q, q) / 0.1, 0.0), 3.0) * (0.15 + 0.85 * lit) * vis;
  spill(mix(uSpark, uEmber, 0.35) * (0.05 + 0.4 * lit * flick), d2 * 1.4, t);
  if (lit <= 0.0) return col;

  // sparks leave in staggered batches; each flies straight, then forks, then the forks fork
  for (int k = 0; k < 2; k++) {
    float x = gT * 1.1 + float(k) * 0.5 + h2.x;
    float id = floor(x), age = x - id;
    vec3 hb = hash33(vec3(mod(id, 512.0), float(k) * 7.0 + 1.0, h2.y * 40.0));
    float seed = hb.x * 90.0;
    float asp = uFork > 0.01 ? 0.4 + 0.15 * hb.y : 1.2;                  // when this batch forks
    bool forked = age >= asp;
    vec3 ce = core - gUp * 0.035 * age * age;
    float fade = lit * (1.0 - smoothstep(0.85, 1.0, age));
    float Rs = flight(min(age, asp)), Rt = flight(max(age - 0.4, 0.0));
    for (int i = 0; i < 2; i++) {
      vec3 u, sh;
      float side = float(i) * 2.0 - 1.0;
      if (!forked) {
        // a long straight streak: looked up near both ends so neither is lost at the lattice seams
        float best = 0.0, bh = 0.0;
        for (int j = 0; j < 2; j++) {
          if (!shellHit(ce, mix(Rt, Rs, 0.25 + 0.55 * float(j)), side, 0.02, u)) continue;
          vec3 s = starDir(u, 3.0, seed, 0.4, sh);
          d2 = raySeg(ce + s * Rt, ce + s * Rs, h, t);
          float lum = spark(d2, r0 * (0.6 + 0.6 * h)) * (0.3 + 0.7 * h * h) * seen(t);
          if (lum > best) { best = lum; bh = h; }
        }
        col += mix(uEmber, uSpark, bh) * best * fade * 3.0;
        continue;
      }
      if (!shellHit(ce, Rs + 0.03 * uFork, side, 0.07, u)) continue;
      vec3 s = starDir(u, 3.0, seed, 0.4, sh);
      float qf = (age - asp) / (1.0 - asp);
      vec3 X = ce + s * Rs;
      d2 = rayPoint(X, t);
      if (d2 > 0.022) continue;
      col += vec3(1.0, 0.96, 0.88) * spark(d2, r0 * 1.6) * exp(-qf * 18.0) * fade * seen(t) * 1.5;
      vec3 e1 = normalize(cross(s, sh - 0.5 + vec3(0.011, 0.023, 0.037)));
      vec3 e2 = cross(s, e1);
      float lb = 0.075 * uFork;
      float g1 = min(qf / 0.45, 1.0);
      float q2 = max((qf - 0.45) / 0.55, 0.0);
      for (int b = 0; b < 3; b++) {
        float ang = float(b) * 2.094 + sh.x * 6.28;
        vec3 f = normalize(s + (e1 * cos(ang) + e2 * sin(ang)) * 0.7);
        vec3 tip = X + f * lb * g1;
        d2 = raySeg(X + f * lb * max(g1 - 0.6, q2), tip, h, t);
        col += mix(uEmber, uSpark, h) * spark(d2, r0 * (0.35 + 0.65 * h)) * (0.1 + 0.9 * h * h) * (1.0 - q2) * fade * seen(t) * 1.5;
        if (q2 > 0.0) {
          vec3 e3 = normalize(cross(f, s));
          for (int m = 0; m < 2; m++) {
            vec3 g = normalize(f + e3 * (float(m) * 1.4 - 0.7));
            d2 = raySeg(tip + g * 0.045 * uFork * max(q2 - 0.5, 0.0), tip + g * 0.045 * uFork * q2, h, t);
            col += mix(uEmber, uSpark, 0.3 + 0.7 * h) * spark(d2, r0 * (0.35 + 0.55 * h)) * (0.1 + 0.9 * h * h) * fade * seen(t) * 1.3;
          }
        }
      }
    }
  }
  return col;
}

void main() {
  rayInto(0.5 * uScale, vec3(0.5, 0.46, 0.55) + vec3(0.0, 0.0, 0.33) * uWet);   // wet ground: the shows sit wholly under it
  vec3 em = gather();
  vec3 col = glossBody(vec3(0.0035, 0.0026, 0.0023)) + (1.0 - exp(-1.4 * em)) * (1.0 - 0.45 * uWet);
  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
