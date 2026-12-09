import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'iridescent-pileus',
  name: 'Iridescent Pileus',
  family: 'Cloud surfaces',
  tagline: 'A lenticular cap cloud: smooth stacked sheets like a pile of plates, with pastel pink and green iridescence blooming near the light',
  concepts: ['analytic laminar sheets (stacked lens profile)', 'parallax relief march', 'light march through the density (soft volume shadow)', 'cloud iridescence by scattering angle and sheet thickness', 'silky sheen + powder', 'soft rim fading to sky'],
  perf: 'Light for this family: up to 18 height samples per pixel (8 march + 3 refine, 4 normal, 3 light), each a few arithmetic ops and no noise.',
  background: '#1f3f66',
  floor: { uScale: 0.5, uDepth: 0.8, uIrid: 0.6, uSheets: 1.4 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uCloud: { type: 'color', value: '#f6f3ee', label: 'Cloud' },
    uShade: { type: 'color', value: '#6f84a8', label: 'Shade' },
    uSky: { type: 'color', value: '#1f3f66', label: 'Sky (match the backdrop)' },
    uSheets: { type: 'float', value: 3.0, min: 1, max: 12, step: 0.1, label: 'Sheets per unit' },
    uIrid: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Iridescence' },
    uDrift: { type: 'float', value: 1.0, min: 0, max: 5, step: 0.05, label: 'Drift speed' },
    uOutlineColor: { type: 'color', value: '#13294a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uCloud;
uniform vec3 uShade;
uniform vec3 uSky;
uniform float uSheets;
uniform float uIrid;
uniform float uDrift;

#define RELIEF_STEPS 8
#define RELIEF_SHADOW_STEPS 3
#define RELIEF_SHADOW_HARD 7.0
#define RELIEF_EPS 0.008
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

float gWarp;   // lifts and dips the sheets, sampled once per pixel

// position within the stack: integer part = which sheet, fraction = 0 at its sharp lower lip
float sheetCoord(vec3 p) { return p.y * uSheets + gWarp; }

float heightAt(vec3 p) {
  float f = fract(sheetCoord(p));
  // each sheet: a crisp rounded lip, then a long smooth slope back under the sheet above
  return 0.10 + 0.90 * smoothstep(0.0, 0.07, f) * (1.0 - 0.6 * smoothstep(0.07, 1.0, f));
}

void main() {
  vec3 q0 = vObjPos * uScale;
  vec3 dq = q0 + uTime * uDrift * vec3(0.012, 0.0, 0.006);
  gWarp = 2.0 * vnoise(vec3(dq.x * 0.9, dq.y * 0.35, dq.z * 0.9) + 2.0) + 0.7 * vnoise(vec3(dq.x * 2.3, dq.y * 0.8, dq.z * 2.3)) + uTime * uDrift * 0.01;
  float far = smoothstep(0.15, 0.5, length(fwidth(q0)) * uSheets);
  Relief r = reliefMarch(q0, 0.12 * uDepth * (1.0 - far));
  float s = sheetCoord(r.p);
  float f = fract(s);
  float lip = 1.0 - smoothstep(0.0, 0.3, f);          // the thin leading edge of the sheet

  float toSun = dot(r.Ng, r.L);
  float cav = smoothstep(0.1, 0.7, r.h);
  float streak = vnoise(vec3(r.p.x * 2.0, s * 3.0, r.p.z * 2.0));       // faint flow lines along the sheets
  float dif = reliefDiffuse(r, 0.6);
  float powder = mix(1.0, 1.0 - exp(-4.0 * r.h), 0.5 * smoothstep(0.0, 0.6, toSun));
  float lit = dif * powder * (0.93 + 0.14 * (streak - 0.5));
  vec3 shade = uShade * (0.8 + 0.4 * (r.N.y * 0.5 + 0.5)) * mix(0.75, 1.0, cav);
  vec3 col = mix(shade, uCloud * 0.96 * uLightColor, smoothstep(0.0, 0.9, lit));
  // silky sheen across the smooth tops
  float ndh = max(dot(r.N, r.H), 0.0);
  col += 0.10 * pow(ndh, 12.0) * reliefLit(r) * uLightColor;

  // iridescence: colour depends on the scattering angle and on droplet size, which changes across
  // each sheet; it shows near the light: around the highlight, and all round when back-lit
  float fwd = clamp(dot(-r.V, r.L), 0.0, 1.0);
  float ang = acos(clamp(dot(r.N, r.H), -1.0, 1.0));
  float phase = ang * 2.2 + f * 0.9 + 0.35 * floor(s) + 0.5 * streak + acos(fwd) * 1.2;
  vec3 pastel = 0.5 + 0.5 * cos(6.2832 * (phase + vec3(0.0, 0.33, 0.67)));
  pastel = mix(vec3(1.0), pastel, 0.6);
  float near = max(pow(ndh, 2.5) * smoothstep(-0.1, 0.4, toSun), pow(fwd, 1.5));
  float amount = clamp(uIrid * near * (0.45 + 0.75 * lip), 0.0, 1.0);
  col = mix(col, col * pastel * 1.12 + pastel * 0.10 * near, amount);

  // edges melt into the sky; back-lit lips glow
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  float soft = pow(edge, 3.0) * mix(1.0, 0.45, smoothstep(-0.2, 0.6, toSun));
  col = mix(col, uSky, clamp(soft, 0.0, 0.75));
  col += pow(fwd, 3.0) * (0.35 * lip + 0.6 * pow(edge, 3.0)) * mix(uCloud, pastel, 0.5 * clamp(uIrid, 0.0, 1.0)) * uLightColor;

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
