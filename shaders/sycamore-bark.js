import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sycamore-bark',
  name: 'Sycamore Bark',
  family: 'Shenandoah: bark & wood',
  tagline: 'The ghost tree of the river bottom: thick brown plates curling at the edges and flaking off a smooth skin of bone white, cream and olive, with river light playing up the trunk',
  concepts: ['raised 3D cell plates with lifted lips, shed in drifts', 'parallax relief march', 'self-shadowing under every plate edge', 'smooth inner skin in soft nested colour patches (noise contours)', 'waxy skin sheen vs matte outer bark', 'rippling river caustics from below', 'cavity occlusion + bent normal'],
  perf: 'Up to 13 height samples per pixel (5 march + 2 refine, 4 normal, 2 shadow), each only distances to 8 cells resolved once per pixel, no noise; seven value noises for bend, skin colour, bark texture and caustics.',
  background: '#1d2a30',
  floor: { uScale: 0.7, uDepth: 0.7, uRiver: 0.0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uOuter: { type: 'color', value: '#6e5847', label: 'Outer bark' },
    uOlive: { type: 'color', value: '#aaa98c', label: 'Olive skin' },
    uWhite: { type: 'color', value: '#ece7d8', label: 'Bare white' },
    uShed: { type: 'float', value: 0.68, min: 0, max: 1, step: 0.01, label: 'Bark shed' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Skin gloss' },
    uRiver: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'River light' },
    uOutlineColor: { type: 'color', value: '#0c0f0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uOuter;
uniform vec3 uOlive;
uniform vec3 uWhite;
uniform float uShed;
uniform float uGloss;
uniform float uRiver;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 6.0
#define RELIEF_EPS 0.012
#define RELIEF_MINCOS 0.55
// Jittered 3D cells. The 8 cells around the pixel are hashed once (cellsPrepare) and every later
// lookup only measures distances to them, which keeps the relief march affordable.
// Two independent lattices fit: base 0 and base 8.
vec3 gCellPos[16];
vec3 gCellRnd[16];
void cellsPrepare(vec3 x, int base) {
  vec3 b = floor(x - 0.5);
  int n = base;
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k)) + float(base) * 0.37;
    gCellPos[n] = b + vec3(float(i), float(j), float(k)) + 0.5 + (hash33(c) - 0.5) * 0.8;
    gCellRnd[n] = hash33(c + 4.7);
    n++;
  }
}
// the two nearest prepared cells: x = F1, y = F2; ni = index of the nearest
vec2 cells8(vec3 x, int base, out int ni) {
  float d1 = 9.0, d2 = 9.0;
  ni = base;
  for (int m = 0; m < 8; m++) {
    int n = base + m;
    vec3 o = gCellPos[n] - x;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; ni = n; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
}
// the same search, but carrying the nearest cell's randoms and offset along (no indexed reads afterwards)
vec2 cells8r(vec3 x, int base, out vec3 rnd, out vec3 off) {
  float d1 = 9.0, d2 = 9.0;
  rnd = vec3(0.0);
  off = vec3(0.0);
  for (int m = 0; m < 8; m++) {
    vec3 o = x - gCellPos[base + m];
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; rnd = gCellRnd[base + m]; off = o; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
}

// ---- relief kit (as in the Heightened materials family; self-contained in each file) ----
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
  return -Vo * (depth / max(dot(Vo, No), RELIEF_MINCOS));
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
  vec3 sv = -Vo * (depth / max(dot(Vo, No), RELIEF_MINCOS));
  // fewer steps where the whole relief is only a pixel or two deep on screen
  float deepPx = depth / max(r.px, 1e-5);
  int steps = clamp(int(deepPx * 1.5), 2, RELIEF_STEPS);
  float fPrev = 0.0, f = 0.0;
  float dPrev = 0.15, dCur = 0.15;     // d = how far the ray is above the relief (a guess at the surface itself)
  for (int i = 1; i <= steps; i++) {
    f = float(i) / float(steps);
    dCur = 1.0 - heightAt(q0 + sv * f) - f;
    if (dCur <= 0.0) {
      // one bisection (safe on cliffs), one secant step and a final secant estimate (exact on straight
      // slopes) pin the hit down, so walls don't show the march steps as beads
      float m = 0.5 * (fPrev + f);
      float dm = 1.0 - heightAt(q0 + sv * m) - m;
      if (dm <= 0.0) { f = m; dCur = dm; } else { fPrev = m; dPrev = dm; }
      m = fPrev + (f - fPrev) * dPrev / max(dPrev - dCur, 1e-4);
      dm = 1.0 - heightAt(q0 + sv * m) - m;
      if (dm <= 0.0) { f = m; dCur = dm; } else { fPrev = m; dPrev = dm; }
      f = fPrev + (f - fPrev) * dPrev / max(dPrev - dCur, 1e-4);
      break;
    }
    fPrev = f;
    dPrev = dCur;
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

const vec3 SKY = vec3(0.40, 0.46, 0.48);
const vec3 GND = vec3(0.20, 0.18, 0.13);
// fine bump from the screen derivatives of a height already in hand (no extra samples)
vec3 bumpN(vec3 N, float hgt, float amount) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = (r1 * dFdx(hgt) + r2 * dFdy(hgt)) * sign(det);
  return normalize(abs(det) * N - amount * g);
}
vec3 gBend;        // wobbles the cell walls so plates get jigsaw outlines
float gPlate[8];   // 1 where a nearby cell still carries its plate of outer bark

// x = height, y = plate 0..1, z = lip 0..1 (1 at the curled edge), w = plate random
vec4 sycAt(vec3 p) {
  vec3 s = p + gBend;
  int ni;
  vec2 F = cells8(s, 0, ni);
  float e = F.y - F.x;
  float plate = smoothstep(0.09, 0.12, e) * gPlate[ni];      // each plate has shrunk back from its neighbours
  float lip = 1.0 - smoothstep(0.0, 0.34, e - 0.09);         // and its edge has curled up
  float h = 0.12 + plate * (0.40 + 0.34 * lip * lip + 0.12 * gCellRnd[ni].y);
  return vec4(h, plate, lip, gCellRnd[ni].x);
}
float heightAt(vec3 p) { return sycAt(p).x; }

void main() {
  vec3 q0 = vObjPos * uScale * 2.5 + vec3(0.31, 0.17, 0.5);
  float n1 = vnoise(q0 * 1.5), n2 = vnoise(q0 * 1.5 + 2.6);
  gBend = 0.6 * vec3(n1 - 0.5, n2 - 0.5, 0.5 - n1);
  float depth = 0.28 * uDepth;
  cellsPrepare(q0 + gBend + 0.5 * reliefSlide(depth), 0);
  // the bark comes off in drifts: a slow field plus each plate's own luck
  for (int n = 0; n < 8; n++) {
    vec3 cp = gCellPos[n];
    float v = 0.5 + 0.30 * sin(dot(cp, vec3(0.55, 0.30, 0.45)) + 1.0 + 1.3 * sin(dot(cp, vec3(-0.40, 0.50, 0.30))))
            + 0.55 * (gCellRnd[n].z - 0.5);
    gPlate[n] = step(0.18 + 0.64 * uShed, v);
  }
  Relief r = reliefMarch(q0, depth);
  // far away the furrows shrink below a pixel: ease their colour toward the average so they don't sparkle
  float hh = mix(r.h, 0.62, smoothstep(0.14, 0.45, r.px));
  vec4 b = sycAt(r.p);
  float fine = 1.0 - smoothstep(0.01, 0.04, r.px);
  vec3 s = r.p + gBend * 0.4;

  // the smooth skin: big soft patches nested like contour lines, white inside cream inside olive
  float v = vnoise(s * 1.0 + 4.0) * 0.65 + vnoise(s * 2.5 + 1.0) * 0.35;
  float l1 = smoothstep(0.44, 0.455, v), l2 = smoothstep(0.56, 0.575, v);
  float mot = vnoise(s * vec3(5.0, 2.0, 5.0));
  vec3 cream = uWhite * vec3(0.90, 0.82, 0.60);
  vec3 skin = mix(uWhite, cream, l1);
  skin = mix(skin, uOlive, l2);
  skin *= 0.90 + 0.16 * mot;
  skin *= 1.0 - 0.22 * (l1 * (1.0 - smoothstep(0.455, 0.49, v)) + l2 * (1.0 - smoothstep(0.575, 0.61, v)));   // a thin stain line where a layer ends
  // the outer bark: thick, brown, cracked into small scales
  float rough = vnoise(s * vec3(9.0, 4.0, 9.0) + 2.0);
  vec3 outer = uOuter * (0.55 + 0.75 * rough) * mix(vec3(1.0), vec3(0.82, 0.84, 0.92), b.w) * (0.85 + 0.35 * b.z);
  vec3 alb = mix(skin, outer, b.y);
  r.N = bumpN(r.N, mix((l1 + l2) * 0.35 + 0.1 * mot, rough * 1.4, b.y), 0.006 * uDepth * fine);
  float cav = mix(1.0, smoothstep(0.2, 0.7, hh) * 0.4 + 0.6, b.y);
  float dif = reliefDiffuse(r, 0.25);
  vec3 amb = reliefAmbient(r, cav, SKY, GND);
  // light thrown up off the river: bright wandering threads, strongest on faces that look down
  vec3 wp = vWorldPos;
  float ca = vnoise(vec3(wp.x * 2.6 + 0.4 * sin(uTime * 0.5), wp.y * 2.0 - uTime * 0.35, wp.z * 2.6 + uTime * 0.12));
  float cb = vnoise(vec3(wp.x * 4.3 - uTime * 0.10, wp.y * 3.1 - uTime * 0.5, wp.z * 4.3 + 2.0));
  float caus = pow(1.0 - abs(ca + cb - 1.0), 6.0);
  float up = 0.35 + 0.65 * smoothstep(0.5, -0.6, r.Ng.y);
  vec3 river = vec3(0.75, 0.95, 1.0) * caus * up * uRiver * 0.9;
  vec3 col = alb * (amb + dif * 1.0 * uLightColor + river);

  // the fresh skin is smooth and waxy; the outer bark is dead matte
  float sk = (1.0 - b.y) * uGloss;
  float ndh = max(dot(r.N, r.H), 0.0);
  float ndv = max(dot(r.N, r.V), 0.0);
  col += uLightColor * sk * (pow(ndh, 60.0) * 0.30 + pow(ndh, 9.0) * 0.05) * reliefLit(r);
  col += SKY * sk * pow(1.0 - ndv, 4.0) * 0.28;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
