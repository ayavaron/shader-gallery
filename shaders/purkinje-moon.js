import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'purkinje-moon',
  name: 'Purkinje Moonlight',
  family: 'Light & optics',
  tagline: 'Night vision: reds die to black and blue-greens glow as the light fades, with soft edges, rod grain and a silver rim',
  concepts: ['Purkinje shift (photopic to scotopic luminance)', 'two-pigment patches', 'acuity loss in the dark', 'rod-noise grain', 'silver rim light', 'moon highlight with halo'],
  perf: 'Light: one fbm and one hash per pixel.',
  background: '#050915',
  floor: { uWarm: '#5a4a4a', uCool: '#3a5560', uSilver: 0.2, uHalo: 0.0, uScale: 0.5 },
  params: {
    uWarm: { type: 'color', value: '#f0553a', label: 'Warm pigment' },
    uCool: { type: 'color', value: '#2aa58e', label: 'Cool pigment' },
    uMoon: { type: 'color', value: '#a9c8ff', label: 'Moonlight' },
    uNight: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Dark adaptation' },
    uScale: { type: 'float', value: 1.5, min: 0.3, max: 6, step: 0.05, label: 'Patch scale' },
    uBlur: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Acuity loss' },
    uSilver: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.02, label: 'Silver rim' },
    uHalo: { type: 'float', value: 0.7, min: 0, max: 2, step: 0.02, label: 'Moon halo' },
    uGrain: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.02, label: 'Rod grain' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uWarm;
uniform vec3 uCool;
uniform vec3 uMoon;
uniform float uNight;
uniform float uScale;
uniform float uBlur;
uniform float uSilver;
uniform float uHalo;
uniform float uGrain;

void main() {
  NPR s = nprSetup();

  float wrap = clamp(s.ndl * 0.6 + 0.4, 0.0, 1.0);
  float E = wrap * wrap;                                   // how much light reaches the surface
  // k = 1: cones (colour, sharp).  k = 0: rods (blue-green sensitive, colourless, blurry)
  float lo = mix(0.05, 0.55, uNight);
  float k = smoothstep(lo, lo + 0.4, E);

  // two pigments in patches; their edges go soft where the rods take over
  float pn = fbm(vObjPos * uScale + 3.0);
  float ew = fwidth(pn) * 1.5 + 0.004 + uBlur * 0.09 * (1.0 - k);
  float m = smoothstep(0.47 - ew, 0.47 + ew, pn);
  vec3 albedo = mix(uCool, uWarm, m);

  // cones: the coloured, lit image
  vec3 photopic = albedo * (0.12 + 0.95 * E) * mix(vec3(1.0), uMoon, 0.25);
  // rods: luminance peaks near 507 nm, so red reads black and blue-green reads bright
  float Ys = dot(albedo, vec3(0.015, 0.62, 0.50));
  vec3 scotopic = mix(uMoon, vec3(0.45, 0.85, 1.0), 0.3) * Ys * (0.4 + 0.9 * E) * 1.15;
  vec3 col = mix(scotopic, photopic, k);

  // silver rim and the moon's own reflection with a soft halo
  float fres = pow(1.0 - s.ndv, 3.0);
  col += uMoon * fres * uSilver * (0.18 + 0.5 * smoothstep(-0.5, 0.6, s.ndl));
  float g = pow(s.ndh, 260.0);
  float ga = fwidth(g) + 1e-4;
  col += vec3(0.95, 0.97, 1.0) * smoothstep(0.5 - ga, 0.5 + ga, g) * min(uHalo * 1.5, 0.9);
  col += uMoon * pow(s.ndh, 9.0) * 0.16 * uHalo;

  // rod noise: the dark image swims
  float gr = hash13(vec3(floor(screenPx() * 0.75), floor(uTime * 14.0))) - 0.5;
  col += uMoon * gr * uGrain * 0.05 * (1.0 - 0.8 * k);

  gl_FragColor = vec4(max(col, 0.0) * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
