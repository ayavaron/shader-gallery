import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a plain noon sky (posterised gradient, soft clouds, pale ground). The day cycle
// is applied on top as a grade + rotation, so it works on any cube-map source.
const ENV = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;

vec3 rotAx(vec3 v, vec3 a, float ang) {
  float c = cos(ang), s = sin(ang);
  return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c);
}

vec3 proceduralEnv(vec3 d) {
  float y = d.y;
  float h = floor(pow(clamp(y, 0.0, 1.0), 0.6) * 4.0) / 3.0;
  vec3 sky = mix(uHorizon, uZenith, min(h, 1.0));
  float c = vnoise(vec3(d.xz / (0.3 + max(y, 0.0)) * 1.2, 1.0)) * 0.65 + vnoise(vec3(d * 6.0)) * 0.35;
  sky = mix(sky, mix(uHorizon, vec3(1.0), 0.6), smoothstep(0.55, 0.62, c) * smoothstep(0.02, 0.2, y) * 0.8);
  vec3 ground = mix(uGround, uGround * 0.6, smoothstep(0.0, 0.5, -y));
  return mix(ground, sky, smoothstep(-0.01, 0.01, y));
}
`;

export default {
  id: 'dawn-ceramic',
  name: 'Dawn Ceramic',
  family: 'Animated cube maps',
  tagline: 'Pastel glazed ceramic lit only by a sky that turns from dawn to noon to dusk to starry night',
  concepts: ['four-key day cycle as a cube-map grade (dawn, noon, dusk, night)', 'sky rotation tied to the hour', 'irradiance from five blurred env lookups', 'cel sun or moon bands at the scene light', 'glaze fresnel reflection', 'night stars in the reflection'],
  perf: 'Moderate: six env lookups (cheap sky: two value-noise each).',
  background: '#26222f',
  floor: { uGloss: 0.25, uGlaze: '#5f6385', uAmbient: 0.55 },
  params: {
    uGlaze: { type: 'color', value: '#f2d4da', label: 'Glaze' },
    uZenith: { type: 'color', value: '#4f8fe0', label: 'Sky' },
    uHorizon: { type: 'color', value: '#fde6cc', label: 'Horizon' },
    uGround: { type: 'color', value: '#9cc27a', label: 'Ground' },
    uDayLen: { type: 'float', value: 60, min: 10, max: 300, step: 1, label: 'Day length (s)' },
    uHour: { type: 'float', value: 0.14, min: 0, max: 1, step: 0.005, label: 'Start hour (0 dawn, .25 noon, .5 dusk, .75 night)' },
    uAmbient: { type: 'float', value: 0.65, min: 0, max: 2, step: 0.01, label: 'Sky light' },
    uGloss: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Glaze gloss' },
    uOutlineColor: { type: 'color', value: '#4c3d57', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  env: {
    code: ENV,
    // watercolour bleed: the sky slowly diffuses into soft washes while turning with the day
    feedback: /* glsl */ `
vec3 envFeedback(vec3 d) {
  vec3 ax = normalize(vec3(0.0, 1.0, 0.4));
  vec3 a = prevEnvLod(rotAx(d, ax, 0.02), 1.0);
  vec3 b = prevEnvLod(rotAx(d, ax, -0.02 + uDelta * 0.1), 1.0);
  vec3 c = mix(a, b, 0.5);
  return mix(c, sourceEnv(d), 1.0 - exp(-uDelta * 0.6));
}
`,
  },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uGlaze;
uniform float uDayLen;
uniform float uHour;
uniform float uAmbient;
uniform float uGloss;

// grade (multiply), lift (add) and sun colour for dawn, noon, dusk, night
const vec3 GRADE[4] = vec3[4](vec3(1.0, 0.55, 0.55), vec3(1.0), vec3(0.95, 0.45, 0.4), vec3(0.08, 0.11, 0.28));
const vec3 LIFT[4]  = vec3[4](vec3(0.05, 0.01, 0.04), vec3(0.0), vec3(0.06, 0.0, 0.08), vec3(0.0, 0.0, 0.015));
const vec3 SUN[4]   = vec3[4](vec3(1.0, 0.55, 0.35), vec3(1.0, 0.95, 0.85), vec3(1.0, 0.4, 0.2), vec3(0.35, 0.45, 0.8));

vec3 gGrade, gLift, gSun; float gNight; float gPhase;

void dayState() {
  gPhase = fract(uTime / uDayLen + uHour);
  float x = gPhase * 4.0;
  int i0 = int(floor(x));
  int i1 = (i0 + 1) % 4;
  float f = smoothstep(0.25, 0.75, fract(x));
  gGrade = mix(GRADE[i0], GRADE[i1], f);
  gLift = mix(LIFT[i0], LIFT[i1], f);
  gSun = mix(SUN[i0], SUN[i1], f);
  gNight = mix(i0 == 3 ? 1.0 : 0.0, i1 == 3 ? 1.0 : 0.0, f);
}

// the sky turns once per day about a tilted axis
vec3 dayMap(vec3 d) { return rotAx(d, normalize(vec3(0.0, 1.0, 0.4)), gPhase * 6.2832); }
vec3 skyAt(vec3 d, float lod) { return envLookupLod(dayMap(d), lod) * gGrade + gLift; }

void main() {
  NPR s = nprSetup();
  dayState();

  // irradiance: five blurred lookups around the normal
  vec3 t1 = normalize(cross(s.N, vec3(0.31, 0.93, 0.17)));
  vec3 t2 = cross(s.N, t1);
  vec3 irr = skyAt(s.N, 6.0) * 3.0;
  irr += skyAt(normalize(s.N + t1 * 0.8), 6.0) + skyAt(normalize(s.N - t1 * 0.8), 6.0);
  irr += skyAt(normalize(s.N + t2 * 0.8), 6.0) + skyAt(normalize(s.N - t2 * 0.8), 6.0);
  irr /= 7.0;
  // stylise: richer sky colour, stepped like a glaze pooling in bands
  float il = luma(irr);
  irr = max(mix(vec3(il), irr, 1.7), 0.0);
  irr *= mix(1.0, (floor(il * 5.0) + 0.6) / 5.0 / max(il, 1e-3), 0.6);

  // sun by day, moon by night, in two cel bands
  float band = smoothstep(-0.02, 0.04, s.ndl) * 0.4 + smoothstep(0.5, 0.56, s.ndl) * 0.25;
  vec3 sunLight = gSun * uLightColor * band * mix(1.0, 0.35, gNight);
  vec3 diffuse = uGlaze * (irr * uAmbient + sunLight);

  vec3 R = reflect(-s.V, s.N);
  vec3 refl = skyAt(R, 1.0);
  // stars in the night glaze
  vec3 sp = dayMap(R) * 40.0;
  vec3 ci = floor(sp);
  float st = step(0.9, hash13(ci)) * smoothstep(0.12, 0.0, length(sp - ci - 0.5));
  refl += vec3(0.9, 0.95, 1.0) * st * gNight * 1.5;
  // sun or moon disc
  float sd = dot(R, s.L);
  float aa = fwidth(sd) + 1e-5;
  refl += gSun * uLightColor * (smoothstep(0.996 - aa, 0.996 + aa, sd) * 1.3 + pow(max(sd, 0.0), 60.0) * 0.4);

  float F = (0.12 + 0.88 * pow(1.0 - s.ndv, 3.0)) * uGloss;
  vec3 col = mix(diffuse, refl, F) + refl * 0.08 * uGloss;
  col = col / (1.0 + 0.2 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
