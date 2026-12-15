import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cedar-shake-roof',
  name: 'Split Shake Roof',
  family: 'Shenandoah: built & historic',
  tagline: 'A hand-split shake roof gone silver: overlapping courses of uneven shakes with thick butts and curled edges, moss and fallen pine needles caught in the laps',
  concepts: ['overlapping course height field (thick butt to thin top)', 'irregular shake widths with slope-corrected keyways', 'parallax relief march', 'self-shadowing under each butt', 'cupped and curled edges', 'moss and needle litter in the laps', 'split-grain ridges with anisotropic sheen'],
  perf: 'Up to 15 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), sine hashes and one value-noise lookup each.',
  background: '#1a1d1f',
  floor: { uScale: 0.75, uDepth: 0.6 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Shake size (inverse)' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uSilver: { type: 'color', value: '#9a958c', label: 'Weathered silver' },
    uBrown: { type: 'color', value: '#5d4c3c', label: 'Sheltered wood' },
    uCurl: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Curled edges' },
    uMoss: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Moss' },
    uNeedles: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Pine needles' },
    uOutlineColor: { type: 'color', value: '#111214', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSilver;
uniform vec3 uBrown;
uniform float uCurl;
uniform float uMoss;
uniform float uNeedles;

#define RELIEF_STEPS 6
#define RELIEF_REFINE 4
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.01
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
      // a few bisections pin the hit down, so cliffs don't show the march steps
      for (int k = 0; k < RELIEF_REFINE; k++) {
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
// shallower relief at grazing angles, where the march would show its layers
float grazeK() {
  float ndv = abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPos)));
  return mix(0.35, 1.0, smoothstep(0.12, 0.55, ndv));
}

vec3 gStretch;  // keyway planes that lie along the surface are spread out (and vanish when parallel)

float h11(float k, float seed) { return fract(sin(k * 12.9898 + seed * 78.233) * 43758.5453); }
float bnd(float k, float seed) { return k + 0.7 * (h11(k, seed) - 0.5); }
// irregular 1D cells: x = index, y = distance to the nearest boundary, z = position across 0..1
vec3 cell1(float x, float seed) {
  float k = floor(x);
  float bm = bnd(k - 1.0, seed), b0 = bnd(k, seed), b1 = bnd(k + 1.0, seed), b2 = bnd(k + 2.0, seed);
  vec3 c = vec3(k, b0, b1);
  if (x < b0) c = vec3(k - 1.0, bm, b0);
  else if (x > b1) c = vec3(k + 1.0, b1, b2);
  return vec3(c.x, min(x - c.y, c.z - x), (x - c.y) / (c.z - c.y));
}

// x = height, y = course position t (0 at the butt, 1 at the top), z = distance to keyway, w = shake id
vec4 shake(vec3 p) {
  float row = floor(p.y);
  float t = 1.0 - fract(p.y);              // butts face down: t = 0 at the butt edge
  float W = 0.8;
  // shakes are cut along whichever horizontal axis runs most across this face
  float useX = step(gStretch.x, gStretch.z);
  vec3 cx = cell1(mix(p.z, p.x, useX) / W, row * 3.7 + 1.0 + useX);
  float side = cx.y * W * mix(gStretch.z, gStretch.x, useX);
  float sid = cx.x * 7.0 + useX * 131.0 + row * 1009.0;
  float rr = h11(sid, 5.3);
  // thick butt tapering upward, each shake a little twisted
  float h = 0.92 - 0.5 * t + 0.08 * (rr - 0.5) + 0.06 * (cx.z - 0.5) * (fract(rr * 9.1) - 0.5) * 2.0;
  // split grain ridges along the slope
  float gr = vnoise(vec3(p.x * 7.0 + rr * 3.0, p.y * 0.7, p.z * 7.0));
  h += 0.09 * gr;
  // cupped: the long edges lift, most of all at the butt corners
  float edge = 1.0 - smoothstep(0.0, 0.16, side);
  h += uCurl * (0.07 * edge + 0.1 * edge * (1.0 - smoothstep(0.0, 0.3, t)));
  // keyway gaps between shakes show the dark course below
  h = mix(h, 0.04, 1.0 - smoothstep(0.018, 0.03, side));
  return vec4(clamp(h, 0.0, 1.0), t, side, rr);
}

float heightAt(vec3 p) { return shake(p).x; }

vec3 bumpN(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= smoothstep(0.12, 0.45, abs(dot(N, normalize(cameraPosition - vWorldPos))));   // fade at grazing angles, where march layers alias
  return normalize(abs(det) * N - g);
}

