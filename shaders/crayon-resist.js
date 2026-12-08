import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'crayon-resist',
  name: 'Crayon Resist',
  family: 'Painterly',
  tagline: 'Waxy crayon scribbles shrugging off a dark watercolour wash that pools around them',
  concepts: ['object-space scribble lines, direction per region', 'wax grain on paper tooth', 'Beer-Lambert wash masked by the wax (resist)', 'wash pooling at wax edges + beading', 'scribble pressure from light'],
  perf: 'Moderate: one fbm + six value-noise + two hashes per pixel.',
  background: '#f4eee0',
  floor: { uScribble: 4, uPatch: 0.4, uWashDepth: 0.2, uPressure: 0.1, uPool: 0.3, uWash: '#6f86ad', uWax1: '#f3ead0', uWax2: '#f1dcd8', uWax3: '#dcebe2' },
  params: {
    uPaper: { type: 'color', value: '#f6f1e4', label: 'Paper' },
    uWax1: { type: 'color', value: '#ffcf33', label: 'Crayon 1' },
    uWax2: { type: 'color', value: '#ff6f91', label: 'Crayon 2' },
    uWax3: { type: 'color', value: '#5fd6c0', label: 'Crayon 3' },
    uWash: { type: 'color', value: '#22357a', label: 'Watercolour wash' },
    uWashDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Wash depth' },
    uScribble: { type: 'float', value: 13, min: 3, max: 40, step: 0.5, label: 'Scribble density' },
    uPressure: { type: 'float', value: 0.5, min: 0.1, max: 1, step: 0.01, label: 'Crayon pressure' },
    uPatch: { type: 'float', value: 1.6, min: 0.3, max: 5, step: 0.05, label: 'Regions per unit' },
    uPool: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Pooling at wax' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uWax1;
uniform vec3 uWax2;
uniform vec3 uWax3;
uniform vec3 uWash;
uniform float uWashDepth;
uniform float uScribble;
uniform float uPressure;
uniform float uPatch;
uniform float uPool;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // regions: each gets its own scribble direction and crayon
  float warp = vnoise(p * 1.9);
  vec3 rp = p * uPatch + (warp - 0.5) * vec3(1.4, -1.1, 1.2);
  vec3 cell = floor(rp);
  vec3 h3 = hash33(cell);
  vec3 d = normalize(h3 * 2.0 - 1.0 + 1e-3);
  float pickC = hash13(cell + 9.1);
  vec3 waxCol = pickC < 0.4 ? uWax1 : (pickC < 0.72 ? uWax2 : uWax3);

  // scribble: wobbly parallel passes, pressed harder in the light
  float wob = vnoise(p * 4.5 + 2.0);
  float u = dot(p, d) * uScribble + (wob - 0.5) * 0.9;
  float line = abs(fract(u) - 0.5) * 2.0;
  float t = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float pn = vnoise(p * 1.4 + 8.0);
  // the crayon misses patches entirely; lighter pressure misses more
  float press = uPressure * (0.45 + 0.75 * t) * (0.7 + 0.6 * pn) * smoothstep(1.0 - uPressure * 1.2, 1.25 - uPressure * 1.2, pn + 0.45);
  float aa = fwidth(u) * 2.0 + 0.02;
  float core = 1.0 - smoothstep(press - aa, press + aa, line);
  float halo = 1.0 - smoothstep(press, press + 0.3 + aa, line);
  // wax skips the paper's valleys
  float grain = vnoise(p * 85.0) * 0.6 + vnoise(p * 31.0) * 0.4;
  float wax = core * smoothstep(0.22, 0.5, grain + press * 0.45);

  // the wash: darker in shadow, blooming, refused by wax, pooled against its edges
  float bloom = fbm(p * 2.3 + 1.0) - 0.47;
  float dw = (0.3 + 1.0 * smoothstep(0.75, 0.15, t) + bloom * 0.7) * uWashDepth;
  dw = max(dw, 0.0);
  float pool = halo * (1.0 - core);
  dw *= 1.0 + uPool * 0.9 * pool;
  dw *= 1.0 - 0.94 * wax;
  // beads of wash left sitting on the wax
  float bead = smoothstep(0.8, 0.86, vnoise(p * 37.0 + 5.0)) * wax;
  dw += bead * 0.9 * uWashDepth;
  dw *= 1.0 + 0.35 * (grain - 0.5);

  vec3 col = uPaper;
  col = mix(col, waxCol, wax * 0.93);
  col *= pow(max(uWash, 1e-3), vec3(dw));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
