import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'incense-wisps',
  name: 'Incense Wisps',
  family: 'Smoke',
  tagline: "Incense smoke: a few thin blue-grey ribbons on dark air, rising smooth near the bottom, curling and fading higher up, brightest where the light comes through them",
  concepts: ["faked transparency (the surface is dark air wherever the smoke is thin)", "world-space ribbons (level sets of a vertically drawn-out field, held to one width by screen-space gradient)", "height-driven curl warp (laminar below, folds above)", "two ribbon layers parallaxed along the view ray", "relief and light march through the ribbon density (soft shadow)", "back-light glow through the ribbon"],
  perf: "Moderate: up to 13 height samples per pixel (4 march + 3 refine, 4 normal, 2 light), each a few dozen sines; no noise inside the march.",
  background: '#0d1017',
  floor: { uScale: 0.7, uDepth: 0.5, uCurl: 0.5 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSmoke: { type: 'color', value: '#b9cbe6', label: 'Smoke' },
    uAir: { type: 'color', value: '#0d1017', label: 'Dark air (match the backdrop)' },
    uThin: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Ribbon width' },
    uCurl: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Curl' },
    uRise: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Rise speed' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Back-light glow' },
    uOutlineColor: { type: 'color', value: '#101018', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSmoke;
uniform vec3 uAir;
uniform float uThin;
uniform float uCurl;
uniform float uRise;
uniform float uGlow;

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

const float K = 2.2;
// the smoke lives in the world, not on the object: it rises through whatever shape it is drawn on
vec3 worldOf(vec3 p) { return (modelMatrix * vec4(p / (uScale * K), 1.0)).xyz * uScale * K; }

// x = the field whose level sets are the ribbons, y = how much smoke this stretch carries,
// z = how folded it is here (0 laminar .. 1 curled)
vec3 field(vec3 p) {
  vec3 w = worldOf(p);
  float rise = uTime * uRise;
  float k = smoothstep(0.5, 3.4, w.y) * uCurl;
  vec3 q = w;
  // broad sway, then tighter folds; both travel upward and grow with height
  q.x += k * 0.8 * sin(w.y * 0.9 - rise * 1.3 + w.z * 0.7);
  q.z += k * 0.8 * cos(w.y * 0.75 - rise * 1.1 + w.x * 0.8);
  q.x += k * k * 0.45 * sin(q.z * 2.4 + w.y * 2.0 - rise * 2.2);
  q.z += k * k * 0.45 * cos(q.x * 2.2 - w.y * 1.8 + rise * 1.9);
  // drawn out along the way up, so its level sets are tall sheets; a second slow field decides
  // which stretches carry smoke, so ribbons start, thin out and stop
  vec3 s = vec3(q.x, (w.y - rise * 0.6) * 0.2, q.z);
  float f = lumps(s) + 0.4 * lumps(TURN * s * 1.7 + 1.0);
  float carry = smoothstep(-0.9, 0.4, lumps(vec3(s.x * 0.55 + 4.0, s.y * 1.6, s.z * 0.55 + 1.0)));
  float lift = smoothstep(0.12, 0.9, w.y);                        // nothing at ground level
  return vec3(f, carry * lift, min(k, 1.0));
}

// the near layer's ribbon sits on one level of the field, the far layer's on another
const float LEVEL_NEAR = 0.5;
const float LEVEL_FAR = -0.85;

float heightAt(vec3 p) {
  vec3 fd = field(p);
  float a = (fd.x - LEVEL_NEAR) / (0.22 * uThin);
  return exp(-a * a) * fd.y;
}

void main() {
  vec3 q0 = vObjPos * uScale * K;
  float px = length(fwidth(q0));
  Relief r = reliefMarch(q0, 0.12 * uDepth);
  // two layers of the same smoke: one at the surface, one further in along the line of sight, so
  // the far ribbons slide behind the near ones as the view moves. (The ribbons themselves are
  // read at the unmarched point: the screen-space gradient below needs a smooth field.)
  vec3 fd = field(q0);
  vec3 fb = field(q0 + reliefSlide(0.55 * uDepth));
  // true distance to the ribbon's centre line, from how fast the field changes on screen, so
  // every ribbon keeps one width instead of swelling where the field is flat
  float gA = abs(fd.x - LEVEL_NEAR), gB = abs(fb.x - LEVEL_FAR);
  float dA = gA / clamp(fwidth(fd.x) / px, 0.3, 3.0);
  float dB = gB / clamp(fwidth(fb.x) / px, 0.3, 3.0);
  float wd = (0.075 + 0.07 * fd.z) * uThin;                  // ribbons spread as they curl
  float core = exp(-dA * dA / (wd * wd)) * fd.y;
  float halo = exp(-dA * dA / (wd * wd * 16.0)) * fd.y;
  float behind = exp(-dB * dB / (wd * wd * 2.5)) * fb.y;
  vec3 wr = worldOf(q0);
  float silk = vnoise(vec3(wr.x * 6.0, (wr.y - uTime * uRise * 0.6) * 0.6, wr.z * 6.0));

  // how much smoke the eye looks through here: a soft core, a wide faint halo, the deeper ribbon
  float amount = clamp(core * (0.85 + 0.4 * silk) + 0.26 * halo + 0.4 * behind, 0.0, 1.0);

  // smoke only scatters: pale in front light, glowing when the light is behind it; no shading
  // by the shape underneath, so nothing reads as a solid surface
  float fwd = pow(clamp(dot(-r.V, r.L), 0.0, 1.0), 2.0);
  float facing = clamp(dot(r.Ng, r.L) * 0.5 + 0.5, 0.0, 1.0);
  vec3 smoke = uSmoke * (0.5 + 0.28 * facing * mix(1.0, r.shadow, 0.5) + (0.2 + 0.8 * fwd) * 0.55 * uGlow) * uLightColor;
  vec3 col = mix(uAir, min(smoke, vec3(0.97)), amount * 0.9);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
