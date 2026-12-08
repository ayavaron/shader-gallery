import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'op-art-lines',
  name: 'Op-Art Lines',
  family: 'Print & graphic',
  tagline: 'Shading from nothing but bold screen-space lines: they swell in shadow and bend around the form',
  concepts: ['screen-space line field with tone-driven width', 'view-space normal warp (Riley-style bulge)', 'alternating primary colours', 'parallel lines on objects vs concentric on the floor', 'highlight where lines vanish'],
  perf: 'Very cheap: a few trig-free line tests per pixel.',
  background: '#ffd21c',
  floor: { uConcentric: 1.0, uPeriod: 18.0, uBulge: 0.0, uContrast: 0.55 },
  params: {
    uPaper: { type: 'color', value: '#ffd21c', label: 'Ground' },
    uLineA: { type: 'color', value: '#e5142a', label: 'Line colour A' },
    uLineB: { type: 'color', value: '#1230c8', label: 'Line colour B' },
    uPeriod: { type: 'float', value: 12, min: 5, max: 40, step: 0.5, label: 'Line period (px)' },
    uAngle: { type: 'float', value: 35, min: 0, max: 180, step: 1, label: 'Angle (deg)' },
    uBulge: { type: 'float', value: 1.6, min: 0, max: 4, step: 0.05, label: 'Form bulge' },
    uContrast: { type: 'float', value: 1.0, min: 0.3, max: 1.4, step: 0.02, label: 'Line weight range' },
    uConcentric: { type: 'float', value: 0.0, min: 0, max: 1, step: 1, label: 'Concentric (0 parallel, 1 rings)' },
    uOutlineColor: { type: 'color', value: '#101040', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2.0, min: 0, max: 5, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uLineA;
uniform vec3 uLineB;
uniform float uPeriod;
uniform float uAngle;
uniform float uBulge;
uniform float uContrast;
uniform float uConcentric;

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();
  vec2 res = uResolution / uDpr;

  float lit = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  lit = smoothstep(0.08, 0.95, lit);
  float fres = 1.0 - s.ndv;
  float tone = clamp(1.0 - lit + 0.25 * pow(fres, 3.0) * (lit * 0.5), 0.0, 1.0);

  // view-space normal bends the lines over the form
  vec3 nv = (viewMatrix * vec4(s.N, 0.0)).xyz;
  float a = radians(uAngle);
  vec2 dir = vec2(cos(a), sin(a));

  float u;
  if (uConcentric > 0.5) {
    u = length(px - res * 0.5) / uPeriod + dot(nv.xy, vec2(1.0)) * uBulge * 0.3;
  } else {
    u = dot(px, dir) / uPeriod + dot(nv.xy, dir) * uBulge;
  }

  // line half-width (fraction of the period) tracks tone
  float w = mix(0.07, 0.5 * uContrast + 0.12, pow(tone, 0.9));
  // highlight: lines thin out to nothing
  w *= 1.0 - smoothstep(0.9, 0.985, s.ndh);

  float d = abs(fract(u) - 0.5) * 2.0;        // 0 at the line centre... shifted below
  d = 1.0 - d;                                // 1 at centre, 0 midway between lines
  float aa = fwidth(u) * 1.1 + 1e-3;
  float line = smoothstep(1.0 - 2.0 * w - aa, 1.0 - 2.0 * w + aa, d) * step(0.003, w);

  float idx = floor(u + 0.5 - 0.5);           // which line this is
  float pick = mod(floor(u), 2.0);
  vec3 lc = mix(uLineA, uLineB, pick);
  // deep shade pulls the red lines toward the blue
  lc = mix(lc, uLineB, smoothstep(0.75, 1.0, tone) * 0.8 * (1.0 - pick));

  vec3 col = mix(uPaper, lc, line);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
