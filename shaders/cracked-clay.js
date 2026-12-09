import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cracked-clay',
  name: 'Cracked Clay',
  family: 'Heightened materials',
  tagline: 'A dried-out mud flat: thick clay plates with curled-up rims, split by fissures that go down into the dark',
  concepts: ['3D cell plates (two nearest cells)', 'parallax relief march', 'self-shadowing toward the light', 'cavity occlusion + bent normal', 'hairline crack overlay', 'silt-skin sheen and wrap light'],
  perf: 'Heavy for the gallery: up to 18 height samples per pixel (10 march + 2 refine, 4 normal, 2 shadow), the cells hashed once per pixel.',
  background: '#1a1410',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uClay: { type: 'color', value: '#c4a27c', label: 'Clay' },
    uDeep: { type: 'color', value: '#4a2a1c', label: 'Damp clay below' },
    uCrack: { type: 'float', value: 0.07, min: 0.01, max: 0.25, step: 0.005, label: 'Fissure width' },
    uCurl: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Rim curl' },
    uHairlines: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Hairline cracks' },
    uSheen: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Silt sheen' },
    uOutlineColor: { type: 'color', value: '#2a170e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uClay;
uniform vec3 uDeep;
uniform float uCrack;
uniform float uCurl;
uniform float uHairlines;
uniform float uSheen;

#define RELIEF_STEPS 10
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 5.0
#define RELIEF_EPS 0.012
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

vec3 gBend;   // a slow wobble, sampled once per pixel, so fissures wander instead of running straight

// x = distance to the fissure line, y = plate random
vec2 plate(vec3 p) {
  vec3 id;
  vec2 F = cells8(p + gBend, id);
  return vec2(F.y - F.x, hash13(id + 3.1));
}

float heightAt(vec3 p) {
  vec2 pl = plate(p);
  float open = smoothstep(uCrack, uCrack + 0.10, pl.x);      // steep fissure walls
  float rim = exp(-max(pl.x - uCrack, 0.0) * 4.5);           // the rim lifts as the plate dries
  float h = 0.56 + 0.14 * (pl.y - 0.5) + uCurl * 0.38 * rim;
  return clamp(h * open, 0.0, 1.0);
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.6 + vec3(0.31, 0.17, 0.5);   // keeps a flat floor off the cell lattice's mid-plane
  gBend = 0.22 * (vec3(vnoise(q0 * 1.9), vnoise(q0 * 1.9 + 31.0), vnoise(q0 * 1.9 + 67.0)) - 0.5);
  float fine = 1.0 - smoothstep(0.01, 0.04, length(fwidth(q0)));
  float depth = 0.26 * uDepth;
  cellsPrepare(q0 + gBend + 0.5 * reliefSlide(depth));
  Relief r = reliefMarch(q0, depth);
  vec2 pl = plate(r.p);
  float rim = exp(-max(pl.x - uCrack, 0.0) * 4.5);

  // colour: pale dusty crust, bleached at the curled rims, darker and redder down the walls
  float mottle = vnoise(r.p * 1.7 + 4.0);
  float silt = vnoise(r.p * 34.0) - 0.5;
  vec3 alb = uClay * (0.80 + 0.22 * pl.y);
  alb = mix(alb, alb * vec3(1.06, 0.90, 0.78), smoothstep(0.35, 0.75, mottle) * 0.6);
  alb = mix(alb, alb * 1.18 + 0.03, rim * uCurl * 0.7);
  alb *= 1.0 + 0.22 * silt * fine;
  // hairlines: a finer net of cracks that never opened
  vec3 id2;
  cellsPrepare(r.p * 3.3 + 7.0);
  vec2 F2 = cells8(r.p * 3.3 + 7.0, id2);
  float hair = (1.0 - smoothstep(0.0, 0.035, F2.y - F2.x)) * smoothstep(0.35, 0.6, vnoise(r.p * 1.1)) * uHairlines * fine;
  float cav = smoothstep(0.03, 0.6, r.h);
  alb = mix(alb, uDeep, hair * 0.75);
  alb = mix(uDeep * mix(0.12, 1.0, smoothstep(0.0, 0.35, r.h)), alb, cav);

  float dif = reliefDiffuse(r, 0.3);
  vec3 amb = reliefAmbient(r, cav, vec3(0.38, 0.40, 0.46), vec3(0.26, 0.18, 0.12));
  vec3 col = alb * (amb + dif * 1.0 * uLightColor);

  // the fine silt skin on top of each plate has a faint satin sheen
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 3.0);
  col += uSheen * cav * (1.0 - hair) * uLightColor * (pow(ndh, 22.0) * 0.14 * lit
       + fres * 0.10 * (0.3 + 0.7 * smoothstep(-0.3, 0.5, dot(r.Ng, r.L)))) * vec3(1.0, 0.95, 0.88);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
