import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'watercolor',
  name: 'Watercolour Wash',
  family: 'Painterly',
  tagline: 'Two glazes with pooled wet edges, granulation and white paper at the rim',
  concepts: ['subtractive pigment (Beer-Lambert)', 'noise-displaced light thresholds', 'edge darkening', 'granulation', 'paper reserve highlights'],
  perf: 'Moderate: two fbm + four value-noise per pixel.',
  background: '#f7f1e3',
  floor: { uWash: '#d8c9a8', uWash2: '#e0cfa0', uShadow: '#d9cdb8', uBleed: 0.0 },
  params: {
    uPaper: { type: 'color', value: '#f7f1e3', label: 'Paper' },
    uWash: { type: 'color', value: '#5b8fd1', label: 'Wash' },
    uWash2: { type: 'color', value: '#5fb39a', label: 'Bloom tint' },
    uShadow: { type: 'color', value: '#7a4c8f', label: 'Shadow glaze' },
    uWetness: { type: 'float', value: 0.25, min: 0.02, max: 0.6, step: 0.01, label: 'Wetness' },
    uBleed: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Rim bleed' },
    uEdge: { type: 'float', value: 1.4, min: 0, max: 3, step: 0.05, label: 'Edge darkening' },
    uGranulation: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.05, label: 'Granulation' },
    uScale: { type: 'float', value: 2.2, min: 0.5, max: 6, step: 0.05, label: 'Bloom scale' },
    uOutlineColor: { type: 'color', value: '#4a4a5a', label: 'Pencil line' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 4, step: 0.1, label: 'Pencil (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uWash;
uniform vec3 uWash2;
uniform vec3 uShadow;
uniform float uWetness;
uniform float uBleed;
uniform float uEdge;
uniform float uGranulation;
uniform float uScale;

void main() {
  NPR s = nprSetup();
  vec3 op = vObjPos * uScale;
  float n1 = fbm(op) - 0.47;
  float n2 = fbm(op * 3.1 + 5.2) - 0.47;
  float fres = 1.0 - s.ndv;

  // wash 1: body colour, pulls back from the silhouette and from highlights
  float f1 = 0.62 - fres * uBleed + n1 * 0.9 + n2 * 0.25 - pow(s.ndh, 30.0) * 1.2;
  float c1 = smoothstep(0.0, uWetness, f1);
  // wash 2: shadow glaze, its edge wobbles with the same blooms
  float f2 = -s.ndl * 0.9 + 0.28 + n1 * 0.8 + n2 * 0.35;
  float c2 = smoothstep(0.0, uWetness, f2);

  // pigment settles in paper valleys
  float gran = vnoise(vObjPos * 70.0) * 0.6 + vnoise(vObjPos * 23.0) * 0.4;
  float g = 1.0 + uGranulation * (gran - 0.5) * 1.4;

  // pooling at the drying edge: 4c(1-c) peaks inside the transition
  float d1 = c1 * (0.55 + uEdge * 2.0 * c1 * (1.0 - c1)) * g;
  float d2 = c2 * (0.7 + uEdge * 2.0 * c2 * (1.0 - c2)) * g;

  vec3 col = uPaper;
  vec3 wash = mix(uWash, uWash2, smoothstep(-0.15, 0.25, n1 + n2 * 0.5));
  col *= pow(max(wash, 1e-3), vec3(d1));
  col *= pow(max(uShadow, 1e-3), vec3(d2 * 0.9));

  float paper = vnoise(vec3(screenPx() * 0.35, 0.0)) * 0.6 + vnoise(vec3(screenPx() * 1.3, 1.0)) * 0.4;
  col *= 1.0 - 0.06 * (paper - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
