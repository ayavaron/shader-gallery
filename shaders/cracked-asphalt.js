import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cracked-asphalt',
  name: 'Cracked Asphalt',
  family: 'Heightened materials',
  tagline: 'Weathered road: pale stone aggregate standing proud of the tar, oily sheen, and heaved alligator-crack plates with black voids',
  concepts: ['parallax occlusion relief', 'self-shadow march toward the light', 'cavity AO from height', 'bent normals from the height gradient', 'box-projected object space', 'domed aggregate on hashed grids at two sizes', 'Voronoi alligator cracks in patches', 'wet tar specular and grazing sheen'],
  perf: 'Heavy-ish (about 3 ms in the check scene, flagged): ~25 height lookups per pixel, each a 4-cell Voronoi (inside crack patches) plus an aggregate grid; a second projection only in the blend band between box faces.',
  background: '#1f2226',
  floor: { uScale: 1.0, uDepth: 0.8, uCracks: 0.6, uOutlineWidth: 0 },
  params: {
    uScale: { type: 'float', value: 2.6, min: 0.8, max: 7, step: 0.05, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uAsphalt: { type: 'color', value: '#312c2b', label: 'Tar' },
    uStone: { type: 'color', value: '#6f655a', label: 'Aggregate' },
    uAgg: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Aggregate amount' },
    uCracks: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Alligator cracks' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Tar sheen' },
    uOutlineColor: { type: 'color', value: '#0c0d0f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform float uScale;
uniform float uDepth;

float gNdl = 1.0;  // geometric N.L, lets the shadow march skip unlit pixels
float gFW = 0.01; // uv footprint of one pixel, set in main (used to fade fine detail)

float hs21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hs22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vn2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hs21(i), hs21(i + vec2(1.0, 0.0)), u.x),
             mix(hs21(i + vec2(0.0, 1.0)), hs21(i + vec2(1.0, 1.0)), u.x), u.y);
}
// 1 for detail the pixel grid can resolve, fading to 0 as it turns to shimmer
float aaF(float freq) { return 1.0 - smoothstep(0.18, 0.5, gFW * freq); }

uniform vec3 uAsphalt;
uniform vec3 uStone;
uniform float uAgg;
uniform float uCracks;
uniform float uSheen;

const float RD = 0.18;
const float EPS = 0.012;

// stone on a hashed grid: x = dome height (0 = none), y = stone id, z = 0 at the rim .. 1 at the top
vec3 stoneAt(vec2 p, float sc, float dens, float seed) {
  vec2 q = p * sc, ci = floor(q), f = fract(q);
  vec3 o = vec3(0.0);
  if (hs21(ci + seed) < dens) {
    vec2 c = 0.30 + 0.40 * hs22(ci + seed + 1.7);
    float rad = 0.08 + 0.26 * pow(hs21(ci + seed + 2.9), 1.6);
    float d = length(f - c) / rad;
    float dome = sqrt(max(1.0 - d * d, 0.0));
    o = vec3(1.0 - smoothstep(0.88, 1.0, d), hs21(ci + seed + 5.1), dome);
  }
  return o;
}

struct VR { float e; float rid; };
VR vor(vec2 x) {
  vec2 n = floor(x), f = fract(x);
  vec2 sg = step(0.5, f) * 2.0 - 1.0;
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec2 g = vec2(float(i) * sg.x, float(j) * sg.y);
    vec2 r = g + 0.12 + 0.76 * hs22(n + g + 2.5) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = hs21(n + g + 0.5); }
    else d2 = min(d2, d);
  }
  VR v; v.e = sqrt(d2) - sqrt(d1); v.rid = id;
  return v;
}

float zone(vec2 p) { return smoothstep(0.65 - 0.2 * uCracks, 0.77 - 0.2 * uCracks, vn2(p * 0.55 + 3.0)); }

float H(vec2 p) {
  float h = 0.46 + 0.07 * (sin(p.x * 9.0 + sin(p.y * 7.0)) + sin(p.y * 11.0 - p.x * 5.0));
  vec3 s1 = stoneAt(p, 4.0, uAgg * 0.45, 4.4);
  h = mix(h, max(h, 0.60 + 0.30 * s1.z), s1.x);
  float z = zone(p);
  if (z > 0.01) {
    VR v = vor(p * 1.9);
    h += (v.rid - 0.5) * 0.30 * z;                                   // plates heave to different levels
    h -= (1.0 - smoothstep(0.0, 0.10, v.e)) * 0.85 * z;              // the crack itself
  }
  return clamp(h, 0.0, 1.0);
}

