import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'light-recall',
  name: 'Light Recall',
  family: 'Impossible optics',
  tagline: 'The lamp is calling its light home: shells of light close in on it from all around, glowing before they arrive and striking surfaces from behind',
  concepts: ['world-space spherical wavefronts converging on the lamp (time-reversed emission)', 'glow that leads each front instead of trailing it', 'fronts light the faces turned away from the lamp, with a mirror glint from behind', 'blue-shift and sharpening as the shell tightens (energy gathers as 1/d)', 'second set of fronts homing on the lamp\'s image under the floor: interference moiré', 'fwidth anti-aliased fronts'],
  perf: 'Light: two distance fields, no noise.',
  background: '#090a14',
  floor: { uEcho: 0.7 },
  params: {
    uBody: { type: 'color', value: '#272b58', label: 'Body' },
    uNear: { type: 'color', value: '#b9f2ff', label: 'Light near the lamp' },
    uFar: { type: 'color', value: '#ff7a14', label: 'Light far away' },
    uSpacing: { type: 'float', value: 0.55, min: 0.15, max: 2, step: 0.01, label: 'Shell spacing' },
    uSpeed: { type: 'float', value: 0.5, min: -2, max: 2, step: 0.01, label: 'Inward speed (shells/s)' },
    uLead: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Glow ahead of the front' },
    uEcho: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Floor-image shells' },
    uGlint: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Glint from behind' },
    uOutlineColor: { type: 'color', value: '#000000', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBody;
uniform vec3 uNear;
uniform vec3 uFar;
uniform float uSpacing;
uniform float uSpeed;
uniform float uLead;
uniform float uEcho;
uniform float uGlint;

// One family of shells closing on point c. Returns (line, glow): a crisp front and the glow that
// runs ahead of it on the lamp side.
vec2 shells(float d) {
  float ph = d / uSpacing + uTime * uSpeed;
  float f = fract(ph);
  float aa = min(fwidth(d) / uSpacing, 0.5) + 1e-4;
  float near = exp(-d * 0.3);
  float cut = smoothstep(1.0, 1.0 - 1.5 * aa, f);           // anti-alias the drop behind the front
  float line = pow(f, mix(18.0, 40.0, near)) * cut;
  float glow = pow(f, mix(2.5, 5.0, near)) * cut;
  float fade = 1.0 - smoothstep(0.25, 0.5, aa);
  return vec2(line, glow) * fade;
}

void main() {
  NPR s = nprSetup();
  float d = distance(vWorldPos, uLightPos);
  vec3 img = vec3(uLightPos.x, -uLightPos.y, uLightPos.z);
  float d2 = distance(vWorldPos, img);

  vec2 a = shells(d);
  vec2 b = shells(d2 + uSpacing * 0.37);

  // light on its way to the lamp comes from outside, so it strikes the faces turned away from it
  float back = 0.6 + 0.4 * smoothstep(0.7, -0.5, s.ndl);
  float gather = 1.0 / (0.35 + 0.22 * d);                    // energy concentrates as the shell shrinks
  vec3 tone = mix(uFar, uNear, smoothstep(7.0, 1.0, d));
  vec3 tone2 = mix(uFar, uNear, exp(-d2 * 0.28)).gbr;

  vec3 col = uBody * (0.55 + 0.45 * s.N.y) * 0.6;
  col += uBody * 1.5 * pow(1.0 - s.ndv, 3.0);
  col += tone * (a.x * 1.8 + a.y * uLead * 0.7) * back * gather;
  col += tone2 * (b.x * 1.0 + b.y * uLead * 0.3) * uEcho * 0.5 * gather;
  // where both families peak together the light piles up
  col += vec3(1.0) * a.x * b.x * uEcho * 1.2 * gather;

  // glint from behind: the mirror direction of light arriving from beyond the surface
  vec3 Hb = normalize(s.V - s.L);
  float gl = pow(max(dot(s.N, Hb), 0.0), 60.0);
  col += tone * gl * (0.25 + 1.6 * a.y) * uGlint;
  // the lamp-side highlight only fires as a shell lands on the lamp
  float land = pow(fract(uTime * uSpeed), 6.0);
  col += uNear * pow(s.ndh, 200.0) * land * 0.8;

  col = col / (1.0 + 0.2 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
