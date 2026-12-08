import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ebru-marbling',
  name: 'Ebru Marbling',
  family: 'Painterly',
  tagline: 'Turkish paper marbling: floated colours raked into feathered bands with hairline veins, wrapped round the form',
  concepts: ['parallel colour lanes stirred, then combed into feathers (gel-git rake)', 'banded four-colour palette with anti-aliased hairline veins', 'floated stone drops with rims', 'shadow as a tinted glaze, not black', 'burnished paper sheen'],
  perf: 'Moderate: one fbm + one value-noise + two hashes per pixel.',
  background: '#ece2cc',
  floor: { uCol1: '#cfc8b6', uCol2: '#ded3bf', uCol3: '#e6ddc8', uCol4: '#d3d5c6', uScale: 0.45, uStones: 0.0, uBands: 6 },
  params: {
    uCol1: { type: 'color', value: '#1c3d70', label: 'Colour 1' },
    uCol2: { type: 'color', value: '#c5442e', label: 'Colour 2' },
    uCol3: { type: 'color', value: '#e2b03a', label: 'Colour 3' },
    uCol4: { type: 'color', value: '#2c7c6c', label: 'Colour 4' },
    uVein: { type: 'color', value: '#f4ead2', label: 'Veins' },
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 5, step: 0.05, label: 'Pattern scale' },
    uBands: { type: 'float', value: 11, min: 3, max: 24, step: 0.5, label: 'Bands' },
    uComb: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.05, label: 'Rake' },
    uSwirl: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.05, label: 'Swirl' },
    uStones: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Stone drops' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uCol1;
uniform vec3 uCol2;
uniform vec3 uCol3;
uniform vec3 uCol4;
uniform vec3 uVein;
uniform float uScale;
uniform float uBands;
uniform float uComb;
uniform float uSwirl;
uniform float uStones;

float tri(float x) { return abs(fract(x) - 0.5) * 2.0; }

void main() {
  NPR s = nprSetup();
  vec3 q = vObjPos * uScale;

  // colours are laid in parallel lanes, the bath is stirred a little, then a comb is drawn across the lanes
  float sw = fbm(q * 0.8 + 2.0) - 0.47;
  float lane = dot(q, vec3(0.22, 0.95, 0.24)) + sw * 0.9 * uSwirl;
  float c1 = dot(q, vec3(0.93, -0.12, 0.34));
  float c2 = dot(q, vec3(-0.36, 0.1, 0.93));
  // each tooth drags a sharp feather; a second, wider pass bends the feathers back
  float teeth = pow(abs(sin(c1 * 5.5 + sw * 1.5)), 0.6) + 0.6 * pow(abs(sin(c2 * 4.3 + 1.0)), 0.6);
  lane += uComb * 0.3 * teeth + uComb * 0.14 * sin(c1 * 1.7 + c2 * 1.3);
  q += vec3(0.0, lane, 0.0) * 0.5;

  // floated colour: the lanes become bands
  float band = lane * uBands * 0.55 + 40.0;
  float idx = floor(band);
  float fb = band - idx;
  float sel = mod(idx, 4.0);
  vec3 ink = sel < 0.5 ? uCol1 : (sel < 1.5 ? uCol3 : (sel < 2.5 ? uCol2 : uCol4));
  // each band is denser at one side, the way a drop spreads
  ink *= 0.84 + 0.26 * fb;
  // every other pass of the sequence is paler, so the rhythm is not a plain repeat
  ink = mix(ink, uVein, 0.22 * step(4.0, mod(idx, 8.0)));

  // hairline veins where bands meet
  float bw = fwidth(band) + 1e-4;
  float vein = 1.0 - smoothstep(0.045, 0.045 + bw * 1.5, min(fb, 1.0 - fb));
  vein *= 1.0 - smoothstep(0.5, 1.2, bw);
  vec3 col = mix(ink, uVein, vein * 0.9);

  // stones: late drops that sat on top and were only half pulled by the rake
  vec3 sq = mix(vObjPos * uScale, q, 0.55) * 3.1;
  vec3 sc = floor(sq);
  vec3 hh = hash33(sc);
  vec3 sf = sq - sc - 0.5 - (hh - 0.5) * 0.4;
  float sd = length(sf);
  float rad = 0.3 * hh.z * step(1.0 - uStones * 0.7, hash13(sc + 2.2));
  float sa = min(fwidth(sd), 0.2) + 1e-4;
  float stone = (1.0 - smoothstep(rad - sa, rad + sa, sd)) * step(0.02, rad);
  float rim = stone * smoothstep(rad - 0.05 - sa, rad - 0.05 + sa, sd);
  vec3 stoneCol = hh.x < 0.5 ? uVein : (hh.x < 0.75 ? uCol3 : uCol2);
  col = mix(col, stoneCol, stone * 0.92);
  col = mix(col, uCol1, rim * 0.55);

  // the sheet on the form: shadow is a cool glaze, light keeps the colours clean
  float lit = smoothstep(-0.35, 0.6, s.ndl);
  vec3 glaze = mix(vec3(0.36, 0.38, 0.52), vec3(1.0), lit);
  col *= glaze;
  col *= 1.0 - 0.18 * pow(1.0 - s.ndv, 3.0);
  // burnished with a stone: a low even sheen
  col += uLightColor * (0.1 * pow(s.ndh, 14.0) + 0.1 * pow(s.ndh, 90.0));
  // paper fibre
  col *= 0.97 + 0.06 * vnoise(vObjPos * 60.0);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
