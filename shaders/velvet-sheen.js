import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'velvet-sheen',
  name: 'Velvet Sheen',
  family: 'Light & optics',
  tagline: 'Crushed velvet: grazing-angle sheen, deep saturated shadows, patchy pile direction and fibre glitter',
  concepts: ['inverted fresnel (grazing sheen)', 'crushed pile direction field', 'saturation-boosting shadows', 'wrap diffuse', 'fibre glitter'],
  perf: 'Light: five value-noise lookups, two fbm.',
  background: '#14080d',
  floor: { uColor: '#4a0a24', uSheenAmt: 0.3, uGlitter: 0.3, uCrush: 0.5 },
  params: {
    uColor: { type: 'color', value: '#9a0f3c', label: 'Velvet' },
    uSheen: { type: 'color', value: '#ff7a9a', label: 'Sheen colour' },
    uSheenAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Sheen strength' },
    uSheenPow: { type: 'float', value: 2.2, min: 0.8, max: 6, step: 0.05, label: 'Sheen tightness' },
    uCrush: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Crushed pile' },
    uScale: { type: 'float', value: 2.2, min: 0.6, max: 8, step: 0.05, label: 'Patch scale' },
    uDeep: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Shadow depth' },
    uGlitter: { type: 'float', value: 0.7, min: 0, max: 2, step: 0.02, label: 'Fibre glitter' },
    uOutlineColor: { type: 'color', value: '#1a0309', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uColor;
uniform vec3 uSheen;
uniform float uSheenAmt;
uniform float uSheenPow;
uniform float uCrush;
uniform float uScale;
uniform float uDeep;
uniform float uGlitter;

void main() {
  NPR s = nprSetup();
  vec3 q = vObjPos * uScale;

  // pile direction: smooth vector field, flattened into the tangent plane
  vec3 dv = vec3(vnoise(q), vnoise(q + 13.7), vnoise(q + 29.1)) - 0.5;
  vec3 Dt = dv - s.N * dot(dv, s.N);
  Dt = normalize(Dt + 1e-4);
  // crushed patches: sharp-ish regions where the pile lies one way or the other
  float patchN = 0.6 * vnoise(q * 0.6 + 5.0) + 0.4 * vnoise(q * 1.3 + 9.0) ;
  float sgn = smoothstep(0.30, 0.64, patchN) * 2.0 - 1.0;
  float amt = uCrush * (0.55 + 0.45 * abs(sgn)) * sgn;
  vec3 Np = normalize(s.N + Dt * amt * 0.85);

  float ndv = clamp(dot(Np, s.V), 0.0, 1.0);
  float ndl = dot(Np, s.L);
  float wrap = clamp(ndl * 0.65 + 0.35, 0.0, 1.0);

  // saturated, deepened shadows: pow on linear colour pushes the weaker channels down faster
  vec3 base = uColor;
  vec3 deep = pow(base, vec3(1.0 + 0.55 * uDeep)) * (0.5 - 0.1 * uDeep);
  vec3 col = mix(deep, base, smoothstep(0.0, 0.85, wrap));

  // inverted fresnel: velvet is brightest edge-on to the (local) pile, and where the light grazes it
  float graze = pow(1.0 - ndv, uSheenPow);
  float lightSide = smoothstep(-0.4, 0.5, ndl) * 0.8 + 0.2;
  // pile leaning toward/away from the viewer changes the sheen: the crushed-velvet two-tone
  float lean = 0.5 + 0.5 * dot(Dt, s.V) * sgn;
  float sheen = graze * lightSide * mix(0.45, 1.4, lean);
  vec3 sheenCol = mix(uSheen, base * 2.0, 0.25);
  col += sheenCol * sheen * uSheenAmt * 0.9;
  col += deep * 0.5 * pow(1.0 - s.ndv, 4.0);                        // dark soft rim in the pile
  col *= mix(1.0, 0.8 + 0.5 * lean, 0.5 * abs(sgn));                // patch two-tone

  // fibre glitter: sparse fine flecks catching the light, fading when sub-pixel
  vec3 gp = vObjPos * 150.0;
  vec3 cell = floor(gp);
  float r = hash13(cell);
  vec3 rn = normalize(hash33(cell + 1.3) * 2.0 - 1.0 + s.N * 1.5);
  float fade = 1.0 - smoothstep(0.35, 0.9, length(fwidth(gp)));
  float gl = pow(clamp(dot(rn, s.H), 0.0, 1.0), 40.0) * step(0.8, r) * smoothstep(0.5, 0.15, length(fract(gp) - 0.5));
  col += mix(uSheen, vec3(1.0), 0.55) * gl * fade * uGlitter * 1.8 * (0.3 + 0.7 * lightSide);

  col = col / (1.0 + 0.2 * col);
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
