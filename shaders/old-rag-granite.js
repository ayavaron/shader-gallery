import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'old-rag-granite',
  name: 'Old Rag Granite',
  family: 'Shenandoah: rock',
  tagline: 'The billion-year-old summit granite of Old Rag: thumb-sized pink feldspar, glassy blue-grey quartz and black specks, rounded by weather, split by joints and spotted with lichen',
  concepts: ['3D cell crystals with per-grain mineral', 'parallax relief march', 'self-shadowing toward the light', 'per-grain cleavage flash + glassy quartz fresnel', 'planar joint sets with rust bleed', 'crustose lichen patches'],
  perf: 'Up to 13 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow); the 8 crystal cells are hashed once per pixel, so each sample is 8 distances and one hash.',
  background: '#141a1c',
  floor: { uScale: 0.6, uDepth: 0.8, uLichen: 0.6 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uFeldspar: { type: 'color', value: '#bfa9a2', label: 'Feldspar pink' },
    uQuartz: { type: 'color', value: '#868d94', label: 'Quartz blue-grey' },
    uMica: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Black specks' },
    uJoints: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Joint cracks' },
    uLichen: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Lichen' },
    uGlint: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Crystal glint' },
    uOutlineColor: { type: 'color', value: '#101214', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uFeldspar;
uniform vec3 uQuartz;
uniform float uMica;
uniform float uJoints;
uniform float uLichen;
uniform float uGlint;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.02
#define RELIEF_GRAZE 0.45   // floor on the view slope: caps how far a grazing ray slides
#define RELIEF_REFINE 2   // bisections after the first hit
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

vec3 gBend;   // wobble that makes the crystals irregular, sampled once per pixel
vec2 gJw;     // slow wander of the two joint sets
float gTn;    // fine noise that lets neighbouring minerals grow into each other

// distance (pattern units) to the nearest of two joint sets
vec3 gNo;     // object-space surface normal
vec2 gKeep;   // whether the nearest plane of each joint set actually broke, decided once per pixel
// only some planes of a set are real joints (the one through the middle always is)
float jointKeep(vec3 p, vec3 D, float f, float off, float seed) {
  float i = floor(dot(p, D) * f + off);
  return max(step(0.5, hash13(vec3(i, seed, 3.0))), step(abs(i), 0.5));
}
float jointSet(vec3 p, vec3 D, float f, float off, float keep) {
  float u = dot(p, D) * f + off;
  // a joint plane lying nearly flat in the surface would open into a wide hole: let it die out there
  float lie = smoothstep(0.55, 0.9, abs(dot(gNo, D)));
  return abs(fract(u) - 0.5) / f + 9.0 * (1.0 - keep) + 9.0 * lie;
}
float jointDist(vec3 p) {
  return min(jointSet(p, vec3(0.80, 0.25, 0.54), 0.05, gJw.x + 0.31, gKeep.x),
             jointSet(p, vec3(-0.35, 0.90, 0.26), 0.036, gJw.y + 0.10, gKeep.y));
}

float heightAt(vec3 p) {
  int n;
  vec2 F = cells8(p + gBend, n);
  float t = hash13(gCellId[n] + 1.7) + gTn;
  float e = F.y - F.x;
  // quartz resists weather and stands proud; mica flakes rot out into pits
  float h = (t >= 0.62 && t < 0.88) ? 0.84 : 0.64;
  if (t >= 0.88) h -= 0.34 * (1.0 - smoothstep(0.16, 0.30, F.x)) * uMica;
  h -= 0.20 * (1.0 - smoothstep(0.0, 0.22, e));
  h *= mix(1.0, smoothstep(0.03, 0.50, jointDist(p)), uJoints);
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 13.0 + vec3(0.31, 0.17, 0.5);
  gNo = normalize(vObjNormal);
  vec3 qL = q0 * 0.54;   // lichen and joints live at boulder scale
  gBend = 0.55 * (vec3(vnoise(q0 * 1.6), vnoise(q0 * 1.6 + 7.3), vnoise(q0 * 1.6 + 13.1)) - 0.5);
  gJw = vec2(0.50 * vnoise(qL * 0.10 + 1.5) + 0.05 * vnoise(qL * 0.9), 0.42 * vnoise(qL * 0.08 + 6.5) - 0.04 * vnoise(qL * 0.9));
  gKeep = vec2(jointKeep(q0, vec3(0.80, 0.25, 0.54), 0.05, gJw.x + 0.31, 1.0),
               jointKeep(q0, vec3(-0.35, 0.90, 0.26), 0.036, gJw.y + 0.10, 2.0));
  gTn = 0.34 * (vnoise(q0 * 2.6 + 5.0) - 0.5);
  float depth = 0.30 * uDepth;
  cellsPrepare(q0 + gBend + 0.5 * reliefSlide(depth), 0.85);
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.02, 0.07, r.px);

  int n;
  vec2 F = cells8(r.p + gBend, n);
  vec3 id = gCellId[n];
  float t = hash13(id + 1.7) + gTn;
  vec3 rnd = hash33(id + 4.1);
  float e = F.y - F.x;

  // minerals: pink K-feldspar, chalky plagioclase, smoky glassy quartz, black biotite flakes
  vec3 plag = vec3(0.78, 0.77, 0.74) * (0.86 + 0.20 * rnd.x);
  vec3 alb = plag;
  float gloss = 0.25;
  if (t < 0.36) {
    alb = uFeldspar * (0.86 + 0.24 * rnd.x) * mix(vec3(1.0), vec3(1.06, 0.95, 0.92), rnd.y);
    // perthite: faint parallel streaks inside the feldspar
    alb *= 0.93 + 0.14 * fine * sin(dot(r.p, normalize(rnd - 0.5)) * 34.0);
  } else if (t >= 0.62 && t < 0.88) {
    float inner = vnoise(r.p * 3.1 + rnd * 5.0);
    alb = uQuartz * (0.62 + 0.30 * rnd.x + 0.30 * inner);
    gloss = 1.0;
  } else if (t >= 0.88) {
    float flake = (1.0 - smoothstep(0.18, 0.30, F.x)) * uMica;
    alb = mix(plag, vec3(0.035, 0.033, 0.03), flake);
    gloss = mix(0.25, 0.8, flake);
  }
  float spk = smoothstep(0.80, 0.86, vnoise(r.p * 5.5 + 2.0)) * uMica * fine;
  alb = mix(alb, vec3(0.05, 0.05, 0.05), spk * 0.85);
  alb *= 0.90 + 0.20 * vnoise(r.p * 11.0) * fine;
  alb *= mix(0.86, 1.0, smoothstep(0.0, 0.10, e));

  // joints: dark, with rust bleeding into the rock on both sides
  float jd = jointDist(r.p);
  float rust = (1.0 - smoothstep(0.2, 1.6 + 1.6 * vnoise(qL * 0.7), jd)) * uJoints;
  alb = mix(alb, alb * vec3(0.80, 0.52, 0.32), rust * 0.6);

  // crustose lichen: pale grey-green rosettes with a dark rim, and sooty black patches
  float ln = vnoise(qL * 0.24 + vec3(2.0, 0.5, 1.0)) + 0.28 * vnoise(qL * 1.1 + 3.0) + 0.10 * vnoise(qL * 4.0);
  float th = mix(1.25, 0.72, uLichen);
  float lm = smoothstep(th, th + 0.035, ln) * step(0.001, uLichen);
  float rim = lm * (1.0 - smoothstep(th + 0.035, th + 0.10, ln));
  vec3 lich = vec3(0.50, 0.55, 0.46) * (0.70 + 0.20 * sin(ln * 70.0) * fine + 0.45 * vnoise(qL * 6.0) + 0.2 * vnoise(q0 * 5.0) * fine);
  lich = mix(lich, vec3(0.20, 0.22, 0.17), rim * 0.7);
  float ln2 = vnoise(qL * 0.5 + vec3(7.0, 3.0, 5.0)) + 0.25 * vnoise(qL * 2.3);
  float soot = smoothstep(th - 0.08, th - 0.03, ln2) * step(0.001, uLichen);
  alb = mix(alb, vec3(0.06, 0.065, 0.06), soot * 0.8 * (0.5 + 0.5 * vnoise(qL * 8.0)));
  alb = mix(alb, lich, lm);

  float cav = smoothstep(0.05, 0.6, r.h);
  alb *= mix(0.35, 1.0, cav);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.42, 0.46, 0.52), vec3(0.22, 0.20, 0.16));
  vec3 col = alb * (amb + dif * 1.0 * uLightColor);

  // each crystal has its own cleavage plane that flashes when it lines up; quartz is glassy
  float lit = reliefLit(r);
  float dry = (1.0 - lm) * (1.0 - soot * 0.7);
  vec3 nf = normalize(r.N + (rnd - 0.5) * 0.9 + 0.03 * sin(uTime * 0.4 + rnd.zxy * 6.28));
  float flash = pow(max(dot(nf, r.H), 0.0), 70.0);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += uLightColor * lit * uGlint * dry * (gloss * pow(ndh, 60.0) * 0.35 + flash * (0.22 + 0.55 * gloss));
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  col += fres * 0.12 * gloss * dry * cav * vec3(0.6, 0.7, 0.85);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
