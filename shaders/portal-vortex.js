import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a candy-striped world of warped latitude ribbons. The surface pass winds it into a whirlpool.
const ENV = /* glsl */ `
uniform vec3 uBandA;
uniform vec3 uBandB;
uniform vec3 uBandC;

vec3 rotAx(vec3 v, vec3 a, float ang) {
  float c = cos(ang), s = sin(ang);
  return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c);
}

vec3 proceduralEnv(vec3 d) {
  float a = atan(d.z, d.x);
  float w = fbm(d * 2.0 + uTime * 0.03);
  float v = d.y * 9.0 + sin(a * 5.0 + w * 4.0) * 0.8 * smoothstep(0.0, 0.4, length(d.xz)) + w * 3.0;   // no azimuth wiggle at the poles
  float i = floor(v);
  float f = v - i;
  float k = mod(i, 3.0);
  vec3 c = k < 0.5 ? uBandA : (k < 1.5 ? uBandB : uBandC);
  c *= 0.7 + 0.4 * f;
  return mix(c, vec3(1.0), smoothstep(0.05, 0.0, f) * 0.5);
}
`;

export default {
  id: 'portal-vortex',
  name: 'Portal Vortex',
  family: 'Animated cube maps',
  tagline: 'Objects as windows into a whirlpool world whose eye leans towards the light',
  concepts: ['seeing through the object into a cube map (view-direction lookup)', 'whirlpool twist + zoom-out of the lookup, faster near the eye', 'log-spaced tunnel rings sliding inward', 'lens warp at the rim via refraction', 'bright eye glow aimed by the scene light', 'fresnel rim reflection + light-side rim glow'],
  perf: 'Light: two env lookups (one fbm each in the own source).',
  background: '#120d1f',
  floor: { uThrough: 0 },
  params: {
    uBandA: { type: 'color', value: '#ff5e7e', label: 'Band A' },
    uBandB: { type: 'color', value: '#ffd166', label: 'Band B' },
    uBandC: { type: 'color', value: '#4cc9f0', label: 'Band C' },
    uTwist: { type: 'float', value: 1.2, min: 0, max: 4, step: 0.05, label: 'Twist' },
    uSpeed: { type: 'float', value: 0.35, min: -2, max: 2, step: 0.01, label: 'Spin (rad/s)' },
    uLean: { type: 'float', value: 0.15, min: 0, max: 1, step: 0.01, label: 'Eye leans to light' },
    uIor: { type: 'float', value: 1.18, min: 1, max: 1.8, step: 0.01, label: 'Rim lens' },
    uThrough: { type: 'float', value: 1, min: 0, max: 1, step: 0.01, label: 'Portal strength' },
    uOutlineColor: { type: 'color', value: '#120d1f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  env: {
    code: ENV,
    // spiral feedback: content winds around the light's direction and flows outward from it
    feedback: /* glsl */ `
vec3 envFeedback(vec3 d) {
  vec3 A = normalize(uLightPos - vec3(0.0, 0.75, 0.0));
  float th = acos(clamp(dot(d, A), -1.0, 1.0));
  vec3 r = rotAx(d, A, -uDelta * (0.4 + 1.2 / (th + 0.3)));
  vec3 p = normalize(mix(r, A, uDelta * 0.2));
  return mix(prevEnv(p), sourceEnv(d), 1.0 - exp(-uDelta * 0.3));
}
`,
  },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform float uTwist;
uniform float uSpeed;
uniform float uLean;
uniform float uIor;
uniform float uThrough;

vec3 vortexMap(vec3 d, vec3 A, out float th) {
  float th0 = acos(clamp(dot(d, A), -1.0, 1.0));
  // zoom out: the whole world is squeezed into the portal, breathing slowly
  float th2 = min(th0 * (2.4 + 0.4 * sin(uTime * 0.25)), 3.1);
  th = th2;
  vec3 side = normalize(d - A * dot(d, A) + 1e-5);
  vec3 z = A * cos(th2) + side * sin(th2);
  return rotAx(z, A, uTwist / (th0 + 0.3) * 0.6 + uTime * uSpeed);
}

void main() {
  NPR s = nprSetup();
  // the whirlpool's eye: the camera's line of sight, leaning towards the light
  vec3 look = normalize(vec3(0.0, 0.75, 0.0) - cameraPosition);
  vec3 sun = normalize(uLightPos - vec3(0.0, 0.75, 0.0));
  vec3 A = normalize(look + sun * uLean);

  vec3 T = refract(-s.V, s.N, 1.0 / uIor);
  if (dot(T, T) < 1e-3) T = -s.V;
  float th;
  vec3 portal = envLookup(vortexMap(normalize(T), A, th));
  // darker walls towards the eye, then a bright light at the end of the tunnel
  portal *= 0.35 + 0.65 * smoothstep(0.1, 1.2, th);
  // tunnel rings sliding towards the eye (any source)
  float rg = fract(log(th + 0.05) * 2.2 + uTime * 0.35);
  float rw = fwidth(rg) * 1.5 + 1e-3;
  float ring = smoothstep(0.0, rw, rg) * smoothstep(0.12 + rw, 0.12, rg);
  portal = mix(portal, portal * 0.35, ring * smoothstep(0.0, 0.3, th));
  portal += uLightColor * vec3(1.0, 0.95, 0.85) * exp(-th * 7.0) * 1.5;

  // the object's own skin: env irradiance, so the floor stays calm
  vec3 sk = envLookupLod(s.N, 6.0);
  vec3 skin = mix(sk, vec3(0.3, 0.2, 0.65) * luma(sk), 0.85) * 0.25 * (0.6 + 0.6 * max(s.ndl, 0.0));
  vec3 col = mix(skin, portal, uThrough);

  // rim: fresnel reflection of the plain env, plus glow on the light side
  float rim = pow(1.0 - s.ndv, 3.0);
  vec3 refl = envLookup(reflect(-s.V, s.N));
  col = mix(col, refl, rim * 0.6 * uThrough);
  col += uBandB * pow(1.0 - s.ndv, 2.0) * smoothstep(-0.2, 0.6, s.ndl) * 0.5 * uThrough;

  col = col / (1.0 + 0.2 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
