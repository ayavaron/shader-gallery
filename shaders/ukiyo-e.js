import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ukiyo-e',
  name: 'Ukiyo-e Woodblock',
  family: 'Painterly',
  tagline: 'Flat block colours under a keyblock line, with bokashi fade, wood grain and a slipped register',
  concepts: ['flat two-plate cel colour with overprint strip', 'height-driven bokashi gradient', 'screen-space wood grain and baren mottle', 'fresnel keyblock line + hull outline', 'view-space misregistration gap', 'unprinted paper highlight'],
  perf: 'Light: four value-noise per pixel.',
  background: '#ead9b5',
  floor: { uColor: '#cdbf96', uShadow: '#7f95a3', uBokashiAmount: 0.0, uKeyLine: 0.0, uHighlight: 0.0, uMisregister: 0.0, uGrain: 0.7 },
  params: {
    uPaper: { type: 'color', value: '#ead9b5', label: 'Paper' },
    uColor: { type: 'color', value: '#d8623f', label: 'Colour block' },
    uShadow: { type: 'color', value: '#2b4a78', label: 'Shadow block' },
    uInk: { type: 'color', value: '#1d1a22', label: 'Keyblock ink' },
    uBokashiAmount: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Bokashi fade' },
    uGrain: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Wood grain' },
    uMisregister: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Misregistration' },
    uHighlight: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Unprinted highlight' },
    uKeyLine: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Inner key line' },
    uOutlineColor: { type: 'color', value: '#1d1a22', label: 'Keyblock outline' },
    uOutlineWidth: { type: 'float', value: 2.0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uColor;
uniform vec3 uShadow;
uniform vec3 uInk;
uniform float uBokashiAmount;
uniform float uGrain;
uniform float uMisregister;
uniform float uKeyLine;
uniform float uHighlight;

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();
  vec3 nv = normalize((viewMatrix * vec4(s.N, 0.0)).xyz);

  // two colour plates: the shadow plate overlaps the colour plate in a thin overprinted strip
  float t = s.ndl;
  float w = fwidth(t) + 1e-4;
  float lit = smoothstep(0.02 - w, 0.02 + w, t);
  float over = lit * (1.0 - smoothstep(0.1 - w, 0.1 + w, t));
  vec3 col = mix(uShadow, uColor, lit);
  col = mix(col, uColor * uShadow * 2.2, over * 0.85);

  // bokashi: ink wiped to a gradient on the block, deepest at the top of each form
  float bk = smoothstep(0.75, 2.15, vWorldPos.y) * uBokashiAmount;
  col = mix(col, uShadow * 0.5, bk * mix(0.55, 0.9, lit));

  // highlight is simply not printed
  float hl = pow(s.ndh, 40.0) * uHighlight * 2.0;
  float hw = fwidth(hl) + 1e-4;
  col = mix(col, uPaper, smoothstep(0.5 - hw, 0.5 + hw, hl));

  // wood grain of the block (print space) and uneven baren pressure
  float warp = vnoise(vec3(px * 0.011, 0.0)) * 46.0 + vnoise(vec3(px.x * 0.004, px.y * 0.05, 3.0)) * 9.0;
  float rings = sin((px.y * 0.55 + warp) * 1.25);
  float grain = smoothstep(-0.3, 0.9, rings);
  float fine = vnoise(vec3(px.x * 0.06, px.y * 1.1, 7.0));
  float baren = vnoise(vec3(px * 0.03, 11.0));
  float thinInk = uGrain * (0.16 * grain + 0.08 * fine) + 0.12 * (baren - 0.5);
  col = mix(col, uPaper, clamp(thinInk, 0.0, 1.0));

  // misregistration: the colour blocks sit a little off the key block, so a sliver of bare paper shows inside the line on one side
  float side = dot(nv.xy, vec2(0.75, 0.66));
  float edgeD = s.ndv;
  float ew = fwidth(edgeD) + 1e-4;
  float m = uMisregister * 0.36;
  float gap = (1.0 - smoothstep(m - ew, m + ew, edgeD)) * smoothstep(0.25, 0.6, side) * step(0.001, uMisregister);
  col = mix(col, uPaper * (1.0 - 0.05 * grain), gap);

  // inner key line where the form turns away
  float k = uKeyLine * 0.22;
  float key = (1.0 - smoothstep(k - ew, k + ew, edgeD)) * step(0.001, uKeyLine);
  col = mix(col, uInk, key * (0.9 - 0.25 * uGrain * grain));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
