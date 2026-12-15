import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'black-birch-bark',
  name: 'Black Birch Bark',
  family: 'Shenandoah: bark & wood',
  tagline: 'Sweet birch: satin cherry-black bark stitched with pale horizontal lenticels, breaking into thick curling plates where the trunk is old',
  concepts: ['lenticel dashes from stretched noise, raised by derivative bump', 'age map: smooth skin to cracked 3D cell plates', 'trunk mapping (radial projection onto a cylinder)', 'parallax relief march', 'self-shadowing toward the light', 'satin clear-coat sheen with fresnel', 'cavity occlusion + bent normal', 'moving canopy dapple'],
  perf: 'Up to 13 height samples per pixel (5 march + 2 refine, 4 normal, 2 shadow), each only distances to 8 cells hashed once per pixel; five value noises for bend, age, banding, lenticels and dapple.',
  background: '#27332b',
  floor: { uScale: 0.7, uDepth: 0.6, uAge: 0.55, uWrap: 0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uBark: { type: 'color', value: '#3d1e19', label: 'Bark' },
    uLenticel: { type: 'color', value: '#94806f', label: 'Lenticels' },
    uDashes: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Lenticel count' },
    uAge: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Age (plates)' },
    uWrap: { type: 'float', value: 1, min: 0, max: 1, step: 1, label: 'Trunk wrap (0 = solid)' },
    uDapple: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Canopy dapple' },
    uOutlineColor: { type: 'color', value: '#0c0f0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uBark;
uniform vec3 uLenticel;
uniform float uDashes;
uniform float uAge;
uniform float uDapple;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.012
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

uniform float uWrap;
float gK;      // pattern units per object unit
// Trunk mapping: every point slides along its radius onto one cylinder round the object's y axis,
// so the pattern runs up and around like bark instead of being sliced like a solid block.
// uWrap 0 leaves the solid mapping (right for flat ground).
vec3 trunk(vec3 p) {
  float r = length(p.xz);
  float f = mix(1.0, 0.55 * gK / max(r, 0.18 * gK), uWrap);
  return vec3(p.x * f, p.y, p.z * f);
}

vec3 gBend;
float gOld;    // 0 smooth young skin .. 1 old and cracked, sampled once per pixel
const vec3 STRETCH = vec3(1.0, 0.55, 1.0);

// x = height, y = plate body 0..1 (0 in a crack), z = plate random
vec3 birchAt(vec3 p) {
  vec3 s = (trunk(p) + gBend) * STRETCH;
  int ni;
  vec2 F = cells8(s, 0, ni);
  float e = F.y - F.x;
  float body = mix(1.0, min(e / 0.08, 1.0), gOld);
  float lip = gOld * 0.30 * (1.0 - smoothstep(0.05, 0.40, e));     // plate edges lift
  float h = 0.08 + body * (0.52 + lip + 0.10 * gOld * gCellRnd[ni].y);
  return vec3(h, body, gCellRnd[ni].x);
}
float heightAt(vec3 p) { return birchAt(p).x; }

void main() {
  gK = uScale * 2.2;
  vec3 q0 = vObjPos * gK;
  vec3 t0 = trunk(q0);
  float n1 = vnoise(t0 * 1.3), n2 = vnoise(t0 * 0.55 + 2.6);
  gBend = vec3(0.31, 0.17, 0.5) + 0.45 * vec3(n1 - 0.5, n2 - 0.5, 0.5 - n1);
  gOld = smoothstep(0.42, 0.58, n2 * 0.8 + n1 * 0.2 + (uAge - 0.5)) * step(0.001, uAge);
  float depth = 0.22 * uDepth;
  cellsPrepare((trunk(q0 + 0.5 * reliefSlide(depth)) + gBend) * STRETCH, 0);
  Relief r = reliefMarch(q0, depth);
  // far away the furrows shrink below a pixel: ease their colour toward the average so they don't sparkle
  float hh = mix(r.h, 0.62, smoothstep(0.14, 0.45, r.px));
  vec3 b = birchAt(r.p);
  float fine = 1.0 - smoothstep(0.012, 0.04, r.px);

  // thin skin: fine horizontal banding, pale raised lenticel dashes, plates each a slightly different black-brown
  vec3 tp = trunk(r.p);
  float band = vnoise(vec3(tp.x * 1.2, tp.y * 30.0, tp.z * 1.2));
  float len = smoothstep(0.80 - 0.16 * uDashes, 0.86 - 0.16 * uDashes, vnoise(vec3(tp.x * 3.2, tp.y * 24.0, tp.z * 3.2) + 1.7)) * b.y;
  r.N = bumpN(r.N, len + 0.25 * band * fine, 0.004 * uDepth);
  vec3 alb = uBark * (0.70 + 0.6 * (n1 - 0.5) + 0.35 * (band - 0.5) * fine);
  alb *= mix(1.0, 0.55 + 0.7 * b.z, gOld);
  alb = mix(alb, alb * vec3(0.55, 0.55, 0.62) + 0.035, gOld * 0.55);    // old plates go grey-black and dull
  alb = mix(alb, uLenticel * (0.75 + 0.4 * band), len * 0.7);
  alb = mix(vec3(0.045, 0.028, 0.02), alb, smoothstep(0.10, 0.35, hh));

  float cav = smoothstep(0.05, 0.45, hh);
  alb *= mix(0.35, 1.0, cav);
  float dif = reliefDiffuse(r, 0.2);
  float sun = mix(1.0, 0.30 + 1.0 * dapple(r.L), uDapple);
  vec3 amb = reliefAmbient(r, cav, SKY, GND);
  vec3 col = alb * (amb + dif * sun * 1.15 * uLightColor);

  // satin skin: a tight highlight inside a broad warm one, and the sky at grazing angles
  float lit = reliefLit(r) * sun;
  float ndh = max(dot(r.N, r.H), 0.0);
  float ndv = max(dot(r.N, r.V), 0.0);
  float skin = b.y * (1.0 - 0.8 * len) * mix(1.0, 0.35, gOld) * (0.6 + 0.8 * band);
  col += uLightColor * skin * lit * (pow(ndh, 70.0) * 0.45 + pow(ndh, 9.0) * 0.10 * vec3(1.0, 0.72, 0.6));
  col += SKY * skin * pow(1.0 - ndv, 4.0) * 0.45 * cav;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
