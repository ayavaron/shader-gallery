import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'pointillist',
  name: 'Pointillist',
  family: 'Painterly',
  tagline: 'Seurat dots of pure colour that mix in the eye, warm in the light and complementary in the shade',
  concepts: ['four overlapping object-space dot lattices', 'tone as hue probability (optical mixing)', 'complementary + blue dots in shadow', 'warm light dots and rim irradiation', 'toned canvas between dabs'],
  perf: 'Light: eight hashes for the dots + two value-noise per pixel.',
  background: '#e6dcc2',
  floor: { uColor: '#9db888', uColor2: '#c2c49a', uSun: '#ece2b4', uShade: '#6f86b8', uDots: 11, uDivision: 0.55 },
  params: {
    uColor: { type: 'color', value: '#e0503a', label: 'Local colour' },
    uColor2: { type: 'color', value: '#f08a24', label: 'Local colour 2' },
    uSun: { type: 'color', value: '#ffd84f', label: 'Light dots' },
    uShade: { type: 'color', value: '#2f45b8', label: 'Shade dots' },
    uGround: { type: 'color', value: '#efe4c6', label: 'Canvas ground' },
    uDots: { type: 'float', value: 20, min: 6, max: 45, step: 0.5, label: 'Dots per unit' },
    uDotSize: { type: 'float', value: 0.5, min: 0.25, max: 0.62, step: 0.01, label: 'Dot size' },
    uComplement: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Complement in shade' },
    uDivision: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Colour division' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uColor;
uniform vec3 uColor2;
uniform vec3 uSun;
uniform vec3 uShade;
uniform vec3 uGround;
uniform float uDots;
uniform float uDotSize;
uniform float uComplement;
uniform float uDivision;

// one jittered lattice of dabs; returns coverage, a per-dab random and a soft dome
float dabs(vec3 q, out float rnd, out float dome) {
  vec3 c = floor(q);
  vec3 h = hash33(c);
  vec3 f = q - c - 0.5 - (h - 0.5) * 0.16;
  float d = length(f);
  float r = uDotSize * (0.82 + 0.3 * h.x);
  float aa = min(fwidth(d), 0.2) + 1e-4;
  rnd = hash13(c + 3.7);
  dome = 1.0 - d / r;
  return 1.0 - smoothstep(r - aa, r + aa, d);
}

vec3 pick(float rnd, float t, vec3 local, vec3 comp, float glint) {
  // probabilities shift with tone; the eye does the mixing
  float pShade = (1.0 - t) * (1.0 - t) * 0.85 * uDivision;
  float pSun = (t * t * 0.55 + glint) * uDivision;
  vec3 lit = local * mix(0.72, 1.18, t);
  if (rnd < pShade) {
    float q = rnd / max(pShade, 1e-4);
    return q < uComplement * 0.45 ? comp : uShade * mix(0.8, 1.25, q);
  }
  if (rnd > 1.0 - pSun) return mix(uSun, vec3(1.0, 0.97, 0.86), step(0.93, rnd) * t);
  return lit;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos * uDots;

  // tone, with Seurat's irradiation: the light edge brightens against the ground
  float fres = 1.0 - s.ndv;
  float t = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  t = clamp(t + 0.2 * fres * fres * smoothstep(0.3, 0.8, t) + (vnoise(vObjPos * 3.0) - 0.5) * 0.12, 0.0, 1.0);
  float glint = pow(s.ndh, 12.0) * 0.6;

  vec3 local = mix(uColor, uColor2, smoothstep(0.35, 0.65, vnoise(vObjPos * 1.7 + 4.0)));
  // complement: reflect the local colour through its own grey
  vec3 comp = clamp(vec3(luma(local)) * 2.0 - local, 0.0, 1.0);
  comp = mix(comp, uShade, 0.25) * 1.15;

  // toned ground, cooler in shade
  vec3 col = mix(uGround, mix(uGround, uShade, 0.45), (1.0 - t) * 0.8);

  float rnd, dome, m;
  m = dabs(p, rnd, dome);
  col = mix(col, pick(rnd, t, local, comp, glint) * (0.9 + 0.16 * dome), m);
  m = dabs(p.yzx * 1.13 + 17.3, rnd, dome);
  col = mix(col, pick(rnd, t, local, comp, glint) * (0.9 + 0.16 * dome), m);
  m = dabs((p.zxy * 0.8 + p * 0.6) * 0.93 + 5.1, rnd, dome);
  col = mix(col, pick(rnd, t, local, comp, glint) * (0.9 + 0.16 * dome), m);
  m = dabs((p.xzy * 0.8 - p.yxz * 0.6) * 1.21 + 9.7, rnd, dome);
  col = mix(col, pick(rnd, t, local, comp, glint) * (0.9 + 0.16 * dome), m);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
