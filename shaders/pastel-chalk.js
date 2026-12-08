import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'pastel-chalk',
  name: 'Soft Pastel',
  family: 'Painterly',
  tagline: 'Chalk catching on the tooth of tinted paper, with complementary colour scumbled into the shadows',
  concepts: ['screen-space paper tooth as a pigment threshold', 'pressure from tone (more pigment fills more peaks)', 'three layered sticks: shadow, body, light', 'object-space directional strokes', 'paper left bare at the rim'],
  perf: 'Moderate: seven value-noise per pixel.',
  background: '#4d5c66',
  floor: { uChalk: '#7d8c8c', uShadow: '#3e5570', uLight: '#b9c2b4', uPressure: 0.5, uStrokeScale: 8 },
  params: {
    uPaper: { type: 'color', value: '#4d5c66', label: 'Paper' },
    uChalk: { type: 'color', value: '#f0846a', label: 'Body stick' },
    uLight: { type: 'color', value: '#fff0c4', label: 'Light stick' },
    uShadow: { type: 'color', value: '#2f63b8', label: 'Shadow stick (complement)' },
    uPressure: { type: 'float', value: 1.0, min: 0.2, max: 1.6, step: 0.01, label: 'Pressure' },
    uTooth: { type: 'float', value: 1.0, min: 0.3, max: 2.5, step: 0.05, label: 'Tooth size' },
    uStrokes: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Stroke streaks' },
    uStrokeScale: { type: 'float', value: 18, min: 4, max: 50, step: 0.5, label: 'Stroke fineness' },
    uRimFade: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Bare paper at rim' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uChalk;
uniform vec3 uLight;
uniform vec3 uShadow;
uniform float uPressure;
uniform float uTooth;
uniform float uStrokes;
uniform float uStrokeScale;
uniform float uRimFade;

float streak(vec3 p, vec3 d, float freq, float squash) {
  return vnoise((p - d * dot(p, d) * (1.0 - squash)) * freq);
}
// how much of the tooth a given pressure fills
float fill(float pressure, float tooth) {
  float thr = 1.02 - pressure * 1.05;
  return smoothstep(thr - 0.09, thr + 0.09, tooth);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec2 px = screenPx() / uTooth;

  // paper tooth: peaks near 1 take pigment first
  float tooth = vnoise(vec3(px * 0.5, 3.0)) * 0.4 + vnoise(vec3(px * 1.3, 9.0)) * 0.35 + vnoise(vec3(px * 2.9, 5.0)) * 0.25;
  tooth = clamp((tooth - 0.5) * 1.7 + 0.5, 0.0, 1.0);

  // stick strokes: each layer is laid in its own direction
  float k1 = streak(p, vec3(0.62, 0.70, 0.35), uStrokeScale, 0.06);
  float k2 = streak(p + 4.0, vec3(-0.55, 0.60, 0.58), uStrokeScale * 0.8, 0.06);
  float k3 = streak(p + 9.0, vec3(0.30, 0.85, -0.43), uStrokeScale * 1.2, 0.08);

  float t = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float fres = 1.0 - s.ndv;
  float rim = 1.0 - uRimFade * smoothstep(0.55, 1.0, fres);
  float pr = uPressure * rim;

  float aS = pr * smoothstep(0.62, 0.12, t) * 0.95 * mix(1.0, 0.2 + 1.3 * k2, uStrokes);
  float aB = pr * smoothstep(0.25, 0.6, t) * 0.92 * mix(1.0, 0.3 + 1.2 * k1, uStrokes);
  float aL = pr * (smoothstep(0.8, 1.0, t) * 0.8 + pow(s.ndh, 14.0) * 0.6) * mix(1.0, 0.4 + 1.1 * k3, uStrokes);

  vec3 col = uPaper * (0.92 + 0.16 * tooth);
  col = mix(col, uShadow, fill(aS, tooth) * 0.92);
  // a lighter pass where body and shadow meet, the two sticks dragged into each other
  float aM = pr * smoothstep(0.2, 0.42, t) * smoothstep(0.62, 0.42, t) * (0.5 + k1);
  col = mix(col, mix(uShadow, uChalk, 0.5), fill(aM, tooth) * 0.6);
  col = mix(col, uChalk, fill(aB, tooth) * 0.95);
  col = mix(col, uLight, fill(aL, tooth));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
