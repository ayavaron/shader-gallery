import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'technicolor-3strip',
  name: 'Three-Strip Technicolor',
  family: 'Film & lens',
  tagline: 'Soundstage lacquer shot on three black-and-white records and printed in cyan, magenta and yellow dye: lush primaries with a faint fringe where the records miss',
  concepts: ['scene shaded three times, once per colour record', 'records offset in screen space through position and normal derivatives (misregistration)', 'subtractive dye-transfer print with impure dyes', 'silver key record for dense blacks', 'two-tone banded lacquer with per-object hue', 'soundstage softlight reflection (fresnel)', 'screen-space grain and vignette'],
  perf: 'Light: three cheap shading passes, no fbm; one value noise and a hash for the grain.',
  background: '#12495f',
  floor: { uSubject: '#b5a577', uBands: 0, uVariety: 0, uFringe: 1.2 },
  params: {
    uSubject: { type: 'color', value: '#c2182a', label: 'Subject lacquer' },
    uAccent: { type: 'color', value: '#e2b21c', label: 'Band colour' },
    uBands: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Bands' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hue variety per object' },
    uStrength: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Dye-transfer look' },
    uFringe: { type: 'float', value: 2.5, min: 0, max: 6, step: 0.05, label: 'Misregistration (px)' },
    uGrain: { type: 'float', value: 0.3, min: 0, max: 1.5, step: 0.01, label: 'Grain' },
    uVignette: { type: 'float', value: 0.4, min: 0, max: 1.5, step: 0.01, label: 'Vignette' },
    uOutlineColor: { type: 'color', value: '#0a0a0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uSubject;
uniform vec3 uAccent;
uniform float uBands;
uniform float uVariety;
uniform float uStrength;
uniform float uFringe;
uniform float uGrain;
uniform float uVignette;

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
  return fine * 0.7 + clump * 0.9;
}
// soundstage: a ceiling of softlights over a dark studio floor
vec3 stageDome(vec3 d) {
  return mix(vec3(0.07, 0.07, 0.09), vec3(1.25, 1.2, 1.1), smoothstep(0.15, 0.85, d.y));
}

// the scene as one of the three records sees it, at object position p with world normal n
vec3 shadeRecord(vec3 p, vec3 n, vec3 V, vec3 L, float turn) {
  float wave = sin(p.y * 8.5);
  float aa = fwidth(wave) + 1e-4;
  float band = smoothstep(-aa, aa, wave) * uBands;
  vec3 albedo = hueTurn(mix(uSubject, uAccent, band), turn);

  float ndl = max(dot(n, L), 0.0);
  float ndv = clamp(dot(n, V), 0.0, 1.0);
  float ndh = max(dot(n, normalize(L + V)), 0.0);
  float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  vec3 key = uLightColor * 2.3;
  vec3 fill = mix(vec3(0.16, 0.12, 0.11), vec3(0.50, 0.50, 0.54), n.y * 0.5 + 0.5) * 0.95;
  vec3 c = albedo * (key * ndl + fill);
  c += key * 22.0 * pow(ndh, 170.0) * ndl * 0.05;
  c += stageDome(reflect(-V, n)) * fres * 0.7;
  return c;
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;
  float turn = (0.54 * o.x - 1.55 * o.z) * uVariety;

  // the red and blue records sit a little off the green one
  vec2 oR = vec2(1.0, 0.3) * uFringe * uDpr;
  vec2 oB = vec2(-0.7, -0.8) * uFringe * uDpr;
  vec3 px = dFdx(vObjPos), py = dFdy(vObjPos);
  vec3 nx = dFdx(s.N), ny = dFdy(s.N);
  vec3 rec;
  rec.r = dot(shadeRecord(vObjPos + px * oR.x + py * oR.y, normalize(s.N + nx * oR.x + ny * oR.y), s.V, s.L, turn), vec3(0.92, 0.08, 0.0));
  rec.g = dot(shadeRecord(vObjPos, s.N, s.V, s.L, turn), vec3(0.05, 0.90, 0.05));
  rec.b = dot(shadeRecord(vObjPos + px * oB.x + py * oB.y, normalize(s.N + nx * oB.x + ny * oB.y), s.V, s.L, turn), vec3(0.0, 0.08, 0.92));

  vec2 q = (gl_FragCoord.xy / uResolution - 0.5) * 2.0;
  float fall = 1.0 + uVignette * 0.45 * dot(q, q);
  rec /= fall * fall;

  // three silver negatives, then one dye per record laid on the print
  vec3 neg = filmCurve(rec, vec3(0.33), vec3(1.2 + 0.5 * uStrength));
  vec3 dens = pow(1.0 - neg, vec3(0.9)) * 3.6;
  vec3 print = exp(-(dens.r * vec3(1.0, 0.10, 0.03)      // cyan dye
                   + dens.g * vec3(0.05, 1.0, 0.13)      // magenta dye
                   + dens.b * vec3(0.0, 0.04, 1.0)));    // yellow dye
  // a thin silver key record deepens the blacks
  print *= mix(0.55, 1.0, smoothstep(0.0, 0.3, luma(neg)));
  vec3 enc = pow(mix(pow(neg, vec3(2.2)), print * 1.12, uStrength), vec3(1.0 / 2.2));

  float l = luma(enc);
  enc += filmGrain(screenPx(), 1.2, 24.0) * uGrain * 0.10 * (0.35 + 2.6 * l * (1.0 - l));

  vec3 col = pow(clamp(enc, 0.0, 1.0), vec3(2.2));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
