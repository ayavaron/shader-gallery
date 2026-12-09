import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'weathered-barnwood',
  name: 'Weathered Barnwood',
  family: 'Heightened materials',
  tagline: 'Silver-grey boards after fifty winters: the soft wood has worn away and the hard rings stand up like corduroy',
  concepts: ['solid 3D rift-sawn boards (slanted rings, long ridges on every face)', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'anisotropic silver sheen', 'rim light'],
  perf: 'Heavy for the gallery: up to 15 height samples per pixel (7 march + 2 refine, 4 normal, 2 shadow), one value-noise lookup and a hash each.',
  background: '#12151a',
  floor: { uScale: 0.75, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSilver: { type: 'color', value: '#a39f95', label: 'Ridge silver' },
    uUmber: { type: 'color', value: '#5c493a', label: 'Sheltered wood' },
    uErosion: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Erosion' },
    uRings: { type: 'float', value: 9.0, min: 4, max: 30, step: 0.1, label: 'Ridge density' },
    uSplits: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Splits' },
    uNails: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Nail holes' },
    uOutlineColor: { type: 'color', value: '#14110e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSilver;
uniform vec3 uUmber;
uniform float uErosion;
uniform float uRings;
uniform float uSplits;
uniform float uNails;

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

float gWarp;    // slow ring wobble along the board, sampled once per pixel
float gFaceZ;   // 1 on faces the nails were driven into
float gFine;    // fades the ridges where they are too small on screen to resolve
float gSeam;    // no seam lines on faces that lie along a seam

struct Barn {
  float ridge;   // 1 on the hard latewood
  float split;
  float edge;    // distance to the board's edge
  float nail;    // 1 inside a nail hole
  float stain;   // rust run below a nail
  vec3 rnd;
};

// Boards run along y, one unit wide in x and as deep as you like in z, each rift-sawn from its own log:
// the rings cross every face at a slant, so every face shows long straight ridges and no pith.
Barn barn(vec3 p) {
  Barn b;
  float cx = p.x + 0.5;
  float pid = floor(cx), fx = fract(cx);
  b.rnd = hash33(vec3(pid, 0.0, 5.1));
  b.edge = min(fx, 1.0 - fx);
  float ang = mix(0.5, 1.1, b.rnd.x) * sign(b.rnd.y - 0.5);
  float rc = fx * cos(ang) + p.z * sin(ang) + 0.2 * fx * fx + gWarp;
  float ph = fract(rc * uRings * (0.8 + 0.4 * b.rnd.z));
  b.ridge = smoothstep(0.30, 0.72, ph) * (1.0 - smoothstep(0.88, 1.0, ph));
  // splits follow the grain
  float n = vnoise(vec3(p.x * 7.0, p.y * 0.45, p.z * 7.0));
  float run = smoothstep(0.1, 0.7, sin(p.y * 0.8 + b.rnd.z * 40.0 + pid));
  b.split = (1.0 - smoothstep(0.0, 0.035 * run + 0.001, abs(n - 0.5))) * run * uSplits;
  b.ridge = mix(0.55, b.ridge * (0.7 + 0.6 * n), gFine);
  // two nails every so often
  float ny = (fract(p.y / 3.1 + b.rnd.x) - 0.5) * 3.1;
  float dx = min(abs(fx - 0.2), abs(fx - 0.8));
  float dn = length(vec2(dx, ny));
  b.nail = (1.0 - smoothstep(0.035, 0.05, dn)) * gFaceZ * uNails;
  b.stain = (1.0 - smoothstep(0.0, 0.07, dx)) * smoothstep(0.0, -0.1, ny) * smoothstep(-1.3, -0.1, ny) * gFaceZ * uNails;
  return b;
}

float heightAt(vec3 p) {
  Barn b = barn(p);
  float h = mix(0.78, 0.36 + 0.60 * b.ridge, uErosion) + 0.06 * (b.rnd.y - 0.5);
  h -= 0.55 * b.split;
  h = mix(h, 0.04, b.nail);
  h *= mix(1.0, mix(0.4, 1.0, smoothstep(0.006, 0.03, b.edge)), gSeam);     // gaps between shrunken boards
  return clamp(h, 0.0, 1.0);
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.0;
  gWarp = 0.16 * vnoise(q0 * vec3(0.6, 0.22, 0.6)) + 0.03 * vnoise(q0 * vec3(2.6, 0.7, 2.6));
  vec3 no = normalize(vObjNormal);
  gFaceZ = smoothstep(0.55, 0.8, abs(no.z));
  float fine = 1.0 - smoothstep(0.02, 0.06, length(fwidth(q0)));
  gFine = 1.0 - smoothstep(0.25, 0.5, length(fwidth(q0)) * uRings);
  gSeam = 1.0 - smoothstep(0.7, 0.95, abs(no.x));
  Relief r = reliefMarch(q0, 0.085 * uDepth);
  Barn b = barn(r.p);

  // colour: bleached silver on the ridges, warm umber where the weather never reached
  float fibre = vnoise(vec3(r.p.x * 55.0, r.p.y * 1.8, r.p.z * 55.0)) - 0.5;
  float cav = smoothstep(0.05, 0.75, r.h);
  vec3 silver = uSilver * (0.68 + 0.55 * b.rnd.z) * mix(vec3(1.0, 0.97, 0.92), vec3(0.92, 0.97, 1.05), b.rnd.x);
  vec3 alb = mix(uUmber, silver, smoothstep(0.2, 0.9, r.h));
  alb *= 1.0 + 0.5 * fibre * fine;
  alb = mix(alb, vec3(0.42, 0.17, 0.06), b.stain * 0.6);           // rust bleeding down from the nail
  alb = mix(alb, vec3(0.10, 0.06, 0.04), b.nail);
  alb *= mix(0.5, 1.0, cav);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.40, 0.43, 0.50), vec3(0.22, 0.18, 0.14));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);

  // weathered fibres lie along the board and give a dry silver sheen across it
  vec3 T = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
  float th = dot(T, r.H);
  float lit = reliefLit(r);
  col += lit * pow(max(1.0 - th * th, 0.0), 14.0) * 0.16 * b.ridge * uSilver * uLightColor;
  // cool rim so the form still reads against the light
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.10 * cav * vec3(0.55, 0.65, 0.85);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
