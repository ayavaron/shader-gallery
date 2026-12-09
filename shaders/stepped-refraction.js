import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a city skyline at dusk all the way round, lit windows, a moon and a wet street below.
const ENV = /* glsl */ `
uniform vec3 uDusk;
uniform vec3 uWindow;

vec3 proceduralEnv(vec3 d) {
  float y = abs(d.y);   // the wet street mirrors everything above it
  vec3 night = vec3(0.05, 0.06, 0.22);
  vec3 col = mix(uDusk, vec3(0.45, 0.12, 0.45), smoothstep(0.0, 0.22, y));
  col = mix(col, night, smoothstep(0.12, 0.6, y));
  col += uDusk * 0.5 * exp(-y * 14.0);
  // moon
  float md = dot(vec3(d.x, y, d.z), normalize(vec3(-0.5, 0.55, 0.67)));
  col = mix(col, vec3(1.0, 0.96, 0.85), smoothstep(0.9955, 0.9965, md));
  col += vec3(0.5, 0.5, 0.7) * 0.25 * pow(max(md, 0.0), 60.0);

  // towers: two rows of lots round the horizon
  float az = atan(d.z, d.x) / 6.28318 + 0.5;
  float el = y / max(length(d.xz), 1e-3);
  for (int k = 0; k < 2; k++) {
    float n = k == 0 ? 22.0 : 38.0;
    float x = az * n;
    float id = floor(x);
    float fx = fract(x);
    float h1 = hash13(vec3(id, n, 3.0));
    float h2 = hash13(vec3(id, n, 9.0));
    float ht = (k == 0 ? 0.2 + 0.5 * h1 * h1 : 0.08 + 0.3 * h1);
    float wd = 0.30 + 0.18 * h2;
    float inX = smoothstep(wd + 0.02, wd - 0.02, abs(fx - 0.5));
    float inY = smoothstep(ht + 0.004, ht - 0.004, el) * step(0.0, el);
    vec3 wall = (k == 0 ? vec3(0.10, 0.09, 0.22) : vec3(0.04, 0.04, 0.11)) + uDusk * 0.06 * (1.0 - el * 2.0);
    // windows
    vec2 wp = vec2((fx - 0.5) / wd * (3.0 + floor(h2 * 3.0)), el * (k == 0 ? 26.0 : 34.0));
    vec2 wi = floor(wp);
    vec2 wf = abs(fract(wp) - 0.5);
    float on = step(0.55, hash13(vec3(wi + id * 7.0, n)));
    float win = on * smoothstep(0.36, 0.26, wf.x) * smoothstep(0.34, 0.22, wf.y);
    // seen small (through a strong bend) the windows melt into an even glow instead of sparkling
    float tiny = smoothstep(0.5, 1.4, max(fwidth(az) * n * 5.0, fwidth(el) * 30.0));
    win = mix(win, 0.16, tiny) * step(el, ht - 0.012);
    vec3 wc = mix(uWindow, vec3(0.75, 0.9, 1.0), step(0.8, hash13(vec3(wi.yx + id, 5.0))));
    wall = mix(wall, wc * 1.25, win);
    col = mix(col, wall, inX * inY);
  }

  // wet street: the mirror image, dimmed, broken into ripples and smeared into streaks
  if (d.y < 0.0) {
    float streak = vnoise(vec3(az * 220.0, 1.0, 2.0));
    float ripple = 0.75 + 0.25 * sin(el * 90.0 + streak * 6.0);
    col = mix(col * vec3(0.42, 0.45, 0.62) * (0.7 + 0.6 * streak) * ripple, vec3(0.03, 0.03, 0.09), smoothstep(0.25, 0.9, y));
  }
  return col;
}
`;

