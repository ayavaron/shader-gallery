import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ordered-dither',
  name: 'Ordered Dither',
  family: 'Print & graphic',
  tagline: 'One-bit Bayer dithering in two tones, crisp lighting bands, a fresnel edge line',
  concepts: ['8x8 Bayer ordered dithering', 'quantised lighting bands (each band one pattern)', 'pixel-snapped shading via derivative shift', 'fresnel edge line', 'rim-light dither', 'specular reserve'],
  perf: 'Very cheap: integer Bayer lookup and a few derivative shifts.',
  background: '#d7d2bf',
  floor: { uBands: 4.0, uAmbient: 0.0, uEdge: 0.0, uRim: 0.0 },
  params: {
    uPaper: { type: 'color', value: '#f1edd9', label: 'Light tone' },
    uInk: { type: 'color', value: '#1d1a2b', label: 'Dark tone' },
    uPixel: { type: 'float', value: 2.0, min: 1, max: 6, step: 1, label: 'Pixel size' },
    uBands: { type: 'float', value: 5.0, min: 2, max: 10, step: 1, label: 'Light bands' },
    uAmbient: { type: 'float', value: 0.12, min: 0, max: 0.6, step: 0.01, label: 'Ambient' },
    uEdge: { type: 'float', value: 0.2, min: 0, max: 0.5, step: 0.01, label: 'Edge line' },
    uRim: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.02, label: 'Rim light' },
    uOutlineColor: { type: 'color', value: '#1d1a2b', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2.0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uInk;
uniform float uPixel;
uniform float uBands;
uniform float uAmbient;
uniform float uEdge;
uniform float uRim;

// 8x8 Bayer threshold in (0,1)
float bayer8(ivec2 p) {
  int x = p.x & 7;
  int y = p.y & 7;
  int xy = x ^ y;
  int n = ((y & 1) << 5) | ((xy & 1) << 4) | ((y & 2) << 2) | ((xy & 2) << 1) | ((y & 4) >> 1) | ((xy & 4) >> 2);
  return (float(n) + 0.5) / 64.0;
}

float shiftTo(float v, vec2 offDev) {
  float d = dot(vec2(dFdx(v), dFdy(v)), offDev);
  return v + clamp(d, -0.3, 0.3);
}

void main() {
  NPR s = nprSetup();

  // snap everything to the centre of the big dither pixel
  vec2 dev = gl_FragCoord.xy;
  float cs = uPixel * uDpr;
  vec2 cell = floor(dev / cs);
  vec2 off = (cell + 0.5) * cs - dev;

  float lit = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  lit = pow(smoothstep(0.1, 0.98, lit), 1.8);
  float fres = 1.0 - s.ndv;
  float ndh = s.ndh;

  lit = shiftTo(lit, off);
  fres = shiftTo(fres, off);
  ndh = shiftTo(ndh, off);

  // rim light on the unlit side, and an ambient floor
  float v = uAmbient + (1.0 - uAmbient) * lit;
  v += uRim * pow(clamp(fres, 0.0, 1.0), 2.2) * (1.0 - lit) * 0.9;
  v = clamp(v, 0.0, 1.0);

  // crisp bands: quantise the light, then each band dithers as one fixed pattern
  float q = floor(v * uBands + 0.5) / uBands;

  float th = bayer8(ivec2(cell));
  float on = step(th, q);

  // specular reserve and fresnel edge line
  on = max(on, step(0.965, ndh));
  float edge = step(1.0 - uEdge, fres) * step(0.001, uEdge);
  on = on * (1.0 - edge);

  vec3 col = mix(uInk, uPaper, on);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
