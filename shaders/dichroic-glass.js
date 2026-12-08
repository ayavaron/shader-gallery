import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'dichroic-glass',
  name: 'Dichroic Glass',
  family: 'Light & optics',
  tagline: 'Faceted coated glass that flips between two hues with angle, and glows the complement when backlit',
  concepts: ['view/light-angle hue flip', 'randomly tilted facet bands', 'complementary transmitted colour', 'bright facet edges', 'coating unevenness noise'],
  perf: 'Light: one fbm, a few hashes.',
  background: '#0a0810',
  floor: { uColA: '#16204a', uColB: '#2a2038', uGlow: 0.1, uBands: 0.8, uTilt: 0.12, uEdge: 0.1, uCalm: 0.3 },
  params: {
    uColA: { type: 'color', value: '#2f6bff', label: 'Reflected hue' },
    uColB: { type: 'color', value: '#ff8a1c', label: 'Flip hue' },
    uBands: { type: 'float', value: 5, min: 1.5, max: 14, step: 0.1, label: 'Facet bands' },
    uTilt: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.02, label: 'Facet tilt' },
    uFlipAt: { type: 'float', value: 0.55, min: 0.1, max: 0.95, step: 0.01, label: 'Flip angle' },
    uSoft: { type: 'float', value: 0.07, min: 0.01, max: 0.3, step: 0.005, label: 'Flip softness' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.02, label: 'Backlit glow' },
    uCalm: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Intensity' },
    uEdge: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Facet edge sparkle' },
    uOutlineColor: { type: 'color', value: '#0a0810', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uColA;
uniform vec3 uColB;
uniform float uBands;
uniform float uTilt;
uniform float uFlipAt;
uniform float uSoft;
uniform float uGlow;
uniform float uEdge;
uniform float uCalm;

void main() {
  NPR s = nprSetup();

  // facet bands across the body, with a wavering coating thickness
  float coat = fbm(vObjPos * 1.2 + 2.0) - 0.47;
  float u = dot(vObjPos, normalize(vec3(0.45, 1.0, 0.3))) * uBands + coat * 2.2;
  float id = floor(u);
  float fu = fract(u);
  vec3 rnd = hash33(vec3(id, 3.1, 7.7)) - 0.5;
  vec3 Nf = normalize(s.N + rnd * uTilt * 2.0);

  float edgePx = min(fu, 1.0 - fu) / max(fwidth(u), 1e-4) / uDpr;
  float edge = 1.0 - smoothstep(0.4, 1.6, edgePx);

  // view-angle hue flip; each facet crosses the threshold at its own angle
  float ang = 0.5 * dot(Nf, s.V) + 0.5 * dot(Nf, s.H) + (fu - 0.5) * 0.35 + coat * 0.5;
  float flip = smoothstep(uFlipAt - uSoft, uFlipAt + uSoft, ang);
  vec3 refl = mix(uColA, uColB, flip);
  vec3 comp = mix(uColB, uColA, flip);       // what the coating lets through instead

  float front = clamp(dot(Nf, s.L) * 0.5 + 0.5, 0.0, 1.0);
  float behind = clamp(dot(s.V, -s.L), 0.0, 1.0);
  float thin = 0.5 + 0.5 * (1.0 - s.ndv);

  vec3 col = refl * (0.14 + 0.95 * front * front);
  // backlit: complementary colour pours through, strongest through facets facing the light
  float tfac = pow(behind, 1.5) * (0.4 + 0.6 * clamp(dot(Nf, -s.L) * 0.5 + 0.5, 0.0, 1.0));
  col += comp * tfac * thin * uGlow * 2.0;

  // facet mirror highlight and edge glints
  col += mix(refl, vec3(1.0), 0.6) * pow(max(dot(Nf, s.H), 0.0), 90.0) * 1.1;
  col += mix(refl, comp, 0.5 + 0.5 * sin(id * 2.0)) * edge * uEdge * (0.5 + 0.6 * front);
  col += mix(uColA, uColB, 0.5) * pow(1.0 - s.ndv, 3.0) * 0.2;

  col *= uCalm;
  col = col / (1.0 + 0.25 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
