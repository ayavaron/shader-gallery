import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'painted-back-cel',
  name: 'Painted-Back Cel',
  family: 'Cel animation',
  tagline: 'Gouache brushed onto the underside of a cel: flat fills with brush ridges and thin patches the background glows through, paint that stops short of the ink line, and glossy plastic on top',
  concepts: ['two flat gouache tones with a self-colour trace line', 'directional brush-ridge density', 'thin-paint patches revealing a painted backdrop', 'wobbly paint edge short of the silhouette ink', 'ink-line drop shadow across the cel thickness', 'glossy acetate highlight over matte paint', 'paint re-rolled each drawing on twos'],
  perf: 'Moderate: two fbm and five value noises.',
  background: '#d6dcc0',
  floor: { uPaint: '#a9b58c', uVariety: 0, uGap: 0, uThin: 0.5, uGloss: 0, uRidges: 0.35 },
  params: {
    uPaint: { type: 'color', value: '#d2553f', label: 'Paint' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hue variety per object' },
    uShade: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Shadow paint depth' },
    uBackdrop: { type: 'color', value: '#dde3c6', label: 'Painted background' },
    uRidges: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Brush ridges' },
    uThin: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Thin spots' },
    uGap: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Paint short of the line' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Acetate gloss' },
    uBoil: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Paint boil' },
    uOutlineColor: { type: 'color', value: '#1b1512', label: 'Ink' },
    uOutlineWidth: { type: 'float', value: 2.6, min: 0, max: 8, step: 0.1, label: 'Ink outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uPaint;
uniform float uVariety;
uniform float uShade;
uniform vec3 uBackdrop;
uniform float uRidges;
uniform float uThin;
uniform float uGap;
uniform float uGloss;
uniform float uBoil;

vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a), sa = sin(a);
  return max(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0);
}
float streak(vec3 p, vec3 d, float freq, float squash) {
  return vnoise((p - d * dot(p, d) * (1.0 - squash)) * freq);
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;
  float fr = floor(uTime * 12.0);                       // a new cel every two frames
  vec3 jf = (hash33(vec3(fr, 5.0, 2.0)) - 0.5) * uBoil; // each cel is painted afresh
  float Hs = uResolution.y / uDpr;
  float S = Hs / 400.0;
  vec2 q = screenPx() / Hs;
  vec3 p = vObjPos;

  // the background painting under the cel: a soft wash
  vec3 back = uBackdrop * (0.90 + 0.22 * vnoise(vec3(q * 3.0, 1.0)));
  back = mix(back, back * vec3(0.80, 0.90, 1.02), smoothstep(0.35, 0.8, vnoise(vec3(q * 1.6 + 3.0, 2.0))) * 0.5);

  // brush: long loaded strokes in one direction, with wide slow variation in how much paint was on it
  vec3 D = normalize(vec3(0.62, 0.70, 0.35) + 0.5 * sin(o.zxy * 2.0));
  float br = streak(p + jf * 0.25, D, 15.0, 0.07);
  float brFine = streak(p + jf * 0.25, D, 44.0, 0.04);
  float lo = fbm(p * 1.7 + jf * 0.6);
  float load = (br - 0.5) * 0.7 + (brFine - 0.5) * 0.3;

  // two flat tones; the paint boundary sits a little off the traced line (cel thickness)
  vec3 paint = hueTurn(uPaint, (0.54 * o.x - 1.55 * o.z) * uVariety);
  vec3 shadowPaint = paint * mix(vec3(1.0), vec3(0.42, 0.30, 0.46), uShade);
  float wob = (lo - 0.47) * 0.22;
  float t = s.ndl + wob;
  float w = fwidth(t) * 0.75 + 0.002;
  float lit = smoothstep(0.10 - w, 0.10 + w, t + load * 0.05 + 0.05);
  vec3 col = mix(shadowPaint, paint, lit);
  // ridges: thicker paint is denser and a touch darker, thin paint is paler
  col *= 1.0 + uRidges * (load * 0.34 + (lo - 0.47) * 0.06);

  // thin spots: the brush ran dry and the background glows through
  float patchN = streak(p + jf * 0.35 + 1.7, D, 4.2, 0.10);   // long patches lying along the stroke
  float thinF = patchN + load * 0.22 * uRidges;
  float tw = fwidth(thinF) + 0.02;
  float thin = smoothstep(0.78 - tw, 0.84 + tw, thinF) * (0.30 + 0.70 * smoothstep(0.30, 0.60, brFine)) * clamp(uThin, 0.0, 2.0);
  col = mix(col, back, clamp(thin * 0.5, 0.0, 0.9));

  // self-colour trace line on the front of the cel, along the shadow boundary
  float la = abs(t - 0.10) / max(fwidth(t), 1e-4) / uDpr;
  float trace = 1.0 - smoothstep(0.9 * S - 0.6, 0.9 * S + 0.8, la);
  col = mix(col, shadowPaint * 0.55, trace * 0.85);

  // the paint does not always reach the ink: a ragged gap of bare cel inside the outline
  float gapN = vnoise(p * 2.6 + jf * 1.2 + 2.0);
  float gapF = s.ndv - uGap * (0.03 + 0.50 * smoothstep(0.30, 0.75, gapN)) - load * 0.10 * uGap;
  float gw = fwidth(gapF) * 0.8 + 0.003;
  float painted = smoothstep(-gw, gw, gapF);
  // thick bead of paint where the brush stopped
  float bead = smoothstep(0.10, 0.0, gapF) * painted;
  col *= 1.0 - 0.22 * bead;
  col = mix(back, col, painted);

  // the ink is on the front, the paint on the back: the line throws a thin shadow inward
  vec2 nV = (viewMatrix * vec4(s.N, 0.0)).xy;
  vec2 lV = (viewMatrix * vec4(s.L, 0.0)).xy;
  float toward = dot(normalize(nV + 1e-5), normalize(lV + 1e-5));
  float ea = s.ndv / max(fwidth(s.ndv), 1e-4) / uDpr;
  float lineSh = (1.0 - smoothstep(1.0 * S, 5.5 * S, ea)) * smoothstep(-0.1, 0.7, toward);
  col *= 1.0 - 0.35 * lineSh;

  // acetate: a faint warm cast, and a glossy highlight that ignores the paint underneath
  col *= vec3(0.97, 0.955, 0.92);
  float g1 = pow(s.ndh, 14.0);
  float g2 = pow(s.ndh, 90.0);
  float g2w = fwidth(g2) + 0.02;
  float sheen = 0.16 * g1 + 0.42 * smoothstep(0.45 - g2w, 0.45 + g2w, g2);
  col += vec3(1.0, 0.98, 0.94) * sheen * uGloss * smoothstep(-0.05, 0.2, s.ndl);
  col += vec3(0.75, 0.85, 1.0) * pow(1.0 - s.ndv, 5.0) * 0.10 * uGloss;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
