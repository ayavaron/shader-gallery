import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mountain-laurel-burl',
  name: 'Mountain Laurel Burl',
  family: 'Shenandoah: bark & wood',
  tagline: 'The laurel-hell stem: cinnamon bark shredding in thin strips over wood that twists, flutes and knots like rope',
  concepts: ['sinuous fluted muscles from swirled stretched noise', 'layered shreddy strips with flake edges lifted by derivative bump', 'burl knots with ringed eyes', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'moving canopy dapple'],
  perf: 'Up to 12 height samples per pixel (4 march + 2 refine, 4 normal, 2 shadow) of one value noise each; five more for the swirl, shreds, fibre and dapple.',
  background: '#18231c',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uBark: { type: 'color', value: '#7c4230', label: 'Shreddy bark' },
    uWood: { type: 'color', value: '#93664a', label: 'Under the shreds' },
    uTwist: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Twist' },
    uShred: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Shredding' },
    uBurl: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Burl knots' },
    uDapple: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Canopy dapple' },
    uOutlineColor: { type: 'color', value: '#0c0f0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uBark;
uniform vec3 uWood;
uniform float uTwist;
uniform float uShred;
uniform float uBurl;
uniform float uDapple;

#define RELIEF_STEPS 4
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

vec3 gBend;   // a strong slow swirl, sampled once per pixel: this is what makes the stem writhe
float gKnot;  // shifts where the burls break out
// grain leaning 30 degrees: laurel stems corkscrew
const mat3 TILT = mat3(0.866, 0.5, 0.0, -0.5, 0.866, 0.0, 0.0, 0.0, 1.0);

// x = height, y = muscle 0..1 (0 in the crease), z = burl 0..1
vec3 laurelAt(vec3 p) {
  vec3 s = TILT * (p + gBend);
  float m = vnoise(s * vec3(1.15, 0.30, 1.15));
  float t = min(abs(2.0 * m - 1.0) / 0.55, 1.0);
  float mus = t * (2.0 - t);                                 // rounded flutes, tight creases
  float burl = smoothstep(0.72, 0.92, m + gKnot) * step(0.001, uBurl);   // knots swell out of the ridges
  return vec3(0.06 + 0.52 * mus + 0.34 * burl * (2.0 - burl), mus, burl);
}
float heightAt(vec3 p) { return laurelAt(p).x; }

void main() {
  vec3 q0 = vObjPos * uScale * 3.2 + vec3(0.31, 0.17, 0.5);
  float n1 = vnoise(q0 * 0.55), n2 = vnoise(q0 * 0.55 + 2.6);
  gBend = 1.6 * uTwist * vec3(n1 - 0.5, n2 - 0.5, 0.5 - n1);
  gKnot = 0.12 * (uBurl - 0.7) + 0.10 * (n2 - 0.5);
  Relief r = reliefMarch(q0, 0.30 * uDepth);
  // far away the furrows shrink below a pixel: ease their colour toward the average so they don't sparkle
  float hh = mix(r.h, 0.62, smoothstep(0.14, 0.45, r.px));
  vec3 w = laurelAt(r.p);
  float fine = 1.0 - smoothstep(0.015, 0.05, r.px);
  vec3 s = TILT * (r.p + gBend);

  // the bark: thin strips in two layers, each with a crisp lifted edge
  float st = vnoise(s * vec3(21.0, 0.26, 21.0));
  float sl = (smoothstep(0.30, 0.34, st) * 0.5 + smoothstep(0.56, 0.60, st) * 0.5) * step(0.001, uShred) + (1.0 - step(0.001, uShred));
  sl = mix(1.0, sl, uShred);                   // 0 bare, 0.5 one layer, 1 two layers of bark
  float fib = vnoise(s * vec3(34.0, 1.2, 34.0));
  r.N = bumpN(r.N, sl + 0.2 * fib * fine, 0.007 * uDepth * (1.0 - smoothstep(0.03, 0.09, r.px)));
  vec3 bark = uBark * (0.70 + 0.7 * (n2 - 0.5) + 0.35 * (fib - 0.5) * fine);
  bark = mix(bark, bark * vec3(0.66, 0.58, 0.56), smoothstep(0.75, 1.0, sl));   // the outer layer has weathered greyer
  vec3 wood = uWood * (0.80 + 0.25 * fib * fine + 0.15 * w.y);
  vec3 alb = mix(wood, bark, smoothstep(0.2, 0.5, sl));
  // burl eyes: rings round a dark pit
  float eye = smoothstep(0.93, 1.0, w.z);
  alb *= 1.0 - 0.25 * w.z * (0.5 + 0.5 * sin(w.z * 30.0));
  alb = mix(alb, vec3(0.10, 0.06, 0.04), eye * 0.7);
  alb = mix(alb * vec3(0.55, 0.45, 0.42), alb, smoothstep(0.0, 0.5, w.y));       // grime in the creases

  float cav = smoothstep(0.08, 0.55, hh);
  alb *= mix(0.32, 1.0, cav);
  float dif = reliefDiffuse(r, 0.2);
  float sun = mix(1.0, 0.30 + 1.0 * dapple(r.L), uDapple);
  vec3 amb = reliefAmbient(r, cav, SKY, GND);
  vec3 col = alb * (amb + dif * sun * 1.1 * uLightColor);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * (pow(ndh, 24.0) * 0.05 * (1.0 - smoothstep(0.2, 0.5, sl)) + pow(ndh, 10.0) * 0.03) * reliefLit(r) * sun;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
