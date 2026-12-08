import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: an ink-wash panorama, three mountain ranges fading into paper with drifting mist.
const ENV = /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uMist;

vec3 rotY(vec3 d, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
}

vec3 proceduralEnv(vec3 d) {
  float y = d.y;
  vec2 c = normalize(d.xz + vec2(1e-5));
  vec3 col = mix(uPaper, uPaper * vec3(0.93, 0.92, 0.9), clamp(y, 0.0, 1.0));
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float base = 0.3 - fi * 0.12;
    float amp = 0.45 - fi * 0.08;
    float freq = 2.0 + fi * 1.6;
    float r = base + amp * (fbm(vec3(c * freq, fi * 7.3)) - 0.32);
    float m = smoothstep(0.004, -0.004, y - r);
    // ink wash: darkest at the ridge, bleeding to paper towards the foot
    float wash = smoothstep(r - 0.35, r - 0.01, y);
    vec3 tone = mix(uPaper, uInk, (0.35 + fi * 0.3) * (0.5 + 0.5 * wash));
    col = mix(col, tone, m);
    float mist = vnoise(vec3(c * 5.0 + vec2(uTime * 0.04 * (1.0 + fi), 0.0), fi * 3.1));
    col = mix(col, uMist, exp(-abs(y - (r - 0.1)) * 18.0) * smoothstep(0.35, 0.7, mist) * 0.85);
  }
  // dark still water below, pale ripple strokes, mist hugging the far shore
  float stroke = smoothstep(0.7, 0.9, vnoise(vec3(c * 3.0, y * 50.0))) * smoothstep(0.0, -0.05, y);
  vec3 water = mix(uInk * 0.55, uPaper * 0.75, stroke * 0.6);
  water = mix(water, uMist * 0.9, exp(y * 14.0) * 0.8);
  return mix(water, col, smoothstep(-0.03, -0.02, y));
}
`;

export default {
  id: 'urushi-landscape',
  name: 'Urushi Landscape',
  family: 'Animated cube maps',
  tagline: 'Vermilion lacquer mirroring a slowly panning ink-wash mountain scroll, a vermilion sun and gold flecks',
  concepts: ['ink-wash panorama cube map with drifting mist', 'panning + heat-shimmer warp of the lookup', 'two-layer lacquer (pigment base + clear coat)', 'vermilion sun disc at the scene light', 'gold maki-e flecks glinting with the light'],
  perf: 'Moderate: three fbm + four value-noise in the own source, plus fleck noise.',
  background: '#18110f',
  floor: { uCoat: 0.2, uFleck: 0, uLacquer: '#1c0e0b' },
  params: {
    uPaper: { type: 'color', value: '#f3dfb8', label: 'Paper sky' },
    uInk: { type: 'color', value: '#1e2433', label: 'Ink' },
    uMist: { type: 'color', value: '#f7f2e6', label: 'Mist' },
    uLacquer: { type: 'color', value: '#6e130d', label: 'Lacquer' },
    uSun: { type: 'color', value: '#e8452a', label: 'Sun' },
    uGold: { type: 'color', value: '#e2b453', label: 'Gold' },
    uCoat: { type: 'float', value: 0.85, min: 0, max: 1.2, step: 0.01, label: 'Clear coat' },
    uSpin: { type: 'float', value: 0.025, min: 0, max: 0.3, step: 0.005, label: 'Pan (rad/s)' },
    uFleck: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Gold flecks' },
  },
  env: {
    code: ENV,
    // ink bleed: darks creep outward and downward into the wet paper, the source slowly re-inks
    feedback: /* glsl */ `
vec3 envFeedback(vec3 d) {
  vec3 o = vec3(vnoise(d * 14.0 + uTime * 0.2), vnoise(d * 14.0 + 5.0), vnoise(d * 14.0 + 9.0)) - 0.5;
  vec3 a = prevEnv(normalize(d + o * 0.012));
  vec3 b = prevEnv(normalize(d + vec3(0.0, 0.5 * uDelta, 0.0)));
  vec3 c = mix(a, min(a, b), 0.5);
  return mix(c, sourceEnv(d), 1.0 - exp(-uDelta * 0.6));
}
`,
  },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uLacquer;
uniform vec3 uSun;
uniform vec3 uGold;
uniform float uCoat;
uniform float uSpin;
uniform float uFleck;

// slow pan, with a faint shimmer near the horizon
vec3 scrollMap(vec3 d) {
  d = rotY(d, uTime * uSpin);
  d.y += 0.008 * sin(d.x * 30.0 + uTime * 0.8) * exp(-abs(d.y) * 8.0);
  return normalize(d);
}

void main() {
  NPR s = nprSetup();
  vec3 R = reflect(-s.V, s.N);
  vec3 refl = envLookup(scrollMap(R));

  // vermilion sun: a flat painted disc
  float sd = dot(R, s.L);
  float aa = fwidth(sd) + 1e-5;
  refl = mix(refl, uSun * 1.1, smoothstep(0.95 - aa, 0.95 + aa, sd));

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 base = uLacquer * (0.3 + 0.9 * wrap) * uLightColor;
  float F = 0.18 + 0.82 * pow(1.0 - s.ndv, 3.0);
  vec3 col = mix(base, refl * uCoat, F);
  col += refl * uCoat * 0.12 * (1.0 - F);

  // maki-e: gold dust sprinkled in clouds, each fleck lit by the light
  vec3 fp = vObjPos * 24.0;
  vec3 ci = floor(fp);
  vec3 h = hash33(ci);
  float dist = length(fp - ci - 0.2 - 0.6 * h);
  float cloud = smoothstep(0.5, 0.62, fbm(vObjPos * 1.6 + 3.0));
  float on = step(1.0 - uFleck * 0.6 * cloud, hash13(ci + 2.0));
  float daa = fwidth(dist) + 1e-4;
  float fleck = on * (1.0 - smoothstep(0.2 - daa, 0.2 + daa, dist));
  float glint = 0.35 + 0.65 * max(s.ndl, 0.0) + 2.0 * pow(s.ndh, 30.0) * (0.5 + h.z);
  col = mix(col, uGold * glint * uLightColor, fleck);

  col = col / (1.0 + 0.15 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
