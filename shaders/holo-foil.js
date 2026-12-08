import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'holo-foil',
  name: 'Holo Foil',
  family: 'Light & optics',
  tagline: 'Embossed holographic foil: a diffraction rainbow that slides with light and view, and sparkling glints',
  concepts: ['diffraction grating (L+V projected on tangents)', 'embossed micro-bump normals', 'metallic env gradient', 'random-facet glints', 'fresnel weighting'],
  perf: 'Light: one fbm, a few trig, derivatives for the bump.',
  background: '#0b0c14',
  floor: { uBase: '#4a5068', uSpread: 0.45, uGlint: 0.6, uRainbow: 0.5, uBump: 0.008 },
  params: {
    uBase: { type: 'color', value: '#d8dff0', label: 'Foil base' },
    uScale: { type: 'float', value: 13, min: 4, max: 40, step: 0.5, label: 'Emboss scale' },
    uBump: { type: 'float', value: 0.03, min: 0, max: 0.15, step: 0.002, label: 'Emboss depth' },
    uSpread: { type: 'float', value: 0.85, min: 0.1, max: 3, step: 0.02, label: 'Rainbow spread' },
    uSat: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Rainbow saturation' },
    uRainbow: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.02, label: 'Rainbow strength' },
    uGlint: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.05, label: 'Glints' },
    uGlintScale: { type: 'float', value: 55, min: 15, max: 140, step: 1, label: 'Glint density' },
    uOutlineColor: { type: 'color', value: '#0b0c14', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBase;
uniform float uScale;
uniform float uBump;
uniform float uSpread;
uniform float uSat;
uniform float uRainbow;
uniform float uGlint;
uniform float uGlintScale;

vec3 spectrum(float t) { return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }

// Mikkelsen surface-gradient bump: dHx, dHy = screen derivatives of the height
vec3 bumpN(vec3 N, vec3 pw, float dHx, float dHy) {
  vec3 sx = dFdx(pw), sy = dFdy(pw);
  vec3 R1 = cross(sy, N), R2 = cross(N, sx);
  float det = dot(sx, R1);
  vec3 grad = sign(det) * (dHx * R1 + dHy * R2);
  return normalize(abs(det) * N - grad);
}

void main() {
  NPR s = nprSetup();

  // embossed egg-crate / diamond lattice in object space (analytic gradient)
  vec3 p = vObjPos * uScale;
  vec3 c = cos(p), sn = sin(p);
  float h = 0.5 * (c.x * c.y + c.y * c.z + c.z * c.x);
  vec3 g = -0.5 * vec3(sn.x * (c.y + c.z), sn.y * (c.x + c.z), sn.z * (c.x + c.y)) * uScale;
  float fade = 1.0 - smoothstep(0.7, 1.8, length(fwidth(p)));
  float dHx = dot(g, dFdx(vObjPos)) * uBump * fade;
  float dHy = dot(g, dFdy(vObjPos)) * uBump * fade;
  vec3 N = bumpN(s.N, vWorldPos, dHx, dHy);

  float ndv = clamp(dot(N, s.V), 0.0, 1.0);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);

  // diffraction: phase follows the surface-tangent part of (L + V): clean sweeping bands
  vec3 T = normalize(cross(s.N, vec3(0.37, 0.9, 0.21)));
  vec3 B = cross(s.N, T);
  vec3 lv = s.L + s.V;
  float phase = dot(lv, T) * uSpread + dot(lv, B) * uSpread * 0.3;
  vec3 rainbow = srgbToLinear(spectrum(phase));
  rainbow = mix(vec3(luma(rainbow)), rainbow, uSat);
  rainbow = rainbow / max(max(rainbow.r, max(rainbow.g, rainbow.b)), 0.01); // full-chroma

  // bright silvery environment
  vec3 R = reflect(-s.V, N);
  vec3 env = mix(vec3(0.12, 0.14, 0.2), vec3(0.85, 0.9, 1.0), smoothstep(-0.6, 0.8, R.y));
  env += vec3(1.0) * pow(clamp(dot(R, s.L), 0.0, 1.0), 10.0) * 0.5;
  vec3 silver = env * uBase;

  float lit = smoothstep(-0.3, 0.4, ndl);
  float fres = pow(1.0 - ndv, 2.0);
  float bandMask = 0.75 + 0.25 * lit;
  vec3 col = silver * (0.5 + 0.5 * lit);
  vec3 tinted = col * rainbow * 2.2 + rainbow * 0.12 * bandMask;
  col = mix(col, tinted, clamp(uRainbow * (0.75 + 0.2 * fres), 0.0, 0.95));

  // sparkling glints: random micro-facets per cell, distinct white-rainbow points
  vec3 gp = vObjPos * uGlintScale;
  vec3 cell = floor(gp);
  float rh = hash13(cell + 7.0);
  vec3 rn = normalize(hash33(cell) * 2.0 - 1.0 + N * 1.3);
  float d = length(fract(gp) - 0.5);
  float disc = smoothstep(0.42, 0.1, d);
  float gfade = 1.0 - smoothstep(0.6, 1.4, length(fwidth(gp)));
  float gl = pow(clamp(dot(rn, s.H), 0.0, 1.0), 120.0) * step(0.5, rh);
  vec3 gcol = mix(vec3(1.0), srgbToLinear(spectrum(rh * 5.0 + phase)), 0.35);
  col += gcol * gl * disc * gfade * uGlint * 5.0 * (0.4 + 0.6 * lit);

  col = col / (1.0 + 0.25 * col); // gentle shoulder so highlights don't clip
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
