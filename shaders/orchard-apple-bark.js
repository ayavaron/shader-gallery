import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'orchard-apple-bark',
  name: 'Old Orchard Apple Bark',
  family: 'Shenandoah: built & historic',
  tagline: 'An apple tree left from the Skyland orchards: gnarled grey-brown bark lifting in small scaly plates over orange underbark, patched with lichen and ringed by old pruning wounds',
  concepts: ['shingled 3D bark scales on a twisted grain (two nearest of eight prepared cells)', 'lifted, curling lower lips that shadow the scale below', 'flaked-off patches of orange underbark', 'parallax relief march', 'self-shadowing toward the light', 'callus-rolled pruning wounds with radial checks', 'foliose lichen and crevice moss', 'drifting canopy dapple'],
  perf: 'Up to 15 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), eight cells hashed once per pixel, a few sines per sample.',
  background: '#1b1e1a',
  floor: { uScale: 0.7, uDepth: 0.6, uWounds: 0.4 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Plate size (inverse)' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uBark: { type: 'color', value: '#6e665b', label: 'Bark' },
    uInner: { type: 'color', value: '#8f6244', label: 'Underbark' },
    uFlake: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Flaking' },
    uGnarl: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Gnarl' },
    uWounds: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Pruning wounds' },
    uLichen: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Lichen' },
    uOutlineColor: { type: 'color', value: '#120f0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uBark;
uniform vec3 uInner;
uniform float uFlake;
uniform float uGnarl;
uniform float uWounds;
uniform float uLichen;

#define RELIEF_STEPS 6
#define RELIEF_REFINE 4
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.015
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
// shallower relief at grazing angles, where the march would show its layers
float grazeK() {
  float ndv = abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPos)));
  return mix(0.35, 1.0, smoothstep(0.12, 0.55, ndv));
}

const vec3 STR = vec3(1.0, 0.38, 1.0);   // plates a little taller than wide
vec3 gBend;
float gK;
vec4 gWound;   // xyz = wound centre (pattern space), w = radius (0 = none)

float h11(float k, float seed) { return fract(sin(k * 12.9898 + seed * 78.233) * 43758.5453); }

