import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'copperplate',
  name: 'Copperplate',
  family: 'Print & graphic',
  tagline: 'Engraved lines that swell with shadow, cross-hatched in the deep',
  concepts: ['object-space slicing planes', 'width-modulated lines', 'cross-hatching threshold', 'fbm wobble', 'anti-moiré fade'],
  perf: 'Light: 12 value-noise samples for the wobble.',
  background: '#efe4cb',
  floor: { uDensity: 9, uWobble: 0.3, uContrast: 0.55, uCross: 0.9 },
  params: {
    uPaper: { type: 'color', value: '#f3e9d2', label: 'Paper' },
    uInk: { type: 'color', value: '#2b1d14', label: 'Ink' },
    uDensity: { type: 'float', value: 22, min: 8, max: 90, step: 1, label: 'Lines per unit' },
    uAngle: { type: 'float', value: 0.3, min: -1.57, max: 1.57, step: 0.01, label: 'Line angle' },
    uWobble: { type: 'float', value: 0.15, min: 0, max: 0.6, step: 0.01, label: 'Hand wobble' },
    uCross: { type: 'float', value: 0.55, min: 0.1, max: 0.95, step: 0.01, label: 'Cross-hatch from' },
    uContrast: { type: 'float', value: 1.2, min: 0.4, max: 3, step: 0.05, label: 'Contrast' },
    uGrain: { type: 'float', value: 0.08, min: 0, max: 0.3, step: 0.01, label: 'Paper grain' },
    uOutlineColor: { type: 'color', value: '#2b1d14', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uInk;
uniform float uDensity;
uniform float uAngle;
uniform float uWobble;
uniform float uCross;
uniform float uContrast;
uniform float uGrain;

// 1 on a line, 0 between lines; w = line width as a fraction of spacing.
float lineMask(float v, float w) {
  float f = abs(fract(v) - 0.5) * 2.0;
  float fw = fwidth(v);
  float aa = fw * 2.0 + 1e-4;
  float m = 1.0 - smoothstep(w - aa, w + aa, f);
  // lines denser than pixels fade to their average tone instead of shimmering
  return mix(m, w, smoothstep(0.35, 0.9, fw));
}

void main() {
  NPR s = nprSetup();

  float tone = pow(clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0), uContrast);
  tone = min(1.0, tone + pow(s.ndh, 40.0) * 0.6);
  float dark = 1.0 - tone;

  vec3 op = vObjPos;
  vec3 wob = vec3(fbm(op * 1.7), fbm(op * 1.7 + 11.3), fbm(op * 1.7 + 23.1)) - 0.47;
  op += wob * uWobble;

  float ca = cos(uAngle), sa = sin(uAngle);
  vec3 d1 = normalize(vec3(sa, ca, 0.25));
  vec3 d2 = normalize(vec3(ca, -sa * 0.3, 0.8));

  float ink = lineMask(dot(op, d1) * uDensity, clamp(dark * 1.1 - 0.05, 0.0, 1.0));
  float dark2 = clamp((dark - uCross) / (1.0 - uCross), 0.0, 1.0);
  ink = max(ink, lineMask(dot(op, d2) * uDensity * 1.1, dark2 * 0.9));

  vec3 paper = uPaper * (1.0 - uGrain * vnoise(vec3(screenPx() * 0.7, 0.0)));
  vec3 col = mix(paper, uInk, ink);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
