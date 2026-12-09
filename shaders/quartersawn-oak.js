import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'quartersawn-oak',
  name: 'Quartersawn Oak',
  family: 'Heightened materials',
  tagline: 'Oiled oak boards sawn from one solid log: long straight grain, pale ray-fleck ribbons across it and pores you could lose a pin in',
  concepts: ['solid 3D wood field (sawn, not wrapped)', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'anisotropic fibre sheen', 'oil coat fresnel'],
  perf: 'Heavy for the gallery: up to 15 height samples per pixel (7 march + 2 refine, 4 normal, 2 shadow), two value-noise lookups and a hash each.',
  background: '#1d1712',
  floor: { uScale: 0.8, uDepth: 0.8, uSheen: 0.5, uSeams: 1 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uWood: { type: 'color', value: '#b87c3a', label: 'Wood' },
    uRings: { type: 'float', value: 19.0, min: 3, max: 24, step: 0.1, label: 'Rings per unit' },
    uFlecks: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Ray flecks' },
    uPores: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Open pores' },
    uSeams: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Board seams' },
    uSheen: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Oil sheen' },
    uOutlineColor: { type: 'color', value: '#2a170a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uWood;
uniform float uRings;
uniform float uFlecks;
uniform float uPores;
uniform float uSeams;
uniform float uSheen;

#define RELIEF_STEPS 7
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 5.0
#define RELIEF_EPS 0.004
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

// The log: its pith runs along y, far off to one side, so most cuts come out quartersawn.
const vec2 PITH = vec2(-7.0, -1.6);
float gWarp;   // slow ring wobble, sampled once per pixel
float gFine;   // fades the finest relief where it would alias

struct Oak {
  float ph;      // ring phase 0..1 (0 = start of the porous earlywood)
  float ray;     // 1 on a ray fleck
  float pore;
  float seam;    // 1 in the joint between two boards
  vec3 rnd;      // per-board randoms
};

// One log, sawn into boards that run along y. Every board keeps the log's quartersawn rings but
// comes from a different place in it, so rings jump and the tone shifts at each seam.
Oak oak(vec3 p) {
  Oak o;
  float bx = p.x / 0.62 + 0.5;
  float bid = floor(bx), fx = fract(bx);
  float jy = p.y / 3.4 + fract(sin(bid * 12.9898) * 43758.5453);
  o.rnd = hash33(vec3(bid, floor(jy), 2.3));
  float fy = fract(jy);
  float e = min(min(fx, 1.0 - fx) * 0.62, min(fy, 1.0 - fy) * 3.4);
  o.seam = (1.0 - smoothstep(0.003, 0.011, e)) * uSeams;
  vec2 d = p.xz - PITH;
  float rad = length(d) + 3.0 * o.rnd.x * uSeams;
  o.ph = fract(rad * uRings * (0.85 + 0.3 * o.rnd.y * uSeams) + gWarp);
  float early = 1.0 - smoothstep(0.16, 0.34, o.ph);
  // vessels: thin tubes along the trunk, crowded into the earlywood
  float v = vnoise(vec3(p.x * 80.0, p.y * 6.0, p.z * 80.0));
  float lo = mix(0.94, 0.75 - 0.16 * uPores, early * step(0.01, uPores));
  // medullary rays: ribbons standing radially, long across the rings, short along the trunk
  float arc = atan(d.y, d.x) * 7.2;
  float rn = vnoise(vec3(arc * 17.0 + o.rnd.z * 9.0, p.y * 24.0 + rad * 4.0 + sin(rad * 5.0) * 0.9, rad * 1.6));
  o.ray = smoothstep(0.82 - 0.2 * uFlecks, 0.86 - 0.2 * uFlecks, rn) * step(0.01, uFlecks);
  o.pore = smoothstep(lo, lo + 0.10, v) * gFine * (1.0 - o.ray);
  return o;
}

float heightAt(vec3 p) {
  Oak o = oak(p);
  float early = 1.0 - smoothstep(0.16, 0.34, o.ph);
  float h = 0.87 - 0.03 * early + 0.02 * o.ph;
  h = mix(h, 0.90, o.ray);        // ray flecks are dense and stand a hair proud
  h -= 0.78 * o.pore;             // pores are deep
  return h * (1.0 - 0.6 * o.seam);
}

void main() {
  vec3 q0 = vObjPos * uScale;
  gWarp = 1.2 * vnoise(vec3(q0.x * 0.9, q0.y * 0.18, q0.z * 0.9)) + 0.4 * vnoise(q0 * vec3(3.1, 0.5, 3.1));
  gFine = 1.0 - smoothstep(0.012, 0.03, length(fwidth(q0)));
  Relief r = reliefMarch(q0, 0.03 * uDepth);
  Oak o = oak(r.p);
  float early = 1.0 - smoothstep(0.16, 0.34, o.ph);
  vec3 w = vec3(o.ph, o.ray, o.pore);

  // colour: golden wood with long fibre streaks; rings only darken a little toward their latewood
  float fibre = vnoise(vec3(r.p.x * 38.0, r.p.y * 0.9, r.p.z * 38.0)) + 0.6 * vnoise(vec3(r.p.x * 110.0, r.p.y * 3.0, r.p.z * 110.0)) - 0.8;
  float figure = vnoise(vec3(r.p.x * 2.3, r.p.y * 0.4, r.p.z * 2.3));
  vec3 late = uWood * vec3(0.50, 0.38, 0.26);
  vec3 alb = mix(uWood, late, smoothstep(0.2, 1.0, o.ph) * 0.34 + 0.12 * early);
  alb *= 0.70 + 1.1 * fibre * mix(0.35, 1.0, gFine) + 0.34 * figure;
  alb *= 1.0 + 0.30 * (o.rnd.z - 0.5) * uSeams;                       // every board its own tone
  alb = mix(alb, uWood * 1.5 + vec3(0.08, 0.06, 0.03), o.ray * 0.8); // pale satin flecks
  float cav = smoothstep(0.05, 0.8, r.h);
  alb *= mix(0.24, 1.0, cav);     // oil pools dark in the pores and seams

  float dif = reliefDiffuse(r, 0.25);
  vec3 amb = reliefAmbient(r, cav, vec3(0.34, 0.33, 0.36), vec3(0.20, 0.14, 0.10));
  vec3 col = alb * (amb + dif * 0.95 * uLightColor);

  // fibre sheen: wood fibres run along the trunk, ray cells run radially, so they flash at different angles
  mat3 M = mat3(modelMatrix);
  vec3 Taxis = normalize(M * vec3(0.0, 1.0, 0.0));
  vec3 Tray = normalize(M * vec3(normalize(r.p.xz - PITH), 0.0).xzy);
  vec3 T = normalize(mix(Taxis, Tray, w.y));
  float th = dot(T, r.H);
  float aniso = pow(max(1.0 - th * th, 0.0), mix(22.0, 60.0, w.y));
  float ndl = max(dot(r.N, r.L), 0.0);
  float lit = ndl * r.shadow * smoothstep(-0.1, 0.2, dot(r.Ng, r.L));
  col += uSheen * lit * aniso * mix(0.16, 0.5, w.y) * mix(uWood, vec3(1.0), 0.5) * uLightColor * cav;
  // oil coat: a tighter highlight and a grazing-angle sheen
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  col += uSheen * (pow(ndh, 70.0) * 0.35 * lit + fres * 0.22 * cav * (0.4 + 0.6 * smoothstep(-0.3, 0.5, dot(r.Ng, r.L)))) * uLightColor;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
