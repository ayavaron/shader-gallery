import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'homestead-chimney',
  name: 'Homestead Chimney',
  family: 'Shenandoah: built & historic',
  tagline: 'The last chimney of a hollow homestead: fieldstone laid in crumbling clay mortar, the firebox black with old soot, moss on the ledges and Virginia creeper turning red over it all',
  concepts: ['flattened 3D fieldstone cells (two nearest of eight prepared cells)', 'parallax relief march', 'self-shadowing toward the light', 'eroded mortar with fallen-out voids', 'soot plume from a firebox arch', 'procedural palmate creeper leaves with cast shadow and backlit translucency', 'moss on up-facing ledges'],
  perf: 'Up to 15 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), eight cells hashed once per pixel; creeper leaves evaluated twice per pixel (leaf and its shadow).',
  background: '#1a1e1a',
  floor: { uScale: 0.7, uDepth: 0.6, uSoot: 0.0, uCreeper: 0.0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Stone size (inverse)' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uMortarCol: { type: 'color', value: '#a68a68', label: 'Clay mortar' },
    uCrumble: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Crumbled mortar' },
    uSoot: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Firebox soot' },
    uMoss: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Moss' },
    uCreeper: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Virginia creeper' },
    uAutumn: { type: 'float', value: 0.75, min: 0, max: 1, step: 0.01, label: 'Autumn red' },
    uOutlineColor: { type: 'color', value: '#111310', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uMortarCol;
uniform float uCrumble;
uniform float uSoot;
uniform float uMoss;
uniform float uCreeper;
uniform float uAutumn;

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

vec3 gBend;
const vec3 FLAT = vec3(1.0, 1.55, 1.0);   // fieldstones laid flat: cells squashed in y

float h11(float k, float seed) { return fract(sin(k * 12.9898 + seed * 78.233) * 43758.5453); }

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
    gCellPos[n] = c + 0.5 + (hash33(c) - 0.5) * 0.7;
    n++;
  }
}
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

float rough(vec3 p) {
  return 0.5 + 0.22 * sin(p.x * 3.1 + 1.7 * sin(p.y * 2.3 + p.z * 1.9)) * sin(p.z * 2.7 + 1.3 * sin(p.x * 2.9 - p.y * 1.1))
             + 0.12 * sin(p.y * 5.3 + 2.0 * sin(p.z * 4.1 + p.x * 3.3));
}

// x = height, y = border distance (F2 - F1), z = stone random
vec3 masonry(vec3 p) {
  vec3 id;
  vec2 F = cells8(p * FLAT + gBend, id);
  float e = F.y - F.x;
  float rr = h11(dot(id, vec3(1.0, 57.0, 113.0)), 4.1);
  float n = rough(p * 1.3);
  float mw = 0.16;
  float stone = 0.40 + 0.40 * sqrt(clamp((e - mw) / 0.32, 0.0, 1.0)) + 0.14 * n + 0.08 * rr;
  float mortar = 0.22 + 0.1 * n;
  mortar = mix(mortar, 0.02, smoothstep(0.62, 0.66, rough(p * 2.2 + 5.0) + 0.25 * (uCrumble - 0.5)));   // fallen-out mortar
  return vec3(e < mw ? mortar : stone, e, rr);
}

float gK, gFront;
// the firebox opening on the front: 1 inside the arch
float firebox(vec3 o) {
  float ax = o.x / 0.38;
  float archTop = 0.05 + 0.38 * sqrt(max(1.0 - ax * ax, 0.0));
  return (1.0 - smoothstep(0.92, 1.0, abs(ax))) * (1.0 - smoothstep(archTop - 0.02, archTop + 0.02, o.y)) * gFront;
}
float heightAt(vec3 p) { return masonry(p).x * (1.0 - 0.55 * firebox(p / gK)); }

vec3 bumpN(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= smoothstep(0.12, 0.45, abs(dot(N, normalize(cameraPosition - vWorldPos))));   // fade at grazing angles, where march layers alias
  return normalize(abs(det) * N - g);
}

