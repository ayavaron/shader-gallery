import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'opal-cel',
  name: 'Opal Cel',
  family: 'Light & optics',
  tagline: 'Thin-film iridescence posterised into flowing cel bands',
  concepts: ['thin-film interference (faked)', 'posterised palette', 'band contour lines', 'cel shading', 'animated fbm flow'],
  perf: 'Light: one fbm per pixel, animated.',
  background: '#1a1530',
  floor: { uIrid: 0.12, uSwirl: 0.4, uBase: '#3a3160', uShade: '#221c3d' },
  params: {
    uBase: { type: 'color', value: '#f2eefc', label: 'Pearl' },
    uShade: { type: 'color', value: '#8f86c9', label: 'Shade' },
    uFilm: { type: 'float', value: 2.2, min: 0.5, max: 6, step: 0.05, label: 'Film thickness' },
    uBands: { type: 'float', value: 7, min: 2, max: 16, step: 1, label: 'Bands' },
    uSwirl: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.05, label: 'Swirl' },
    uFlow: { type: 'float', value: 0.3, min: 0, max: 2, step: 0.05, label: 'Flow speed' },
    uIrid: { type: 'float', value: 0.75, min: 0, max: 1, step: 0.01, label: 'Iridescence' },
    uSpec: { type: 'float', value: 0.1, min: 0, max: 0.4, step: 0.005, label: 'Highlight size' },
    uOutlineColor: { type: 'color', value: '#3d2f6b', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBase;
uniform vec3 uShade;
uniform float uFilm;
uniform float uBands;
uniform float uSwirl;
uniform float uFlow;
uniform float uIrid;
uniform float uSpec;

void main() {
  NPR s = nprSetup();

  float lit = smoothstep(-0.02, 0.02, s.ndl);
  float lit2 = smoothstep(0.55, 0.59, s.ndl);
  vec3 body = mix(uShade, uBase, lit * 0.75 + lit2 * 0.25) * uLightColor;

  // film phase: thickness (swirled by noise) times a view-angle term
  float swirl = fbm(vObjPos * 1.3 + vec3(0.0, uTime * uFlow * 0.15, 0.0));
  float t = uFilm * (0.35 + uSwirl * swirl) * (2.0 - s.ndv) + s.ndl * 0.2;
  float tb = t * uBands;
  float tq = floor(tb) / uBands;
  vec3 irid = 0.5 + 0.5 * cos(6.28318 * (tq + vec3(0.0, 0.33, 0.67)));
  irid = srgbToLinear(mix(irid, vec3(1.0), 0.3));

  float fres = pow(1.0 - s.ndv, 1.5);
  vec3 col = mix(body, irid * (0.55 + 0.45 * lit), uIrid * (0.2 + 0.8 * fres));

  // thin contour between bands
  float bf = fract(tb);
  float bl = 1.0 - smoothstep(0.0, fwidth(tb) * 1.5 + 1e-4, min(bf, 1.0 - bf));
  col *= 1.0 - 0.25 * bl * uIrid;

  float th = 1.0 - uSpec * 0.2;
  float sp = smoothstep(th, th + fwidth(s.ndh) + 1e-4, s.ndh) * lit;
  col = mix(col, vec3(1.0), sp);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
