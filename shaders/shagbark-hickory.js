import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'shagbark-hickory',
  name: 'Shagbark Hickory',
  family: 'Shenandoah: bark & wood',
  tagline: 'Long grey strips sprung loose at both ends and curling off the trunk like shingles in a storm, each one throwing a shadow into the dark gap behind it',
  concepts: ['few long stretched cell strips, each ramping outward like a loose shingle', 'lower ends curl off the trunk over the next strip, with cast shadow and soft occlusion beneath', 'box projection (two planar patterns cross-faded by normal)', 'parallax relief march', 'hard self-shadowing', 'sun-bleached tips and warm bark behind', 'moving canopy dapple'],
  perf: 'Up to 14 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), each only distances to 8 cells hashed once per pixel (twice in the cross-fade bands); four value noises for bend, grain, blotches and dapple.',
  background: '#1a241f',
  floor: { uScale: 0.7, uDepth: 0.7 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uBark: { type: 'color', value: '#5b564f', label: 'Strip grey' },
    uUnder: { type: 'color', value: '#3f2a1f', label: 'Behind the strips' },
    uCurl: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Curl' },
    uLength: { type: 'float', value: 1.0, min: 0.4, max: 2, step: 0.01, label: 'Strip length' },
    uDapple: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Canopy dapple' },
    uOutlineColor: { type: 'color', value: '#0c0f0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uBark;
uniform vec3 uUnder;
uniform float uCurl;
uniform float uLength;
uniform float uDapple;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 7.0
#define RELIEF_EPS 0.015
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
float gStretch;

vec3 toPat(vec3 p, int a) {
  vec3 s = proj(p, a);
  return vec3(s.x + gBend, s.y * gStretch, s.z);
}
// x = height, y = position along the strip -1..1, z = strip body 0..1 (0 in the gap), w = lift 0..1
vec4 plateAx(vec3 p, int a, int base, out float rnd1) {
  vec3 s = toPat(p, a);
  vec3 rnd, o;
  vec2 F = cells8r(s, base, rnd, o);
  rnd1 = rnd.y;
  float v = clamp(o.y * 2.0, -1.0, 1.0);                     // +1 at the top of the strip, -1 at its foot
  float e = F.y - F.x;
  // a loose shingle: held near its top, the foot springs off the trunk; some tops have sprung too
  float foot = 0.5 - 0.5 * v;
  float lift = clamp(foot * foot * foot * (0.55 + 0.45 * rnd.x) + 0.5 * step(0.7, rnd.z) * v * v * v, 0.0, 1.0) * uCurl;
  float gap = 0.012 + 0.10 * lift;                            // the gap opens a little behind a lifted end
  float body = smoothstep(gap, gap + 0.09, e);                // a thick, slightly worn edge
  float edge = (1.0 - smoothstep(0.0, 0.30, e - gap)) * (0.06 + 0.22 * lift);   // the strip cups across its width
  float rib = 0.5 + 0.5 * sin(o.x * 34.0 + 6.2832 * rnd.z);
  float h = 0.06 + body * (0.34 + 0.08 * rnd.y + 0.18 * foot + 0.31 * lift + edge * 0.30 + 0.03 * rib);
  return vec4(min(h, 1.0), v, body, lift);
}
vec4 plateAt(vec3 p, out float rnd1) {
  vec4 b = plateAx(p, gAx1, 0, rnd1);
  if (gWt2 > 0.0) { float r2; b = b * gWt1 + plateAx(p, gAx2, 8, r2) * gWt2; }
  return b;
}
float heightAt(vec3 p) { float q; return plateAt(p, q).x; }

void main() {
  float k = uScale * 2.7;
  vec3 q0 = vObjPos * k + vec3(0.31, 0.17, 0.5);
  projSetup();
  gStretch = 0.19 / uLength;
  float bn = vnoise(q0 * 0.9) - 0.5;
  gBend = 0.45 * bn;
  float depth = 0.46 * uDepth;
  vec3 qm = q0 + 0.5 * reliefSlide(depth);
  cellsPrepare(toPat(qm, gAx1), 0);
  if (gWt2 > 0.0) cellsPrepare(toPat(qm, gAx2), 8);
  Relief r = reliefMarch(q0, depth);
  // far away the furrows shrink below a pixel: ease their colour toward the average so they don't sparkle
  float hh = mix(r.h, 0.62, smoothstep(0.14, 0.45, r.px));
  float rnd1;
  vec4 pl = plateAt(r.p, rnd1);
  float fine = 1.0 - smoothstep(0.015, 0.05, r.px);
  vec3 s = r.p * vec3(1.0, gStretch, 1.0);

  float grain = vnoise(s * vec3(24.0, 5.0, 24.0));
  float blot = vnoise(s * vec3(4.0, 2.5, 4.0) + 3.0);
  r.N = bumpN(r.N, grain * fine * pl.z, 0.007 * uDepth);
  vec3 alb = uBark * (0.62 + 0.36 * rnd1 + 0.35 * blot + 0.5 * (grain - 0.5) * fine);
  alb = mix(alb, alb * vec3(1.12, 1.02, 0.88), smoothstep(-0.1, 0.25, bn) * 0.7);
  alb = mix(alb, alb * 1.18, pl.w * 0.7);                                   // sun-bleached lifted ends
  alb *= 1.0 - 0.50 * smoothstep(0.15, 1.0, pl.y) * pl.z;                    // soft occlusion under the strip above
  alb = mix(uUnder * (0.75 + 0.5 * blot), alb, smoothstep(0.12, 0.34, hh));  // the bark behind

  float cav = smoothstep(0.04, 0.40, hh);
  alb *= mix(0.55, 1.0, cav);
  float dif = reliefDiffuse(r, 0.2);
  float sun = mix(1.0, 0.30 + 1.0 * dapple(r.L), uDapple);
  vec3 amb = reliefAmbient(r, 0.45 + 0.55 * cav, SKY, GND);
  vec3 col = alb * (amb + dif * sun * 1.05 * uLightColor);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * pow(ndh, 16.0) * 0.05 * reliefLit(r) * sun * pl.z;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
