import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'hay-bale',
  name: 'Hay Bale',
  family: 'Heightened materials',
  tagline: 'Packed golden straw: glossy hollow stalks lying over each other, shaded straw in the gaps, cut ends on the bale face and baling twine biting in',
  concepts: ['solid field of leaning cylinders (stalks one way, cut ends the other)', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'anisotropic tubular highlight', 'back-light glow through straw'],
  perf: 'Heavy for the gallery: up to 16 height samples per pixel (8 march + 2 refine, 4 normal, 2 shadow), four hashes each.',
  background: '#141109',
  floor: { uScale: 0.5, uDepth: 0.55, uTwineWidth: 0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uStraw: { type: 'color', value: '#e0b952', label: 'Straw' },
    uShade: { type: 'color', value: '#6a4812', label: 'Shaded straw' },
    uGreen: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Green stems' },
    uGloss: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Stalk gloss' },
    uTwine: { type: 'color', value: '#3b78b4', label: 'Twine' },
    uTwineWidth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Twine width' },
    uOutlineColor: { type: 'color', value: '#2a1a06', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uStraw;
uniform vec3 uShade;
uniform float uGreen;
uniform float uGloss;
uniform vec3 uTwine;
uniform float uTwineWidth;

#define RELIEF_STEPS 8
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 5.0
#define RELIEF_EPS 0.03
// ---- relief kit (shared by the Heightened materials family; self-contained in each file) ----
// The material is a solid 3D height field in object space. The view ray is marched a little way
// under the surface until it meets that field (parallax occlusion without UVs or vertex
// displacement), a second short march toward the light gives self-shadowing, and the gradient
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
      // two bisections pin the hit down, so cliffs don't show the march steps
      for (int k = 0; k < 2; k++) {
        float m = 0.5 * (fPrev + f);
        if (1.0 - heightAt(q0 + sv * m) - m <= 0.0) f = m; else fPrev = m;
      }
      f = 0.5 * (fPrev + f);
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

  // self-shadow: climb from the hit point toward the light and see what stands in the way
  float cl = dot(Lo, No);
  float occ = 0.0;
  if (cl > 0.0 && deepPx > 2.0) {
    vec3 lv = Lo * (depth / max(cl, 0.3));
    float df = 1.0 - r.h;
    for (int j = 1; j <= RELIEF_SHADOW_STEPS; j++) {
      float c = df * float(j) / float(RELIEF_SHADOW_STEPS);
      occ = max(occ, (heightAt(r.p + lv * c) - r.h - c) / (0.35 + c));
    }
  }
  r.shadow = 1.0 - clamp(occ * RELIEF_SHADOW_HARD, 0.0, 1.0);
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

const float STALK_LEN = 36.0;     // in stalk widths
const float TWINE_GAP = 12.0;
const float UNDER = 0.34;         // height of the packed straw underneath the top stalks
float gFaceX;   // 1 on faces that cut across the stalks

// Stalks lie along x. Around each point the four nearest stalks are tested and the one whose
// top is highest wins, so stalks really do lie over each other. Each tube rounds down to the
// packed layer underneath, so there are no cliffs for the march to stair-step on.
// returns x = height, y = per-stalk random, z = second random, w = 1 on twine
vec4 straw(vec3 p) {
  vec2 c = p.yz;
  vec2 b = floor(c - 0.5), f = c - b;
  float top = UNDER;
  vec2 who = vec2(0.25, 0.3);
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 cid = b + g;
    float s = p.x / STALK_LEN + fract(sin(dot(cid, vec2(12.9898, 78.233))) * 43758.5453) * 5.0;
    float si = floor(s), sf = fract(s) - 0.5;
    vec3 hs = hash33(vec3(cid, si));
    vec2 ctr = g + 0.5 + (hs.xy - 0.5) * 0.9 + (hs.zx - 0.5) * sf * 1.5;   // each stalk leans its own way
    float rad = 0.52 + 0.2 * hs.z;
    vec2 o = f - ctr;
    float t = 1.0 - dot(o, o) / (rad * rad);
    if (t > 0.0) {
      float hh = mix(UNDER, 0.66 + 0.34 * hs.x, sqrt(t));
      hh -= 0.30 * gFaceX * smoothstep(0.75, 0.9, t);     // cut ends are hollow
      if (hh > top) { top = hh; who = hs.yz; }
    }
  }
  // twine: a twisted cord round the bale that bites into the straw
  float onTw = 0.0;
  if (uTwineWidth > 0.0 && gFaceX < 0.5) {
    float tw = abs(fract(p.x / TWINE_GAP) - 0.5) * TWINE_GAP;
    float wdt = 0.6 * uTwineWidth;
    top *= mix(0.62, 1.0, smoothstep(wdt, wdt * 3.5, tw));
    float k = 1.0 - (tw * tw) / (wdt * wdt);
    if (k > 0.0) {
      float ply = 0.5 + 0.5 * sin((p.y + p.z) * 5.5 + p.x * 5.0 / wdt);
      top = 0.60 + 0.34 * sqrt(k) + 0.06 * ply;
      onTw = 1.0;
      who = vec2(ply, 0.5);
    }
  }
  return vec4(top, who, onTw);
}

float heightAt(vec3 p) { return straw(p).x; }

void main() {
  vec3 q0 = vObjPos * uScale * 20.0;
  vec3 no = normalize(vObjNormal);
  gFaceX = smoothstep(0.6, 0.85, abs(no.x));
  float far = smoothstep(0.10, 0.40, length(fwidth(q0)));     // stalks thinner than a few pixels
  Relief r = reliefMarch(q0, 0.6 * uDepth * (1.0 - far));
  vec4 st = straw(r.p);
  float under = 1.0 - smoothstep(UNDER, UNDER + 0.08, r.h);

  // colour: gold, bleached and a few still-green stems; long streaks down each stalk
  float streak = vnoise(vec3(r.p.x * 0.6, r.p.yz * 7.0)) - 0.5;
  vec3 alb = uStraw * (0.82 + 0.34 * st.y);
  alb = mix(alb, mix(uStraw, vec3(1.0, 0.95, 0.75), 0.6), smoothstep(0.7, 1.0, st.z) * 0.6);      // sun-bleached
  alb = mix(alb, uStraw * vec3(0.72, 0.88, 0.55), step(1.0 - 0.35 * uGreen, st.y) * 0.8);         // green
  alb *= 1.0 + 0.4 * streak * (1.0 - far);
  alb = mix(alb, uStraw * 0.9, far * 0.8);                 // far away the stalks blend to their mean
  vec3 twine = uTwine * (0.55 + 0.75 * st.y);
  alb = mix(alb, twine, st.w);
  float cav = smoothstep(UNDER - 0.12, 0.62, r.h);
  alb = mix(mix(uShade, uStraw, 0.4), alb, mix(cav, 1.0, far * 0.7));    // the gaps show shaded straw, not a void

  float dif = reliefDiffuse(r, 0.3);
  vec3 amb = reliefAmbient(r, mix(cav, 1.0, 0.55), vec3(0.46, 0.45, 0.44), vec3(0.34, 0.26, 0.14));
  vec3 col = alb * (amb + dif * 1.0 * uLightColor);

  // waxy stalks: a highlight that runs the length of each tube
  vec3 T = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  float th = dot(T, r.H);
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float tube = pow(max(1.0 - th * th, 0.0), 8.0) * pow(ndh, 18.0);
  col += uGloss * lit * tube * 0.8 * (1.0 - st.w) * (1.0 - gFaceX) * mix(uStraw, vec3(1.0), 0.6) * uLightColor;
  // thin dry straw glows a little when the light is behind it
  float back = pow(clamp(dot(r.V, -r.L) * 0.5 + 0.5, 0.0, 1.0), 3.0) * pow(1.0 - max(dot(r.Ng, r.V), 0.0), 2.0);
  col += back * 0.5 * cav * uStraw * uLightColor;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
