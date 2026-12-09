import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'dry-ice-fog',
  name: 'Dry Ice Fog',
  family: 'Smoke',
  tagline: "Dry-ice fog: heavy white vapour pooling on the floor and pouring down off everything it touches, thick and low, with cold blue shadows",
  concepts: ["world-space three-scale density that sinks instead of rising", "height-weighted cover (dense low, bare high)", "parallax relief march", "light march through the density (soft volume shadow)", "downward streaking on slopes", "cold shadow ramp over a dark body"],
  perf: "Moderate: up to 14 height samples per pixel (5 march + 3 refine, 4 normal, 2 light); the density is sines only, with all value noise done once per pixel.",
  background: '#0d121b',
  floor: { uScale: 0.55, uDepth: 0.8, uLevel: 1.0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uFog: { type: 'color', value: '#f2f7ff', label: 'Fog' },
    uShade: { type: 'color', value: '#6f95cf', label: 'Cold shadow' },
    uBody: { type: 'color', value: '#141b29', label: 'Bare surface' },
    uLevel: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Fog level' },
    uPour: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Pour speed' },
    uCreep: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Creep speed' },
    uOutlineColor: { type: 'color', value: '#101018', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uFog;
uniform vec3 uShade;
uniform vec3 uBody;
uniform float uLevel;
uniform float uPour;
uniform float uCreep;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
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

const float K = 4.2;
vec3 worldOf(vec3 p) { return (modelMatrix * vec4(p / (uScale * K), 1.0)).xyz * uScale * K; }
vec3 gBend;    // a broad wobble, sampled once per pixel
float gSlope;  // 0 on level ground, 1 on a wall: fog pours down walls and creeps over floors

// x = density, y = how much of it survives at this height
vec2 density(vec3 p) {
  vec3 w = worldOf(p);
  vec3 q = (w + gBend) * vec3(1.0, mix(1.0, 0.45, gSlope), 1.0);     // on slopes it draws out into falling streaks
  q.y += uTime * uPour * 0.5 * gSlope;                              // sinking
  q.xz += uTime * uCreep * vec2(0.10, 0.06) * (1.0 - gSlope);       // creeping
  float big = lumps(q * 0.8);
  vec3 q2 = TURN * q * 1.9 + big * 0.9 + vec3(uTime * uCreep * 0.07, 0.0, 0.0);
  float mid = lumps(q2);
  float d = 0.5 + 0.22 * big + 0.18 * mid + 0.10 * lumps(TURN * q2 * 2.2 + mid * 0.7);
  float lvl = uLevel * 6.5 * uScale;                                // fog top, in pattern units of world height
  float keep = 1.0 - smoothstep(lvl * 0.2, lvl * 1.1 + 0.3, w.y + (0.5 - d) * 5.0);
  return vec2(d, keep);
}

float heightAt(vec3 p) {
  vec2 d = density(p);
  float s = clamp((d.x - 0.15) / 0.7, 0.0, 1.0);
  return s * (2.0 - s) * d.y;
}

void main() {
  vec3 q0 = vObjPos * uScale * K;
  vec3 NgW = normalize(vWorldNormal);
  if (!gl_FrontFacing) NgW = -NgW;
  gSlope = 1.0 - smoothstep(0.35, 0.95, abs(NgW.y));
  vec3 wq = vWorldPos * uScale * K + vec3(uTime * uCreep * 0.08, uTime * uPour * 0.4 * gSlope, 0.0);
  gBend = 1.0 * (vec3(vnoise(wq * 0.3), vnoise(wq * 0.3 + 31.0), vnoise(wq * 0.3 + 67.0)) - 0.5);
  Relief r = reliefMarch(q0, 0.5 * uDepth);
  vec2 d = density(r.p);
  float wisp = vnoise(worldOf(r.p) * vec3(2.2, mix(2.2, 0.8, gSlope), 2.2) + vec3(0.0, uTime * uPour * 1.1 * gSlope, 0.0)) - 0.5;
  float body = smoothstep(0.02, 0.5, d.y * (0.75 + 0.5 * d.x) + 0.3 * wisp * d.y);

  float toSun = dot(r.Ng, r.L);
  float lit = softLight(r, 0.85, 0.5, 0.9) * (1.0 + 0.4 * wisp);
  vec3 fog = mix(uShade * (0.45 + 0.35 * r.h), uFog * 0.97 * uLightColor, smoothstep(0.08, 0.9, lit));
  // where the fog has run off, the cold dark surface shows, with a faint sheen
  vec3 bare = uBody * (0.6 + 0.9 * clamp(toSun, 0.0, 1.0)) + uShade * 0.08;
  bare += 0.10 * pow(max(dot(r.Ng, r.H), 0.0), 30.0) * uLightColor;
  vec3 col = mix(bare, fog, body);
  float fwd = pow(clamp(dot(-r.V, r.L), 0.0, 1.0), 3.0);
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  col += fwd * body * pow(edge, 2.0) * 0.35 * uFog;
  col = min(col, vec3(1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
