import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'retro-beads',
  name: 'Retro Beads',
  family: 'Light & optics',
  tagline: 'Hi-vis safety tape: fluorescent body, silver chevrons and glass beads that blaze only when the light sits near your eye',
  concepts: ['retroreflection (V.L lobe, not N.H)', 'glass-bead lattice with per-bead lobes', 'entrance-angle falloff', 'fluorescent flat body', 'object-space chevron tape', 'hull outline'],
  perf: 'Light: two hashes and one value-noise per pixel.',
  background: '#15181c',
  floor: { uStripes: 0.0, uFluoro: '#3a4046', uReturn: 0.5 },
  params: {
    uFluoro: { type: 'color', value: '#d4ff2a', label: 'Fluorescent' },
    uTape: { type: 'color', value: '#868c92', label: 'Silver tape (unlit)' },
    uLight: { type: 'color', value: '#fff4dc', label: 'Returned light' },
    uReturn: { type: 'float', value: 1.6, min: 0, max: 3, step: 0.02, label: 'Return strength' },
    uLobe: { type: 'float', value: 4.0, min: 1, max: 60, step: 0.5, label: 'Return tightness' },
    uBeads: { type: 'float', value: 26.0, min: 8, max: 80, step: 0.5, label: 'Beads per unit' },
    uStripes: { type: 'float', value: 1.6, min: 0, max: 6, step: 0.05, label: 'Chevrons per unit' },
    uGlow: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.02, label: 'Fluorescent glow' },
    uOutlineColor: { type: 'color', value: '#14170c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uFluoro;
uniform vec3 uTape;
uniform vec3 uLight;
uniform float uReturn;
uniform float uLobe;
uniform float uBeads;
uniform float uStripes;
uniform float uGlow;

void main() {
  NPR s = nprSetup();

  // silver chevron bands across the object
  float ch = (abs(vObjPos.x) + vObjPos.y + 0.35 * vObjPos.z) * uStripes;
  float f = fract(ch);
  float ca = min(fwidth(ch), 0.5) + 1e-4;
  float silver = smoothstep(0.5 - ca, 0.5 + ca, f) * (1.0 - smoothstep(1.0 - ca, 1.0, f)) + (1.0 - smoothstep(0.0, ca, f)) * 0.5;
  silver *= step(0.001, uStripes);

  // glass beads: one jittered sphere per lattice cell, cut by the surface into discs
  vec3 gp = vObjPos * uBeads;
  vec3 cell = floor(gp);
  float h = hash13(cell);
  vec3 q = fract(gp) - 0.5 - (hash33(cell) - 0.5) * 0.3;
  float d = length(q);
  float r = 0.3 + 0.14 * h;
  float ba = fwidth(d) + 1e-4;
  float lod = 1.0 - smoothstep(0.3, 0.9, length(fwidth(gp)));
  float bead = (1.0 - smoothstep(r - ba, r + ba, d)) * lod;
  float lens = 1.0 - smoothstep(0.0, r, d);                 // brighter toward the bead's centre

  // retroreflection: light goes back where it came from, so it depends on V.L
  float vl = max(dot(s.V, s.L), 0.0);
  float entrance = smoothstep(0.0, 0.45, s.ndl) * smoothstep(0.0, 0.3, s.ndv);
  float beadRet = pow(vl, uLobe * (0.5 + 1.5 * h)) * (0.4 + 0.9 * lens * lens);
  float sheetRet = pow(vl, uLobe) * 0.45;
  float ret = mix(sheetRet, mix(sheetRet * 0.6, beadRet, bead), lod) * entrance;

  // body: fluorescent pigment is flat and a bit brighter than it has any right to be
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float cel = 0.42 + 0.33 * smoothstep(0.38, 0.42, wrap) + 0.25 * smoothstep(0.68, 0.72, wrap);
  vec3 fl = uFluoro * (cel * 0.82 + uGlow * 0.1) + uFluoro * uFluoro * uGlow * 0.2 * pow(1.0 - s.ndv, 2.0);
  vec3 tape = uTape * (0.25 + 0.75 * wrap) * (0.85 + 0.3 * vnoise(vObjPos * 40.0));
  vec3 col = mix(fl, tape, silver);
  // beads sit on the surface as slightly darker dimples until the light finds them
  col *= 1.0 - 0.22 * bead * mix(0.5, 1.0, silver);

  vec3 retCol = mix(uLight * uFluoro * 1.3, uLight, silver) * mix(0.16, 1.0, silver);
  col += retCol * ret * uReturn * 1.6;

  col = col / (1.0 + 0.22 * max(col - 0.6, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
