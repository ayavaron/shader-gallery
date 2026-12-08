import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
  id: 'tenebrism',
  name: 'Tenebrism',
  family: 'Light & optics',
  tagline: 'Caravaggio cellar light: one shaft of light, forms sinking into black, cracked varnish over warm earth paint',
  concepts: ['chiaroscuro tone ramp (black, umber, flesh, lead white)', 'spot-beam light pool', 'lost edges into the ground colour', 'Voronoi craquelure with cupping', 'impasto normal bump', 'amber varnish glaze', 'warm bounce light'],
  perf: 'Moderate: Voronoi craquelure (54 hashes), one fbm, three value-noise.',
  background: '#070403',
  floor: { uFlesh: '#74492a', uCrackle: 0.35, uImpasto: 0.1, uBounce: 0.0 },
  params: {
    uFlesh: { type: 'color', value: '#e6ad76', label: 'Lit paint' },
    uUmber: { type: 'color', value: '#4a200e', label: 'Half-tone umber' },
    uDark: { type: 'color', value: '#070403', label: 'Ground black' },
    uBeam: { type: 'float', value: 0.62, min: 0.15, max: 1.5, step: 0.01, label: 'Beam width' },
    uEdge: { type: 'float', value: 0.22, min: 0.02, max: 0.8, step: 0.01, label: 'Terminator softness' },
    uBounce: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.02, label: 'Bounce light' },
    uCrackle: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.02, label: 'Craquelure' },
    uCrackScale: { type: 'float', value: 7.0, min: 2, max: 20, step: 0.1, label: 'Crack scale' },
    uImpasto: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.02, label: 'Impasto' },
    uVarnish: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Varnish' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uFlesh;
uniform vec3 uUmber;
uniform vec3 uDark;
uniform float uBeam;
uniform float uEdge;
uniform float uBounce;
uniform float uCrackle;
uniform float uCrackScale;
uniform float uImpasto;
uniform float uVarnish;

void main() {
  NPR s = nprSetup();

  // impasto: brush-stretched noise tilts the normal
  vec3 bp = vObjPos * vec3(11.0, 3.5, 11.0);
  vec3 nb = vec3(vnoise(bp), vnoise(bp + 17.3), vnoise(bp + 31.7)) - 0.5;
  vec3 N = normalize(s.N + nb * uImpasto * 0.45);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);

  // the light is a shaft from a high window, aimed at the middle of the scene (world 0, 0.6, 0)
  vec3 axis = normalize(vec3(0.0, 0.6, 0.0) - uLightPos);
  float cone = acos(clamp(dot(-s.L, axis), -1.0, 1.0));
  float wob = (fbm(vWorldPos * 0.9) - 0.47) * 0.25;
  float beam = 1.0 - smoothstep(uBeam * 0.7, uBeam, cone + wob);

  // hard terminator, then gentle modelling inside the light
  float t = smoothstep(0.0, uEdge, ndl) * beam;
  float lit = t * (0.4 + 0.6 * clamp(ndl, 0.0, 1.0));

  vec3 col = mix(uDark, uUmber, smoothstep(0.0, 0.22, lit));
  col = mix(col, uFlesh, smoothstep(0.12, 0.8, lit));
  // lead-white touches where the paint is thickest
  float hi = pow(ndh, 36.0) * t * (0.2 + 0.8 * min(uImpasto, 1.0));
  col = mix(col, vec3(1.0, 0.95, 0.82), clamp(hi * 0.85, 0.0, 1.0));

  // warm light bounced up from the floor into the shadow side
  float bounce = clamp(0.35 - N.y * 0.65, 0.0, 1.0) * (1.0 - t) * (0.3 + 0.7 * beam);
  col += uUmber * bounce * uBounce * 0.9;

  // craquelure: islands of paint with dark cracks and slightly cupped edges
  vec3 cid; float f1;
  vec3 cp = vObjPos * uCrackScale;
  cp += (vec3(vnoise(cp * 0.7), vnoise(cp * 0.7 + 9.1), vnoise(cp * 0.7 + 4.4)) - 0.5) * 0.5;
  float border = voronoiBorder(cp, cid, f1);
  float aa = fwidth(border) * 1.2 + 1e-4;
  float lod = 1.0 - smoothstep(0.25, 0.7, aa);
  float crack = (1.0 - smoothstep(0.018 - aa, 0.018 + aa, border)) * lod;
  float cup = (1.0 - smoothstep(0.02, 0.16, border)) * lod;
  col *= 1.0 + (hash13(cid) - 0.5) * 0.14 * uCrackle;
  col += vec3(1.0, 0.9, 0.7) * cup * 0.07 * uCrackle * lit;
  col *= 1.0 - crack * uCrackle * (0.3 + 0.6 * lit);

  // old varnish: amber glaze and a faint yellow bloom over the darks
  col *= mix(vec3(1.0), vec3(1.0, 0.84, 0.56), uVarnish);
  col += vec3(0.35, 0.22, 0.06) * pow(s.ndh, 10.0) * 0.07 * uVarnish * beam;

  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
