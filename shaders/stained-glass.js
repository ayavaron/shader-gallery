import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
  id: 'stained-glass',
  name: 'Stained Glass',
  family: 'Materials & craft',
  tagline: 'Jewel-tone Voronoi panes in lead came, glowing when backlit',
  concepts: ['3D Voronoi (border distance)', 'per-cell palette', 'fake transmission', 'domed panes', 'metallic lead'],
  perf: 'Moderate: 54 hash lookups for the Voronoi per pixel.',
  background: '#0e0b14',
  floor: { uCells: 0.9, uGlow: 0, uSaturation: 0.45, uLeadWidth: 0.04 },
  params: {
    uLead: { type: 'color', value: '#1c1a1f', label: 'Lead' },
    uCells: { type: 'float', value: 2.6, min: 0.8, max: 8, step: 0.05, label: 'Panes per unit' },
    uLeadWidth: { type: 'float', value: 0.06, min: 0.01, max: 0.2, step: 0.005, label: 'Lead width' },
    uSaturation: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Saturation' },
    uGlow: { type: 'float', value: 1.2, min: 0, max: 3, step: 0.05, label: 'Backlight glow' },
    uStreaks: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Glass streaks' },
    uHue: { type: 'float', value: 0, min: 0, max: 1, step: 0.01, label: 'Palette shift' },
    uOutlineColor: { type: 'color', value: '#1c1a1f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 3, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uLead;
uniform float uCells;
uniform float uLeadWidth;
uniform float uSaturation;
uniform float uGlow;
uniform float uStreaks;
uniform float uHue;

const vec3 JEWELS[6] = vec3[6](
  vec3(0.78, 0.06, 0.18),  // ruby
  vec3(0.08, 0.22, 0.72),  // sapphire
  vec3(0.05, 0.55, 0.32),  // emerald
  vec3(0.95, 0.62, 0.08),  // amber
  vec3(0.45, 0.15, 0.62),  // amethyst
  vec3(0.05, 0.55, 0.62)   // teal
);

void main() {
  NPR s = nprSetup();

  vec3 cid; float f1;
  float border = voronoiBorder(vObjPos * uCells, cid, f1);
  float h = hash13(cid);

  vec3 jewel = srgbToLinear(JEWELS[int(floor(fract(h + uHue) * 5.999))]);
  jewel *= 0.75 + 0.5 * hash13(cid + 7.1);
  jewel = mix(vec3(luma(jewel)), jewel, uSaturation);

  // streaks run along a per-pane direction
  vec3 dir = normalize(hash33(cid * 1.7) - 0.5);
  float st = vnoise(vec3(dot(vObjPos * uCells, dir) * 12.0, h * 31.0, 0.0));
  jewel *= 1.0 - uStreaks * 0.45 * st;

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float trans = pow(clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0), 3.0);
  float dome = 1.0 - f1 * 0.6;
  vec3 glass = jewel * (0.18 + 0.7 * wrap * dome + uGlow * trans * dome) * uLightColor;
  glass += pow(s.ndh, 60.0) * 0.5 * uLightColor;

  float aa = fwidth(border) * 1.2 + 1e-4;
  float lead = 1.0 - smoothstep(uLeadWidth - aa, uLeadWidth + aa, border);
  vec3 leadCol = uLead * (0.5 + 0.5 * max(s.ndl, 0.0)) + vec3(0.35) * pow(s.ndh, 24.0);

  vec3 col = mix(glass, leadCol, lead);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
