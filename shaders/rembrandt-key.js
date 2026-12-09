import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'rembrandt-key',
  name: 'Rembrandt Key',
  family: 'Cinematic lighting',
  tagline: 'Studio portrait lighting: one big soft key high to the side, a small pool of light on the shadow side, falling off into a near-black backdrop',
  concepts: ['soft area key with adjustable terminator', 'inverse-square falloff into the backdrop', 'warm subsurface terminator', 'shadow-side light pool (the Rembrandt triangle)', 'reflector fill', 'hair light from behind', 'GGX sheen', 'filmic shoulder'],
  perf: 'Light: one fbm, one GGX lobe.',
  background: '#080706',
  floor: { uSurface: '#3d3935', uRough: 0.85, uPool: 0.0, uHair: 0.0 },
  params: {
    uKey: { type: 'color', value: '#fff0dc', label: 'Key colour' },
    uSurface: { type: 'color', value: '#aaa59d', label: 'Surface colour' },
    uShadow: { type: 'color', value: '#080706', label: 'Shadow & backdrop' },
    uSoft: { type: 'float', value: 0.32, min: 0.05, max: 1, step: 0.01, label: 'Key softness' },
    uFill: { type: 'float', value: 0.15, min: 0, max: 1.5, step: 0.01, label: 'Fill strength' },
    uPool: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Shadow-side triangle' },
    uRough: { type: 'float', value: 0.5, min: 0.08, max: 1, step: 0.01, label: 'Roughness' },
    uHair: { type: 'float', value: 0.45, min: 0, max: 1.5, step: 0.01, label: 'Hair light' },
    uOutlineColor: { type: 'color', value: '#0a0503', label: 'Outline colour' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uKey;
uniform vec3 uSurface;
uniform vec3 uShadow;
uniform float uSoft;
uniform float uFill;
uniform float uPool;
uniform float uRough;
uniform float uHair;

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
  float tex = fbm(vObjPos * 4.0);
  vec3 alb = uSurface * (0.88 + 0.24 * tex);

  vec3 D = uLightPos - vWorldPos;
  float att = 26.0 / (dot(D, D) + 4.0);
  vec3 keyC = uKey * uLightColor;

  // key: a large soft source, so the terminator is a long gradient
  float k = smoothstep(-0.45 * uSoft, 0.25 + uSoft, s.ndl) * (0.55 + 0.45 * clamp(s.ndl, 0.0, 1.0));
  float turn = k * (1.0 - k) * 4.0;
  vec3 light = keyC * k * att * 1.2 * mix(vec3(1.0), vec3(1.0, 0.72, 0.55), turn * 0.3);

  // the triangle: key light that slips past the terminator onto the camera's side of the shadow
  vec3 tv = s.V - s.L * dot(s.V, s.L);
  float tl = length(tv);
  vec3 pd = normalize(-0.2 * s.L + 0.98 * tv / (tl + 1e-3) + vec3(0.0, -0.12, 0.0));
  float pool = smoothstep(0.8, 0.95, dot(N, pd)) * smoothstep(0.05, 0.4, tl);
  light += keyC * pool * uPool * att * 0.7;

  // reflector fill from the far side, low; and the room's own dark warmth
  vec3 fd = normalize(vec3(-s.L.x, 0.15, -s.L.z));
  light += keyC * vec3(1.0, 0.8, 0.62) * (0.5 + 0.5 * dot(N, fd)) * uFill * 0.14 * min(att, 1.2);
  light += uShadow * (1.8 + 0.6 * N.y);

  vec3 col = alb * light;
  col += keyC * specGGX(N, s.V, s.L, uRough, 0.035) * att * 0.55;

  // hair light: high and behind, separates the form from the backdrop
  float hl = pow(1.0 - s.ndv, 2.5) * smoothstep(-0.1, 0.8, N.y + 0.25 * dot(N, fd));
  col += vec3(0.95, 0.95, 1.0) * hl * uHair * 0.6;

  col = filmic(col);
  col = mix(col, uShadow, smoothstep(4.5, 8.8, length(vWorldPos.xz)));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
