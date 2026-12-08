import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'schlieren-plume',
  name: 'Schlieren Plume',
  family: 'Light & optics',
  tagline: 'Colour schlieren photograph: hot air rising in columns shows up as vivid hue-coded streaks of bent light across calm single-tint forms',
  concepts: ['colour schlieren (hue = direction of the density gradient, saturation = its size)', 'rising turbulent plume field in world space', 'screen-space gradient via derivatives', 'plume confined to rising columns', 'faint lens fringe at the silhouette', 'knife-edge relief shading', 'single-tint cel body'],
  perf: 'Light: one fbm and three value-noise; the gradient comes from screen derivatives.',
  background: '#1b2a33',
  floor: { uShape: 0.0, uPlume: 0.9 },
  params: {
    uField: { type: 'color', value: '#3d5f6b', label: 'Calm field' },
    uPlume: { type: 'float', value: 1.3, min: 0, max: 2.5, step: 0.02, label: 'Plume strength' },
    uScale: { type: 'float', value: 1.6, min: 0.4, max: 5, step: 0.05, label: 'Plume scale' },
    uRise: { type: 'float', value: 0.35, min: 0, max: 2, step: 0.01, label: 'Rise speed' },
    uShape: { type: 'float', value: 0.25, min: 0, max: 2, step: 0.02, label: 'Silhouette fringe' },
    uSat: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Colour' },
    uKnife: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.02, label: 'Knife-edge relief' },
    uHue: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Filter wheel turn' },
    uOutlineColor: { type: 'color', value: '#0c151a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uField;
uniform float uPlume;
uniform float uScale;
uniform float uRise;
uniform float uShape;
uniform float uSat;
uniform float uKnife;
uniform float uHue;

vec3 hueWheel(float hh) {
  vec3 k = abs(fract(hh + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0;
  return clamp(k, 0.0, 1.0);
}

void main() {
  NPR s = nprSetup();

  // hot air: a turbulent field that climbs, stretched tall so it tears into streaks
  vec3 q = vWorldPos * uScale * vec3(1.0, 0.28, 1.0);
  q.y -= uTime * uRise;
  float warp = fbm(q * 0.6 + vec3(0.0, uTime * uRise * 0.3, 0.0));
  vec3 qq = q + vec3(warp * 1.8, 0.0, warp * 1.3);
  float dens = vnoise(qq * 1.7) * 0.78 + vnoise(qq * 3.9 + 7.0) * 0.22;

  // the air only rises in a few columns; the rest of the field is calm
  vec3 cq = vec3(vWorldPos.x * 0.55, vWorldPos.y * 0.12 - uTime * uRise * 0.1, vWorldPos.z * 0.55) * uScale;
  float column = smoothstep(0.3, 0.52, vnoise(cq + warp * 0.6 + 2.0));

  // schlieren shows the gradient across the line of sight: take it on screen, in world units
  float pxw = length(fwidth(vWorldPos)) + 1e-5;
  vec2 g = vec2(dFdx(dens), dFdy(dens)) / pxw * 0.3 * uPlume * column;

  // the form bends light a little too, right at its silhouette
  vec3 nv = (viewMatrix * vec4(s.N, 0.0)).xyz;
  g += nv.xy * pow(1.0 - s.ndv, 4.0) * 1.2 * uShape;

  float mag = length(g);
  float hh = atan(g.y, g.x) / 6.2831853 + uHue;
  float sat = smoothstep(0.1, 0.6, mag) * uSat;

  // calm field: one tint, shaded in soft steps so the forms read
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float cel = 0.5 + 0.28 * smoothstep(0.4, 0.5, wrap) + 0.22 * smoothstep(0.7, 0.8, wrap);
  vec3 field = uField * (0.5 + 1.0 * cel);
  field += uField * 0.6 * pow(1.0 - s.ndv, 3.0);
  vec3 col = mix(field, hueWheel(hh) * (0.75 + 0.25 * clamp(mag, 0.0, 1.0)), clamp(sat, 0.0, 1.0));

  // knife edge: gradients toward one side brighten, the other side darken (the classic relief look)
  col *= 1.0 + uKnife * clamp(g.x * 0.5 + g.y * 0.35, -0.5, 0.7);

  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
