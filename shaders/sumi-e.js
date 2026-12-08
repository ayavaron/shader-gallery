import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sumi-e',
  name: 'Sumi-e Ink Wash',
  family: 'Painterly',
  tagline: 'Bleeding grey ink washes, a dry-brush contour that runs out, and mostly empty rice paper',
  concepts: ['three ink dilutions on noise-bled thresholds', 'wet-edge darkening', 'fresnel contour stroke with pressure falloff', 'kasure dry-brush streaks along the silhouette', 'screen-space rice-paper fibres', 'paper reserve in the light'],
  perf: 'Moderate: two fbm + five value-noise per pixel.',
  background: '#f0eadb',
  floor: { uEmpty: 0.78, uContour: 0.0, uBleed: 1.0 },
  params: {
    uPaper: { type: 'color', value: '#f0eadb', label: 'Rice paper' },
    uInk: { type: 'color', value: '#14161c', label: 'Ink' },
    uEmpty: { type: 'float', value: 0.3, min: 0.1, max: 0.9, step: 0.01, label: 'Empty paper' },
    uBleed: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.05, label: 'Wash bleed' },
    uScale: { type: 'float', value: 2.0, min: 0.5, max: 6, step: 0.05, label: 'Bleed scale' },
    uContour: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.05, label: 'Contour stroke' },
    uWidth: { type: 'float', value: 0.3, min: 0.08, max: 0.6, step: 0.01, label: 'Stroke width' },
    uDry: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Dry brush (kasure)' },
    uFibre: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Paper fibres' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uInk;
uniform float uEmpty;
uniform float uBleed;
uniform float uScale;
uniform float uContour;
uniform float uWidth;
uniform float uDry;
uniform float uFibre;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec2 px = screenPx();

  float n1 = fbm(p * uScale) - 0.47;
  float n2 = vnoise(p * uScale * 4.3 + 3.0) - 0.5;
  float dark = 0.5 - s.ndl * 0.5;

  // three dilutions of ink; each threshold wanders so the washes bleed into each other
  float f = dark - uEmpty + (n1 * 0.55 + n2 * 0.12) * uBleed;
  float soft = 0.1 + 0.12 * uBleed;
  float w1 = smoothstep(0.0, soft, f);
  float w2 = smoothstep(0.0, soft * 1.3, f - 0.17);
  float w3 = smoothstep(0.0, soft, f - 0.36 - n2 * 0.1);
  float D = w1 * (0.22 + 0.5 * w1 * (1.0 - w1))   // pale wash with a pooled edge
          + w2 * (0.38 + 0.35 * w2 * (1.0 - w2))
          + w3 * 1.0;

  // contour stroke: a loaded brush following the silhouette, pressed harder in shadow
  float fres = 1.0 - s.ndv;
  float edge0 = 1.0 - uWidth + n1 * 0.22;
  float stroke = smoothstep(edge0, edge0 + 0.07, fres);
  float load = smoothstep(-0.25, 0.45, dark - 0.35 + fbm(p * 0.9 + 6.0) - 0.47);
  // kasure: bristles split where the brush runs dry, leaving streaks that follow the edge
  float bristles = vnoise(vec3(fres * 46.0, dot(p, vec3(0.9, 0.5, 0.7)) * 1.6, 2.0));
  float dryness = clamp(uDry * (0.9 - load * 0.7 + n1 * 0.9), 0.0, 1.0);
  float kas = smoothstep(dryness - 0.12, dryness + 0.12, bristles + 0.12);
  stroke *= mix(1.0, kas, step(0.001, uDry)) * mix(0.75, 1.0, load);
  D += stroke * 1.9 * uContour;

  // ink settles into the paper: slight granulation
  float tooth = vnoise(vec3(px * 0.8, 1.0));
  D *= 1.0 + 0.35 * (tooth - 0.5);

  // rice paper: long pale and dark fibres at two angles
  vec2 r1 = vec2(px.x * 0.94 + px.y * 0.34, -px.x * 0.34 + px.y * 0.94);
  vec2 r2 = vec2(px.x * 0.5 - px.y * 0.87, px.x * 0.87 + px.y * 0.5);
  float fa = smoothstep(0.74, 0.82, vnoise(vec3(r1.x * 0.035, r1.y * 0.75, 4.0)));
  float fb = smoothstep(0.76, 0.84, vnoise(vec3(r2.x * 0.03, r2.y * 0.7, 8.0)));
  vec3 paper = uPaper * (1.0 - uFibre * (0.07 * fa - 0.03 * fb)) * (0.985 + 0.03 * tooth);
  // fibres wick a little extra ink
  D *= 1.0 + uFibre * 0.5 * fa;

  // ink over paper: black at full strength, slightly cool grey when dilute
  float T = exp(-D * 1.75);
  vec3 inkCol = mix(uInk, uInk + vec3(0.0, 0.01, 0.03), 1.0 - T);
  vec3 col = mix(inkCol, paper, T);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
