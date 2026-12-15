import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'tulip-poplar-bark',
  name: 'Tulip Poplar Bark',
  family: 'Shenandoah: bark & wood',
  tagline: 'The straight grey column of the cove forest: light ridges braided into a tight net of long diamonds, with chalk-white furrow floors between them',
  concepts: ['two crossing diagonal furrow families (diamond lattice)', 'box projection (two planar patterns cross-faded by normal)', 'parallax relief march', 'self-shadowing toward the light', 'whitish furrow floors by depth', 'per-pixel noise warp of the lattice', 'green algae film', 'moving canopy dapple'],
  perf: 'Up to 14 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), each two fracts and a sine with no noise (twice in the cross-fade bands); five value noises for warp, colour and dapple.',
  background: '#18241f',
  floor: { uScale: 0.7, uDepth: 0.7, uAlgae: 0.25 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uBark: { type: 'color', value: '#a3a198', label: 'Ridge grey' },
    uFurrow: { type: 'color', value: '#e2dccb', label: 'Furrow floor' },
    uBraid: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Irregularity' },
    uAlgae: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Green algae' },
    uDapple: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Canopy dapple' },
    uOutlineColor: { type: 'color', value: '#0c0f0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uBark;
uniform vec3 uFurrow;
uniform float uBraid;
uniform float uAlgae;
uniform float uDapple;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.02
#define RELIEF_MINCOS 0.55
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

vec2 gWarp;   // slow warps, sampled once per pixel, that bend the diagonals and stretch the diamonds

// x = height, y = distance from the nearest furrow line 0..1
vec2 barkAx(vec3 p, int a) {
  vec3 s = proj(p, a);
  float c = s.x + gWarp.y;
  float v = s.y * 0.20 + gWarp.x;
  // two families of steep diagonals; every crossing fences off a long diamond
  float f = min(abs(fract(c + v) - 0.5), abs(fract(c - v + 0.37) - 0.5)) * 2.0;
  float wall = clamp((f - 0.07) / 0.26, 0.0, 1.0);          // flat chalky floor, then the wall
  float ridge = wall * (1.8 - 0.8 * wall);                    // rounded ridge top
  float vary = 0.5 + 0.5 * sin(c * 2.1 + v * 5.3 + s.z);      // neighbours of slightly different heights
  return vec2(0.10 + ridge * (0.66 + 0.24 * vary), f);
}
vec2 barkAt(vec3 p) {
  vec2 b = barkAx(p, gAx1);
  if (gWt2 > 0.0) b = b * gWt1 + barkAx(p, gAx2) * gWt2;
  return b;
}
float heightAt(vec3 p) { return barkAt(p).x; }

void main() {
  float k = uScale * 6.5;
  vec3 q0 = vObjPos * k + vec3(0.31, 0.17, 0.5);
  projSetup();
  float n1 = vnoise(q0 * vec3(0.5, 0.14, 0.5)), n2 = vnoise(q0 * 0.33 + 2.6);
  gWarp = uBraid * vec2(1.6 * (n1 - 0.5), 1.1 * (n2 - 0.5));
  Relief r = reliefMarch(q0, 0.34 * uDepth);
  // far away the furrows shrink below a pixel: ease their colour toward the average so they don't sparkle
  float hh = mix(r.h, 0.62, smoothstep(0.14, 0.45, r.px));
  vec2 b = barkAt(r.p);
  float fine = 1.0 - smoothstep(0.04, 0.13, r.px);
  vec3 s = r.p;

  float fib = vnoise(s * vec3(6.0, 1.4, 6.0));
  r.N = bumpN(r.N, fib * fine, 0.005 * uDepth);
  vec3 alb = uBark * (0.80 + 0.45 * (n2 - 0.5) + 0.35 * (fib - 0.5) * fine);
  alb *= mix(0.50, 1.0, smoothstep(0.30, 0.80, hh));                 // shaded, weather-dark walls
  alb = mix(uFurrow * (0.80 + 0.25 * fib), alb, smoothstep(0.07, 0.13, b.y));   // the chalk-white furrow floor
  // a green algae film where the trunk stays damp
  float an = vnoise(s * 0.16 + 4.0) * 0.7 + n1 * 0.3;
  float alg = smoothstep(0.50, 0.75, an + 0.4 * (uAlgae - 0.5)) * step(0.001, uAlgae);
  alb = mix(alb, alb * vec3(0.74, 0.92, 0.60), alg * 0.7);

  float cav = smoothstep(0.05, 0.60, hh);
  alb *= mix(0.70, 1.0, cav);
  float dif = reliefDiffuse(r, 0.2);
  float sun = mix(1.0, 0.30 + 1.0 * dapple(r.L), uDapple);
  vec3 amb = reliefAmbient(r, cav, SKY, GND);
  vec3 col = alb * (amb + dif * sun * 1.05 * uLightColor);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * pow(ndh, 14.0) * 0.04 * reliefLit(r) * sun;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
