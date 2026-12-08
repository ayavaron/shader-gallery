import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'fresco-plaster',
  name: 'Fresco Plaster',
  family: 'Painterly',
  tagline: 'Chalky earth pigments sunk into trowelled lime plaster, cracked, flaking and seamed by the day\'s work',
  concepts: ['soft earth-pigment tone ramp with terre-verte shadows', 'trowel relief (derivative bump)', 'giornata day-patch seams', 'craquelure hairlines', 'flaked losses showing bare plaster', 'lime bloom haze'],
  perf: 'Moderate: two fbm + three value-noise + one hash per pixel.',
  background: '#d8ccb4',
  floor: { uPigment: '#c4b08e', uShadow: '#9c9c86', uLight: '#e0d4ba', uFlaking: 0.25, uSeams: 0.5, uCracks: 0.6 },
  params: {
    uPlaster: { type: 'color', value: '#e6dcc6', label: 'Lime plaster' },
    uPigment: { type: 'color', value: '#c2603a', label: 'Earth pigment' },
    uShadow: { type: 'color', value: '#566b55', label: 'Shadow (terre verte)' },
    uLight: { type: 'color', value: '#f0d9a6', label: 'Light pigment' },
    uCracks: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Craquelure' },
    uFlaking: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Flaked losses' },
    uSeams: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.05, label: 'Giornata seams' },
    uBloom: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Lime bloom' },
    uOutlineColor: { type: 'color', value: '#7c3f2c', label: 'Sinopia line' },
    uOutlineWidth: { type: 'float', value: 1.4, min: 0, max: 5, step: 0.1, label: 'Sinopia (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPlaster;
uniform vec3 uPigment;
uniform vec3 uShadow;
uniform vec3 uLight;
uniform float uCracks;
uniform float uFlaking;
uniform float uSeams;
uniform float uBloom;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float n1 = fbm(p * 1.7 + 4.0);
  float n2 = fbm(p * 6.5 + 3.0);

  // trowelled surface: a shallow relief that only tilts the light a little
  float hs = (n1 * 0.7 + n2 * 0.3) * 0.035;
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, s.N), r2 = cross(s.N, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dFdx(hs) * r1 + dFdy(hs) * r2);
  grad *= min(1.0, 0.8 * abs(det) / max(length(grad), 1e-9));
  vec3 nb = normalize(abs(det) * s.N - grad);
  float t = clamp(dot(nb, s.L) * 0.5 + 0.5, 0.0, 1.0);

  // pigment modelling: green earth in the shadow, body colour, then pigment cut with lime white
  vec3 col = mix(uShadow, uPigment, smoothstep(0.22, 0.56, t));
  col = mix(col, mix(uPigment, uLight, 0.85), smoothstep(0.6, 0.96, t));
  // brushed thin over wet plaster: streaks where less pigment took
  float wash = vnoise(vec3(p.x * 3.0, p.y * 26.0, p.z * 3.0) + n1 * 2.0);
  col = mix(col, uPlaster, 0.04 + 0.16 * wash);

  // giornate: each day's patch dries to a slightly different value, with a seam between
  vec3 rp = p * 0.85 + (n1 - 0.47) * vec3(1.6, -1.3, 1.1);
  vec3 cell = floor(rp);
  vec3 fr = abs(fract(rp) - 0.5);
  float edge = 0.5 - max(fr.x, max(fr.y, fr.z));
  float ew = fwidth(edge) + 1e-4;
  col *= 1.0 + uSeams * 0.12 * (hash13(cell) - 0.5);
  col *= 1.0 - uSeams * 0.22 * (1.0 - smoothstep(0.012 - ew, 0.012 + ew, edge));

  // lime bloom: a pale carbonate haze in drifts
  col = mix(col, uPlaster, uBloom * 0.4 * smoothstep(0.42, 0.7, n1 + (n2 - 0.47) * 0.4));

  // craquelure: hairlines along the plaster's own stress contours
  float c1 = abs(n2 - 0.47);
  float cw = 0.004 * uCracks;
  float ca = fwidth(c1) + 1e-4;
  float crack = (1.0 - smoothstep(cw - ca, cw + ca, c1)) * step(0.001, uCracks) * smoothstep(0.35, 0.55, n1 + 0.1);
  col = mix(col, uShadow * 0.45, crack * 0.8);

  // losses: paint layer flaked away to bare plaster, with a shadowed lip
  float fl = n1 + (n2 - 0.47) * 0.35;
  float thr = 0.98 - uFlaking * 0.52;
  float fa = fwidth(fl) + 0.004;
  float lost = smoothstep(thr - fa, thr + fa, fl);
  float lip = smoothstep(thr - 0.035, thr, fl) * (1.0 - lost);
  vec3 bare = uPlaster * (0.8 + 0.22 * n2) * (0.72 + 0.3 * t);
  col *= 1.0 - 0.3 * lip;
  col = mix(col, bare, lost);

  // sand in the plaster
  col *= 0.97 + 0.07 * vnoise(p * 110.0);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
