import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'terrazzo',
  name: 'Terrazzo',
  family: 'Materials & craft',
  tagline: 'Angular stone chips in three sizes scattered through warm cement, honed flat and polished to a soft mirror sheen',
  concepts: ['3D cell-scattered convex chips', 'three size layers', 'per-stone palette and veins', 'polished sheen with sky reflection', 'sand-speckled matte matrix'],
  perf: 'Light: three cell lookups, two fbm per pixel.',
  background: '#e7e0d4',
  floor: { uScale: 1.6, uSheen: 0.7, uDensity: 0.45 },
  params: {
    uCement: { type: 'color', value: '#d6cbb9', label: 'Cement' },
    uScale: { type: 'float', value: 3.0, min: 1, max: 8, step: 0.05, label: 'Chip scale' },
    uDensity: { type: 'float', value: 0.55, min: 0.2, max: 1, step: 0.01, label: 'Chip density' },
    uSat: { type: 'float', value: 1.0, min: 0, max: 1.4, step: 0.01, label: 'Stone colour' },
    uVein: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Marble veins' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Polish' },
    uOutlineColor: { type: 'color', value: '#4a4138', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uCement;
uniform float uScale;
uniform float uDensity;
uniform float uSat;
uniform float uVein;
uniform float uSheen;

const vec3 STONE[8] = vec3[8](
  vec3(0.71, 0.34, 0.23),  // terracotta
  vec3(0.25, 0.42, 0.35),  // slate green
  vec3(0.21, 0.21, 0.24),  // charcoal
  vec3(0.93, 0.91, 0.86),  // marble
  vec3(0.83, 0.60, 0.23),  // ochre
  vec3(0.80, 0.54, 0.54),  // rose
  vec3(0.37, 0.50, 0.60),  // blue-grey
  vec3(0.36, 0.23, 0.30)   // plum
);

// one layer of chips; returns coverage and the chip's colour
float chipLayer(vec3 p, float S, float seed, out vec3 colOut, out float edgeOut) {
  vec3 x = p * S + seed * 3.7;
  vec3 c = floor(x);
  vec3 r = fract(x) - 0.5;
  vec3 hh = hash33(c + seed);
  r -= (hh - 0.5) * 0.4;
  float R = 0.13 + 0.16 * hash13(c + 4.3 + seed);
  float d = -1.0;
  for (int i = 0; i < 4; i++) {
    vec3 n = normalize(hash33(c * 1.3 + float(i) * 7.1 + seed) - 0.5 + 1e-3);
    d = max(d, dot(r, n));
  }
  d /= R;
  float aa = fwidth(d) * 1.2 + 1e-3;
  float cov = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float exists = step(hash13(c + 11.0 + seed), uDensity);
  float id = hash13(c + 23.0 + seed);
  int k = int(floor(id * 7.999));
  vec3 st = srgbToLinear(STONE[k]);
  st = mix(vec3(luma(st)), st, uSat);
  st *= 0.82 + 0.36 * hash13(c + 31.0);
  // grain inside the stone, and veins in the pale marble
  float g = vnoise(p * 26.0 + id * 40.0) * 0.8 + 0.1;
  st *= 0.82 + 0.4 * g;
  if (k == 3) {
    float v = abs(sin(dot(p, hh - 0.5) * 38.0 + vnoise(p * 6.0) * 7.0));
    st = mix(st, vec3(0.42, 0.43, 0.46), (1.0 - smoothstep(0.0, 0.2, v)) * 0.6 * uVein);
  }
  colOut = st;
  edgeOut = smoothstep(0.78, 1.0, d);
  return cov * exists;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // cement matrix with sand speckle
  float sand = vnoise(p * 90.0) * 0.5 + vnoise(p * 210.0) * 0.5;
  vec3 col = uCement * (0.86 + 0.28 * fbm(p * 7.0)) * (0.9 + 0.2 * sand);
  float edgeShade = 0.0;

  vec3 sc; float e;
  float cv = chipLayer(p, uScale, 0.0, sc, e);
  col = mix(col, sc * (1.0 - 0.18 * e), cv);
  float cov = cv;
  cv = chipLayer(p, uScale * 1.9, 1.0, sc, e);
  col = mix(col, sc * (1.0 - 0.18 * e), cv * (1.0 - cov));
  cov = max(cov, cv);
  cv = chipLayer(p, uScale * 3.9, 2.0, sc, e);
  col = mix(col, sc * (1.0 - 0.18 * e), cv * (1.0 - cov));
  cov = max(cov, cv);

  // polished flat surface, a little glossier on stone than on cement
  float ndl = s.ndl;
  float diff = mix(0.4, 1.08, smoothstep(-0.3, 0.9, ndl));
  col *= diff * uLightColor;
  vec3 R = reflect(-s.V, s.N);
  vec3 sky = mix(vec3(0.3, 0.28, 0.27), vec3(1.0, 0.99, 0.96), smoothstep(-0.2, 0.9, R.y));
  float fres = 0.03 + 0.4 * pow(1.0 - s.ndv, 4.0);
  float gl = mix(0.55, 1.0, cov) * uSheen;
  col = col * (1.0 - fres * gl * 0.5) + sky * fres * gl * 0.6;
  col += (pow(s.ndh, 90.0) * 0.7 + pow(s.ndh, 16.0) * 0.12) * gl * uLightColor;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
