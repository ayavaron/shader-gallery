import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ghost-hemlock',
  name: 'Ghost Hemlock',
  family: 'Shenandoah: bark & wood',
  tagline: 'A hemlock the adelgid killed: bark gone, the bare wood weathered silver, split by leaning checks and grooved with beetle galleries, a few rusty bark scales still hanging on',
  concepts: ['weathered corduroy grain (sine rings bent by the check noise)', 'open drying checks (leaning tapered splits per column)', 'engraved beetle galleries (meandering egg gallery + side tracks per column)', 'remnant bark-scale plateaus', 'box projection (two planar patterns cross-faded by normal)', 'parallax relief march with self-shadowing', 'silver anisotropic sheen', 'moving canopy dapple'],
  perf: 'Up to 13 height samples per pixel (5 march + 2 refine, 4 normal, 2 shadow) of one value noise and two hashes each (twice in the cross-fade bands); four value noises for colour, bend and dapple.',
  background: '#232c33',
  floor: { uScale: 0.7, uDepth: 0.7, uScales: 0.0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uSilver: { type: 'color', value: '#9b9a93', label: 'Weathered silver' },
    uRust: { type: 'color', value: '#5e3829', label: 'Remnant bark' },
    uChecks: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Checks' },
    uGalleries: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Beetle galleries' },
    uScales: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Bark scales left' },
    uDapple: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Canopy dapple' },
    uOutlineColor: { type: 'color', value: '#0c0f0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSilver;
uniform vec3 uRust;
uniform float uChecks;
uniform float uGalleries;
uniform float uScales;
uniform float uDapple;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.012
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

float gBend;
float gGrain;  // fades the corduroy out where it would alias

// x = height, y = check 0..1, z = gallery 0..1, w = bark scale 0..1; grain = corduroy 0..1
vec4 snagAx(vec3 p, int a, out float grain) {
  vec3 s = proj(p, a);
  s.x += gBend;
  float n = vnoise(vec3(s.x * 0.75, s.y * 0.2, s.z));
  // open checks follow the spiral grain: long splits leaning about 12 degrees, widest at mid-length
  float sx = (s.x + 0.21 * s.y) * 0.62;
  float cc = floor(sx);
  float h2 = hash13(vec3(cc, s.z, 9.0));
  float win = sin(s.y * (0.16 + 0.10 * h2) + h2 * 50.0);
  float cw = 0.085 * smoothstep(0.0, 0.9, win) * uChecks;
  float cd = abs(sx - cc - 0.5 - 0.22 * sin(s.y * 0.45 + h2 * 20.0) - 0.4 * (h2 - 0.5)) / 0.62;
  float chk = 1.0 - min(cd / max(cw, 1e-4), 1.0);
  // corduroy: the soft spring wood has weathered away between the hard rings
  grain = 0.5 + (0.5 * sin(6.2832 * s.x * 2.2 + 11.0 * n) + 0.22 * sin(6.2832 * s.x * 6.7 + 26.0 * n)) * gGrain;
  // remnant bark: a few long scales still stuck on
  float bs = smoothstep(0.0, 0.03, n - 0.87 + 0.16 * uScales) * step(0.001, uScales);
  // galleries: in some columns an egg gallery meanders up the stem, and short larval tracks leave it sideways
  float col = floor(s.x * 0.45);
  float hc = hash13(vec3(col, s.z, 5.0));
  float xc = (col + 0.5 + 0.26 * sin(s.y * 0.85 + hc * 40.0) + 0.09 * sin(s.y * 2.3 + hc * 17.0)) / 0.45;
  float d = abs(s.x - xc);
  float on = step(0.45, hc) * smoothstep(-0.2, 0.3, sin(s.y * 0.21 + hc * 30.0));
  float side = (1.0 - smoothstep(0.10, 0.30, abs(sin(s.y * 5.5 + 3.0 * d + 6.0 * hc)))) * smoothstep(0.62, 0.30, d) * step(0.06, d);
  float gal = max(1.0 - smoothstep(0.045, 0.085, d), side) * on * uGalleries * (1.0 - bs);
  float wood = 0.55 + 0.13 * grain - 0.53 * chk - 0.26 * gal * (1.0 - chk);
  return vec4(mix(wood, 0.86 + 0.12 * grain, bs), chk, gal, bs);
}
vec4 snagAt(vec3 p, out float grain) {
  vec4 b = snagAx(p, gAx1, grain);
  if (gWt2 > 0.0) { float g2; b = b * gWt1 + snagAx(p, gAx2, g2) * gWt2; grain = grain * gWt1 + g2 * gWt2; }
  return b;
}
float heightAt(vec3 p) { float g; return snagAt(p, g).x; }

void main() {
  float k = uScale * 6.0;
  vec3 q0 = vObjPos * k + vec3(0.31, 0.17, 0.5);
  projSetup();
  float bn = vnoise(q0 * vec3(0.4, 0.15, 0.4)) - 0.5;
  gBend = 0.7 * bn;
  gGrain = 1.0 - smoothstep(0.05, 0.16, length(fwidth(q0)));
  Relief r = reliefMarch(q0, 0.30 * uDepth);
  // far away the furrows shrink below a pixel: ease their colour toward the average so they don't sparkle
  float hh = mix(r.h, 0.62, smoothstep(0.14, 0.45, r.px));
  float grain;
  vec4 w = snagAt(r.p, grain);
  float fine = 1.0 - smoothstep(0.03, 0.10, r.px);
  vec3 s = r.p;

  float hair = vnoise(s * vec3(17.0, 1.2, 17.0));
  r.N = bumpN(r.N, hair * fine, 0.004 * uDepth);
  // silver where the weather reaches, darker in the soft-wood grooves, warmer where the rain misses
  vec3 alb = uSilver * (0.58 + 0.50 * grain + 0.25 * (hair - 0.5) * fine);
  alb = mix(alb, alb * vec3(1.02, 0.90, 0.76), smoothstep(-0.05, 0.25, bn) * 0.6);
  alb *= 0.66 + 0.62 * vnoise(s * vec3(3.2, 0.22, 3.2) + 2.0);                // long weathered streaks
  alb = mix(alb, vec3(0.13, 0.085, 0.055), w.z * 0.9);       // frass-stained galleries
  alb = mix(alb, vec3(0.035, 0.032, 0.03), smoothstep(0.0, 0.5, w.y));             // open checks go black
  alb = mix(alb, uRust * (0.45 + 0.6 * hair) * (0.8 + 0.4 * grain), w.w);

  float cav = smoothstep(0.10, 0.55, hh);
  alb *= mix(0.45, 1.0, cav);
  float dif = reliefDiffuse(r, 0.2);
  float sun = mix(1.0, 0.30 + 1.0 * dapple(r.L), uDapple);
  vec3 amb = reliefAmbient(r, cav, SKY * vec3(0.95, 1.0, 1.12), GND);
  vec3 col = alb * (amb + dif * sun * 1.05 * uLightColor);

  // weathered fibres catch the light in a streak across the grain
  vec3 T = normalize(mat3(modelMatrix) * (gAx1 == 1 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0)));
  float th = dot(T, r.H);
  float aniso = pow(sqrt(max(1.0 - th * th, 0.0)), 40.0);
  col += uLightColor * uSilver * aniso * 0.14 * reliefLit(r) * sun * (1.0 - w.w) * (1.0 - w.y) * (0.5 + grain);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
