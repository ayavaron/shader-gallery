import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'muddy-trail-clay',
  name: 'Muddy Trail Clay',
  family: 'Shenandoah: water & ice',
  tagline: 'A trail after rain: red-brown Blue Ridge clay with boot-tread prints, rainwater standing in them, a few pebbles and leaves pressed in',
  concepts: ['large overlapping boot prints (sole, heel, lugs, squeezed rim), some smeared or half-erased', 'parallax relief march with self-shadowing', 'standing water as a flat level in the height field', 'drip rings rippling the puddles', 'embedded pebbles and leaves', 'wet clay gloss with fresnel sky'],
  perf: 'Moderate: the two nearest prints are picked once per pixel (8 cells), then up to 13 height samples of those two and one pebble cell; lumps, ripple rings and a few value-noise lookups per pixel.',
  background: '#1c1712',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Print depth' },
    uPrints: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Footprints' },
    uWater: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Standing water' },
    uDrips: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Drips' },
    uClay: { type: 'color', value: '#6b4231', label: 'Clay' },
    uPuddle: { type: 'color', value: '#7a4a2a', label: 'Muddy water' },
    uOutlineColor: { type: 'color', value: '#100c09', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uPrints;
uniform float uWater;
uniform float uDrips;
uniform vec3 uClay;
uniform vec3 uPuddle;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.012
// ---- relief kit (shared by the Heightened materials family; self-contained in each file) ----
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
  return -Vo * (depth / max(dot(Vo, No), 0.3));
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
  vec3 sv = -Vo * (depth / max(dot(Vo, No), 0.3));
  // fewer steps where the whole relief is only a pixel or two deep on screen
  float deepPx = depth / max(r.px, 1e-5);
  int steps = clamp(int(deepPx * 1.5), 2, RELIEF_STEPS);
  float fPrev = 0.0, f = 0.0;
  for (int i = 1; i <= steps; i++) {
    f = float(i) / float(steps);
    if (1.0 - heightAt(q0 + sv * f) - f <= 0.0) {
      // two bisections pin the hit down, so cliffs don't show the march steps
      for (int k = 0; k < 2; k++) {
        float m = 0.5 * (fPrev + f);
        if (1.0 - heightAt(q0 + sv * m) - m <= 0.0) f = m; else fPrev = m;
      }
      f = 0.5 * (fPrev + f);
      break;
    }
    fPrev = f;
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

vec3 gT;        // trail direction in the surface (object space)
vec3 gS;        // across the trail
float gLump;    // trampled lumps, once per pixel
float gLevel;   // water level
// Prints sit on a coarse lattice (about one boot length and a half apart). The two nearest prints are
// found once per pixel (8 cells), so prints can overlap; the march only evaluates those two.
vec3 gPC[2];    // centres
vec2 gRot[2];   // cos, sin of the heading, divided by the print's scale
vec4 gPA[2];    // side (+-1), depth (0 = none), edge softness (half-erased), toe smear
float gLC[2];   // how crisp the tread still is
void printPick(vec3 x) {
  const float LAT = 0.62;                                  // lattice cells are 1/LAT pattern units
  vec3 xl = x * LAT;
  vec3 b = floor(xl - 0.5);
  float d1 = 99.0, d2 = 99.0;
  for (int n = 0; n < 2; n++) { gPC[n] = x + 99.0; gRot[n] = vec2(1.0, 0.0); gPA[n] = vec4(1.0, 0.0, 0.0, 0.0); gLC[n] = 0.0; }
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 rnd = hash33(c + 0.7);
    if (rnd.x > uPrints) continue;
    vec3 pc = (c + 0.5 + (hash33(c) - 0.5) * 0.6) / LAT;
    vec3 d = x - pc;
    float dd = dot(d, d);
    vec3 r2 = hash33(c + 4.1);
    vec3 r3 = hash33(c + 8.3);
    float a = (r2.x - 0.5) * 0.7 + (r2.y > 0.55 ? 3.1416 : 0.0);   // hikers going both ways, a little off line
    vec2 rot = vec2(cos(a), sin(a)) / (1.3 + 0.35 * r2.z);       // a big boot, each a little different
    vec4 pa = vec4(rnd.z > 0.5 ? 1.0 : -1.0, 0.35 + 0.65 * rnd.y, 0.05 * r3.x * r3.x, r3.y * r3.y);
    float lc = mix(0.25, 1.0, r3.z) * (1.0 - smoothstep(0.02, 0.05, pa.z));
    if (dd < d1) {
      d2 = d1; gPC[1] = gPC[0]; gRot[1] = gRot[0]; gPA[1] = gPA[0]; gLC[1] = gLC[0];
      d1 = dd; gPC[0] = pc; gRot[0] = rot; gPA[0] = pa; gLC[0] = lc;
    } else if (dd < d2) {
      d2 = dd; gPC[1] = pc; gRot[1] = rot; gPA[1] = pa; gLC[1] = lc;
    }
  }
}

// x = print depth 0..1, y = squeezed rim, z = tread lugs, w = 1 inside the sole
vec4 printOne(vec3 p, vec3 pc, vec2 rot, vec4 pa, float lc) {
  vec3 d = p - pc;
  vec2 lp = vec2(dot(d, gT), dot(d, gS));
  lp = vec2(rot.x * lp.x + rot.y * lp.y, -rot.y * lp.x + rot.x * lp.y);
  lp.y *= pa.x;                                            // left and right boots
  lp.y -= 0.03 * lp.x;                                     // a little toe-out
  lp.x /= 1.0 + pa.w * 0.6 * step(0.0, lp.x);              // a slipping toe smears forward
  // forefoot and heel ellipses joined by a narrower waist
  vec2 f = (lp - vec2(0.12, 0.0)) / vec2(0.21, 0.125);
  vec2 h = (lp - vec2(-0.22, 0.0)) / vec2(0.11, 0.095);
  float dd = min((length(f) - 1.0) * 0.12, (length(h) - 1.0) * 0.095);
  float waist = abs(lp.y) - 0.075;
  float inS = lp.x > -0.18 && lp.x < 0.0 ? min(dd, waist) : dd;
  float soft = pa.z;
  float inside = 1.0 - smoothstep(-0.012 - soft, 0.004 + soft, inS);
  float rim = smoothstep(0.0, 0.015 + soft, inS) * (1.0 - smoothstep(0.015 + soft, 0.08 + soft, inS));
  rim *= mix(1.0, 0.3 + 1.4 * smoothstep(-0.1, 0.25, lp.x), pa.w);   // mud shoved up in front of a smear
  // chevron lugs across the forefoot, bars across the heel
  float chev = fract((lp.x - abs(lp.y) * 0.8) * 16.0);
  float bars = fract(lp.x * 13.0);
  float lug = lp.x > -0.12 ? smoothstep(0.35, 0.45, chev) * smoothstep(0.85, 0.75, chev)
                            : smoothstep(0.3, 0.4, bars) * smoothstep(0.8, 0.7, bars);
  float tilt = mix(1.0, 0.55 + 0.6 * smoothstep(-0.3, 0.3, lp.x), pa.w);   // the smeared toe dug deeper
  float on = step(0.01, pa.y);
  return vec4(inside * pa.y * tilt, rim * on * (1.0 - 0.5 * soft / 0.05), lug * lc, inside * on);
}
vec4 prints(vec3 p) {
  vec4 a = printOne(p, gPC[0], gRot[0], gPA[0], gLC[0]);
  vec4 b = printOne(p, gPC[1], gRot[1], gPA[1], gLC[1]);
  vec4 o;
  o.x = max(a.x, b.x);
  o.y = max(a.y * (1.0 - b.w), b.y * (1.0 - a.w));          // a later print flattens the other's rim
  o.z = a.x >= b.x ? a.z : b.z;
  o.w = max(a.w, b.w);
  return o;
}

float pebble(vec3 p, out vec3 id) {
  vec3 c = floor(p * 1.5);
  id = c;
  vec3 r = hash33(c + 0.4);
  vec3 o = fract(p * 1.5) - 0.5 - (r - 0.5) * 0.3;
  float rad = 0.12 + 0.12 * r.x;
  return step(0.90, r.y) * sqrt(max(1.0 - dot(o, o) / (rad * rad), 0.0));
}

float mudH(vec3 p) {
  vec4 pr = prints(p);
  float lumps = 0.30 * (gLump - 0.5);                                          // churned, lumpy ground
  float h = 0.66 + lumps * (1.0 - 0.7 * pr.w);                                 // the sole pressed its floor flat
  h -= pr.x * (0.52 - 0.13 * pr.z);
  h += 0.12 * pr.y;
  vec3 id;
  float pb = pebble(p, id);
  h = max(h, pb > 0.0 ? 0.5 + 0.4 * pb : 0.0);
  return h;
}
float heightAt(vec3 p) {
  return clamp(max(mudH(p), gLevel), 0.0, 1.0);
}

vec3 bumpN(vec3 N, float h, float k) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - k * g);
}

