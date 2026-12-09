import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a valley of layered hills under a sun that rides low in winter and high in summer.
// gSlowDelay (in seasons) shifts the whole landscape back in time; the surface shader sets it per pixel.
const ENV = /* glsl */ `
uniform vec3 uWinter;
uniform vec3 uSpring;
uniform vec3 uSummer;
uniform vec3 uAutumn;
uniform float uYear;

float gSlowDelay = 0.0;

vec4 seasonWeights(float s) {
  float f = fract(s * 0.25) * 4.0;
  vec4 d = abs(f - vec4(0.0, 1.0, 2.0, 3.0));
  d = min(d, 4.0 - d);
  return clamp(1.0 - d, 0.0, 1.0);
}

vec3 proceduralEnv(vec3 d) {
  float s = 2.0 + uTime * uYear - gSlowDelay;   // the present starts in midsummer
  vec4 w = seasonWeights(s);
  vec3 land = uWinter * w.x + uSpring * w.y + uSummer * w.z + uAutumn * w.w;
  vec3 sky = vec3(0.62, 0.70, 0.82) * w.x + vec3(0.45, 0.74, 0.92) * w.y + vec3(0.16, 0.42, 0.90) * w.z + vec3(0.55, 0.52, 0.78) * w.w;
  vec3 haze = vec3(0.93, 0.94, 0.97) * w.x + vec3(1.0, 0.90, 0.92) * w.y + vec3(0.80, 0.93, 1.0) * w.z + vec3(1.0, 0.74, 0.45) * w.w;
  vec3 tree = vec3(0.20, 0.17, 0.22) * w.x + vec3(0.95, 0.52, 0.68) * w.y + vec3(0.07, 0.33, 0.16) * w.z + vec3(0.78, 0.20, 0.07) * w.w;

  float y = d.y;
  vec3 col = mix(haze, sky, pow(clamp(y * 1.4, 0.0, 1.0), 0.6));

  // sun: low and pale in winter, high in summer
  float el = 0.22 + 0.5 * w.z + 0.25 * (w.y + w.w);
  vec3 sd = normalize(vec3(0.6, el, -0.55));
  float sdot = dot(d, sd);
  col += vec3(1.0, 0.9, 0.7) * (smoothstep(0.9965, 0.998, sdot) * 1.2 + 0.35 * pow(max(sdot, 0.0), 24.0));

  // three ridges of hills, hazier with distance, the nearest one carrying a tree line
  vec2 ring = normalize(d.xz + 1e-5);
  float h3 = 0.20 + 0.16 * vnoise(vec3(ring * 2.2, 3.0));
  float h2 = 0.10 + 0.14 * vnoise(vec3(ring * 3.4, 7.0));
  float h1 = 0.02 + 0.10 * vnoise(vec3(ring * 5.0, 11.0));
  float tl = h1 + 0.06 * abs(vnoise(vec3(ring * 46.0, 2.0)) - 0.5) * 2.0 + 0.012;
  col = mix(col, mix(land, haze, 0.5), smoothstep(h3 + 0.004, h3 - 0.004, y));
  col = mix(col, mix(land, haze, 0.2) * 0.9, smoothstep(h2 + 0.004, h2 - 0.004, y));
  col = mix(col, tree, smoothstep(tl + 0.004, tl - 0.004, y));
  col = mix(col, land * 0.72, smoothstep(h1 + 0.004, h1 - 0.004, y));

  // the valley floor: ploughed rows running to the horizon
  if (y < 0.0) {
    vec2 gp = d.xz / max(-y, 0.02);
    float rows = 0.5 + 0.5 * sin(gp.x * 5.0 + vnoise(vec3(gp * 0.4, 1.0)) * 3.0);
    vec3 g = land * mix(0.5, 0.95, smoothstep(0.3, 0.7, rows));
    col = mix(land * 0.9, g, smoothstep(0.0, -0.06, y) * exp(-length(gp) * 0.05));
  }
  return col;
}
`;

