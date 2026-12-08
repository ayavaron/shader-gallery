import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'knitwear',
  name: 'Knitwear',
  family: 'Materials & craft',
  tagline: 'Chunky stockinette wool in two-colour stripes: plied V-stitches, deep gaps between rows and a fuzzy lit halo',
  concepts: ['triplanar V-stitch capsule fields', 'derivative bump from stitch height', 'stitch-gap ambient occlusion', 'ply twist stripes', 'fibre fuzz rim'],
  perf: 'Moderate: 12 capsule distances plus a few noise reads per pixel.',
  background: '#d9d2c4',
  floor: { uSize: 3.5, uBand: 0, uFuzz: 0.3, uYarn: '#c8a98a' },
  params: {
    uYarn: { type: 'color', value: '#e9dcc3', label: 'Yarn A' },
    uYarn2: { type: 'color', value: '#b8482f', label: 'Yarn B' },
    uSize: { type: 'float', value: 6.5, min: 3, max: 24, step: 0.1, label: 'Stitches per unit' },
    uBand: { type: 'float', value: 1.6, min: 0, max: 5, step: 0.05, label: 'Stripes per unit' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Stitch depth' },
    uFuzz: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Fuzz' },
    uOutlineColor: { type: 'color', value: '#a98a6e', label: 'Fuzz halo' },
    uOutlineWidth: { type: 'float', value: 2.2, min: 0, max: 6, step: 0.1, label: 'Halo (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uYarn;
uniform vec3 uYarn2;
uniform float uSize;
uniform float uBand;
uniform float uDepth;
uniform float uFuzz;

const float TAU = 6.2831853;

vec3 bumpN(vec3 N, float h) {
  vec3 dpdx = dFdx(vWorldPos), dpdy = dFdy(vWorldPos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - grad);
}

// one leg of a V: height of a plied rounded cylinder; ply = twist stripes, 0..1
float leg(vec2 l, vec2 a, vec2 b, out float ply) {
  vec2 pa = l - a, ba = b - a;
  float len2 = dot(ba, ba);
  float t = clamp(dot(pa, ba) / len2, 0.0, 1.0);
  vec2 bn = ba * inversesqrt(len2);
  float r = 0.22 * (0.86 + 0.24 * sin(t * 3.14159));
  float n = length(pa - ba * t) / r;
  float sp = (pa.x * bn.y - pa.y * bn.x) / r;
  ply = 0.5 + 0.5 * sin((t * 4.5 + sp * 0.35) * TAU);
  return sqrt(max(0.0, 1.0 - n * n));
}

// stockinette: columns of V's, one row overlapping the next. returns height; ply and per-stitch tone out.
float stitch(vec2 uv, out float ply, out float tone) {
  vec2 g = uv * vec2(1.0, 1.25);
  vec2 c = floor(g), f = fract(g);
  vec2 l = vec2(f.x, f.y * 0.8);
  float p1, p2, p3, p4;
  float h0 = max(leg(l, vec2(0.5, 0.0), vec2(0.14, 0.8), p1), leg(l, vec2(0.5, 0.0), vec2(0.86, 0.8), p2));
  vec2 l2 = l + vec2(0.0, 0.8);
  float h1 = max(leg(l2, vec2(0.5, 0.0), vec2(0.14, 0.8), p3), leg(l2, vec2(0.5, 0.0), vec2(0.86, 0.8), p4));
  float a0 = (leg(l, vec2(0.5, 0.0), vec2(0.14, 0.8), p1) > leg(l, vec2(0.5, 0.0), vec2(0.86, 0.8), p2)) ? p1 : p2;
  float a1 = (h1 > 0.0 && leg(l2, vec2(0.5, 0.0), vec2(0.14, 0.8), p3) > leg(l2, vec2(0.5, 0.0), vec2(0.86, 0.8), p4)) ? p3 : p4;
  bool lower = h1 * 0.93 > h0;
  ply = lower ? a1 : a0;
  tone = hash13(vec3(c.x, c.y - (lower ? 1.0 : 0.0), 2.0));
  return max(h0, h1 * 0.93);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // triplanar blend of the three stitch fields
  vec3 w = pow(abs(normalize(vObjNormal)), vec3(5.0));
  w /= (w.x + w.y + w.z);
  vec2 uvx = vec2(p.z, p.y) * uSize;
  vec2 uvy = vec2(p.x, p.z) * uSize;
  vec2 uvz = vec2(p.x, p.y) * uSize;
  float plx, tnx, ply_, tny, plz, tnz;
  float hx = w.x > 0.01 ? stitch(uvx, plx, tnx) : 0.0;
  float hy = w.y > 0.01 ? stitch(uvy, ply_, tny) : 0.0;
  float hz = w.z > 0.01 ? stitch(uvz, plz, tnz) : 0.0;
  float hgt = hx * w.x + hy * w.y + hz * w.z;
  float ply = (hx > 0.0 ? plx : 0.0) * w.x + ply_ * w.y + plz * w.z;
  float tone = tnx * w.x + tny * w.y + tnz * w.z;

  vec3 N = bumpN(s.N, hgt * 0.42 / uSize * uDepth);
  float ndl = dot(N, s.L);

  // two-colour stripes, anti-aliased
  float bv = p.y * uBand;
  float bw = fwidth(bv) * 1.2 + 0.02;
  float band = smoothstep(0.5 - bw, 0.5 + bw, abs(fract(bv) - 0.5) * 2.0 - 0.0) ;
  band = (uBand > 0.0) ? smoothstep(0.35 - bw, 0.35 + bw, abs(fract(bv) - 0.5)) : 0.0;
  vec3 yarn = mix(uYarn, uYarn2, band);
  yarn *= 0.86 + 0.28 * tone;
  yarn *= 0.84 + 0.3 * ply;

  // gaps between legs are dark, crowns bright
  float ao = 0.16 + 0.84 * pow(clamp(hgt, 0.0, 1.0), 0.65);
  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
  float lit = 0.22 + 0.9 * wrap * wrap;
  vec3 col = yarn * ao * lit * uLightColor;

  // fibres: stray hairs catch the light, strongest toward the rim
  float hair = vnoise(p * 180.0) * vnoise(p * 70.0 + 3.0);
  float rim = pow(1.0 - s.ndv, 2.2);
  col += yarn * hair * (0.35 + 1.1 * rim) * uFuzz * (0.4 + 0.6 * max(s.ndl, 0.0)) * uLightColor;
  vec3 fuzzCol = yarn * (0.55 + 0.7 * clamp(s.ndl * 0.6 + 0.5, 0.0, 1.0)) * uLightColor;
  col = mix(col, fuzzCol, clamp(rim * uFuzz * 0.7, 0.0, 0.85));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
