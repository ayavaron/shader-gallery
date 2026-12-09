import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mammatus-pouch',
  name: 'Mammatus Pouch',
  family: 'Cloud surfaces',
  tagline: 'Mammatus at sunset: soft sagging pouches of every size running into each other, orange where the low sun rakes them, violet in the folds',
  concepts: ['blurred-blob density at two scales (pouches that merge without creases)', 'parallax relief march', 'light march through the density (soft volume shadow)', 'raking low-sun light on a softened normal', 'sunset colour ramp by light received', 'forward-scatter ember rim'],
  perf: 'Moderate: up to 14 height samples per pixel (5 march + 3 refine, 4 normal, 2 light); the density is plain arithmetic (no noise, no loops), with all value noise done once per pixel.',
  background: '#1c1430',
  floor: { uScale: 0.55, uDepth: 0.8, uLining: 0.4 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uGlow: { type: 'color', value: '#f59a55', label: 'Sunset light' },
    uShade: { type: 'color', value: '#3a2459', label: 'Violet shade' },
    uSky: { type: 'color', value: '#1c1430', label: 'Sky (match the backdrop)' },
    uPlump: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Plumpness' },
    uLining: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Ember rim' },
    uDrift: { type: 'float', value: 1.0, min: 0, max: 5, step: 0.05, label: 'Drift speed' },
    uOutlineColor: { type: 'color', value: '#120c20', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uGlow;
uniform vec3 uShade;
uniform vec3 uSky;
uniform float uPlump;
uniform float uLining;
uniform float uDrift;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.03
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

const mat3 TURN = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.00, 0.48, 0.64, 0.60);
vec3 gBend;   // a broad wobble, sampled once per pixel: stretches some pouches and squeezes others
float gSag;   // how far the pouches hang here

// Soft puffs: two offset grids of blurred blobs. Every blob has the same spread, so the field is
// continuous from cell to cell and neighbours run into each other without creases; the uneven
// sizes and spacing come from each blob's own strength and from the per-pixel wobble.
float puffs(vec3 q) {
  vec3 a = floor(q), b = floor(q + 0.5);
  vec3 fa = q - a - 0.5, fb = q - b;
  float wa = 0.78 + 0.22 * fract(dot(a, vec3(0.754878, 0.569840, 0.438579)));
  float wb = 0.78 + 0.22 * fract(dot(b, vec3(0.438579, 0.754878, 0.569840)) + 0.5);
  return wa * exp(-10.0 * dot(fa, fa)) + wb * exp(-10.0 * dot(fb, fb));
}

float heightAt(vec3 p) {
  vec3 q = p + gBend;
  float big = puffs(q);                                   // the main pouches
  float small = puffs(TURN * q * 1.7 + 0.3);              // smaller ones hanging between and on them
  float d = clamp(gSag * (0.95 * big + 0.3 * small * (1.0 - 0.5 * big)), 0.0, 1.0);
  return pow(d, mix(1.0, 0.6, uPlump));                   // plump: fuller bellies, narrower folds
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.1 + vec3(0.7, 0.3, 1.1) + uTime * uDrift * vec3(0.04, -0.015, 0.025);
  gBend = 0.9 * (vec3(vnoise(q0 * 0.8), vnoise(q0 * 0.8 + 31.0), vnoise(q0 * 0.8 + 67.0)) - 0.5);
  gSag = 0.8 + 0.6 * vnoise(q0 * 0.45 + 9.0);
  Relief r = reliefMarch(q0, 0.45 * uDepth);

  float toSun = dot(r.Ng, r.L);
  float fuzz = vnoise(r.p * 5.0 + 3.0) - 0.5;
  // the sun is low: tip the light most of the way into the surface so it rakes across the pouches,
  // and light a normal half-way back to the form's own so no pouch gets a hard terminator
  vec3 Ns = normalize(mix(r.Ng, r.N, 0.75));
  vec3 Llow = normalize(r.L - r.Ng * dot(r.L, r.Ng) * 0.8);
  float rake = clamp((dot(Ns, Llow) + 0.55) / 1.55, 0.0, 1.0);
  float form = smoothstep(-0.4, 0.4, toSun);
  float lit = rake * form * mix(1.0, r.shadow, 0.8);
  lit *= mix(0.3, 1.0, smoothstep(0.0, 0.8, r.h));          // folds sit in shade
  lit *= 1.0 + 0.16 * fuzz;

  // sunset ramp: violet shade, rose at the turn, orange in the light, pale gold on the bellies
  vec3 shade = uShade * (0.7 + 0.5 * (Ns.y * 0.5 + 0.5)) * mix(0.6, 1.0, smoothstep(0.0, 0.6, r.h));
  vec3 rose = mix(uShade, uGlow, 0.5) * vec3(1.2, 0.85, 1.1);
  vec3 gold = mix(uGlow, vec3(1.0, 0.92, 0.74), 0.55);
  vec3 col = mix(shade, rose, smoothstep(0.05, 0.42, lit));
  col = mix(col, uGlow, smoothstep(0.3, 0.72, lit));
  col = mix(col, gold, smoothstep(0.7, 1.0, lit));
  col *= mix(vec3(1.0), uLightColor, 0.5);

  // soft far edge and an ember rim when the sun is behind
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  float soft = pow(edge, 3.0) * (0.9 + 1.0 * fuzz) * mix(1.0, 0.4, smoothstep(-0.2, 0.6, toSun));
  col = mix(col, uSky, clamp(soft, 0.0, 0.75));
  float fwd = pow(clamp(dot(-r.V, r.L), 0.0, 1.0), 3.0);
  float pouchRim = 1.0 - max(dot(r.N, r.V), 0.0);
  col += uLining * fwd * (0.4 * pouchRim * pouchRim + 0.8 * pow(edge, 3.0)) * gold * uLightColor;

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
