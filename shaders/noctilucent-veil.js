import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'noctilucent-veil',
  name: 'Noctilucent Veil',
  family: 'Cloud surfaces',
  tagline: "Night-shining clouds: broad feathered ripples of electric blue and silver, glowing softly with the twilight showing through between them, as if lit from below the horizon",
  concepts: ["wandering soft ripple bands (heavily warped wave phase, no fixed direction)", "feathering by a fine crossing wave + patch gaps", "parallax relief march", "light march through the density (soft volume shadow)", "self-luminous ramp (deep blue, electric blue, silver)", "horizon glow by world-space facing"],
  perf: "Light for this family: up to 13 height samples per pixel (4 march + 3 refine, 4 normal, 2 light), each a few dozen sines; value noise is sampled once per pixel.",
  background: '#070b22',
  floor: { uScale: 0.6, uDepth: 0.8, uHorizon: 0.15 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uElectric: { type: 'color', value: '#2f8fff', label: 'Electric blue' },
    uSky: { type: 'color', value: '#070b22', label: 'Twilight (match the backdrop)' },
    uRipple: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Ripple fineness' },
    uGaps: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Gaps' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Glow' },
    uHorizon: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Horizon falloff' },
    uDrift: { type: 'float', value: 1.0, min: 0, max: 5, step: 0.05, label: 'Drift speed' },
    uOutlineColor: { type: 'color', value: '#101018', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uElectric;
uniform vec3 uSky;
uniform float uRipple;
uniform float uGaps;
uniform float uGlow;
uniform float uHorizon;
uniform float uDrift;

#define RELIEF_STEPS 4
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 2.5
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

vec3 gBend;    // wanders the ripples, sampled once per pixel

// Ripples whose phase is bent so hard by two scales of lumps that they never settle into
// parallel lines or rings: they fan, fork and die out. A fine crossing wave feathers them, and
// a blotchy mask opens gaps of plain twilight.
float veil(vec3 p) {
  vec3 q = p + gBend;
  float w1 = lumps(q * 0.55);
  float w2 = lumps(TURN * q * 1.25 + 2.0);
  float ph = dot(q, vec3(0.62, 0.55, -0.56)) * 2.6 * uRipple + 3.2 * w1 + 1.5 * w2;
  float band = 0.5 + 0.5 * sin(ph);
  band *= band;                                              // wide soft crests, wider dark between
  float feather = 0.72 + 0.28 * sin(dot(q, vec3(-0.35, 0.60, 0.72)) * 9.0 * uRipple + 2.0 * w2 + ph * 0.5);
  float patchy = smoothstep(-0.9 + 1.4 * uGaps, 0.5 + 0.6 * uGaps, lumps(q * 0.33 + 4.0) + 0.5 * w2);
  return clamp(band * feather * patchy, 0.0, 1.0);
}

float heightAt(vec3 p) { return veil(p); }

void main() {
  vec3 q0 = vObjPos * uScale * 3.2 + uTime * uDrift * vec3(0.03, 0.0, 0.018);
  gBend = 1.0 * (vec3(vnoise(q0 * 0.4), vnoise(q0 * 0.4 + 31.0), vnoise(q0 * 0.4 + 67.0)) - 0.5) + vec3(0.0, uTime * uDrift * 0.01, 0.0);
  Relief r = reliefMarch(q0, 0.12 * uDepth);
  float d = veil(r.p);
  float soft = vnoise(r.p * 2.2 + 3.0);
  d *= 0.8 + 0.4 * soft;

  // the sun is below the horizon: the veil shines by itself, strongest where the surface turns down and out
  float horizon = mix(1.0, smoothstep(1.0, -0.5, r.Ng.y) * 0.85 + 0.15, uHorizon);
  float lit = 0.6 + 0.4 * softLight(r, 0.4, 0.9, 0.5);
  float glow = d * horizon * lit * uGlow;
  vec3 silver = mix(uElectric, vec3(0.92, 0.98, 1.0), 0.85);
  vec3 col = uSky * (1.0 + 0.5 * horizon);
  col += uElectric * smoothstep(0.0, 0.55, glow) * 0.8;
  col = mix(col, silver, smoothstep(0.35, 1.0, glow) * 0.8);
  float fwd = pow(clamp(dot(-r.V, r.L), 0.0, 1.0), 3.0);
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  col += fwd * d * 0.35 * silver;
  col = mix(col, uSky * 1.3 + uElectric * 0.06, pow(edge, 3.0) * 0.6);
  col = min(col, vec3(1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
