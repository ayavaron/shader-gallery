import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'thermal-cam',
  name: 'Thermal Camera',
  family: 'Signals & abstraction',
  tagline: 'Iron-palette false colour from lighting plus drifting body heat, with sensor grain',
  concepts: ['false-colour palette lookup', 'light-driven heat', 'animated body-heat fbm', 'cool-rim falloff', 'screen-space sensor noise', 'scanline and level banding'],
  perf: 'Cheap: 2 fbm taps and a palette lookup.',
  background: '#0a0418',
  floor: { uBody: 0.25, uGain: 0.8, uBias: 0.04, uBands: 0 },
  params: {
    uGain: { type: 'float', value: 1.0, min: 0.3, max: 1.6, step: 0.01, label: 'Gain' },
    uBias: { type: 'float', value: 0.1, min: -0.2, max: 0.4, step: 0.01, label: 'Level offset' },
    uBody: { type: 'float', value: 0.6, min: 0, max: 1.2, step: 0.01, label: 'Body heat' },
    uBodyScale: { type: 'float', value: 1.4, min: 0.4, max: 4, step: 0.05, label: 'Body heat scale' },
    uBodySpeed: { type: 'float', value: 0.12, min: 0, max: 0.6, step: 0.01, label: 'Body heat drift' },
    uBands: { type: 'float', value: 14, min: 0, max: 40, step: 1, label: 'Colour levels (0 = smooth)' },
    uSensor: { type: 'float', value: 0.07, min: 0, max: 0.25, step: 0.005, label: 'Sensor noise' },
    uScan: { type: 'float', value: 0.22, min: 0, max: 0.6, step: 0.01, label: 'Scanline' },
    uOutlineColor: { type: 'color', value: '#1b0a3e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.4, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uGain;
uniform float uBias;
uniform float uBody;
uniform float uBodyScale;
uniform float uBodySpeed;
uniform float uBands;
uniform float uSensor;
uniform float uScan;

// "ironbow" palette in sRGB
vec3 iron(float t) {
  const vec3 P[7] = vec3[7](
    vec3(0.01, 0.00, 0.06),
    vec3(0.14, 0.02, 0.38),
    vec3(0.45, 0.04, 0.55),
    vec3(0.80, 0.14, 0.38),
    vec3(0.98, 0.42, 0.08),
    vec3(1.00, 0.85, 0.22),
    vec3(1.00, 1.00, 0.88)
  );
  float x = clamp(t, 0.0, 0.9999) * 6.0;
  int i = int(floor(x));
  return mix(P[i], P[i + 1], smoothstep(0.0, 1.0, fract(x)));
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();
  float T = uTime;

  // slow metabolic field, drifting through the object
  vec3 bp = vObjPos * uBodyScale + vec3(0.0, T * uBodySpeed, T * uBodySpeed * 0.6);
  float body = fbm(bp);
  body = clamp((body - 0.22) / 0.5, 0.0, 1.0);
  float pulse = 0.5 + 0.5 * sin(T * 0.7 + body * 6.0);

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float lit = wrap * wrap * (3.0 - 2.0 * wrap);

  float heat = 0.5 * lit + uBody * 0.55 * (body * 0.85 + 0.15 * pulse);
  heat += 0.28 * pow(s.ndh, 14.0);                  // hot reflected spot
  heat *= mix(0.55, 1.0, pow(s.ndv, 0.55));         // skin cools toward the silhouette
  heat = heat * uGain + uBias;

  // sensor noise: per-pixel grain and per-row banding, refreshed ~30 fps
  float frame = floor(T * 30.0);
  float g = hash13(vec3(floor(px), frame)) - 0.5;
  float r = hash13(vec3(floor(px.y), frame, 9.0)) - 0.5;
  heat += g * uSensor + r * uSensor * 0.45;

  if (uBands > 1.5) heat = floor(heat * uBands + 0.5) / uBands;

  vec3 col = iron(clamp(heat, 0.0, 1.0));
  col *= 1.0 - uScan * 0.5 * (0.5 + 0.5 * sin(px.y * 2.0943951));
  col *= 0.94 + 0.06 * sin(px.y * 0.05 - T * 1.5);   // slow rolling shutter band

  gl_FragColor = vec4(srgbToLinear(col), 1.0);
  #include <colorspace_fragment>
}
`,
};
