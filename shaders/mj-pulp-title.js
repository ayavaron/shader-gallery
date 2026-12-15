import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mj-pulp-title',
  name: 'Pulp Title',
  family: 'Early Midjourney',
  tagline: 'A worn paperback cover wrapped round each form: three flat printed tones, bands of chunky cream letters that are not letters and re-roll now and then, creases, scuffed edges and heavy grain',
  concepts: ['three-tone poster shading with a ragged printed edge', 'procedural glyphs: rounded slabs with random notches and counters', 'glyph rows on the dominant object plane, re-rolled over time', 'paint dropouts, crease lines and silhouette scuffing', 'blotchy ink density, star specks and drifting film grain'],
  perf: 'Moderate: one fbm + about eight value-noise per pixel.',
  background: '#2f6468',
  floor: { uCover: '#35777a', uShade: '#235459', uDeep: '#102c35', uTitle: 0.0, uCrease: 0.0 },
  params: {
    uCover: { type: 'color', value: '#e55a2b', label: 'Cover orange' },
    uShade: { type: 'color', value: '#9a3327', label: 'Second tone' },
    uDeep: { type: 'color', value: '#2b1a38', label: 'Dark tone' },
    uTitleCol: { type: 'color', value: '#ece2c4', label: 'Lettering' },
    uLetter: { type: 'float', value: 3.0, min: 0.8, max: 8, step: 0.05, label: 'Letter scale' },
    uTitle: { type: 'float', value: 0.75, min: 0, max: 1, step: 0.01, label: 'Title rows' },
    uWear: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Paint wear' },
    uCrease: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.05, label: 'Creases / scuffs' },
    uGrain: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.05, label: 'Grain' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uCover;
uniform vec3 uShade;
uniform vec3 uDeep;
uniform vec3 uTitleCol;
uniform float uLetter;
uniform float uTitle;
uniform float uWear;
uniform float uCrease;
uniform float uGrain;

float mjBox(vec2 q, vec2 b, float r) {
  vec2 d = abs(q) - b + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);

  // three flat printed tones; the edge between them is ragged, never clean
  float n = fbm(p * 2.2 + 1.0) - 0.47;
  float rag = vnoise(p * 14.0) - 0.5;
  float lit = s.ndl + n * 0.7 + rag * 0.12;
  float la = fwidth(lit) + 0.01;
  float t1 = smoothstep(-la, la, lit - 0.05);
  float t2 = smoothstep(-la, la, lit + 0.65);
  vec3 col = mix(mix(uDeep, uShade, t2), uCover, t1);
  // blotchy ink density
  float blotch = vnoise(p * 4.0 + 6.0);
  col *= 0.86 + 0.3 * blotch;
  col *= mix(vec3(1.0), uLightColor, 0.4);

  // the title: rows of slab glyphs on the plane the surface faces most
  vec3 an = abs(normalize(vObjNormal));
  vec2 uv; float face;
  if (an.x > an.y && an.x > an.z) { uv = vec2(p.z, p.y); face = 1.0; }
  else if (an.y > an.z) { uv = p.xz; face = 2.0; }
  else { uv = p.xy; face = 3.0; }
  vec2 gu = uv * uLetter * vec2(1.3, 1.0);
  float row = floor(gu.y);
  float rowOn = step(hash13(vec3(row * 7.3 + 0.5, face * 3.1, 4.7)), uTitle);
  gu.x += hash13(vec3(row * 5.1 + 0.5, face * 2.3, 9.2)) * 5.0;
  vec2 cell = floor(gu);
  // words: runs of cells with gaps between
  float word = step(0.38, vnoise(vec3(cell.x * 0.45, row * 3.7, face * 5.0)));
  float tick = floor(uTime * 0.12 + hash13(vec3(cell, face + 2.0)));
  vec3 sd = hash33(vec3(cell, face) + tick * 17.0);
  vec3 se = hash33(vec3(cell.yx, face + 6.0) + tick * 5.0);
  vec2 f = fract(gu) - 0.5;
  float d = mjBox(f, vec2(0.4, 0.37), 0.06 + 0.2 * sd.x);
  // first notch: a slot cut in from the left or right
  vec2 nc = vec2(sd.y < 0.5 ? -0.3 : 0.3, (se.x - 0.5) * 0.4);
  d = max(d, -mjBox(f - nc, vec2(0.24, 0.055), 0.03));
  // second notch: from the top or bottom
  vec2 nc2 = vec2((se.y - 0.5) * 0.4, sd.z < 0.5 ? -0.3 : 0.3);
  d = max(d, -mjBox(f - nc2, vec2(0.06, 0.2), 0.03) + step(0.7, se.z));
  // counter
  vec2 hc = vec2((sd.x - 0.5) * 0.25, (sd.y - 0.5) * 0.3);
  d = max(d, -mjBox(f - hc, vec2(0.07, 0.085), 0.05) + step(0.6, sd.z * se.z + se.x * 0.5));
  float ga = fwidth(gu.x) + fwidth(gu.y) + 1e-4;
  float glyph = (1.0 - smoothstep(-ga * 0.5, ga * 0.5, d)) * rowOn * word;
  // paint rubbed away in patches
  float rub = vnoise(p * 28.0 + 3.0) * 0.6 + blotch * 0.4;
  glyph *= smoothstep(uWear * 0.55 - 0.05, uWear * 0.55 + 0.1, rub);
  // hard letter edges ring, the way an over-compressed scan does
  col *= 1.0 + 0.14 * cos(d * 46.0) * exp(-max(d, 0.0) * 14.0) * step(0.0, d) * rowOn * word;
  col = mix(col, uTitleCol * (0.72 + 0.32 * wrap), glyph);

  // star specks in the flat colour
  col = mix(col, uTitleCol, smoothstep(0.91, 0.94, vnoise(p * 47.0 + 21.0)) * 0.6 * (1.0 - glyph) * min(uCrease * 2.0, 1.0));

  // creases and scuffed edges show the paper underneath
  // two straight folds across the cover, worn through in places
  float cv = dot(p, vec3(0.83, 0.47, 0.3)) * 0.9 + n * 0.08;
  float cv2 = dot(p, vec3(-0.35, 0.88, 0.32)) * 0.7 + n * 0.08;
  float ca = fwidth(cv) + 1e-4;
  float ca2 = fwidth(cv2) + 1e-4;
  float crease = max(1.0 - smoothstep(ca * 0.5, ca * 1.5, abs(fract(cv) - 0.5)),
                     1.0 - smoothstep(ca2 * 0.5, ca2 * 1.5, abs(fract(cv2) - 0.5)));
  crease *= smoothstep(0.35, 0.6, vnoise(p * 9.0 + 2.0));
  float scuff = smoothstep(0.55, 0.95, pow(1.0 - s.ndv, 2.0) + (rag + n) * 0.6);
  vec3 paper = vec3(0.86, 0.8, 0.68) * (0.75 + 0.3 * wrap);
  col = mix(col, paper, clamp(crease * 0.7 + scuff * 0.55, 0.0, 1.0) * uCrease);

  // heavy grain, slowly drifting, and paper mottle
  vec2 px = screenPx();
  float g = vnoise(vec3(px * 0.85, uTime * 1.3));
  float pap = vnoise(vec3(px * 0.035, 2.0));
  col *= 1.0 + uGrain * ((g - 0.5) * 0.45 + (pap - 0.5) * 0.2);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