vec3 gNear;     // centre of the nearest cell, from the last cells8 call
float gS;      // shingle position on the plate: 0 tucked under the plate above .. 1 at its lifted lower edge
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
    gCellPos[n] = c + 0.5 + (hash33(c) - 0.5) * 0.75;
    n++;
  }
}
vec2 cells8(vec3 x, out vec3 id) {
  float d1 = 9.0, d2 = 9.0;
  id = gCellId[0];
  for (int n = 0; n < 8; n++) {
    vec3 o = gCellPos[n] - x;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; id = gCellId[n]; gNear = gCellPos[n]; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
}

// twisted grain: the plates lean along a slow spiral
vec3 gTwist;
vec3 grainSpace(vec3 p) { return p * STR + vec3(0.0, dot(p.xz, gTwist.xz), 0.0) + gBend; }

// x = height, y = plate border distance, z = plate random, w = 1 where the plate has flaked away
// Plates overlap like shingles: each is tucked under the one above at its top and lifts at its lower edge,
// so every plate border is a small step whose lifted lip throws a shadow onto the plate below.
vec4 bark(vec3 p) {
  vec3 id;
  vec3 x = grainSpace(p);
  vec2 F = cells8(x, id);
  float e = F.y - F.x;
  float rr = h11(dot(id, vec3(1.0, 57.0, 113.0)), 6.7);
  float dy = (x - gNear).y;
  float s = clamp(0.55 - dy * 0.9, 0.0, 1.0);
  gS = s;
  float n = 0.5 + 0.25 * sin(p.x * 5.1 + 2.0 * sin(p.y * 3.7 + p.z * 4.3)) * sin(p.z * 4.6 + 1.5 * sin(p.x * 3.9 - p.y * 2.2));
  // thin plate: low where tucked, rising to a lip that curls out; the long side edges curl a little too
  float side = 1.0 - smoothstep(0.04, 0.2, e);
  float plate = 0.22 + 0.42 * s + 0.18 * s * s * s + 0.08 * side * s + 0.07 * rr + 0.08 * n;
  float flaked = step(fract(rr * 13.7), uFlake * 0.14);
  plate = mix(plate, 0.12 + 0.05 * n, flaked);
  float h = e < 0.035 ? 0.04 + 0.04 * n : plate;
  // pruning wound: a rolled callus ring around sunken grey dead wood with a dark heart
  if (gWound.w > 0.0) {
    vec3 dv = p - gWound.xyz;
    float dw = length(dv) / gWound.w * (1.0 + 0.18 * sin(atan(dv.y, dv.x + dv.z) * 3.0 + 1.0));
    float ring = exp(-((dw - 1.0) / 0.24) * ((dw - 1.0) / 0.24));
    float inside = 1.0 - smoothstep(0.82, 1.0, dw);
    float ang = atan(p.y - gWound.y, p.x - gWound.x + p.z - gWound.z);
    float crack = (1.0 - smoothstep(0.0, 0.18, abs(sin(ang * 4.0 + dw * 2.0)))) * step(0.35, dw);
    float wood = 0.42 - 0.12 * crack - 0.25 * (1.0 - smoothstep(0.1, 0.25, dw));
    h = mix(h, wood, inside);
    h = max(h, 0.55 + 0.4 * ring * smoothstep(0.7, 1.0, dw + 0.3));
    h = mix(h, 0.6 + 0.35 * ring, ring * (1.0 - inside));
  }
  return vec4(h, e, rr, flaked);
}

float heightAt(vec3 p) { return bark(p).x; }

vec3 bumpN(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= smoothstep(0.12, 0.45, abs(dot(N, normalize(cameraPosition - vWorldPos))));   // fade at grazing angles, where march layers alias
  return normalize(abs(det) * N - g);
}

void main() {
  gK = uScale * 9.5;
  vec3 q0 = vObjPos * gK + vec3(0.17, 0.29, 0.41);
  // gnarl: the grain twists and bulges around the trunk
  float g1 = vnoise(vObjPos * 1.3), g2 = vnoise(vObjPos * 1.3 + 3.0);
  gBend = uGnarl * vec3(g1 - 0.5, (g2 - 0.5) * 1.2, g2 - g1) * 0.9;
  gTwist = vec3(0.45, 0.0, -0.3) * uGnarl;
  cellsPrepare(grainSpace(q0));
  float fine = 1.0 - smoothstep(0.03, 0.15, length(fwidth(q0)));

  // one wound per 0.7-unit cell (about half the cells), radius 0.09..0.16 object units
  vec3 wc = floor(vObjPos / 0.9);
  vec3 wh = hash33(wc + 0.37);
  gWound = vec4(0.0);
  if (wh.x < uWounds * 0.6) {
    vec3 cen = (wc + 0.5 + (wh - 0.5) * 0.2) * 0.9;
    gWound = vec4(cen * gK + vec3(0.17, 0.29, 0.41), (0.17 + 0.07 * wh.y) * gK);
  }

  Relief r = reliefMarch(q0, 0.22 * uDepth * grazeK());
  vec4 b = bark(r.p);
  float rr = b.z;
  float sh = gS;
  float m1 = vnoise(r.p * 0.6), m2 = vnoise(r.p * 2.7);
  float crev = 1.0 - smoothstep(0.03, 0.05, b.y);

  // plates: grey-brown, greyer and paler on the weathered tops, browner toward the curling edges
  float top = smoothstep(0.35, 0.9, sh);
  float streak = vnoise(vec3(r.p.x * 6.0, r.p.y * 0.8, r.p.z * 6.0));
  vec3 plate = uBark * mix(0.75, 1.15, rr) * (0.78 + 0.25 * m2 + 0.3 * (streak - 0.5));
  plate = mix(plate * vec3(0.62, 0.55, 0.48), plate * vec3(1.2, 1.19, 1.16), top);   // brown where tucked, weathered grey at the lifted lip
  vec3 under = uInner * (0.75 + 0.35 * m2) * mix(0.55, 1.0, smoothstep(0.08, 0.2, r.h));
  vec3 alb = mix(plate, under, b.w);
  alb = mix(alb, vec3(0.06, 0.045, 0.035), crev * (1.0 - b.w));
  // lichen: pale mint-grey rosettes and yellow-green patches on the plates; moss in low crevices
  float ln = vnoise(r.p * 0.9 + 1.0) + 0.3 * m2;
  float th = 1.08 - 0.42 * uLichen;
  float lich = smoothstep(th, th + 0.03, ln) * (1.0 - crev) * (1.0 - b.w) * smoothstep(0.2, 0.6, sh);
  vec3 lc = m1 > 0.66 ? vec3(0.40, 0.44, 0.24) : vec3(0.38, 0.44, 0.36);
  alb = mix(alb, lc * (0.7 + 0.35 * vnoise(r.p * 9.0)), lich * 0.6);
  alb = mix(alb, vec3(0.12, 0.17, 0.05), crev * smoothstep(0.55, 0.8, m1) * uLichen * 0.7);
  float woundH = 0.0;
  // wound: grey dead wood with dark checks, a brown callus roll around it
  if (gWound.w > 0.0) {
    vec3 dv = r.p - gWound.xyz;
    float dw = length(dv) / gWound.w * (1.0 + 0.18 * sin(atan(dv.y, dv.x + dv.z) * 3.0 + 1.0));
    float inside = 1.0 - smoothstep(0.85, 1.0, dw);
    vec3 dead = vec3(0.27, 0.24, 0.20) * (0.75 + 0.4 * m2) * mix(0.25, 1.0, smoothstep(0.08, 0.35, r.h));
    dead = mix(dead, vec3(0.12, 0.08, 0.05), (1.0 - smoothstep(0.1, 0.25, dw)) * 0.8);
    float roll = exp(-((dw - 1.05) / 0.28) * ((dw - 1.05) / 0.28));
    alb = mix(alb, dead, inside);
    alb = mix(alb, uBark * vec3(1.0, 0.9, 0.8) * (0.85 + 0.2 * m2), roll * 0.85);
    woundH = roll * 0.06 - inside * 0.02;
  }

  r.N = bumpN(r.N, ((0.5 * vnoise(r.p * 9.0) + 0.3 * m2 + 0.6 * streak) * 0.01 * fine + woundH) / uScale);   // the callus roll swells out of the trunk
  float cav = smoothstep(0.0, 0.45, r.h);
  float dif = reliefDiffuse(r, 0.2);
  float dap = 0.8 + 0.32 * smoothstep(0.3, 0.7, vnoise(vWorldPos * 1.1 + vec3(uTime * 0.05, 0.0, uTime * 0.035)));
  vec3 amb = reliefAmbient(r, mix(0.3, 1.0, cav), vec3(0.37, 0.40, 0.45), vec3(0.21, 0.18, 0.14));
  vec3 col = alb * (amb + dif * dap * 1.15 * uLightColor);
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.09 * cav * vec3(0.50, 0.58, 0.70);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
