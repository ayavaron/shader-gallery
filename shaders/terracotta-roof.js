import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'terracotta-roof',
  name: 'Terracotta Roof Tiles',
  family: 'Heightened materials',
  tagline: 'Curved barrel tiles lapped in rows: round caps over deep pans, black shadowed lips, lichen and lime bloom',
  concepts: ['parallax occlusion relief', 'self-shadow march toward the light', 'cavity AO from height', 'bent normals from the height gradient', 'box-projected object space', 'sinusoidal barrel profile with overlap sawtooth', 'weathering patina masked by depth', 'matte clay specular with rim light'],
  perf: 'Moderate: ~25 cheap height lookups per pixel; a second projection only in the thin blend band between box faces.',
  background: '#2a2a2e',
  floor: { uScale: 1.2, uDepth: 0.8, uWeather: 0.35, uOutlineWidth: 0 },
  params: {
    uScale: { type: 'float', value: 2.4, min: 0.8, max: 6, step: 0.05, label: 'Tile pairs per unit' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uClay: { type: 'color', value: '#c9683a', label: 'Clay' },
    uClay2: { type: 'color', value: '#92401f', label: 'Clay dark / fired' },
    uPatina: { type: 'color', value: '#8e9b6b', label: 'Lichen' },
    uWeather: { type: 'float', value: 0.55, min: 0, max: 1.5, step: 0.01, label: 'Weathering' },
    uOutlineColor: { type: 'color', value: '#1d0f0a', label: 'Outline' },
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

uniform vec3 uClay;
uniform vec3 uClay2;
uniform vec3 uPatina;
uniform float uWeather;

const float RD = 0.22;
const float EPS = 0.012;
const float TL = 0.85;   // tile length along the slope

// overlap profile going up the slope: the tile's lip steps up, then the body falls away
float lapSaw(float t) { return mix(0.40, 1.0 - 0.5 * t, smoothstep(0.0, 0.05, t)); }

float H(vec2 p) {
  float u = fract(p.x);
  float P = 0.5 - 0.5 * cos(6.28318 * u);                       // 0 in the pan, 1 on the cap
  float capw = smoothstep(0.60, 0.72, P);
  float yy = p.y / TL;
  float tp = fract(yy), tc = fract(yy + 0.5);
  float hp = 0.04 + 0.30 * P + 0.34 * lapSaw(tp);
  float hcp = 0.38 + 0.22 * P + 0.40 * lapSaw(tc);
  float h = mix(hp, hcp, capw);
  vec2 tid = vec2(floor(p.x), floor(mix(yy, yy + 0.5, capw)));
  h += 0.06 * (hs21(tid) - 0.5);                                 // every tile sits a little differently
  h += 0.05 * (vn2(p * 9.0) - 0.5) * aaF(9.0);
  h -= 0.07 * smoothstep(0.82, 0.95, vn2(p * 21.0 + tid) * aaF(21.0));
  return clamp(h, 0.0, 1.0);
}

vec3 ALB(vec2 p, float h) {
  float u = fract(p.x);
  float P = 0.5 - 0.5 * cos(6.28318 * u);
  float capw = smoothstep(0.60, 0.72, P);
  float yy = p.y / TL;
  vec2 tid = vec2(floor(p.x), floor(mix(yy, yy + 0.5, capw)));
  float ty = fract(mix(yy, yy + 0.5, capw));
  vec3 c = mix(uClay2, uClay, smoothstep(0.1, 0.9, hs21(tid + 3.7)));
  c *= 0.86 + 0.30 * vn2(p * 2.5 + tid * 3.0);                                  // kiln mottling
  c *= 1.0 - 0.28 * smoothstep(0.55, 0.0, ty) * 0.6;                            // darker thick lip edge
  // lichen collects in the pans and low spots
  float lo = 1.0 - smoothstep(0.25, 0.65, h);
  float lich = smoothstep(0.66, 0.90, vn2(p * 2.6 + 7.0) * 0.7 + vn2(p * 9.0) * 0.3 * aaF(9.0) + lo * 0.30);
  c = mix(c, uPatina * (0.7 + 0.5 * vn2(p * 16.0) * aaF(16.0)), clamp(lich * uWeather, 0.0, 0.85));
  // lime bloom runs down from the lips
  float bloom = smoothstep(0.62, 0.85, vn2(vec2(p.x * 5.0, p.y * 0.8 + 2.0)));
  c = mix(c, vec3(0.78, 0.70, 0.58), bloom * 0.30 * uWeather);
  c = mix(c * vec3(0.32, 0.26, 0.25), c, smoothstep(0.12, 0.5, h));            // soot-black under the lips
  return c;
}

vec3 SPEC(vec2 p, float h) { return vec3(0.09, 12.0, 0.04); }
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
