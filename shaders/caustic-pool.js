import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'caustic-pool',
  name: 'Caustic Pool',
  family: 'Light & optics',
  tagline: 'Underwater: sunlit caustic networks drifting down through aqua depth and god-ray shafts',
  concepts: ['world-space caustic projection from above', 'depth-based colour absorption', 'god-ray shafts', 'aqua distance fog', 'hemisphere light'],
  perf: 'Light: two 4-step trig loops, two noise.',
  background: '#0a4f64',
  floor: { uSand: '#9c9172', uBright: 1.1 },
  params: {
    uSand: { type: 'color', value: '#e3d6b4', label: 'Surface colour' },
    uAqua: { type: 'color', value: '#16b3c4', label: 'Water tint' },
    uDeep: { type: 'color', value: '#04304a', label: 'Deep tone' },
    uSurface: { type: 'float', value: 4.0, min: 1, max: 10, step: 0.1, label: 'Water surface height' },
    uScale: { type: 'float', value: 0.45, min: 0.1, max: 2, step: 0.01, label: 'Caustic scale' },
    uSpeed: { type: 'float', value: 0.7, min: 0, max: 2.5, step: 0.02, label: 'Speed' },
    uBright: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.02, label: 'Caustic brightness' },
    uRays: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.02, label: 'God-ray shafts' },
    uFog: { type: 'float', value: 0.07, min: 0, max: 0.3, step: 0.005, label: 'Water haze' },
    uOutlineColor: { type: 'color', value: '#04304a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSand;
uniform vec3 uAqua;
uniform vec3 uDeep;
uniform float uSurface;
uniform float uScale;
uniform float uSpeed;
uniform float uBright;
uniform float uRays;
uniform float uFog;

// iterative sine-warp caustic web (after the classic tileable water caustic)
float caus(vec2 uv, float t) {
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float t2 = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(t2 - i.x) + sin(t2 + i.y), sin(t2 - i.y) + cos(t2 + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t2) / 0.006), p.y / (cos(i.y + t2) / 0.006)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.5);
}

void main() {
  NPR s = nprSetup();
  vec3 wp = vWorldPos;
  float t = uTime * uSpeed;

  // project straight down; shear a little on walls so streaks don't line up
  vec2 uv = (wp.xz + vec2(wp.y * 0.55, wp.y * 0.35)) * uScale;
  float c1 = caus(uv, t);
  float c2 = caus(uv * 1.73 + 4.7, t * 1.3 + 2.0);
  float web = c1 * 0.9 + c2 * 0.45;
  web = web * (0.9 + 0.8 * web);

  float depth = max(uSurface - wp.y, 0.0);
  vec3 absorb = exp(-depth * vec3(0.30, 0.09, 0.05) * (0.5 + 3.0 * uFog));

  // slow soft shafts of light, wide patches that fade with depth
  float shaft = vnoise(vec3(wp.x * 0.45 + wp.y * 0.12, wp.z * 0.45, t * 0.25));
  shaft = smoothstep(0.25, 0.85, shaft);
  float shaftFade = exp(-depth * 0.12);
  float sun = mix(1.0, 0.25 + 1.6 * shaft, clamp(uRays, 0.0, 1.0)) * (0.55 + 0.45 * shaftFade);

  float up = clamp(s.N.y * 0.6 + 0.4, 0.0, 1.0);          // faces the surface
  float diff = clamp(dot(s.N, normalize(vec3(0.2, 1.0, 0.1))), 0.0, 1.0);

  vec3 hemi = mix(uDeep * 0.5, uAqua * 0.7, up);
  vec3 body = uSand * (hemi * 0.6 + 0.03);
  body *= mix(vec3(1.0), absorb * 1.5 + 0.1, 0.65);

  vec3 caustic = vec3(0.75, 1.0, 0.95) * web * uBright * sun * (0.1 + 0.9 * diff) * 1.5;
  vec3 col = body + caustic * mix(vec3(1.0), absorb + 0.15, 0.5) * uSand * 0.9;

  // a little of the point light as a warm shaft hit
  col += uAqua * 0.35 * max(s.ndl, 0.0) * uLightColor * 0.5;
  col += vec3(0.7, 1.0, 0.95) * pow(s.ndh, 80.0) * 0.4;

  // aqua haze
  float dist = length(cameraPosition - wp);
  float fog = 1.0 - exp(-dist * uFog);
  vec3 haze = mix(uDeep, uAqua, 0.35 + 0.4 * shaft * uRays) * 0.9;
  col = mix(col, haze * 0.7, fog * 0.8);

  col = col / (1.0 + 0.2 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
