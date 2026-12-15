import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ccc-guard-wall',
  name: 'CCC Guard Wall',
  family: 'Shenandoah: built & historic',
  tagline: 'The 1930s rock walls along Skyline Drive: massive rough greenstone and granite in a rubble-ashlar mix, each stone domed and rock-faced, dark mortar raked deep between them, lichen crusting the tops',
  concepts: ['weighted 3D Voronoi stones (irregular polygons of very different sizes)', 'domed, pillowed stone faces cut by chipped facet planes', 'parallax relief march with self-shadowing', 'wandering joints that pinch and widen', 'per-stone lithology palette, weathering and dirt in the lower joints', 'crustose lichen rosettes and black lichen on up-facing stone', 'drifting canopy dapple'],
  perf: 'Up to 15 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow); eight weighted cells placed once per pixel, a few sines per sample.',
  background: '#1a1f23',
  floor: { uScale: 0.6, uDepth: 0.4, uLichen: 0.45 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Stone size (inverse)' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uGreenstone: { type: 'color', value: '#565a50', label: 'Greenstone' },
    uGranite: { type: 'color', value: '#68655f', label: 'Granite' },
    uMortar: { type: 'color', value: '#4e4a43', label: 'Mortar' },
    uJoint: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Joint width' },
    uWear: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Weathering' },
    uLichen: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Lichen' },
    uOutlineColor: { type: 'color', value: '#101316', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uGreenstone;
uniform vec3 uGranite;
uniform vec3 uMortar;
uniform float uJoint;
uniform float uWear;
uniform float uLichen;

#define RELIEF_STEPS 6
#define RELIEF_REFINE 2
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.012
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

const vec3 FLAT = vec3(1.0, 1.3, 1.0);   // stones laid a little wider than tall
vec3 gBend;

float h11(float k, float seed) { return fract(sin(k * 12.9898 + seed * 78.233) * 43758.5453); }

// weighted cells: each stone gets its own weight, so some grow much bigger than their neighbours.
// The 8 around the pixel are placed once; later lookups only measure distances.
vec3 gCellPos[8];
vec3 gCellId[8];
float gCellW[8];
vec3 gNear;
void cellsPrepare(vec3 x) {
  vec3 b = floor(x - 0.5);
  int n = 0;
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 h = hash33(c);
    gCellId[n] = c;
    gCellPos[n] = c + 0.5 + (h - 0.5) * 0.7;
    gCellW[n] = 0.32 * h.x * h.x;
    n++;
  }
}
vec2 cells8(vec3 x, out vec3 id) {
  float d1 = 9.0, d2 = 9.0;
  id = gCellId[0];
  gNear = gCellPos[0];
  for (int n = 0; n < 8; n++) {
    float d = length(gCellPos[n] - x) - gCellW[n];
    if (d < d1) { d2 = d1; d1 = d; id = gCellId[n]; gNear = gCellPos[n]; } else if (d < d2) d2 = d;
  }
  return vec2(d1, d2);
}

float rough(vec3 p) {
  return 0.5 + 0.22 * sin(p.x * 3.1 + 1.7 * sin(p.y * 2.3 + p.z * 1.9)) * sin(p.z * 2.7 + 1.3 * sin(p.x * 2.9 - p.y * 1.1))
             + 0.12 * sin(p.y * 5.3 + 2.0 * sin(p.z * 4.1 + p.x * 3.3));
}

// x = height, y = distance to the joint (pattern units), z = stone random, w = joint width here
vec4 wall(vec3 p) {
  vec3 id;
  vec3 x = p * FLAT + gBend;
  vec2 F = cells8(x, id);
  float e = (F.y - F.x) * 0.5;                                   // distance to the joint
  float rr = h11(dot(id, vec3(1.0, 57.0, 113.0)), 0.7);
  float n = rough(p * 1.7);
  float n2 = 0.5 + 0.5 * sin(p.x * 7.1 + 2.0 * sin(p.y * 6.3 - p.z * 5.2));
  float jw = (0.025 + 0.045 * uJoint) * (0.35 + 1.3 * n);   // joints pinch and widen
  float ee = e - jw - uWear * 0.05 * n;
  // domed, pillowed face: rounds steeply over into the joint
  float dome = sqrt(clamp(ee / 0.38, 0.0, 1.0));
  float face = 0.26 + 0.5 * dome + 0.12 * n2;
  // chipped facets: two flat planes per stone shear off parts of the dome
  vec3 lc = x - gNear;
  vec3 f1 = normalize(fract(rr * vec3(7.3, 3.1, 5.9)) - 0.5);
  vec3 f2 = normalize(fract(rr * vec3(2.7, 9.1, 4.3)) - 0.5);
  face = min(face, 0.66 + 0.6 * dot(lc, f1));
  face = min(face, 0.70 + 0.6 * dot(lc, f2));
  face += 0.08 * (rr - 0.5);
  float mortar = 0.05 + 0.09 * n;
  return vec4(ee < 0.0 ? mortar : max(face, mortar + 0.04), e, rr, jw);
}

float heightAt(vec3 p) { return wall(p).x; }

vec3 bumpN(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= smoothstep(0.12, 0.45, abs(dot(N, normalize(cameraPosition - vWorldPos))));   // fade at grazing angles, where march layers alias
  return normalize(abs(det) * N - g);
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.1 + vec3(0.13, 0.41, 0.27);
  float w1 = vnoise(q0 * 0.7), w2 = vnoise(q0 * 0.7 + 5.3);
  gBend = 0.35 * (vec3(w1, w2, 1.0 - w1) - 0.5);
  cellsPrepare(q0 * FLAT + gBend);
  float fine = 1.0 - smoothstep(0.02, 0.08, length(fwidth(q0)));

  Relief r = reliefMarch(q0, 0.26 * uDepth * grazeK());
  vec4 w = wall(r.p);
  float rr = w.z;
  vec3 rnd = fract(rr * vec3(1.0, 13.7, 71.3));
  float ee = w.y - w.w;
  float isStone = smoothstep(-0.005, 0.01, ee);
  float m1 = vnoise(r.p * 3.4 + rnd * 3.0), m2 = vnoise(r.p * 9.0);
  vec3 up = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));

  // stone: dull grey-green greenstone, darker greenstone, grey granite, a few warm buff stones
  vec3 st = rnd.x < 0.38 ? uGreenstone * mix(0.85, 1.12, rnd.y)
          : rnd.x < 0.58 ? uGreenstone * vec3(0.72, 0.74, 0.72)
          : rnd.x < 0.86 ? uGranite * mix(0.8, 1.1, rnd.z)
          : vec3(0.38, 0.32, 0.25) * mix(0.8, 1.05, rnd.z);
  st *= (0.6 + 0.45 * m1 + 0.3 * m2 * fine);
  // weathering: rusty iron staining here and there, darker grime toward the lower part of each stone
  st = mix(st, st * vec3(1.12, 0.86, 0.64), smoothstep(0.6, 0.9, m1) * 0.5 * uWear);
  float below = clamp((gNear.y - (r.p * FLAT + gBend).y) * 1.2, 0.0, 1.0);
  st *= 1.0 - 0.3 * below * uWear;

  // crustose lichen: small grey-green rosettes and black dots, gathered on up-facing stone
  float upF = clamp(0.35 + 0.65 * dot(r.N, up), 0.0, 1.0);
  vec3 P = r.p * 6.0;
  vec3 lcell = floor(P);
  vec3 lh = hash33(lcell + 0.3);
  vec3 cen = lcell + 0.3 + 0.4 * lh;
  float black = step(0.72, fract(lh.z * 13.1));
  float rad = (0.13 + 0.17 * fract(lh.x * 7.3)) * mix(1.0, 0.55, black);
  float lobe = vnoise(P * 3.1);
  float ld = length(P - cen) + 0.1 * (lobe - 0.5);
  float dens = uLichen * 1.5 * (0.15 + 0.85 * upF) * smoothstep(0.25, 0.65, m1 + 0.15);
  float ros = (1.0 - smoothstep(rad - 0.04, rad, ld)) * step(lh.y, dens) * isStone * fine;
  float rimL = smoothstep(rad - 0.09, rad - 0.03, ld);
  vec3 lc = fract(lh.z * 5.7) > 0.92 ? vec3(0.50, 0.38, 0.18) : vec3(0.38, 0.42, 0.35);
  lc *= (0.75 + 0.35 * lobe) * (1.0 + 0.25 * rimL);
  lc = mix(lc, vec3(0.03, 0.03, 0.028), black);
  st = mix(st, lc, ros * 0.9);

  // mortar: dark and sandy, set well back, dirtiest in the joints under the stones
  vec3 mor = uMortar * (0.75 + 0.45 * m2) * mix(0.45, 1.0, smoothstep(0.04, 0.14, r.h));
  float bedDirt = smoothstep(0.2, 0.8, below) * (0.6 + 0.4 * (1.0 - smoothstep(-0.6, 0.3, vObjPos.y)));
  mor = mix(mor, vec3(0.10, 0.08, 0.06), bedDirt * 0.6);
  vec3 alb = mix(mor, st, isStone);

  // rock-faced texture and the pillowed crown, as derivative bumps on top of the march
  float lump = vnoise(r.p * 5.5);
  float grit = 0.5 * vnoise(r.p * 24.0) + 0.5 * m2;
  float pillow = sqrt(clamp(ee / 0.5, 0.0, 1.0));
  r.N = bumpN(r.N, ((grit * 0.012 + lump * 0.05) * fine + pillow * 0.1 + ros * 0.004) * isStone / uScale);

  float cav = smoothstep(0.02, 0.4, r.h);
  float dif = reliefDiffuse(r, 0.12);
  float dap = 0.82 + 0.3 * smoothstep(0.3, 0.7, vnoise(vWorldPos * 1.1 + vec3(uTime * 0.05, 0.0, uTime * 0.035)));
  vec3 amb = reliefAmbient(r, mix(0.25, 1.0, cav), vec3(0.36, 0.40, 0.46), vec3(0.20, 0.19, 0.16));
  vec3 col = alb * (amb + dif * dap * 1.2 * uLightColor);
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += lit * pow(ndh, 8.0) * 0.02 * uLightColor * isStone;
  // mica glints in the granite that wink as the light drifts
  float g = hash13(floor(r.p * 24.0) + 0.7);
  float glint = step(0.993, g) * pow(ndh, 8.0) * (0.5 + 0.5 * sin(uTime * 0.6 + g * 40.0));
  col += glint * lit * fine * 0.35 * step(0.58, rnd.x) * step(rnd.x, 0.86) * isStone * uLightColor;
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.08 * cav * vec3(0.50, 0.58, 0.70);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
