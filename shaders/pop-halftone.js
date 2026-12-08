import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'pop-halftone',
  name: 'Pop Halftone',
  family: 'Print & graphic',
  tagline: 'Cel bands, Ben-Day print dots and a comic rim light',
  concepts: ['cel shading', 'screen-space halftone', 'fresnel rim', 'hard specular', 'inverted-hull outline'],
  perf: 'Cheap: one pass, no noise.',
  background: '#f4ecd8',
  floor: { uBase: '#f6d38a', uRim: '#f6d38a', uSpec: 0 },
  params: {
    uBase: { type: 'color', value: '#ff5a5f', label: 'Base' },
    uInk: { type: 'color', value: '#22204a', label: 'Dot ink' },
    uRim: { type: 'color', value: '#2ec4f0', label: 'Rim' },
    uDotSize: { type: 'float', value: 7, min: 3, max: 24, step: 0.5, label: 'Dot spacing (px)' },
    uDotAngle: { type: 'float', value: 0.785, min: 0, max: 1.571, step: 0.01, label: 'Screen angle' },
    uShadeStep: { type: 'float', value: 0.0, min: -0.6, max: 0.6, step: 0.01, label: 'Shadow line' },
    uSpec: { type: 'float', value: 0.08, min: 0, max: 0.4, step: 0.005, label: 'Highlight size' },
    uRimWidth: { type: 'float', value: 0.25, min: 0, max: 0.6, step: 0.01, label: 'Rim width' },
    uOutlineColor: { type: 'color', value: '#22204a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBase;
uniform vec3 uInk;
uniform vec3 uRim;
uniform float uDotSize;
uniform float uDotAngle;
uniform float uShadeStep;
uniform float uSpec;
uniform float uRimWidth;

void main() {
  NPR s = nprSetup();

  // two flat cel tones, shadow tone shifted toward violet
  float lit = smoothstep(uShadeStep - 0.01, uShadeStep + 0.01, s.ndl);
  vec3 col = mix(uBase * vec3(0.62, 0.55, 0.78), uBase, lit) * uLightColor;

  // halftone: dot area tracks how far the surface turns from the light
  float cover = 1.0 - smoothstep(-0.55, 0.85, s.ndl);
  float c = cos(uDotAngle), sn = sin(uDotAngle);
  vec2 p = mat2(c, -sn, sn, c) * screenPx() / uDotSize;
  float d = length(fract(p) - 0.5);
  float r = sqrt(cover) * 0.72;
  float aa = fwidth(d);
  float dots = 1.0 - smoothstep(r - aa, r + aa, d);
  col = mix(col, uInk, dots * 0.85);

  // comic rim light on the shadow side only
  float fres = 1.0 - s.ndv;
  float rim = smoothstep(1.0 - uRimWidth, 1.0 - uRimWidth + 0.03, fres) * (1.0 - lit);
  col = mix(col, uRim, rim);

  // hard white highlight
  float t = 1.0 - uSpec * 0.25;
  float spec = smoothstep(t, t + fwidth(s.ndh) + 1e-4, s.ndh) * lit;
  col = mix(col, vec3(1.0), spec);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
