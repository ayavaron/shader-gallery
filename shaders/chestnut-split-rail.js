import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'chestnut-split-rail',
  name: 'Chestnut Split Rail',
  family: 'Shenandoah: built & historic',
  tagline: 'An old American chestnut fence rail: split, never sawn, its torn grain stepping in long ragged terraces, weathered silver, opened by deep checks and patched with green lichen',
  concepts: ['anisotropic 3D noise grain (long along the rail)', 'quantised terraces for torn split faces', 'parallax relief march', 'self-shadowing toward the light', 'deep drying checks', 'anisotropic fibre sheen', 'foliose lichen patches', 'screen-derivative fibre bump'],
  perf: 'Up to 15 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), two value-noise lookups each.',
  background: '#1a1f1c',
  floor: { uScale: 0.7, uDepth: 0.6, uPith: 6.0, uLichen: 0.3 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Grain size (inverse)' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uSilver: { type: 'color', value: '#a6a299', label: 'Weathered silver' },
    uBrown: { type: 'color', value: '#6a5847', label: 'Sheltered chestnut' },
    uTear: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Torn terraces' },
    uChecks: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Checks' },
    uLichen: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Lichen' },
    uPith: { type: 'float', value: 0, min: 0, max: 8, step: 0.01, label: 'Pith offset' },
    uOutlineColor: { type: 'color', value: '#12110f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSilver;
uniform vec3 uBrown;
uniform float uTear;
uniform float uChecks;
uniform float uLichen;
uniform float uPith;

#define RELIEF_STEPS 6
#define RELIEF_REFINE 3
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

vec3 gWarp;   // slow bend of the grain, sampled once per pixel
// grain space: the rail's fibres run along x around a pith line through the object (offset by uPith).
// x = along the rail, y = arc around the pith, z = radius
vec3 grainP(vec3 p) {
  vec2 c = p.yz - vec2(0.0, -uPith);
  return vec3(p.x, atan(c.y, c.x) * 2.4, length(c));
}

// x = height, y = check (crack) 0..1, z = terrace level, w = fibre bundle
vec4 rail(vec3 p) {
  vec3 q = grainP(p) + gWarp;
  float A = vnoise(vec3(q.x * 0.05, q.y * 1.4, q.z * 0.6));
  float B = vnoise(vec3(q.x * 0.07, q.y * 5.0, q.z * 1.5));
  // the split tore along the growth rings, leaving long terraces with ragged risers
  float lv = A * 5.0;
  float terr = (floor(lv) + smoothstep(0.72, 1.0, fract(lv))) / 5.0;
  terr = mix(A, terr, uTear);
  // drying checks run with the grain and open up in stretches
  float run = smoothstep(0.1, 0.6, sin(q.x * 0.45 + q.y * 1.3 + 2.0 * sin(q.z * 0.4 + q.x * 0.2)));
  float chk = (1.0 - smoothstep(0.0, 0.028, abs(B - 0.5))) * run * uChecks;
  float h = 0.18 + 0.52 * terr + 0.26 * B;
  h -= 0.6 * chk;
  return vec4(clamp(h, 0.0, 1.0), chk, terr, B);
}

float heightAt(vec3 p) { return rail(p).x; }

vec3 bumpN(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= smoothstep(0.12, 0.45, abs(dot(N, normalize(cameraPosition - vWorldPos))));   // fade at grazing angles, where march layers alias
  return normalize(abs(det) * N - g);
}

void main() {
  vec3 q0 = vObjPos * uScale * 3.0 + vec3(0.2, 0.3, 0.1);
  gWarp = vec3(0.0, 0.3, 0.4) * (vnoise(q0 * vec3(0.12, 0.5, 0.5)) - 0.5);
  float fine = 1.0 - smoothstep(0.03, 0.12, length(fwidth(q0)));

  Relief r = reliefMarch(q0, 0.22 * uDepth * grazeK());
  vec4 g = rail(r.p);

  // fine fibres along the rail
  vec3 gp = grainP(r.p) + gWarp;
  float fib = vnoise(vec3(gp.x * 0.25, gp.y * 34.0, gp.z * 8.0));
  float fib2 = vnoise(vec3(gp.x * 0.12, gp.y * 10.0, gp.z * 3.0));
  r.N = bumpN(r.N, (0.7 * fib + 0.3 * fib2) * 0.006 * fine / uScale);

  // colour: silver where the weather reaches, brown chestnut in the low terraces and near the checks
  float expo = smoothstep(0.2, 0.75, r.h);
  vec3 alb = mix(uBrown, uSilver * (0.85 + 0.25 * fib2), expo);
  alb *= 0.82 + 0.36 * fib * fine;
  alb = mix(alb, uBrown * 0.35, smoothstep(0.1, 0.6, g.y));
  float m = vnoise(vObjPos * 2.2);
  alb *= 0.85 + 0.3 * m;

  // lichen: lobed pale green-grey rosettes, a few bright yellow-green ones; dark moss down in the checks
  float ln = vnoise(r.p * vec3(0.9, 1.4, 1.4) + 3.0) + 0.3 * vnoise(r.p * 5.0);
  float th = 1.08 - 0.4 * uLichen;
  float lich = smoothstep(th, th + 0.03, ln) * smoothstep(0.25, 0.4, r.h);
  float lobe = smoothstep(th + 0.02, th + 0.09, ln);
  vec3 lc = m > 0.7 ? vec3(0.50, 0.56, 0.32) : vec3(0.50, 0.58, 0.47);
  lc *= 0.82 + 0.3 * lobe - 0.12 * (1.0 - lobe);
  alb = mix(alb, lc, lich * 0.85);
  alb = mix(alb, vec3(0.16, 0.22, 0.09), g.y * smoothstep(0.4, 0.7, m) * uLichen * 0.8);

  float cav = smoothstep(0.0, 0.45, r.h);
  float dif = reliefDiffuse(r, 0.2);
  float dap = 0.82 + 0.3 * smoothstep(0.3, 0.7, vnoise(vWorldPos * 1.1 + vec3(uTime * 0.05, 0.0, uTime * 0.035)));
  vec3 amb = reliefAmbient(r, mix(0.3, 1.0, cav), vec3(0.38, 0.41, 0.47), vec3(0.21, 0.19, 0.15));
  vec3 col = alb * (amb + dif * dap * 1.1 * uLightColor);

  // dry fibres lying along the rail give a silvery sheen across it
  vec3 T = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  float th2 = dot(T, r.H);
  float lit = reliefLit(r);
  col += lit * pow(max(1.0 - th2 * th2, 0.0), 12.0) * 0.12 * expo * (1.0 - lich) * uSilver * uLightColor;
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.09 * cav * vec3(0.52, 0.6, 0.72);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
