import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'river-gravel',
  name: 'River Gravel',
  family: 'Heightened materials',
  tagline: 'Water-rounded pebbles bedded in sand: slate, quartz, rust and basalt, with wet patches that go dark and glassy',
  concepts: ['3D cell pebbles (two nearest cells)', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'wet / dry specular split with fresnel', 'per-pebble palette and banding'],
  perf: 'Heavy for the gallery: up to 17 height samples per pixel (9 march + 2 refine, 4 normal, 2 shadow), the cells hashed once per pixel.',
  background: '#10151a',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSand: { type: 'color', value: '#b9a47e', label: 'Sand' },
    uTint: { type: 'color', value: '#9c958a', label: 'Stone tint' },
    uVariety: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Colour variety' },
    uPacking: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Packing' },
    uWet: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Wetness' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Wet gloss' },
    uOutlineColor: { type: 'color', value: '#0c1014', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSand;
uniform vec3 uTint;
uniform float uVariety;
uniform float uPacking;
uniform float uWet;
uniform float uGloss;

#define RELIEF_STEPS 9
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.015
// Jittered 3D cells. The 8 cells around the pixel are hashed once (cellsPrepare) and every later
// lookup only measures distances to them, which is what keeps the relief march affordable.
vec3 gCellPos[8];
vec3 gCellId[8];
void cellsPrepare(vec3 x) {
  vec3 b = floor(x - 0.5);
  int n = 0;
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    gCellId[n] = c;
    gCellPos[n] = c + 0.5 + (hash33(c) - 0.5) * 0.8;
    n++;
  }
}
// the two nearest prepared cells: x = F1, y = F2
vec2 cells8(vec3 x, out vec3 id) {
  float d1 = 9.0, d2 = 9.0;
  id = gCellId[0];
  for (int n = 0; n < 8; n++) {
    vec3 o = gCellPos[n] - x;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; id = gCellId[n]; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
}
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

const vec3 STONES[6] = vec3[6](
  vec3(0.42, 0.46, 0.52),   // slate
  vec3(0.86, 0.84, 0.78),   // quartz
  vec3(0.62, 0.33, 0.20),   // rust
  vec3(0.13, 0.14, 0.16),   // basalt
  vec3(0.70, 0.58, 0.42),   // sandstone
  vec3(0.38, 0.47, 0.40)    // greenstone
);

vec3 gBend;   // a wobble, sampled once per pixel, that makes every pebble a different shape

// x = pebble dome 0..1 (0 on sand), yzw = pebble randoms
vec4 pebble(vec3 p, out vec3 id) {
  vec2 F = cells8(p + gBend, id);
  vec3 rnd = hash33(id + 1.7);
  float rad = (0.36 + 0.32 * rnd.x) * (0.7 + 0.5 * uPacking);
  float egg = sqrt(max(1.0 - F.x * F.x / (rad * rad), 0.0));          // an egg-shaped stone
  float inv = 1.0 - clamp((F.y - F.x - 0.03) / 0.22, 0.0, 1.0);          // squeezed where it meets its neighbour
  return vec4(min(egg, sqrt(1.0 - inv * inv)), rnd);
}

float heightAt(vec3 p) {
  vec3 id;
  vec4 pb = pebble(p, id);
  return 0.20 + pb.x * (0.50 + 0.30 * pb.z);
}

void main() {
  vec3 q0 = vObjPos * uScale * 6.5 + vec3(0.31, 0.17, 0.5);   // keeps a flat floor off the cell lattice's mid-plane
  gBend = 0.30 * (vec3(vnoise(q0 * 1.5), vnoise(q0 * 1.5 + 31.0), vnoise(q0 * 1.5 + 67.0)) - 0.5);
  float fine = 1.0 - smoothstep(0.015, 0.05, length(fwidth(q0)));
  float depth = 0.34 * uDepth;
  cellsPrepare(q0 + gBend + 0.5 * reliefSlide(depth));
  Relief r = reliefMarch(q0, depth);
  vec3 id;
  vec4 pb = pebble(r.p, id);
  float stone = smoothstep(0.0, 0.10, pb.x);

  // each pebble: a stone type, its own shade, speckles, and sometimes a band of quartz
  int k = int(floor(pb.w * 5.999));
  vec3 base = mix(uTint, STONES[k] * (0.55 + 0.9 * uTint), uVariety);
  base *= 0.75 + 0.5 * pb.y;
  float spk = vnoise(r.p * 13.0 + pb.w * 50.0);
  base *= 0.82 + 0.36 * spk * fine;
  vec3 dir = normalize(hash33(id * 1.3 + 5.0) - 0.5);
  float band = sin(dot(r.p, dir) * 11.0 + 5.0 * vnoise(r.p * 2.0)) * 0.5 + 0.5;
  base = mix(base, vec3(0.9, 0.88, 0.84), smoothstep(0.86, 0.96, band) * step(0.6, pb.z) * 0.7 * uVariety);
  vec3 sand = uSand * (0.85 + 0.5 * vnoise(r.p * 42.0) * fine + 0.2 * vnoise(r.p * 1.3));
  vec3 alb = mix(sand, base, stone);

  // water: patches where the river still reaches; it sits in the low places first
  float wn = 0.6 * vnoise(q0 * 0.22 + 2.0) + 0.4 * vnoise(q0 * 0.6);
  float wet = smoothstep(0.50, 0.40, wn + 0.16 * (r.h - 0.5) - 0.45 * (uWet - 0.5));
  wet *= step(0.001, uWet);
  alb = mix(alb, alb * alb * 1.5 + alb * 0.18, wet * 0.85);     // wet stone: darker and richer
  alb *= 1.0 + 0.10 * (1.0 - wet) * stone;                       // dry stone: dusty
  float cav = mix(smoothstep(0.12, 0.7, r.h), 1.0, 0.45 * (1.0 - stone));
  alb *= mix(0.30, 1.0, cav);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.40, 0.44, 0.52), vec3(0.24, 0.20, 0.15));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);

  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  float skyFace = 0.3 + 0.7 * smoothstep(-0.3, 0.5, dot(r.Ng, r.L));
  vec3 wetSpec = uLightColor * (pow(ndh, 180.0) * 1.1 * lit + pow(ndh, 30.0) * 0.12 * lit) + fres * 0.30 * cav * skyFace * vec3(0.6, 0.72, 0.9);
  vec3 drySpec = uLightColor * pow(ndh, 14.0) * 0.05 * lit * stone;
  col += mix(drySpec, wetSpec * uGloss, wet);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
