import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'osb-board',
  name: 'OSB Board',
  family: 'Heightened materials',
  tagline: 'Oriented strand board: wood flakes pressed at every angle in amber resin, with gaps deep enough to catch a fingernail',
  concepts: ['layered solid strand field (each layer scattered at its own angle)', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'resin gloss specular and fresnel'],
  perf: 'Moderate to heavy: up to 17 height samples per pixel (9 march + 2 refine, 4 normal, 2 shadow), five hashes each.',
  background: '#17130e',
  floor: { uScale: 0.6, uDepth: 0.8, uGloss: 0.5 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uFlake: { type: 'color', value: '#dcb878', label: 'Flake' },
    uResin: { type: 'color', value: '#5c3413', label: 'Resin' },
    uVariety: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Flake variety' },
    uStrand: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Strand length' },
    uGaps: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Gaps' },
    uGloss: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Resin gloss' },
    uOutlineColor: { type: 'color', value: '#24150a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uFlake;
uniform vec3 uResin;
uniform float uVariety;
uniform float uStrand;
uniform float uGaps;
uniform float uGloss;

#define RELIEF_STEPS 9
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 5.0
#define RELIEF_EPS 0.01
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

float gUnd;   // the layers are not flat: they wave, so any cut shows several of them

struct Osb {
  float edge;   // distance to the strand's outline
  float seam;   // distance to the next layer
  vec3 rnd;
  vec2 uv;      // x across the strand, y along it
};

// Thin layers stacked along z. Every layer was scattered at its own angle; inside a layer the
// strands are long jittered cells.
Osb osb(vec3 p) {
  Osb o;
  float zl = p.z * 1.5 + gUnd;
  float layer = floor(zl);
  float lf = fract(zl);
  o.seam = min(lf, 1.0 - lf);
  float ang = (hash13(vec3(layer, 4.2, 9.1)) - 0.5) * 3.6;
  float ca = cos(ang), sa = sin(ang);
  vec2 q = vec2(ca * p.x - sa * p.y, sa * p.x + ca * p.y) + layer * 3.7;
  q *= vec2(2.3, 0.5 / uStrand);
  o.uv = q;
  vec2 b = floor(q - 0.5), f = q - b;
  float d1 = 9.0, d2 = 9.0;
  o.rnd = vec3(0.5);
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec2 g = vec2(float(i), float(j));
    vec3 hs = hash33(vec3(b + g, layer * 1.7));
    vec2 c = g + 0.5 + (hs.xy - 0.5) * 0.8 - f;
    float d = dot(c, c);
    if (d < d1) { d2 = d1; d1 = d; o.rnd = hs; } else if (d < d2) d2 = d;
  }
  o.edge = sqrt(d2) - sqrt(d1);
  return o;
}

float osbHeight(Osb o) {
  float lvl = 0.62 + 0.38 * o.rnd.z;                        // strands overlap at different levels
  lvl = mix(lvl, 0.12, step(o.rnd.z, 0.09 * uGaps));        // a missing strand leaves a pit
  float h = lvl - (0.2 + 0.5 * uGaps) * (1.0 - smoothstep(0.0, 0.10, o.edge));
  h -= 0.18 * uGaps * (1.0 - smoothstep(0.0, 0.05, o.seam));
  return clamp(h, 0.0, 1.0);
}
float heightAt(vec3 p) { return osbHeight(osb(p)); }

void main() {
  vec3 q0 = vObjPos * uScale * 7.5;
  gUnd = 3.0 * vnoise(q0 * 0.5) + 1.2 * vnoise(q0 * 1.4);
  float fine = 1.0 - smoothstep(0.03, 0.09, length(fwidth(q0)));
  Relief r = reliefMarch(q0, 0.10 * uDepth);
  Osb o = osb(r.p);

  // colour: every flake is its own bit of tree; fibres run along the strand
  float fib = vnoise(vec3(o.uv.x * 16.0, o.uv.y * 1.1, o.rnd.x * 40.0)) - 0.5;
  float tone = mix(0.5, o.rnd.x, uVariety);
  vec3 alb = uFlake * (0.42 + 0.85 * tone);
  alb = mix(alb, uFlake.rrg * vec3(0.9, 0.62, 0.45), uVariety * smoothstep(0.45, 0.9, o.rnd.y) * 0.9);   // redder heartwood flakes
  alb = mix(alb, uResin * 0.9, uVariety * step(0.9, o.rnd.x) * 0.75);                                     // the odd bark flake
  alb *= 1.0 + 0.55 * fib * fine;
  float cav = smoothstep(0.08, 0.75, r.h);
  alb = mix(uResin * 0.35, alb, cav);            // resin pools dark in the gaps
  alb = mix(alb, alb * (uResin + 0.6), 0.35);    // and tints everything amber

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.38, 0.36, 0.38), vec3(0.24, 0.17, 0.10));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);

  // resin coat: patchy gloss
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  float patchy = 0.45 + 0.55 * smoothstep(0.3, 0.7, vnoise(r.p * 0.8 + 5.0));
  col += uGloss * patchy * uLightColor * (pow(ndh, 90.0) * 0.4 * lit + pow(ndh, 14.0) * 0.07 * lit
       + fres * 0.14 * cav * (0.35 + 0.65 * smoothstep(-0.3, 0.5, dot(r.Ng, r.L)))) * vec3(1.0, 0.93, 0.8);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
