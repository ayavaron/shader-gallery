import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'neon-rain-night',
  name: 'Neon Rain Night',
  family: 'Cinematic lighting',
  tagline: 'Wet night street: magenta and cyan neon from either side, long reflections in the puddles, sodium orange glowing far off',
  concepts: ['two coloured practicals (key + mirrored second sign)', 'puddle mask with wet/dry roughness', 'anisotropic wet-street reflection streaks', 'rain ripples and running beads', 'GGX specular', 'sodium horizon environment reflection', 'night ambient fill'],
  perf: 'Moderate: one fbm, three value-noise, two GGX lobes.',
  background: '#06070d',
  floor: { uSurface: '#22262f', uRough: 0.6, uWet: 1.0 },
  params: {
    uNeonA: { type: 'color', value: '#ff2d8e', label: 'Key neon' },
    uNeonB: { type: 'color', value: '#1fd0ff', label: 'Second neon' },
    uSodium: { type: 'color', value: '#ff8a2b', label: 'Distant sodium' },
    uSurface: { type: 'color', value: '#6b7080', label: 'Surface colour' },
    uRough: { type: 'float', value: 0.28, min: 0.06, max: 1, step: 0.01, label: 'Dry roughness' },
    uFill: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Night fill strength' },
    uWet: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Wetness' },
    uRain: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Rain' },
    uOutlineColor: { type: 'color', value: '#000000', label: 'Outline colour' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uNeonA;
uniform vec3 uNeonB;
uniform vec3 uSodium;
uniform vec3 uSurface;
uniform float uRough;
uniform float uFill;
uniform float uWet;
uniform float uRain;

const float PI = 3.14159265;
// GGX lobe * N.L with Schlick Fresnel; clamped so glints never run away
float specGGX(vec3 N, vec3 V, vec3 L, float rough, float f0) {
  vec3 H = normalize(L + V);
  float ndl = max(dot(N, L), 0.0), ndv = max(dot(N, V), 0.0) + 1e-3;
  float ndh = max(dot(N, H), 0.0), vdh = max(dot(V, H), 0.0);
  float a = max(rough * rough, 0.02), a2 = a * a;
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * d * d);
  float k = a * 0.5;
  float G = 0.25 / ((ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k));
  float F = f0 + (1.0 - f0) * pow(1.0 - vdh, 5.0);
  return min(D * G * F * ndl, 6.0);
}
// wrapped diffuse: w = 0 is Lambert, larger = bigger, softer source
float wrapDiff(float ndl, float w) {
  float x = clamp((ndl + w) / (1.0 + w), 0.0, 1.0);
  return x * mix(1.0, x, 0.5);
}
// filmic shoulder (ACES fit): highlights roll off instead of clipping
vec3 filmic(vec3 x) {
  return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// long reflection toward the viewer: tight in azimuth, loose in elevation
float streak(vec3 R, vec3 Ld) {
  float az = max(dot(normalize(R.xz + 1e-5), normalize(Ld.xz + 1e-5)), 0.0);
  float el = R.y - Ld.y;
  return pow(az, 1400.0) * exp(-el * el * 2.5);
}

vec3 neon(vec3 Lp, vec3 lc, vec3 P, vec3 N, vec3 Nw, vec3 V, vec3 alb, float rough, float wetUp, float wet) {
  vec3 D = Lp - P;
  float d2 = dot(D, D);
  vec3 L = D / sqrt(d2);
  float att = 22.0 / (d2 + 3.0);
  vec3 c = alb * wrapDiff(dot(N, L), 0.3) * att;
  c += specGGX(Nw, V, L, rough, 0.04) * att * 0.6;
  vec3 R = reflect(-V, Nw);
  c += pow(max(dot(R, L), 0.0), 40.0) * wet * 0.2;   // the sign's soft glow in the water film
  c += streak(R, L) * wetUp * (10.0 / (d2 + 8.0)) * 1.6;
  return c * lc;
}

void main() {
  NPR s = nprSetup();
  vec3 P = vWorldPos;
  vec3 N = s.N;
  float upf = smoothstep(0.6, 0.95, N.y);

  // puddles collect on level ground
  float pn = fbm(vec3(P.xz * 0.75, 3.0));
  float pud = upf * smoothstep(0.5, 0.36, pn - (uWet - 0.5) * 0.5) * step(0.001, uWet);
  // rain rings in the puddles
  vec2 g = P.xz * 2.2;
  vec2 gi = floor(g);
  vec3 h = hash33(vec3(gi, 7.0));
  vec2 gf = fract(g) - 0.5 - (h.xy - 0.5) * 0.4;
  float rt = fract(uTime * 0.9 + h.z * 5.0);
  float rr = length(gf);
  float ring = (1.0 - smoothstep(0.0, 0.03, abs(rr - rt * 0.28))) * (1.0 - rt) * (1.0 - rt);
  // beads running down the sides
  float bead = smoothstep(0.6, 0.8, vnoise(vec3(P.x * 11.0, P.y * 1.3 + uTime * 0.7, P.z * 11.0))) * (1.0 - upf) * min(uRain, 1.0);

  // water normal: flat in puddles, ringed by rain; gritty where the asphalt shows
  vec3 grit = vec3(vnoise(P * 26.0), 0.0, vnoise(P * 26.0 + 9.7)) - vec3(0.5, 0.0, 0.5);
  vec3 Nw = normalize(N + grit * 0.1 * upf * (1.0 - pud) + vec3(gf.x, 0.0, gf.y) / (rr + 0.02) * ring * pud * uRain * 0.35);

  float wet = clamp(uWet * (0.35 + 0.65 * pud) + bead * 0.6, 0.0, 1.0);
  float rough = mix(uRough, 0.05, max(pud, bead * 0.7));
  vec3 alb = uSurface * (0.75 + 0.5 * pn) * mix(1.0, 0.45, wet);   // wet surfaces go darker

  // practicals: the key sign, and a second sign across the street
  vec3 LpB = vec3(-uLightPos.x * 1.1, uLightPos.y * 0.55 + 0.3, -uLightPos.z * 0.9);
  float wetUp = upf * uWet * (0.2 + 0.8 * pud);
  vec3 col = neon(uLightPos, uNeonA * uLightColor, P, N, Nw, s.V, alb, rough, wetUp, wet) * 1.5;
  col += neon(LpB, uNeonB, P, N, Nw, s.V, alb, rough, wetUp, wet) * 1.3;

  // the city beyond: sodium glow low on the horizon, seen in every wet reflection
  vec3 R = reflect(-s.V, Nw);
  float hor = exp(-abs(R.y) * 6.0) * (0.3 + 0.7 * smoothstep(-0.4, 1.0, dot(normalize(R.xz + 1e-5), vec2(-0.45, -0.89))));
  vec3 env = uSodium * hor * 0.9 + vec3(0.012, 0.02, 0.05);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(Nw, s.V), 0.0), 5.0);
  col += env * fres * mix(0.25, 1.0, wet) * (1.0 - rough * 0.8);

  // night fill: cold sky from above, sodium spill from the side
  col += alb * uFill * (vec3(0.02, 0.035, 0.08) * (0.5 + 0.5 * N.y) + uSodium * 0.03 * (1.0 - abs(N.y)));

  col = filmic(col);
  float edge = smoothstep(4.5, 8.8, length(P.xz));
  col = mix(col, vec3(0.0018, 0.0021, 0.0040), edge);   // = background

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