vec3 ALB(vec2 p, float h) {
  vec3 c = uAsphalt * (0.75 + 0.55 * vn2(p * 3.0) + 0.25 * (vn2(p * 12.0) - 0.5) * aaF(12.0));
  c = mix(c, c * vec3(1.9, 1.85, 1.8), 0.4 * smoothstep(0.55, 0.9, vn2(p * 1.3 + 5.0)));        // sun-bleached patches
  vec3 s1 = stoneAt(p, 4.0, uAgg * 0.45, 4.4);
  vec3 s2 = stoneAt(p + 0.31, 7.5, uAgg * 0.35, 9.1);
  vec3 sc1 = mix(uStone, mix(vec3(0.30, 0.28, 0.26), vec3(0.55, 0.45, 0.35), s1.y), 0.55) * (0.7 + 0.5 * s1.y);
  vec3 sc2 = mix(uStone, mix(vec3(0.22, 0.21, 0.20), vec3(0.42, 0.37, 0.31), s2.y), 0.6) * (0.7 + 0.5 * s2.y);
  c = mix(c, sc2 * mix(0.35, 1.0, s2.z), s2.x * aaF(7.5));
  c = mix(c, sc1 * mix(0.30, 1.0, smoothstep(0.0, 0.6, s1.z)), s1.x);                     // tar-coated rims
  float z = zone(p);
  c = mix(c, vec3(0.02), z * smoothstep(0.30, 0.1, h));                                    // black voids
  c = mix(c, c * 0.7, 1.0 - smoothstep(0.25, 0.5, h));
  return c;
}

vec3 SPEC(vec2 p, float h) {
  vec3 s1 = stoneAt(p, 4.0, uAgg * 0.45, 4.4);
  float stone = s1.x;
  // mask the strength, never the exponent: pow(0.0, 0.0) is undefined (NaN on many GPUs) in the cracks
  vec3 s = mix(vec3(0.55 * uSheen, 48.0, 0.30 * uSheen), vec3(0.14, 22.0, 0.04), stone);
  float m = smoothstep(0.12, 0.35, h);
  return vec3(s.x * m, s.y, s.z * m);
}
// ---- relief engine: per-axis parallax march, bent normal, cavity AO, self-shadow ----
struct Rel { vec3 alb; vec3 sp; vec3 n; float sh; float ao; };

Rel reliefAxis(int ax, float sgn, vec3 P, vec3 nO, vec3 Vo, vec3 Lo, float fw) {
  vec3 T, B, Nx;
  if (ax == 0) { T = vec3(0.0, 0.0, 1.0); B = vec3(0.0, 1.0, 0.0); Nx = vec3(1.0, 0.0, 0.0); }
  else if (ax == 1) { T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 0.0, 1.0); Nx = vec3(0.0, 1.0, 0.0); }
  else { T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 1.0, 0.0); Nx = vec3(0.0, 0.0, 1.0); }
  Nx *= sgn;
  vec2 uv = vec2(dot(P, T), dot(P, B)) * uScale;
  vec3 v = vec3(dot(Vo, T), dot(Vo, B), dot(Vo, Nx));
  vec3 l = vec3(dot(Lo, T), dot(Lo, B), dot(Lo, Nx));
  gFW = fw;
  float D = uDepth * RD;                       // relief depth in uv units

  // parallax occlusion march
  vec2 sh = v.xy / max(v.z, 0.3) * D;
  float dPrev = 0.0, sPrev = 1.0 - H(uv), dh = 1.0;
  float lod = smoothstep(0.004, 0.02, fw);                  // distant pixels: fewer steps
  float nsF = clamp(ceil(length(sh) / 0.05), 3.0, mix(10.0, 3.0, lod));   // fewer steps when the view is near-normal
  for (int i = 1; i <= 12; i++) {
    if (float(i) > nsF) break;
    float d = float(i) / nsF;
    float ss = 1.0 - H(uv - sh * d);
    if (ss <= d) {
      float a = (sPrev - dPrev) / max((sPrev - dPrev) + (d - ss), 1e-4);
      dh = mix(dPrev, d, clamp(a, 0.0, 1.0));
      break;
    }
    dPrev = d; sPrev = ss;
  }
  vec2 uvh = uv - sh * dh;
  float hc = H(uvh);

  // bent normal and cavity from the height neighbourhood
  float e = max(EPS, fw * 1.1);
  float hx1 = H(uvh + vec2(e, 0.0)), hx0 = H(uvh - vec2(e, 0.0));
  float hy1 = H(uvh + vec2(0.0, e)), hy0 = H(uvh - vec2(0.0, e));
  vec2 g = vec2(hx1 - hx0, hy1 - hy0) / (2.0 * e);
  float lap = (hx1 + hx0 + hy1 + hy0) * 0.25 - hc;
  vec3 nB = normalize(nO - (T * g.x + B * g.y) * D);
  float ao = mix(0.30, 1.0, smoothstep(0.0, 0.85, hc)) * (1.0 - clamp(lap * 2.6, 0.0, 0.6));

  // self-shadow: short march toward the light through the heightfield
  float shd = 1.0;
  if (l.z > 0.02 && hc < 0.985 && gNdl > -0.05 && lod < 0.8) {
    vec2 ls = l.xy / max(l.z, 0.3) * D;
    float occ = 0.0;
    float nkF = clamp(ceil(length(ls) * (1.0 - hc) / 0.05), 3.0, mix(5.0, 2.0, lod));
    for (int k = 1; k <= 6; k++) {
      if (float(k) > nkF || occ > 0.12) break;
      float t = float(k) / nkF;
      float hr = hc + (1.0 - hc) * t;
      occ = max(occ, (H(uvh + ls * (hr - hc)) - hr) * (1.0 - 0.55 * t));
    }
    shd = 1.0 - smoothstep(0.0, 0.11, occ);
  }

  Rel r;
  r.alb = ALB(uvh, hc);
  r.sp = SPEC(uvh, hc);
  r.n = nB;
  r.sh = shd;
  r.ao = ao;
  return r;
}

