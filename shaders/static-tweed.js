import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'static-tweed',
  name: 'Static Tweed',
  family: 'Couture fabrics',
  tagline: 'Chunky bouclé tweed spun from TV static: every knobbly loop is a tiny screen of flickering snow, trimmed with a colour-bar selvedge',
  concepts: ['cellular bouclé loops (8-neighbour Worley, ring-shaped height)', 'multi-colour yarn palette on a broad check', 'thick slub layer', 'per-frame hashed static with pixel-sized adaptive grain', 'derivative bump with gap occlusion', 'self-lit screen glow', 'woven colour-bar trim'],
  perf: 'Moderate: two 8-cell lookups, about four more hashes and one value-noise per pixel.',
  background: '#17181d',
  floor: { uPaper: '#9a968f', uHem: 7.4, uHemWidth: 0.1, uBoucle: 0.6, uScale: 7.0, uSnow: 0.5, uAccent: '#8a3552', uAccent2: '#2a6f70' },
  params: {
    uInk: { type: 'color', value: '#15161c', label: 'Dark yarn' },
    uPaper: { type: 'color', value: '#efebe3', label: 'Light yarn' },
    uAccent: { type: 'color', value: '#ff4f8b', label: 'Colour yarn A' },
    uAccent2: { type: 'color', value: '#2ec7c4', label: 'Colour yarn B' },
    uScale: { type: 'float', value: 11.0, min: 3, max: 30, step: 0.5, label: 'Loops per unit' },
    uBoucle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Loop relief' },
    uStatic: { type: 'float', value: 14.0, min: 0, max: 30, step: 0.5, label: 'Static frames per second' },
    uSnow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Static strength' },
    uHem: { type: 'float', value: -0.5, min: -9, max: 9, step: 0.01, label: 'Selvedge height' },
    uHemWidth: { type: 'float', value: 0.04, min: 0, max: 0.5, step: 0.005, label: 'Selvedge width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uInk;
uniform vec3 uPaper;
uniform vec3 uAccent;
uniform vec3 uAccent2;
uniform float uScale;
uniform float uBoucle;
uniform float uStatic;
uniform float uSnow;
uniform float uHem;
uniform float uHemWidth;

vec3 bumpN(vec3 N, float h) {
  vec3 dpdx = dFdx(vWorldPos), dpdy = dFdy(vWorldPos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - grad);
}

// nearest two of the 8 surrounding jittered points: x = F1, y = F2
vec2 nubs(vec3 q, out vec3 id) {
  vec3 base = floor(q - 0.5);
  float d1 = 9.0, d2 = 9.0;
  id = base;
  for (int k = 0; k < 8; k++) {
    vec3 c = base + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 r = c + 0.5 + (hash33(c) - 0.5) * 0.7 - q;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = c; } else if (d < d2) { d2 = d; }
  }
  return sqrt(vec2(d1, d2));
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // boucle: every cell is one curled loop of yarn
  vec3 id;
  vec2 F = nubs(p * uScale * vec3(1.0, 1.5, 1.0), id);
  float r = F.x / 0.62;
  float gap = smoothstep(0.0, 0.22, F.y - F.x);
  float coil = 0.5 + 0.5 * sin(r * 10.0 + (vnoise(p * uScale * 2.5) - 0.5) * 5.0);          // the yarn curls round on itself
  float cl = 1.0 - smoothstep(0.2, 0.5, length(fwidth(p * uScale)) * 1.6);
  coil = mix(0.6, coil, cl);
  float loop = smoothstep(1.05, 0.6, r) * (0.5 + 0.5 * smoothstep(0.0, 0.5, r)) * gap * (0.62 + 0.38 * coil);
  vec3 hid = hash33(id + 1.7);

  // slubs: the odd thick stretch of yarn lying across the weave
  vec3 sid;
  vec2 S = nubs(p * uScale * vec3(0.2, 0.75, 0.2) + 4.3, sid);
  float sh = hash13(sid + 2.9);
  float slub = smoothstep(0.34, 0.24, S.x) * step(0.62, sh);

  // yarn colours on a broad two-tone check
  vec3 cc = floor(p * uScale / 3.5 + 0.25);
  float par = mod(cc.x + cc.y + cc.z, 2.0);
  float pd = mix(0.12, 0.84, par);
  vec3 yc = hid.x < pd ? uInk : uPaper;
  yc = mix(yc, mix(uInk, uPaper, 0.45), step(0.8, hid.y));
  yc = mix(yc, uAccent, step(0.93, hid.z));
  yc = mix(yc, uAccent2, step(hid.z, 0.06));
  vec3 sc = sh > 0.8 ? uAccent : (sh > 0.67 ? uAccent2 : uPaper);
  yc = mix(yc, sc, slub);
  float height = mix(loop, 1.0, slub * 0.8) * uBoucle;
  vec3 tvId = mix(id, sid + 40.0, step(0.5, slub));

  // static: grains about two pixels wide whatever the distance, a new frame every tick
  float frame = mod(floor(uTime * uStatic), 61.0);
  float px = length(fwidth(p));
  float gs = clamp(exp2(floor(log2(0.5 / max(px, 1e-5)))), 12.0, 512.0);
  vec3 gc = floor(p * gs);
  float n = hash13(gc + frame * vec3(0.37, 0.71, 0.53));
  vec3 chroma = hash33(gc + frame * vec3(0.53, 0.37, 0.71)) - 0.5;
  float tv = hash13(tvId + frame * 0.37);                               // each loop is its own little screen
  float roll = fract(p.y * 0.55 + uTime * 0.11);
  float bar = smoothstep(0.0, 0.1, roll) * smoothstep(0.28, 0.1, roll);
  float sig = mix(0.5, n, clamp(uSnow, 0.0, 1.0)) * (0.55 + 0.9 * mix(0.5, tv, clamp(uSnow, 0.0, 1.0))) + bar * 0.2 * uSnow;
  vec3 yarn = yc * (0.3 + 1.35 * sig) * (0.8 + 0.2 * coil);
  yarn += vec3(0.85, 0.9, 1.0) * pow(sig, 3.0) * 0.55 * uSnow;           // white snow, even on the dark yarns
  yarn += chroma * 0.3 * sig * uSnow;

  // selvedge: a thin woven trim of colour bars
  float hb = abs(p.y - uHem);
  float ha = fwidth(p.y) * 1.2 + 1e-4;
  float band = (1.0 - smoothstep(uHemWidth - ha, uHemWidth + ha, hb)) * step(1e-4, uHemWidth);
  float rule = smoothstep(uHemWidth * 0.7 - ha, uHemWidth * 0.7 + ha, hb);
  float along = atan(p.z, p.x) / 6.2831853 * 28.0 + p.x * 1.6;
  float b1 = 6.0 - mod(floor(along), 7.0);                              // 6 white ... 0 blue, the classic order
  vec3 bar3 = vec3(step(0.5, mod(floor(b1 / 2.0), 2.0)), step(3.5, b1), mod(b1, 2.0));
  bar3 = srgbToLinear(bar3 * 0.75 + 0.04);
  float tw = dot(p, vec3(1.0, 1.0, 1.0)) * 240.0;
  float twl = 1.0 - smoothstep(1.0, 2.5, fwidth(tw));
  vec3 hem = mix(bar3 * (0.8 + 0.2 * sin(tw) * twl), uInk * 0.6, rule);
  yarn = mix(yarn, hem, band);
  height = mix(height, 0.75, band);
  float glow = 1.0 - band;

  // wool shading: deep gaps between loops, wrap diffuse, and the screens' own glow in shadow
  vec3 N = bumpN(s.N, height * 0.42 / uScale);
  float ao = mix(1.0, 0.18 + 0.82 * pow(clamp(height / max(uBoucle, 0.01), 0.0, 1.0), 0.7), clamp(uBoucle, 0.0, 1.0));
  ao = mix(ao, 1.0, band);
  float wrap = clamp(dot(N, s.L) * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = yarn * ao * (0.22 + 0.8 * wrap * wrap) * uLightColor;
  col += yarn * ao * 0.3 * glow * uSnow;
  float rim = pow(1.0 - s.ndv, 2.5);
  col += yarn * rim * 0.25 * (0.4 + 0.6 * wrap) * uLightColor;
  col = col / (1.0 + 0.3 * max(col - 0.8, 0.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
