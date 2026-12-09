import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'moonlit-blue',
  name: 'Moonlit Blue',
  family: 'Cinematic lighting',
  tagline: 'Day-for-night exterior: a hard blue moon key, silver edges, crushed shadows, and one warm window spilling across the ground',
  concepts: ['hard cool key', 'silver back rim', 'day-for-night grade (desaturate, blue shift in the darks)', 'crushed shadow toe', 'warm window practical with a four-pane cookie', 'GGX specular', 'sky fill', 'night haze'],
  perf: 'Light: one fbm, two GGX lobes.',
  background: '#050a18',
  floor: { uSurface: '#585c56', uRough: 0.8, uRim: 0.15 },
  params: {
    uMoon: { type: 'color', value: '#a9c2ff', label: 'Moon colour' },
    uSurface: { type: 'color', value: '#a39d94', label: 'Surface colour' },
    uShadow: { type: 'color', value: '#050a18', label: 'Shadow & night sky' },
    uRough: { type: 'float', value: 0.38, min: 0.08, max: 1, step: 0.01, label: 'Roughness' },
    uFill: { type: 'float', value: 0.4, min: 0, max: 1.5, step: 0.01, label: 'Sky fill strength' },
    uRim: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Silver rim' },
    uCrush: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Shadow crush' },
    uWindow: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Warm window' },
    uOutlineColor: { type: 'color', value: '#02040a', label: 'Outline colour' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uMoon;
uniform vec3 uSurface;
uniform vec3 uShadow;
uniform float uRough;
uniform float uFill;
uniform float uRim;
uniform float uCrush;
uniform float uWindow;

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

void main() {
  NPR s = nprSetup();
  vec3 P = vWorldPos;
  vec3 N = s.N;
  float tex = fbm(vObjPos * 5.0);
  vec3 alb = uSurface * (0.88 + 0.24 * tex);
  vec3 moon = uMoon * uLightColor;

  // key: the moon, hard-edged like the sun it really is
  float k = smoothstep(-0.02, 0.2, s.ndl) * (0.45 + 0.55 * clamp(s.ndl, 0.0, 1.0));
  vec3 col = alb * moon * k * 0.8;
  col += moon * specGGX(N, s.V, s.L, uRough, 0.04) * 0.7;
  // sky fill
  col += alb * moon * (0.5 + 0.5 * N.y) * uFill * 0.09;
  // silver rim where moonlight skims the edge from behind
  float back = max(dot(-s.V, s.L), 0.0);
  float fres = pow(1.0 - s.ndv, 2.5);
  col += vec3(0.8, 0.88, 1.0) * fres * (0.25 + 0.75 * back) * smoothstep(-0.9, 0.0, s.ndl) * uRim * 1.6;

  // day-for-night grade: crush the toe, pull colour out, lean the darks to blue
  float t = 0.03 * uCrush;
  col = col * col / (col + t + 1e-4);
  float l = luma(col);
  col = mix(col, l * vec3(0.5, 0.78, 1.35), 0.55);

  // practical: a lit window off to one side, its four panes thrown across the set
  vec3 Wp = vec3(-4.5, 2.2, 0.5);
  vec3 ax = normalize(vec3(0.75, -0.55, 0.37));
  vec3 rt = normalize(cross(ax, vec3(0.0, 1.0, 0.0)));
  vec3 upv = cross(rt, ax);
  vec3 D = P - Wp;
  float dz = max(dot(D, ax), 0.02);
  vec2 w = vec2(dot(D, rt), dot(D, upv)) / dz;
  float e = 0.015 + 0.006 * length(D);
  float pane = (1.0 - smoothstep(0.42 - e, 0.42 + e, abs(w.x))) * (1.0 - smoothstep(0.34 - e, 0.34 + e, abs(w.y)));
  pane *= smoothstep(0.03, 0.03 + e, abs(w.x)) * smoothstep(0.03, 0.03 + e, abs(w.y)) * step(0.0, dot(D, ax));
  vec3 Lw = -normalize(D);
  float wa = 20.0 / (dot(D, D) + 1.5);
  vec3 warm = vec3(1.0, 0.56, 0.2) * uWindow * wa;
  col += warm * (pane * (alb * wrapDiff(dot(N, Lw), 0.2) * 1.3 + specGGX(N, s.V, Lw, uRough, 0.04) * 0.5)
               + alb * wrapDiff(dot(N, Lw), 0.6) * 0.05);   // a little glow leaks round the frame

  col += alb * uShadow * 1.5;
  col = filmic(col);
  col = mix(col, uShadow, smoothstep(4.5, 8.8, length(P.xz)));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
