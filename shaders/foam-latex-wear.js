import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'foam-latex-wear',
  name: 'Foam Latex Wear',
  family: 'Stop motion',
  tagline: 'Painted foam latex puppet skin, rubbed back to bare foam where it gets handled',
  concepts: ['stepped time (handling creases on twos)', 'wear mask from curvature, facet edges and reach', 'three paint levels (paint, thin, bare foam)', 'porous derivative bump', 'mould seam line', 'matte wrap light with tacky sheen'],
  perf: 'Moderate: one fbm, several value-noise lookups and a derivative bump.',
  background: '#22363b',
  floor: { uPaint: '#4f6a68', uPaint2: '#4a6564', uFoam: '#7f8f84', uWear: 0.0, uSeam: 0.0, uCrease: 0.0, uPores: 0.5, uSheen: 0.4 },
  params: {
    uPaint: { type: 'color', value: '#e58f5e', label: 'Paint' },
    uPaint2: { type: 'color', value: '#d9705a', label: 'Airbrush mottle' },
    uFoam: { type: 'color', value: '#ecd2a0', label: 'Bare foam' },
    uShadow: { type: 'color', value: '#8c5566', label: 'Shadow tint' },
    uWear: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Paint wear' },
    uPores: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Pores' },
    uSeam: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Mould seam' },
    uCrease: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Handling creases' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Tacky sheen' },
    uFps: { type: 'float', value: 12, min: 2, max: 24, step: 1, label: 'Frames per second' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaint;
uniform vec3 uPaint2;
uniform vec3 uFoam;
uniform vec3 uShadow;
uniform float uWear;
uniform float uPores;
uniform float uSeam;
uniform float uCrease;
uniform float uSheen;
uniform float uFps;

vec3 bumpNormal(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * N - g);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float fr = floor(uTime * uFps);
  vec3 fo = hash33(vec3(mod(fr, 97.0), 6.0, 2.0));
  vec3 fo2 = hash33(vec3(mod(floor(fr / 2.0), 89.0), 2.0, 8.0));

  // where hands rub: far-reaching parts, tight ridges, and the edges and corners of flat facets
  float curv = length(fwidth(normalize(vWorldNormal))) / max(length(fwidth(vWorldPos)), 1e-5);
  float curvW = smoothstep(2.5, 6.0, curv);
  float reach = smoothstep(0.84, 1.05, length(p));
  float facet = 1.0 - dot(normalize(vObjNormal), normalize(p));
  float edgeW = smoothstep(0.05, 0.17, facet) * (1.0 - smoothstep(0.1, 0.8, curv));

  // mould seam: a thin raised flash line where the two mould halves met
  float sd = abs(p.x + 0.025 * sin(p.y * 8.0 + p.z * 5.0));
  float seam = exp(-pow(sd / 0.013, 2.0)) * min(uSeam, 2.0);

  // wear: paint -> thin paint -> bare foam, only on those high points, broken up by noise
  float wn = fbm(p * 3.2 + 1.3) - 0.47;
  float score = (0.42 * reach + 0.14 * curvW * reach + 0.20 * curvW + 0.60 * edgeW + 0.42 * seam) * min(uWear, 2.0) + wn * 0.55;
  float won = step(0.001, uWear);
  float bare = smoothstep(0.50, 0.62, score) * won;
  float thin = smoothstep(0.26, 0.52, score) * won;
  float thr = 0.50, ww = 0.12;
  wn = score;

  // pores (open-cell foam): small pits, plus a few big bubbles
  float pw = length(fwidth(p));
  float pit = smoothstep(0.60, 0.82, vnoise(p * 50.0)) * (1.0 - smoothstep(0.4, 1.3, pw * 50.0));
  float bubble = smoothstep(0.72, 0.84, vnoise(p * 17.0 + 3.0)) * (1.0 - smoothstep(0.4, 1.3, pw * 17.0));
  float poreVis = uPores * mix(0.22, 1.0, max(bare, thin * 0.5));

  // creases where the fingers bent the skin for this pose
  float grip = smoothstep(0.52, 0.64, vnoise(p * 1.4 + fo2 * 3.0 + 2.0)) * uCrease;
  vec3 cq = vec3(dot(p, vec3(0.7, 0.5, 0.5)) * 4.0, dot(p, vec3(-0.5, 0.8, -0.2)) * 15.0, dot(p, vec3(-0.5, -0.2, 0.84)) * 4.0);
  float cn = abs(vnoise(cq + fo2 * 2.0) - 0.5) * 2.0;
  float crease = (1.0 - smoothstep(0.0, 0.22, cn)) * grip;

  float h = -pit * 0.0035 * poreVis - bubble * 0.010 * poreVis
          - crease * 0.008 + seam * 0.007 - bare * 0.004
          + (vnoise(p * 5.0) + 0.5 * vnoise(p * 11.0 + 2.0) - 0.75) * 0.010;
  vec3 N = bumpNormal(s.N, h);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);

  // paint: airbrushed two-tone, darker underneath
  float mot = smoothstep(0.36, 0.62, vnoise(p * 1.5 + 4.0) * 0.7 + vnoise(p * 3.4 + 1.0) * 0.3);
  vec3 paint = mix(uPaint, uPaint2, mot * 0.45);
  paint *= 0.86 + 0.22 * clamp(normalize(vObjNormal).y * 0.5 + 0.5, 0.0, 1.0);
  vec3 foam = uFoam * (0.90 + 0.18 * vnoise(p * 6.0));
  vec3 thinCol = mix(paint, foam, 0.40) * 1.04;
  vec3 base = mix(paint, thinCol, thin);
  // a darker dirty rim where the paint edge lifts
  float rimE = bare * (1.0 - smoothstep(thr + ww, thr + ww + 0.035, wn));
  base = mix(base, foam, bare);
  base *= 1.0 - 0.14 * rimE;
  base *= 1.0 - (pit * 0.22 + bubble * 0.24) * poreVis;
  base *= 1.0 - 0.16 * crease;
  base = mix(base, base * vec3(0.80, 0.72, 0.66), 0.25 * grip * (1.0 - bare));   // finger grease dulls the paint

  float lit = smoothstep(-0.38, 0.92, ndl);
  vec3 col = base * mix(uShadow * 1.25, uLightColor * (1.0 + 0.05 * (fo.x - 0.5)), lit);
  col += base * vec3(1.0, 0.55, 0.35) * pow(1.0 - abs(ndl), 3.0) * 0.10 * (0.4 + 0.6 * bare);

  // tacky sheen: broad, weak, broken by pores; none on bare foam
  float tack = uSheen * (1.0 - bare) * (1.0 - 0.5 * thin) * (0.6 + 0.8 * vnoise(p * 9.0)) * (1.0 - pit * 0.8);
  col += uLightColor * (pow(ndh, 10.0) * 0.07 + pow(ndh, 50.0) * 0.06) * tack * smoothstep(-0.1, 0.3, ndl);
  col += mix(base, vec3(0.8, 0.85, 1.0), 0.5) * pow(1.0 - s.ndv, 3.0) * 0.16 * (0.3 + 0.7 * lit);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
