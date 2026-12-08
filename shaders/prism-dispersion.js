import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'prism-dispersion',
  name: 'Prism Dispersion',
  family: 'Light & optics',
  tagline: 'Glass that bends a striped studio backdrop and splits it into R/G/B at the rim',
  concepts: ['per-channel refraction (chromatic dispersion)', 'procedural environment backdrop', 'fresnel reflection mix', 'light-through-glass caustic core', 'thickness tint'],
  perf: 'Light: three refractions, three backdrop lookups, one noise.',
  background: '#07080f',
  floor: { uDisp: 0.03, uCore: 0, uTint: '#3a5068', uBackdrop: 0.012, uFresnel: 0 },
  params: {
    uTint: { type: 'color', value: '#b8e0ff', label: 'Glass tint' },
    uIor: { type: 'float', value: 1.45, min: 1.05, max: 2.2, step: 0.01, label: 'Index of refraction' },
    uDisp: { type: 'float', value: 0.1, min: 0, max: 0.3, step: 0.005, label: 'Dispersion' },
    uParallax: { type: 'float', value: 0.35, min: 0, max: 1.2, step: 0.01, label: 'Internal parallax' },
    uFresnel: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Reflection' },
    uCore: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.05, label: 'Caustic core' },
    uBackdrop: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Backdrop brightness' },
    uOutlineColor: { type: 'color', value: '#0a1020', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uTint;
uniform float uIor;
uniform float uDisp;
uniform float uParallax;
uniform float uFresnel;
uniform float uCore;
uniform float uBackdrop;

// procedural studio: coloured gradient with sharp white strip lights (edges fringe nicely)
vec3 backdrop(vec3 d) {
  float a = atan(d.z, d.x);
  vec3 grad = 0.5 + 0.5 * cos(6.28318 * (d.y * 0.45 + a * 0.12 + vec3(0.0, 0.3, 0.62)));
  grad = srgbToLinear(grad) * mix(0.05, 0.4, smoothstep(-0.9, 0.9, d.y));
  float bars = smoothstep(0.86, 0.9, sin(a * 3.0 + d.y * 2.2));
  float band = smoothstep(0.93, 0.96, sin(d.y * 6.0 + 0.7)) * 0.7;
  float top = smoothstep(0.55, 0.9, d.y) * 0.8;
  return grad + vec3(1.0, 0.96, 0.9) * (bars * 1.6 + band + top);
}

vec3 refr(vec3 I, vec3 N, float eta) {
  vec3 r = refract(I, N, 1.0 / eta);
  return dot(r, r) < 0.001 ? reflect(I, N) : normalize(r);
}

void main() {
  NPR s = nprSetup();
  vec3 I = -s.V;
  float rim = pow(1.0 - s.ndv, 2.0);
  float disp = uDisp * (0.3 + 1.7 * rim);

  vec3 par = vObjPos * uParallax;
  vec3 rr = refr(I, s.N, uIor - disp);
  vec3 rg = refr(I, s.N, uIor);
  vec3 rb = refr(I, s.N, uIor + disp);
  vec3 tr = vec3(backdrop(normalize(rr + par * 0.6)).r,
                 backdrop(normalize(rg + par * 0.6)).g,
                 backdrop(normalize(rb + par * 0.6)).b) * uBackdrop;

  // thicker (more edge-on) glass absorbs towards its tint
  tr *= mix(vec3(1.0), uTint * 1.3, 0.35 + 0.5 * rim);

  vec3 refl = backdrop(reflect(I, s.N)) * uBackdrop;
  float F = clamp((0.05 + 0.95 * pow(1.0 - s.ndv, 4.0)) * uFresnel * 1.4, 0.0, 1.0);
  vec3 col = mix(tr, refl, F);

  // bright caustic-like core: the light seen through the glass, split per channel,
  // plus a web of focused ridges at the middle of the body
  vec3 lc = vec3(pow(clamp(dot(rr, s.L), 0.0, 1.0), 26.0),
                 pow(clamp(dot(rg, s.L), 0.0, 1.0), 26.0),
                 pow(clamp(dot(rb, s.L), 0.0, 1.0), 26.0));
  float web = 1.0 - abs(2.0 * vnoise(rg * 4.0 + vObjPos * 1.5 + uTime * 0.1) - 1.0);
  web = pow(web, 7.0) * pow(s.ndv, 2.0);
  vec3 coreCol = mix(vec3(0.5, 0.8, 1.0), vec3(1.0, 0.8, 0.6), vnoise(rg * 2.0 + 3.0));
  col += (lc * 2.2 + web * 0.7 * coreCol * (0.4 + 0.6 * max(dot(rg, s.L), 0.0))) * uCore * uLightColor;

  col += vec3(1.0) * pow(s.ndh, 220.0) * 1.3 * clamp(uFresnel * 2.0, 0.0, 1.0);
  col = col / (1.0 + 0.35 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
