import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'blueprint',
  name: 'Blueprint',
  family: 'Print & graphic',
  tagline: 'Cyan drafting paper with a fine grid and white line art: contours, hatching and construction lines',
  concepts: ['iso-contours of lighting at constant pixel width', 'screen-space hatch density from shade', 'object-space construction grid', 'drafting-paper grid', 'pen pressure variation'],
  perf: 'Cheap: a handful of fwidth line tests and two value noises.',
  background: '#0f4f98',
  floor: { uFill: 0.0, uContours: 0.0, uHatch: 0.0, uConstr: 0.0 },
  params: {
    uPaper: { type: 'color', value: '#1459a8', label: 'Paper' },
    uLine: { type: 'color', value: '#e6f3ff', label: 'Line' },
    uGridSize: { type: 'float', value: 14, min: 6, max: 40, step: 1, label: 'Grid cell (px)' },
    uFill: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.05, label: 'Surface fill' },
    uContours: { type: 'float', value: 7, min: 0, max: 16, step: 1, label: 'Light contours' },
    uHatch: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.05, label: 'Shade hatching' },
    uConstr: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Construction lines' },
    uOutlineColor: { type: 'color', value: '#e6f3ff', label: 'Silhouette' },
    uOutlineWidth: { type: 'float', value: 1.6, min: 0, max: 4, step: 0.1, label: 'Silhouette (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uLine;
uniform float uGridSize;
uniform float uFill;
uniform float uContours;
uniform float uHatch;
uniform float uConstr;

// line at distance (in pixels) from a level set of v
float iso(float v, float level, float wPx) {
  float d = abs(v - level) / (fwidth(v) + 1e-5);
  return 1.0 - smoothstep(wPx * 0.5 - 0.5, wPx * 0.5 + 0.5, d);
}
// repeated lines, v in cell units, constant pixel width
float isoRep(float v, float wPx) {
  float d = abs(fract(v - 0.5) - 0.5) / (fwidth(v) + 1e-5);
  float fade = 1.0 - smoothstep(0.35, 0.7, fwidth(v));
  return (1.0 - smoothstep(wPx * 0.5 - 0.5, wPx * 0.5 + 0.5, d)) * fade;
}
float paperGrid(vec2 p, float sp, float wPx) {
  vec2 q = p / sp;
  vec2 d = abs(fract(q - 0.5) - 0.5) * sp;
  vec2 l = 1.0 - smoothstep(wPx * 0.5 - 0.4, wPx * 0.5 + 0.4, d);
  return max(l.x, l.y);
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();

  float lit = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float tone = 1.0 - lit;

  // pen pressure wanders along the sheet
  float pen = 0.78 + 0.28 * vnoise(vec3(px * 0.03, 3.0));

  // drafting paper: fine grid every cell, bold every fifth
  float g = paperGrid(px, uGridSize, 1.0) * 0.16 + paperGrid(px, uGridSize * 5.0, 1.4) * 0.22;
  float fillMask = clamp(uFill, 0.0, 1.0);

  vec3 col = uPaper * (0.97 + 0.06 * vnoise(vec3(px * 0.5, 1.0)));
  // surface fill: lighter where lit, so the form reads as a lit sheet
  col = mix(col, uLine, uFill * (0.025 + 0.11 * pow(lit, 1.4)));
  col = mix(col, uLine, g * (1.0 - 0.7 * fillMask));

  // light iso-contours (the form's 'elevation' under the light)
  float cl = 0.0;
  if (uContours > 0.5) {
    float q = lit * uContours;
    cl = isoRep(q, 1.1) * 0.8 * smoothstep(0.02, 0.1, lit);
  }

  // object-space construction grid and dashed centre axes
  float cons = 0.0;
  if (uConstr > 0.001) {
    vec3 q = vObjPos * 3.0;
    float gl = max(isoRep(q.x, 0.9), max(isoRep(q.y, 0.9), isoRep(q.z, 0.9)));
    float dash = step(0.5, fract(dot(vObjPos, vec3(0.7, 1.3, 1.9)) * 7.0));
    cons = gl * 0.2 * (0.6 + 0.4 * dash) * uConstr;
    float ax = max(iso(vObjPos.x, 0.0, 1.3), max(iso(vObjPos.y, 0.0, 1.3), iso(vObjPos.z, 0.0, 1.3)));
    cons += ax * (0.35 + 0.35 * dash) * uConstr;
  }

  // shade hatching in screen space: one direction, a second in deep shade
  float hatch = 0.0;
  if (uHatch > 0.001) {
    float sp = 5.5;
    float q1 = (px.x + px.y) / (sp * 1.4142);
    float f1 = smoothstep(0.3, 0.95, tone) * 0.55 * uHatch;
    float w1 = fwidth(q1) * 1.6 + 1e-3;
    float d1 = abs(fract(q1) - 0.5) * 2.0;   // 0 on the line centre, 1 midway between lines
    float l1 = 1.0 - smoothstep(f1 - w1, f1 + w1, d1);
    float q2 = (px.x - px.y) / (sp * 1.4142);
    float f2 = smoothstep(0.68, 1.0, tone) * 0.5 * uHatch;
    float w2 = fwidth(q2) * 1.6 + 1e-3;
    float l2 = 1.0 - smoothstep(f2 - w2, f2 + w2, abs(fract(q2) - 0.5) * 2.0);
    hatch = max(l1 * step(0.001, f1), l2 * step(0.001, f2)) * 0.8;
  }

  // paper-grid lines must not shout under the fill; ink lines over everything
  float ink = clamp(max(max(cl, hatch), cons) * pen, 0.0, 1.0);
  col = mix(col, uLine, ink);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