export default {
  id: 'slow-glass',
  name: 'Slow Glass',
  family: 'Impossible optics',
  tagline: 'Glass that light takes months to cross: the rim shows the valley as it is today, and each ring inward shows it a season earlier',
  concepts: ['time delay proportional to the chord through the glass (thick = long ago)', 'one landscape cube map evaluated at a different date per pixel', 'thick-glass refraction through a local sphere', 'growth-ring lines at each season boundary', 'old light yellowing with age', 'fresnel reflection of the present'],
  perf: 'Light: two environment evaluations (four value-noise taps each) per pixel.',
  background: '#8fb2d6',
  floor: { uSlow: 3.0, uRings: 0.5 },
  params: {
    uWinter: { type: 'color', value: '#eef3fa', label: 'Winter land' },
    uSpring: { type: 'color', value: '#9fd66a', label: 'Spring land' },
    uSummer: { type: 'color', value: '#2f9a48', label: 'Summer land' },
    uAutumn: { type: 'color', value: '#e2932c', label: 'Autumn land' },
    uYear: { type: 'float', value: 0.06, min: 0, max: 1, step: 0.005, label: 'Seasons per second' },
    uSlow: { type: 'float', value: 3.6, min: 0, max: 8, step: 0.05, label: 'Delay at the thickest (seasons)' },
    uIor: { type: 'float', value: 1.3, min: 1.0, max: 2.0, step: 0.01, label: 'Refractive index' },
    uRings: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Season rings' },
    uOutlineColor: { type: 'color', value: '#27324a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  env: { code: ENV },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform float uSlow;
uniform float uIor;
uniform float uRings;

// the world seen 'delay' seasons ago; an image source turns back like a clock and takes the season's cast
vec3 pastLook(vec3 d, float delay) {
  if (uEnvMapMode < 0.5) { gSlowDelay = delay; return proceduralEnv(d); }
  float a = delay * 0.7, c = cos(a), sn = sin(a);
  vec3 r = vec3(d.x * c - d.z * sn, d.y, d.x * sn + d.z * c);
  vec4 w = seasonWeights(2.0 + uTime * uYear - delay);
  vec3 tinge = uWinter * w.x + uSpring * w.y + uSummer * w.z + uAutumn * w.w;
  return texture(uEnvMap, r).rgb * mix(vec3(1.0), tinge * 1.5, 0.45);
}

void main() {
  NPR s = nprSetup();
  vec3 I = -s.V;

  // through a local glass ball: in at the surface, out at the far side
  vec3 r1 = refract(I, s.N, 1.0 / uIor);
  float t1 = 2.0 * max(-dot(r1, s.N), 0.05);
  vec3 eN = normalize(r1 * t1 + s.N);
  vec3 dOut = refract(r1, -eN, uIor);
  if (dot(dOut, dOut) < 1e-4) dOut = reflect(r1, -eN);

  // light crawls: the delay grows with the straight chord through the body
  float delay = uSlow * s.ndv * s.ndv;
  // the sight line is tipped up so the horizon, not the valley floor, sits in the middle of the glass
  vec3 past = pastLook(normalize(dOut + vec3(0.0, 0.42, 0.0)), delay);
  // old light has yellowed a little on the way
  past *= mix(vec3(1.0), vec3(1.0, 0.95, 0.84), clamp(delay / 6.0, 0.0, 1.0));

  // a fine line wherever the delay crosses a whole season
  float aa = fwidth(delay) + 1e-4;
  float dn = abs(delay - floor(delay + 0.5));
  float line = (1.0 - smoothstep(aa * 0.6, aa * 1.8, dn)) * step(0.5, delay) * (1.0 - smoothstep(0.25, 0.6, aa));
  past = mix(past, vec3(1.0), line * uRings * 0.75);
  // and each season's slab is alternately a touch denser
  past *= 1.0 - 0.07 * uRings * step(0.5, fract(floor(delay + 0.5) * 0.5));

  // the surface reflects the present
  gSlowDelay = 0.0;
  vec3 refl = envLookup(reflect(I, s.N));
  float F = 0.04 + 0.96 * pow(1.0 - s.ndv, 5.0);
  vec3 col = mix(past, refl, F);

  col += uLightColor * (pow(s.ndh, 700.0) * 1.6 + pow(s.ndh, 60.0) * 0.08);
  // the lamp's light also arrives late: a soft transmitted glow
  col += uLightColor * pow(max(dot(dOut, s.L), 0.0), 40.0) * 0.25;
  col = col / (1.0 + 0.1 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
