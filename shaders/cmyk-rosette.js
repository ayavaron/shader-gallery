import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cmyk-rosette',
  name: 'CMYK Rosette',
  family: 'Print & graphic',
  tagline: 'Four-colour process printing: angled C, M, Y, K screens blooming into rosettes',
  concepts: ['RGB to CMYK separation (grey-component replacement)', 'four rotated halftone screens (15/75/0/45 degrees)', 'subtractive ink multiply', 'dot gain growing in shadows', 'paper-white specular reserve'],
  perf: 'Cheap: four cosine screens, no texture or noise lookups except one fbm for the colour field.',
  background: '#f5f0e3',
  floor: { uSat: 0.12, uScale: 0.008, uGain: 0.1, uAmbient: 0.97, uCell: 8.0, uHue: 0.08, uPale: 0.78 },
  params: {
    uPaper: { type: 'color', value: '#f7f2e6', label: 'Paper' },
    uCell: { type: 'float', value: 7.0, min: 3, max: 16, step: 0.1, label: 'Screen cell (px)' },
    uGain: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.02, label: 'Dot gain' },
    uSat: { type: 'float', value: 1.0, min: 0, max: 1.3, step: 0.02, label: 'Colour saturation' },
    uHue: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Hue shift' },
    uScale: { type: 'float', value: 0.9, min: 0.1, max: 3, step: 0.05, label: 'Colour field scale' },
    uAmbient: { type: 'float', value: 0.14, min: 0, max: 0.8, step: 0.01, label: 'Ambient' },
    uPale: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.02, label: 'Paleness (tint screen)' },
    uOutlineColor: { type: 'color', value: '#231f20', label: 'Key line' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 4, step: 0.1, label: 'Key line (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform float uCell;
uniform float uGain;
uniform float uSat;
uniform float uHue;
uniform float uScale;
uniform float uPale;
uniform float uAmbient;

// halftone screen: coverage 0..1 of a round-to-square dot of area a at an angle
float halftone(vec2 p, float angDeg, float a) {
  float ang = radians(angDeg);
  float c = cos(ang), s = sin(ang);
  vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y) / uCell;
  float h = (cos(6.2831853 * q.x) + cos(6.2831853 * q.y)) * 0.25 + 0.5; // 1 at dot centres
  float w = fwidth(h) * 0.7 + 1e-3;
  float v = a - (1.0 - h);
  return smoothstep(-w, w, v) * smoothstep(0.0, 0.06, a);
}

vec3 palette(float t) {
  return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67)));
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();

  // the picture being printed: a vivid colour field shaded by the light
  // narrow hue range around uHue (0 = reds), so an object reads as one colour family
  float field = uHue + (fbm(vObjPos * uScale + 3.0) - 0.47) * 0.4;
  vec3 alb = palette(field);
  alb = mix(vec3(luma(alb)), alb, uSat);
  alb = mix(clamp(alb, 0.0, 1.0), vec3(1.0), uPale);

  float lit = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  lit = smoothstep(0.12, 0.95, lit);
  float fres = 1.0 - s.ndv;
  float spec = pow(s.ndh, 60.0);

  vec3 lin = pow(alb, vec3(2.2)) * (uAmbient + (1.0 - uAmbient) * lit);
  lin += pow(fres, 3.0) * 0.18 * (1.0 - lit) * pow(alb, vec3(2.2)); // rim light
  lin += spec * 0.7;
  vec3 rgb = pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2));

  // separation with grey-component replacement
  float k = 1.0 - max(rgb.r, max(rgb.g, rgb.b));
  float K = k * (0.5 + 0.5 * k);   // K <= k, so a red keeps C at zero where it is lit
  vec3 cmy = (vec3(1.0) - rgb - vec3(K)) / max(1.0 - K, 0.05);
  cmy = clamp(cmy, 0.0, 1.0);

  // dot gain: ink spreads, most in the dark tones
  float darkness = clamp(k + 0.5 * (cmy.x + cmy.y + cmy.z) / 3.0, 0.0, 1.0);
  float gain = uGain * (0.25 + 0.75 * darkness);
  vec4 a = vec4(cmy, K);
  a = clamp(a + gain * a * (1.0 - a) * 2.0, 0.0, 1.0);

  float cC = halftone(px, 15.0, a.x);
  float cM = halftone(px, 75.0, a.y);
  float cY = halftone(px, 0.0, a.z);
  float cK = halftone(px, 45.0, a.w);

  vec3 inkC = srgbToLinear(vec3(0.00, 0.62, 0.90));
  vec3 inkM = srgbToLinear(vec3(0.93, 0.00, 0.55));
  vec3 inkY = srgbToLinear(vec3(1.00, 0.93, 0.05));
  vec3 inkK = srgbToLinear(vec3(0.10, 0.09, 0.10));

  vec3 col = uPaper * (0.98 + 0.04 * vnoise(vec3(px * 0.9, 1.0)));
  col *= mix(vec3(1.0), inkY, cY);
  col *= mix(vec3(1.0), inkM, cM);
  col *= mix(vec3(1.0), inkC, cC);
  col *= mix(vec3(1.0), inkK, cK);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