// pine needles: one short straight needle per small cell, lying in any direction
vec3 gNo;
float needle(vec3 p) {
  vec3 c = floor(p * 3.0);
  vec3 h = hash33(c + 0.7);
  if (h.x > 0.75) return 0.0;
  vec3 o = (c + 0.5 + (h - 0.5) * 0.4) / 3.0;
  vec3 dir = hash33(c + 4.1) - 0.5;
  dir = normalize(dir - gNo * dot(dir, gNo) + 1e-4);     // needles lie flat on the roof
  vec3 d = p - o;
  float a = clamp(dot(d, dir), -0.16, 0.16);
  return 1.0 - smoothstep(0.006, 0.014, length(d - dir * a));
}

void main() {
  vec3 q0 = vObjPos * uScale * 4.4 + vec3(0.29, 0.61, 0.17);
  vec3 no = normalize(vObjNormal);
  gNo = no;
  gStretch = 1.0 / max(sqrt(max(1.0 - no * no, 0.0)), 0.06);
  float fine = 1.0 - smoothstep(0.03, 0.15, length(fwidth(q0)));

  Relief r = reliefMarch(q0, 0.24 * uDepth * grazeK());
  vec4 s = shake(r.p);
  float rr = s.w;
  float key = 1.0 - smoothstep(0.018, 0.03, s.z);

  float fib = vnoise(vec3(r.p.x * 30.0, r.p.y * 1.5, r.p.z * 30.0));
  float m1 = vnoise(vObjPos * 2.5), m2 = vnoise(r.p * 2.0);
  // silver on the exposed lower part of each shake, brown up under the next butt and in the keyways
  float expo = (1.0 - smoothstep(0.25, 0.85, s.y)) * smoothstep(0.3, 0.6, r.h);
  vec3 wood = mix(uBrown, uSilver * mix(0.8, 1.12, rr), expo);
  wood *= 0.8 + 0.35 * (fib - 0.5) * fine + 0.25 * m2;
  // butt end grain: darker, seen on the step under each course
  float butt = 1.0 - smoothstep(0.0, 0.03, s.y);
  wood = mix(wood, uBrown * 0.55, butt * 0.7);
  // a few newer, browner shakes
  wood = mix(wood, wood * vec3(1.05, 0.85, 0.65), step(0.88, rr) * 0.6);
  vec3 alb = mix(wood, vec3(0.05, 0.04, 0.035), key);

  // moss cushions in the laps (just under the butts above) and spreading on the low, shaded courses
  float lap = smoothstep(0.55, 0.95, s.y);
  float moss = smoothstep(0.68, 0.82, m1 * 0.8 + m2 * 0.25 + lap * 0.12 + 0.25 * (uMoss - 0.5)) * smoothstep(0.0, 0.2, uMoss);
  moss = clamp(moss, 0.0, 1.0);
  float mt = vnoise(r.p * 14.0);
  alb = mix(alb, vec3(0.14, 0.19, 0.06) * (0.6 + 0.8 * mt), moss * 0.9);
  // pine needles collect in the laps and keyways
  float nd = needle(r.p) * smoothstep(0.35, 0.8, s.y + key) * uNeedles * fine;
  alb = mix(alb, mix(vec3(0.40, 0.20, 0.08), vec3(0.55, 0.32, 0.12), m2), nd);

  r.N = bumpN(r.N, (fib * 0.6 * (1.0 - moss) + mt * moss * 0.8) * 0.005 * fine / uScale);
  float cav = smoothstep(0.0, 0.45, r.h);
  float dif = reliefDiffuse(r, 0.2);
  float dap = 0.8 + 0.32 * smoothstep(0.3, 0.7, vnoise(vWorldPos * 1.1 + vec3(uTime * 0.05, 0.0, uTime * 0.035)));
  vec3 amb = reliefAmbient(r, mix(0.3, 1.0, cav), vec3(0.37, 0.40, 0.46), vec3(0.20, 0.18, 0.15));
  vec3 col = alb * (amb + dif * dap * 1.1 * uLightColor);
  // dry fibres along the slope give a faint silver sheen
  vec3 T = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
  float th = dot(T, r.H);
  col += reliefLit(r) * pow(max(1.0 - th * th, 0.0), 12.0) * 0.1 * expo * (1.0 - moss) * uSilver * uLightColor;
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.08 * cav * vec3(0.50, 0.58, 0.70);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
