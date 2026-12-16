import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'dewy-bluegrass',
  name: 'Dewy Bluegrass',
  family: 'Grass',
  tagline: 'A morning lawn of blue-green grass, soft and bowed under dew: beads strung along every blade, winking in cool early light',
  concepts: ['feathered blade cards in a cell grid, ray-walked for parallax and occlusion', 'puff field gathering blades into cushioned tufts, bowed outward under the dew', 'dew beads placed in each blade\'s own coordinates, shaded as soft lenses', 'twinkling view-dependent sparkle', 'wrapped cool light with glow through tips and edges', 'fuzzy fresnel rim'],
  perf: 'A 2D cell walk of at most 6 cells with 3 blade cards each; the beads are a few operations per blade hit, the far sparkle one hash.',
  background: '#18222a',
  floor: {uScale: 0.8},
  params: {
    uScale: {type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale'},
    uGrass: {type: 'color', value: '#78b39c', label: 'Bluegrass'},
    uDeep: {type: 'color', value: '#1d4852', label: 'Cool core'},
    uDewTint: {type: 'color', value: '#eef8ff', label: 'Dew'},
    uDew: {type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Dew amount'},
    uBow: {type: 'float', value: 0.6, min: 0, max: 1.2, step: 0.01, label: 'Bowed blades'},
    uWind: {type: 'float', value: 0.3, min: 0, max: 1.5, step: 0.01, label: 'Breeze'},
    uFluff: {type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Fluffy rim'},
    uOutlineColor: {type: 'color', value: '#0c140a', label: 'Outline'},
    uOutlineWidth: {type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)'},
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform vec3 uGrass;
uniform vec3 uDeep;
uniform vec3 uDewTint;
uniform float uDew;
uniform float uBow;
uniform float uWind;
uniform float uFluff;

#define GR_STEPS 6
#define GR_K 3
#define GR_PARMAX 1.6
#define GR_PUFF 2.6
#define GR_PUFFTILT 0.7
#define GR_GAPS 0.0
#define GR_FEATHER 0.5
#define GR_SKY vec3(0.54, 0.64, 0.72)
#define GR_GROUND vec3(0.22, 0.32, 0.30)
// ---- fluffy blade kit (shared by the 'Grass' family; self-contained in each file) ----
// The mesh surface is the top of the sward. Under it lies a slab of soft blades: a 2D grid of cells
// laid on the surface by box projection (the face is picked per pixel, with a ragged seam), each
// cell holding a few blade cards that stand along the normal. The eye ray is walked through the
// cells it crosses on its way down (a 2D DDA) and intersected with each card, so blades show
// parallax and hide one another front to back; their edges are feathered so they melt into a plush
// mass. A field of soft domes gathers the blades into rounded tufts: it sets their height, splays
// them outward from each tuft's crown (a shear of the slab, free per blade) and tilts the lighting
// so every tuft shades like a cushion, warm on top and cool in the core.
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

mat3 gM;
vec3 gNg, gV, gL;           // world: geometric normal, to eye, to light
vec3 gNo, gVo, gLo;         // the same in object space
vec3 gPar;                  // how far the eye ray travels along the surface per unit of depth
vec3 gEa, gEb;              // the face's two axes (object space)
float gFace, gPx, gNgL;
float gWarp, gPuff, gRaw;   // tuft field at the pixel; gRaw = last lookup, unclamped
vec2 gSplay;                // away from the tuft's crown (0 at the crown, 1 at its edge), face coordinates
vec3 gPuffN;                // object-space normal of the tuft's cushion

struct Blade {
  float u;     // -1 .. 1 across the blade
  float t;     // 0 root .. 1 tip
  float h;     // height in the slab, 0 ground .. 1 top
  float hb;    // this blade's full height, 0..1
  vec3 r;      // three randoms
  vec3 n;      // normal (object space)
  vec3 pos;    // root (object space)
};

float grHeight(vec3 pos, vec3 r, float puff);   // blade height 0 (absent) .. 1, given the tuft field at its cell
float grProfile(float t, vec3 r);     // half-width along the blade, as a share of the field's width
vec4 grBlade(Blade b);                // lit colour and opacity of a blade where the ray meets it
vec3 grGround(vec3 pos, float open);  // lit ground under the blades; open = 1 where nothing covers it

// Tufts: soft domes scattered on a coarse jittered grid, of mixed sizes, some missing, running
// together where they touch. Returns 0 outside a tuft .. 1 at its crown; gRaw goes on falling
// outside (for rings round a tuft), 'away' points from the crown (length 1 at the tuft's edge), in
// face coordinates.
float grPuffD(vec3 p, out vec2 away) {
  vec2 w = vec2(dot(p, gEa), dot(p, gEb)) * GR_PUFF;
  w += 0.25 * vec2(sin(w.y * 0.83 + gWarp), sin(w.x * 0.71 - gWarp));
  vec2 b = floor(w - 0.5);
  float best = -4.0;
  away = vec2(0.0);
  for (int n = 0; n < 4; n++) {
    vec2 cc = b + vec2(float(n & 1), float(n >> 1));
    vec3 h = hash33(vec3(cc, 17.0 + gFace * 3.0));
    float rad = (0.30 + 0.36 * h.z) * step(GR_GAPS, fract(h.z * 9.7 + h.x));
    vec2 d = (w - cc - 0.5 - (h.xy - 0.5) * 0.6) / max(rad, 1e-3);
    float k = 1.0 - dot(d, d);
    if (k > best) { best = k; away = d; }
  }
  gRaw = best;
  away *= 1.0 - smoothstep(1.0, 2.2, dot(away, away));
  return max(best, 0.0);
}
float grPuff(vec3 p) { vec2 a; return grPuffD(p, a); }

void grassInit(vec3 q, float seamFreq) {
  gM = mat3(modelMatrix);
  gNg = normalize(vWorldNormal);
  if (!gl_FrontFacing) gNg = -gNg;
  gV = normalize(cameraPosition - vWorldPos);
  gL = normalize(uLightPos - vWorldPos);
  gNo = normalize(gNg * gM);
  gVo = normalize(gV * gM);
  gLo = normalize(gL * gM);
  gPx = length(fwidth(q));
  float vn = dot(gVo, gNo);
  gPar = -(gVo - gNo * vn) / max(vn, 0.25);
  gPar *= min(1.0, GR_PARMAX / max(length(gPar), 1e-4));
  gNgL = dot(gNg, gL);
  // box projection; the seam between faces is broken up blade by blade so it never shows as a line
  vec3 an = abs(gNo) + (hash33(floor(q * seamFreq)) - 0.5) * 0.14;
  if (an.y >= an.x && an.y >= an.z) { gEa = vec3(1.0, 0.0, 0.0); gEb = vec3(0.0, 0.0, 1.0); gFace = 0.0; }
  else if (an.x >= an.z) { gEa = vec3(0.0, 0.0, 1.0); gEb = vec3(0.0, 1.0, 0.0); gFace = 1.0; }
  else { gEa = vec3(1.0, 0.0, 0.0); gEb = vec3(0.0, 1.0, 0.0); gFace = 2.0; }
  gWarp = 3.0 * vnoise(q * (GR_PUFF * 0.37));
  gPuff = grPuffD(q, gSplay);
  gPuffN = normalize(gNo + (gEa * gSplay.x + gEb * gSplay.y) * GR_PUFFTILT);
}
// an object-space direction laid into the surface, in face coordinates
vec2 grFlat(vec3 v) { v -= gNo * dot(v, gNo); return vec2(dot(v, gEa), dot(v, gEb)); }
float grCross(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }

// freq: cells per object unit. tall: slab depth in cells. width: blade half-width in cells.
// lean: each blade's own random lean (cells at full height, keep <= 0.2). shear: lean shared by all
// blades (cells at the top). avg: the colour the field settles to when blades are smaller than pixels.
// Returns the colour; 'cover' = how much of the ground the blades hide.
vec3 grassField(vec3 q, float freq, float tall, float width, float lean, vec2 shear, float seed, vec3 avg, out float cover) {
  vec2 uv = vec2(dot(q, gEa), dot(q, gEb)) * freq;
  float px = gPx * freq;
  vec2 ro = uv - shear;
  vec2 rd = grFlat(gPar) * tall + shear;
  float rl = length(rd);
  vec2 wb = vec2(-rd.y, rd.x) / max(rl, 0.05);   // cards turn to face the eye, more so the flatter the view
  vec2 cell = floor(ro);
  vec2 sg = vec2(rd.x < 0.0 ? -1.0 : 1.0, rd.y < 0.0 ? -1.0 : 1.0);
  vec2 ird = 1.0 / max(abs(rd), vec2(1e-4));
  vec2 tM = (cell + 0.5 + 0.5 * sg - ro) * sg * ird;
  vec3 col = vec3(0.0);
  float acc = 0.0;
  if (px > 0.8) { cover = 1.0; return avg; }
  for (int i = 0; i < GR_STEPS; i++) {
    float pf = grPuff(q + (gEa * (cell.x + 0.5 - uv.x) + gEb * (cell.y + 0.5 - uv.y)) / freq);
    for (int k = 0; k < GR_K; k++) {
      vec3 r = hash33(vec3(cell, seed + gFace * 5.0 + float(k) * 3.0));
      vec3 r2 = fract(r.zxy * 7.13 + r.yzx * 3.71 + 0.31);
      vec2 c = cell + 0.22 + 0.56 * r.xy;
      vec3 pos = q + (gEa * (c.x - uv.x) + gEb * (c.y - uv.y)) / freq;
      float hb = grHeight(pos, r2, pf);
      if (hb < 0.04) continue;
      float ang = 6.2832 * r2.x;
      vec2 l = vec2(cos(ang), sin(ang)) * (lean * (0.3 + 0.7 * r2.y));
      vec2 w = normalize(wb + (r2.yz - 0.5) * 1.1 + 1e-4);
      float den = grCross(rd + l, w);
      if (abs(den) < 1e-4) continue;
      float s = grCross(c + l - ro, w) / den;
      float hn = 1.0 - s;
      if (hn < 0.0 || hn > hb) continue;
      float t = hn / hb;
      float u = dot(ro + rd * s - c - l * hn, w);
      float wd = width * (0.65 + 0.7 * r.z) * grProfile(t, r2);
      // feathered edge, frayed into fibres
      wd *= 1.0 + GR_FEATHER * 0.35 * sin(t * hb * tall * 37.0 + 40.0 * r2.x + 9.0 * sign(u));
      float cov = clamp(0.5 + (wd - abs(u)) / (px + GR_FEATHER * wd), 0.0, 1.0) * smoothstep(0.0, 0.6 * px, wd);
      if (cov < 0.01) continue;
      Blade b;
      b.u = clamp(u / max(wd, 1e-4), -1.0, 1.0); b.t = t; b.h = hn; b.hb = hb; b.r = r2; b.pos = pos;
      vec2 n2 = vec2(-w.y, w.x);
      if (dot(n2, rd) > 0.0) n2 = -n2;
      b.n = normalize(gEa * n2.x + gEb * n2.y + gNo * (0.35 + 0.45 * t) + (gEa * w.x + gEb * w.y) * (0.7 * b.u));
      vec4 bc = grBlade(b);
      float a = cov * bc.a * (1.0 - acc);
      col += a * bc.rgb;
      acc += a;
    }
    float tn = min(tM.x, tM.y);
    if (tn >= 1.0 || acc > 0.97) break;
    if (tM.x < tM.y) { cell.x += sg.x; tM.x += ird.x; } else { cell.y += sg.y; tM.y += ird.y; }
  }
  cover = acc;
  if (acc < 0.98) col += (1.0 - acc) * grGround(q + gPar * (tall / freq), 1.0 - acc);
  // far away the blades are finer than a pixel: settle to the average instead of sparkling
  return mix(col, avg, smoothstep(0.3, 0.8, px));
}

// One soft blade lit: mostly the tuft's cushion normal with a little of the blade's own, deeply
// wrapped diffuse that dims gently with depth, a cool sky fill in the core, and light glowing
// through the tip and the feathered edges (stronger when the sun is behind).
vec3 grLit(Blade b, vec3 alb, vec3 thru, float gloss) {
  vec3 N = normalize(gM * normalize(gPuffN * 1.3 + b.n * 0.6));
  float form = smoothstep(-0.55, 0.45, gNgL);
  float open = 0.4 + 0.6 * b.h;
  float dif = clamp((dot(N, gL) + 0.7) / 1.7, 0.0, 1.0);
  dif = dif * dif * form * mix(0.45, 1.0, b.h);
  float vl = clamp(dot(gV, -gL) * 0.5 + 0.5, 0.0, 1.0);
  float edge = 0.35 * b.t + 0.65 * smoothstep(0.35, 1.0, abs(b.u));
  float tr = (0.22 + 0.9 * vl * vl) * edge * smoothstep(-0.8, 0.0, gNgL) * open;
  vec3 amb = mix(GR_GROUND, GR_SKY, gNg.y * 0.5 + 0.5) * open;
  float spec = pow(max(dot(N, normalize(gL + gV)), 0.0), 12.0) * gloss * form * b.h;
  return alb * (amb + dif * 1.25 * uLightColor) + thru * tr * uLightColor + spec * uLightColor;
}
// A soft surface lit with an object-space normal (the ground, things lying on top).
vec3 grSurf(vec3 alb, vec3 no, float occ) {
  vec3 N = normalize(gM * no);
  float form = smoothstep(-0.45, 0.4, gNgL);
  float dif = clamp((dot(N, gL) + 0.5) / 1.5, 0.0, 1.0) * form;
  vec3 amb = mix(GR_GROUND, GR_SKY, gNg.y * 0.5 + 0.5);
  return alb * (amb + dif * 1.15 * uLightColor) * occ;
}
// Fluffy silhouette: toward the object's edge the fuzz catches the light and fades to an airy tone.
vec3 grRim(vec3 col, vec3 airy, vec3 q, float amount) {
  float ndv = max(dot(gNg, gV), 0.0);
  float f = smoothstep(0.45, 1.0, 1.0 - ndv);
  f *= 0.55 + 0.9 * vnoise(q * 9.0 + 1.7);
  float lit = 0.45 + 0.55 * smoothstep(-0.6, 0.4, gNgL);
  return mix(col, airy * lit * (0.6 + 0.4 * uLightColor), clamp(f * amount, 0.0, 0.85));
}
// Bump normal (object space) from a height's screen-space derivatives.
vec3 grBump(float hgt, vec3 q, float depth) {
  vec3 dpx = dFdx(q), dpy = dFdy(q);
  vec3 r1 = cross(dpy, gNo), r2 = cross(gNo, dpx);
  float det = dot(dpx, r1);
  vec3 g = (dFdx(hgt) * r1 + dFdy(hgt) * r2) * (sign(det) / max(abs(det), 1e-9));
  g *= min(1.0, 3.0 / max(length(g) * depth, 1e-4));
  return normalize(gNo - g * depth);
}
// ---- end fluffy blade kit ----
float gPatch;

float grHeight(vec3 pos, vec3 r, float p) { return (0.6 + 0.4 * p) * (0.75 + 0.25 * r.y); }
float grProfile(float t, vec3 r) { return (0.5 + 0.5 * smoothstep(0.0, 0.25, t)) * pow(1.0 - t, 0.55); }
vec4 grBlade(Blade b) {
  vec3 alb = mix(uDeep, uGrass, smoothstep(-0.45, 0.55, b.h)) * (0.75 + 0.5 * b.r.z) * gPatch;
  alb *= mix(vec3(1.0, 1.03, 0.9), vec3(0.88, 0.98, 1.06), b.r.x);
  alb = mix(alb, mix(uGrass, uDewTint, 0.45), smoothstep(0.65, 1.0, b.t) * 0.5);   // a silvery bloom at the tips
  vec3 c = grLit(b, alb, uGrass * vec3(0.9, 1.1, 0.8), 0.2);
  // dew: beads strung along the blade
  float bt = b.t * b.hb * 2.2 + b.r.y;
  float bi = floor(bt);
  float hsh = fract(sin(bi * 12.9898 + b.r.x * 78.233) * 43758.5453);
  vec2 d = vec2((fract(bt) - 0.5) * 3.2, b.u - (hsh - 0.5) * 0.6);
  float rr = 0.75 * (0.6 + 0.4 * fract(hsh * 7.7));
  float m = (1.0 - smoothstep(rr * 0.65, rr, length(d))) * step(1.0 - 0.6 * uDew, fract(hsh * 3.3)) * smoothstep(0.3, 0.45, b.t);
  // each bead a soft lens: brighter toward its far edge, a pin highlight near the top, winking
  float hl = 1.0 - smoothstep(0.0, rr * 0.5, length(d - vec2(0.3, -0.3) * rr));
  float wink = 0.6 + 0.4 * sin(uTime * (1.2 + 2.0 * hsh) + 40.0 * hsh);
  vec3 bead = mix(c * 1.2, uDewTint * (GR_SKY * 0.9 + 0.4 * uLightColor), 0.45 + 0.25 * length(d) / rr);
  bead += hl * wink * 0.8 * uLightColor * smoothstep(-0.4, 0.2, gNgL);
  return vec4(mix(c, bead, m), 1.0);
}
vec3 grGround(vec3 pos, float open) {
  float p = grPuff(pos);
  return grSurf(mix(uDeep, uGrass, 0.15 + 0.3 * p) * gPatch, gPuffN, 0.75 + 0.15 * p);
}

void main() {
  vec3 q = vObjPos * uScale + vec3(0.09, 0.21, 0.33);
  float freq = 8.0;
  grassInit(q, freq);
  gPatch = 0.88 + 0.24 * vnoise(q * 1.3 + 2.0);
  float g = sin(uTime * 1.4 + q.x * 3.0 + q.y * 2.0 + q.z * 4.0 + 3.0 * vnoise(q * 2.0 + uTime * 0.12));
  vec2 shear = gSplay * (0.3 + 0.8 * uBow) + grFlat(vec3(0.7, 0.4, 0.5)) * (0.12 * g * uWind);
  vec3 avg = grSurf(mix(mix(uDeep, uGrass, 0.6), uDewTint, 0.12 * uDew) * gPatch, gNo, 0.82);
  float cover;
  vec3 col = grassField(q, freq, 1.3, 0.21, 0.2, shear, 1.0, avg, cover);
  // sparkle: a few beads catch the sun outright, a different few from every angle
  vec3 sq = q * 11.0;
  vec3 si = floor(sq);
  vec3 sr = hash33(si);
  float sd = length(sq - si - 0.3 - 0.4 * sr);
  float tw = pow(0.5 + 0.5 * sin(uTime * (1.0 + 2.0 * sr.x) + 40.0 * sr.y + 14.0 * dot(gV, sr - 0.5)), 4.0);
  float star = step(1.0 - 0.14 * uDew, sr.z) * pow(1.0 - smoothstep(0.0, 0.3, sd), 2.0) * tw;
  col += star * 1.3 * uDewTint * uLightColor * smoothstep(-0.3, 0.3, gNgL) * (1.0 - smoothstep(0.05, 0.12, gPx));
  col = grRim(col, mix(uGrass, uDewTint, 0.55), q, uFluff);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
