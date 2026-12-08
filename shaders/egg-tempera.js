import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'egg-tempera',
  name: 'Egg Tempera Icon',
  family: 'Painterly',
  tagline: 'Panel-icon modelling: green underpaint, fine coloured hatching up to the light, and gold lines on the highest ridges',
  concepts: ['verdaccio underpainting showing in shadow', 'coloured hatch strokes whose width follows the light', 'crossed shadow hatching', 'metallic gold highlight lines (chrysography)', 'satin egg sheen', 'hull outline'],
  perf: 'Moderate: five value-noise per pixel plus four hatch sets.',
  background: '#c4a155',
  floor: { uBase: '#a98a48', uUnder: '#927e44', uLight: '#b3954f', uShadow: '#8a7440', uGoldLines: 0.0, uHatch: 5, uStroke: 0.3 },
  params: {
    uBase: { type: 'color', value: '#b23a34', label: 'Robe colour' },
    uUnder: { type: 'color', value: '#46583c', label: 'Underpaint (verdaccio)' },
    uLight: { type: 'color', value: '#f6dcae', label: 'Light strokes' },
    uShadow: { type: 'color', value: '#33182c', label: 'Shadow strokes' },
    uGold: { type: 'color', value: '#e2b445', label: 'Gold' },
    uHatch: { type: 'float', value: 17, min: 5, max: 45, step: 0.5, label: 'Strokes per unit' },
    uStroke: { type: 'float', value: 1.0, min: 0.2, max: 1.6, step: 0.01, label: 'Stroke weight' },
    uGoldLines: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Gold lines' },
    uOutlineColor: { type: 'color', value: '#2b1a14', label: 'Drawing line' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 5, step: 0.1, label: 'Line (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBase;
uniform vec3 uUnder;
uniform vec3 uLight;
uniform vec3 uShadow;
uniform vec3 uGold;
uniform float uHatch;
uniform float uStroke;
uniform float uGoldLines;

// parallel brush strokes: planes slicing the object, dropped where they would lie flat on the surface
float hatchSet(vec3 p, vec3 d, vec3 n0, float freq, float wid, float wob) {
  float u = dot(p, d) * freq + wob;
  float fw = fwidth(u);
  float ln = abs(fract(u) - 0.5) * 2.0;
  wid *= 1.0 - smoothstep(0.55, 0.85, abs(dot(n0, d)));
  float aa = min(fw * 2.0, 0.6) + 0.03;
  return (1.0 - smoothstep(wid - aa, wid + aa, ln)) * step(0.02, wid) * (1.0 - smoothstep(0.4, 0.8, fw));
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 n0 = normalize(vObjNormal);
  const vec3 D1 = vec3(0.62, 0.69, 0.37);
  const vec3 D2 = vec3(0.40, 0.83, 0.39);
  const vec3 D3 = vec3(-0.58, 0.58, 0.57);
  const vec3 D4 = vec3(0.17, 0.33, 0.93);

  float t = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float wob = vnoise(p * 4.0) * 1.3;
  // strokes are short: each line is lifted here and there
  float brk1 = 0.45 + 0.9 * vnoise(vec3(dot(p, D1) * 3.0, dot(p, D3) * 14.0, 1.0));
  float brk2 = 0.45 + 0.9 * vnoise(vec3(dot(p, D3) * 3.0, dot(p, D1) * 14.0, 6.0));

  // flat local colour laid thinly over the green underpainting
  float veil = vnoise(p * 9.0);
  vec3 col = mix(uUnder, uBase, smoothstep(0.2, 0.55, t + (veil - 0.5) * 0.12));
  col *= 0.94 + 0.1 * veil;

  // shadows: two crossed sets of dark strokes
  float ws = uStroke * 0.62 * smoothstep(0.5, 0.08, t);
  col = mix(col, uShadow, 0.8 * hatchSet(p, D3, n0, uHatch, ws * brk2, wob));
  col = mix(col, uShadow, 0.6 * hatchSet(p + 2.0, D4, n0, uHatch * 0.9, ws * smoothstep(0.35, 0.05, t), -wob));

  // lights: pale strokes that widen and merge toward the light, crossed at a shallow angle
  float wl = uStroke * 0.7 * smoothstep(0.5, 0.95, t);
  col = mix(col, mix(uBase, uLight, 0.7), 0.85 * hatchSet(p, D1, n0, uHatch, wl * brk1, wob));
  col = mix(col, uLight, 0.85 * hatchSet(p + 5.0, D2, n0, uHatch * 1.1, wl * smoothstep(0.7, 1.0, t) * brk1, wob));

  // chrysography: fine gold lines on the highest ridges, and they shine like metal
  float wg = uGoldLines * 0.42 * smoothstep(0.74, 0.97, t + pow(s.ndh, 6.0) * 0.2);
  float gl = hatchSet(p + 9.0, D4, n0, uHatch * 0.55, wg, wob * 0.5);
  vec3 gold = uGold * (0.55 + 0.9 * pow(s.ndh, 5.0)) + vec3(1.0, 0.95, 0.8) * pow(s.ndh, 50.0) * 0.9;
  col = mix(col, gold, gl);

  // egg binder dries to a faint satin
  col += uLightColor * pow(s.ndh, 18.0) * 0.05;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
