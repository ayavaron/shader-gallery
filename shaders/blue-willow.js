import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'blue-willow',
  name: 'Blue Willow',
  family: 'Materials & craft',
  tagline: 'Glossy white porcelain hand-painted in cobalt: rosettes, scrolls and pearl waves, with glaze pooling and fine crackle',
  concepts: ['object-space cylindrical motif bands', 'hand-painted wobble (fbm)', 'glaze pooling in hollows', 'Voronoi crackle', 'Fresnel glaze reflection'],
  perf: 'Moderate: one 3D Voronoi for the crackle, three fbm per pixel.',
  background: '#dfe6ee',
  floor: { uPlanar: 1, uScale: 1.1, uCrackle: 0.5, uGloss: 0.3, uPool: 0.2 },
  params: {
    uGlaze: { type: 'color', value: '#f6f3ea', label: 'Glaze white' },
    uCobalt: { type: 'color', value: '#10358f', label: 'Cobalt' },
    uScale: { type: 'float', value: 2.4, min: 0.8, max: 5, step: 0.05, label: 'Bands per unit' },
    uPool: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Glaze pooling' },
    uCrackle: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Crackle' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Gloss' },
    uPlanar: { type: 'float', value: 0, min: 0, max: 1, step: 1, label: 'Flat mapping (0/1)' },
    uOutlineColor: { type: 'color', value: '#1a2a63', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
// cheap crackle: nearest two of 8 jittered points, (F2-F1)/2 approximates the border distance
float crackF(vec3 x, out vec3 id) {
  vec3 b = floor(x - 0.5);
  float d1 = 9.0, d2 = 9.0;
  id = b;
  for (int k = 0; k < 2; k++) for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec3 g = b + vec3(float(i), float(j), float(k));
    float d = distance(x, g + 0.5 + (hash33(g) - 0.5) * 0.75);
    if (d < d1) { d2 = d1; d1 = d; id = g; } else { d2 = min(d2, d); }
  }
  return (d2 - d1) * 0.5;
}

uniform vec3 uGlaze;
uniform vec3 uCobalt;
const vec3 uPoolTint = vec3(0.4, 0.55, 0.72);
uniform float uScale;
const float uInk = 1.0;
uniform float uPool;
uniform float uCrackle;
uniform float uGloss;
uniform float uPlanar;

const float NC = 7.0;
const float TAU = 6.2831853;

float sline(float d, float t, float px) { return 1.0 - smoothstep(t - px, t + px, d); }

