import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ring-palm',
  name: 'Ring & Palm',
  family: 'Fireworks',
  tagline: 'Ring shells open as flat hoops of stars tilted every which way, a second ring inside each, between palm shells: a thick golden comet trunk and a few heavy fronds arcing over',
  concepts: ['object-space ray into a 3D cell volume (true parallax depth)', 'rings as stars on a tilted plane, found by ray-sphere hit and angle lookup (true perspective ellipses)', 'palm fronds as ballistic arcs of chained exact ray-to-segment strokes', 'tapered stroke width and glitter along the fronds', 'rising comet trunk that lingers', 'colour change, droop and fade per shell', 'dark glossy body lit by the show (coloured light spill gathering on the rim)', 'wet-ground mode for the floor: the same volume as a rippled, dimmed reflection'],
  perf: 'Moderate: up to 4 cells per pixel; a ring cell is 4 star lookups, a palm cell 21 short segment tests (7 fronds x 3); cells the ray misses cost three hashes.',
  background: '#04050d',
  floor: { uScale: 0.6, uShells: 0.32, uWet: 1 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Speed' },
    uWet: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Wet-ground reflection' },
    uShells: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Shells in the air' },
    uRingA: { type: 'color', value: '#b65cff', label: 'Ring colour A' },
    uRingB: { type: 'color', value: '#2fe6c0', label: 'Ring colour B' },
    uPalm: { type: 'color', value: '#ffb040', label: 'Palm gold' },
    uOutlineColor: { type: 'color', value: '#252a55', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
#define SLOTS 2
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
uniform vec3 uRingA;
uniform vec3 uRingB;
uniform vec3 uPalm;

// n stars evenly round a hoop of radius R in the plane of e1, e2
vec3 ring(vec3 ce, float R, vec3 e1, vec3 e2, float n, float seed, float tau, vec3 c1, vec3 c2, float r0) {
  vec3 col = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec3 u; float t;
    if (shellHit(ce, R, float(i) * 2.0 - 1.0, r0 * 5.0, u)) {
      float id = floor(atan(dot(u, e2), dot(u, e1)) / 6.2832 * n + 0.5);
      float ang = id * 6.2832 / n;
      float k = hash13(vec3(mod(id, n) + 3.0, seed, 7.0));
      float d2 = rayPoint(ce + R * (e1 * cos(ang) + e2 * sin(ang)), t);
      float a = tau + (k - 0.5) * 0.12;
      float lum = (1.0 - smoothstep(0.7, 1.0, a)) * (0.75 + 0.25 * sin(gT * 29.0 + k * 60.0));
      col += mix(c1, c2, smoothstep(0.4, 0.55, a)) * spark(d2, r0) * lum * seen(t);
    }
  }
  return col;
}

vec3 gC;
float gSz;
vec3 frondAt(vec3 s, float a) { return gC + (s * 0.33 * (1.0 - exp(-4.5 * a)) - gUp * 0.2 * a * a) * gSz; }

vec3 show(vec3 cell, float slot) {
  #define PERIOD 6.5
  #define LIFT 0.05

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

  float r0 = 0.006;
  bool isPalm = hs.z < 0.5;
  vec3 gold = uPalm;
  float launch = isPalm ? 0.2 : 0.12;
  vec3 col = vec3(0.0);
  float tau = (lt - launch) / 0.76;
  if (tau > 1.0) return col;
  // the climb: a thin ember for rings, a thick glittering trunk for palms that lingers after the break
  float s = max(1.0 - lt / launch, 0.0);
  vec3 p = c - gUp * 0.42 * size * s * s;
  if (isPalm) {
    float d2 = raySeg(c - gUp * 0.42 * size, p, h, t);
    float gl = 0.6 + 0.8 * hash13(vec3(floor(h * 40.0 * (1.0 - s * s)), floor(gT * 10.0), h2.x * 50.0));
    float w = tau < 0.0 ? 0.1 + 0.9 * pow(h, 3.0) : exp(-6.0 * tau) * (0.1 + 0.9 * h);
    col += mix(vec3(1.0, 0.4, 0.1), gold, h) * spark(d2, r0 * (0.8 + 1.4 * h)) * w * gl * seen(t) * 1.6;
  } else if (tau < 0.0) {
    float d2 = raySeg(p - gUp * (0.02 + 0.09 * s), p, h, t);
    col += vec3(1.0, 0.62, 0.28) * spark(d2, r0 * (0.3 + 0.6 * h)) * h * h * seen(t);
  }
  if (tau < 0.0) return col;

  vec3 ce = c - gUp * 0.07 * tau * tau;
  vec3 tint;
  if (isPalm) {
    tint = gold;
    gC = c;
    gSz = size;
    vec3 e1 = normalize(cross(gUp, vec3(0.31, 0.17, 0.93)));
    vec3 e2 = cross(gUp, e1);
    float a0 = max(tau - 0.6, 0.0);
    float fade = 1.0 - smoothstep(0.65, 1.0, tau);
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      float az = (fi + hs.x + 0.5 * fract(hs.y * 13.0 + fi * 0.618)) * 0.8976;
      float el = 0.35 + 0.5 * fract(hs.y * 29.0 + fi * 0.382);
      vec3 sd = (e1 * cos(az) + e2 * sin(az)) * cos(el) + gUp * sin(el);
      vec3 P0 = frondAt(sd, a0);
      float best = 0.0, bw = 0.0;
      for (int j = 0; j < 3; j++) {
        vec3 P1 = frondAt(sd, mix(a0, tau, float(j + 1) / 3.0));
        float d2 = raySeg(P0, P1, h, t);
        float w = (float(j) + h) / 3.0;                  // 0 at the oldest ember, 1 at the burning tip
        float lum = spark(d2, r0 * (0.6 + 2.2 * w)) * (0.12 + 0.88 * w * w) * seen(t);
        if (lum > best) { best = lum; bw = w; }
        P0 = P1;
      }
      float gl = 0.65 + 0.7 * hash13(vec3(floor(bw * 30.0), fi, floor(gT * 10.0)));
      col += mix(vec3(1.0, 0.35, 0.08), mix(gold, vec3(1.0), 0.25 * bw), bw) * best * gl * fade * 2.2;
    }
  } else {
    vec3 c1 = hs.x < 0.5 ? uRingA : uRingB, c2 = hs.x < 0.5 ? uRingB : uRingA;
    if (fract(hs.x * 5.0) < 0.3) c2 = vec3(1.0, 0.8, 0.45);
    tint = c1;
    vec3 nrm = normalize(h2 - 0.5 + vec3(0.013, 0.021, 0.034));
    vec3 e1 = normalize(cross(nrm, vec3(0.31, 0.17, 0.93)));
    vec3 e2 = cross(nrm, e1);
    float R = (0.29 + 0.05 * h2.x) * size * (1.0 - exp(-5.0 * tau));
    col += ring(ce, R, e1, e2, 48.0, hs.y * 57.0, tau, c1, c2, r0);
    col += ring(ce, R * 0.55, e1, e2, 26.0, hs.y * 57.0 + 4.0, tau, c2, vec3(1.0, 0.95, 0.85), r0);
    col *= 1.7 + 3.0 * exp(-7.0 * tau);
  }
  float vis = seen(tc);
  col += vec3(1.0, 0.92, 0.8) * exp(-18.0 * tau) * pow(max(1.0 - b2 / 0.06, 0.0), 6.0) * vis;
  spill(tint * (0.28 * (1.0 - tau) + 0.5 * exp(-9.0 * tau)), b2 / (size * size), tc);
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
