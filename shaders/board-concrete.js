import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'board-concrete',
  name: 'Board-Formed Concrete',
  family: 'Heightened materials',
  tagline: 'Cast concrete printed with plank grain, ragged seam fins, gaping bug holes and chamfered form-tie cones',
  concepts: ['parallax occlusion relief', 'self-shadow march toward the light', 'cavity AO from height', 'bent normals from the height gradient', 'box-projected object space', 'cell-hashed air pockets and tie cones', 'matte cement specular with rim light'],
  perf: 'Moderate: ~25 cheap height lookups per pixel (adaptive 3-12 parallax steps, 4 normal, up to 6 shadow); a second projection only in the thin blend band between box faces.',
  background: '#26282b',
  floor: { uScale: 0.9, uDepth: 0.75, uBug: 0.16, uTies: 0.5, uOutlineWidth: 0 },
  params: {
    uScale: { type: 'float', value: 2.2, min: 0.5, max: 6, step: 0.05, label: 'Scale' },
    uDepth: { type: 'float', value: 1.25, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uConcrete: { type: 'color', value: '#8c8780', label: 'Concrete' },
    uStain: { type: 'color', value: '#6b655c', label: 'Water stain' },
    uBug: { type: 'float', value: 0.26, min: 0, max: 0.7, step: 0.01, label: 'Bug holes' },
    uTies: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Form-tie holes' },
    uGrainAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Board grain' },
    uOutlineColor: { type: 'color', value: '#15171a', label: 'Outline' },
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

uniform vec3 uConcrete;
uniform vec3 uStain;
uniform float uBug;
uniform float uTies;
uniform float uGrainAmt;

const float RD = 0.17;
const float EPS = 0.014;
const float BH = 0.56; // board height

// depth of an air pocket in this spot, 0 = none, 1 = deepest
float bug(vec2 p) {
  vec2 q = p * 6.5, ci = floor(q), f = fract(q);
  if (hs21(ci + 11.7) > uBug) return 0.0;
  vec2 c = 0.26 + 0.48 * hs22(ci + 3.3);
  float rad = 0.07 + 0.17 * hs21(ci + 5.5);
  float d = length(f - c) / rad;
  return (1.0 - smoothstep(0.78, 1.0, d)) * (1.0 - 0.45 * d * d);
}

// form-tie cone at the board seams
float tie(vec2 p, out float ring) {
  vec2 q = p / vec2(2.0, BH * 2.0), ci = floor(q);
  ring = 0.0;
  if (hs21(ci + 21.1) > uTies) return 0.0;
  vec2 f = (fract(q) - vec2(0.5, 0.5)) * vec2(2.0, BH * 2.0);
  float d = length(f) / 0.105;
  ring = exp(-pow((d - 1.18) / 0.16, 2.0));
  return (1.0 - smoothstep(0.85, 1.0, d)) * (1.0 - 0.55 * d);
}

float H(vec2 p) {
  float r = floor(p.y / BH);
  float fy = fract(p.y / BH);
  float sx = p.x + hs21(vec2(r, 3.0)) * 7.0;
  float dseam = min(fy, 1.0 - fy) * BH;
  float h = 0.82 + (hs21(vec2(r, 9.1)) - 0.5) * 0.13;                 // each board sits a little proud or shy
  float gr = vn2(vec2(sx * 0.8, p.y * 9.0 + r * 13.0)) * 0.7 + 0.3 * sin(p.y * 80.0 + sx * 1.3 + r * 5.0) * 0.5 + 0.15;
  h += uGrainAmt * 0.16 * (gr - 0.5);
  h += 0.14 * exp(-pow(dseam / 0.014, 2.0)) - 0.07 * smoothstep(0.06, 0.0, dseam) * (1.0 - exp(-pow(dseam / 0.014, 2.0)));
  h += 0.06 * (sin(p.x * 2.7 + p.y * 1.9) + sin(p.y * 4.1 - p.x * 1.3));
  float b = bug(p);
  h = mix(h, 0.06 + 0.5 * (1.0 - b), step(0.001, b) * smoothstep(0.0, 0.25, b));
  float ring;
  float t = tie(p, ring);
  h = mix(h, 0.0 + 0.5 * (1.0 - t), smoothstep(0.0, 0.12, t));
  h += ring * 0.05;
  return clamp(h, 0.0, 1.0);
}

vec3 ALB(vec2 p, float h) {
  float r = floor(p.y / BH);
  vec3 c = uConcrete * (0.90 + 0.22 * hs21(vec2(r, 1.3)));
  c *= 0.80 + 0.40 * vn2(p * 2.3) * 0.7 + 0.18 * vn2(p * 7.0);
  float streak = vn2(vec2(p.x * 6.0, p.y * 0.45 + r * 3.0));
  c = mix(c, uStain, 0.55 * smoothstep(0.5, 0.85, streak));
  float ag = vn2(p * 36.0) * aaF(36.0);
  c *= 1.0 + 0.30 * smoothstep(0.74, 0.9, ag) - 0.22 * smoothstep(0.30, 0.1, vn2(p * 30.0 + 4.0) * aaF(30.0) + (1.0 - aaF(30.0)) * 0.5);
  c = mix(c * vec3(0.45, 0.42, 0.42), c, smoothstep(0.05, 0.55, h));          // dark inside pockets
  return c;
}

vec3 SPEC(vec2 p, float h) { return vec3(0.05, 9.0, 0.02); }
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
