import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sky-scatter',
  name: 'Sky Scatter',
  family: 'Light & optics',
  tagline: 'Every object wears its own atmosphere: blue noon facing the light, a sunset terminator, a pink twilight belt and stars on the night side',
  concepts: ['Rayleigh scattering (beta ~ 1/wavelength^4)', 'sunlight extinction along the terminator', 'view-path in-scatter at the rim', 'Mie sun glow and disc', 'twilight belt', 'drifting two-tone clouds', 'night-side stars'],
  perf: 'Light: two fbm (clouds) and one hash cell (stars).',
  background: '#0a0f26',
  floor: { uClouds: 0.0, uStars: 0.0, uDensity: 0.28, uMie: 0.0, uSun: '#5f6f96' },
  params: {
    uSun: { type: 'color', value: '#fff3dc', label: 'Sunlight' },
    uNight: { type: 'color', value: '#0b1136', label: 'Night sky' },
    uDensity: { type: 'float', value: 1.0, min: 0.2, max: 3, step: 0.02, label: 'Air density' },
    uTwilight: { type: 'float', value: 0.35, min: 0.05, max: 0.8, step: 0.01, label: 'Twilight width' },
    uMie: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.02, label: 'Sun glow' },
    uClouds: { type: 'float', value: 0.38, min: 0, max: 1, step: 0.01, label: 'Cloud cover' },
    uCloudScale: { type: 'float', value: 2.4, min: 0.5, max: 8, step: 0.05, label: 'Cloud scale' },
    uDrift: { type: 'float', value: 0.04, min: 0, max: 0.4, step: 0.005, label: 'Cloud drift' },
    uStars: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Stars' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSun;
uniform vec3 uNight;
uniform float uDensity;
uniform float uTwilight;
uniform float uMie;
uniform float uClouds;
uniform float uCloudScale;
uniform float uDrift;
uniform float uStars;

// Rayleigh strength for red, green, blue (1/wavelength^4, blue = 1)
const vec3 BETA = vec3(0.18, 0.42, 1.0);

void main() {
  NPR s = nprSetup();
  float mu = s.ndl;                                         // sun height over this patch of "ground"

  // sunlight loses blue on its way in: a long path at the terminator leaves orange and red
  float sunPath = 1.0 / (max(mu, 0.0) + 0.06);
  vec3 sunT = exp(-BETA * sunPath * 0.3 * uDensity);
  // looking through more air at the rim scatters more light toward the eye: blue, then pale
  float viewPath = 1.0 / (s.ndv + 0.12);
  vec3 scat = 1.0 - exp(-BETA * viewPath * 0.5 * uDensity);

  float day = smoothstep(-uTwilight, 0.15, mu);
  vec3 col = uSun * sunT * scat * day * 1.35;

  // twilight belt: pink anti-twilight arch just past the terminator
  float belt = smoothstep(-uTwilight * 1.6, -uTwilight * 0.5, mu) * (1.0 - smoothstep(-uTwilight * 0.5, 0.12, mu));
  col += vec3(0.55, 0.22, 0.38) * belt * (0.25 + 0.75 * scat.g) * 0.55;

  // night side
  float nightAmt = 1.0 - day;
  col += uNight * (0.55 + 0.9 * scat.b) * (0.35 + 0.65 * nightAmt);

  // stars: one per cell, twinkling, fading out when smaller than a pixel
  vec3 sp = vObjPos * 42.0;
  vec3 cell = floor(sp);
  float h = hash13(cell);
  vec3 jit = hash33(cell + 3.1) - 0.5;
  float sd = length(fract(sp) - 0.5 - jit * 0.5);
  float sfade = 1.0 - smoothstep(0.25, 0.7, length(fwidth(sp)));
  float tw = 0.65 + 0.35 * sin(uTime * 2.5 + h * 90.0);
  float star = step(0.9, h) * smoothstep(0.16, 0.03, sd) * tw * sfade;
  col += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.9, 0.75), fract(h * 37.0)) * star * nightAmt * nightAmt * uStars;

  // clouds: flat tops lit by whatever sunlight is left, thicker cores in shade
  vec3 cq = vObjPos * uCloudScale + vec3(uTime * uDrift, 0.0, uTime * uDrift * 0.4);
  float cn = fbm(cq) + 0.25 * (fbm(cq * 3.3 + 7.0) - 0.47);
  float th = mix(0.72, 0.38, uClouds);
  float ca = fwidth(cn) * 1.5 + 0.012;
  float cover = smoothstep(th - ca, th + ca, cn) * step(0.001, uClouds);
  float core = smoothstep(th + 0.07 - ca, th + 0.07 + ca, cn);
  vec3 cloudLit = uSun * sunT * day * 1.05 + uNight * 0.9 + vec3(0.03);
  vec3 cloudShade = cloudLit * vec3(0.55, 0.58, 0.72) + scat * 0.08 * day;
  col = mix(col, mix(cloudLit, cloudShade, core), cover);

  // Mie: tight forward glow around the sun, and the disc itself
  col += uSun * sunT * pow(s.ndh, 10.0) * 0.4 * uMie;
  float g = pow(s.ndh, 320.0);
  float ga = fwidth(g) + 1e-4;
  col += uSun * smoothstep(0.5 - ga, 0.5 + ga, g) * uMie;

  col = col / (1.0 + 0.25 * max(col - 0.7, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