void main() {
  vec3 q0 = vObjPos * uScale * 1.35 + vec3(0.23, 0.41, 0.17);
  float t = uTime;
  vec3 no = normalize(vObjNormal);
  gT = normalize(vec3(0.0, 1.0, 0.0) - no * no.y + vec3(0.0, 0.0, 1e-4));
  gS = cross(no, gT);
  gLump = 0.4 * vnoise(q0 * 1.6) + 0.35 * vnoise(q0 * 2.3 + 1.0) + 0.25 * vnoise(q0 * 4.5);
  gLevel = mix(0.0, 0.62, uWater) + 0.03 * (vnoise(q0 * 0.5) - 0.5);
  float depth = 0.30 * uDepth;
  printPick(q0 + 0.5 * reliefSlide(depth));
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.01, 0.04, r.px);
  float hm = mudH(r.p);
  vec4 pr = prints(r.p);
  vec3 pid;
  float peb = pebble(r.p, pid);
  float water = smoothstep(0.0, 0.015, gLevel - hm);
  float wDepth = clamp((gLevel - hm) * 4.0, 0.0, 1.0);

  // ---- clay: red-brown, darker and richer where it is wetter and lower ----
  float m1 = vnoise(r.p * 5.0);
  float m2 = vnoise(r.p * 1.1 + 3.0);
  vec3 clay = uClay * (0.75 + 0.4 * m1) * mix(vec3(1.0), vec3(0.62, 0.55, 0.50), smoothstep(0.45, 0.8, m2) * 0.7);   // darker, siltier patches
  clay = mix(clay, clay * 0.6, pr.w * 0.6);                                   // freshly churned mud in the print
  clay = mix(clay, uClay * 1.25 + 0.03, pr.y * 0.4);                           // the squeezed rim dries lighter
  float grit = vnoise(r.p * 30.0);
  clay *= 0.75 + 0.45 * grit * fine;
  // drying crust on the high spots goes tan and matte
  float crust = smoothstep(0.62, 0.75, hm + 0.25 * (vnoise(r.p * 3.3 + 1.0) - 0.5)) * (1.0 - pr.w);
  clay = mix(clay, vec3(0.27, 0.13, 0.065) * (0.85 + 0.3 * grit), crust * 0.5);
  // pebbles: milky quartz and grey sandstone
  vec3 pr2 = hash33(pid + 2.0);
  vec3 pebC = mix(vec3(0.62, 0.58, 0.50), vec3(0.22, 0.21, 0.19), step(0.5, pr2.x)) * (0.85 + 0.3 * pr2.y);
  float isPeb = smoothstep(0.02, 0.12, peb) * (1.0 - water);
  vec3 alb = mix(clay, pebC, isPeb);

  // a few leaves pressed into the mud: tulip-poplar yellow and oak brown
  vec3 lq = r.p * 1.0;
  vec3 lc = floor(lq);
  vec3 lr = hash33(lc + 5.0);
  vec3 ld = fract(lq) - 0.5 - (lr - 0.5) * 0.3;
  vec2 ll = vec2(dot(ld, gT), dot(ld, gS));
  float la = lr.x * 6.28;
  ll = vec2(cos(la) * ll.x + sin(la) * ll.y, -sin(la) * ll.x + cos(la) * ll.y);
  float leafD = length(ll / vec2(0.30, 0.17)) - 1.0;
  float leaf = (1.0 - smoothstep(-0.05, 0.0, leafD)) * step(0.88, lr.y) * (1.0 - pr.w);
  vec3 leafC = mix(vec3(0.45, 0.28, 0.04), vec3(0.20, 0.09, 0.03), step(0.5, lr.z));
  leafC *= 0.8 + 0.3 * vnoise(r.p * 9.0);
  leafC = mix(leafC, leafC * 0.6, smoothstep(0.03, 0.0, abs(ll.y)) * 0.6);
  alb = mix(alb, leafC, leaf);

  float cav = smoothstep(0.1, 0.6, hm);
  alb *= mix(0.5, 1.0, cav);
  // under water: absorbed toward the silty puddle colour
  vec3 under = mix(alb * 0.45, uPuddle * 0.3, 0.3 + 0.5 * wDepth);
  alb = mix(alb, under, water);

  // ---- drips from the trees ring the puddles ----
  vec3 dq = r.p * 1.6;
  vec3 dc = floor(dq);
  vec3 dr = hash33(dc + 9.0);
  float period = 2.5 + 3.0 * dr.x;
  float age = fract(t / period + dr.y) * period;
  float dist = length((fract(dq) - 0.5 - (dr - 0.5) * 0.4) - no * dot(fract(dq) - 0.5 - (dr - 0.5) * 0.4, no));
  float ring = sin((dist - age * 0.22) * 70.0) * exp(-age * 1.6) * smoothstep(age * 0.22 + 0.02, age * 0.22 - 0.06, dist) * smoothstep(0.0, 0.05, dist);
  ring *= water * uDrips;

  float churn = 2.0 * gLump + 0.6 * vnoise(r.p * 16.0) + 0.8 * (1.0 - abs(vnoise(r.p * 4.0 + 2.0) * 2.0 - 1.0));   // crumbs and boot-scuffed creases
  vec3 N = bumpN(r.N, (grit * 0.4 + m1 * 0.6 + churn * 0.8) * (1.0 - water) + ring * 0.6, mix(0.02, 0.004, water) * mix(1.0, 0.4 + 0.6 * fine, 1.0 - water));

  float dif = reliefDiffuse(r, 0.2);
  dif *= clamp(dot(N, r.L) * 0.5 + 0.6, 0.0, 1.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.36, 0.40, 0.46), vec3(0.18, 0.14, 0.10));
  vec3 col = alb * (amb + dif * uLightColor);

  // ---- gloss: puddles mirror the sky, wet clay has a soft sheen ----
  float lit = reliefLit(r);
  float ndh = max(dot(N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(N, r.V), 0.0), 5.0);
  vec3 R = reflect(-r.V, N);
  vec3 sky = mix(vec3(0.22, 0.22, 0.21), vec3(0.70, 0.76, 0.84), smoothstep(-0.2, 0.8, R.y));
  float wetGloss = mix(0.25 + 0.35 * (1.0 - cav), 1.0, water) * (1.0 - isPeb * 0.6) * (1.0 - leaf * 0.5) * (1.0 - 0.8 * crust);
  col += wetGloss * (uLightColor * (pow(ndh, 160.0) * 1.2 * mix(0.3, 1.0, water) + pow(ndh, 24.0) * 0.06) * lit);
  col += water * (0.30 + 0.7 * fres) * sky * mix(0.8, 1.0, wDepth) + (1.0 - water) * 0.06 * fres * sky * wetGloss;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
