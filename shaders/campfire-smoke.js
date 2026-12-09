import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'campfire-smoke',
  name: 'Campfire Smoke',
  family: 'Smoke',
  tagline: "Woodsmoke rising off a fire: matte grey-brown billows lit warm from the embers below, cooling to blue-grey as they climb, over dark ground with low smoke drifting across it",
  concepts: ["world-space density stretched upward (column billows)", "parallax relief march", "light march through the density (soft volume shadow)", "matte density-driven shading (no specular; folds go dark)", "ember underglow by world height and down-facing billows, with flicker", "cover field: full smoke on objects, drifting patches over dark ground"],
  perf: "Moderate: up to 14 height samples per pixel (5 march + 3 refine, 4 normal, 2 light); the density is sines only, with all value noise done once per pixel.",
  background: '#0c0d11',
  floor: { uScale: 0.55, uDepth: 0.8, uCover: 0.1, uEmber: 0.5 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSmoke: { type: 'color', value: '#8a8078', label: 'Woodsmoke' },
    uGlowCol: { type: 'color', value: '#ff7a2a', label: 'Ember glow' },
    uAir: { type: 'color', value: '#0c0d11', label: 'Night and ground (match the backdrop)' },
    uCover: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Smoke cover' },
    uEmber: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Ember strength' },
    uRise: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Rise speed' },
    uOutlineColor: { type: 'color', value: '#101018', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSmoke;
uniform vec3 uGlowCol;
uniform vec3 uAir;
uniform float uCover;
uniform float uEmber;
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

const float K = 4.0;
vec3 worldOf(vec3 p) { return (modelMatrix * vec4(p / (uScale * K), 1.0)).xyz * uScale * K; }
vec3 gBend;   // a broad wobble, sampled once per pixel
float gThr;   // density below this is clear air

float density(vec3 p) {
  vec3 w = worldOf(p);
  float t = uTime * uRise;
  vec3 q = (w + gBend) * vec3(1.0, 0.62, 1.0);       // stretched upward: a column, not a heap
  q.y -= t * 0.55;
  q.xz += t * vec2(0.10, 0.05);                      // and a light breeze
  float big = lumps(q);
  vec3 q2 = TURN * q * 2.1 + big * 0.8 + vec3(t * 0.12, -t * 0.25, 0.0);
  float mid = lumps(q2);
  vec3 q3 = TURN * q2 * 2.2 + mid * 0.7 + vec3(0.0, -t * 0.3, t * 0.1);
  return 0.5 + 0.22 * big + 0.17 * mid + 0.08 * lumps(q3);
}

float heightAt(vec3 p) {
  float d = density(p);
  float s = clamp((d - 0.08) / 0.84, 0.0, 1.0);
  return s * s * (3.0 - 2.0 * s) * smoothstep(gThr, gThr + 0.3, d);
}

void main() {
  vec3 q0 = vObjPos * uScale * K;
  vec3 wq = vWorldPos * uScale * K - vec3(0.0, uTime * uRise * 0.55, 0.0);
  gBend = 1.2 * (vec3(vnoise(wq * 0.33), vnoise(wq * 0.33 + 31.0), vnoise(wq * 0.33 + 67.0)) - 0.5);
  float cn = vnoise(vWorldPos * uScale * K * 0.16 + vec3(uTime * uRise * 0.05, 0.0, 3.0));
  gThr = 0.60 - 0.75 * uCover + (0.5 - cn) * 0.45 * (1.0 - 0.6 * uCover);
  Relief r = reliefMarch(q0, 0.4 * uDepth);
  float d = density(r.p);
  vec3 wg = worldOf(r.p) - vec3(0.0, uTime * uRise * 0.9, 0.0);
  float soft = 0.6 * vnoise(wg * 1.3) + 0.4 * vnoise(wg * 3.1 + 7.0);
  float tear = vnoise(vec3(wg.x * 2.6, wg.y * 1.1, wg.z * 2.6) + 11.0);
  float body = smoothstep(0.0, 0.3, d - gThr + 0.14 * (tear - 0.5));
  body = mix(body, 1.0, smoothstep(0.85, 1.0, uCover));
  float up = clamp(vWorldPos.y / 2.4, 0.0, 1.0);           // 0 at the fire, 1 well above it

  // matte, like all smoke: form, smoke in the way, depth in the fold; the billow normal only nudges
  float toSun = dot(r.Ng, r.L);
  float form = clamp((toSun + 0.55) / 1.55, 0.0, 1.0);
  vec3 Ns = normalize(mix(r.Ng, r.N, 0.45));
  float fold = smoothstep(0.0, 0.9, r.h);
  float lit = form * mix(0.6, 1.0, dot(Ns, r.L) * 0.5 + 0.5) * mix(1.0, r.shadow, 0.9) * mix(0.2, 1.0, fold * (0.4 + 0.6 * fold)) * (0.8 + 0.4 * soft);
  vec3 smokeC = mix(uSmoke, vec3(0.42, 0.48, 0.57) * (luma(uSmoke) / 0.25), smoothstep(0.15, 0.95, up));   // cools as it climbs
  vec3 col = mix(smokeC * 0.07, smokeC * 0.9 * uLightColor, clamp(lit * 1.15, 0.0, 1.0));
  // embers: light from below, on whatever faces down, strongest low in the column, flickering
  float flick = 0.78 + 0.22 * sin(uTime * 7.3 + 2.0 * sin(uTime * 3.1)) * sin(uTime * 4.7 + 1.3);
  float under = smoothstep(0.5, -0.6, Ns.y) * 0.8 + 0.2;
  float ember = uEmber * flick * under * pow(1.0 - up, 2.2) * (0.35 + 0.65 * fold);
  col += uGlowCol * ember * 0.6 * (0.6 + 0.4 * soft);

  // edges: paler wisps, then the outline breaking up into the night
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  float wisp = smoothstep(0.45, 0.8, tear) * smoothstep(0.4, 0.9, edge);
  col = mix(col, smokeC * (0.3 + 0.6 * form) * uLightColor + uGlowCol * ember * 0.3, clamp(wisp * 0.5, 0.0, 0.6));
  float ragged = smoothstep(0.6, 1.0, edge + 0.6 * (0.5 - tear) + 0.05 + 0.2 * up);
  // dark ground (or night) wherever there is no smoke, catching a little of the ember light
  vec3 ground = uAir * (1.0 + 0.9 * clamp(toSun, 0.0, 1.0)) + uGlowCol * 0.015 * uEmber * flick * pow(1.0 - up, 3.0);
  float thinLow = mix(0.4, 1.0, uCover);
  col *= mix(0.6, 1.0, uCover);                    // patchy low smoke is thin: the ground shows through it
  col = mix(ground, mix(col, uAir, clamp(ragged, 0.0, 0.9)), body * thinLow);
  col = min(col, vec3(1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
