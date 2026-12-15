import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'blackrock-talus',
  name: 'Blackrock Talus',
  family: 'Shenandoah: rock',
  tagline: 'The boulder field on Blackrock Summit: a jumble of big angular quartzite blocks, tipped and stacked at every height, crusted with grey-green and black lichen, with black voids between',
  concepts: ['weighted 3D cells: blocks of different sizes, two tilted facets each', 'parallax relief march into deep voids', 'self-shadowing toward the light', 'per-block height so tall blocks overhang low ones', 'crustose and black lichen layers', 'cavity occlusion + bent normal'],
  perf: 'Up to 17 height samples per pixel (7 march + 4 refine, 4 normal, 2 shadow), each just 8 distances and two plane heights; the 8 block cells, their sizes and tilts are hashed once per pixel.',
  background: '#0f1519',
  floor: { uScale: 0.6, uDepth: 0.85 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uStone: { type: 'color', value: '#9a9c9f', label: 'Quartzite' },
    uLichenColor: { type: 'color', value: '#88957c', label: 'Lichen' },
    uLichen: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Lichen cover' },
    uBlack: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Black lichen' },
    uTilt: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Block tilt' },
    uJumble: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Height jumble' },
    uGaps: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Void width' },
    uOutlineColor: { type: 'color', value: '#0b0e10', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uStone;
uniform vec3 uLichenColor;
uniform float uLichen;
uniform float uBlack;
uniform float uTilt;
uniform float uJumble;
uniform float uGaps;

#define RELIEF_STEPS 7
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.012
#define RELIEF_GRAZE 0.6   // floor on the view slope: caps how far a grazing ray slides
#define RELIEF_REFINE 4   // bisections after the first hit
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

// per-block values, hashed once per pixel
vec3 gTilt1[8];
vec3 gTilt2[8];
vec3 gRnd[8];
float gBase[8];   // how high the block sits in the pile
float gSize[8];   // bigger blocks claim more room (and tall ones lean over their neighbours)

struct Block {
  float top;    // height of the block's top here
  float gap;    // 0 in the void .. 1 on the block
  float crease; // 1 near the edge where its two facets meet
  float drop;   // how far below this block its nearest neighbour sits (positive = we overhang it)
  vec3 rnd;
  vec3 id;
};

Block block(vec3 p) {
  Block b;
  // weighted cells: distance squared minus the block's size, so sizes differ but edges stay straight
  float s1 = 99.0, s2 = 99.0;
  int n = 0, m = 0;
  for (int k = 0; k < 8; k++) {
    vec3 o = gCellPos[k] - p;
    float s = dot(o, o) - gSize[k];
    if (s < s1) { s2 = s1; m = n; s1 = s; n = k; } else if (s < s2) { s2 = s; m = k; }
  }
  b.id = gCellId[n];
  b.rnd = gRnd[n];
  vec3 d = p - gCellPos[n];
  // every block is a broken slab: two flat faces meeting at a ridge, tipped at its own angle
  float f1 = dot(gTilt1[n], d), f2 = dot(gTilt2[n], d) + 0.12 * (b.rnd.z - 0.3);
  b.top = gBase[n] + min(f1, f2);
  b.crease = 1.0 - smoothstep(0.0, 0.05, abs(f1 - f2));
  b.drop = gBase[n] - gBase[m];
  // distance to the border with the next block; the void opens on the lower block's side only,
  // so a tall block ends in a clean cliff hanging over its neighbour
  float e = 0.55 * (s2 - s1);   // close enough to the distance for blocks about one unit apart
  float w = (0.05 + 0.22 * uGaps * b.rnd.y) * (b.drop > 0.0 ? 0.25 : 1.0);
  b.gap = smoothstep(w * 0.4, w, e);
  return b;
}

// the same block, height only: this is what the march samples
float heightAt(vec3 p) {
  float s1 = 99.0, s2 = 99.0;
  int n = 0, m = 0;
  for (int k = 0; k < 8; k++) {
    vec3 o = gCellPos[k] - p;
    float s = dot(o, o) - gSize[k];
    if (s < s1) { s2 = s1; m = n; s1 = s; n = k; } else if (s < s2) { s2 = s; m = k; }
  }
  vec3 d = p - gCellPos[n];
  float top = gBase[n] + min(dot(gTilt1[n], d), dot(gTilt2[n], d) + 0.12 * (gRnd[n].z - 0.3));
  float e = 0.55 * (s2 - s1);   // close enough to the distance for blocks about one unit apart
  float w = (0.05 + 0.22 * uGaps * gRnd[n].y) * (gBase[n] > gBase[m] ? 0.25 : 1.0);
  return clamp(top, 0.14, 1.0) * smoothstep(w * 0.4, w, e);
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.3 + vec3(0.31, 0.17, 0.45);
  float depth = 0.34 * uDepth;
  cellsPrepare(q0 + 0.5 * reliefSlide(depth), 0.95);
  for (int n = 0; n < 8; n++) {
    vec3 h1 = hash33(gCellId[n] + 1.7), h2 = hash33(gCellId[n] + 12.9);
    gRnd[n] = h1;
    gBase[n] = 0.62 + uJumble * 0.72 * (h2.x - 0.5);
    gSize[n] = 0.30 * h2.y + 0.12 * uJumble * (h2.x - 0.5);
    gTilt1[n] = (hash33(gCellId[n] + 5.1) - 0.5) * 1.4 * uTilt;
    gTilt2[n] = (vec3(h2.z, h1.y, fract(h1.x * 7.3 + h2.y * 3.1)) - 0.5) * 1.4 * uTilt;
  }
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.008, 0.03, r.px);

  Block b = block(r.p);
  float n1 = vnoise(r.p * 4.0 + b.rnd * 4.0), n2 = vnoise(r.p * 22.0), n3 = vnoise(r.p * 10.0 + 2.0);

  // quartzite: light grey, some blocks tan or bluish, faint bedding lines across each one
  vec3 alb = uStone * (0.70 + 0.42 * b.rnd.x) * mix(vec3(1.06, 1.0, 0.90), vec3(0.93, 0.98, 1.06), b.rnd.y);
  vec3 bd = normalize(hash33(b.id + 3.3) - 0.5);
  alb *= 0.94 + 0.06 * sin(dot(r.p, bd) * 20.0 + 4.0 * n1) * fine;
  alb *= 0.84 + 0.20 * n1 + 0.16 * n2 * fine;
  // rust creeps along the crease where the two faces meet
  alb = mix(alb, alb * vec3(0.85, 0.62, 0.42), b.crease * 0.45);

  // crustose lichen: scalloped grey-green plates, more on some blocks than others
  float cover = uLichen * (0.4 + 1.1 * b.rnd.z);
  float lth = 1.0 - 0.72 * cover;
  float ln = 0.62 * n1 + 0.38 * n3 + 0.12 * n2;
  float lm = smoothstep(lth, lth + 0.03, ln) * step(0.001, uLichen);
  float lrim = lm * (1.0 - smoothstep(lth + 0.03, lth + 0.09, ln));
  vec3 lich = uLichenColor * (0.75 + 0.35 * n3 + 0.2 * n2 * fine);
  lich = mix(lich, lich * vec3(1.08, 1.08, 0.80), step(0.6, b.rnd.y) * 0.5);
  lich = mix(lich, uLichenColor * 0.35, lrim * 0.7);
  // black lichen: sooty speckled films
  float bn = vnoise(r.p * 2.2 + b.rnd * 9.0 + 5.0);
  float bm = smoothstep(0.62 - 0.3 * uBlack, 0.72 - 0.3 * uBlack, bn) * (0.45 + 0.55 * smoothstep(0.3, 0.6, n2)) * step(0.001, uBlack);
  alb = mix(alb, vec3(0.045, 0.05, 0.05), bm * 0.85);
  alb = mix(alb, lich, lm);

  // the voids go black: no light gets down between the blocks
  float open = smoothstep(0.03, 0.22, r.h) * (0.04 + 0.96 * b.gap * b.gap);
  alb = mix(vec3(0.012, 0.011, 0.010), alb, open);
  float cav = smoothstep(0.03, 0.45, r.h);
  alb *= mix(0.25, 1.0, cav);

  float dif = reliefDiffuse(r, 0.12);
  vec3 amb = reliefAmbient(r, cav, vec3(0.42, 0.47, 0.55), vec3(0.20, 0.19, 0.16));
  vec3 col = alb * (amb + dif * 1.08 * uLightColor);

  // sugary quartz glint on the bare faces
  float lit = reliefLit(r);
  float bare = (1.0 - lm) * (1.0 - bm) * open;
  vec3 gr = hash33(floor(r.p * 50.0));
  vec3 nf = normalize(r.N + (gr - 0.5) * 1.2 + 0.04 * sin(uTime * 0.5 + gr.zxy * 6.28));
  float spark = pow(max(dot(nf, r.H), 0.0), 60.0) * step(0.6, gr.x) * fine;
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * lit * bare * (spark * 0.4 + pow(ndh, 22.0) * 0.07);
  float fres = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += fres * 0.09 * cav * open * vec3(0.55, 0.68, 0.85);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