// hand-painted cobalt, 0..1. Rows of rosettes, spiral scrolls and pearl waves around the Y axis.
float willowInk(vec3 p) {
  float px = (fwidth(p.x) + fwidth(p.y) + fwidth(p.z)) * uScale + 0.012;
  vec2 wob = (vec2(fbm(p * 2.7), fbm(p * 2.7 + 9.0)) - 0.47) * 0.2;
  bool flat_ = uPlanar > 0.5;
  float th = flat_ ? p.x * uScale / NC : atan(p.z, p.x) / TAU;
  float r = flat_ ? 1.0 : length(p.xz);
  float v = p.y * uScale + wob.y;
  float row = floor(v);
  float fy = fract(v);
  float t01 = fract(th * NC + wob.x);
  float aspect = flat_ ? 1.0 : r * TAU / NC * uScale;
  float m = clamp(aspect / 0.95, 0.04, 1.0);
  vec2 q = vec2((t01 - 0.5) * aspect, fy - 0.5) / m;
  float pxq = px / m;
  float typ = mod(row, 3.0);
  float ink = 0.0;

  if (typ < 0.5) {
    // rosette: five outlined petals, pale fill, solid heart
    float d = length(q);
    float a = atan(q.y, q.x);
    float R = 0.09 + 0.31 * pow(abs(cos(2.5 * a)), 0.75);
    float line = sline(abs(d - R), 0.026, pxq);
    float fill = (1.0 - smoothstep(R - pxq, R + pxq, d)) * (0.25 + 0.5 * d / R);
    float heart = sline(d, 0.055, pxq);
    float ring = sline(abs(d - 0.46), 0.008, pxq) * 0.8;
    ink = max(max(line, fill), max(heart, ring));
  } else if (typ < 1.5) {
    // twin mirrored spiral scrolls, brush tapering toward the curl
    vec2 qq = vec2(abs(q.x) - 0.23, q.y);
    float d = length(qq);
    float a = atan(qq.y, qq.x);
    float s = d * 6.5 - a / TAU;
    float dist = abs(fract(s) - 0.5) / 6.5;
    float taper = 0.014 + 0.026 * smoothstep(0.0, 0.22, d);
    float mask = 1.0 - smoothstep(0.2, 0.22 + pxq, d);
    float spiral = sline(dist, taper, pxq) * mask;
    float dot0 = sline(d, 0.03, pxq);
    ink = max(spiral, dot0);
  } else {
    // pearl wave
    float w = 0.15 * sin(TAU * t01);
    float wave = sline(abs(q.y - w), 0.04, pxq);
    float pearls = sline(length(vec2((t01 - 0.5) * aspect / m, abs(q.y) - 0.34)), 0.05, pxq);
    ink = max(wave, pearls);
  }
  ink *= smoothstep(0.06, 0.2, m);

  // painted rules between the rows
  float bl = min(fy, 1.0 - fy);
  float rule = max(sline(bl, 0.022, px), sline(abs(bl - 0.085), 0.008, px) * 0.8);
  return max(ink, rule);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  float ink = willowInk(p);
  float n = fbm(p * 9.0);

  // glaze pools in hollows (low-frequency dips) and runs down toward the foot
  float hollow = smoothstep(0.58, 0.34, fbm(p * 2.1 + 3.0));
  float pool = clamp((hollow * 0.8 + smoothstep(0.1, -0.8, p.y) * 0.5) * uPool, 0.0, 1.0);

  vec3 glaze = mix(uGlaze, uPoolTint, pool * 0.55);
  // pigment sinks and darkens where the glaze is deep, and is slightly mottled
  float ink2 = clamp(ink * uInk * (0.82 + 0.35 * n) * (1.0 + 0.3 * pool), 0.0, 1.0);
  vec3 alb = mix(glaze, uCobalt * (0.75 + 0.5 * n), min(ink2 * 1.15, 1.0));
  alb *= 1.0 - 0.22 * pool * (1.0 - ink2);

  // crackle
  vec3 cid;
  float border = crackF(p * 5.5, cid);
  float cw = 0.022 + 0.012 * hash13(cid);
  float aa = fwidth(border) * 1.2 + 1e-4;
  float crack = (1.0 - smoothstep(cw * 0.35 - aa, cw * 0.35 + aa, border)) * step(0.35, hash13(cid + 4.0)) * uCrackle;
  alb = mix(alb, alb * vec3(0.62, 0.58, 0.5), crack * 0.7);

  // soft porcelain light with a hint of light travelling through the body
  float diff = mix(0.4, 1.02, smoothstep(-0.25, 0.85, s.ndl));
  float trans = pow(clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0), 3.0) * 0.22;
  vec3 col = alb * (diff + trans * (1.0 - ink2)) * uLightColor;
  col += uCobalt * trans * ink2 * 0.5;

  // glossy glaze: sharp highlight, broad sheen, sky reflection at grazing angles
  vec3 R = reflect(-s.V, s.N);
  float fres = 0.03 + 0.3 * pow(1.0 - s.ndv, 4.0);
  vec3 sky = mix(vec3(0.38, 0.4, 0.46), vec3(1.0, 1.0, 1.0), smoothstep(-0.3, 0.7, R.y));
  float spec = pow(s.ndh, 260.0) * 1.6 + pow(s.ndh, 36.0) * 0.12;
  col = col * (1.0 - fres * uGloss * 0.7) + sky * fres * uGloss * 0.6;
  col += spec * uGloss * uLightColor * (1.0 - crack * 0.7);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
