import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sd-torn-poster',
  name: 'Torn Poster Twins',
  family: 'Early diffusion',
  tagline: 'Flat red field, torn white paper, brush-ink contours and sleepy inked eyes that come in twos',
  concepts: ['torn-paper layer mask with fibre rim and lift shadow', 'ink contour lines with brush pressure', 'twin inked eyes (jittered cells)', 'flag-like colour fragments', 'view-dependent poster border', 'stepped seed boil'],
  perf: 'Light to moderate: three fbm, one eye-pair lookup.',
  background: '#e9e3d3',
  floor: { uTear: 0.2, uEyes: 0, uLines: 3, uFlags: 0.2, uBorderWidth: 0 },
  params: {
    uField: { type: 'color', value: '#e3141c', label: 'Field' },
    uPaper: { type: 'color', value: '#f4f2ee', label: 'Paper' },
    uBorder: { type: 'color', value: '#1b3fb8', label: 'Border / flag blue' },
    uFill: { type: 'color', value: '#2f8f2c', label: 'Green fill' },
    uTear: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Paper amount' },
    uLines: { type: 'float', value: 5, min: 0, max: 16, step: 0.5, label: 'Ink contours' },
    uEyes: { type: 'float', value: 0.85, min: 0, max: 3, step: 0.05, label: 'Eye pairs per unit' },
    uFlags: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Flag fragments' },
    uBorderWidth: { type: 'float', value: 0.22, min: 0, max: 0.6, step: 0.01, label: 'Border width' },
    uBoil: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Seed boil' },
    uOutlineColor: { type: 'color', value: '#0d0c10', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uField;
uniform vec3 uPaper;
uniform vec3 uBorder;
uniform vec3 uFill;
uniform float uTear;
uniform float uLines;
uniform float uEyes;
uniform float uFlags;
uniform float uBorderWidth;
uniform float uBoil;

// One brush-drawn eye around e (unit radius). x = ink, y = white of the eye.
vec2 inkEye(vec3 e, float open, vec3 g) {
  float dist = length(e);
  float dx2 = max(dist * dist - e.y * e.y, 0.0);
  float lid = open * 0.62 * (1.0 - dx2) - abs(e.y);
  float aa = fwidth(lid) + 1e-4;
  float inside = smoothstep(-aa, aa, lid);
  float within = 1.0 - smoothstep(1.0, 1.25, dx2);
  float th = mix(0.035, 0.13, step(0.0, e.y));                 // heavy upper lid, thin lower
  float rim = (1.0 - smoothstep(th, th + aa, abs(lid))) * within;
  float pr = length(e - g);
  float aap = fwidth(pr) + 1e-4;
  float pupil = inside * (1.0 - smoothstep(0.4 - aap, 0.4 + aap, pr));
  float glint = 1.0 - smoothstep(0.11, 0.11 + aap, length(e - g - vec3(0.05, 0.16, 0.05)));
  glint = max(glint, 1.0 - smoothstep(0.06, 0.06 + aap, length(e - g + vec3(0.1, 0.14, 0.1))));
  // crease above and bag below, the way the brush repeats itself
  float crease = (1.0 - smoothstep(0.03, 0.03 + aa, abs(e.y - 0.85 + 0.35 * dx2))) * (1.0 - smoothstep(0.9, 1.5, dx2));
  float bag = (1.0 - smoothstep(0.02, 0.02 + aa, abs(e.y + 0.75 - 0.3 * dx2))) * (1.0 - smoothstep(0.5, 1.1, dx2));
  float ink = max(max(rim, pupil * (1.0 - glint)), max(crease, bag * 0.8));
  return vec2(ink, inside);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float lit = smoothstep(0.1, 0.9, wrap);

  // the generator can't settle: tear line and contours re-roll a little, in steps
  float tick = floor(uTime * 1.5);
  float jit = (hash13(vec3(tick, 2.0, 7.0)) - 0.5) * uBoil;

  // ---- red field with dry-brush speckle
  float sp = smoothstep(0.76, 0.84, vnoise(p * 48.0));
  vec3 col = uField * (0.9 + 0.2 * vnoise(p * 6.0));
  col = mix(col, uField * 0.55, sp * 0.5);

  // ---- torn paper
  float n1 = fbm(p * 1.25 + 2.0);
  float rag = vnoise(p * 6.0 + 1.0) * 0.05 + vnoise(p * 17.0) * 0.03;
  float e = n1 + rag - 0.05 - mix(0.78, 0.2, uTear) + jit * 0.02;
  float aa = fwidth(e) + 1e-4;
  float paper = smoothstep(-aa, aa, e);
  float lift = smoothstep(-0.035, 0.0, e) * (1.0 - paper);       // shadow the lifted edge throws on the field
  float fibre = paper * (1.0 - smoothstep(0.0, 0.03, e));        // bright torn core
  col *= 1.0 - 0.45 * lift;

  float n2 = fbm(p * 2.1 + 9.0) + jit * 0.012;
  float x = n2 * uLines;
  float bandId = floor(x + 0.5);
  vec3 pc = uPaper;
  float wr = abs(vnoise(p * 9.0 + 3.0) - 0.5);                   // paste wrinkles
  pc *= 0.92 + 0.12 * smoothstep(0.0, 0.06, wr);

  // green fills some of the shapes the ink encloses
  float fillOn = step(hash13(vec3(bandId, 4.0, 1.0)), 0.4) * step(0.5, uLines) * step(0.56, vnoise(p * 1.1 + 20.0));
  vec3 green = uFill * (0.7 + 0.7 * vnoise(p * 55.0));
  pc = mix(pc, green, fillOn);

  // flag fragments: straight-edged stripes, the wrong colours in the wrong place
  float fl = smoothstep(1.0 - uFlags * 0.42, 1.0 - uFlags * 0.42 + 0.004, vnoise(p * 0.95 + 12.0));
  float stripe = floor(dot(p, vec3(0.2, 1.0, 0.3)) * 4.5 + 0.5 * floor(dot(p, vec3(1.0, 0.1, -0.6)) * 2.2));
  float hs = hash13(vec3(stripe, 8.0, 3.0));
  vec3 flagCol = hs < 0.4 ? uBorder : (hs < 0.7 ? uField : uPaper);
  pc = mix(pc, flagCol, fl);

  // brush-ink contours, pressure coming and going
  float l = abs(fract(x + 0.5) - 0.5) * 2.0;
  float w = 0.3 * smoothstep(0.34, 0.6, vnoise(p * 2.7 + 4.0)) - 0.03;
  float aal = fwidth(x) * 2.0 + 1e-4;
  float ink = (1.0 - smoothstep(w - aal, w + aal, l)) * step(0.5, uLines) * step(0.0, w);

  // twin eyes: every cell that has one has two (sometimes three)
  float white = 0.0;
  if (uEyes > 0.01) for (int layer = 0; layer < 2; layer++) {
    vec3 q = p * uEyes + float(layer) * vec3(0.5, 0.37, 0.5);
    vec3 id = floor(q) + float(layer) * 17.0;
    vec3 h = hash33(id + 2.0), h2 = hash33(id + 6.1);
    if (h.x < 0.85) {
      float r = mix(0.13, 0.17, h.y);
      vec3 d = fract(q) - 0.5 - (h2 - 0.5) * 0.12;
      vec3 tng = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(vObjNormal)) + vec3(1e-4, 0.0, 0.0));
      float t = uTime * (0.5 + 0.6 * h.z) + h2.x * 30.0;
      float ph = fract(t * 0.21);
      float open = smoothstep(0.0, 0.06, ph) * (1.0 - smoothstep(0.9, 0.97, ph)) * mix(0.55, 0.9, h2.y);
      vec3 g = 0.2 * vec3(sin(t * 0.5 + h.y * 6.28), -0.3, cos(t * 0.5 + h.y * 6.28));
      float gap = 0.19;
      vec2 a = inkEye((d - tng * gap) / r, open, g);
      vec2 b = inkEye((d + tng * gap + vec3(0.0, 0.04 * (h2.z - 0.5), 0.0)) / (r * mix(0.8, 1.1, h2.z)), open * mix(0.6, 1.0, h.z), g);
      vec2 ey = max(a, b);
      if (h2.y > 0.72) ey = max(ey, inkEye((d - vec3(0.0, 0.2, 0.0)) / (r * 0.7), open, g));
      ink = max(ink * (1.0 - ey.y), ey.x);
      white = max(white * (1.0 - ey.x), ey.y * (1.0 - ey.x));
    }
  }
  pc = mix(pc, uPaper, white);
  pc = mix(pc, vec3(0.03, 0.03, 0.04), ink);
  pc = mix(pc, vec3(1.0), fibre * 0.8);
  col = mix(col, pc, paper);

  // cobalt frame wherever the surface turns away: the poster's border follows the silhouette
  float be = s.ndv + (vnoise(p * 6.0 + 2.0) - 0.5) * 0.06;
  float aab = fwidth(be) + 1e-4;
  float border = 1.0 - smoothstep(uBorderWidth - aab, uBorderWidth + aab, be);
  col = mix(col, uBorder * (1.0 - 0.3 * sp), border * step(0.005, uBorderWidth));

  col *= (0.56 + 0.52 * lit) * mix(vec3(1.0), uLightColor, 0.5);
  
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
