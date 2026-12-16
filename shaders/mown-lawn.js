import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mown-lawn',
  name: 'Mown Lawn',
  family: 'Grass',
  tagline: 'A plush, freshly cut lawn: short soft tufts brushed one way, then the other, so the stripes show light and dark; a few pale clippings left on top',
  concepts: ['feathered blade cards in a cell grid, ray-walked for parallax and occlusion', 'puff field gathering blades into cushioned tufts', 'lean alternating per mowing stripe as a shear of the whole sward', 'view-dependent stripe tone', 'wrapped light with glow through tips and edges', 'fuzzy fresnel rim', 'scattered clippings'],
  perf: 'A 2D cell walk of at most 6 cells with 2 blade cards each (one hash and one ray/card intersection per blade), three sine-built puff lookups, plus one cell lookup for clippings.',
  background: '#1a2418',
  floor: { uScale: 0.8, uStripeWidth: 1.4 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uGrass: { type: 'color', value: '#6f9f44', label: 'Grass' },
    uDeep: { type: 'color', value: '#2a6844', label: 'Cool core' },
    uStripe: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Stripe contrast' },
    uStripeWidth: { type: 'float', value: 0.5, min: 0.15, max: 3, step: 0.01, label: 'Stripe width' },
    uFluff: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Fluffy rim' },
    uClippings: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Clippings' },
    uWind: { type: 'float', value: 0.4, min: 0, max: 1.5, step: 0.01, label: 'Breeze' },
    uOutlineColor: { type: 'color', value: '#0c140a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform vec3 uGrass;
uniform vec3 uDeep;
uniform float uStripe;
uniform float uStripeWidth;
uniform float uFluff;
uniform float uClippings;
uniform float uWind;

#define GR_STEPS 6
#define GR_K 2
#define GR_PARMAX 1.8
#define GR_PUFF 2.6
#define GR_GAPS 0.0
#define GR_PUFFTILT 0.5
#define GR_FEATHER 0.55
#define GR_SKY vec3(0.50, 0.62, 0.66)
#define GR_GROUND vec3(0.22, 0.32, 0.22)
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

float gTone;     // stripe tone at this pixel
float gPatch;    // slow colour drift across the lawn

float grHeight(vec3 pos, vec3 r, float p) { return (0.62 + 0.38 * p) * (0.85 + 0.15 * r.y); }
// mown: the blade is cut before it can taper, the end left soft and round
float grProfile(float t, vec3 r) { return (0.55 + 0.45 * smoothstep(0.0, 0.3, t)) * sqrt(max(1.0 - t * t * t * t, 0.0)); }

vec4 grBlade(Blade b) {
  // cool in the core, warm at the tips; each blade its own green
  vec3 alb = mix(uDeep, uGrass, smoothstep(-0.1, 0.7, b.h)) * (0.72 + 0.56 * b.r.z) * gPatch;
  alb *= mix(vec3(1.10, 1.03, 0.80), vec3(0.90, 1.0, 0.95), b.r.x);
  alb = mix(alb, uGrass * vec3(1.25, 1.2, 0.75), smoothstep(0.75, 1.0, b.t) * 0.35);
  return vec4(grLit(b, alb * gTone, uGrass * vec3(1.0, 1.05, 0.5) * gTone, 0.05), 1.0);
}
vec3 grGround(vec3 pos, float open) {
  // seen from above, the tufts' crowns: a soft cushion, cooler in the hollows
  float p = grPuff(pos);
  return grSurf(mix(uDeep, uGrass, 0.25 + 0.6 * p) * gPatch, gPuffN, 0.72 + 0.2 * p) * gTone;
}

// which way the mower rolled the grass here: +1 / -1, alternating stripe by stripe
float stripeSign(vec3 p) {
  float s = sin(3.14159 * p.x / uStripeWidth);
  return s / sqrt(s * s + 0.006);
}

void main() {
  vec3 q = vObjPos * uScale + vec3(0.13, 0.27, 0.41);
  float freq = 8.0;
  grassInit(q, freq);
  float sgn = stripeSign(q);
  // the mower runs along the stripes
  vec3 mow = cross(gNo, vec3(1.0, 0.0, 0.0));
  mow /= max(length(mow), 0.2);
  vec2 mow2 = grFlat(mow);
  // blades rolled away from the eye show their broad faces (light); rolled toward it, tips and shadow (dark)
  vec2 par2 = grFlat(gPar);
  float away = sgn * dot(mow2, par2) / (0.35 + length(par2));
  gTone = clamp(1.0 + uStripe * 0.42 * (away + 0.25 * sgn), 0.45, 1.6);
  gPatch = 0.85 + 0.3 * vnoise(q * 1.4 + 2.0);
  float gust = sin(uTime * 1.7 + q.x * 3.0 + q.y * 2.0 + q.z * 4.0 + 3.0 * vnoise(q * 2.0 + uTime * 0.15));
  vec2 shear = mow2 * (0.6 * sgn) + gSplay * 0.6 + grFlat(vec3(0.7, 0.4, 0.5)) * (0.10 * gust * uWind);
  float cover;
  vec3 avg = grSurf(mix(uDeep, uGrass, 0.6) * gPatch * gTone, gNo, 0.8);
  vec3 col = grassField(q, freq, 1.3, 0.20, 0.2, shear, 1.0, avg, cover);

  // clippings: short pale pieces lying on top, any direction
  vec2 cu = vec2(dot(q, gEa), dot(q, gEb)) * 9.0;
  vec2 ci = floor(cu);
  vec3 cr = hash33(vec3(ci, 7.0 + gFace));
  vec3 cr2 = fract(cr.zxy * 7.13 + 0.31);
  float ca = 6.2832 * cr2.x;
  vec2 cd = vec2(cos(ca), sin(ca));
  vec2 cp = cu - ci - 0.3 - 0.4 * cr.xy;
  float along = dot(cp, cd), across = cp.x * cd.y - cp.y * cd.x;
  across += (cr2.y - 0.5) * along * along * 8.0;
  float cpx = gPx * 9.0;
  float clen = 0.10 + 0.12 * cr2.z;
  float cw = 0.035 * sqrt(max(1.0 - along * along / (clen * clen), 0.0));
  float cm = clamp(0.5 + (cw - abs(across)) / (cpx + 0.012), 0.0, 1.0);
  cm *= step(1.0 - 0.45 * uClippings, cr.z) * (1.0 - smoothstep(0.1, 0.3, cpx));
  vec3 clip = mix(vec3(0.55, 0.66, 0.30), vec3(0.72, 0.68, 0.40), cr2.y);
  col = mix(col, grSurf(clip, gPuffN, 1.0), cm * 0.9);

  col = grRim(col, mix(uGrass, vec3(0.85, 0.95, 0.6), 0.35), q, uFluff);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
