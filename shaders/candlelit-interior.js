import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'candlelit-interior',
  name: 'Candlelit Interior',
  family: 'Cinematic lighting',
  tagline: 'A room lit only by candles: four flickering flames, steep amber falloff, soft shadows that sink into brown-black',
  concepts: ['four point practicals (key + three low candles)', 'per-flame flicker', 'steep inverse-square falloff', 'colour that reddens with distance', 'wrapped soft diffuse', 'GGX specular per flame', 'warm floor bounce fill', 'wood grain and plank seams'],
  perf: 'Moderate: four lights with GGX, eight time-noise lookups, one value-noise.',
  background: '#0a0503',
  floor: { uSurface: '#6e5a48', uRough: 0.45, uGrain: 0.9 },
  params: {
    uFlame: { type: 'color', value: '#ffb869', label: 'Flame colour' },
    uSurface: { type: 'color', value: '#b9a893', label: 'Surface colour' },
    uShadow: { type: 'color', value: '#0a0503', label: 'Shadow & room' },
    uFalloff: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Falloff' },
    uFlicker: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Flicker' },
    uFill: { type: 'float', value: 0.4, min: 0, max: 1.5, step: 0.01, label: 'Bounce fill strength' },
    uRough: { type: 'float', value: 0.4, min: 0.08, max: 1, step: 0.01, label: 'Roughness' },
    uGrain: { type: 'float', value: 0.2, min: 0, max: 1, step: 0.01, label: 'Wood grain' },
    uOutlineColor: { type: 'color', value: '#050201', label: 'Outline colour' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uFlame;
uniform vec3 uSurface;
uniform vec3 uShadow;
uniform float uFalloff;
uniform float uFlicker;
uniform float uFill;
uniform float uRough;
uniform float uGrain;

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

vec3 candle(vec3 Lp, float power, float seed, vec3 P, vec3 N, vec3 V, vec3 alb, float rough) {
  // each flame gutters on its own: a slow sway plus a quick tremble
  float fl = 1.0 + uFlicker * ((vnoise(vec3(uTime * 2.6, seed, 0.5)) - 0.5) * 0.8 + (vnoise(vec3(uTime * 9.0, seed, 4.5)) - 0.5) * 0.3);
  vec3 D = Lp - P;
  float d2 = dot(D, D);
  vec3 L = D / sqrt(d2);
  float att = power * fl / (d2 * uFalloff + 0.4);
  // the further the light travels, the redder it reads
  vec3 lc = uFlame * mix(vec3(1.0, 0.68, 0.42), vec3(1.0, 0.95, 0.8), clamp(att, 0.0, 1.0));
  return lc * att * (alb * wrapDiff(dot(N, L), 0.35) + specGGX(N, V, L, rough, 0.045) * 0.5);
}

void main() {
  NPR s = nprSetup();
  vec3 P = vWorldPos;
  vec3 N = s.N;

  // wood: fine grain along the boards, with dark seams when the grain is strong
  float board = vObjPos.y * 1.4;
  float bid = floor(board);
  float grain = vnoise(vec3(vObjPos.x * 1.3 + bid * 7.3, vObjPos.y * 42.0, vObjPos.z * 1.3 + bid));
  float bw = fwidth(board);
  float seam = (1.0 - smoothstep(0.0, 0.015 + bw * 1.5, 0.5 - abs(fract(board) - 0.5))) * uGrain * uGrain;
  vec3 alb = uSurface * (1.0 - uGrain * 0.55 * grain) * (0.9 + 0.2 * hash13(vec3(bid, 3.0, 1.0)) * uGrain) * (1.0 - seam * 0.7);
  float rough = clamp(uRough + (grain - 0.5) * 0.3 * uGrain, 0.06, 1.0);

  // the key flame, and three more candles set low around the room
  vec2 q = uLightPos.xz;
  vec3 c1 = vec3(q.x * -0.32 - q.y * 0.71, 0.55, q.x * 0.71 + q.y * -0.32);
  vec3 c2 = vec3(q.x * -0.89 + q.y * 0.33, 0.9, q.x * -0.33 + q.y * -0.89);
  vec3 c3 = vec3(q.x * 0.11 + q.y * 0.59, 0.4, q.x * -0.59 + q.y * 0.11);
  vec3 col = candle(uLightPos, 8.0, 1.3, P, N, s.V, alb, rough) * uLightColor;
  col += candle(c1, 3.2, 8.1, P, N, s.V, alb, rough);
  col += candle(c2, 4.2, 15.7, P, N, s.V, alb, rough);
  col += candle(c3, 2.6, 23.9, P, N, s.V, alb, rough);

  // fill: candlelight bounced up off the floor, and the room's own darkness
  col += alb * uFlame * vec3(1.0, 0.6, 0.35) * (0.5 - 0.5 * N.y) * uFill * 0.07;
  col += alb * uShadow * 2.5;

  col = filmic(col);
  col = mix(col, vec3(luma(col)) * vec3(1.06, 0.98, 0.84), 0.18);   // old-stock softness: a little colour given up
  col = mix(col, uShadow, smoothstep(4.5, 8.8, length(P.xz)));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
