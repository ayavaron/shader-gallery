import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'catoctin-greenstone',
  name: 'Catoctin Greenstone',
  family: 'Shenandoah: rock',
  tagline: 'Old lava from the Blue Ridge crest: dull, mottled grey-green metabasalt whose soft weathered skin peels off in thin flakes, with a few small pale gas-bubble fillings and rusty hairline fractures',
  concepts: ['weathered skin peeling in two thin flake layers (relief, not colour)', '3D cell amygdules, sparse and slightly recessed', 'parallax relief march', 'self-shadowing toward the light', 'rust-haloed fracture planes', 'cavity occlusion + bent normal'],
  perf: 'Up to 13 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), each about twenty sines plus 8 cell distances; the cells are hashed once per pixel.',
  background: '#12171a',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uRock: { type: 'color', value: '#5d6b61', label: 'Fresh rock' },
    uSkin: { type: 'color', value: '#7d8676', label: 'Weathered skin' },
    uSkinAmount: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Skin cover' },
    uAmygdules: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Amygdules' },
    uRust: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Rusty fractures' },
    uMottle: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Mottling' },
    uOutlineColor: { type: 'color', value: '#0e1211', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uRock;
uniform vec3 uSkin;
uniform float uSkinAmount;
uniform float uAmygdules;
uniform float uRust;
uniform float uMottle;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 5.0
#define RELIEF_EPS 0.012
#define RELIEF_GRAZE 0.5   // floor on the view slope: caps how far a grazing ray slides
#define RELIEF_REFINE 2   // bisections after the first hit
#define CELLF 1.5
// cheap smooth lumps, 0..1, from warped sines: no hashing, so it can sit inside the height field
float lump(vec3 p) {
  vec3 s = sin(p + 1.7 * sin(p.yzx * 0.71 + 1.3));
  return 0.5 + 0.1667 * (s.x + s.y + s.z);
}
// Jittered 3D cells. The 8 cells around the pixel are hashed once (cellsPrepare) and every later
// lookup only measures distances to them, which keeps the relief march affordable.
vec3 gCellPos[8];
vec3 gCellId[8];
void cellsPrepare(vec3 x, float jitter) {
  vec3 b = floor(x - 0.5);
  int n = 0;
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    gCellId[n] = c;
    gCellPos[n] = c + 0.5 + (hash33(c) - 0.5) * jitter;
    n++;
  }
}
// the two nearest prepared cells: x = F1, y = F2; idx = which cell is nearest
vec2 cells8(vec3 x, out int idx) {
  float d1 = 9.0, d2 = 9.0;
  idx = 0;
  for (int n = 0; n < 8; n++) {
    vec3 o = gCellPos[n] - x;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; idx = n; } else if (d < d2) d2 = d;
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

float gJw;     // wander of the fracture planes, sampled once per pixel
float gSkinHi; // fine ragged edge of the weathered skin
vec3 gNo;      // object-space surface normal

float fracSet(vec3 p, vec3 D, float f, float off) {
  // a fracture lying nearly flat in the surface would open into a wide hole: let it die out there
  return abs(fract(dot(p, D) * f + off) - 0.5) / f + 9.0 * smoothstep(0.55, 0.9, abs(dot(gNo, D)));
}
float fracDist(vec3 p) {
  return min(fracSet(p, vec3(0.62, 0.70, 0.35), 0.075, gJw + 0.37),
             fracSet(p, vec3(-0.70, 0.30, 0.65), 0.055, 0.80 - 1.3 * gJw));
}
// the skin comes away in two thin sheets: x = lower flake present, y = upper flake present
vec2 skinAt(vec3 p) {
  // two sets of lumps at unrelated scales and angles, so the flakes never fall into a rhythm
  float s = 0.58 * lump(p * 0.83 + 4.0) + 0.42 * lump(vec3(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6, p.z) * 2.3 + 1.0) + gSkinHi;
  float th = mix(1.25, 0.30, uSkinAmount);
  return vec2(smoothstep(th, th + 0.012, s), smoothstep(th + 0.13, th + 0.142, s));
}
// x = 1 inside an amygdule, y = its bowl 0..1, z, w = randoms
vec4 amyg(vec3 p) {
  int n;
  vec2 F = cells8(p * CELLF, n);
  vec3 rnd = hash33(gCellId[n] + 2.3);
  float rad = (0.05 + 0.15 * rnd.y * rnd.y) * step(1.0 - 0.6 * uAmygdules, rnd.x);
  float d = F.x / max(rad, 1e-4);
  return vec4(1.0 - smoothstep(0.75, 1.0, d), sqrt(max(1.0 - d * d, 0.0)), rnd.z, rnd.y);
}

float heightAt(vec3 p) {
  vec2 sk = skinAt(p);
  vec4 a = amyg(p);
  // lumpy rock, then two thin flakes of skin with sharp broken edges
  float h = 0.22 + 0.20 * lump(p * 1.3) + 0.24 * sk.x + 0.22 * sk.y;
  h -= 0.10 * a.x * a.y;                       // the fillings sit a little below the surface
  h *= mix(1.0, smoothstep(0.0, 0.10, fracDist(p)), uRust * 0.7);
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 6.0 + vec3(0.31, 0.17, 0.5);
  gNo = normalize(vObjNormal);
  gJw = 0.5 * vnoise(q0 * 0.2 + 1.5) + 0.10 * vnoise(q0 * 0.9);
  gSkinHi = 0.30 * vnoise(q0 * 0.6) + 0.14 * vnoise(q0 * 2.4) + 0.06 * vnoise(q0 * 8.0);
  float depth = 0.36 * uDepth;
  cellsPrepare((q0 + 0.5 * reliefSlide(depth)) * CELLF, 0.9);
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.02, 0.07, r.px);

  vec2 sk = skinAt(r.p);
  vec4 a = amyg(r.p);

  // dull, mottled grey-green: soft clouds of greener, greyer and faintly purple rock
  float g1 = vnoise(r.p * 9.0), g2 = vnoise(r.p * 2.2 + 3.0);
  float m1 = vnoise(r.p * 0.7 + 6.0), m2 = vnoise(r.p * 1.3 + 11.0);
  vec3 fresh = uRock * (0.84 + 0.20 * g2 + 0.16 * g1 * fine);
  fresh = mix(fresh, fresh * vec3(0.90, 1.06, 0.86), smoothstep(0.35, 0.75, m1) * uMottle);
  fresh = mix(fresh, fresh * vec3(1.04, 0.94, 1.04), smoothstep(0.50, 0.85, m2) * uMottle * 0.8);
  // the skin is the same rock gone chalky: a little paler and greyer, tan where it is oldest
  vec3 skin = mix(fresh, uSkin, 0.75) * (0.92 + 0.12 * g2 + 0.10 * g1 * fine);
  skin = mix(skin, skin * vec3(1.10, 1.0, 0.84), smoothstep(0.45, 0.8, vnoise(q0 * 0.6 + 9.0)) * 0.6);
  vec3 alb = mix(fresh, skin, 0.22 * sk.x + 0.28 * sk.y);
  // the broken edge of each flake: a thin dark undercut line
  float lip = 4.0 * (sk.x * (1.0 - sk.x) + sk.y * (1.0 - sk.y));
  alb *= 1.0 - 0.15 * lip;

  // amygdules: small, sparse, cream to pale green, soft-edged
  vec3 fill = mix(vec3(0.74, 0.72, 0.62), vec3(0.62, 0.70, 0.52), smoothstep(0.3, 0.7, a.z));
  alb = mix(alb, fill * (0.85 + 0.2 * g1), a.x * 0.7);

  // fractures: a dark hairline with a narrow rusty halo
  float fd = fracDist(r.p);
  float halo = (1.0 - smoothstep(0.02, 0.18 + 0.35 * vnoise(q0 * 0.8 + 2.0), fd)) * uRust;
  alb = mix(alb, vec3(0.36, 0.22, 0.12) * (0.7 + 0.6 * g2), halo * 0.55);
  alb = mix(alb, vec3(0.10, 0.07, 0.05), (1.0 - smoothstep(0.0, 0.06, fd)) * uRust);

  float cav = smoothstep(0.0, 0.32, r.h);
  alb *= mix(0.55, 1.0, cav);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.40, 0.45, 0.50), vec3(0.20, 0.20, 0.15));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);

  // a dull stone: a broad faint sheen, and a slow damp glint in the mineral fillings
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float tw = 0.85 + 0.15 * sin(uTime * 0.5 + a.w * 40.0);
  col += uLightColor * lit * (pow(ndh, 12.0) * 0.04 + a.x * tw * pow(ndh, 40.0) * 0.12);
  float fres = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += fres * 0.07 * cav * vec3(0.55, 0.68, 0.80);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
