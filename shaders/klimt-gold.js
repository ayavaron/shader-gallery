import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'klimt-gold',
  name: 'Klimt Gold Leaf',
  family: 'Painterly',
  tagline: 'Crinkled gold leaf laid in squares and inlaid with flat ornament: ringed eyes, spirals and stacked tiles',
  concepts: ['metallic leaf with a crinkled normal and a fake sky/ground reflection', 'leaf-square seams and tone shifts', 'triplanar ornament cells: ring eyes, spirals, tile stacks', 'matte enamel inlays against shining metal', 'umber patina in the turn-away'],
  perf: 'Moderate: five value-noise + four hashes per pixel.',
  background: '#1a1510',
  floor: { uGold: '#7d6230', uOrnament: 0.0, uPattern: 1.2, uShine: 0.45, uCrinkle: 0.4 },
  params: {
    uGold: { type: 'color', value: '#e0ae3c', label: 'Gold' },
    uPatina: { type: 'color', value: '#4a2f18', label: 'Patina' },
    uEnamel1: { type: 'color', value: '#a52f28', label: 'Enamel 1' },
    uEnamel2: { type: 'color', value: '#27508f', label: 'Enamel 2' },
    uInk: { type: 'color', value: '#17130f', label: 'Black inlay' },
    uPattern: { type: 'float', value: 4.5, min: 0.8, max: 12, step: 0.1, label: 'Ornament scale' },
    uOrnament: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Ornament cover' },
    uCrinkle: { type: 'float', value: 0.7, min: 0, max: 2, step: 0.05, label: 'Leaf crinkle' },
    uSeams: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Leaf seams' },
    uShine: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Shine' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uGold;
uniform vec3 uPatina;
uniform vec3 uEnamel1;
uniform vec3 uEnamel2;
uniform vec3 uInk;
uniform float uPattern;
uniform float uOrnament;
uniform float uCrinkle;
uniform float uSeams;
uniform float uShine;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // flat ornament needs a 2D sheet: use the object plane the surface faces most
  vec3 an = abs(normalize(vObjNormal));
  vec2 uv; float face;
  if (an.x > an.y && an.x > an.z) { uv = p.yz; face = 1.0; }
  else if (an.y > an.z) { uv = p.zx; face = 2.0; }
  else { uv = p.xy; face = 3.0; }

  // leaf: crinkled, so its reflection breaks into small glints
  vec3 cr = vec3(vnoise(p * 34.0), vnoise(p * 34.0 + 5.0), vnoise(p * 17.0 + 9.0)) - 0.5;
  vec3 nb = normalize(s.N + cr * 0.3 * uCrinkle);
  vec3 rf = reflect(-s.V, nb);
  // no environment needed: bright above, umber below, plus the light itself
  float sky = smoothstep(-0.35, 0.85, rf.y);
  float rl = max(dot(rf, s.L), 0.0);
  float e = 0.16 + 0.62 * sky + 0.55 * pow(rl, 6.0);
  vec3 gold = mix(uPatina, uGold, clamp(e, 0.0, 1.0)) * (0.55 + 0.75 * e);
  gold += vec3(1.0, 0.93, 0.72) * uShine * (0.9 * pow(rl, 40.0) + 0.25 * pow(rl, 10.0));
  gold *= uLightColor;

  // leaf squares: faint seams and a tone step from sheet to sheet
  vec2 lq = uv * 1.9 + face * 3.7;
  vec2 lf = abs(fract(lq) - 0.5);
  float le = 0.5 - max(lf.x, lf.y);
  float la = fwidth(le) + 1e-4;
  gold *= 1.0 + uSeams * 0.22 * (hash13(vec3(floor(lq), face)) - 0.5);
  gold = mix(gold, uPatina * 0.8, uSeams * 0.55 * (1.0 - smoothstep(0.008 - la, 0.008 + la, le)));

  // ornament: regions choose a motif, cells repeat it
  vec2 ou = uv * uPattern;
  float regN = vnoise(vec3(uv * uPattern * 0.22, face * 7.0) + 3.0);
  vec2 oc = floor(ou);
  vec2 of = fract(ou) - 0.5;
  vec3 ch = hash33(vec3(oc, face));
  float r = length(of);
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float matte = 0.3 + 0.8 * wrap;
  vec3 enamel = (ch.x < 0.5 ? uEnamel1 : uEnamel2) * matte;
  vec3 ink = uInk * (0.6 + 0.6 * wrap);
  vec3 col = gold;
  float cover = 1.0 - uOrnament;
  float motif = (regN - cover) / max(1.0 - cover, 1e-3);   // <0: bare leaf

  if (motif > 0.0) {
    float inCell = 1.0 - smoothstep(0.44, 0.47, max(abs(of.x), abs(of.y)));
    if (motif < 0.3) {
      // ringed eyes: black and gold rings round an enamel pupil
      float ra = fwidth(r) + 1e-4;
      float rings = smoothstep(-ra * 9.0, ra * 9.0, sin(r * 44.0));
      vec3 eye = mix(ink, gold, rings);
      eye = mix(enamel, eye, smoothstep(0.1 - ra, 0.1 + ra, r));
      float disc = 1.0 - smoothstep(0.42 - ra, 0.42 + ra, r);
      col = mix(col, eye, disc * inCell);
    } else if (motif < 0.62) {
      // spirals scratched into the leaf
      float ang = atan(of.y, of.x);
      float sp = sin(ang * (ch.y < 0.5 ? 1.0 : -1.0) + r * 34.0 + ch.z * 6.28);
      float sa = fwidth(r) * 34.0 + 0.02;
      float arm = smoothstep(0.25 - sa, 0.25 + sa, sp);
      float disc = (1.0 - smoothstep(0.4, 0.43, r)) * smoothstep(0.02, 0.05, r);
      col = mix(col, mix(uPatina * (0.5 + 0.5 * wrap), gold * 1.1, arm), disc * inCell * 0.9);
    } else {
      // stacked tiles: black, enamel, pale gold and plain leaf
      vec2 tu = ou * vec2(1.0, 3.0);
      vec2 tc = floor(tu);
      vec2 tf = abs(fract(tu) - 0.5);
      vec2 ta = fwidth(tu) + 1e-4;
      float tile = (1.0 - smoothstep(0.42 - ta.x, 0.42 + ta.x, tf.x)) * (1.0 - smoothstep(0.38 - ta.y, 0.38 + ta.y, tf.y));
      float th = hash13(vec3(tc, face + 4.0));
      vec3 tcol = th < 0.34 ? ink : (th < 0.6 ? enamel : (th < 0.8 ? mix(gold, vec3(1.0, 0.95, 0.8) * matte, 0.45) : gold));
      col = mix(col, tcol, tile);
    }
  }

  // patina gathers where the form turns away
  col = mix(col, uPatina * 0.6, 0.45 * pow(1.0 - s.ndv, 3.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
