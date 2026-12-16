import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'wheat-stalks',
  name: 'Wheat Stalks',
  family: 'Grass',
  tagline: 'A ripe wheat field, soft as a brush: golden stalks with plump bearded ears, the awns a glowing haze of fine hairs, leaning in slow waves as the wind crosses',
  concepts: ['feathered stalk cards in a cell grid, ray-walked for parallax and occlusion', 'stalk, ear and awn fan drawn as one card profile', 'awn hairs as an alpha pattern in the card\'s own coordinates', 'travelling wind waves as a shear of the whole crop', 'wrapped light with glow through awns and edges', 'fuzzy fresnel rim'],
  perf: 'A 2D cell walk of at most 9 cells with 2 cards each (one hash and one ray/card intersection per card); usually ends after 3 or 4 cells once the ears cover the pixel.',
  background: '#221c14',
  floor: {uScale: 0.8},
  params: {
    uScale: {type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale'},
    uGold: {type: 'color', value: '#cc9c3a', label: 'Gold'},
    uHead: {type: 'color', value: '#edcc74', label: 'Ears'},
    uAwn: {type: 'color', value: '#f6e2a8', label: 'Awns'},
    uLean: {type: 'float', value: 0.8, min: 0, max: 1.4, step: 0.01, label: 'Lean'},
    uBeard: {type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Beard'},
    uWind: {type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Wind waves'},
    uFluff: {type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Fluffy rim'},
    uOutlineColor: {type: 'color', value: '#0c140a', label: 'Outline'},
    uOutlineWidth: {type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)'},
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform vec3 uGold;
uniform vec3 uHead;
uniform vec3 uAwn;
uniform float uLean;
uniform float uBeard;
uniform float uWind;
uniform float uFluff;

#define GR_STEPS 10
#define GR_K 2
#define GR_PARMAX 1.3
#define GR_PUFF 2.0
#define GR_PUFFTILT 0.5
#define GR_GAPS 0.0
#define GR_FEATHER 0.55
#define GR_SKY vec3(0.62, 0.62, 0.60)
#define GR_GROUND vec3(0.36, 0.30, 0.20)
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
// The coat: on a slope blades hang downhill along the surface instead of standing straight out, so
// an object wears the grass like fur. Returns the downhill direction in face coordinates (length 0
// on level ground .. 1 on a vertical face) and keeps that length in gSlope.
float gSlope;
vec2 grCoat() {
  vec2 d = grFlat(normalize(vec3(0.0, -1.0, 0.0) * gM));
  gSlope = length(d);
  return d;
}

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
#define uDeep (uGold * 0.6)
float gPatch;
float leafOf(vec3 r) { return step(0.82, r.x); }
float stalkW(float t) { return 0.13 * (1.0 - smoothstep(0.5, 0.6, t)); }
float earW(float t) { float k = (t - 0.60) / 0.19; return 0.9 * sqrt(max(1.0 - k * k, 0.0)) * (1.0 - 0.25 * k); }
float awnW(float t) { return uBeard * (0.75 + 0.35 * smoothstep(0.45, 0.9, t)) * smoothstep(0.40, 0.52, t) * (1.0 - smoothstep(0.86, 1.0, t)); }

float grHeight(vec3 pos, vec3 r, float p) {
  return mix((0.86 + 0.14 * r.y) * (0.88 + 0.12 * p), 0.35 + 0.25 * r.y, leafOf(r));
}
float grProfile(float t, vec3 r) {
  if (leafOf(r) > 0.5) return 0.8 * (0.5 + 0.5 * smoothstep(0.0, 0.25, t)) * pow(1.0 - t, 0.6);
  return max(max(stalkW(t), earW(t)), awnW(t));
}
vec4 grBlade(Blade b) {
  if (leafOf(b.r) > 0.5) {
    vec3 la = mix(uDeep, mix(uGold, vec3(0.62, 0.66, 0.30), 0.35), smoothstep(-0.05, 0.6, b.h)) * (0.85 + 0.3 * b.r.y) * gPatch;
    return vec4(grLit(b, la, uHead * 0.8, 0.05), 1.0);
  }
  float ua = abs(b.u) * grProfile(b.t, b.r);
  float ear = earW(b.t);
  float core = max(ear, stalkW(b.t));
  float inCore = 1.0 - smoothstep(core * 0.75, core + 0.02, ua);
  // the ear: two rows of plump grains, rounded across, each a soft swelling rather than a stripe
  float across = clamp(ua / max(ear, 1e-3), 0.0, 1.0);
  float kern = sin(b.t * 9.0 * 6.2832 + 3.14159 * step(0.0, b.u)) * (1.0 - across) * 0.5 + 0.5;
  vec3 headC = mix(uGold * 0.85, uHead, (0.4 + 0.25 * kern) * (1.0 - 0.6 * across * across) + 0.15 * smoothstep(0.6, 0.8, b.t));
  vec3 stalkC = mix(uDeep * 0.6, uGold * 0.8, smoothstep(0.1, 0.8, b.h));
  vec3 alb = mix(stalkC, headC, smoothstep(0.40, 0.46, b.t)) * (0.8 + 0.4 * b.r.y) * gPatch;
  // the beard: fine hairs fanning up and out from the ear
  float hair = 0.5 + 0.5 * sin((ua * 7.0 - b.t * 9.0) * 6.2832 + 6.0 * b.r.y);
  // (hairs finer than a pixel merge into a soft haze)
  float a = mix(mix(0.2 + 0.5 * smoothstep(0.35, 0.95, hair), 0.2, smoothstep(0.02, 0.08, gPx * 3.6)), 1.0, inCore);
  a *= mix(1.0 - smoothstep(0.55, 1.0, abs(b.u)) * 0.8, 1.0, inCore);   // the beard thins to nothing at its edge
  alb = mix(uAwn, alb, inCore);
  return vec4(grLit(b, alb, mix(uAwn, uHead, inCore) * (1.0 - 0.4 * inCore), 0.08 * inCore), a);
}
vec3 grGround(vec3 pos, float open) {
  float p = grPuff(pos);
  return grSurf(mix(uDeep * 0.7, uGold, 0.15 + 0.3 * p) * gPatch, gPuffN, 0.7 + 0.2 * p);
}

void main() {
  vec3 q = vObjPos * uScale + vec3(0.37, 0.29, 0.11);
  float freq = 3.6;
  grassInit(q, freq);
  vec3 wdir = vec3(0.75, 0.3, 0.6);
  float wave = sin(dot(q, wdir) * 2.2 - uTime * 1.1 + 3.0 * vnoise(q * 0.9 + uTime * 0.1));
  // the bowed part of a wave shows the ears' backs to the sky and reads lighter
  gPatch = (0.9 + 0.2 * vnoise(q * 1.2 + 2.0)) * (1.0 + 0.12 * wave * uWind);
  vec2 coat = grCoat();
  vec2 shear = grFlat(wdir) * (uLean * (0.75 + 0.55 * wave * uWind)) + gSplay * (0.3 * (1.0 - gSlope)) + coat * 2.0;
  vec3 avg = grSurf(mix(mix(uDeep, uGold, 0.7), uHead, 0.35) * gPatch, gNo, 0.9);
  float cover;
  vec3 col = grassField(q, freq, 2.4, 0.2, 0.06, shear, 1.0, avg, cover);
  col = grRim(col, mix(uAwn, uGold, 0.3), q, uFluff * (1.0 + 0.8 * gSlope));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
