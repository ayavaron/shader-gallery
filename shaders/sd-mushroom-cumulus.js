import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sd-mushroom-cumulus',
  name: 'Unexplained Cumulus',
  family: 'Early diffusion',
  tagline: 'Cauliflower cloud billows rolling upward for no reason, with a thin cross or two stuck in them',
  concepts: ['two-scale cellular puffs (F1 domes)', 'bump lighting from puff centres', 'over-sharpened crease halos', 'sky bounce in the shadows', 'cross decals that pop in and out', 'paint speckle'],
  perf: 'Moderate: 54 hash lookups for the two puff layers.',
  background: '#2a66d2',
  floor: { uPuffs: 1.1, uBulge: 0.5, uCrosses: 0, uRoll: 0.03, uHalo: 0.3 },
  params: {
    uCloud: { type: 'color', value: '#f6f1e6', label: 'Cloud' },
    uShadow: { type: 'color', value: '#b5a392', label: 'Shadow' },
    uCrease: { type: 'color', value: '#4b4038', label: 'Creases' },
    uSky: { type: 'color', value: '#2a66d2', label: 'Sky bounce' },
    uPuffs: { type: 'float', value: 2.3, min: 0.8, max: 6, step: 0.05, label: 'Puffs per unit' },
    uBulge: { type: 'float', value: 1.1, min: 0, max: 2, step: 0.01, label: 'Billow depth' },
    uRoll: { type: 'float', value: 0.12, min: 0, max: 1, step: 0.01, label: 'Roll speed' },
    uHalo: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Sharpen halo' },
    uCrosses: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Crosses' },
    uSpeckle: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Speckle' },
    uOutlineColor: { type: 'color', value: '#1a1512', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uCloud;
uniform vec3 uShadow;
uniform vec3 uCrease;
uniform vec3 uSky;
uniform float uPuffs;
uniform float uBulge;
uniform float uRoll;
uniform float uHalo;
uniform float uCrosses;
uniform float uSpeckle;

// nearest puff centre: distance, and the vector from this point to it
float puffF1(vec3 x, out vec3 toC) {
  vec3 n = floor(x), f = fract(x);
  float md = 8.0;
  toC = vec3(0.0);
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 r = g + hash33(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; toC = r; }
  }
  return sqrt(md);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  vec3 q = p * uPuffs;
  q.y -= uTime * uRoll;                                  // the whole thing keeps boiling upward
  q += (fbm(p * 1.4 + 2.0) - 0.47) * 0.7;
  vec3 c1, c2;
  float f1 = puffF1(q, c1);
  float f2 = puffF1(q * 2.7 + 3.0, c2);

  // each puff is its own little dome: lean the normal away from the puff centre
  vec3 lean = mat3(modelMatrix) * (-c1 - c2 * 0.45);
  vec3 N = normalize(s.N + lean * uBulge);
  float ndl = dot(N, s.L);
  float lit = smoothstep(-0.3, 0.55, ndl);
  float hot = smoothstep(0.55, 0.95, ndl);

  float crease = max(smoothstep(0.46, 0.72, f1), 0.55 * smoothstep(0.5, 0.75, f2));
  float ring = smoothstep(0.26, 0.44, f1) * (1.0 - smoothstep(0.44, 0.56, f1));   // unsharp-mask overshoot

  vec3 shade = mix(uShadow, uSky * 0.9 + 0.12, 0.42 * clamp(0.6 - N.y * 0.6, 0.0, 1.0));
  vec3 col = mix(shade, uCloud, lit);
  col = mix(col, uCrease, crease * (0.85 - 0.35 * lit));
  col += uHalo * ring * (0.1 + 0.25 * lit);
  col = mix(col, vec3(1.0), hot * 0.5);
  col *= mix(0.78, 1.0, smoothstep(-0.9, 0.4, p.y));     // sootier toward the stem
  col *= mix(vec3(1.0), uLightColor, 0.5);

  // crosses: a thin post and a bar, one per cell, drawn where the surface cuts through them
  vec3 cq = p * 1.35 + 0.31;
  vec3 id = floor(cq);
  vec3 h = hash33(id + 4.0);
  float tick = floor(uTime * 0.4 + h.z * 9.0);
  if (hash13(id + tick * 0.37) < uCrosses) {
    vec3 d = fract(cq) - 0.5 - (h - 0.5) * 0.2;
    vec3 on = normalize(vObjNormal);
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), on) + vec3(1e-4, 0.0, 0.0));
    float hor = abs(dot(d, side));
    float aa = fwidth(hor) + fwidth(d.y) + 1e-4;
    float post = (1.0 - smoothstep(0.022, 0.022 + aa, hor)) * smoothstep(-0.32, -0.32 + aa, d.y) * (1.0 - smoothstep(0.24, 0.24 + aa, d.y));
    float bar = (1.0 - smoothstep(0.02, 0.02 + aa, abs(d.y - 0.1))) * (1.0 - smoothstep(0.13, 0.13 + aa, hor));
    float near = (1.0 - smoothstep(0.2, 0.3, abs(dot(d, on)))) * step(abs(on.y), 0.8);
    col = mix(col, vec3(0.05, 0.04, 0.04), max(post, bar) * near);
  }

  float sp = smoothstep(0.78, 0.86, vnoise(p * 50.0));
  float sp2 = smoothstep(0.76, 0.84, vnoise(p * 33.0 + 7.0));
  col *= 1.0 - sp * uSpeckle * 0.35;
  col = mix(col, uSky, sp2 * uSpeckle * 0.3 * (1.0 - lit));
  col = mix(col, uSky * 1.25, pow(1.0 - s.ndv, 4.0) * 0.35);   // haze at the edges

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
