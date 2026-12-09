import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cinder-block',
  name: 'Cinder Block',
  family: 'Heightened materials',
  tagline: 'Concrete masonry units in running bond: pitted porous faces, chunky speckle and deep raked joints',
  concepts: ['parallax occlusion relief', 'self-shadow march toward the light', 'cavity AO from height', 'bent normals from the height gradient', 'box-projected object space', 'hashed pore pits at two sizes', 'matte cement specular with rim light'],
  perf: 'Moderate: ~25 height lookups per pixel; a second projection only in the thin blend band between box faces.',
  background: '#26282b',
  floor: { uScale: 1.2, uDepth: 0.8, uPores: 0.6, uOutlineWidth: 0 },
  params: {
    uScale: { type: 'float', value: 2.8, min: 1, max: 7, step: 0.05, label: 'Blocks per unit' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uBlock: { type: 'color', value: '#6f7173', label: 'Block' },
    uMortar: { type: 'color', value: '#b3a58a', label: 'Mortar' },
    uSpeckle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Speckle' },
    uPores: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Porosity' },
    uVary: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Block-to-block tone' },
    uOutlineColor: { type: 'color', value: '#16181a', label: 'Outline' },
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

uniform vec3 uBlock;
uniform vec3 uMortar;
uniform float uSpeckle;
uniform float uPores;
uniform float uVary;

const float RD = 0.15;
const float EPS = 0.010;

const vec2 BR = vec2(1.0, 0.5);

struct BK { vec2 id; float d; float rnd; };
BK block(vec2 p) {
  BK b;
  float row = floor(p.y / BR.y);
  float x = p.x + 0.5 * mod(row, 2.0);
  b.id = vec2(floor(x / BR.x), row);
  vec2 lp = vec2(fract(x / BR.x) - 0.5, fract(p.y / BR.y) - 0.5) * BR;
  vec2 q = abs(lp) - (BR * 0.5 - vec2(0.03)) + 0.03;
  b.d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.03;
  b.rnd = hs21(b.id);
  return b;
}

// pore depth at one grid scale: 0 = none, 1 = deepest
float pore(vec2 p, float sc, float dens, float seed) {
  vec2 q = p * sc, ci = floor(q), f = fract(q);
  if (hs21(ci + seed) > dens) return 0.0;
  vec2 c = 0.30 + 0.40 * hs22(ci + seed + 1.3);
  float rad = 0.13 + 0.15 * hs21(ci + seed + 2.1);
  float d = length(f - c) / rad;
  return (1.0 - smoothstep(0.7, 1.0, d)) * (1.0 - 0.5 * d * d);
}

float H(vec2 p) {
  BK b = block(p);
  if (b.d > 0.012) return 0.20 + 0.08 * vn2(p * 14.0);
  float face = 0.88 + 0.06 * (b.rnd - 0.5) + 0.04 * sin(p.x * 5.0 + b.rnd * 30.0) * sin(p.y * 6.0 + b.rnd * 11.0);
  float pr = pore(p, 15.0, 0.50 * uPores, 3.1);
  face -= 0.42 * pr;
  float gr = vn2(p * 34.0) * aaF(34.0);
  face += 0.06 * (gr - 0.5) * uSpeckle;
  float edge = smoothstep(0.0, 0.05, -b.d);
  return clamp(mix(0.26, face * (0.62 + 0.38 * edge), smoothstep(0.012, -0.012, b.d)), 0.0, 1.0);
}

vec3 ALB(vec2 p, float h) {
  BK b = block(p);
  float m = smoothstep(0.012, -0.012, b.d);
  vec3 c = uBlock * (1.0 + uVary * 0.4 * (b.rnd - 0.5));
  c *= mix(vec3(1.0), vec3(1.10, 1.02, 0.90), step(0.55, hs21(b.id + 6.6)) * uVary * 0.6);   // some blocks run warm
  c *= 0.84 + 0.30 * vn2(p * 3.0 + b.id);
  float gr = vn2(p * 34.0) * aaF(34.0);
  c *= 1.0 + uSpeckle * (0.50 * smoothstep(0.68, 0.88, gr) - 0.40 * smoothstep(0.32, 0.12, gr) * aaF(34.0));   // coarse light and dark grains
  c = mix(c * vec3(0.55, 0.52, 0.52), c, smoothstep(0.1, 0.62, h));
  vec3 mc = uMortar * (0.78 + 0.34 * vn2(p * 18.0) * aaF(18.0) + 0.14 * vn2(p * 5.0));
  return mix(mc, c, m);
}

vec3 SPEC(vec2 p, float h) { return vec3(0.04, 8.0, 0.02); }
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