// ---- Virginia creeper: wandering stems with five-leaflet leaves (object space, on top of the stone) ----
float vineField(vec3 o) { return vnoise(o * vec3(1.5, 0.55, 1.5) + vec3(1.7, 0.3, 2.9)); }
// x = leaf mask, y = vein, z = leaf random, w = leaflet shade
vec4 leafAt(vec3 o, vec3 no, float cover) {
  float cs = 0.24;
  vec3 c = floor(o / cs);
  vec3 h = hash33(c + 0.3);
  vec3 cc = (c + 0.5 + (h - 0.5) * 0.25) * cs;
  if (h.x > 0.9 || abs(vineField(cc) - 0.5) > 0.15 || cover < 0.25) return vec4(0.0);
  vec3 t1 = normalize(cross(no, abs(no.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 t2 = cross(no, t1);
  vec3 d = o - cc;
  vec2 uv = vec2(dot(d, t1), dot(d, t2)) / cs;
  float rot = h.y * 6.2832;
  float best = 0.0, vein = 0.0, shade = 0.0;
  for (int k = 0; k < 5; k++) {
    float fk = float(k) - 2.0;
    float a = rot + fk * 0.68;
    vec2 dir = vec2(cos(a), sin(a));
    float L = 0.48 - 0.08 * abs(fk);
    float al = dot(uv, dir), pe = dot(uv, vec2(-dir.y, dir.x));
    vec2 e = vec2((al - L * 0.5) / (L * 0.5), pe / (L * 0.27));
    float tooth = 0.06 * sin(al * 90.0);
    float m = 1.0 - smoothstep(0.85 + tooth, 1.0 + tooth, dot(e, e));
    if (m > best) { best = m; vein = (1.0 - smoothstep(0.004, 0.014, abs(pe))) * step(0.0, al); shade = fk * 0.04 + abs(pe) * 1.5; }
  }
  return vec4(best * smoothstep(0.25, 0.4, cover), vein, h.z, shade);
}

void main() {
  gK = uScale * 3.2;
  vec3 q0 = vObjPos * gK;
  gFront = smoothstep(0.1, 0.4, normalize(vObjNormal).z) * step(0.01, uSoot);
  float w1 = vnoise(q0 * 0.8);
  gBend = 0.3 * (vec3(w1, vnoise(q0 * 0.8 + 3.0), 1.0 - w1) - 0.5);
  cellsPrepare(q0 * FLAT + gBend);
  float fine = 1.0 - smoothstep(0.03, 0.15, length(fwidth(q0)));
  vec3 no = normalize(vObjNormal);
  vec3 up = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));

  Relief r = reliefMarch(q0, 0.2 * uDepth * grazeK());
  vec3 ms = masonry(r.p);
  vec3 rnd = fract(ms.z * vec3(1.0, 13.7, 71.3));
  float isStone = smoothstep(0.3, 0.38, r.h);
  float m1 = vnoise(r.p * 1.7), m2 = vnoise(r.p * 5.1);

  // fieldstone: tan sandstone, grey quartzite, greenstone, iron-rusty, dark
  vec3 st = rnd.x < 0.35 ? vec3(0.50, 0.40, 0.29) : rnd.x < 0.55 ? vec3(0.50, 0.48, 0.44) : rnd.x < 0.72 ? vec3(0.36, 0.38, 0.32) : rnd.x < 0.9 ? vec3(0.48, 0.31, 0.20) : vec3(0.27, 0.26, 0.24);
  st *= (0.75 + 0.35 * m1 + 0.2 * m2) * mix(0.85, 1.1, rnd.y);
  // clay-lime mortar: orange clay with white lime lumps, dark where it has fallen out
  vec3 mor = uMortarCol * (0.8 + 0.3 * m2);
  mor = mix(mor, vec3(0.82, 0.80, 0.74), smoothstep(0.78, 0.82, vnoise(r.p * 9.0)) * 0.7);
  mor *= mix(0.3, 1.0, smoothstep(0.03, 0.18, r.h));
  vec3 alb = mix(mor, st, isStone);

  // soot: a firebox arch on the front, its smoke plume staining the stones above
  float ax = vObjPos.x / 0.38;
  float archTop = 0.05 + 0.38 * sqrt(max(1.0 - ax * ax, 0.0));
  float inBox = (1.0 - smoothstep(0.9, 1.05, abs(ax))) * (1.0 - smoothstep(archTop - 0.04, archTop + 0.04, vObjPos.y));
  float plume = (1.0 - smoothstep(0.1, 0.5 + 0.35 * (vObjPos.y - archTop), abs(vObjPos.x + 0.08 * sin(vObjPos.y * 5.0)))) * (1.0 - smoothstep(archTop, archTop + 0.9, vObjPos.y)) * step(archTop - 0.05, vObjPos.y);
  float soot = clamp(max(inBox, plume * (0.45 + 0.5 * m1)) * smoothstep(-0.1, 0.4, no.z) * uSoot * 1.5, 0.0, 1.0);
  alb = mix(alb, vec3(0.014, 0.012, 0.011) * (0.7 + 0.8 * m2), clamp(soot, 0.0, 1.0) * 0.97);

  // moss on the up-facing ledges and in the lower joints
  float upF = dot(r.N, up);
  float moss = smoothstep(0.35, 0.75, upF) * smoothstep(0.45, 0.65, m1 + 0.2 * m2) * uMoss;
  moss = max(moss, (1.0 - isStone) * (1.0 - smoothstep(-0.6, 0.2, vObjPos.y)) * smoothstep(0.4, 0.6, m1) * uMoss);
  moss *= 1.0 - soot;
  alb = mix(alb, vec3(0.22, 0.32, 0.09) * (0.7 + 0.6 * m2), moss * 0.85);

  r.N = bumpN(r.N, (0.6 * vnoise(r.p * 16.0) + 0.4 * m2) * 0.01 * fine / uScale);
  float cav = smoothstep(0.0, 0.45, r.h);
  float dif = reliefDiffuse(r, 0.15);
  float dap = 0.8 + 0.32 * smoothstep(0.3, 0.7, vnoise(vWorldPos * 1.1 + vec3(uTime * 0.05, 0.0, uTime * 0.035)));

  // creeper: stems and leaves sit on top of the masonry, and their shadow falls on it
  float cover = smoothstep(0.42, 0.62, vnoise(vObjPos * 1.1 + vec3(5.0, 1.0, 2.0))) * uCreeper * 1.6;
  vec3 Lo = normalize(inverse(mat3(modelMatrix)) * r.L);
  vec3 Lt = Lo - no * dot(Lo, no);
  vec4 lf = leafAt(vObjPos, no, cover);
  vec4 ls = leafAt(vObjPos - Lt * 0.045, no, cover);
  float vf = vineField(vObjPos);
  float stem = (1.0 - smoothstep(0.008, 0.008 + 1.5 * fwidth(vf), abs(vf - 0.5))) * smoothstep(0.25, 0.4, cover);
  float shadowLeaf = max(ls.x, 0.0) * (1.0 - lf.x) * 0.6;

  vec3 amb = reliefAmbient(r, mix(0.3, 1.0, cav), vec3(0.36, 0.40, 0.45), vec3(0.20, 0.18, 0.15));
  vec3 col = alb * (amb + dif * dap * 1.15 * (1.0 - shadowLeaf) * uLightColor);
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  col += lit * pow(ndh, 20.0) * 0.08 * soot * uLightColor;          // creosote gloss in the soot

  // leaves: crimson to scarlet in autumn, a few still green; lit through from behind
  vec3 Ng = r.Ng;
  vec3 red = mix(vec3(0.50, 0.04, 0.05), vec3(0.78, 0.18, 0.05), fract(lf.z * 7.3));
  vec3 grn = vec3(0.20, 0.36, 0.09);
  vec3 lc = mix(grn, red, step(1.0 - uAutumn, fract(lf.z * 3.1)));
  lc *= 1.0 - 0.35 * lf.y - lf.w * 0.6;
  vec3 Nl = normalize(Ng + (hash33(floor(vObjPos / 0.24)) - 0.5) * 0.9);
  float ldif = max(dot(Nl, r.L), 0.0) * smoothstep(-0.2, 0.2, dot(Ng, r.L));
  float trans = max(-dot(Ng, r.L), 0.0);
  vec3 leafCol = lc * (vec3(0.32, 0.34, 0.36) + ldif * dap * 1.1 * uLightColor) + lc * trans * 0.9 * vec3(1.0, 0.7, 0.4) * uLightColor;
  leafCol += pow(max(dot(Nl, r.H), 0.0), 30.0) * 0.12 * ldif * uLightColor;
  vec3 stemCol = vec3(0.22, 0.10, 0.07) * (amb + dif * uLightColor);
  col = mix(col, stemCol, stem * (1.0 - lf.x));
  col = mix(col, leafCol, lf.x);

  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.08 * cav * vec3(0.50, 0.58, 0.70);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
