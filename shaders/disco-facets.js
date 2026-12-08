import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a dark dance hall with coloured spotlights sweeping in opposite directions.
const ENV = /* glsl */ `
uniform vec3 uRoom;

vec3 hueRGB(float h) {
  return clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}
vec3 rotY(vec3 d, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
}

vec3 proceduralEnv(vec3 d) {
  vec3 col = uRoom * (0.45 + 0.55 * clamp(d.y * 0.5 + 0.5, 0.0, 1.0));
  float a = atan(d.z, d.x);
  col += mix(uRoom, hueRGB(d.y * 0.5 + uTime * 0.03), 0.5) * 1.2 * smoothstep(0.55, 1.0, sin(a * 10.0 + d.y * 4.0)) * (1.0 - abs(d.y));
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float az = fi * 1.047 + uTime * 0.35 * (mod(fi, 2.0) * 2.0 - 1.0);
    float el = 0.1 + 0.55 * fract(fi * 0.618);
    vec3 b = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
    float k = max(dot(d, b), 0.0);
    col += hueRGB(fi / 6.0 + uTime * 0.02) * (smoothstep(0.9, 0.93, k) * 1.8 + pow(k, 6.0) * 0.45);
  }
  return col;
}
`;

export default {
  id: 'disco-facets',
  name: 'Disco Facets',
  family: 'Animated cube maps',
  tagline: 'Mirror tiles on every surface, each flat facet catching a kaleidoscoped dance hall',
  concepts: ['object-space mirror tiles with flat facet normals (first-order Taylor from screen derivatives)', 'kaleidoscope fold of the cube-map lookup', 'sweeping spotlight env', 'per-tile jitter', 'tiles that face the light flash, plus twinkles', 'grout lines'],
  perf: 'Light: one env lookup, six spot cones, a 2x2 solve for the facet normal.',
  background: '#120a1e',
  floor: { uTile: 1.4, uJitter: 0.04, uGlint: 0.3, uMirror: 0.4 },
  params: {
    uRoom: { type: 'color', value: '#3a1a6e', label: 'Room' },
    uGroutColor: { type: 'color', value: '#130b1d', label: 'Grout' },
    uTile: { type: 'float', value: 7, min: 2, max: 20, step: 0.5, label: 'Tiles per unit' },
    uJitter: { type: 'float', value: 0.12, min: 0, max: 0.4, step: 0.005, label: 'Tile jitter' },
    uSectors: { type: 'float', value: 6, min: 1, max: 12, step: 1, label: 'Kaleidoscope sectors' },
    uSpin: { type: 'float', value: 0.15, min: 0, max: 1, step: 0.01, label: 'Kaleidoscope spin' },
    uGlint: { type: 'float', value: 1, min: 0, max: 2, step: 0.05, label: 'Glints' },
    uMirror: { type: 'float', value: 1, min: 0.2, max: 1.5, step: 0.01, label: 'Mirror brightness' },
    uOutlineColor: { type: 'color', value: '#130b1d', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  env: {
    code: ENV,
    // light trails: last frame turns and fades, and anything brighter in the source cuts through
    feedback: /* glsl */ `
vec3 envFeedback(vec3 d) {
  vec3 prev = prevEnv(rotY(d, -uDelta * 0.4)) * exp(-uDelta * 0.9);
  return max(prev, sourceEnv(d));
}
`,
  },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uGroutColor;
uniform float uTile;
uniform float uJitter;
uniform float uSectors;
uniform float uSpin;
uniform float uGlint;
uniform float uMirror;

// fold the azimuth into mirrored sectors that slowly turn
vec3 kaleido(vec3 d) {
  float a = atan(d.z, d.x) + uTime * uSpin;
  float sec = 6.2832 / uSectors;
  a = abs(mod(a, sec) - 0.5 * sec);
  float r = length(d.xz);
  return vec3(cos(a) * r, d.y, sin(a) * r);
}

void main() {
  NPR s = nprSetup();
  // triplanar tile grid in object space
  vec3 an = abs(vObjNormal);
  vec3 p = vObjPos * uTile;
  vec2 uv; float axis;
  if (an.x >= an.y && an.x >= an.z) { uv = p.yz; axis = 0.0; }
  else if (an.y >= an.z) { uv = p.xz; axis = 1.0; }
  else { uv = p.xy; axis = 2.0; }
  vec2 id = floor(uv);
  vec2 f = uv - id;

  // tile centre in object space, then the normal there by a first-order Taylor step
  vec2 cuv = (id + 0.5) / uTile;
  vec3 c3 = vObjPos;
  if (axis < 0.5) c3.yz = cuv; else if (axis < 1.5) c3.xz = cuv; else c3.xy = cuv;
  vec3 delta = c3 - vObjPos;
  vec3 dpx = dFdx(vObjPos), dpy = dFdy(vObjPos);
  vec3 dnx = dFdx(s.N), dny = dFdy(s.N);
  float m11 = dot(dpx, dpx), m12 = dot(dpx, dpy), m22 = dot(dpy, dpy);
  float det = m11 * m22 - m12 * m12;
  vec3 Nf = s.N;
  if (det > 1e-14) {
    float r1 = dot(dpx, delta), r2 = dot(dpy, delta);
    float ca = (m22 * r1 - m12 * r2) / det, cb = (m11 * r2 - m12 * r1) / det;
    Nf = s.N + clamp(ca, -40.0, 40.0) * dnx + clamp(cb, -40.0, 40.0) * dny;
  }
  vec3 tid = vec3(id, axis);
  Nf = normalize(Nf + (hash33(tid) - 0.5) * uJitter);
  if (dot(Nf, s.V) < 0.02) Nf = normalize(Nf + s.V * 0.1);

  vec3 R = reflect(-s.V, Nf);
  vec3 col = envLookup(kaleido(R)) * uMirror * (0.85 + 0.3 * hash13(tid + 3.0));
  col *= vec3(0.92, 0.95, 1.05);

  // facets that point the light at the camera flash white; a few twinkle
  float g = pow(max(dot(R, s.L), 0.0), 90.0);
  float tw = step(0.965, hash13(tid + floor(uTime * 2.5)));
  vec2 q = f - 0.5;
  float star = exp(-abs(q.x) * 30.0) * exp(-abs(q.y) * 4.0) + exp(-abs(q.y) * 30.0) * exp(-abs(q.x) * 4.0);
  col += uLightColor * uGlint * (g * 1.4 + tw * star * 0.9 * (0.4 + 0.6 * max(s.ndl, 0.0)));

  // grout
  vec2 e2 = min(f, 1.0 - f);
  float e = min(e2.x, e2.y);
  float aa = fwidth(e) + 1e-4;
  float grout = 1.0 - smoothstep(0.06 - aa, 0.06 + aa, e);
  col = mix(col, uGroutColor * (0.6 + 0.6 * max(s.ndl, 0.0)), grout);

  col = col / (1.0 + 0.2 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
