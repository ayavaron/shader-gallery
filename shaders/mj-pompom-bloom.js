import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mj-pompom-bloom',
  name: 'Pom-Pom Bloom',
  family: 'Early Midjourney',
  tagline: 'Dark ornamented cloth crowded with fuzzy puffs of coral, peach, magenta, acid green, lilac and orange: some crisp and fibrous, some a smeared blur for no reason, all of it upscaled from an over-compressed source with blocks, ringing and banding',
  concepts: ['two layers of jittered 3D cells cut into overlapping fibrous puffs', 'core-to-rim colour grading from a six-colour palette', 'per-bloom focus: crisp fibres or featureless smear', 'chroma re-evaluated at macroblock centres (derivative extrapolation), luma per pixel', 'codec damage: block level offsets, DCT-basis mosquito noise in blocks that straddle an edge, ringing, gamma-space banding', 'dark cloth with filigree isolines and spray speckle'],
  perf: 'Heavier: three cell searches (24 hashes) and about nine value-noise per pixel.',
  background: '#2f8f8a',
  floor: { uCover: 0.0, uInk: '#0a2227', uSpray: '#1c6468', uFuzz: 0.5 },
  params: {
    uInk: { type: 'color', value: '#061216', label: 'Cloth dark' },
    uSpray: { type: 'color', value: '#1d757b', label: 'Cloth teal' },
    uBloomA: { type: 'color', value: '#ff5a44', label: 'Coral (peach, orange follow)' },
    uBloomB: { type: 'color', value: '#f23ec0', label: 'Magenta (lilac follows)' },
    uBloomC: { type: 'color', value: '#c8ef2e', label: 'Acid green' },
    uDensity: { type: 'float', value: 1.55, min: 0.6, max: 5, step: 0.05, label: 'Bloom density' },
    uCover: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Bloom cover' },
    uFuzz: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.05, label: 'Fuzz' },
    uMush: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Blurred blooms' },
    uCrush: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.05, label: 'Compression' },
    uOutlineColor: { type: 'color', value: '#050b0e', label: 'Ink line' },
    uOutlineWidth: { type: 'float', value: 1.4, min: 0, max: 4, step: 0.1, label: 'Ink line (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uInk;
uniform vec3 uSpray;
uniform vec3 uBloomA;
uniform vec3 uBloomB;
uniform vec3 uBloomC;
uniform float uDensity;
uniform float uCover;
uniform float uFuzz;
uniform float uMush;
uniform float uCrush;

// six colours from three: coral, acid green, magenta, peach, lilac, orange. h is 0..1.
// (No fract() on h: fract of a hash that came out of the cell loop folds to 0 on some drivers.)
vec3 mjPal(float h) {
  float t = h * 6.0;
  vec3 c = uBloomA;
  c = mix(c, uBloomC, step(1.0, t));
  c = mix(c, uBloomB, step(2.0, t));
  c = mix(c, mix(uBloomA, vec3(1.0, 0.78, 0.55), 0.6), step(3.0, t));
  c = mix(c, mix(uBloomB, vec3(0.42, 0.36, 1.0), 0.6), step(4.0, t));
  c = mix(c, mix(uBloomA, vec3(1.0, 0.5, 0.0), 0.65), step(5.0, t));
  return c;
}

struct MjBloom { float r; vec3 d; vec3 h; };

// nearest puff among eight jittered cells: normalised radius, direction from its centre, its hash
MjBloom mjNearest(vec3 q, float cover, float seed) {
  vec3 b = floor(q - 0.5);
  float best = 9.0;
  vec3 d = vec3(0.0, 1.0, 0.0);
  vec3 hh = vec3(0.0);
  for (int k = 0; k <= 1; k++)
  for (int j = 0; j <= 1; j++)
  for (int i = 0; i <= 1; i++) {
    vec3 g = b + vec3(float(i), float(j), float(k));
    vec3 h = hash33(g + seed);
    vec3 c = g + 0.5 + (h - 0.5) * 0.5;
    // several sizes, big enough to crowd their neighbours; each one breathes
    float rad = (0.3 + 0.4 * h.y * h.y) * (1.0 + 0.06 * sin(uTime * 0.9 + h.z * 6.283));
    vec3 dv = q - c;
    float dl = length(dv);
    float r = dl / rad + step(cover, h.x) * 20.0;   // cells above the cover threshold stay empty
    float w = step(r, best);
    best = mix(best, r, w);
    d = mix(d, dv / max(dl, 1e-4), w);
    hh = mix(hh, h, w);
  }
  return MjBloom(best, d, hh);
}

// hot pale core, the bloom's own colour, then a deeper rim leaning toward the next colour
vec3 mjBloomCol(MjBloom b, float t) {
  vec3 cA = mjPal(b.h.z);
  float h2 = b.h.z + 0.1667;
  h2 -= step(1.0, h2);
  vec3 cB = mjPal(h2);
  vec3 c = mix(mix(cA, vec3(1.0, 0.97, 0.86), 0.7), cA, smoothstep(0.0, 0.5, t));
  return mix(c, cA * cA * 0.75 + cB * 0.3, smoothstep(0.5, 1.0, t));
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec2 px = screenPx();
  // codec block in CSS px: 16 at 1080p, as if a small picture had been blown up
  float blockPx = max(6.0, floor(uResolution.y / uDpr / 64.0));
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);

  // cloth: a smooth dark teal gradient (so it can band), sprayed and embroidered with nothing in particular
  float soft = smoothstep(0.42, 0.56, vnoise(p * 1.7 + 6.0));          // 1 = this patch of cloth is in focus
  float spray = vnoise(p * 2.1 + 1.7);
  vec3 body = mix(uInk, uSpray, (0.12 + 0.6 * wrap * wrap) * (0.55 + 0.75 * spray));
  body += uSpray * smoothstep(0.72, 0.88, vnoise(p * 70.0)) * 0.6 * soft;
  float ov = vnoise(p * 4.5 + 3.0) * 6.0;
  float oa = fwidth(ov) + 1e-4;
  float ol = 0.5 - abs(fract(ov) - 0.5);
  float orn = (1.0 - smoothstep(0.05, 0.05 + oa * 1.2, ol)) * (1.0 - smoothstep(0.4, 0.9, oa));
  float band = step(0.5, fract(floor(ov) * 0.5));
  vec3 ornCol = mix(uSpray * 1.5 + vec3(0.2, 0.16, 0.04), uInk * 0.3, band) * (0.35 + 0.8 * wrap);
  body = mix(body, ornCol, orn * (0.25 + 0.6 * soft) * (0.3 + 0.7 * min(uCover * 2.0, 1.0)));
  body *= mix(vec3(1.0), uLightColor, 0.5);

  // big puffs at full resolution
  MjBloom nb = mjNearest(p * uDensity, uCover, 11.0);
  // every bloom is either crisp or a smear; nothing decides which
  float crisp = step(nb.h.x, uCover * (1.0 - uMush * 0.75));
  float fur = vnoise(nb.d * 9.0 + nb.h * 20.0);
  float fur2 = vnoise(nb.d * 25.0 + nb.h * 9.0);
  float rr = nb.r + ((fur - 0.5) * 0.5 + (fur2 - 0.5) * 0.28) * uFuzz * crisp;
  float m = 1.0 - smoothstep(mix(0.5, 0.86, crisp), mix(1.3, 1.0, crisp), rr);
  vec3 bc = mjBloomCol(nb, nb.r + (fur - 0.5) * 0.4 * crisp);
  bc *= mix(0.95, 0.5 + 1.0 * fur2, crisp);          // fibre streaks, only where it is in focus
  bc *= 0.5 + 0.65 * wrap;
  vec3 colP = body + mjPal(nb.h.z) * exp(-max(nb.r - 0.9, 0.0) * 4.0) * 0.16 * (1.0 - m);
  colP = mix(colP, bc, m);

  // small puffs crowding over the big ones
  MjBloom ns = mjNearest(p * uDensity * 2.3 + 7.7, uCover * 0.55, 23.0);
  float crispS = step(ns.h.x, uCover * 0.55 * (1.0 - uMush * 0.75));
  float furS = vnoise(ns.d * 11.0 + ns.h * 14.0);
  float rrS = ns.r + (furS - 0.5) * 0.6 * uFuzz * crispS;
  float mS = 1.0 - smoothstep(mix(0.5, 0.84, crispS), mix(1.3, 1.0, crispS), rrS);
  vec3 bcS = mjBloomCol(ns, ns.r) * mix(0.95, 0.55 + 0.9 * furS, crispS) * (0.5 + 0.65 * wrap);
  // a thin dark gap where a small puff sits on a big one
  colP = mix(colP, colP * 0.35, (1.0 - smoothstep(1.0, 1.25, rrS)) * (1.0 - mS) * crispS * 0.7);
  colP = mix(colP, bcS, mS);

  // the big puffs again at the centre of a chroma macroblock: 4:2:0, and then some
  vec2 cb = (floor(px / (2.0 * blockPx)) + 0.5) * 2.0 * blockPx;
  vec2 off = (cb - px) * uDpr;
  vec3 pC = p + clamp(dFdx(p) * off.x + dFdy(p) * off.y, -0.15, 0.15);
  MjBloom nc = mjNearest(pC * uDensity, uCover, 11.0);
  float mC = 1.0 - smoothstep(0.7, 1.1, nc.r);
  vec3 colC = mix(body, mjBloomCol(nc, nc.r) * (0.5 + 0.65 * wrap), mC);
  colC = mix(colC, bcS, mS);

  // codec: luma per pixel, chroma per macroblock, then the damage
  float crush = clamp(uCrush, 0.0, 1.5);
  float Y = luma(colP);
  vec3 chroma = mix(colP / max(Y, 0.03), colC / max(luma(colC), 0.03), min(crush, 1.0) * 0.85);
  vec2 bq = px / blockPx;
  vec3 bk = hash33(vec3(floor(bq), 7.0));
  vec2 bf = fract(bq);
  // blocks whose macroblock straddles a bloom edge
  float straddle = smoothstep(0.5, 0.85, nc.r) * (1.0 - smoothstep(1.15, 1.7, nc.r));
  float nearEdge = max(straddle, exp(-abs(rr - 0.95) * 5.0) * step(nb.r, 2.0));
  // ringing: ripples running off every hard edge, both ways
  Y += cos((rr - 0.95) * 30.0) * exp(-abs(rr - 0.95) * 5.5) * step(nb.r, 2.0) * 0.1 * crush * (0.4 + Y);
  // mosquito noise: one stray DCT basis per block
  float basis = cos(3.14159 * bf.x * (1.0 + floor(bk.x * 4.0))) * cos(3.14159 * bf.y * (1.0 + floor(bk.y * 4.0)));
  Y += basis * (0.012 + 0.13 * nearEdge) * crush * (0.35 + Y);
  // every block lands on a slightly wrong level
  Y += (bk.z - 0.5) * (0.035 + 0.07 * nearEdge) * crush;
  // banding: too few levels for the smooth cloth gradient
  float Yg = sqrt(max(Y, 0.0));
  float lv = mix(48.0, 11.0, min(crush, 1.0));
  Yg = mix(Yg, floor(Yg * lv + 0.5) / lv, min(crush * 1.2, 1.0));
  Y = Yg * Yg;
  vec3 col = mix(colP, min(chroma * Y, vec3(1.3)), min(crush * 2.0, 1.0));

  col *= 1.0 + 0.08 * (vnoise(vec3(px * 0.9, uTime * 1.1)) - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
