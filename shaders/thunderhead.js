import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a rolling storm deck with lightning that strikes from a new direction each time.
const ENV = /* glsl */ `
uniform vec3 uSky;
uniform vec3 uCloudRim;
uniform vec3 uBolt;
uniform float uFlashEvery;

// strength of the current strike (double flicker, fast decay) and the direction it came from
float flashAt(out vec3 fd) {
  float tt = uTime - 1.3;   // phase: at t = 1.7 the last strike has just died away
  float id = floor(tt / uFlashEvery);
  float ph = tt - id * uFlashEvery;
  vec3 h = hash33(vec3(id, 3.7, 1.3));
  float az = h.x * 6.2832;
  float el = 0.12 + 0.3 * h.y;
  fd = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
  return (exp(-ph * 9.0) + 0.7 * exp(-abs(ph - 0.18) * 30.0)) * (0.6 + 0.4 * h.z);
}

vec3 proceduralEnv(vec3 d) {
  vec3 fd;
  float fl = flashAt(fd);
  float y = d.y;
  vec2 cp = d.xz / (0.3 + abs(y));   // below the horizon: the deck mirrored in dark water
  float c = fbm(vec3(cp * 0.8 + vec2(uTime * 0.04, 0.0), uTime * 0.03));
  float shade = smoothstep(0.32, 0.68, c);
  shade = mix(shade, floor(shade * 3.0 + 0.5) / 3.0, 0.75);   // posterised billows
  vec3 col = mix(uSky * 0.18, mix(uSky * 1.3, uCloudRim, 0.25), shade * shade);
  col += uCloudRim * smoothstep(0.06, 0.0, abs(c - 0.56)) * 0.45 * smoothstep(-0.05, 0.2, y);
  col += uCloudRim * exp(-abs(y) * 14.0) * 0.3;                     // pale band at the horizon
  col *= mix(0.4, 1.0, smoothstep(-0.02, 0.02, y));                // darker water
  // strike lights the clouds around it
  float toward = max(dot(d, fd), 0.0);
  col += uBolt * fl * pow(toward, 4.0) * (0.4 + shade) * 1.3;
  // the bolt: a jagged line from the deck down to the horizon, in a frame around the strike
  vec3 t1 = normalize(cross(fd, vec3(0.0, 1.0, 0.0)));
  vec3 t2 = cross(t1, fd);
  float lx = dot(d, t1), ly = dot(d, t2);
  float jag = (vnoise(vec3(ly * 7.0, fd.x * 13.0, fd.z * 7.0)) - 0.5) * 0.3
            + (vnoise(vec3(ly * 24.0, fd.z * 5.0, 2.0)) - 0.5) * 0.09;
  float dist = abs(lx - jag);
  float span = smoothstep(0.35, 0.3, ly) * smoothstep(-fd.y - 0.02, -fd.y + 0.02, ly) * step(0.0, dot(d, fd));
  float vis = smoothstep(0.05, 0.25, fl);
  col += uBolt * (smoothstep(0.03, 0.015, dist) * 3.0 + exp(-dist * 25.0) * 0.7) * span * vis;
  return col;
}
`;

