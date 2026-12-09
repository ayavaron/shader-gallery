import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sunset-underlit',
  name: 'Sunset Underlit',
  family: 'Cloud surfaces',
  tagline: "A cloud deck after sunset: rolls of stratocumulus with fiery orange-pink bellies, grey-violet tops and bright sky burning through the gaps",
  concepts: ["warped three-scale density field stretched into rolls", "parallax relief march", "light march through the density (soft volume shadow)", "underlighting by world-space billow normal (fire below, violet above)", "bright gaps with glowing rims", "soft rim fading to sky"],
  perf: "Moderate: up to 14 height samples per pixel (5 march + 3 refine, 4 normal, 2 light); the density is sines only, with all value noise done once per pixel.",
  background: '#f0b57c',
  floor: { uScale: 0.5, uDepth: 0.9, uUnder: 0.85, uCover: 0.72 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uFire: { type: 'color', value: '#ff6a2c', label: 'Underside fire' },
    uTop: { type: 'color', value: '#5b5377', label: 'Grey-violet top' },
    uSky: { type: 'color', value: '#f0b57c', label: 'Bright sky (match the backdrop)' },
    uCover: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Cloud cover' },
    uUnder: { type: 'float', value: 0.0, min: -0.5, max: 1, step: 0.01, label: 'Seen from below' },
    uBurn: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Fire strength' },
    uDrift: { type: 'float', value: 1.0, min: 0, max: 5, step: 0.05, label: 'Drift speed' },
    uOutlineColor: { type: 'color', value: '#101018', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uFire;
uniform vec3 uTop;
uniform vec3 uSky;
uniform float uCover;
uniform float uUnder;
uniform float uBurn;
uniform float uDrift;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 5.0
#define RELIEF_EPS 0.05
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

vec3 gBend;   // a broad wobble, sampled once per pixel
float gThr;   // density below this is open sky

float density(vec3 p, out vec3 q2) {
  vec3 q = (p + gBend) * vec3(1.0, 1.15, 0.5);       // stretched along z: long rolls
  float big = lumps(q);
  q2 = TURN * q * 2.3 + big * 0.7;
  float mid = lumps(q2);
  q2 = TURN * q2 * 2.2 + mid * 0.6;
  return 0.5 + 0.25 * big + 0.15 * mid + 0.07 * lumps(q2);
}

float heightAt(vec3 p) {
  vec3 q2;
  float d = density(p, q2);
  float s = clamp((d - 0.12) / 0.75, 0.0, 1.0);
  return s * (2.0 - s) * smoothstep(gThr, gThr + 0.3, d);
}

void main() {
  vec3 q0 = vObjPos * uScale * 4.6 + vec3(0.7, 0.3, 1.1) + uTime * uDrift * vec3(0.06, 0.0, 0.01);
  gBend = 1.2 * (vec3(vnoise(q0 * 0.33), vnoise(q0 * 0.33 + 31.0), vnoise(q0 * 0.33 + 67.0)) - 0.5);
  float cn = vnoise(q0 * 0.17 + 3.0);
  gThr = 0.62 - 0.55 * uCover + (0.5 - cn) * 0.4;
  Relief r = reliefMarch(q0, 0.9 * uDepth);
  vec3 q2;
  float d = density(r.p, q2);
  float fray = 0.35 * lumps(TURN * q2 * 2.3 + 0.5) + 0.8 * (vnoise(r.p * 2.6 + 5.0) - 0.5);
  float body = smoothstep(0.0, 0.26, d - gThr + 0.11 * fray);
  body = mix(body, 1.0, smoothstep(0.85, 1.0, uCover));

  // the light comes up from under the horizon: whatever faces down burns, whatever faces up is in dusk
  vec3 Ns = normalize(mix(r.Ng, r.N, 0.55));
  float under = smoothstep(0.45, -0.6, Ns.y - 1.25 * uUnder);
  float lit = 0.55 + 0.45 * softLight(r, 0.7, 0.7, 0.7);
  float burn = under * (0.55 + 0.45 * smoothstep(0.1, 0.9, r.h)) * lit * uBurn;      // bellies that hang lowest catch most
  vec3 top = uTop * (0.62 + 0.5 * lit) * mix(0.7, 1.0, smoothstep(0.0, 0.6, r.h));
  vec3 rose = mix(uTop, uFire, 0.55) * vec3(1.15, 0.8, 1.0);
  vec3 gold = mix(uFire, vec3(1.0, 0.86, 0.55), 0.6);
  vec3 col = mix(top, rose, smoothstep(0.05, 0.4, burn));
  col = mix(col, uFire, smoothstep(0.3, 0.75, burn));
  col = mix(col, gold, smoothstep(0.75, 1.1, burn));
  // gaps: the sky is brighter than the cloud, and the thin cloud round each gap glows with it
  float thin = 1.0 - smoothstep(0.0, 0.3, d - gThr);
  col = mix(col, gold, thin * 0.3 * (1.0 - smoothstep(0.85, 1.0, uCover)));
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  col = mix(col, uSky, clamp(pow(edge, 3.0) * (0.6 + 0.5 * fray), 0.0, 0.7));
  col = mix(uSky, min(col, vec3(1.0)), body);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
