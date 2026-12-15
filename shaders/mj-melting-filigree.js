import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mj-melting-filigree',
  name: 'Melting Filigree',
  family: 'Early Midjourney',
  tagline: 'Gold ornament that looks intricate and means nothing: nested scrolls up top, sagging, smearing and running into pink watercolour toward the bottom',
  concepts: ['nested isoline scrolls from two warped noise fields', 'melt field that stretches the pattern domain downward', 'screen-derivative emboss and gold specular', 'colour halo bleeding off the lines', 'drip columns and patina enamel bands'],
  perf: 'Moderate: about seven value-noise per pixel.',
  background: '#2a5c62',
  floor: { uBase: '#12343a', uPatina: '#1a4549', uGold: '#3f6f66', uMelt: 0.0, uScale: 0.5, uDetail: 4.0, uShine: 0.15, uLine: 0.45 },
  params: {
    uBase: { type: 'color', value: '#0d2227', label: 'Ground' },
    uPatina: { type: 'color', value: '#2f8f88', label: 'Patina' },
    uGold: { type: 'color', value: '#e6b450', label: 'Gold' },
    uBleed: { type: 'color', value: '#ff6f8a', label: 'Melt colour' },
    uScale: { type: 'float', value: 2.6, min: 0.4, max: 8, step: 0.05, label: 'Ornament scale' },
    uDetail: { type: 'float', value: 7.0, min: 2, max: 14, step: 0.5, label: 'Scroll count' },
    uLine: { type: 'float', value: 1.0, min: 0.3, max: 2.5, step: 0.05, label: 'Line weight' },
    uMelt: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Melt' },
    uShine: { type: 'float', value: 0.9, min: 0, max: 2, step: 0.05, label: 'Shine' },
    uOutlineColor: { type: 'color', value: '#081417', label: 'Ink line' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 4, step: 0.1, label: 'Ink line (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBase;
uniform vec3 uPatina;
uniform vec3 uGold;
uniform vec3 uBleed;
uniform float uScale;
uniform float uDetail;
uniform float uLine;
uniform float uMelt;
uniform float uShine;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);

  // melt: stronger toward the bottom of the form, its front creeping slowly
  float drift = vnoise(vec3(p.x * 2.0, p.y * 0.8 - uTime * 0.05, p.z * 2.0) + 3.0);
  float melt = uMelt * smoothstep(0.5, -0.7, p.y + (drift - 0.5) * 0.9);

  // melted ornament sags: the pattern domain stretches downward and slides
  vec3 pm = p * uScale;
  pm.y = pm.y * mix(1.0, 0.22, melt) + uTime * 0.03 * melt;
  pm.xz += (drift - 0.5) * melt * 0.8;
  float f1 = vnoise(pm + 5.0);
  float f2 = vnoise(pm * 2.7 + f1 * 1.5 + 9.0);

  // big scrolls ring every noise hill; finer ones nest inside every other band
  float k1 = f1 * uDetail;
  float band = floor(k1);
  float l1 = 0.5 - abs(fract(k1) - 0.5);
  float a1 = fwidth(k1) + 1e-4;
  float w1 = 0.07 * uLine * (1.0 + 2.0 * melt);
  float line1 = (1.0 - smoothstep(w1, w1 + a1, l1)) * (1.0 - smoothstep(0.35, 0.8, a1));
  float odd = step(0.5, fract(band * 0.5));
  float k2 = f2 * uDetail * 1.6 + band * 0.37;
  float l2 = 0.5 - abs(fract(k2) - 0.5);
  float a2 = fwidth(k2) + 1e-4;
  float line2 = (1.0 - smoothstep(w1 * 0.8, w1 * 0.8 + a2, l2)) * odd * (1.0 - smoothstep(0.35, 0.8, a2));
  // beads along the plain bands
  float bd = vnoise(pm * 9.0 + 2.0);
  float beads = smoothstep(0.7, 0.76, bd) * (1.0 - odd) * smoothstep(0.12, 0.2, l1) * (1.0 - melt);
  float orn = max(max(line1, line2), beads * 0.9);

  // ground: dark, with patina enamel in the plain bands and at the rim
  vec3 col = uBase * (0.45 + 0.9 * wrap);
  col = mix(col, uPatina * (0.25 + 0.75 * wrap), (1.0 - odd) * 0.55 * (0.5 + 0.5 * vnoise(p * 5.0)));
  col += uPatina * pow(1.0 - s.ndv, 3.0) * 0.6;

  // gold: embossed by the screen gradient of the line field, with a glint
  float emb = clamp((dFdx(l1) - dFdy(l1)) / a1, -1.0, 1.0) * line1;
  vec3 pale = mix(uGold, vec3(1.0, 0.95, 0.8), 0.6);
  vec3 gold = mix(uGold * 0.3, uGold, wrap) * (1.0 + 0.35 * emb);
  gold += pale * uShine * (pow(s.ndh, 28.0) * 0.9 + pow(1.0 - s.ndv, 2.0) * 0.25);
  vec3 lineCol = mix(gold, uBleed * (0.55 + 0.6 * wrap), melt * 0.75);

  // colour bleeds off the lines, further where it has melted
  float halo = 1.0 - smoothstep(w1, w1 + 0.3, l1);
  col += lineCol * halo * (0.1 + 0.4 * melt);
  col = mix(col, lineCol, orn);

  // drips running down from the melt
  float dn = vnoise(vec3(p.x * 14.0, 1.0, p.z * 14.0));
  float run = vnoise(vec3(p.x * 14.0, p.y * 3.0 + uTime * 0.15, p.z * 14.0));
  float drip = smoothstep(0.7, 0.76, dn) * smoothstep(0.25, 0.6, melt) * smoothstep(0.3, 0.55, run);
  col = mix(col, pale * (0.5 + 0.6 * wrap) + pale * uShine * pow(s.ndh, 20.0) * 0.5, drip * 0.85);

  col *= mix(vec3(1.0), uLightColor, 0.6);
  vec2 px = screenPx();
  col *= 1.0 + 0.14 * (vnoise(vec3(px * 0.9, uTime * 1.1)) - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
