import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a painted sky dome (posterised gradient, two-tone gouache clouds, a painted sea).
const ENV = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uCloud;
uniform float uBands;

vec3 rotAx(vec3 v, vec3 a, float ang) {
  float c = cos(ang), s = sin(ang);
  return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c);
}

vec3 proceduralEnv(vec3 d) {
  float y = d.y;
  float h = pow(clamp(y, 0.0, 1.0), 0.8);
  float hb = min(floor(h * uBands) / max(uBands - 1.0, 1.0), 1.0);
  vec3 sky = mix(uHorizon, uZenith, hb);
  // clouds painted on a flat deck above the viewer, drifting slowly
  vec2 cp = d.xz / (0.18 + max(y, 0.0));
  float c = fbm(vec3(cp * 0.55 + vec2(uTime * 0.015, 0.0), uTime * 0.01));
  float edge = smoothstep(0.0, 0.14, y);
  float cm = smoothstep(0.44, 0.46, c) * edge;
  float lit = smoothstep(0.51, 0.53, c);
  vec3 cloud = mix(mix(uCloud, uZenith, 0.45) * 0.85, uCloud, lit);
  sky = mix(sky, cloud, cm);
  // painted sea: banded by distance, with white gouache wave strokes
  float g = pow(clamp(-y, 0.0, 1.0), 0.5);
  vec2 gp = d.xz / max(-y, 0.03);
  float wv = sin(dot(gp, vec2(0.3, 0.8)) + vnoise(vec3(gp * 0.35, uTime * 0.05)) * 5.0 + uTime * 0.4);
  float crest = smoothstep(0.82, 0.86, wv) * smoothstep(0.02, 0.3, g);
  vec3 ground = mix(uGround * 1.25, uGround * 0.55, floor(g * 3.0) / 2.0);
  ground = mix(ground, uHorizon * 0.85, exp(-g * 10.0) * 0.7);
  ground = mix(ground, uCloud * 0.9, crest * 0.8);
  return mix(ground, sky, smoothstep(-0.004, 0.004, y));
}
`;

export default {
  id: 'sky-chrome',
  name: 'Painted Sky Chrome',
  family: 'Animated cube maps',
  tagline: 'Chrome mirroring a slowly precessing gouache sky, with a stepped-halo sun at the light',
  concepts: ['precessing sky-dome cube map', 'chrome mirror with fresnel tint', 'posterised reflection (painted bands)', 'sun disc + stepped halos locked to the scene light', 'inked reflected horizon', 'env irradiance body'],
  perf: 'Light: one fbm in the sky, one env lookup per pixel.',
  background: '#1f2c44',
  floor: { uMirror: 0.6, uInk: 0, uPaint: 0.3, uTint: '#5d6a99' },
  params: {
    uZenith: { type: 'color', value: '#3a78d4', label: 'Zenith' },
    uHorizon: { type: 'color', value: '#ffd3a6', label: 'Horizon' },
    uGround: { type: 'color', value: '#1f7a94', label: 'Sea' },
    uCloud: { type: 'color', value: '#fff6ec', label: 'Clouds' },
    uTint: { type: 'color', value: '#eef2ff', label: 'Chrome tint' },
    uBands: { type: 'float', value: 5, min: 2, max: 12, step: 1, label: 'Sky bands' },
    uSpin: { type: 'float', value: 0.05, min: 0, max: 0.5, step: 0.005, label: 'Sky turn (rad/s)' },
    uMirror: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Mirror' },
    uPaint: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Posterise reflection' },
    uInk: { type: 'float', value: 1.2, min: 0, max: 4, step: 0.1, label: 'Horizon ink (px)' },
  },
  env: {
    code: ENV,
    // wind smears the paint around the dome with brushy pickup, slowly repainted from the source
    feedback: /* glsl */ `
vec3 envFeedback(vec3 d) {
  vec3 w = vec3(vnoise(d * 5.0 + uTime * 0.05), vnoise(d * 5.0 + 7.0), vnoise(d * 5.0 + 13.0)) - 0.5;
  vec3 pd = normalize(rotAx(d, vec3(0.0, 1.0, 0.0), -0.3 * uDelta) + w * 0.012);
  vec3 c = prevEnv(pd);
  c = mix(c, sourceEnv(d), 1.0 - exp(-uDelta * 0.5));
  return mix(c, floor(c * 6.0 + 0.5) / 6.0, 0.04);
}
`,
  },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uTint;
uniform float uSpin;
uniform float uMirror;
uniform float uPaint;
uniform float uInk;

// the dome turns about a slowly wobbling axis
vec3 skyMap(vec3 d) {
  vec3 ax = normalize(vec3(0.12 * sin(uTime * 0.07), 1.0, 0.12 * cos(uTime * 0.05)));
  return rotAx(d, ax, uTime * uSpin);
}

void main() {
  NPR s = nprSetup();
  vec3 R = reflect(-s.V, s.N);
  vec3 m = skyMap(R);
  vec3 e = envLookup(m);
  float l = luma(e);
  float lq = floor(l * 6.0 + 0.5) / 6.0;
  e = mix(e, e * (lq / max(l, 1e-3)), uPaint);

  float rim = pow(1.0 - s.ndv, 3.0);
  vec3 refl = e * mix(uTint, vec3(1.0), rim) * (0.85 + 0.25 * rim);

  // sun: crisp disc plus stepped halos, wherever the scene light is
  float sd = dot(R, s.L);
  float aa = fwidth(sd) + 1e-5;
  float disc = smoothstep(0.9965 - aa, 0.9965 + aa, sd);
  float halo = floor(pow(max(sd, 0.0), 24.0) * 3.0) / 3.0;
  refl += uLightColor * (disc * 1.4 + halo * 0.3) * vec3(1.0, 0.92, 0.78);

  // reflected horizon drawn as an ink line (constant pixel width)
  float hl = abs(m.y) / (fwidth(m.y) + 1e-5);
  refl *= mix(1.0, 0.18, (1.0 - smoothstep(uInk * 0.5, uInk * 0.5 + 1.0, hl)) * step(0.01, uInk));

  // matte body lit by the environment's irradiance (analytic for the sky, blurred for textures)
  vec3 irr = uEnvMapMode < 0.5 ? mix(uGround, mix(uHorizon, uZenith, 0.5), s.N.y * 0.5 + 0.5)
                               : envLookupLod(skyMap(s.N), 6.0);
  vec3 body = uTint * irr * 0.7 * (0.55 + 0.45 * smoothstep(0.0, 0.1, s.ndl)) + uLightColor * 0.2 * max(s.ndl, 0.0) * uTint;

  vec3 col = mix(body, refl, uMirror);
  col = col / (1.0 + 0.15 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
