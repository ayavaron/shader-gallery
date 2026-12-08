import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'encaustic-wax',
  name: 'Encaustic Wax',
  family: 'Painterly',
  tagline: 'Fused beeswax layers: pigment clouds floating at depth, a soft waxy sheen, and light glowing through from behind',
  concepts: ['parallax pigment layers inside the wax (object-space view vector from derivatives)', 'milky depth fog', 'translucent back-glow', 'two-lobe waxy sheen over a brushed-wax bump', 'incised sgraffito lines'],
  perf: 'Moderate: two fbm + four value-noise per pixel.',
  background: '#262019',
  floor: { uWax: '#84775f', uPigment1: '#6f6a58', uPigment2: '#6a5b4a', uScrape: 0.0, uGlow: 0.0, uSheen: 0.4, uDepth: 0.5 },
  params: {
    uWax: { type: 'color', value: '#f1e0b4', label: 'Beeswax' },
    uPigment1: { type: 'color', value: '#1c727c', label: 'Deep pigment' },
    uPigment2: { type: 'color', value: '#b8382c', label: 'Buried pigment' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.05, label: 'Layer depth' },
    uCloud: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Wax milkiness' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Light through wax' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Waxy sheen' },
    uBrush: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.05, label: 'Brushed surface' },
    uScrape: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Incised lines' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uWax;
uniform vec3 uPigment1;
uniform vec3 uPigment2;
uniform float uDepth;
uniform float uCloud;
uniform float uGlow;
uniform float uSheen;
uniform float uBrush;
uniform float uScrape;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // view direction carried into object space through the screen derivatives, so buried layers stay stuck to the object
  vec3 dWx = dFdx(vWorldPos), dWy = dFdy(vWorldPos);
  vec3 dOx = dFdx(vObjPos), dOy = dFdy(vObjPos);
  float det = dot(dWx, cross(dWy, s.N));
  det = (det < 0.0 ? -1.0 : 1.0) * max(abs(det), 1e-12);
  float ka = dot(s.V, cross(dWy, s.N)) / det;
  float kb = dot(s.V, cross(s.N, dWx)) / det;
  vec3 slide = (dOx * ka + dOy * kb) / max(s.ndv, 0.35);
  slide *= min(1.0, 2.0 / max(length(slide), 1e-6));

  // surface: wax brushed on hot and fused, low rounded ridges
  float h0 = fbm(vec3(p.x * 2.5, p.y * 7.0, p.z * 2.5) + 1.0);
  float hs = h0 * 0.03 * uBrush;
  vec3 r1 = cross(dWy, s.N), r2 = cross(s.N, dWx);
  float dt = dot(dWx, r1);
  vec3 grad = sign(dt) * (dFdx(hs) * r1 + dFdy(hs) * r2);
  grad *= min(1.0, 0.9 * abs(dt) / max(length(grad), 1e-9));
  vec3 nb = normalize(abs(dt) * s.N - grad);

  // three depths: a pale wax veil near the top, a pigment cloud below it, a second pigment at the bottom
  vec3 pA = p - slide * 0.035 * uDepth;
  vec3 pB = p - slide * 0.1 * uDepth;
  vec3 pC = p - slide * 0.2 * uDepth;
  float veil = smoothstep(0.38, 0.62, fbm(pA * 2.6 + 9.0));
  float cloudB = smoothstep(0.4, 0.56, vnoise(pB * 2.1 + 3.0) * 0.7 + vnoise(pB * 5.3) * 0.3);
  float cloudC = smoothstep(0.52, 0.6, vnoise(pC * 3.4 + 7.0));
  vec3 body = mix(uPigment1, uPigment2, cloudC);
  body = mix(body, uWax, cloudB * 0.6);
  // wax is milky: everything deep is fogged toward the wax colour, more so at grazing angles
  float fog = uCloud * (0.35 + 0.5 * veil + 0.35 * (1.0 - s.ndv));
  body = mix(body, uWax, clamp(fog, 0.0, 0.9));

  // incised lines cut back through the layers to the buried pigment
  float su = dot(p, vec3(0.5, 0.82, 0.28)) * 5.0 + vnoise(p * 2.2 + 5.0) * 2.5;
  float sl = abs(fract(su) - 0.5) * 2.0;
  float sa = fwidth(su) * 2.0 + 0.01;
  float on = step(0.45, vnoise(p * 1.1 + 12.0)) * uScrape;
  float cut = (1.0 - smoothstep(0.05 - sa, 0.05 + sa, sl)) * on;
  float lipS = (1.0 - smoothstep(0.05, 0.16 + sa, sl)) * on * (1.0 - cut);
  body = mix(body, uPigment2 * 0.55, cut);
  body = mix(body, uWax, lipS * 0.35);

  // soft wrapped light, plus light carried through the wax from behind and at thin edges
  float wrap = pow(clamp(dot(nb, s.L) * 0.5 + 0.5, 0.0, 1.0), 1.4);
  float through = pow(clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  float thinEdge = pow(1.0 - s.ndv, 1.5);
  vec3 warm = mix(body, uWax * vec3(1.0, 0.8, 0.55), 0.5);
  vec3 col = body * (0.16 + 0.95 * wrap) * uLightColor;
  col += warm * uGlow * (0.12 * through + 0.6 * through * thinEdge);

  // sheen: a broad waxy lobe and a small clear one
  float nh = max(dot(nb, s.H), 0.0);
  col += uLightColor * uSheen * (0.16 * pow(nh, 9.0) + 0.3 * pow(nh, 70.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
