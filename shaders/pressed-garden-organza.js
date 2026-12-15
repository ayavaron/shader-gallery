import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'pressed-garden-organza',
  name: 'Pressed Garden Organza',
  family: 'Couture fabrics',
  tagline: 'Layers of sheer shot organza with pressed flowers and leaves floating between them at real parallax depth, and a soft moire where the layers cross',
  concepts: ['fake translucency from parallax-offset layers', 'procedural pressed flowers and leaves', 'moire beat between two weave grids at different depths', 'shot-organza two-colour anisotropic glints', 'grazing-angle veil opacity', 'weave detail fading to its average'],
  perf: 'Moderate: two flower layers and two weave grids per projection.',
  background: '#efe6e2',
  floor: { uOrganza: '#cdbfc2', uVeil: 0.5, uSheen: 0.3, uMoire: 0.5, uFlowers: 1.4 },
  params: {
    uOrganza: { type: 'color', value: '#f6e9ee', label: 'Organza' },
    uBacking: { type: 'color', value: '#f0d9dc', label: 'Backing layer' },
    uFlowers: { type: 'float', value: 2.6, min: 0.8, max: 8, step: 0.05, label: 'Flowers per unit' },
    uHue: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Petal palette' },
    uDepth: { type: 'float', value: 0.09, min: 0, max: 0.25, step: 0.005, label: 'Layer depth' },
    uVeil: { type: 'float', value: 0.26, min: 0, max: 1, step: 0.01, label: 'Veil opacity' },
    uWeave: { type: 'float', value: 90.0, min: 30, max: 240, step: 1, label: 'Threads per unit' },
    uMoire: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Moire strength' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Sheen' },
    uDrift: { type: 'float', value: 0.4, min: 0, max: 2, step: 0.02, label: 'Layer drift' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uOrganza;
uniform vec3 uBacking;
uniform float uFlowers;
uniform float uHue;
uniform float uDepth;
uniform float uVeil;
uniform float uWeave;
uniform float uMoire;
uniform float uSheen;
uniform float uDrift;

const float TAU = 6.2831853;

vec3 hsv(float h, float sat, float v) {
  vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, sat);
}

// one pressed flower, leaf or nothing per cell. rgb + coverage
vec4 pressed(vec2 uv, float seed, float aa) {
  vec2 c = floor(uv);
  vec2 f = fract(uv) - 0.5;
  vec3 h = hash33(vec3(c, seed));
  float kind = hash13(vec3(c.yx, seed + 3.0));
  f -= (h.xy - 0.5) * 0.22;
  float rot = h.z * TAU + 0.12 * sin(uTime * uDrift + h.x * TAU);
  float cs = cos(rot), sn = sin(rot);
  f = vec2(cs * f.x - sn * f.y, sn * f.x + cs * f.y);
  float r = length(f);
  vec3 col = vec3(0.0);
  float d = 1.0;
  if (kind < 0.56) {
    float n = 5.0 + floor(h.x * 3.0);
    float ang = atan(f.y, f.x);
    float pet = abs(cos(ang * n * 0.5));
    float R = (0.27 + 0.1 * h.y) * (0.42 + 0.58 * pow(pet, 0.55));
    d = r - R;
    float hue = uHue + floor(h.y * 4.0) * 0.045 - 0.07 + (kind < 0.12 ? 0.22 : 0.0);
    vec3 petal = hsv(hue, 0.85 - 0.3 * smoothstep(0.0, 0.3, r), 0.4 + 0.42 * smoothstep(0.02, 0.3, r));
    petal *= 0.88 + 0.12 * cos(ang * n * 6.0);                 // veins
    petal *= 0.72 + 0.28 * smoothstep(0.0, 0.5, pet);         // creases between petals
    float eye = smoothstep(0.055 + aa, 0.055 - aa, r);
    col = mix(petal, vec3(0.78, 0.5, 0.08) * (0.7 + 0.3 * cos(ang * 9.0)), eye);
  } else if (kind < 0.9) {
    float x = f.x / 0.36;
    float halfW = 0.115 * (1.0 - x * x) * (0.75 + 0.25 * x);
    d = abs(f.y) - halfW;
    col = hsv(0.26 + 0.1 * h.y, 0.62, 0.3 + 0.1 * h.x);
    float rib = smoothstep(0.012 + aa, 0.0, abs(f.y));
    float side = smoothstep(0.32, 0.5, abs(fract((f.x - abs(f.y) * 1.3) * 13.0) - 0.5)) * (1.0 - smoothstep(0.1, 0.5, aa * 13.0));
    col *= 1.0 - 0.3 * max(rib, side * 0.7);
  }
  return vec4(col, smoothstep(aa, -aa, d));
}

