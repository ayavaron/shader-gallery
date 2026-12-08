import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'photoelastic',
  name: 'Photoelastic',
  family: 'Light & optics',
  tagline: 'Clear plastic between crossed polarisers: stress fringes crowd around the load points and a dark cross sweeps as the polariser turns',
  concepts: ['birefringence retardation (sin squared per wavelength, Michel-Levy colours)', 'point-load stress field', 'isoclinic dark brushes from a turning polariser', 'frozen residual stress (fbm)', 'light-table emission with thick dark edges', 'clear-plastic gloss'],
  perf: 'Light: one fbm and a four-step loop.',
  background: '#08090d',
  floor: { uLoad: 0.0, uResidual: 0.14, uIsoclinic: 0.0, uBright: 0.4, uGloss: 0.0 },
  params: {
    uLoad: { type: 'float', value: 1.5, min: 0, max: 5, step: 0.02, label: 'Load' },
    uSpread: { type: 'float', value: 0.7, min: 0.2, max: 1.5, step: 0.01, label: 'Load point spread' },
    uResidual: { type: 'float', value: 0.35, min: 0, max: 2, step: 0.02, label: 'Residual stress' },
    uIsoclinic: { type: 'float', value: 0.65, min: 0, max: 1, step: 0.01, label: 'Isoclinic brushes' },
    uTurn: { type: 'float', value: 0.15, min: 0, max: 1, step: 0.01, label: 'Polariser turn speed' },
    uBright: { type: 'float', value: 1.0, min: 0.2, max: 1.5, step: 0.01, label: 'Light table' },
    uTint: { type: 'color', value: '#eef4ff', label: 'Lamp tint' },
    uGloss: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Gloss' },
    uOutlineColor: { type: 'color', value: '#dfe8ff', label: 'Edge light' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Edge light (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uLoad;
uniform float uSpread;
uniform float uResidual;
uniform float uIsoclinic;
uniform float uTurn;
uniform float uBright;
uniform vec3 uTint;
uniform float uGloss;

void main() {
  NPR s = nprSetup();

  // stress: four point loads pressing on the piece, plus stress frozen in when it was moulded
  const vec3 LOADS[4] = vec3[4](vec3(0.6, 0.75, 0.25), vec3(-0.75, -0.3, 0.5), vec3(0.15, -0.8, -0.6), vec3(-0.35, 0.5, -0.75));
  float order = 0.0;
  vec3 dir = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 d = vObjPos - LOADS[i] * uSpread;
    float r = length(d);
    float w = 0.045 / (r * r + 0.018);
    order += w;
    dir += d / (r + 1e-3) * w * w;
  }
  float res = fbm(vObjPos * 1.3 + 4.0) - 0.47;
  order = order * uLoad + res * uResidual * 3.0 + 0.25 * uResidual;

  // retardation in nm; each wavelength passes the analyser as sin^2(pi * retardation / wavelength)
  float gam = order * 560.0;
  vec3 ph = 3.14159265 * gam / vec3(650.0, 545.0, 450.0);
  vec3 fr = sin(ph);
  fr *= fr;
  // high orders wash out toward pale pink and green, as on the real chart
  fr = mix(fr, vec3(dot(fr, vec3(0.3333))), smoothstep(2200.0, 5200.0, gam) * 0.6);

  // isoclinics: black where the stress direction lines up with the polariser
  vec3 right = normalize(cross(s.V, vec3(0.0, 1.0, 0.0)) + 1e-5);
  vec3 up = cross(right, s.V);
  vec3 dn = dir + (vec3(vnoise(vObjPos * 1.1), vnoise(vObjPos * 1.1 + 9.0), vnoise(vObjPos * 1.1 + 5.0)) - 0.5) * 0.6 * uResidual;
  float phi = atan(dot(dn, up), dot(dn, right) + 1e-5);
  float iso = sin(2.0 * (phi - uTime * uTurn));
  iso *= iso;
  float pass = mix(1.0, smoothstep(0.0, 0.35, iso), uIsoclinic);

  // the piece is lit from behind: flat, with dark edges where the sight line runs along the wall
  float thick = smoothstep(0.0, 0.45, s.ndv);
  vec3 col = uTint * fr * pass * uBright * (0.25 + 0.75 * thick);
  col += uTint * 0.02;

  // room light on the polished surface
  float g = pow(s.ndh, 180.0);
  float ga = fwidth(g) + 1e-4;
  col += vec3(1.0) * smoothstep(0.5 - ga, 0.5 + ga, g) * uGloss;
  col += uTint * pow(1.0 - s.ndv, 4.0) * 0.25 * uGloss * smoothstep(-0.3, 0.5, s.ndl);

  col = col / (1.0 + 0.2 * max(col - 0.75, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
