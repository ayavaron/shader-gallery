import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a room whose six cube faces each carry a different two-colour pattern.
const ENV = /* glsl */ `
uniform float uScale;

// cube face index (+X,-X,+Y,-Y,+Z,-Z = 0..5) and face coordinates in -1..1
float cubeFace(vec3 d, out vec2 uv) {
  vec3 a = abs(d);
  if (a.x >= a.y && a.x >= a.z) {
    uv = vec2(d.x > 0.0 ? -d.z : d.z, d.y) / a.x;
    return d.x > 0.0 ? 0.0 : 1.0;
  }
  if (a.y >= a.z) {
    uv = vec2(d.x, d.y > 0.0 ? -d.z : d.z) / a.y;
    return d.y > 0.0 ? 2.0 : 3.0;
  }
  uv = vec2(d.z > 0.0 ? d.x : -d.x, d.y) / a.z;
  return d.z > 0.0 ? 4.0 : 5.0;
}

vec3 cubeDir(float f, vec2 uv) {
  if (f < 0.5) return normalize(vec3(1.0, uv.y, -uv.x));
  if (f < 1.5) return normalize(vec3(-1.0, uv.y, uv.x));
  if (f < 2.5) return normalize(vec3(uv.x, 1.0, -uv.y));
  if (f < 3.5) return normalize(vec3(uv.x, -1.0, uv.y));
  if (f < 4.5) return normalize(vec3(uv.x, uv.y, 1.0));
  return normalize(vec3(-uv.x, uv.y, -1.0));
}

const vec3 FACE_INK[6] = vec3[6](
  vec3(1.0, 0.16, 0.1),  vec3(0.012, 0.37, 0.35), vec3(1.0, 0.58, 0.045),
  vec3(0.04, 0.05, 0.34), vec3(0.8, 0.07, 0.25),  vec3(0.1, 0.48, 0.1));
const vec3 FACE_PAPER[6] = vec3[6](
  vec3(1.0, 0.88, 0.67), vec3(0.58, 0.89, 0.75), vec3(1.0, 0.94, 0.79),
  vec3(0.57, 0.55, 1.0),  vec3(1.0, 0.65, 0.76),  vec3(0.82, 0.93, 0.56));

vec3 proceduralEnv(vec3 d) {
  vec2 uv;
  float f = cubeFace(d, uv);
  float k = uScale;
  float ps[6];
  ps[0] = sin((uv.x + uv.y) * k * 3.1416);                              // diagonal stripes
  ps[1] = sin(length(uv) * k * 6.2832);                                 // rings
  ps[2] = sin(uv.x * k * 3.1416) * sin(uv.y * k * 3.1416) * 2.0;        // checker
  vec2 g = fract(uv * k * 0.5 + 0.5) - 0.5;
  ps[3] = (0.3 - length(g)) * 8.0;                                      // dots
  ps[4] = sin(uv.y * k * 6.2832 + sin(uv.x * k * 4.0) * 1.3);           // waves
  ps[5] = sin((uv.y + abs(uv.x) * 0.9) * k * 6.2832);                   // chevrons
  int i = int(f + 0.5);
  float p = ps[i];
  float m = clamp(p / (fwidth(p) * 1.5 + 0.03) + 0.5, 0.0, 1.0);
  vec3 col = mix(FACE_PAPER[i], FACE_INK[i], m);
  float edge = 1.0 - max(abs(uv.x), abs(uv.y));
  return col * (0.8 + 0.2 * smoothstep(0.0, 0.25, edge));
}
`;