// everything under the top layer, plus the two weave coverages and their beat
void stack(vec2 uv, vec2 par, float fwu, out vec3 under, out float top, out float beat) {
  float sway = 0.006 * sin(uTime * uDrift * 0.7);
  vec2 u2 = (uv - par * uDepth) * uFlowers * 0.74 + vec2(3.3, 1.7);
  vec2 u1 = (uv - par * uDepth * 0.45) * uFlowers;
  float aa = fwu * uFlowers;
  vec4 f2 = pressed(u2, 5.0, aa * 0.74 + 0.012);     // the deep layer is a little soft
  vec4 f1 = pressed(u1, 1.0, aa + 0.002);

  // weave grids: the top layer and a middle layer, a touch finer and turned 3 degrees
  vec2 g1 = uv * uWeave;
  vec2 um = uv - par * uDepth * 0.7 + sway;
  vec2 g2 = vec2(um.x * 0.9986 - um.y * 0.0523, um.x * 0.0523 + um.y * 0.9986) * uWeave * 1.035;
  float lod = 1.0 - smoothstep(0.22, 0.55, fwu * uWeave);
  float e = fwu * uWeave * 0.8 + 0.04;
  vec2 a1 = abs(fract(g1) - 0.5), a2 = abs(fract(g2) - 0.5);
  float m1 = max(smoothstep(0.22 + e, 0.22 - e, a1.x), smoothstep(0.22 + e, 0.22 - e, a1.y));
  float m2 = max(smoothstep(0.22 + e, 0.22 - e, a2.x), smoothstep(0.22 + e, 0.22 - e, a2.y));
  top = mix(0.66, m1, lod);
  float mid = mix(0.66, m2, lod);
  vec2 dg = (g1 - g2) * TAU;
  beat = 0.5 * (cos(dg.x) + cos(dg.y));

  under = uBacking * (1.0 - 0.28 * f2.a);            // faint contact shadow under the deep flowers
  under = mix(under, f2.rgb, f2.a * 0.9);
  under = mix(under, uOrganza, uVeil * mid * 0.8);
  under = mix(under, under * 0.72, pressed(u1 + vec2(0.035, -0.045), 1.0, aa + 0.05).a * 0.5);   // shadow of the near flowers
  under = mix(under, f1.rgb, f1.a * 0.92);
}

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 w = pow(abs(normalize(vObjNormal)), vec3(8.0));
  w /= (w.x + w.y + w.z);
  vec3 Vo = normalize(s.V * M);                      // view direction in object space
  vec3 par = Vo / max(s.ndv, 0.32);
  vec3 fp = fwidth(vObjPos);

  vec3 under = vec3(0.0); float top = 0.0, beat = 0.0, ws = 0.0;
  vec3 u; float t, b;
  if (w.x > 0.02) { stack(vObjPos.zy, par.zy, max(fp.z, fp.y), u, t, b); under += w.x * u; top += w.x * t; beat += w.x * b; ws += w.x; }
  if (w.y > 0.02) { stack(vObjPos.xz, par.xz, max(fp.x, fp.z), u, t, b); under += w.y * u; top += w.y * t; beat += w.y * b; ws += w.y; }
  if (w.z > 0.02) { stack(vObjPos.xy, par.xy, max(fp.x, fp.y), u, t, b); under += w.z * u; top += w.z * t; beat += w.z * b; ws += w.z; }
  under /= ws; top /= ws; beat /= ws;

  // sheer cloth turns opaque toward grazing angles
  float graze = pow(1.0 - s.ndv, 2.0);
  float veil = clamp(uVeil * (0.75 + 1.6 * graze) * top * 1.5 * (1.0 + 0.55 * uMoire * beat), 0.0, 0.96);

  float wrap = clamp(s.ndl * 0.55 + 0.45, 0.0, 1.0);
  float light = 0.34 + 0.72 * wrap;
  vec3 col = under * light;
  vec3 cloth = uOrganza * (0.4 + 0.72 * wrap) * (1.0 + 0.1 * uMoire * beat);
  col = mix(col, cloth, veil);

  // shot organza: warp and weft glint in two different tints
  vec3 Tu = M * normalize(vec3(w.y + w.z, 0.0, w.x) + 1e-4);
  vec3 Tv = M * normalize(vec3(0.0, w.x + w.z, w.y) + 1e-4);
  float hu = dot(normalize(Tu - s.N * dot(Tu, s.N)), s.H);
  float hv = dot(normalize(Tv - s.N * dot(Tv, s.N)), s.H);
  float su = pow(max(1.0 - hu * hu, 0.0), 45.0), sv = pow(max(1.0 - hv * hv, 0.0), 45.0);
  float litSide = smoothstep(-0.1, 0.4, s.ndl);
  vec3 glint = (su * vec3(1.0, 0.8, 0.9) + sv * vec3(0.82, 1.0, 0.92)) * (0.35 + 0.65 * top);
  col += glint * 0.3 * uSheen * litSide * (1.0 + 0.5 * uMoire * beat);
  col += uOrganza * graze * 0.16 * uSheen;
  // light coming through from behind
  col += uOrganza * pow(max(dot(s.V, -s.L), 0.0), 3.0) * 0.22 * (1.0 - veil * 0.5);

  col = col / (1.0 + 0.3 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
