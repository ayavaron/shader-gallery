import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cirrus-fallstreak',
  name: 'Cirrus Fallstreak',
  family: 'Cloud surfaces',
  tagline: "High cirrus, mares' tails: thin icy streaks with a dense head and a hooked tail falling away, silky white fibres on deep blue",
  concepts: ["analytic streak sheets on a slanted 3D grid (dense head, taper, hooked tail)", "parallax relief march", "light march through the density (soft volume shadow)", "stretched fibre noise for the silk", "thin-cloud translucency into sky", "forward-scatter glow when back-lit"],
  perf: "Light for this family: up to 13 height samples per pixel (4 march + 3 refine, 4 normal, 2 light), each plain arithmetic; the fibre noise is sampled once per pixel.",
  background: '#17418f',
  floor: { uScale: 0.55, uDepth: 0.8, uCover: 0.55 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uIce: { type: 'color', value: '#ffffff', label: 'Ice' },
    uShade: { type: 'color', value: '#a9c2ee', label: 'Shade' },
    uSky: { type: 'color', value: '#17418f', label: 'Sky (match the backdrop)' },
    uCover: { type: 'float', value: 0.75, min: 0, max: 1, step: 0.01, label: 'Streak cover' },
    uHook: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Tail hook' },
    uFibre: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Fibres' },
    uDrift: { type: 'float', value: 1.0, min: 0, max: 5, step: 0.05, label: 'Drift speed' },
    uOutlineColor: { type: 'color', value: '#101018', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uIce;
uniform vec3 uShade;
uniform vec3 uSky;
uniform float uCover;
uniform float uHook;
uniform float uFibre;
uniform float uDrift;

#define RELIEF_STEPS 4
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 3.0
#define RELIEF_EPS 0.02
// ---- relief kit (shared by the Cloud surfaces family; self-contained in each file) ----
// The material is a solid 3D height field in object space. The view ray is marched a little way
// under the surface until it meets that field (parallax occlusion without UVs or vertex
// displacement), a second short march toward the light adds up the cloud in the way (soft volume shadow), and the gradient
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
      // one bisection, then a secant step between the two ends: exact enough on smooth
      // density that the march never shows as terraces
      float m = 0.5 * (fPrev + f);
      if (1.0 - heightAt(q0 + sv * m) - m <= 0.0) f = m; else fPrev = m;
      float gA = 1.0 - heightAt(q0 + sv * fPrev) - fPrev;
      float gB = 1.0 - heightAt(q0 + sv * f) - f;
      f = mix(fPrev, f, clamp(gA / max(gA - gB, 1e-4), 0.0, 1.0));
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

  // light march: climb from the hit point toward the light through the density above
  float cl = dot(Lo, No);
  float occ = 0.0;
  if (cl > 0.0 && deepPx > 2.0) {
    vec3 lv = Lo * (depth / max(cl, 0.3));
    float df = 1.0 - r.h;
    for (int j = 1; j <= RELIEF_SHADOW_STEPS; j++) {
      float c = df * float(j) / float(RELIEF_SHADOW_STEPS);
      occ += max(heightAt(r.p + lv * c) - r.h - c, 0.0);   // how much cloud the light has to cross
    }
  }
  r.shadow = exp(-occ * RELIEF_SHADOW_HARD / float(RELIEF_SHADOW_STEPS));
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

// turns each finer scale so it never lines up with the one above
const mat3 TURN = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.00, 0.48, 0.64, 0.60);
// a smooth lumpy field, about -1.5..1.5, made of sines only
float lumps(vec3 q) { return dot(sin(q), cos(q.yzx)); }
// soft volume light, 0..1: wrapped far round, on a normal blended back toward the form's own so
// no billow gets a hard terminator, dimmed by the density in the way and by depth in the hollows
float softLight(Relief r, float keep, float wrap, float shadowAmt) {
  vec3 Ns = normalize(mix(r.Ng, r.N, keep));
  float sun = clamp((dot(Ns, r.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.45, 0.45, dot(r.Ng, r.L));
  return sun * form * mix(1.0, r.shadow, shadowAmt) * mix(0.45, 1.0, smoothstep(0.0, 0.75, r.h));
}

// along the streaks, down the hook, and across; none lies along an axis, so every face gets streaks
const vec3 CU = vec3(0.80, 0.28, -0.53);
const vec3 CV = vec3(-0.30, 0.954, 0.05);
const vec3 CW = vec3(0.520, 0.119, 0.847);
vec2 gWarp;   // bends the lanes, sampled once per pixel

// One streak per lane cell: a dense head, a tail that thins and falls away in a hook.
// fc returns coordinates that run along the fibres.
float streak(vec3 p, out vec3 fc) {
  float u = dot(p, CU), v = dot(p, CV) + gWarp.x, w = dot(p, CW) + gWarp.y;
  float rv = floor(v), rw = floor(w * 0.3);            // lanes are narrow one way and broad the other: each streak is a sheet
  float rh = fract(dot(vec2(rv, rw), vec2(0.754878, 0.569840)));
  float su = u * 0.085 + rh * 9.0;
  float fu = fract(su);
  float ch = fract((floor(su) + rv * 3.0 + rw * 5.0) * 0.618034 + rh);
  float c = -0.28 + 0.62 * uHook * pow(fu, 2.4);
  float wd = mix(0.17, 0.05, smoothstep(0.0, 0.35, fu)) * (0.7 + 0.6 * ch);
  float dv = (fract(v) - 0.5 - c) / wd;
  float fw = fract(w * 0.3) - 0.5;
  fc = vec3(su, dv, w * 2.0 + ch * 7.0);
  float env = smoothstep(0.0, 0.03, fu) * pow(1.0 - fu, 0.9) * smoothstep(1.0 - uCover, 1.0 - uCover + 0.15, ch + 0.15);
  return exp(-dv * dv) * env * smoothstep(0.5, 0.3, abs(fw));
}

float heightAt(vec3 p) {
  vec3 fc;
  return clamp(streak(p, fc) * 1.5, 0.0, 1.0);
}

void main() {
  vec3 q0 = vObjPos * uScale * 5.5 + CU * (uTime * uDrift * 0.12);
  gWarp = 1.1 * (vec2(vnoise(q0 * 0.22), vnoise(q0 * 0.22 + 41.0)) - 0.5) + 0.25 * (vec2(vnoise(q0 * 0.9 + 9.0), vnoise(q0 * 0.9 + 23.0)) - 0.5);
  float far = smoothstep(0.08, 0.3, length(fwidth(q0)));
  Relief r = reliefMarch(q0, 0.16 * uDepth * (1.0 - far));
  vec3 fc;
  float d = streak(r.p, fc);
  // silk: noise stretched a long way along the streak, two scales
  float fib = 0.55 * vnoise(vec3(fc.x * 9.0, fc.y * 3.0, fc.z * 3.0)) + 0.45 * vnoise(vec3(fc.x * 22.0, fc.y * 8.0, fc.z * 8.0));
  fib = mix(0.55, fib, uFibre * (1.0 - far));
  float veil = 0.10 * smoothstep(0.45, 0.8, vnoise(q0 * 0.3 + 5.0));          // a breath of cirrostratus behind
  float body = clamp(smoothstep(0.03, 0.6, d * (0.15 + 1.7 * fib * fib * 1.6)) + veil, 0.0, 1.0);

  float toSun = dot(r.Ng, r.L);
  float lit = softLight(r, 0.5, 0.9, 0.5) * (0.85 + 0.3 * fib);
  vec3 col = mix(uShade, uIce * 0.98 * uLightColor, smoothstep(0.0, 0.8, lit));
  float fwd = pow(clamp(dot(-r.V, r.L), 0.0, 1.0), 2.0);
  col = min(col + fwd * 0.4 * uIce * uLightColor, vec3(1.0));
  vec3 sky = uSky * (0.9 + 0.2 * smoothstep(-0.5, 1.0, toSun));
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  col = mix(sky, col, body * (1.0 - 0.5 * pow(edge, 3.0)));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
