import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'kodachrome',
  name: 'Kodachrome',
  family: 'Film & lens',
  tagline: 'A 1960s colour slide: enamel in cardinal red, teal, mustard and cream under a polarised sky, with dense blue-black shadows, creamy highlights, a soft slide-mount vignette and fine grain',
  concepts: ['period four-colour palette chosen per object from its position', 'enamel under a low sun and a deep polarised sky (fresnel)', 'dye crosstalk matrix that deepens reds and blues', 'steep log-exposure S-curve per colour layer with dense shadows', 'cream highlight shoulder and blue-black shadow toe', 'slide-mount vignette with rounded corners', 'fine screen-space dye grain at 24 fps'],
  perf: 'Light: one fbm, one value noise and a hash for the grain.',
  background: '#0b2c55',
  floor: { uColorA: '#a39c8c', uGloss: 0.12 },
  params: {
    uColorA: { type: 'color', value: '#b01a26', label: 'Cardinal red' },
    uColorB: { type: 'color', value: '#16767a', label: 'Teal' },
    uColorC: { type: 'color', value: '#c8a420', label: 'Mustard' },
    uColorD: { type: 'color', value: '#e6d6ae', label: 'Cream' },
    uGloss: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Gloss' },
    uStrength: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Kodachrome response' },
    uGrain: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Grain' },
    uVignette: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Slide vignette' },
    uOutlineColor: { type: 'color', value: '#0a0a0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform vec3 uColorD;
uniform float uGloss;
uniform float uStrength;
uniform float uGrain;
uniform float uVignette;

// film characteristic curve: a logistic in log exposure; mid is the exposure that lands on middle density
vec3 filmCurve(vec3 x, vec3 mid, vec3 gamma) {
  vec3 e = pow(max(x, 1e-5) / mid, gamma);
  return e / (e + 1.0);
}
// dye-cloud grain: a new pattern every film frame, one cloud per colour layer
vec3 filmGrain(vec2 px, float size, float fps) {
  float fr = floor(uTime * fps);
  vec2 g = px / size + fr * vec2(37.7, 91.3);
  vec3 fine = hash33(vec3(floor(g), fr)) - 0.5;
  float clump = vnoise(vec3(g * 0.45, fr * 3.1)) - 0.5;
  return fine * 0.7 + clump * 0.9;
}
// a deep, polarised afternoon sky over warm ground, for fill light and reflections
vec3 skyDome(vec3 d) {
  vec3 sky = mix(vec3(0.62, 0.70, 0.80), vec3(0.05, 0.16, 0.62), smoothstep(0.0, 0.7, d.y));
  vec3 ground = vec3(0.30, 0.22, 0.13);
  return mix(ground, sky, smoothstep(-0.12, 0.08, d.y));
}

void main() {
  NPR s = nprSetup();

  // subject: enamel in one of four period colours, chosen by where the object stands
  vec3 o = modelMatrix[3].xyz;
  float t = fract(0.2525 * o.x - 0.278 * o.z + 0.125) * 4.0;
  vec3 albedo = mix(uColorA, uColorB, smoothstep(0.9, 1.1, t));
  albedo = mix(albedo, uColorC, smoothstep(1.9, 2.1, t));
  albedo = mix(albedo, uColorD, smoothstep(2.9, 3.1, t));
  albedo = mix(albedo, uColorA, smoothstep(3.9, 4.0, t));
  albedo *= 0.84 + 0.32 * fbm(vObjPos * 2.4);

  float ndl = max(s.ndl, 0.0);
  float fres = 0.04 + 0.96 * pow(1.0 - s.ndv, 5.0);
  float shin = mix(14.0, 320.0, uGloss * uGloss);
  float spec = (shin + 2.0) * 0.125 * pow(s.ndh, shin) * ndl;
  vec3 fill = mix(vec3(0.30, 0.21, 0.12) * 0.5, vec3(0.20, 0.32, 0.70), s.N.y * 0.5 + 0.5);
  vec3 sun = uLightColor * vec3(1.0, 0.96, 0.87) * 2.5;

  vec3 scene = albedo * (sun * ndl + fill * 1.6);
  scene += sun * spec * 0.05 * (0.3 + uGloss);
  scene += skyDome(reflect(-s.V, s.N)) * fres * (0.2 + 0.8 * uGloss);

  // the slide in its mount: lens falloff plus corners that round off into the card
  vec2 q = (gl_FragCoord.xy / uResolution - 0.5) * 2.0;
  float mount = pow(abs(q.x), 6.0) + pow(abs(q.y), 6.0);
  float fall = 1.0 + uVignette * (0.42 * dot(q, q) + 0.7 * mount);
  scene /= fall * fall;

  // film: dyes that steal from their neighbours. Reds go cardinal, blues go dense, greens step back
  float k = clamp(uStrength, 0.0, 1.5);
  vec3 kc = vec3(
    dot(scene, vec3(1.42, -0.30, -0.12)),
    dot(scene, vec3(-0.10, 1.16, -0.06)),
    dot(scene, vec3(-0.06, -0.34, 1.40)));
  kc = max(mix(scene, kc, k), 0.0);
  vec3 enc = filmCurve(kc, vec3(0.36, 0.39, 0.40), vec3(1.2) + k * vec3(0.62, 0.56, 0.50));

  // creamy highlights that never reach paper white, shadows that sink to blue-black
  float l = luma(enc);
  float hi = smoothstep(0.5, 1.0, l);
  enc = mix(enc, enc * vec3(1.0, 0.955, 0.84) + vec3(0.02, 0.0, -0.02), hi * min(k, 1.0));
  enc += k * vec3(-0.020, -0.006, 0.030) * (1.0 - smoothstep(0.0, 0.3, l));
  enc *= 1.0 - 0.04 * k;

  // fine grain, strongest in the mid densities
  vec3 gr = filmGrain(screenPx(), 1.1, 24.0);
  enc += gr * uGrain * 0.13 * (0.4 + 2.6 * l * (1.0 - l));

  vec3 col = pow(clamp(enc, 0.0, 1.0), vec3(2.2));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
