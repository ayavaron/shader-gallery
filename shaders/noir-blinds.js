import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'noir-blinds',
  name: 'Noir Blinds',
  family: 'Cinematic lighting',
  tagline: 'Black-and-white film noir: a hard key through venetian blinds lays bars across everything, with deep blacks and smoke in the beams',
  concepts: ['projected light cookie (venetian blinds + window frame)', 'distance-grown penumbra', 'hard key with inverse-square falloff', 'GGX specular', 'back kicker light', 'drifting smoke veil in the beams', 'monochrome filmic curve with crushed blacks'],
  perf: 'Light: two fbm (one animated), one GGX lobe.',
  background: '#040404',
  floor: { uRough: 0.6, uKicker: 0.0 },
  params: {
    uTone: { type: 'color', value: '#ecebe4', label: 'Print tone' },
    uSlats: { type: 'float', value: 14, min: 3, max: 40, step: 1, label: 'Slat count' },
    uGap: { type: 'float', value: 0.5, min: 0.1, max: 0.95, step: 0.01, label: 'Slat opening' },
    uSoft: { type: 'float', value: 0.2, min: 0, max: 1, step: 0.01, label: 'Bar softness' },
    uRough: { type: 'float', value: 0.3, min: 0.08, max: 1, step: 0.01, label: 'Roughness' },
    uFill: { type: 'float', value: 0.4, min: 0, max: 1.5, step: 0.01, label: 'Fill strength' },
    uKicker: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Kicker light' },
    uSmoke: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Smoke glow' },
    uOutlineColor: { type: 'color', value: '#000000', label: 'Outline colour' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uTone;
uniform float uSlats;
uniform float uGap;
uniform float uSoft;
uniform float uRough;
uniform float uFill;
uniform float uKicker;
uniform float uSmoke;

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
// filmic shoulder (ACES fit): highlights roll off instead of clipping
vec3 filmic(vec3 x) {
  return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  NPR s = nprSetup();
  vec3 N = s.N;

  // the window sits at the light, facing the middle of the set
  vec3 ax = normalize(vec3(0.0, 0.7, 0.0) - uLightPos);
  vec3 rt = normalize(cross(ax, vec3(0.0, 1.0, 0.0)));
  vec3 upv = cross(rt, ax);
  vec3 D = vWorldPos - uLightPos;
  float dz = max(dot(D, ax), 0.05);
  vec2 w = vec2(dot(D, rt), dot(D, upv)) / dz;

  // slats: bars across the beam, softer the further the light has travelled
  float v = w.y * uSlats * 0.5;
  float fw = fwidth(v);
  float f = abs(fract(v) - 0.5) * 2.0;
  float pen = uSoft * 0.35 * (0.5 + 0.12 * length(D)) + fw * 1.2 + 0.01;
  float bars = 1.0 - smoothstep(uGap - pen, uGap + pen, f);
  bars = mix(bars, uGap, smoothstep(0.6, 1.6, fw));
  // window frame and a centre mullion
  float fe = 0.05 + uSoft * 0.1;
  float frame = (1.0 - smoothstep(1.0 - fe, 1.0 + fe, abs(w.x))) * (1.0 - smoothstep(0.82 - fe, 0.82 + fe, abs(w.y)));
  frame *= smoothstep(0.02, 0.035 + fe * 0.3, abs(w.x));
  float cookie = frame * (0.03 + 0.97 * bars);

  float tex = fbm(vObjPos * 5.0);
  float alb = 0.5 * (0.8 + 0.4 * tex);
  float att = 24.0 / (dot(D, D) + 2.0);

  // hard key
  float key = smoothstep(0.0, 0.1, s.ndl) * (0.3 + 0.7 * clamp(s.ndl, 0.0, 1.0));
  float lum = alb * key * cookie * att * 1.25;
  lum += specGGX(N, s.V, s.L, uRough, 0.05) * cookie * att * 1.1;

  // fill: barely there, from above
  lum += alb * uFill * (0.012 + 0.03 * (0.5 + 0.5 * N.y));
  // kicker: a hard edge light from behind, opposite the key
  vec3 kd = normalize(vec3(-s.L.x, 0.25, -s.L.z) - s.V * 0.6);
  float kick = smoothstep(0.1, 0.7, dot(N, kd)) * pow(1.0 - s.ndv, 2.0);
  lum += kick * uKicker * 0.5;

  // smoke hanging in the beams lifts the blacks where the light passes
  float smoke = fbm(vWorldPos * 0.7 + vec3(uTime * 0.05, -uTime * 0.035, uTime * 0.02));
  float beam = frame * mix(bars, uGap, 0.55) * min(att, 1.5);
  float back = max(dot(-s.V, s.L), 0.0);
  lum += uSmoke * beam * (0.02 + 0.09 * smoke) * (0.6 + 1.4 * back * back);

  lum = max(lum - 0.004, 0.0);
  lum *= 1.0 - smoothstep(5.0, 8.8, length(vWorldPos.xz));
  vec3 col = filmic(vec3(lum)) * uTone * uLightColor;
  col = max(col, vec3(0.0012));   // = background

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
