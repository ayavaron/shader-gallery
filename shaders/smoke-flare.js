import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'smoke-flare',
  name: 'Smoke Flare',
  family: 'Smoke',
  tagline: "A coloured smoke grenade: dense matte billows rolling upward, thinning to nothing at their edges so the dark air shows between them",
  concepts: ["faked transparency (the surface is dark air wherever the smoke is thin)", "world-space three-scale density, each scale pushed by the one above", "churn (every scale drifts at its own rate while the whole rises)", "parallax relief march", "light march through the density (dense self-shadow)", "matte density-driven shading, paler where the smoke is thin"],
  perf: "Moderate: up to 14 height samples per pixel (5 march + 3 refine, 4 normal, 2 light); the density is sines only, with all value noise done once per pixel.",
  background: '#131116',
  floor: { uScale: 0.4, uDepth: 0.7, uCover: 0.7 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSmoke: { type: 'color', value: '#7a4fd0', label: 'Smoke colour' },
    uAir: { type: 'color', value: '#131116', label: 'Dark air (match the backdrop)' },
    uCover: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Smoke cover' },
    uDense: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Fold darkness' },
    uChurn: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Churn speed' },
    uRise: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Rise speed' },
    uOutlineColor: { type: 'color', value: '#101018', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSmoke;
uniform vec3 uAir;
uniform float uCover;
uniform float uDense;
uniform float uChurn;
uniform float uRise;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 3.0
#define RELIEF_EPS 0.06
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

const float K = 3.4;
vec3 worldOf(vec3 p) { return (modelMatrix * vec4(p / (uScale * K), 1.0)).xyz * uScale * K; }
vec3 gBend;   // a broad wobble, sampled once per pixel
float gThr;   // density below this is clear air
float gFine;  // fades the finest scale where it is too small on screen (no speckle far away)

float density(vec3 p) {
  vec3 q = worldOf(p) + gBend;
  float t = uTime * uChurn;
  q.y -= uTime * uRise * 0.45;
  float big = lumps(q + vec3(0.0, 0.0, t * 0.11));
  vec3 q2 = TURN * q * 2.1 + big * 0.8 + vec3(t * 0.23, -t * 0.31, 0.0);
  float mid = lumps(q2);
  vec3 q3 = TURN * q2 * 2.2 + mid * 0.7 + vec3(0.0, -t * 0.41, t * 0.19);
  return 0.5 + 0.24 * big + 0.15 * mid * (0.4 + 0.6 * gFine) + 0.07 * lumps(q3) * gFine;
}

float heightAt(vec3 p) {
  float s = clamp((density(p) - gThr) / 0.85, 0.0, 1.0);
  return s * s * (3.0 - 2.0 * s);          // soft at the top and where it thins: no creases, no cliffs
}

void main() {
  vec3 q0 = vObjPos * uScale * K;
  vec3 wq = vWorldPos * uScale * K - vec3(0.0, uTime * uRise * 0.45, 0.0);
  gBend = 1.2 * (vec3(vnoise(wq * 0.33), vnoise(wq * 0.33 + 31.0), vnoise(wq * 0.33 + 67.0)) - 0.5);
  float px = length(fwidth(q0));
  gFine = 1.0 - smoothstep(0.03, 0.12, px);
  gThr = 0.58 - 0.42 * uCover + (0.5 - vnoise(wq * 0.14 + 5.0)) * 0.22;
  Relief r = reliefMarch(q0, 0.5 * uDepth * (0.3 + 0.7 * gFine));
  float d = density(r.p);
  vec3 wg = worldOf(r.p) - vec3(0.0, uTime * uRise * 0.9, 0.0);
  float soft = vnoise(wg * 1.1);                              // slow mottling only: nothing fine enough to speckle
  float bil = mix(0.5, vnoise(wg * 2.3 + 9.0), gFine);         // billows inside the dense smoke, gone before they could speckle

  // how much smoke the eye looks through: nothing below the threshold, opaque well above it
  float amount = smoothstep(0.0, 0.3, d - gThr + 0.06 * (soft - 0.5));

  // matte: the light a billow gets depends on which way the whole form faces, on the smoke in
  // the way, and on how deep in a fold it sits; the billow's own normal only nudges it
  float form = clamp((dot(r.Ng, r.L) + 0.55) / 1.55, 0.0, 1.0);
  float tilt = dot(normalize(mix(r.Ng, r.N, 0.6 * gFine)), r.L) * 0.5 + 0.5;
  float fold = smoothstep(0.0, 0.75, r.h);
  float lit = form * mix(0.45, 1.0, tilt) * mix(1.0, r.shadow, 0.9) * mix(1.0 - uDense, 1.0, fold * (0.4 + 0.6 * fold)) * (0.85 + 0.3 * soft) * (0.45 + 1.1 * bil * bil);
  vec3 pigment = mix(uSmoke, vec3(luma(uSmoke)) * 1.1, 0.28);     // a little grey in it: smoky, not glossy
  vec3 deepC = pigment * pigment * 0.22 + pigment * 0.03;
  vec3 dense = mix(deepC, pigment * 0.92 * uLightColor, clamp(lit * 1.15, 0.0, 1.0));
  // thin smoke is paler than thick smoke, and glows a little against the light
  float fwd = pow(clamp(dot(-r.V, r.L), 0.0, 1.0), 3.0);
  vec3 thin = mix(uSmoke, vec3(1.0), 0.12) * (0.22 + 0.4 * form + 0.5 * fwd) * uLightColor;
  vec3 smoke = mix(thin, dense, smoothstep(0.25, 0.9, amount));
  vec3 col = mix(uAir, min(smoke, vec3(1.0)), amount);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
