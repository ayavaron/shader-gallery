import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: deep space, a domain-warped two-tone nebula and a twinkling starfield.
const ENV = /* glsl */ `
uniform vec3 uNebA;
uniform vec3 uNebB;
uniform float uStars;

vec3 rotAx(vec3 v, vec3 a, float ang) {
  float c = cos(ang), s = sin(ang);
  return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c);
}

vec3 proceduralEnv(vec3 d) {
  float q = fbm(d * 1.6 + vec3(0.0, uTime * 0.01, 0.0));
  float n = fbm(d * 2.6 + q * 2.2 + 4.0);
  vec3 neb = mix(uNebA, uNebB, smoothstep(0.35, 0.62, q)) * pow(smoothstep(0.36, 0.78, n), 1.4) * 1.5;
  neb *= 0.55 + 0.9 * vnoise(d * 9.0 + q * 4.0);
  vec3 col = vec3(0.004, 0.005, 0.016) + neb;
  vec3 p = d * uStars;
  vec3 ci = floor(p);
  vec3 h = hash33(ci);
  float dist = length(p - (ci + 0.25 + 0.5 * h));
  float on = step(0.82, hash13(ci + 11.0));
  float tw = 0.55 + 0.45 * sin(uTime * 1.1 + h.x * 40.0);
  float star = on * tw * (smoothstep(0.1, 0.02, dist) * 1.8 + exp(-dist * 12.0) * 0.35);
  col += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.65), h.y) * star;
  return col;
}
`;

export default {
  id: 'nebula-glass',
  name: 'Nebula Glass',
  family: 'Animated cube maps',
  tagline: 'Thick glass lenses holding a swirling nebula, with the light as a four-spiked star inside',
  concepts: ['refraction into a cube map with extra lensing', 'twisting swirl of the refracted lookup (inside moves differently)', 'domain-warped fbm nebula + cell starfield', 'fresnel reflection of the slowly turning sky', 'thickness absorption tint', 'diffraction-spike star at the scene light'],
  perf: 'Moderate: two env lookups (two fbm + one noise each in the own source).',
  background: '#07060f',
  floor: { uGlow: 0.2, uLens: 0.0, uTint: '#3a3360' },
  params: {
    uNebA: { type: 'color', value: '#ff4fa3', label: 'Nebula A' },
    uNebB: { type: 'color', value: '#38d6ff', label: 'Nebula B' },
    uTint: { type: 'color', value: '#b4a2ff', label: 'Glass tint' },
    uStars: { type: 'float', value: 14, min: 6, max: 40, step: 1, label: 'Star density' },
    uIor: { type: 'float', value: 1.35, min: 1.0, max: 2.0, step: 0.01, label: 'Index of refraction' },
    uLens: { type: 'float', value: 0.45, min: 0, max: 1.2, step: 0.01, label: 'Extra lensing' },
    uSwirl: { type: 'float', value: 0.08, min: 0, max: 0.5, step: 0.005, label: 'Inner swirl (rad/s)' },
    uGlow: { type: 'float', value: 1.3, min: 0.2, max: 3, step: 0.05, label: 'Inner glow' },
  },
  env: {
    code: ENV,
    // galaxy: inner regions orbit faster than outer ones, winding everything into spiral arms
    feedback: /* glsl */ `
vec3 envFeedback(vec3 d) {
  vec3 ax = normalize(vec3(0.3, 1.0, 0.2));
  float r = length(cross(d, ax));
  float ang = uDelta * (0.15 + 1.1 * (1.0 - r) * (1.0 - r));
  vec3 c = prevEnv(rotAx(d, ax, -ang));
  return mix(c, sourceEnv(d), 1.0 - exp(-uDelta * 0.2));
}
`,
  },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uTint;
uniform float uIor;
uniform float uLens;
uniform float uSwirl;
uniform float uGlow;

// inside: twists (more at the poles) and turns; outside: just turns slowly
vec3 innerMap(vec3 d) {
  return rotAx(d, vec3(0.0, 1.0, 0.0), uTime * uSwirl * (1.0 + 1.5 * d.y));
}
vec3 outerMap(vec3 d) {
  return rotAx(d, vec3(0.0, 1.0, 0.0), uTime * uSwirl * 0.3);
}

// four-spiked star at direction L, seen along direction d
float spikeStar(vec3 d, vec3 L) {
  vec3 t1 = normalize(cross(L, vec3(0.0, 1.0, 0.0) + 1e-4));
  vec3 t2 = cross(L, t1);
  float a = dot(d, t1), b = dot(d, t2);
  float front = step(0.0, dot(d, L));
  float core = exp(-length(vec2(a, b)) * 40.0);
  float spikes = exp(-abs(a) * 220.0) * exp(-abs(b) * 9.0) + exp(-abs(b) * 220.0) * exp(-abs(a) * 9.0);
  return front * (core * 1.5 + spikes * 0.8);
}

void main() {
  NPR s = nprSetup();
  vec3 I = -s.V;
  vec3 T = refract(I, s.N, 1.0 / uIor);
  if (dot(T, T) < 1e-3) T = reflect(I, s.N);
  // extra lensing: bend further away from the surface normal, as if through a thicker body
  vec3 T2 = normalize(T - s.N * uLens + vObjPos * 0.12);
  vec3 inside = envLookup(innerMap(T2)) * uGlow;
  float thick = 0.35 + 0.65 * s.ndv;
  inside *= mix(vec3(1.0), uTint * 1.4, thick * 0.6);

  vec3 R = reflect(I, s.N);
  vec3 refl = envLookup(outerMap(R));
  float F = 0.06 + 0.94 * pow(1.0 - s.ndv, 4.0);
  vec3 col = mix(inside, refl, F);

  // the light: seen through the glass when it's behind, mirrored when it's in front
  col += uLightColor * (spikeStar(T2, s.L) * (1.0 - F) + spikeStar(R, s.L) * F * 1.5);
  // nebula-coloured rim light
  col += uNebB * pow(1.0 - s.ndv, 3.0) * 0.25;

  col = col / (1.0 + 0.3 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
