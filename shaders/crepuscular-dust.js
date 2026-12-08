import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'crepuscular-dust',
  name: 'Crepuscular Dust',
  family: 'Light & optics',
  tagline: 'Golden shafts fan out from the light through a dusky blue room, with slow dust motes sparking wherever a beam passes',
  concepts: ['light-space gobo (parallel slots in the direction from the light)', 'two-level beam with hot core', 'warm key over a cool readable room light', 'additive forward-scatter haze', 'drifting dust motes lit only inside beams', 'soft cel form shading'],
  perf: 'Light: one fbm, one value-noise and two hash cells.',
  background: '#161b2c',
  floor: { uBody: '#565a70', uMotes: 0.5, uHaze: 0.45 },
  params: {
    uBeam: { type: 'color', value: '#ffbe5c', label: 'Beam' },
    uDusk: { type: 'color', value: '#2a3458', label: 'Shadow air' },
    uBody: { type: 'color', value: '#c9c2b8', label: 'Surface' },
    uShafts: { type: 'float', value: 4.5, min: 1, max: 16, step: 0.1, label: 'Shafts across the beam' },
    uCover: { type: 'float', value: 0.8, min: 0.2, max: 1.4, step: 0.01, label: 'Shaft width' },
    uSoft: { type: 'float', value: 0.04, min: 0.005, max: 0.3, step: 0.005, label: 'Beam edge softness' },
    uHaze: { type: 'float', value: 0.7, min: 0, max: 2, step: 0.02, label: 'Haze' },
    uMotes: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Dust motes' },
    uDrift: { type: 'float', value: 0.3, min: 0, max: 2, step: 0.01, label: 'Drift speed' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBeam;
uniform vec3 uDusk;
uniform vec3 uBody;
uniform float uShafts;
uniform float uCover;
uniform float uSoft;
uniform float uHaze;
uniform float uMotes;
uniform float uDrift;

void main() {
  NPR s = nprSetup();

  // the light comes through a slatted opening aimed at the middle of the scene (world 0, 0.5, 0).
  // A shaft is a set of directions from the light, so the mask depends on that direction alone:
  // project it onto a plane across the beam axis and cut long parallel slots in it.
  vec3 axis = normalize(vec3(0.0, 0.5, 0.0) - uLightPos);
  vec3 bx = normalize(cross(axis, vec3(0.31, 0.0, 0.95)));
  vec3 by = cross(axis, bx);
  vec3 d = normalize(vWorldPos - uLightPos);
  float t = dot(d, axis);
  vec2 uv = vec2(dot(d, bx), dot(d, by)) / max(t, 0.2);

  float wob = fbm(vec3(uv * 1.3, uTime * 0.03 * uDrift)) - 0.47;
  float sc = uv.x * uShafts + wob * 1.1;
  float id = floor(sc);
  float hw = uCover * (0.28 + 0.34 * hash13(vec3(id, 5.0, 1.0)));       // half-width of this slot
  float x = abs(fract(sc) - 0.5);
  float aa = fwidth(sc) + uSoft;
  float core = 1.0 - smoothstep(hw - aa, hw + aa, x);
  float hot = 1.0 - smoothstep(hw * 0.45 - aa, hw * 0.45 + aa, x);
  // drifting gaps along each shaft, so the beams break up a little
  float gap = smoothstep(0.3, 0.5, vnoise(vec3(uv.y * 1.6 + id * 3.7, id * 1.3, uTime * 0.05 * uDrift)));
  float beam = (0.6 * core + 0.4 * hot) * (0.35 + 0.65 * gap) * smoothstep(0.0, 0.25, t);

  // between the beams: cool room light, with enough modelling to read every form
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float cel = 0.45 + 0.3 * smoothstep(0.4, 0.5, wrap) + 0.25 * smoothstep(0.68, 0.8, wrap);
  vec3 room = mix(uDusk, vec3(0.75, 0.82, 1.0), 0.2) * (0.6 + 0.8 * cel) * (0.8 + 0.2 * s.N.y);
  vec3 col = uBody * room;
  col += uDusk * 0.9 * pow(1.0 - s.ndv, 2.5);

  // in a beam: warm key light, and the surface lights up
  float key = (0.35 + 0.65 * smoothstep(0.3, 0.7, wrap)) * beam;
  col += uBody * uBeam * key * 2.1;

  // haze: the lit air itself glows, most of all looking toward the light
  float fwd = pow(clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  col += uBeam * beam * (0.22 + 0.8 * fwd) * uHaze;
  col += uBeam * 0.05 * uHaze * fwd;

  // dust motes: world-space specks that drift slowly and only show inside a beam
  vec3 mp = vWorldPos * 13.0 + vec3(uTime * 0.35, -uTime * 0.2, uTime * 0.15) * uDrift;
  vec3 mc = floor(mp);
  float mh = hash13(mc);
  vec3 mj = hash33(mc + 2.7) - 0.5;
  float md = length(fract(mp) - 0.5 - mj * 0.55);
  float mfade = 1.0 - smoothstep(0.25, 0.8, length(fwidth(mp)));
  float tw = 0.5 + 0.5 * sin(uTime * (1.5 + 3.0 * mh) + mh * 60.0);
  float mote = step(0.72, mh) * smoothstep(0.13, 0.03, md) * tw * mfade;
  col += mix(uBeam, vec3(1.0), 0.5) * mote * beam * uMotes * (0.5 + 0.9 * fwd);

  col = col / (1.0 + 0.35 * max(col - 0.7, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
