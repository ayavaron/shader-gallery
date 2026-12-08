import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'hollow-cast',
  name: 'Hollow Cast',
  family: 'Depth illusions',
  tagline: 'The hollow-face illusion: every solid is shaded as the empty mould of itself, a cavity that seems to turn against you as you orbit',
  concepts: ['view-mirrored normals (convex lit as concave)', 'lip self-shadow from the light side of the cavity', 'warm bounce light on the far wall', 'depth contour rings like lathe marks', 'cut rim shaded the right way round', 'cel tones with fwidth edges'],
  perf: 'Cheap: closed form, one value-noise.',
  background: '#2a2622',
  floor: { uInvert: 0, uRings: 0, uInner: '#3a3530', uRimWidth: 0 },
  params: {
    uInner: { type: 'color', value: '#e9c9a4', label: 'Cavity plaster' },
    uShade: { type: 'color', value: '#5a2e3c', label: 'Cavity shadow' },
    uBounce: { type: 'color', value: '#ff9a55', label: 'Bounce light' },
    uRim: { type: 'color', value: '#f7f2ea', label: 'Cut rim' },
    uInvert: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hollowness (0 = solid)' },
    uLip: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Lip shadow' },
    uRings: { type: 'float', value: 0.2, min: 0, max: 1, step: 0.01, label: 'Depth rings' },
    uRingCount: { type: 'float', value: 9, min: 2, max: 30, step: 1, label: 'Ring count' },
    uRimWidth: { type: 'float', value: 0.24, min: 0, max: 0.4, step: 0.005, label: 'Cut rim width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uInner;
uniform vec3 uShade;
uniform vec3 uBounce;
uniform vec3 uRim;
uniform float uInvert;
uniform float uLip;
uniform float uRings;
uniform float uRingCount;
uniform float uRimWidth;

void main() {
  NPR s = nprSetup();
  // mirror the normal's sideways part about the view ray: the far wall of a cavity with this outline
  vec3 Nt = s.N - s.V * dot(s.N, s.V);
  vec3 Nc = normalize(s.N - 2.0 * Nt * uInvert);
  float ndl = dot(Nc, s.L);
  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);

  // the lip nearest the light throws its shadow down into the hollow
  vec3 Lp = s.L - s.V * dot(s.L, s.V);
  float lpl = length(Lp) + 1e-4;
  float toward = dot(Nt, Lp / lpl);                     // +: the side of the cavity under the light
  float elev = clamp(dot(s.L, s.V), 0.0, 1.0);
  float edge = mix(0.15, 0.95, elev);
  float lip = smoothstep(edge - 0.06, edge + 0.06, toward) * uLip * uInvert;

  float tone = 0.18 + 0.5 * smoothstep(0.4, 0.6, wrap) + 0.32 * smoothstep(0.78, 0.9, wrap);
  tone *= 1.0 - 0.75 * lip;
  vec3 col = mix(uShade, uInner, tone) * uLightColor;
  // light bounces off the lit wall onto the shadowed one
  col += uBounce * uInvert * 0.22 * smoothstep(0.1, 0.9, toward) * (1.0 - tone);
  // deep in the bowl it is a little darker
  col *= 1.0 - 0.3 * uInvert * s.ndv * s.ndv;

  // lathe rings at equal depths
  float dpt = s.ndv * uRingCount;
  float ra = fwidth(dpt) + 1e-4;
  float ring = 1.0 - smoothstep(0.06, 0.06 + ra, abs(fract(dpt) - 0.5));
  col = mix(col, uShade, ring * uRings * 0.5 * clamp(1.0 - ra, 0.0, 1.0));
  col *= 1.0 - 0.05 * vnoise(vObjPos * 70.0);

  // the cut rim is real surface: lit the right way round, with a hard inner edge
  float fa = fwidth(s.ndv) + 1e-4;
  float rim = (1.0 - smoothstep(uRimWidth - fa, uRimWidth + fa, s.ndv)) * step(0.001, uRimWidth);
  float rl = 0.6 + 0.4 * smoothstep(-0.05, 0.05, s.ndl);
  col = mix(col, uRim * rl * uLightColor, rim);
  col *= 1.0 - 0.35 * smoothstep(uRimWidth + 0.12, uRimWidth, s.ndv) * (1.0 - rim) * step(0.001, uRimWidth);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
