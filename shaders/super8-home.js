import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'super8-home',
  name: 'Super 8 Home Movie',
  family: 'Film & lens',
  tagline: 'Sunny toys on a reel from the attic: faded warm colour, fat grain, a frame that weaves and flickers, orange light leaks, scratches and soft focus',
  concepts: ['matte toy paint with per-object hue under sun and sky', 'soft-focus veil over highlights and rims', 'faded dyes: lifted warm blacks, yellowed highlights', 'gate weave and exposure flicker stepped at 18 fps', 'screen-space light leaks from the frame edges', 'scratches and dust specks', 'heavy screen-space grain and a hard gate vignette'],
  perf: 'Light: one fbm, four value noises, a few hashes.',
  background: '#7d9a94',
  floor: { uSubject: '#c2a36c', uVariety: 0 },
  params: {
    uSubject: { type: 'color', value: '#d8482a', label: 'Toy paint' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hue variety per object' },
    uFade: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Fade and warmth' },
    uSoft: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Soft focus' },
    uWeave: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Gate weave and flicker' },
    uLeaks: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.01, label: 'Light leaks' },
    uDirt: { type: 'float', value: 0.7, min: 0, max: 2, step: 0.01, label: 'Scratches and dust' },
    uGrain: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Grain' },
    uOutlineColor: { type: 'color', value: '#0a0a0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uSubject;
uniform float uVariety;
uniform float uFade;
uniform float uSoft;
uniform float uWeave;
uniform float uLeaks;
uniform float uDirt;
uniform float uGrain;

vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a), sa = sin(a);
  return max(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0);
}
// film characteristic curve: a logistic in log exposure; mid is the exposure that lands on middle density
vec3 filmCurve(vec3 x, vec3 mid, vec3 gamma) {
  vec3 e = pow(max(x, 1e-5) / mid, gamma);
  return e / (e + 1.0);
}
// grain: a new pattern every film frame, one cloud per colour layer
vec3 filmGrain(vec2 px, float size, float fps) {
  float fr = floor(uTime * fps);
  vec2 g = px / size + fr * vec2(37.7, 91.3);
  vec3 fine = hash33(vec3(floor(g), fr)) - 0.5;
  float clump = vnoise(vec3(g * 0.45, fr * 3.1)) - 0.5;
  return mix(fine, vec3(fine.x + fine.y + fine.z) * 0.45, 0.6) * 0.9 + clump * 0.45;
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;

  // 18 frames a second: the frame sits a little differently in the gate each time
  float fr = floor(uTime * 18.0);
  vec2 weave = uWeave * 1.5 * vec2(sin(fr * 2.3) + 0.6 * sin(fr * 5.1), 0.8 * sin(fr * 1.7 + 1.0) + 0.5 * sin(fr * 4.3));
  float flick = 1.0 + uWeave * (0.10 * (hash13(vec3(fr, 1.0, 2.0)) - 0.5) + 0.03 * sin(uTime * 2.1));
  vec2 px = screenPx() + weave;
  vec2 uv = px * uDpr / uResolution;

  vec3 albedo = hueTurn(uSubject, (0.54 * o.x - 1.55 * o.z) * uVariety);
  albedo *= 0.92 + 0.16 * fbm(vObjPos * 2.0);

  float soft = clamp(uSoft, 0.0, 1.5);
  float wrapK = 0.3 * soft;
  float ndl = clamp((s.ndl + wrapK) / (1.0 + wrapK), 0.0, 1.0);
  float fres = pow(1.0 - s.ndv, 4.0);
  vec3 sun = uLightColor * vec3(1.0, 0.93, 0.80) * 2.3;
  vec3 fill = mix(vec3(0.32, 0.24, 0.15), vec3(0.36, 0.46, 0.62), s.N.y * 0.5 + 0.5) * 0.6;
  vec3 scene = albedo * (sun * ndl + fill);
  float shin = mix(70.0, 9.0, soft / 1.5);
  scene += sun * (shin + 2.0) * 0.125 * pow(s.ndh, shin) * ndl * 0.05;
  scene += vec3(0.55, 0.62, 0.70) * fres * 0.35;
  // a cheap lens: every bright thing wears a milky veil
  scene += soft * vec3(1.0, 0.9, 0.74) * (0.22 * pow(s.ndh, 3.0) * ndl + 0.16 * pow(1.0 - s.ndv, 2.0) * ndl + 0.03);

  // the gate: soft corners that move with the weave
  vec2 q = (uv - 0.5) * 2.0;
  float gate = pow(abs(q.x), 5.0) + pow(abs(q.y), 5.0);
  float fall = 1.0 + 0.55 * dot(q, q) + 1.6 * gate;
  scene *= flick / (fall * fall);

  vec3 enc = filmCurve(scene, vec3(0.30), vec3(1.2));

  // forty years in a shoebox
  float f = uFade;
  enc = mix(enc, vec3(luma(enc)), clamp(0.32 * f, 0.0, 0.8));
  enc = enc * (1.0 - 0.2 * f) + f * vec3(0.150, 0.095, 0.050);
  enc *= mix(vec3(1.0), vec3(1.0, 0.95, 0.80), clamp(0.8 * f, 0.0, 1.0));

  // light leaks breathe in from the edges of the frame
  float lkL = smoothstep(0.42, 0.8, vnoise(vec3(uv.y * 1.4, uTime * 0.45, 3.0))) * exp(-uv.x * 5.0);
  float lkR = smoothstep(0.50, 0.85, vnoise(vec3(uv.y * 1.1 + 7.0, uTime * 0.33, 9.0))) * exp(-(1.0 - uv.x) * 7.0);
  vec3 leak = clamp((vec3(1.0, 0.36, 0.08) * lkL + vec3(1.0, 0.62, 0.2) * lkR) * uLeaks, 0.0, 1.0);
  enc = 1.0 - (1.0 - enc) * (1.0 - leak);

  // scratches wander and jump; dust lasts a single frame
  float widthPx = uResolution.x / uDpr;
  float era = floor(uTime * 1.3);
  float sx = hash13(vec3(era, 5.0, 1.0)) * widthPx + 4.0 * sin(uTime * 3.0 + px.y * 0.01);
  float scratch = (1.0 - smoothstep(0.4, 1.3, abs(px.x - sx))) * step(0.35, hash13(vec3(era, 2.0, 8.0)))
                * step(0.25, vnoise(vec3(px.y * 0.02, fr, 1.0)));
  enc += scratch * 0.22 * uDirt;
  vec2 dc = floor(px / 7.0);
  float dh = hash13(vec3(dc, fr));
  float speck = step(1.0 - 0.0016 * uDirt, dh) * (1.0 - smoothstep(0.15, 0.5, length(fract(px / 7.0) - 0.5)));
  enc *= 1.0 - 0.75 * speck;

  float l = luma(enc);
  enc += filmGrain(px, 2.3, 18.0) * uGrain * 0.15 * (0.5 + 2.2 * l * (1.0 - l));

  vec3 col = pow(clamp(enc, 0.0, 1.0), vec3(2.2));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
