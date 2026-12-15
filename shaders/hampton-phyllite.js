import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'hampton-phyllite',
  name: 'Hampton Phyllite',
  family: 'Shenandoah: rock',
  tagline: 'Silvery phyllite from the western foothills: paper-thin cleavage sheets breaking back in steps, crinkled into tiny folds, satiny in the light and rusting along the layers',
  concepts: ['solid 3D cleavage sheets with crenulation folds', 'parallax relief march over stepped sheet edges', 'self-shadowing toward the light', 'anisotropic satin sheen along the crinkle axis', 'rust weathering along layers', 'cavity occlusion + bent normal'],
  perf: 'Up to 14 height samples per pixel (7 march + 2 refine, 4 normal, 2 shadow), each two hashes and two sines; the fold wander is sampled once per pixel.',
  background: '#12161b',
  floor: { uScale: 0.6, uDepth: 0.7, uAxis: 1, uRustAmount: 0.3 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSilver: { type: 'color', value: '#868e98', label: 'Silver grey' },
    uRust: { type: 'color', value: '#7d5330', label: 'Rust' },
    uRustAmount: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Rust amount' },
    uLayers: { type: 'float', value: 4.5, min: 1, max: 8, step: 0.1, label: 'Sheet density' },
    uCrinkle: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Crinkle' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Satin sheen' },
    uAxis: { type: 'float', value: 0, min: 0, max: 1, step: 1, label: 'Cleavage normal (0 = Y, 1 = Z)' },
    uOutlineColor: { type: 'color', value: '#0d0f12', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSilver;
uniform vec3 uRust;
uniform float uRustAmount;
uniform float uLayers;
uniform float uCrinkle;
uniform float uSheen;
uniform float uAxis;

#define RELIEF_STEPS 7
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.5
#define RELIEF_EPS 0.008
#define RELIEF_GRAZE 0.3   // floor on the view slope: caps how far a grazing ray slides
#define RELIEF_REFINE 2   // bisections after the first hit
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

float gW;     // slow roll of the cleavage, sampled once per pixel
float gFine;  // fades the lamination where it is too small to resolve
float gFold;  // fades the crinkles likewise

struct Sheet {
  float L;      // layer coordinate
  float s;      // 0..1 across the sheet
  float lvl;    // how far the sheet's edge stands out
  float rnd;    // this sheet's random
  float fold;   // crenulation phase, -1..1
};

Sheet sheet(vec3 p) {
  Sheet sh;
  vec3 a = uAxis > 0.5 ? p.xzy : p;
  // crenulation: the sheets are crinkled into small sharp-crested folds running along z
  float ph = a.x * 21.0 + 9.0 * gW + 1.5 * a.y;
  float tri = abs(fract(ph / 6.2832) - 0.5) * 4.0 - 1.0;
  sh.fold = tri * (0.6 + 0.4 * tri * tri);
  sh.L = (a.y + 1.3 * gW) * uLayers + 0.05 * uCrinkle * sh.fold;
  float i = floor(sh.L);
  sh.s = sh.L - i;
  float cur = hash13(vec3(i, 3.0, 11.0)), prev = hash13(vec3(i - 1.0, 3.0, 11.0));
  sh.rnd = cur;
  sh.lvl = mix(prev, cur, smoothstep(0.0, 0.14, sh.s));
  return sh;
}

float heightAt(vec3 p) {
  Sheet sh = sheet(p);
  float h = 0.26 + 0.60 * sh.lvl;
  h += 0.035 * sin(sh.L * 31.4) * gFine;         // hair-thin laminae inside each sheet
  h += 0.10 * uCrinkle * sh.fold * gFold;                // the folds ripple the sheet faces
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 4.0 + vec3(0.31, 0.17, 0.45);
  gW = 0.6 * vnoise(q0 * 0.22 + 2.0) + 0.22 * vnoise(q0 * 0.8 + 5.0) + 0.05 * vnoise(q0 * 2.6);
  gFine = 1.0 - smoothstep(0.06, 0.16, length(fwidth(q0)) * uLayers);
  gFold = 1.0 - smoothstep(0.03, 0.09, length(fwidth(q0)));
  float depth = 0.13 * uDepth;
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.012, 0.045, r.px);

  Sheet sh = sheet(r.p);
  float n1 = vnoise(r.p * 2.0 + 3.0), n2 = vnoise(r.p * 13.0);

  // silver-grey sericite, some sheets darker and graphitic, a hint of green or lilac in others
  vec3 alb = uSilver * (0.86 + 0.22 * sh.rnd) * (0.93 + 0.07 * sh.fold * gFold);
  alb *= mix(vec3(1.0), mix(vec3(0.92, 1.02, 0.96), vec3(1.04, 0.96, 1.06), fract(sh.rnd * 5.7)), 0.6);
  alb *= 0.90 + 0.12 * n1 + 0.10 * n2 * fine + 0.06 * sin(sh.L * 31.4) * gFine;

  // rust seeps along the cleavage: whole sheets go brown, and the stepped edges stain first
  float seep = vnoise(q0 * 0.5 + 7.0) + 0.3 * vnoise(q0 * 1.7 + 2.0) + 0.3 * (fract(sh.rnd * 3.1) - 0.5);
  float rust = smoothstep(1.15 - 0.7 * uRustAmount, 1.45 - 0.6 * uRustAmount, seep + 0.35 * n1);
  float edge = 1.0 - smoothstep(0.0, 0.22, sh.s);
  rust = max(rust, edge * smoothstep(0.3, 0.7, n1 + uRustAmount - 0.5) * 0.8) * step(0.001, uRustAmount);
  alb = mix(alb, mix(alb * vec3(1.0, 0.80, 0.62), uRust * (0.65 + 0.6 * n1 + 0.2 * n2 * fine), 0.4 + 0.5 * rust), rust * 0.8);

  float cav = smoothstep(0.1, 0.6, r.h);
  alb *= mix(0.42, 1.0, cav);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.40, 0.45, 0.54), vec3(0.20, 0.19, 0.16));
  vec3 col = alb * (amb + dif * 1.0 * uLightColor);

  // satin: countless aligned mica flakes smear the highlight into a band across the crinkle axis
  vec3 T = normalize(mat3(modelMatrix) * (uAxis > 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0)));
  T = normalize(T - r.N * dot(T, r.N));
  float th = dot(T, r.H);
  float ndh = max(dot(r.N, r.H), 0.0);
  float lit = reliefLit(r);
  float satin = pow(max(1.0 - th * th, 0.0), 18.0) * pow(ndh, 3.0);
  vec3 gr = hash33(floor(r.p * 46.0));
  float glint = step(0.92, gr.x) * pow(ndh, 10.0) * (0.6 + 0.4 * sin(uTime * 0.6 + gr.y * 40.0)) * fine;
  vec3 sheenCol = mix(vec3(0.80, 0.86, 0.95), uRust * 1.6, rust * 0.7);
  col += uLightColor * lit * uSheen * sheenCol * (satin * 0.30 + pow(ndh, 40.0) * 0.14 + glint * 0.25) * (1.0 - 0.5 * rust);
  float fres = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += fres * 0.12 * cav * (1.0 - 0.5 * rust) * vec3(0.55, 0.68, 0.88);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