export default {
  id: 'six-face-room',
  name: 'Six-Face Room',
  family: 'Animated cube maps',
  tagline: 'Enamel toys reflecting a room of six patterned walls, each moving its own way, seams inked',
  concepts: ['per-face cube-map animation (scroll, breathe, spin, drift, swirl, kaleido fold)', 'six patterned faces', 'inked cube seams in the reflection', 'enamel fresnel over cel body', 'the wall facing the light glows'],
  perf: 'Light: no noise, one env lookup, a little face maths.',
  background: '#191b2a',
  floor: { uGloss: 0.1, uRim: 0.15, uSeam: 0.6, uBody: '#3a3550' },
  params: {
    uBody: { type: 'color', value: '#f6efe2', label: 'Enamel body' },
    uSeamColor: { type: 'color', value: '#15121d', label: 'Seam ink' },
    uScale: { type: 'float', value: 3, min: 1, max: 8, step: 0.5, label: 'Pattern scale' },
    uSpeed: { type: 'float', value: 1, min: 0, max: 3, step: 0.05, label: 'Wall motion' },
    uSeam: { type: 'float', value: 1.5, min: 0, max: 5, step: 0.1, label: 'Seam (px)' },
    uGloss: { type: 'float', value: 0.72, min: 0, max: 1, step: 0.01, label: 'Gloss' },
    uRim: { type: 'float', value: 1, min: 0, max: 1, step: 0.01, label: 'Rim reflection' },
    uLitWall: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Lit wall glow' },
    uOutlineColor: { type: 'color', value: '#15121d', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  env: {
    code: ENV,
    // walls bleed into each other: a slow twist about the cube diagonal carries colour across seams
    feedback: /* glsl */ `
vec3 envFeedback(vec3 d) {
  vec3 tw = normalize(d + uDelta * 0.35 * (d.yzx - d.zxy));
  vec2 uv;
  float f = cubeFace(d, uv);
  vec3 prev = prevEnv(tw);
  // faces nearest their centre repaint fastest, so the seams keep the smeared colour longest
  float edge = 1.0 - max(abs(uv.x), abs(uv.y));
  float k = 1.0 - exp(-uDelta * mix(0.15, 1.2, edge));
  return mix(prev, sourceEnv(d), k);
}
`,
  },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uBody;
uniform vec3 uSeamColor;
uniform float uSpeed;
uniform float uSeam;
uniform float uGloss;
uniform float uLitWall;
uniform float uRim;

mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float mirrorWrap(float x) { return abs(mod(x - 1.0, 4.0) - 2.0) - 1.0; }

// each wall moves its own way, folded back so it stays on its face
vec3 roomMap(vec3 d, out vec2 uv0) {
  vec2 uv;
  float f = cubeFace(d, uv);
  uv0 = uv;
  float t = uTime * uSpeed;
  if (f < 0.5) uv += vec2(t * 0.12);
  else if (f < 1.5) uv *= 1.0 + 0.25 * sin(t * 0.5);
  else if (f < 2.5) uv = rot2(t * 0.15) * uv;
  else if (f < 3.5) uv += vec2(t * 0.1, 0.0);
  else if (f < 4.5) uv = rot2((1.0 - length(uv)) * 1.6 * sin(t * 0.3)) * uv;
  else uv = abs(rot2(t * 0.12) * uv) - 0.3;
  uv = vec2(mirrorWrap(uv.x), mirrorWrap(uv.y));
  return cubeDir(f, uv);
}

void main() {
  NPR s = nprSetup();
  vec3 R = reflect(-s.V, s.N);
  vec2 uv0;
  vec3 m = roomMap(R, uv0);
  vec3 e = envLookup(m);

  // the wall the light sits in glows
  vec2 tmp;
  float wallR = cubeFace(R, tmp);
  float wallL = cubeFace(s.L, tmp);
  e *= 1.0 + uLitWall * (1.0 - step(0.5, abs(wallR - wallL)));

  // inked seams where the reflection crosses a cube edge
  float edge = 1.0 - max(abs(uv0.x), abs(uv0.y));
  float w = edge / (fwidth(edge) + 1e-5);
  float seam = (1.0 - smoothstep(uSeam * 0.5, uSeam * 0.5 + 1.0, w)) * step(0.01, uSeam);
  e = mix(e, uSeamColor, seam);

  float cel = 0.55 + 0.45 * smoothstep(0.0, 0.08, s.ndl);
  vec3 body = uBody * cel * (0.35 + 0.65 * uLightColor);
  float F = uGloss + (1.0 - uGloss) * pow(1.0 - s.ndv, 3.0) * uRim;
  vec3 col = mix(body, e, F);
  // hard enamel highlight
  float sp = s.ndh;
  float aa = fwidth(sp) + 1e-4;
  col = mix(col, vec3(1.0), smoothstep(0.985 - aa, 0.985 + aa, sp) * 0.9 * uGloss);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
