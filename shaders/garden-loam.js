import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'garden-loam',
  name: 'Garden Loam',
  family: 'Heightened materials',
  tagline: 'Freshly turned potting soil: dark damp crumbs heaped into clods, white perlite, bark bits and pale root hairs',
  concepts: ['3D crumb cells on shaded clods', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'moist specular glints', 'noise-isoline root hairs'],
  perf: 'Heavy for the gallery: up to 14 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), the cells hashed once per pixel.',
  background: '#1b1612',
  floor: { uScale: 0.65, uDepth: 0.85, uRoots: 0.3 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSoil: { type: 'color', value: '#6b4630', label: 'Soil' },
    uClods: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Clods' },
    uMoist: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Moisture' },
    uPerlite: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Perlite' },
    uBits: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Bark bits' },
    uRoots: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Root hairs' },
    uOutlineColor: { type: 'color', value: '#120b06', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSoil;
uniform float uClods;
uniform float uMoist;
uniform float uPerlite;
uniform float uBits;
uniform float uRoots;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.03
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

vec3 gBend;    // a wobble, sampled once per pixel, that knocks the crumbs out of round

// x = crumb dome 0..1, yzw = crumb randoms
vec4 crumb(vec3 p) {
  vec3 id;
  vec2 F = cells8(p + gBend, id);
  vec3 rnd = hash33(id + 1.9);
  float perl = step(rnd.z, 0.022 * uPerlite);
  float rad = mix(0.22 + 0.55 * rnd.x * rnd.x, 0.78, perl);
  float t = 1.0 - (F.x * F.x) / (rad * rad);
  return vec4(pow(max(t, 0.0), 0.35), rnd);
}

float heightAt(vec3 p) {
  vec4 c = crumb(p);
  float perl = step(c.w, 0.022 * uPerlite);
  return clamp(0.05 + c.x * (0.50 + 0.30 * c.z + 0.15 * perl), 0.0, 1.0);
}

// The big lumps the crumbs are heaped into are too broad to need marching: they only shade.
void main() {
  vec3 q0 = vObjPos * uScale * 15.0 + vec3(0.31, 0.17, 0.5);   // keeps a flat floor off the cell lattice's mid-plane
  gBend = 0.55 * (vec3(vnoise(q0 * 1.6), vnoise(q0 * 1.6 + 31.0), vnoise(q0 * 1.6 + 67.0)) - 0.5);
  float depth = 0.5 * uDepth;
  cellsPrepare(q0 + gBend + 0.5 * reliefSlide(depth));
  Relief r = reliefMarch(q0, depth);
  // clods: tilt the normal down their sides and darken the hollows between them
  float c0 = vnoise(q0 * 0.21);
  float clod = smoothstep(0.25, 0.75, c0);
  vec3 cg = vec3(vnoise(q0 * 0.21 + vec3(0.12, 0.0, 0.0)), vnoise(q0 * 0.21 + vec3(0.0, 0.12, 0.0)), vnoise(q0 * 0.21 + vec3(0.0, 0.0, 0.12))) - c0;
  vec3 cgW = mat3(modelMatrix) * cg;
  cgW -= r.Ng * dot(cgW, r.Ng);
  r.N = normalize(r.N - cgW * 7.0 * uClods);
  float hollow = mix(1.0, 0.30 + 0.70 * clod, uClods);
  vec4 c = crumb(r.p);
  float perl = step(c.w, 0.022 * uPerlite);
  float bit = step(0.975 - 0.04 * uBits, c.w) * step(0.01, uBits);

  // colour: dark crumbs from near-black peat to red-brown, the odd pale bark chip and white perlite
  vec3 alb = uSoil * (0.75 + 0.75 * c.z);
  alb = mix(alb, uSoil.rrg * vec3(1.0, 0.55, 0.38), smoothstep(0.6, 1.0, c.y) * 0.35);
  alb = mix(alb, vec3(0.36, 0.23, 0.12) * (0.7 + 0.6 * c.y), bit);
  alb *= mix(1.35, 0.9, clamp(uMoist, 0.0, 1.0));     // wet soil is darker
  alb = mix(alb, vec3(0.88, 0.86, 0.80), perl);
  // root hairs: pale threads wandering over the crumbs
  float rn = vnoise(r.p * 0.33 + 11.0);
  float where = smoothstep(0.5, 0.62, vnoise(r.p * 0.11 + 3.0));
  float root = (1.0 - smoothstep(0.004, 0.012, abs(rn - 0.5))) * where * uRoots;
  alb = mix(alb, vec3(0.74, 0.62, 0.42), root);
  float cav = smoothstep(0.08, 0.8, r.h) * hollow;
  alb *= mix(0.32, 1.0, mix(cav, 1.0, root * 0.6));

  // grit: the crumbs are rough, so scatter the normal a little
  vec3 grit = hash33(floor(r.p * 7.0)) - 0.5;
  r.N = normalize(r.N + grit * 0.45 * (1.0 - perl * 0.6));
  float dif = reliefDiffuse(r, 0.35);
  vec3 amb = reliefAmbient(r, mix(cav, 1.0, 0.25), vec3(0.72, 0.70, 0.74), vec3(0.48, 0.36, 0.24));
  vec3 col = alb * (amb + dif * 1.35 * uLightColor);

  // moisture: every crumb carries a small wet highlight, plus a cool grazing sheen
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  float wet = uMoist * (1.0 - perl) * (1.0 - bit * 0.7);
  col += wet * uLightColor * (pow(ndh, 50.0) * 0.22 * lit) * vec3(1.0, 0.92, 0.82)
       + wet * fres * 0.05 * cav * vec3(0.6, 0.7, 0.9) * (0.3 + 0.7 * smoothstep(-0.3, 0.5, dot(r.Ng, r.L)));

  // a warm rim so the lumps still read against the light
  col += pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0) * 0.10 * uSoil * (0.5 + 0.5 * cav);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
