import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'linocut',
  name: 'Linocut',
  family: 'Print & graphic',
  tagline: 'A flat colour block and a black shadow block, carved with tapering gouges along the form',
  concepts: ['two-block print (colour plate + black key plate)', 'object-space gouge contours following the light', 'stroke envelopes with tapered ends', 'tone-driven gouge density', 'rough carved edges and paper gap', 'rim-light cut-away'],
  perf: 'Cheap-moderate: one fbm and about five value noises per pixel.',
  background: '#efe6d0',
  floor: { uShadow: 0.9, uNicks: 0.5, uColor: '#e0d2b0', uRough: 0.6, uSpacing: 3.0, uGouge: 0.3 },
  params: {
    uPaper: { type: 'color', value: '#f4ecd8', label: 'Paper' },
    uInk: { type: 'color', value: '#15110f', label: 'Black ink' },
    uColor: { type: 'color', value: '#e8472b', label: 'Colour block' },
    uShadow: { type: 'float', value: 0.5, min: 0.2, max: 0.95, step: 0.01, label: 'Shadow cut-off' },
    uSpacing: { type: 'float', value: 11.0, min: 2, max: 24, step: 0.1, label: 'Gouge spacing' },
    uGouge: { type: 'float', value: 0.62, min: 0.15, max: 0.95, step: 0.01, label: 'Gouge width' },
    uNicks: { type: 'float', value: 1.6, min: 0, max: 2, step: 0.05, label: 'Light-side nicks' },
    uRough: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Rough edges' },
    uOutlineColor: { type: 'color', value: '#15110f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uColor;
uniform float uShadow;
uniform float uSpacing;
uniform float uGouge;
uniform float uNicks;
uniform float uRough;

void main() {
  NPR s = nprSetup();
  vec3 op = vObjPos;

  float lit = clamp(s.ndl * 0.6 + 0.4, 0.0, 1.0);
  float tone = 1.0 - lit;
  float fres = 1.0 - s.ndv;
  float spec = pow(s.ndh, 34.0);

  // knife-wobbled edge noise
  float rn = vnoise(op * uSpacing * 6.0) * 0.6 + vnoise(op * uSpacing * 19.0) * 0.4 - 0.5;

  // black key plate: shadow shape, shrinking at the rim (reflected light)
  float tb = tone + rn * 0.22 * uRough - pow(fres, 3.0) * 0.32;
  float bd = tb - uShadow;
  float aa = fwidth(tb) * 0.9 + 1e-4;
  float black = smoothstep(-aa, aa, bd);
  // paper gap between the two blocks
  float gw = 0.035;
  float colourMask = 1.0 - smoothstep(-gw - aa, -gw + aa, bd);

  // gouges: contours of the light field, bent by noise so they follow the form
  float g = (tone * 0.8 + dot(op, vec3(0.28, 0.5, 0.2)) * 0.5) * uSpacing + (fbm(op * 2.2) - 0.47) * 3.0;
  float fr = fract(g);
  float dd = abs(fr - 0.5);
  float gaa = fwidth(g) * 0.9 + 1e-3;

  // stroke envelope: each band is broken into tapered strokes
  float env = vnoise(op * uSpacing * 0.8 + vec3(floor(g) * 7.31, 3.0, 9.0));
  float dens = smoothstep(0.1, 0.8, tone);
  float thr = mix(0.78 - 0.12 * uNicks, 0.30, dens);   // sparse in light, dense in shadow
  float taper = smoothstep(thr, thr + 0.2, env);
  float hw = uGouge * 0.5 * taper * (1.0 - 0.5 * smoothstep(0.8, 1.0, tone));
  float wob = (vnoise(op * uSpacing * 13.0) - 0.5) * 0.14 * uRough;
  float gouge = 1.0 - smoothstep(hw - gaa, hw + gaa, dd + wob);
  gouge *= step(0.001, hw);

  // highlight carved out
  float hl = smoothstep(0.55, 0.62, spec + rn * 0.15);

  vec3 col = mix(uColor, uInk, black);
  // ink unevenness
  float roller = vnoise(op * 60.0) * 0.5 + vnoise(op * 17.0) * 0.5;
  col *= 0.93 + 0.12 * roller;
  col = mix(col, uPaper, (1.0 - colourMask) * (1.0 - black));
  col = mix(col, uPaper, max(gouge, hl));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
