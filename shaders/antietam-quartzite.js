import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'antietam-quartzite',
  name: 'Antietam Quartzite',
  family: 'Shenandoah: rock',
  tagline: 'Hard beach sand turned to stone: sugary off-white quartzite breaking into square blocks along its beds and joints, rust weeping from the cracks, and clusters of Skolithos worm burrows as small dark pits',
  concepts: ['solid 3D beds cut by two joint sets into stepped blocks', 'parallax relief march', 'self-shadowing toward the light', 'burrow tubes extruded through the beds (2D cells), in clusters', 'iron halos and drip streaks along joints and bedding', 'sugary grain sparkle'],
  perf: 'Up to 13 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), each 9 distances to tube centres hashed once per pixel, five hashes and a few sines.',
  background: '#151a20',
  floor: { uScale: 0.55, uDepth: 0.8, uAxis: 1 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uStone: { type: 'color', value: '#b9b6ad', label: 'Quartzite' },
    uIron: { type: 'color', value: '#96592c', label: 'Iron stain' },
    uStain: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Staining' },
    uTubes: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Burrows' },
    uBlocky: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Block steps' },
    uSparkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Grain sparkle' },
    uAxis: { type: 'float', value: 0, min: 0, max: 1, step: 1, label: 'Bedding normal (0 = Y, 1 = Z)' },
    uOutlineColor: { type: 'color', value: '#15120e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uStone;
uniform vec3 uIron;
uniform float uStain;
uniform float uTubes;
uniform float uBlocky;
uniform float uSparkle;
uniform float uAxis;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.5
#define RELIEF_EPS 0.012
#define RELIEF_GRAZE 0.3   // floor on the view slope: caps how far a grazing ray slides
#define RELIEF_REFINE 2   // bisections after the first hit
#define TUBEF 1.8
// cheap smooth lumps, 0..1, from warped sines: no hashing, so it can sit inside the height field
float lump(vec3 p) {
  vec3 s = sin(p + 1.7 * sin(p.yzx * 0.71 + 1.3));
  return 0.5 + 0.1667 * (s.x + s.y + s.z);
}
// Jittered 2D cells (columns / tubes run along the third axis). The 9 cells around the pixel are
// hashed once; lookups only measure distances to them.
vec2 gC2Pos[9];
vec2 gC2Id[9];
void cells2Prepare(vec2 x, float jitter) {
  vec2 b = floor(x);
  int n = 0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 c = b + vec2(float(i), float(j));
    gC2Id[n] = c;
    gC2Pos[n] = c + 0.5 + (hash33(vec3(c, 3.7)).xy - 0.5) * jitter;
    n++;
  }
}
// returns the distance to the border with the next-nearest cell; f1 = distance to the cell's
// point, idx = which cell
float cells2(vec2 x, out int idx, out float f1) {
  float d1 = 99.0, d2 = 99.0;
  idx = 0;
  int i2 = 0;
  for (int n = 0; n < 9; n++) {
    vec2 o = gC2Pos[n] - x;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; i2 = idx; d1 = d; idx = n; } else if (d < d2) { d2 = d; i2 = n; }
  }
  f1 = sqrt(d1);
  vec2 a = gC2Pos[idx], b = gC2Pos[i2];
  return dot(0.5 * (a + b) - x, normalize(b - a));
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
  return -Vo * (depth / max(dot(Vo, No), RELIEF_GRAZE));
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
  vec3 sv = -Vo * (depth / max(dot(Vo, No), RELIEF_GRAZE));
  // fewer steps where the whole relief is only a pixel or two deep on screen
  float deepPx = depth / max(r.px, 1e-5);
  int steps = clamp(int(deepPx * 1.5), 2, RELIEF_STEPS);
  float fPrev = 0.0, f = 0.0;
  for (int i = 1; i <= steps; i++) {
    f = float(i) / float(steps);
    if (1.0 - heightAt(q0 + sv * f) - f <= 0.0) {
      // a few bisections pin the hit down, so cliffs don't show the march steps
      for (int k = 0; k < RELIEF_REFINE; k++) {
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

float gW;        // gentle roll of the beds, sampled once per pixel
vec2 gJ;         // wander of the two joint sets
float gCluster;  // burrows come in colonies: 1 inside one
float gLie;      // 1 where the surface lies along the bedding, so a parting would open into a wide hole

vec3 bedSpace(vec3 p) { return uAxis > 0.5 ? p.xzy : p; }

struct Bed {
  float part;   // distance to the nearest bedding parting
  float joint;  // distance to the nearest joint
  float f;      // 0 at the bottom of the bed .. 1 at its top
  float lvl;    // how far this block stands out
  float tube;   // 1 inside a burrow
  float rnd;    // this block's random
};

Bed bed(vec3 p) {
  Bed b;
  vec3 a = bedSpace(p);
  float yb = a.y * 0.8 + gW;
  float i = floor(yb);
  b.f = yb - i;
  b.part = min(b.f, 1.0 - b.f) / 0.8 + 3.0 * gLie;
  // two joint sets, roughly square to each other, staggered from bed to bed like rough masonry
  float st = hash13(vec3(i, 2.0, 7.0));
  float u1 = (a.x + 0.3 * a.z) * 0.36 + gJ.x + 0.61 * st;
  float u2 = (a.z - 0.3 * a.x) * 0.25 + gJ.y + 1.37 * st;
  // only some planes of each set actually broke through this bed
  float k1 = floor(u1 + 0.5), k2 = floor(u2 + 0.5);
  float j1 = abs(u1 - k1) / 0.36 + 9.0 * step(hash13(vec3(k1, i, 4.0)), 0.4);
  float j2 = abs(u2 - k2) / 0.25 + 9.0 * step(hash13(vec3(k2, i, 8.0)), 0.4);
  b.joint = min(j1, j2);
  b.rnd = hash13(vec3(floor(u1) + 13.0 * i, floor(u2), i));
  b.lvl = 0.62 + uBlocky * 0.36 * (b.rnd - 0.5);
  // burrows: thin straight tubes perpendicular to the beds
  float d1 = 99.0; int n = 0;
  vec2 x = a.xz * TUBEF;
  for (int k = 0; k < 9; k++) {
    vec2 o = gC2Pos[k] - x;
    float d = dot(o, o);
    if (d < d1) { d1 = d; n = k; }
  }
  vec3 tr = hash33(vec3(gC2Id[n], 5.0));
  float rad = (0.10 + 0.10 * tr.y) * step(1.0 - uTubes, tr.x) * gCluster;
  b.tube = 1.0 - smoothstep(0.55, 1.0, sqrt(d1) / max(rad, 1e-4));
  return b;
}

float heightAt(vec3 p) {
  Bed b = bed(p);
  float h = b.lvl + 0.08 * lump(p * 2.2) + 0.05 * lump(p.zxy * 7.0);
  h -= 0.13 * b.tube;                                           // burrows weather into shallow pits and grooves
  h *= 0.25 + 0.75 * smoothstep(0.0, 0.07, min(b.part, b.joint));
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 5.0 + vec3(0.31, 0.17, 0.45);
  gW = 0.7 * vnoise(q0 * 0.18 + 2.0) + 0.10 * vnoise(q0 * 0.8);
  gJ = vec2(1.3 * vnoise(q0 * 0.15 + 5.0), 1.3 * vnoise(q0 * 0.15 + 9.0)) + 0.10 * vnoise(q0 * 0.9);
  gCluster = smoothstep(0.48, 0.62, vnoise(q0 * 0.33 + 3.0));
  gLie = smoothstep(0.6, 0.92, abs(bedSpace(normalize(vObjNormal)).y));
  float depth = 0.26 * uDepth;
  cells2Prepare(bedSpace(q0 + 0.5 * reliefSlide(depth)).xz * TUBEF, 0.85);
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.015, 0.05, r.px);

  Bed b = bed(r.p);
  vec3 a = bedSpace(r.p);
  float n1 = vnoise(r.p * 2.0 + 3.0), n2 = vnoise(r.p * 14.0);

  // sugary off-white to grey quartz sand, each block its own shade, warm or cool
  vec3 alb = uStone * (0.80 + 0.30 * b.rnd) * mix(vec3(1.03, 1.0, 0.94), vec3(0.95, 0.98, 1.03), fract(b.rnd * 7.3));
  alb *= 0.80 + 0.20 * n1 + 0.24 * n2 * fine;

  // iron: halos soaking in from joints and partings, here and there, and drip streaks below the partings
  float crack = min(b.part, b.joint);
  float where = smoothstep(0.45, 0.70, vnoise(q0 * 0.4 + 6.0) + 0.4 * (uStain - 0.5));
  float halo = (1.0 - smoothstep(0.02, 0.22 + 0.5 * n1, crack)) * where;
  vec3 no = bedSpace(normalize(vObjNormal));
  float side = 1.0 - smoothstep(0.5, 0.9, abs(no.y));
  float drip = smoothstep(0.50, 0.72, vnoise(vec3(a.x * 5.0, a.y * 0.45, a.z * 5.0) + 2.0)) * b.f * b.f * side;
  float stain = clamp(max(halo, drip * 0.8), 0.0, 1.0) * uStain;
  alb = mix(alb, mix(alb * vec3(0.95, 0.74, 0.52), uIron * (0.8 + 0.4 * n1), 0.25 + 0.5 * stain), stain * 0.9);
  alb = mix(alb, uIron * 0.42, (1.0 - smoothstep(0.0, 0.10, crack)) * (0.4 + 0.5 * uStain));

  // burrows: the fill is a touch darker and greyer than the sand around it
  alb = mix(alb, alb * vec3(0.66, 0.66, 0.68), b.tube * 0.85);

  float cav = smoothstep(0.05, 0.55, r.h);
  alb *= mix(0.4, 1.0, cav);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.42, 0.46, 0.54), vec3(0.24, 0.21, 0.16));
  vec3 col = alb * (amb + dif * 0.95 * uLightColor);

  // quartz grains: each a tiny facet that catches the light when it lines up
  float lit = reliefLit(r);
  vec3 gr = hash33(floor(r.p * 34.0));
  vec3 nf = normalize(r.N + (gr - 0.5) * 1.3 + 0.04 * sin(uTime * 0.5 + gr.zxy * 6.28));
  float spark = pow(max(dot(nf, r.H), 0.0), 60.0) * step(0.55, gr.x) * fine;
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * lit * (spark * 0.5 * uSparkle + pow(ndh, 24.0) * 0.06) * (1.0 - 0.6 * stain);
  float fres = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += fres * 0.07 * cav * vec3(0.6, 0.7, 0.85);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
