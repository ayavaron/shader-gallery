import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'golden-hour',
  name: 'Golden Hour',
  family: 'Cinematic lighting',
  tagline: 'Magic-hour exterior: a low amber sun raking across the set, blue sky in every shadow, long shadow bands on the ground, haze and flare toward the light',
  concepts: ['low raking key light', 'long-shadow gobo bands and a warm ground pool', 'reddened terminator', 'cool sky hemisphere fill', 'warm ground bounce', 'GGX specular', 'backlit rim flare', 'sun-facing aerial haze', 'filmic shoulder'],
  perf: 'Light: two fbm, one GGX lobe.',
  background: '#cf9a62',
  floor: { uSurface: '#8a8372', uRough: 0.9, uFlare: 0.25 },
  params: {
    uSun: { type: 'color', value: '#ff9c3a', label: 'Sun colour' },
    uSky: { type: 'color', value: '#5a8ae0', label: 'Sky fill colour' },
    uSurface: { type: 'color', value: '#c9c3bc', label: 'Surface colour' },
    uHaze: { type: 'color', value: '#cf9a62', label: 'Haze colour (match background)' },
    uWrap: { type: 'float', value: 0.2, min: 0, max: 1, step: 0.01, label: 'Sun wrap' },
    uFill: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Sky fill strength' },
    uRough: { type: 'float', value: 0.42, min: 0.08, max: 1, step: 0.01, label: 'Roughness' },
    uFlare: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Rim flare & haze' },
    uOutlineColor: { type: 'color', value: '#3a2416', label: 'Outline colour' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uSurface;
uniform vec3 uHaze;
uniform float uWrap;
uniform float uFill;
uniform float uRough;
uniform float uFlare;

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
  vec3 N = s.N;
  vec3 P = vWorldPos;
  float tex = fbm(vObjPos * 5.0);
  vec3 alb = uSurface * (0.88 + 0.24 * tex);
  float rough = clamp(uRough + (tex - 0.47) * 0.25, 0.06, 1.0);

  // key: the sun sits low, so the light handle's height is flattened and the light rakes sideways
  vec3 Ls = normalize(vec3(s.L.x, s.L.y * 0.45 + 0.05, s.L.z));
  float ndl = dot(N, Ls);
  float d = wrapDiff(ndl, uWrap);
  float graze = smoothstep(-uWrap, 0.05, ndl) * (1.0 - smoothstep(0.05, 0.6, ndl));
  vec3 sun = uSun * uLightColor * 3.0;

  // long shadows thrown across the ground by things out of frame: bands stretched along the sun
  vec2 sd = normalize(uLightPos.xz + 1e-5);   // one direction for the whole set, so the bands stay parallel
  vec2 sq = vec2(dot(P.xz, vec2(-sd.y, sd.x)), dot(P.xz, sd));
  float upf = smoothstep(0.5, 0.95, N.y);
  float band = smoothstep(0.3, 0.5, fbm(vec3(sq.x * 0.9, sq.y * 0.1, 2.0)));
  float pool = exp(-dot(sq, sq * vec2(0.03, 0.008)));           // the warm patch the set sits in
  float gobo = mix(1.0, band * (0.45 + 0.55 * pool), upf);

  vec3 key = sun * d * gobo * mix(vec3(1.0), vec3(1.0, 0.45, 0.2), graze * 0.7);

  // fill: blue sky from above, clearest wherever the sun is absent; warm bounce off the ground
  float hemi = 0.5 + 0.5 * N.y;
  float shade = 1.0 - d * gobo;
  vec3 fill = uSky * (0.25 + 0.75 * hemi) * uFill * shade * 0.5;
  vec3 bounce = uSun * vec3(1.0, 0.7, 0.45) * (0.5 - 0.5 * N.y) * 0.2 * uFill;

  vec3 col = alb * (key + fill + bounce);
  col += sun * specGGX(N, s.V, Ls, rough, 0.04) * 0.5 * gobo;

  // rim: the sun-side silhouette glows, and flares when the camera looks toward the sun
  float back = max(dot(-s.V, Ls), 0.0);
  float fres = pow(1.0 - s.ndv, 3.0);
  col += sun * vec3(1.0, 0.8, 0.55) * fres * uFlare * (0.5 * smoothstep(-0.1, 0.6, ndl) + 0.9 * back * smoothstep(-0.95, -0.1, ndl));

  col = filmic(col);

  // aerial haze: thicker with distance and toward the sun, melting the ground into the sky
  float dist = length(cameraPosition - P);
  float edge = smoothstep(4.5, 8.8, length(P.xz));
  float hz = (1.0 - exp(-dist * 0.028 * (0.4 + uFlare))) * (0.2 + 0.8 * back);
  vec3 hazeCol = uHaze + uSun * pow(back, 5.0) * 0.28 * uFlare * (1.0 - edge);
  col = mix(col, hazeCol, clamp(max(hz * 0.45, edge), 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
