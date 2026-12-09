import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mackerel-sky',
  name: 'Mackerel Sky',
  family: 'Cloud surfaces',
  tagline: 'Altocumulus like fish scales: small soft puffs in uneven rows with blue showing between, frayed at the edges and thin enough to glow',
  concepts: ['blurred-blob density on two offset grids (staggered puffs, no row direction)', 'parallax relief march', 'light march through the density (soft volume shadow)', 'thin-cloud translucency (frayed edges melt into sky)', 'forward-scatter glow when back-lit', 'coverage field'],
  perf: 'Light for this family: up to 13 height samples per pixel (4 march + 3 refine, 4 normal, 2 light); the density is plain arithmetic (no noise, no loops), with all value noise done once per pixel.',
  background: '#2f6fc0',
  floor: { uScale: 0.55, uDepth: 0.8, uCover: 0.45 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uCloud: { type: 'color', value: '#fffaf0', label: 'Cloud' },
    uShade: { type: 'color', value: '#93a9cf', label: 'Shade' },
    uSky: { type: 'color', value: '#2f6fc0', label: 'Sky (match the backdrop)' },
    uCover: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Cloud cover' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Glow-through' },
    uDrift: { type: 'float', value: 1.0, min: 0, max: 5, step: 0.05, label: 'Drift speed' },
    uOutlineColor: { type: 'color', value: '#1d477f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uCloud;
uniform vec3 uShade;
uniform vec3 uSky;
uniform float uCover;
uniform float uGlow;
uniform float uDrift;

#define RELIEF_STEPS 4
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 3.0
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

vec3 gBend;    // bends the rows, sampled once per pixel
float gThr;    // density below this is clear sky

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

const mat3 TURN = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.00, 0.48, 0.64, 0.60);

// any cut through the grids gives staggered rows of puffs, like scales, whichever way the surface
// faces; a second, turned and finer set makes the puffs uneven in size and the rows untidy
float density(vec3 p) {
  vec3 q = p + gBend;
  return 0.75 * puffs(q) + 0.35 * puffs(TURN * q * 1.55 + 0.4);
}

float heightAt(vec3 p) {
  float s = clamp((density(p) - gThr) / 0.45, 0.0, 1.0);
  return s * (2.0 - s);
}

void main() {
  vec3 q0 = vObjPos * uScale * 6.8 + uTime * uDrift * vec3(0.10, 0.0, 0.04);
  gBend = 1.3 * (vec3(vnoise(q0 * 0.3), vnoise(q0 * 0.3 + 31.0), vnoise(q0 * 0.3 + 67.0)) - 0.5);
  float cn = 0.65 * vnoise(q0 * 0.15 + 3.0) + 0.35 * vnoise(q0 * 0.42);
  gThr = 0.42 - 0.2 * uCover + (0.5 - cn) * 0.2;
  float far = smoothstep(0.12, 0.4, length(fwidth(q0)));      // puffs only a few pixels across
  Relief r = reliefMarch(q0, 0.3 * uDepth * (1.0 - far));

  // frayed, see-through-looking edges: the outline is eaten by two scales of noise and fades in slowly
  float fine = vnoise(r.p * 7.0 + 2.0);
  float fray = 0.6 * (vnoise(r.p * 2.6 + 11.0) - 0.5) + 0.4 * (fine - 0.5);
  float body = smoothstep(-0.03, 0.2, density(r.p) - gThr + 0.16 * fray);

  float toSun = dot(r.Ng, r.L);
  vec3 Ns = normalize(mix(r.Ng, r.N, 0.6));
  float sun = clamp((dot(Ns, r.L) + 0.7) / 1.7, 0.0, 1.0);    // thin cloud: light gets nearly all the way round
  float lit = sun * smoothstep(-0.5, 0.5, toSun) * mix(1.0, r.shadow, 0.7);
  lit *= mix(0.6, 1.0, smoothstep(0.0, 0.7, r.h)) * (0.94 + 0.2 * fray);
  vec3 shade = uShade * (0.82 + 0.25 * (Ns.y * 0.5 + 0.5));
  vec3 col = mix(shade, uCloud * 0.97 * uLightColor, smoothstep(0.0, 0.85, lit));
  // back-lit, the thin puffs light up from inside, brightest where they are thinnest
  float fwd = pow(clamp(dot(-r.V, r.L), 0.0, 1.0), 2.0);
  col += uGlow * fwd * (0.25 + 0.5 * (1.0 - r.h)) * uCloud * uLightColor;
  col = min(col, vec3(1.0));

  // the sky between: a touch brighter toward the light; the whole form melts into it at the rim
  vec3 sky = uSky * (0.92 + 0.14 * smoothstep(-0.5, 1.0, toSun));
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  body *= (1.0 - 0.6 * pow(edge, 3.0)) * mix(0.94, 0.7, far);
  col = mix(sky, col, body);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
