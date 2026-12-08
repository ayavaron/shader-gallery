import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'crt-phosphor',
  name: 'CRT Phosphor',
  family: 'Signals & abstraction',
  tagline: 'Phosphor triads, scanlines and a dithered retro palette with bloom on the brights',
  concepts: ['screen-space RGB phosphor triads', 'beam-width scanlines', 'ordered-dither palette quantisation', 'bright-area phosphor bleed', 'luminance dithered into a lookup palette'],
  perf: 'Cheap: one palette lookup, no noise.',
  background: '#07080b',
  floor: { uLevels: 4, uBloom: 0, uBright: 0.38 },
  params: {
    uPixel: { type: 'float', value: 6, min: 3, max: 16, step: 1, label: 'CRT pixel (px)' },
    uLevels: { type: 'float', value: 6, min: 3, max: 10, step: 1, label: 'Palette steps' },
    uScan: { type: 'float', value: 0.75, min: 0, max: 1, step: 0.01, label: 'Scanlines' },
    uMask: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Phosphor mask' },
    uBloom: { type: 'float', value: 0.55, min: 0, max: 1.5, step: 0.01, label: 'Bloom' },
    uBright: { type: 'float', value: 1.0, min: 0.4, max: 1.6, step: 0.01, label: 'Brightness' },
    uHueShift: { type: 'float', value: 0, min: 0, max: 1, step: 0.01, label: 'Palette shift' },
    uOutlineColor: { type: 'color', value: '#0a1a14', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uPixel;
uniform float uLevels;
uniform float uScan;
uniform float uMask;
uniform float uBloom;
uniform float uBright;
uniform float uHueShift;

float bayer4(vec2 c) {
  const float M[16] = float[16](
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0);
  ivec2 i = ivec2(mod(c, 4.0));
  return (M[i.y * 4 + i.x] + 0.5) / 16.0;
}

// 5-stop phosphor palette (display space): ink blue, royal, teal, mint, cream; hue rotates the middle
vec3 retro(float t, float hue) {
  const vec3 P[5] = vec3[5](
    vec3(0.03, 0.04, 0.14),
    vec3(0.16, 0.20, 0.62),
    vec3(0.10, 0.62, 0.68),
    vec3(0.55, 0.95, 0.62),
    vec3(1.00, 0.96, 0.78)
  );
  float x = clamp(t, 0.0, 0.9999) * 4.0;
  int i = int(floor(x));
  vec3 c = mix(P[i], P[i + 1], fract(x));
  // rotate chroma around grey by 'hue' turns
  float a = hue * 6.2831853;
  vec3 k = vec3(0.57735);
  vec3 g = vec3(dot(c, k)) * k;
  return g + (c - g) * cos(a) + cross(k, c - g) * sin(a);
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();
  vec2 p = px / uPixel;
  vec2 cell = floor(p);
  vec2 cuv = fract(p);

  // luminance first, dithered into a few steps, then looked up in a small retro palette
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float lum = (0.06 + 0.98 * pow(wrap, 1.3)) * dot(uLightColor, vec3(0.3333)) * uBright;
  lum += 0.5 * pow(s.ndh, 40.0) + 0.08 * pow(1.0 - s.ndv, 3.0);
  float L = uLevels - 1.0;
  float ql = floor(clamp(lum, 0.0, 1.0) * L + bayer4(cell)) / L;
  float hue = uHueShift + 0.12 * sin(vObjPos.y * 1.3 + s.N.x);
  vec3 q = retro(ql, hue);

  // phosphor triad: three stripes per pixel, wider and brighter where the pixel is bright
  float bright = luma(q);
  float u = cuv.x * 3.0;
  vec3 m;
  m.r = clamp(1.5 - 2.0 * abs(u - 0.5), 0.0, 1.0);
  m.g = clamp(1.5 - 2.0 * abs(u - 1.5), 0.0, 1.0);
  m.b = clamp(1.5 - 2.0 * abs(u - 2.5), 0.0, 1.0);
  m = mix(vec3(1.0), m, uMask);
  m = mix(m, vec3(1.0), uBloom * smoothstep(0.3, 0.95, bright));   // bleed: bright pixels fill their gaps

  // scanline beam: wider for bright pixels
  float beam = abs(cuv.y - 0.5) * 2.0;
  float scan = 1.0 - uScan * pow(beam, 2.6) * (1.25 - 0.75 * bright);

  vec3 outc = q * m * scan * 1.65;
  outc += uBloom * 0.22 * q * q * (1.0 + 2.0 * bright);             // halo lift on the brights

  // faint vignette and rolling hum bar
  vec2 sc = px / (uResolution / uDpr) - 0.5;
  outc *= 1.0 - 0.35 * dot(sc, sc);
  outc *= 0.96 + 0.04 * sin(px.y * 0.012 - uTime * 2.0);

  gl_FragColor = vec4(srgbToLinear(clamp(outc, 0.0, 1.2)), 1.0);
  #include <colorspace_fragment>
}
`,
};