void main() {
  NPR s = nprSetup();
  mat3 inv = inverse(mat3(modelMatrix));
  vec3 Vo = normalize(inv * s.V);
  vec3 Lo = normalize(inv * s.L);
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;
  gNdl = s.ndl;
  float fw = length(fwidth(vObjPos)) * uScale * 0.7;

  // box projection: dominant axis, blended with the runner-up near the seams
  vec3 an = abs(nO);
  int i1 = (an.x >= an.y && an.x >= an.z) ? 0 : (an.y >= an.z ? 1 : 2);
  float m1 = an[i1];
  vec3 an2 = an; an2[i1] = -1.0;
  int i2 = (an2.x >= an2.y && an2.x >= an2.z) ? 0 : (an2.y >= an2.z ? 1 : 2);
  float m2 = an2[i2];
  Rel r = reliefAxis(i1, nO[i1] >= 0.0 ? 1.0 : -1.0, vObjPos, nO, Vo, Lo, fw);
  float w2 = 0.5 * (1.0 - smoothstep(0.0, 0.16, m1 - m2));
  if (w2 > 0.003) {
    Rel q = reliefAxis(i2, nO[i2] >= 0.0 ? 1.0 : -1.0, vObjPos, nO, Vo, Lo, fw);
    r.alb = mix(r.alb, q.alb, w2); r.sp = mix(r.sp, q.sp, w2); r.n = normalize(mix(r.n, q.n, w2));
    r.sh = mix(r.sh, q.sh, w2); r.ao = mix(r.ao, q.ao, w2);
  }

  // lighting
  vec3 nW = normalize(transpose(inv) * r.n);
  float ndl = dot(nW, s.L);
  float geo = smoothstep(-0.10, 0.30, s.ndl);               // geometric terminator
  float wrapD = clamp((ndl + 0.30) / 1.30, 0.0, 1.0);        // wrap light
  float lit = wrapD * geo * mix(1.0, r.sh, 0.96);
  vec3 amb = mix(vec3(0.20, 0.19, 0.21), vec3(0.40, 0.43, 0.50), nW.y * 0.5 + 0.5);
  vec3 col = r.alb * (amb * r.ao + uLightColor * 1.05 * lit * (0.45 + 0.55 * r.ao));

  float ndh = max(dot(nW, s.H), 0.0);
  float ndv = clamp(dot(nW, s.V), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 3.0);
  float back = pow(clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  float spec = r.sp.x * pow(ndh, r.sp.y) * geo * mix(0.15, 1.0, r.sh) * r.ao;
  spec += r.sp.z * rim * (0.4 + 0.6 * wrapD) * r.ao;           // grazing sheen
  col += uLightColor * spec;
  col += r.alb * vec3(0.30, 0.33, 0.40) * rim * (0.30 + 0.9 * back) * r.ao;  // rim light, stronger back-lit
  col += r.alb * uLightColor * 0.22 * rim * wrapD * r.ao;

  col = 1.0 - exp(-col * 1.3);   // soft shoulder: highlights never clip
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}

`,
};
