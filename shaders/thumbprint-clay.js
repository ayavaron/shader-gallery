import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'thumbprint-clay',
  name: 'Thumbprint Clay',
  family: 'Stop motion',
  tagline: 'Plasticine re-sculpted every frame: thumbprints, tool smears and lint that hop on twos',
  concepts: ['stepped time (12 fps boil)', 'derivative bump from a procedural height', 'fingerprint whorl dents', 'two-clay marbling', 'waxy wrap lighting with soft sheen', 'embedded lint fibres'],
  perf: 'Moderate: two print cells, two fbm, a few value-noise lookups and a derivative bump.',
  background: '#27323b',
  floor: { uClay: '#56707a', uClay2: '#4c6670', uPrints: 0.35, uSmear: 0.5, uBoil: 0.0, uLint: 0.3, uSheen: 0.5 },
  params: {
    uClay: { type: 'color', value: '#e8662f', label: 'Clay' },
    uClay2: { type: 'color', value: '#f3b23c', label: 'Marbled clay' },
    uShadow: { type: 'color', value: '#5b2f52', label: 'Shadow tint' },
    uMarble: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Marbling' },
    uPrints: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Thumbprints' },
    uSmear: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Tool smears' },
    uBoil: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Re-sculpt boil' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Waxy sheen' },
    uLint: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Lint' },
    uFps: { type: 'float', value: 12, min: 2, max: 24, step: 1, label: 'Frames per second' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uClay;
uniform vec3 uClay2;
uniform vec3 uShadow;
uniform float uMarble;
uniform float uPrints;
uniform float uSmear;
uniform float uBoil;
uniform float uSheen;
uniform float uLint;
uniform float uFps;

vec3 bumpNormal(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * N - g);
}

// one thumbprint per grid cell: an oval dent with a raised lip and whorl ridges.
// returns height; dent = how deep inside a print we are (0..1)
float thumbprint(vec3 p, float S, float seed, float fr, out float dent) {
  vec3 q = p * S + seed;
  vec3 c = floor(q);
  vec3 h = hash33(c + seed);
  // each print is pressed again every third frame, staggered per print
  float ep = mod(floor((fr + h.x * 9.0) / 3.0), 61.0);
  vec3 j = hash33(c + ep * 0.37 + 0.11) - 0.5;
  vec3 ctr = c + 0.5 + (h - 0.5) * 0.16 + j * 0.10 * uBoil;
  vec3 a = normalize(hash33(c + 4.7) - 0.5 + j * 0.25 * uBoil);
  vec3 rel = q - ctr;
  float al = dot(rel, a);
  float d = length(rel - a * al * 0.32);
  float on = step(0.3, h.y);
  float body = 1.0 - smoothstep(0.08, 0.40, d);
  float lip = smoothstep(0.26, 0.38, d) * (1.0 - smoothstep(0.38, 0.47, d));
  float ph = (d + 0.045 * vnoise(q * 4.0) + al * al * 0.25) * 58.0;
  float fade = 1.0 - smoothstep(0.6, 2.2, fwidth(ph));
  float ridge = sin(ph) * fade * (1.0 - smoothstep(0.30, 0.40, d));
  dent = body * on;
  return on * (-0.050 * body + 0.012 * lip + 0.0040 * ridge) / S * 1.8;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float fr = floor(uTime * uFps);
  vec3 fo = hash33(vec3(mod(fr, 97.0), 2.0, 5.0)) - 0.5;      // this frame's nudge
  vec3 fo3 = hash33(vec3(mod(floor(fr / 3.0), 89.0), 7.0, 1.0)) - 0.5;

  // lumpy hand-modelled body, re-squeezed a little every frame
  float lump = fbm(p * 2.1 + fo * 0.22 * uBoil);
  float h = lump * 0.030;

  float dentA, dentB;
  float pr = thumbprint(p, 1.7, 0.31, fr, dentA) + thumbprint(p, 2.6, 0.77, fr + 1.0, dentB);
  h += pr * uPrints;
  float dent = max(dentA, dentB) * min(uPrints, 1.0);

  // tool smears: patches of parallel scrape grooves, the patches move when the tool comes back
  float sm = smoothstep(0.50, 0.66, vnoise(p * 1.25 + 2.3 + fo3 * 0.5 * uBoil)) * (1.0 - dent);
  vec3 sp = vec3(dot(p, vec3(0.80, 0.36, 0.48)), dot(p, vec3(-0.48, 0.86, 0.16)), dot(p, vec3(-0.36, -0.36, 0.86)));
  float gph = sp.y * 34.0 + vnoise(sp * vec3(2.0, 6.0, 2.0)) * 5.0;
  float gfade = 1.0 - smoothstep(0.5, 1.6, fwidth(gph));
  float groove = (vnoise(vec3(sp.x * 1.5, gph, sp.z * 1.5)) - 0.5) * gfade;
  h += groove * sm * 0.010 * uSmear;

  vec3 N = bumpNormal(s.N, h);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);
  float ndv = clamp(dot(N, s.V), 0.0, 1.0);

  // two clays kneaded together but not quite mixed
  float mar = fbm(vec3(p.x * 1.3, p.y * 3.6, p.z * 1.3) + lump * 1.6);
  mar = smoothstep(0.42, 0.56, mar) * uMarble;
  vec3 base = mix(uClay, uClay2, mar);
  base *= 1.0 - 0.22 * dent;                          // grime and shade in the dents
  base *= 1.0 + 0.10 * sm * uSmear * (groove + 0.2);  // smears are burnished
  base *= 0.90 + 0.22 * lump;

  // lint and dust pressed into the surface
  vec3 lq = p * 13.0;
  vec3 lc = floor(lq);
  vec3 lh = hash33(lc + 1.3);
  vec3 la = normalize(hash33(lc + 6.1) - 0.5);
  vec3 lr = lq - lc - 0.5 - (lh - 0.5) * 0.4;
  float lal = clamp(dot(lr, la), -0.32, 0.32);
  float ld = length(lr - la * lal + 0.05 * sin(lal * 14.0 + lh.x * 6.0));
  float lw = fwidth(ld) + 0.001;
  float lint = (1.0 - smoothstep(0.030, 0.030 + lw, ld)) * step(0.88, lh.z) * clamp(uLint, 0.0, 1.0)
             * (1.0 - smoothstep(0.25, 0.6, lw));
  base = mix(base, lh.x > 0.5 ? vec3(0.85, 0.83, 0.78) : vec3(0.05, 0.045, 0.06), lint * 0.75);
  float dust = smoothstep(0.80, 0.92, vnoise(p * 48.0)) * (1.0 - smoothstep(0.4, 1.2, length(fwidth(p * 48.0))));
  base = mix(base, vec3(0.8, 0.78, 0.72), dust * 0.18 * min(uLint, 2.0));

  // waxy lighting: wrapped diffuse, warm bleed at the terminator, broad soft highlight
  float flick = 1.0 + 0.05 * fo.x;
  float lit = smoothstep(-0.45, 0.95, ndl);
  vec3 col = base * mix(uShadow * 1.15, uLightColor * flick, lit);
  col += base * vec3(1.0, 0.45, 0.25) * pow(1.0 - abs(ndl), 3.0) * 0.16;
  float gloss = (1.0 - 0.6 * lint) * uSheen * smoothstep(-0.1, 0.3, ndl);
  col += uLightColor * (pow(ndh, 22.0) * 0.16 + pow(ndh, 90.0) * 0.14) * gloss;
  col += mix(base, vec3(1.0), 0.5) * pow(1.0 - ndv, 4.0) * 0.14 * uSheen * (0.4 + 0.6 * lit);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
