import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'chinked-log-shelter',
  name: 'Chinked Log Shelter',
  family: 'Shenandoah: built & historic',
  tagline: 'The back wall of an Appalachian Trail hut: hewn logs stacked one on another, scalloped by the adze and weathered grey-brown, with pale lime chinking pressed into the gaps',
  concepts: ['stacked log courses with wandering seams', 'adze-scallop height field across the grain', 'parallax relief march', 'self-shadowing toward the light', 'cracked and fallen-out chinking', 'rain-wash staining below each log', 'drifting canopy dapple'],
  perf: 'Up to 15 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), one value-noise lookup and a few sines each.',
  background: '#1c1d1a',
  floor: { uScale: 0.75, uDepth: 0.6 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Log size (inverse)' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uWood: { type: 'color', value: '#867d72', label: 'Weathered wood' },
    uDark: { type: 'color', value: '#4a3c2f', label: 'Sheltered wood' },
    uChink: { type: 'color', value: '#d2c8b2', label: 'Chinking' },
    uChinkW: { type: 'float', value: 0.75, min: 0, max: 1, step: 0.01, label: 'Chinking width' },
    uAdze: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Adze marks' },
    uChecks: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Checks' },
    uOutlineColor: { type: 'color', value: '#12110e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uWood;
uniform vec3 uDark;
uniform vec3 uChink;
uniform float uChinkW;
uniform float uAdze;
uniform float uChecks;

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

float h11(float k, float seed) { return fract(sin(k * 12.9898 + seed * 78.233) * 43758.5453); }

// one log course per unit of y; seams wander gently along the logs
float seamWave(float x, float row) {
  return 0.09 * sin(x * 0.55 + row * 2.3) + 0.05 * sin(x * 1.37 + row * 5.1);
}

// x = height, y = 1 on chinking, z = row, w = position across the log 0..1
vec4 logs(vec3 p) {
  float y0 = p.y + seamWave(p.x, floor(p.y));
  float row = floor(y0);
  float t = fract(y0);
  float e = min(t, 1.0 - t);                                   // distance to the nearest seam
  float cw = (0.08 + 0.1 * uChinkW) * (0.8 + 0.4 * sin(p.x * 0.9 + row * 3.7));
  float rr = h11(row, 3.1);
  // hewn face: flat in the middle, rounding off toward the seams
  float face = sqrt(clamp((e - cw) / 0.32, 0.0, 1.0));
  // adze scallops across the grain, irregular spacing per log
  float ax = p.x * (2.2 + 0.8 * rr) + 0.35 * sin(p.x * 0.7 + rr * 9.0) + rr * 7.0;
  float sc = fract(ax);
  float scoop = (1.0 - 4.0 * (sc - 0.5) * (sc - 0.5)) * (0.6 + 0.4 * h11(floor(ax), row + 0.5));
  // grain and drying checks along the log
  float g = vnoise(vec3(p.x * 0.35, y0 * 7.0, p.z * 0.35));
  float chk = (1.0 - smoothstep(0.0, 0.03, abs(g - 0.5))) * step(0.5, sin(p.x * 0.4 + rr * 20.0)) * uChecks * smoothstep(0.25, 0.4, e);
  float wood = 0.32 + 0.56 * face - 0.2 * scoop * uAdze * face + 0.08 * g - 0.45 * chk;
  // chinking sits back between the logs, trowelled, cracked and missing in places
  float ch = 0.16 + 0.05 * sin(p.x * 7.0 + row) * sin(p.x * 2.3);
  float gone = smoothstep(0.5, 0.56, sin(p.x * 2.1 + row * 5.0) * sin(p.x * 0.77 + row * 1.3 + 0.4 * sin(p.x * 6.0)) + 0.12 * sin(p.y * 23.0 + p.x * 9.0));
  ch = mix(ch, 0.04, gone);
  bool isCh = e < cw;
  return vec4(isCh ? ch : wood, isCh ? 1.0 - gone : 0.0, row, t);
}

float heightAt(vec3 p) { return logs(p).x; }

vec3 bumpN(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= smoothstep(0.12, 0.45, abs(dot(N, normalize(cameraPosition - vWorldPos))));   // fade at grazing angles, where march layers alias
  return normalize(abs(det) * N - g);
}

void main() {
  vec3 q0 = vObjPos * uScale * 3.3 + vec3(0.37, 0.43, 0.21);
  float fine = 1.0 - smoothstep(0.03, 0.15, length(fwidth(q0)));
  Relief r = reliefMarch(q0, 0.3 * uDepth * grazeK());
  vec4 L = logs(r.p);
  float rr = h11(L.z, 3.1);

  // fibres for colour and fine bump
  float fib = vnoise(vec3(r.p.x * 1.2, r.p.y * 40.0, r.p.z * 1.2));
  float m1 = vnoise(r.p * vec3(0.5, 2.0, 0.5));
  float isCh = smoothstep(0.3, 0.7, L.y);

  // wood: grey-brown, silvered on the exposed faces, darker and browner low and near the seams
  float expo = smoothstep(0.45, 0.8, r.h);
  vec3 wood = mix(uDark, uWood * mix(0.85, 1.12, rr), expo);
  wood *= 0.8 + 0.3 * m1 + 0.4 * (fib - 0.5) * fine;
  // adze-cut ridges catch the weather paler; the scoops stay browner
  float ax = r.p.x * (2.2 + 0.8 * rr) + 0.35 * sin(r.p.x * 0.7 + rr * 9.0) + rr * 7.0;
  float sc = fract(ax);
  wood = mix(wood, wood * vec3(0.85, 0.78, 0.7), (1.0 - 4.0 * (sc - 0.5) * (sc - 0.5)) * uAdze * 0.8 * expo);
  // rain wash: the chinking below each log is stained grey-brown where water drips off it
  vec3 chink = uChink * (0.85 + 0.2 * vnoise(r.p * 6.0));
  float drip = smoothstep(0.45, 0.75, vnoise(vec3(r.p.x * 5.0, r.p.y * 0.6, 0.0)));
  chink = mix(chink, chink * vec3(0.6, 0.56, 0.5), drip * 0.6);
  vec3 alb = mix(wood, chink, isCh);
  alb *= mix(0.25, 1.0, smoothstep(0.02, 0.2, r.h));          // deep gaps and checks go dark
  // a few pale green lichen spots on the upper faces of the logs
  float lich = smoothstep(0.80, 0.83, vnoise(r.p * 1.6 + 2.0) + 0.15 * fib) * (1.0 - isCh) * smoothstep(0.6, 0.9, L.w);
  alb = mix(alb, vec3(0.56, 0.62, 0.50), lich * 0.75);

  r.N = bumpN(r.N, (fib * 0.6 + 0.4 * vnoise(r.p * 12.0) * isCh) * 0.006 * fine / uScale);
  float cav = smoothstep(0.0, 0.45, r.h);
  float dif = reliefDiffuse(r, 0.2);
  float dap = 0.8 + 0.32 * smoothstep(0.3, 0.7, vnoise(vWorldPos * 1.1 + vec3(uTime * 0.05, 0.0, uTime * 0.035)));
  vec3 amb = reliefAmbient(r, mix(0.3, 1.0, cav), vec3(0.36, 0.39, 0.45), vec3(0.21, 0.18, 0.15));
  vec3 col = alb * (amb + dif * dap * 1.1 * uLightColor);
  // a dry silver sheen across the grain on the weathered faces
  vec3 T = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  float th = dot(T, r.H);
  col += reliefLit(r) * pow(max(1.0 - th * th, 0.0), 14.0) * 0.08 * expo * (1.0 - isCh) * uWood * uLightColor;
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.08 * cav * vec3(0.50, 0.58, 0.70);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
