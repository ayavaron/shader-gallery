import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'tech-illustration',
  name: 'Technical Illustration',
  family: 'Signals & abstraction',
  tagline: 'Gooch warm and cool shading with crisp silhouette, crease lines and a clean highlight',
  concepts: ['Gooch warm/cool tone shading', 'pixel-width silhouette from N.V and fwidth', 'crease lines from normal discontinuities', 'hard specular disc', 'screen-space shadow hatching', 'hemisphere ambient'],
  perf: 'Cheap: no noise.',
  background: '#e4eaee',
  floor: { uCrease: 0, uHatch: 0, uWarm: '#f0ead8', uCool: '#b4c3d8', uSpec: 0 },
  params: {
    uWarm: { type: 'color', value: '#f2c46b', label: 'Warm tone' },
    uCool: { type: 'color', value: '#6a8fe0', label: 'Cool tone' },
    uSurface: { type: 'color', value: '#dfe5f2', label: 'Surface tint' },
    uInk: { type: 'color', value: '#16202e', label: 'Line ink' },
    uLine: { type: 'float', value: 1.5, min: 0.5, max: 4, step: 0.05, label: 'Silhouette (px)' },
    uCrease: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Crease lines' },
    uHatch: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Shadow hatching' },
    uSpec: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Highlight' },
    uOutlineColor: { type: 'color', value: '#16202e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 5, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uWarm;
uniform vec3 uCool;
uniform vec3 uSurface;
uniform vec3 uInk;
uniform float uLine;
uniform float uCrease;
uniform float uHatch;
uniform float uSpec;

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();

  // Gooch: cool where facing away from the light, warm where facing it, tinted by the surface
  float t = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 cool = mix(uCool, uCool * uSurface, 0.35);
  vec3 warm = mix(uWarm, uWarm * uSurface, 0.35);
  vec3 col = mix(cool, warm, t * t * (3.0 - 2.0 * t));
  col *= 0.88 + 0.12 * s.N.y;                       // hemisphere ambient

  // shadow hatching: thin screen-space diagonals on the dark side
  float hv = (px.x + px.y) * 0.5 / 3.0;
  float hd = abs(fract(hv) - 0.5) * 2.0;
  float hw = fwidth(hv) * 2.0 + 1e-4;
  float hatch = (1.0 - smoothstep(0.82 - hw, 0.82 + hw, 1.0 - hd));
  float hzone = smoothstep(0.42, 0.15, t);
  col = mix(col, col * 0.62, hatch * hzone * uHatch);

  // clean specular: hard-edged disc with a soft tint
  float sp = pow(s.ndh, 90.0);
  float sa = fwidth(sp) * 1.5 + 1e-4;
  float spec = smoothstep(0.45 - sa, 0.45 + sa, sp) * uSpec;
  col = mix(col, vec3(1.0), spec * 0.95);

  // silhouette: N.V against its own pixel rate gives a pixel-width line
  float nvd = s.ndv / (fwidth(s.ndv) + 1e-4);
  float sil = 1.0 - smoothstep(uLine * 1.2 - 0.7, uLine * 1.2 + 0.7, nvd);

  // crease: the normal jumping between neighbouring pixels
  vec3 fn = fwidth(s.N);
  float cr = length(fn);
  float crease = smoothstep(0.35, 0.6, cr) * uCrease;

  float ink = clamp(max(sil, crease), 0.0, 1.0);
  col = mix(col, uInk, ink);

  gl_FragColor = vec4(srgbToLinear(col), 1.0);
  #include <colorspace_fragment>
}
`,
};
