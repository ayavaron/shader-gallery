import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'synthwave-grid',
  name: 'Synthwave Grid',
  family: 'Signals & abstraction',
  tagline: 'Neon world-space grid over dark violet surfaces, a sunset by height and horizon haze',
  concepts: ['world-space neon grid with glow falloff', 'height-driven sunset gradient', 'retro sun slits', 'distance haze', 'fresnel neon rim', 'travelling grid pulse'],
  perf: 'Cheap: no noise, three grid axes.',
  background: '#0a0222',
  floor: { uSpacing: 0.75, uFog: 0.05, uSun: 0.0, uGlow: 1.0 },
  params: {
    uSpacing: { type: 'float', value: 0.5, min: 0.15, max: 2, step: 0.01, label: 'Grid spacing' },
    uLineW: { type: 'float', value: 1.1, min: 0.4, max: 3, step: 0.05, label: 'Line width (px)' },
    uGlow: { type: 'float', value: 1.2, min: 0, max: 3, step: 0.05, label: 'Neon glow' },
    uHeight: { type: 'float', value: 2.4, min: 0.8, max: 5, step: 0.05, label: 'Sunset height' },
    uSun: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Sunset on surfaces' },
    uFog: { type: 'float', value: 0.045, min: 0, max: 0.3, step: 0.005, label: 'Horizon haze' },
    uPulse: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Grid pulse' },
    uGridA: { type: 'color', value: '#ff2bd6', label: 'Grid magenta' },
    uGridB: { type: 'color', value: '#19e8ff', label: 'Grid cyan' },
    uHaze: { type: 'color', value: '#7a1cc4', label: 'Haze' },
    uOutlineColor: { type: 'color', value: '#ff5fe0', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 5, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uSpacing;
uniform float uLineW;
uniform float uGlow;
uniform float uHeight;
uniform float uSun;
uniform float uFog;
uniform float uPulse;
uniform vec3 uGridA;
uniform vec3 uGridB;
uniform vec3 uHaze;

// sunset ramp in sRGB, bottom to top: night violet, plum, hot pink, orange, yellow
vec3 sunset(float t) {
  const vec3 P[5] = vec3[5](
    vec3(0.10, 0.04, 0.30),
    vec3(0.36, 0.07, 0.52),
    vec3(0.95, 0.14, 0.55),
    vec3(1.00, 0.48, 0.20),
    vec3(1.00, 0.86, 0.30)
  );
  float x = clamp(t, 0.0, 0.9999) * 4.0;
  int i = int(floor(x));
  return mix(P[i], P[i + 1], smoothstep(0.0, 1.0, fract(x)));
}

void main() {
  NPR s = nprSetup();
  vec3 wp = vWorldPos;

  // dark surface: sunset by height, mostly swallowed by night, lit by the light
  float ht = clamp(wp.y / uHeight, 0.0, 1.0);
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 sun = sunset(ht);

  // retro sun: horizontal slits that widen toward the bottom
  float sl = fract(wp.y * 7.0);
  float slit = smoothstep(0.0, 0.08, sl - (1.0 - ht) * 0.55 + 0.1);
  float sunMask = uSun * smoothstep(0.05, 0.6, ht);
  vec3 base = vec3(0.025, 0.012, 0.07) * (0.6 + 0.8 * wrap);
  base += sun * (0.2 + 0.7 * wrap * wrap) * sunMask * mix(0.35, 1.0, slit);
  base += sun * 0.06 * wrap;
  base += vec3(1.0, 0.6, 0.95) * pow(s.ndh, 60.0) * 0.5;

  // neon grid: distance in px to the nearest plane of each axis
  vec3 g = wp / uSpacing;
  vec3 gw = fwidth(g) + 1e-5;
  vec3 gd = abs(fract(g - 0.5) - 0.5) / gw;
  // mute axes that run edge-on (their lines compress into a smear)
  vec3 fadeAx = 1.0 - smoothstep(0.15, 0.45, gw);
  fadeAx.y *= smoothstep(0.0002, 0.003, gw.y - 1e-5);   // flat ground has no height lines

  float dh = min(gd.x, gd.z) + 1000.0 * (1.0 - min(fadeAx.x, fadeAx.z));   // lines on the ground
  float dv = gd.y + 1000.0 * (1.0 - fadeAx.y);

  float core = uLineW * 0.5;
  float lh = 1.0 - smoothstep(core - 0.6, core + 0.6, dh);
  float lv = 1.0 - smoothstep(core - 0.6, core + 0.6, dv);
  float glh = exp(-dh * 0.55) * 0.55;
  float glv = exp(-dv * 0.55) * 0.55;

  // a pulse travelling out from the origin along the ground
  float rad = length(wp.xz);
  float pulse = 1.0 + uPulse * 1.2 * exp(-pow(fract(rad * 0.12 - uTime * 0.12) * 8.0 - 1.0, 2.0) * 0.8);

  vec3 cA = srgbToLinear(uGridA.rgb);
  vec3 cB = srgbToLinear(uGridB.rgb);
  // ground lines magenta, vertical slices cyan; both go whiter at the core
  vec3 neon = cA * (lh * 1.6 + glh * uGlow) * pulse + cB * (lv * 1.6 + glv * uGlow);
  neon += vec3(0.5) * (lh * lh + lv * lv) * 0.5;
  neon *= 0.4 + 0.6 * smoothstep(0.0, 1.0, 0.4 + 0.6 * s.ndv);

  vec3 col = srgbToLinear(base) + neon;

  // fresnel rim in cyan
  col += cB * pow(1.0 - s.ndv, 4.0) * 0.5 * uGlow;

  // horizon haze: far and low fades into violet
  float dist = length(cameraPosition - wp);
  float fog = 1.0 - exp(-dist * uFog * (1.0 + 0.6 * exp(-wp.y * 1.2)));
  vec3 hazeCol = mix(srgbToLinear(uHaze), srgbToLinear(vec3(1.0, 0.3, 0.6)), exp(-wp.y * 2.0) * 0.5);
  col = mix(col, hazeCol * 0.3, fog * 0.9);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