export default {
  id: 'stepped-refraction',
  name: 'Stepped Refraction',
  family: 'Impossible optics',
  tagline: 'Smooth glass that may only bend light in whole steps: the bend restarts at every step, so each ring of the form replays the skyline behind it',
  concepts: ['refraction angle quantised by incidence angle (sawtooth instead of Snell)', 'each step replays the undeviated view and bends it afresh', 'stepped normals for chunky cone highlights and a stepped mirror law', 'bevel line at each jump with fwidth anti-aliasing', 'night-skyline cube map', 'alternating ring tint'],
  perf: 'Light: two environment lookups (two tower rows each).',
  background: '#14142e',
  floor: { uSteps: 9, uBend: 0.9, uGlass: '#2c2f5c', uReflect: 0.4 },
  params: {
    uGlass: { type: 'color', value: '#bfe9ff', label: 'Glass tint' },
    uDusk: { type: 'color', value: '#ff6a5c', label: 'Dusk glow' },
    uWindow: { type: 'color', value: '#ffd27a', label: 'Window light' },
    uSteps: { type: 'float', value: 4, min: 1, max: 16, step: 1, label: 'Steps (edge to centre)' },
    uBend: { type: 'float', value: 1.1, min: 0, max: 3, step: 0.01, label: 'Bend per step' },
    uCarry: { type: 'float', value: 0, min: 0, max: 1, step: 0.01, label: 'Carry-over (1 = ordinary glass)' },
    uRidge: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Step bevel' },
    uReflect: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.01, label: 'Reflection' },
    uOutlineColor: { type: 'color', value: '#07071a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  env: { code: ENV },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uGlass;
uniform float uSteps;
uniform float uBend;
uniform float uCarry;
uniform float uRidge;
uniform float uReflect;

void main() {
  NPR s = nprSetup();
  vec3 I = -s.V;
  float theta = acos(clamp(s.ndv, 0.0, 1.0));        // incidence angle, 0 at the centre
  float stepW = 1.5708 / uSteps;
  float x = theta / stepW;
  float k = floor(x);
  float f = x - k;
  float aa = fwidth(x) + 1e-4;

  // Snell would bend by a smooth function of theta. Here the bend is a sawtooth: it starts
  // again from nothing at every step (uCarry puts the lost part back).
  float bend = uBend * stepW * (f + k * uCarry);
  vec3 T = -s.N + I * dot(s.N, I);                   // toward the inward normal, across the ray
  T = T / max(length(T), 1e-4);
  vec3 d = I * cos(bend) + T * sin(bend);
  // tipped up a little, so the skyline rather than the street fills the glass
  vec3 through = envLookup(normalize(d + vec3(0.0, 0.22, 0.0)));

  // rings alternate a little in tint, like cut steps of different depth
  float odd = step(0.5, fract(k * 0.5));
  through *= mix(vec3(1.0), uGlass, 0.1 + 0.35 * odd) * 1.15;

  // bevel at each jump: a bright lip on the inner side, a dark seat on the outer
  float lip = (1.0 - smoothstep(aa, aa * 2.5 + 0.015, f)) * step(0.5, k);
  float seat = smoothstep(1.0 - aa * 2.5 - 0.05, 1.0 - aa, f);
  float fade = 1.0 - smoothstep(0.3, 0.8, aa);
  through = mix(through, through * 0.35, seat * uRidge * fade);
  through += uGlass * lip * uRidge * fade * 0.3;

  // the mirror law is stepped too: one flat cone per ring
  float tq = (k + 0.5) * stepW;
  vec3 Tn = s.N - s.V * s.ndv;
  Tn = Tn / max(length(Tn), 1e-4);
  vec3 Nq = normalize(s.V * cos(tq) + Tn * sin(tq));
  vec3 refl = envLookup(reflect(I, Nq));
  float F = (0.04 + 0.96 * pow(1.0 - max(dot(Nq, s.V), 0.0), 5.0)) * uReflect;
  vec3 col = mix(through, refl, clamp(F, 0.0, 1.0));

  float sp = max(dot(Nq, s.H), 0.0);
  col += uLightColor * (smoothstep(0.9975, 0.999, sp) * smoothstep(0.9, 0.97, s.ndh) * uReflect + pow(s.ndh, 30.0) * 0.1);
  // the lamp seen through the glass, once per step
  col += uLightColor * pow(max(dot(d, s.L), 0.0), 1500.0) * 1.2 * smoothstep(0.1, -0.2, s.ndl);

  col = col / (1.0 + 0.1 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
