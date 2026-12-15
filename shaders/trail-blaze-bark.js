import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'trail-blaze-bark',
  name: 'Trail Blaze Bark',
  family: 'Shenandoah: bark & wood',
  tagline: 'An Appalachian Trail oak: one white two-by-six blaze brushed over rough bark, thin in the furrows and chipping off the ridge edges, with last decade\'s blaze fading beside it',
  concepts: ['stretched cell oak ridges (the chestnut-oak bark, shallower)', 'box projection (two planar patterns cross-faded by normal)', 'parallax relief march', 'self-shadowing toward the light', 'paint mask driven by relief (thin in furrows, chipped at ridge edges)', 'fixed object-space blaze rectangles on the +Z side', 'paint sheen vs matte bark', 'moving canopy dapple'],
  perf: 'Up to 13 height samples per pixel (5 march + 2 refine, 4 normal, 2 shadow), each only distances to 8 cells hashed once per pixel (twice in the cross-fade bands); five value noises for bend, bark colour, paint chips and dapple.',
  background: '#1a251e',
  floor: { uScale: 0.7, uDepth: 0.7, uBlaze: 0.0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Bark scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uBark: { type: 'color', value: '#5c574f', label: 'Bark' },
    uPaint: { type: 'color', value: '#f3f0e6', label: 'Blaze paint' },
    uBlaze: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Blaze size (0 = none)' },
    uWear: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Paint wear' },
    uOld: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Old blaze' },
    uDapple: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Canopy dapple' },
    uOutlineColor: { type: 'color', value: '#0c0f0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uBark;
uniform vec3 uPaint;
uniform float uBlaze;
uniform float uWear;
uniform float uOld;
uniform float uDapple;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.02
#define RELIEF_MINCOS 0.55
// Jittered 3D cells. The 8 cells around the pixel are hashed once (cellsPrepare) and every later
// lookup only measures distances to them, which keeps the relief march affordable.
// Two independent lattices fit: base 0 and base 8.
vec3 gCellPos[16];
vec3 gCellRnd[16];
void cellsPrepare(vec3 x, int base) {
  vec3 b = floor(x - 0.5);
  int n = base;
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k)) + float(base) * 0.37;
    gCellPos[n] = b + vec3(float(i), float(j), float(k)) + 0.5 + (hash33(c) - 0.5) * 0.8;
    gCellRnd[n] = hash33(c + 4.7);
    n++;
  }
}
// the two nearest prepared cells: x = F1, y = F2; ni = index of the nearest
vec2 cells8(vec3 x, int base, out int ni) {
  float d1 = 9.0, d2 = 9.0;
  ni = base;
  for (int m = 0; m < 8; m++) {
    int n = base + m;
    vec3 o = gCellPos[n] - x;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; ni = n; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
}
// the same search, but carrying the nearest cell's randoms and offset along (no indexed reads afterwards)
vec2 cells8r(vec3 x, int base, out vec3 rnd, out vec3 off) {
  float d1 = 9.0, d2 = 9.0;
  rnd = vec3(0.0);
  off = vec3(0.0);
  for (int m = 0; m < 8; m++) {
    vec3 o = x - gCellPos[base + m];
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; rnd = gCellRnd[base + m]; off = o; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
}

// ---- relief kit (as in the Heightened materials family; self-contained in each file) ----
// The material is a solid 3D height field in object space. The view ray is marched a little way
// under the surface until it meets that field (parallax occlusion without UVs or vertex
// displacement), a second short march toward the light gives self-shadowing, and the gradient
// of the field gives the relief normal.
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

float heightAt(vec3 p);     // this material's height, 0 (deepest) .. 1 (top), in pattern space

struct Relief {
  vec3 p;        // pattern-space point the view ray lands on
  float h;       // height there
  vec3 N;        // world relief normal
  vec3 Ng;       // world geometric normal
  vec3 V;
  vec3 L;
  vec3 H;
  float shadow;  // 1 lit .. 0 inside a cast shadow
  float px;      // pattern units per pixel (for fading fine detail)
};

// how far the view ray slides sideways (pattern space) on its way down to full depth
vec3 reliefSlide(float depth) {
  mat3 M = mat3(modelMatrix);
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 No = normalize(Ng * M);
  vec3 Vo = normalize(inverse(M) * normalize(cameraPosition - vWorldPos));
  return -Vo * (depth / max(dot(Vo, No), RELIEF_MINCOS));
}

Relief reliefMarch(vec3 q0, float depth) {
  Relief r;
  mat3 M = mat3(modelMatrix);
  mat3 inv = inverse(M);
  r.Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) r.Ng = -r.Ng;
  r.V = normalize(cameraPosition - vWorldPos);
  r.L = normalize(uLightPos - vWorldPos);
  r.H = normalize(r.L + r.V);
  r.px = length(fwidth(q0));
  vec3 No = normalize(r.Ng * M);
  vec3 Vo = normalize(inv * r.V);
  vec3 Lo = normalize(inv * r.L);

  // view march: f is the depth fraction, 0 at the surface, 1 at full depth
  vec3 sv = -Vo * (depth / max(dot(Vo, No), RELIEF_MINCOS));
  // fewer steps where the whole relief is only a pixel or two deep on screen
  float deepPx = depth / max(r.px, 1e-5);
  int steps = clamp(int(deepPx * 1.5), 2, RELIEF_STEPS);
  float fPrev = 0.0, f = 0.0;
  float dPrev = 0.15, dCur = 0.15;     // d = how far the ray is above the relief (a guess at the surface itself)
  for (int i = 1; i <= steps; i++) {
    f = float(i) / float(steps);
    dCur = 1.0 - heightAt(q0 + sv * f) - f;
    if (dCur <= 0.0) {
      // one bisection (safe on cliffs), one secant step and a final secant estimate (exact on straight
      // slopes) pin the hit down, so walls don't show the march steps as beads
      float m = 0.5 * (fPrev + f);
      float dm = 1.0 - heightAt(q0 + sv * m) - m;
      if (dm <= 0.0) { f = m; dCur = dm; } else { fPrev = m; dPrev = dm; }
      m = fPrev + (f - fPrev) * dPrev / max(dPrev - dCur, 1e-4);
      dm = 1.0 - heightAt(q0 + sv * m) - m;
      if (dm <= 0.0) { f = m; dCur = dm; } else { fPrev = m; dPrev = dm; }
      f = fPrev + (f - fPrev) * dPrev / max(dPrev - dCur, 1e-4);
      break;
    }
    fPrev = f;
    dPrev = dCur;
  }
  r.p = q0 + sv * f;
  r.h = heightAt(r.p);

  // relief normal from the height gradient, tangent part only
  vec2 e = vec2(RELIEF_EPS, 0.0);
  vec3 g3 = (vec3(heightAt(r.p + e.xyy), heightAt(r.p + e.yxy), heightAt(r.p + e.yyx)) - r.h) / e.x;
  g3 -= No * dot(g3, No);
  r.N = normalize(normalize(No - g3 * depth) * inv);

  // self-shadow: climb from the hit point toward the light and see what stands in the way
  float cl = dot(Lo, No);
  float occ = 0.0;
  if (cl > 0.0 && deepPx > 2.0) {
    vec3 lv = Lo * (depth / max(cl, 0.3));
    float df = 1.0 - r.h;
    for (int j = 1; j <= RELIEF_SHADOW_STEPS; j++) {
      float c = df * float(j) / float(RELIEF_SHADOW_STEPS);
      occ = max(occ, (heightAt(r.p + lv * c) - r.h - c) / (0.35 + c));
    }
  }
  r.shadow = 1.0 - clamp(occ * RELIEF_SHADOW_HARD, 0.0, 1.0);
  return r;
}

// wrapped diffuse with the relief shadow and the form's own terminator
float reliefDiffuse(Relief r, float wrap) {
  float d = clamp((dot(r.N, r.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.25, 0.25, dot(r.Ng, r.L));
  return d * form * mix(1.0, r.shadow, form);
}
// hemisphere ambient on a normal bent back toward the open side in cavities
vec3 reliefAmbient(Relief r, float cavity, vec3 sky, vec3 ground) {
  vec3 nb = normalize(mix(r.Ng, r.N, cavity));
  return mix(ground, sky, nb.y * 0.5 + 0.5) * cavity;
}
// how much direct light reaches the relief surface (for highlights)
float reliefLit(Relief r) {
  return max(dot(r.N, r.L), 0.0) * r.shadow * smoothstep(-0.1, 0.2, dot(r.Ng, r.L));
}
// ---- end relief kit ----

const vec3 SKY = vec3(0.40, 0.46, 0.44);
const vec3 GND = vec3(0.20, 0.17, 0.12);
// sun flecks through a moving canopy: a light cookie projected along the light direction
float dapple(vec3 L) {
  vec3 c = vWorldPos - L * dot(vWorldPos, L);
  vec3 sway = vec3(sin(uTime * 0.7), 0.3 * sin(uTime * 0.41), cos(uTime * 0.53)) * 0.14;
  return smoothstep(0.36, 0.64, vnoise(c * 1.7 + sway + 2.0));
}
// fine bump from the screen derivatives of a height already in hand (no extra samples)
vec3 bumpN(vec3 N, float hgt, float amount) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = (r1 * dFdx(hgt) + r2 * dFdy(hgt)) * sign(det);
  return normalize(abs(det) * N - amount * g);
}

// Box projection: the bark is a carved sample, not a wrapped trunk. Each face direction sees a flat
// pattern (grain along object y; on top and bottom faces along z) and the two strongest projections
// cross-fade in a narrow band, so there are no poles and no seams.
int gAx1, gAx2;       // dominant and second axis
float gWt1, gWt2;     // their weights (gWt2 is 0 away from the bands)
vec3 proj(vec3 p, int a) {
  return a == 0 ? vec3(p.z, p.y, 7.3) : (a == 1 ? vec3(p.x, p.z, 11.7) : vec3(p.x, p.y, 3.1));
}
void projSetup() {
  vec3 w = abs(normalize(vObjNormal));
  w *= w; w *= w; w *= w;
  if (w.x >= w.y && w.x >= w.z) { gAx1 = 0; gAx2 = w.y >= w.z ? 1 : 2; }
  else if (w.y >= w.z) { gAx1 = 1; gAx2 = w.x >= w.z ? 0 : 2; }
  else { gAx1 = 2; gAx2 = w.x >= w.y ? 0 : 1; }
  float a = w[gAx1], b = max(w[gAx2] - 0.06 * a, 0.0);
  gWt1 = a / (a + b);
  gWt2 = b / (a + b);
}

float gBend;

vec3 toPat(vec3 p, int a) {
  vec3 s = proj(p, a);
  return vec3(s.x + gBend, s.y * 0.15, s.z);
}
// x = height, y = wall 0..1 (0 on the furrow floor, 1 on the ridge top), z = ridge random
vec3 barkAx(vec3 p, int a, int base) {
  vec3 s = toPat(p, a);
  vec3 rnd, off;
  vec2 F = cells8r(s, base, rnd, off);
  float wall = clamp((F.y - F.x - 0.04) / 0.34, 0.0, 1.0);
  wall = wall * (1.5 - 0.5 * wall);
  float c = abs(sin(s.y * (4.0 + 4.0 * rnd.z) + 6.2832 * rnd.x));
  float h = 0.06 + wall * (0.64 + 0.30 * rnd.y - 0.30 * (1.0 - min(c / 0.20, 1.0)));
  return vec3(h, wall, rnd.x);
}
vec3 barkAt(vec3 p) {
  vec3 b = barkAx(p, gAx1, 0);
  if (gWt2 > 0.0) b = b * gWt1 + barkAx(p, gAx2, 8) * gWt2;
  return b;
}
float heightAt(vec3 p) { return barkAt(p).x; }

// a brushed rectangle, half-size hs, its edge wobbling with the bristles
float brushRect(vec2 uv, vec2 hs, float wob) {
  vec2 d = abs(uv) - hs + wob;
  return 1.0 - smoothstep(-0.006, 0.006, max(d.x, d.y));
}

void main() {
  float k = uScale * 5.5;
  const vec3 OFF = vec3(0.31, 0.17, 0.5);
  vec3 q0 = vObjPos * k + OFF;
  projSetup();
  float bn = vnoise(q0 * 0.45) - 0.5;
  gBend = 0.8 * bn;
  float depth = 0.30 * uDepth;
  vec3 qm = q0 + 0.5 * reliefSlide(depth);
  cellsPrepare(toPat(qm, gAx1), 0);
  if (gWt2 > 0.0) cellsPrepare(toPat(qm, gAx2), 8);
  Relief r = reliefMarch(q0, depth);
  // far away the furrows shrink below a pixel: ease their colour toward the average so they don't sparkle
  float hh = mix(r.h, 0.62, smoothstep(0.14, 0.45, r.px));
  vec3 b = barkAt(r.p);
  float fine = 1.0 - smoothstep(0.02, 0.07, r.px);
  vec3 s = r.p * vec3(1.0, 0.17, 1.0);

  float fib = vnoise(s * vec3(9.0, 4.0, 9.0));
  float flake = vnoise(s * vec3(2.6, 6.0, 2.6) + 2.0);
  vec3 alb = uBark * (0.55 + 0.55 * flake + 0.45 * b.z + 0.6 * (fib - 0.5) * fine);
  alb = mix(alb, alb * vec3(1.12, 1.0, 0.86), smoothstep(-0.15, 0.2, bn));
  alb *= mix(0.62, 1.0, smoothstep(0.35, 0.95, b.y));
  alb = mix(vec3(0.17, 0.085, 0.05) * (0.6 + 0.4 * fib), alb, smoothstep(0.05, 0.26, hh));
  float moss = smoothstep(0.14, 0.30, bn + 0.3 * (flake - 0.5)) * smoothstep(0.85, 1.0, b.y);
  alb = mix(alb, vec3(0.20, 0.30, 0.10) * (0.7 + 0.6 * fib), moss * 0.3);

  // the blazes: upright rectangles at a fixed place on the +Z side of the object
  vec3 po = (r.p - OFF) / k;                     // back to object units, parallax included
  vec3 No = normalize(vObjNormal);
  if (!gl_FrontFacing) No = -No;
  float facing = smoothstep(0.15, 0.40, No.z) * step(0.001, uBlaze);
  float sz = max(uBlaze, 0.001);
  float chip = vnoise(s * vec3(1.6, 3.0, 1.6) + 3.0) * 0.6 + flake * 0.25 + fib * 0.15;
  float wob = 0.012 * (fib - 0.5) + 0.010 * (chip - 0.5);
  float rim = smoothstep(0.25, 0.60, b.y) * (1.0 - smoothstep(0.80, 1.0, b.y));      // the ridge edges, where paint lets go first
  // new blaze: a full coat on the ridge tops, thin down in the furrows, chipping at the ridge edges
  float newR = brushRect(po.xy - vec2(0.19, 0.12) * sz, vec2(0.13, 0.38) * sz, wob) * facing;
  float keepN = 1.0 - smoothstep(1.05 - 0.75 * uWear, 1.15 - 0.75 * uWear, chip + 0.40 * rim);
  float newP = newR * keepN * mix(0.55, 1.0, smoothstep(0.10, 0.50, hh));
  // old blaze: lower, off to the side, mostly flaked away and gone grey
  float oldR = brushRect(po.xy - vec2(-0.16, 0.0) * sz, vec2(0.12, 0.35) * sz, wob * 1.6) * facing * step(0.001, uOld);
  float keepO = 1.0 - smoothstep(0.10 + 0.50 * uOld, 0.22 + 0.50 * uOld, chip + 0.5 * rim);
  float oldP = oldR * keepO * smoothstep(0.35, 0.75, hh) * 0.8;
  r.N = bumpN(r.N, (0.6 * fib * fine + 0.4 * flake) * b.y * (1.0 - 0.6 * newP) + 0.5 * newP, 0.008 * uDepth);
  vec3 paint = uPaint * (0.84 + 0.16 * fib);                                                  // brush strokes
  paint *= mix(vec3(0.74, 0.72, 0.66), vec3(1.0), smoothstep(0.25, 0.8, hh));               // grime settles low
  alb = mix(alb, paint * vec3(0.72, 0.74, 0.70), oldP);
  alb = mix(alb, paint, newP);
  float painted = max(newP, oldP * 0.4);

  float cav = smoothstep(0.02, 0.60, hh);
  alb *= mix(0.55, 1.0, cav);
  float dif = reliefDiffuse(r, 0.2);
  float sun = mix(1.0, 0.30 + 1.0 * dapple(r.L), uDapple);
  vec3 amb = reliefAmbient(r, cav, SKY, GND);
  vec3 col = alb * (amb + dif * sun * 1.2 * uLightColor);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * (pow(ndh, 12.0) * 0.03 * b.y + pow(ndh, 30.0) * 0.12 * painted) * reliefLit(r) * sun;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
