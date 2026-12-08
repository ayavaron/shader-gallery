import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'charcoal-smudge',
  name: 'Charcoal Smudge',
  family: 'Painterly',
  tagline: 'Finger-smudged charcoal on newsprint with hard contour accents and eraser-lifted lights',
  concepts: ['soft smudged tone (noise-smeared wrap lighting)', 'fresnel contour accents on the shadow side', 'two plane-sliced hatch sets in the darks', 'eraser strokes lifting the highlight', 'screen-space paper grain gating the pigment'],
  perf: 'Moderate: one fbm + five value-noise per pixel.',
  background: '#d6cdb8',
  floor: { uContour: 0.0, uHatch: 0.3, uDepth: 0.7, uEraser: 0.3 },
  params: {
    uPaper: { type: 'color', value: '#d6cdb8', label: 'Newsprint' },
    uCharcoal: { type: 'color', value: '#1c1a19', label: 'Charcoal' },
    uDepth: { type: 'float', value: 1.0, min: 0.2, max: 1.5, step: 0.01, label: 'Tone depth' },
    uSmudge: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.05, label: 'Smudge' },
    uContour: { type: 'float', value: 0.9, min: 0, max: 1.5, step: 0.05, label: 'Contour accents' },
    uHatch: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Hatching' },
    uEraser: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Eraser highlights' },
    uGrain: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Grain' },
    uOutlineColor: { type: 'color', value: '#2a2725', label: 'Contour line' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 5, step: 0.1, label: 'Contour (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uCharcoal;
uniform float uDepth;
uniform float uSmudge;
uniform float uContour;
uniform float uHatch;
uniform float uEraser;
uniform float uGrain;

float streak(vec3 p, vec3 d, float freq, float squash) {
  return vnoise((p - d * dot(p, d) * (1.0 - squash)) * freq);
}

// parallel charcoal strokes: planes slicing the object, dropped where they would lie flat on the surface
float hatchSet(vec3 p, vec3 d, vec3 n0, float wid, float wob) {
  float u = dot(p, d) * 15.0 + wob * 0.6;
  float fw = fwidth(u);
  float ln = abs(fract(u) - 0.5) * 2.0;
  wid *= 1.0 - smoothstep(0.5, 0.82, abs(dot(n0, d)));
  float aa = min(fw * 2.0, 0.6) + 0.04;
  return (1.0 - smoothstep(wid - aa, wid + aa, ln)) * step(0.02, wid) * (1.0 - smoothstep(0.35, 0.7, fw));
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec2 px = screenPx();
  const vec3 DH = vec3(0.66, 0.62, 0.42);
  const vec3 DE = vec3(-0.50, 0.71, 0.50);

  // smudged body tone: wrap lighting pushed around by a soft smear
  float smear = fbm(p * 1.6 + 2.0) - 0.47;
  float dark = pow(clamp(0.5 - 0.5 * s.ndl - smear * 0.45 * uSmudge, 0.0, 1.0), 0.85);
  float fres = 1.0 - s.ndv;
  float dens = dark * 0.7;
  // reflected light opens the far edge of the shadow
  dens *= 1.0 - 0.4 * smoothstep(0.35, 0.95, fres) * smoothstep(0.5, 0.9, dark);
  // core shadow sits just past the terminator
  dens += 0.16 * exp(-pow((s.ndl + 0.18 + smear * 0.3) * 4.5, 2.0));

  // hatching laid over the darks
  vec3 n0 = normalize(vObjNormal);
  float hbase = 0.55 * smoothstep(0.3, 0.85, dark) * (0.5 + vnoise(p * 2.6 + 9.0));
  float hwob = vnoise(p * 5.0) * 2.2;
  dens += uHatch * 0.4 * hatchSet(p, DH, n0, hbase, hwob);
  // a second, sparser set crosses it in the deepest tone
  dens += uHatch * 0.3 * hatchSet(p + 3.0, DE, n0, hbase * smoothstep(0.6, 0.95, dark), -hwob);

  // contour accents: sharp dark strokes at the turning edge, heavier in shadow
  float cs = streak(p + 5.0, DE, 30.0, 0.05);
  float cf = fres + (cs - 0.5) * 0.22 + smear * 0.25;
  float cw = fwidth(cf) + 0.03;
  float accent = smoothstep(0.74 - cw, 0.74 + cw, cf) * (0.25 + 0.75 * smoothstep(0.15, 0.7, dark));
  dens = mix(dens, max(dens, 0.97), accent * min(uContour, 1.0));
  dens += accent * max(uContour - 1.0, 0.0) * 0.3;
  dens *= uDepth;

  // eraser: streaky strokes lift the light back to bare paper
  float es = streak(p + 11.0, DE, 22.0, 0.06);
  float ef = pow(s.ndh, 10.0) + (es - 0.5) * 0.55;
  float ew = fwidth(ef) + 0.03;
  float lift = smoothstep(0.5 - ew, 0.5 + ew, ef) * uEraser;
  dens *= 1.0 - 0.92 * lift;

  // grain: charcoal sits on the paper's tooth, so thin tone is speckled, heavy tone fills in
  float tooth = vnoise(vec3(px * 0.75, 1.0)) * 0.55 + vnoise(vec3(px * 2.1, 4.0)) * 0.45;
  float gate = smoothstep(0.2, 0.75, tooth + dens * 0.9 - 0.15);
  dens *= mix(1.0, 0.62 + 0.55 * gate, uGrain);
  dens = clamp(dens, 0.0, 1.0);

  vec3 paper = uPaper * (0.97 + 0.06 * tooth) * (1.0 + 0.05 * lift);
  vec3 col = mix(paper, uCharcoal, dens);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
