import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'bokeh-night',
  name: 'Bokeh Night',
  family: 'Light & optics',
  tagline: 'Highlights break into out-of-focus lens discs in city-light colours, bigger the further a surface sits from the focal plane',
  concepts: ['screen-space bokeh disc lattice', 'highlight energy thresholded per disc', 'depth-of-field size by distance from focus', 'aperture shape (round to hexagon) with bright rim', 'object-space sparkle field', 'night body with rim light'],
  perf: 'Light: two disc layers (a few hashes each) and one fbm.',
  background: '#050814',
  floor: { uAmount: 0.55, uSparkle: 0.3, uFocus: 2.0 },
  params: {
    uNight: { type: 'color', value: '#0b1436', label: 'Night body' },
    uLightA: { type: 'color', value: '#ffb65c', label: 'Light A' },
    uLightB: { type: 'color', value: '#4fd6ff', label: 'Light B' },
    uLightC: { type: 'color', value: '#ff5fa6', label: 'Light C' },
    uSize: { type: 'float', value: 26.0, min: 8, max: 70, step: 0.5, label: 'Disc size (px)' },
    uAmount: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Amount' },
    uRing: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.02, label: 'Rim brightness' },
    uHex: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Aperture blades' },
    uFocus: { type: 'float', value: 8.0, min: 2, max: 20, step: 0.1, label: 'Focus distance' },
    uSparkle: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.02, label: 'Sparkle field' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uNight;
uniform vec3 uLightA;
uniform vec3 uLightB;
uniform vec3 uLightC;
uniform float uSize;
uniform float uAmount;
uniform float uRing;
uniform float uHex;
uniform float uFocus;
uniform float uSparkle;

// one layer of lens discs on a staggered screen grid; returns premultiplied colour
vec3 bokehLayer(vec2 px, float size, float energy, float seed) {
  vec2 g = px / size;
  g.x += 0.5 * mod(floor(g.y), 2.0);
  vec3 cell = vec3(floor(g), seed);
  vec3 h = hash33(cell);
  vec2 q = fract(g) - 0.5 - (h.xy - 0.5) * 0.28;
  float r = 0.2 + 0.15 * h.z;
  vec2 aq = abs(q);
  float dh = max(aq.x * 0.866 + aq.y * 0.5, aq.y);
  float d = mix(length(q), dh * 1.08, uHex);
  float aa = 1.2 / size;
  float fill = 1.0 - smoothstep(r - aa, r + aa, d);
  float ring = fill * smoothstep(r * 0.68, r * 0.96, d);
  float t = hash13(cell + 5.7);
  float on = smoothstep(t * 0.85, t * 0.85 + 0.22, energy);
  float pick = fract(t * 7.31);
  vec3 lc = pick < 0.4 ? uLightA : (pick < 0.72 ? uLightB : uLightC);
  lc = mix(lc, vec3(1.0), 0.12 + 0.5 * ring * uRing);
  return lc * (0.5 * fill + 0.5 * uRing * ring) * on * (0.6 + 0.4 * h.z);
}

void main() {
  NPR s = nprSetup();
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float fres = 1.0 - s.ndv;

  // where light would glint: broad highlight, rim against the light, and a drifting sparkle field
  float sp = fbm(vObjPos * 2.6 + vec3(0.0, uTime * 0.05, 0.0));
  float energy = pow(s.ndh, 5.0) * 1.1 * step(0.0, s.ndl)
               + pow(fres, 2.2) * (0.35 + 0.65 * smoothstep(-0.6, 0.3, -s.ndl + 0.3))
               + uSparkle * smoothstep(0.45, 0.75, sp) * (0.25 + 0.6 * wrap);
  energy *= uAmount;

  // further from the focal plane = bigger discs
  float dist = 1.0 / gl_FragCoord.w;
  float defocus = clamp(abs(dist - uFocus) / uFocus * 2.5, 0.0, 1.0);
  vec2 px = screenPx();
  vec3 small = bokehLayer(px, uSize * 0.62, energy, 1.0);
  vec3 big = bokehLayer(px + 37.0, uSize * 1.25, energy * 0.9, 2.0);
  vec3 discs = small * (1.0 - 0.75 * defocus) + big * (0.3 + 0.7 * defocus);

  // night body: deep blue, lifted toward the light and along the rim
  vec3 col = uNight * (0.45 + 0.9 * wrap * wrap);
  col += uNight * 1.6 * pow(fres, 3.0);
  col += mix(uLightA, uLightB, 0.5) * energy * 0.05;

  // in focus, the highlight stays a sharp point
  float g = pow(s.ndh, 240.0);
  float ga = fwidth(g) + 1e-4;
  col += vec3(1.0, 0.96, 0.9) * smoothstep(0.5 - ga, 0.5 + ga, g) * (1.0 - defocus) * 0.9;

  // lens light adds on top without clipping
  discs = clamp(discs * 0.95, 0.0, 1.0);
  col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - discs);

  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
