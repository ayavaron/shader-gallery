import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'crater-flip',
  name: 'Crater Flip',
  family: 'Depth illusions',
  tagline: 'Studs that turn into dimples as a wave passes: every depth cue (shading, cast shadow, parallax) flips together',
  concepts: ['analytic dome normals on a flat surface', 'signed relief wave (dome to dent)', 'cast crescent shadow from the light tangent', 'parallax-shifted apex mark', 'glazed ceramic cel light with fresnel', 'per-cell hashed lattice'],
  perf: 'Cheap: two cell lookups per pixel, no loops.',
  background: '#e9ddd0',
  floor: { uRadius: 0, uClay: '#d6c6b4' },
  params: {
    uClay: { type: 'color', value: '#f0d9c0', label: 'Ceramic' },
    uShade: { type: 'color', value: '#7a4a6e', label: 'Shadow tint' },
    uMark: { type: 'color', value: '#e2553a', label: 'Apex mark' },
    uCells: { type: 'float', value: 1.9, min: 0.8, max: 7, step: 0.05, label: 'Studs per unit' },
    uRadius: { type: 'float', value: 0.32, min: 0, max: 0.36, step: 0.005, label: 'Stud radius' },
    uRelief: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Relief strength' },
    uWave: { type: 'float', value: 0.5, min: 0, max: 3, step: 0.01, label: 'Flip wave speed' },
    uWaveLen: { type: 'float', value: 1.4, min: 0.2, max: 6, step: 0.05, label: 'Flip wave length' },
    uGloss: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Glaze' },
    uOutlineColor: { type: 'color', value: '#5a3a4a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uClay;
uniform vec3 uShade;
uniform vec3 uMark;
uniform float uCells;
uniform float uRadius;
uniform float uRelief;
uniform float uWave;
uniform float uWaveLen;
uniform float uGloss;

// offset of P from the stud centre of its cell
vec3 stud(vec3 P, out vec3 cell) {
  cell = floor(P);
  return P - cell - 0.5 - (hash33(cell) - 0.5) * 0.24;
}
// +1 = dome, -1 = dent, travelling through the lattice
float relief(vec3 cell) {
  float ph = dot(cell + 0.5, vec3(0.6, 0.75, 0.3)) / (uWaveLen * uCells) - uTime * uWave * 0.25;
  return clamp(sin(ph * 6.2832) * 2.5, -1.0, 1.0);
}

void main() {
  NPR s = nprSetup();
  mat3 m3 = mat3(modelMatrix);
  mat3 inv = inverse(m3);
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;
  vec3 Lo = normalize(inv * s.L);
  vec3 Vo = normalize(inv * s.V);
  vec3 Lt = Lo - nO * dot(Lo, nO);      // light and view, flattened into the surface
  vec3 Vt = Vo - nO * dot(Vo, nO);

  vec3 P = vObjPos * uCells + 0.5;
  vec3 cell;
  vec3 p = stud(P, cell);
  float r = max(uRadius, 1e-3);
  float sg = relief(cell) * uRelief;
  vec3 pt = p - nO * dot(p, nO);
  float rr = length(p) / r;
  float aa = fwidth(rr) + 1e-4;
  float inside = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, rr)) * step(0.001, uRadius);

  // spherical cap: height and slope in closed form
  float h = sqrt(max(1.0 - rr * rr, 0.0));
  vec3 slope = (pt / r) / max(h, 0.25);
  vec3 No = normalize(nO + slope * sg * 0.9 * inside);
  vec3 N = normalize(m3 * No);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);

  // shadow cast by a dome onto the ground beyond it (dents shade themselves through the normal)
  vec3 c2;
  vec3 p2 = stud(P + Lt * r * 0.55, c2);
  float sg2 = relief(c2) * uRelief;
  float rr2 = length(p2) / r;
  float castSh = (1.0 - smoothstep(0.85, 1.05, rr2)) * max(sg2, 0.0) * (1.0 - inside) * step(0.001, uRadius);
  // and the lit lip a dent shows on its far side, a dome's contact occlusion on the near side
  float ring = smoothstep(1.0, 1.0 + 0.18, rr) * (1.0 - smoothstep(1.18, 1.5, rr));

  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
  float tone = 0.25 + 0.5 * smoothstep(0.38, 0.62, wrap) + 0.25 * smoothstep(0.78, 0.9, wrap);
  tone *= 1.0 - 0.5 * castSh;
  tone *= 1.0 - 0.12 * ring * abs(sg) * step(0.001, uRadius);
  vec3 col = mix(uShade, uClay, tone) * uLightColor;

  // a painted dot at the apex: parallax slides it toward you on a dome, away in a dent
  vec3 pm = pt - Vt * sg * r * 0.45 * h;
  float md = length(pm) / r;
  float ma = fwidth(md) + 1e-4;
  float mark = (1.0 - smoothstep(0.2 - ma, 0.2 + ma, md)) * inside;
  col = mix(col, uMark * (0.55 + 0.45 * tone), mark);
  float lineK = (1.0 - smoothstep(0.03, 0.03 + ma, abs(md - 0.62))) * inside;
  col = mix(col, uMark * (0.55 + 0.45 * tone), lineK * 0.6);

  col += uLightColor * smoothstep(0.45, 0.55, pow(ndh, 60.0)) * 0.55 * uGloss;
  col += uClay * pow(1.0 - s.ndv, 4.0) * 0.25 * uGloss;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