export default {
  id: 'thunderhead',
  name: 'Thunderhead',
  family: 'Animated cube maps',
  tagline: 'Wet storm-glazed ceramic under churning clouds, lit in hard cel bands by each lightning strike',
  concepts: ['churning storm cube map (noise-warped lookup)', 'timed lightning strikes as a moving directional light', 'cel-banded flash lighting', 'wet fresnel reflection', 'moon glow at the scene light', 'screen-space rain'],
  perf: 'Moderate: one fbm + three value-noise for the warp, one env lookup.',
  background: '#0e1120',
  floor: { uWet: 0.55, uRain: 0.25, uBody: '#2a3550' },
  params: {
    uSky: { type: 'color', value: '#45558f', label: 'Storm sky' },
    uCloudRim: { type: 'color', value: '#9fd6ff', label: 'Cloud rims' },
    uBolt: { type: 'color', value: '#e9dcff', label: 'Lightning' },
    uBody: { type: 'color', value: '#36507e', label: 'Glaze' },
    uFlashEvery: { type: 'float', value: 7, min: 2, max: 20, step: 0.5, label: 'Strike every (s)' },
    uChurn: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Churn' },
    uWet: { type: 'float', value: 0.9, min: 0, max: 1.5, step: 0.01, label: 'Wetness' },
    uMoon: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Moonlight' },
    uRain: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Rain' },
  },
  env: {
    code: ENV,
    // rain on glass: each column slides down at its own speed, strikes flare and fade
    feedback: /* glsl */ `
vec3 envFeedback(vec3 d) {
  float speed = 0.25 + 0.5 * vnoise(vec3(d.xz * 30.0, 0.0));
  vec3 c = prevEnv(normalize(d + vec3(0.0, speed * uDelta, 0.0)));
  c = mix(c, sourceEnv(d), 1.0 - exp(-uDelta * 0.7));
  vec3 fd;
  float fl = flashAt(fd);
  c += uBolt * fl * pow(max(dot(d, fd), 0.0), 8.0) * uDelta * 3.0;
  return c;
}
`,
  },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uBody;
uniform float uChurn;
uniform float uWet;
uniform float uMoon;
uniform float uRain;

// churn: the lookup is pushed around by slow turbulence, and the whole sky drifts
vec3 stormMap(vec3 d) {
  float t = uTime * 0.12;
  vec3 w = vec3(vnoise(d * 2.0 + vec3(t, 0.0, 0.0)), vnoise(d * 2.0 + vec3(5.0, t, 0.0)), vnoise(d * 2.0 + vec3(0.0, 9.0, t))) - 0.5;
  d = normalize(d + w * 0.25 * uChurn);
  float a = uTime * 0.02;
  return vec3(cos(a) * d.x - sin(a) * d.z, d.y, sin(a) * d.x + cos(a) * d.z);
}

void main() {
  NPR s = nprSetup();
  vec3 fd;
  float fl = flashAt(fd);
  vec3 R = reflect(-s.V, s.N);
  vec3 refl = envLookup(stormMap(R));

  vec3 irr = uEnvMapMode < 0.5 ? mix(uSky * 0.06, uSky * 0.45, s.N.y * 0.5 + 0.5)
                               : envLookupLod(s.N, 6.0) * 0.5;
  // moonlight from the scene light, in two cel steps
  float key = smoothstep(0.0, 0.06, s.ndl) * 0.55 + smoothstep(0.5, 0.56, s.ndl) * 0.45;
  // lightning lights the side facing the strike in one hard band
  float fdl = dot(s.N, fd);
  float flash = smoothstep(0.05, 0.12, fdl) * fl;
  // the whole sky flashes too, so a strike reads even when it comes from behind the objects
  vec3 light = irr + uLightColor * key * uMoon * vec3(0.75, 0.85, 1.0) + uBolt * (flash * 3.0 + fl * 0.45);
  // the strike bleaches the lit side towards the bolt colour
  vec3 body = mix(uBody * light, uBolt, min(1.0, flash * 0.65));

  float F = 0.35 + 0.65 * pow(1.0 - s.ndv, 3.0);
  vec3 col = body + refl * F * uWet;
  // the moon itself in the reflection: disc and soft glow through cloud
  float md = dot(R, s.L);
  float aa = fwidth(md) + 1e-5;
  col += uLightColor * (smoothstep(0.996 - aa, 0.996 + aa, md) * 0.9 + pow(max(md, 0.0), 30.0) * 0.2) * uMoon * uWet;

  // rain: slanted streaks falling in screen space
  vec2 px = screenPx();
  vec2 r = vec2(px.x + px.y * 0.22, px.y + uTime * 520.0);
  vec2 cell = floor(r / vec2(7.0, 70.0));
  float h = hash13(vec3(cell, 4.0));
  vec2 f = fract(r / vec2(7.0, 70.0));
  float streak = step(0.9, h) * smoothstep(0.18, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.1, f.y) * smoothstep(0.5, 0.35, f.y);
  col += uCloudRim * streak * uRain * 0.35;

  col = col / (1.0 + 0.25 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
