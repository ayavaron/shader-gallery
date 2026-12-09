import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'walnut-endgrain',
  name: 'Walnut End Grain',
  family: 'Heightened materials',
  tagline: 'A butcher block of walnut sticks stood on end: ring arcs, drilled-deep pores, drying checks and sunk glue lines',
  concepts: ['solid 3D wood blocks (end grain on one axis, long grain on the others)', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'oil-finish specular and fresnel'],
  perf: 'Heavy for the gallery: up to 15 height samples per pixel (7 march + 2 refine, 4 normal, 2 shadow), one value-noise lookup and a hash each.',
  background: '#15100d',
  floor: { uScale: 0.7, uDepth: 0.8, uGloss: 0.4 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uWood: { type: 'color', value: '#6b4429', label: 'Heartwood' },
    uSap: { type: 'color', value: '#c9a274', label: 'Sapwood' },
    uRings: { type: 'float', value: 7.0, min: 2, max: 16, step: 0.1, label: 'Rings per block' },
    uPores: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Pores' },
    uChecks: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Drying checks' },
    uGloss: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Oil gloss' },
    uOutlineColor: { type: 'color', value: '#1c0f08', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uWood;
uniform vec3 uSap;
uniform float uRings;
uniform float uPores;
uniform float uChecks;
uniform float uGloss;

#define RELIEF_STEPS 7
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 5.0
#define RELIEF_EPS 0.006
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

float gWarp;   // slow ring wobble, sampled once per pixel
float gFine;   // fades the finest relief where it would alias

// Square sticks standing along z, laid in running bond. Each stick came from a different part
// of a log, so its pith sits somewhere off the block.
// returns x = ring phase, y = pore, z = check, w = distance to the glue line; rnd = per-block randoms
vec4 walnut(vec3 p, out vec3 rnd, out float rad) {
  float row = floor(p.y);
  vec2 c = vec2(p.x + 0.5 * mod(row, 2.0), p.y);
  vec2 id = floor(c), f = fract(c);
  rnd = hash33(vec3(id, 3.7));
  float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float ang = rnd.x * 6.2832;
  vec2 d = f - 0.5 - vec2(cos(ang), sin(ang)) * (0.7 + 1.5 * rnd.y);
  rad = length(d);
  float ph = fract(rad * uRings * (0.75 + 0.5 * rnd.z) + gWarp);
  float early = 1.0 - smoothstep(0.08, 0.45, ph);
  // vessels seen end-on: round holes, biggest and most crowded in the earlywood
  float v = vnoise(vec3(c * 52.0, p.z * 2.2));
  float lo = mix(0.84, 0.62, early) - 0.16 * uPores + 0.3 * step(uPores, 0.005);
  float pore = smoothstep(lo, lo + 0.09, v) * gFine;
  // checks: cracks that open along the radius as the block dries
  float a = atan(d.y, d.x);
  float n = sin(a * 9.0 + rnd.x * 40.0 + 0.5 * sin(rad * 6.0 + p.z * 0.4));
  float taper = smoothstep(-0.3, 0.5, sin(rad * 2.6 + rnd.x * 6.2832));
  float check = (1.0 - smoothstep(0.0, 0.05 * taper + 0.001, abs(n))) * step(0.3, rnd.z) * step(0.01, uChecks) * taper;
  return vec4(ph, pore, check * uChecks, e);
}

float heightAt(vec3 p) {
  vec3 rnd; float rad;
  vec4 w = walnut(p, rnd, rad);
  float h = 0.84 + 0.10 * (rnd.y - 0.5) + 0.04 * w.x;
  h -= 0.72 * w.y;
  h -= 0.80 * w.z;
  h = mix(0.30, h, smoothstep(0.0, 0.035, w.w));   // glue lines have sunk and the corners are eased
  return clamp(h, 0.0, 1.0);
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.4;
  gWarp = 1.3 * vnoise(q0 * vec3(0.9, 0.9, 0.2)) + 0.4 * vnoise(q0 * vec3(3.3, 3.3, 0.5));
  gFine = 1.0 - smoothstep(0.02, 0.05, length(fwidth(q0)));
  Relief r = reliefMarch(q0, 0.075 * uDepth);
  vec3 rnd; float rad;
  vec4 w = walnut(r.p, rnd, rad);

  // colour: chocolate heartwood that varies stick to stick, pale sapwood on the odd one
  vec3 alb = uWood * (0.62 + 0.75 * rnd.z);
  alb = mix(alb, vec3(luma(alb)) * vec3(1.05, 0.92, 1.0), 0.45 * rnd.x);          // some sticks lean purple-grey
  float sap = step(0.86, rnd.y) * smoothstep(1.7, 2.2, rad + 0.25 * gWarp);
  alb = mix(alb, uSap, sap * 0.6);
  alb *= 1.0 - 0.45 * smoothstep(0.25, 1.0, w.x);                       // latewood darkens each ring
  alb *= 1.0 - 0.30 * smoothstep(0.93, 1.0, w.x);
  float speck = vnoise(vec3(r.p.xy * 95.0, r.p.z * 4.0));
  alb *= 0.86 + 0.28 * speck * gFine;
  float cav = smoothstep(0.05, 0.8, r.h);
  alb *= mix(0.2, 1.0, cav);

  float dif = reliefDiffuse(r, 0.25);
  vec3 amb = reliefAmbient(r, cav, vec3(0.36, 0.35, 0.40), vec3(0.20, 0.14, 0.10));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);

  // oil finish: soaks into the end grain, so the gloss is broad, with a grazing sheen
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  vec3 specCol = mix(vec3(1.0), uSap, 0.4);
  col += uGloss * specCol * uLightColor * cav * (pow(ndh, 46.0) * 0.38 * lit + pow(ndh, 9.0) * 0.06 * lit
       + fres * 0.16 * (0.35 + 0.65 * smoothstep(-0.3, 0.5, dot(r.Ng, r.L))));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
