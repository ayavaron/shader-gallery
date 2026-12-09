import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cinestill-halation',
  name: 'CineStill Halation',
  family: 'Film & lens',
  tagline: 'Night on tungsten film with no anti-halation layer: wet lacquer mirrors a street of practical lights, and every one of them wears a glowing red halo',
  concepts: ['procedural ring of practical lamps seen by reflection', 'red halation lobe around every lamp and highlight', 'screen-space halo around the projected key light', 'tungsten key with distance falloff against cyan night fill', 'per-object hue', 'lifted green-teal blacks on a soft S-curve', 'coarse screen-space grain at 24 fps'],
  perf: 'Light: three lamp cells (three hashes), one value noise and a hash for the grain.',
  background: '#04070b',
  floor: { uSubject: '#14171c', uPracticals: 0.8, uHalation: 0.5 },
  params: {
    uSubject: { type: 'color', value: '#7c1622', label: 'Lacquer' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hue variety per object' },
    uPracticals: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Practical lights' },
    uHalation: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Halation' },
    uHaloSize: { type: 'float', value: 1.0, min: 0.3, max: 2.5, step: 0.01, label: 'Halo size' },
    uHaloColor: { type: 'color', value: '#ff3410', label: 'Halo colour' },
    uExposure: { type: 'float', value: 0.0, min: -2, max: 2, step: 0.05, label: 'Exposure (stops)' },
    uGrain: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Grain' },
    uOutlineColor: { type: 'color', value: '#0a0a0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uSubject;
uniform float uVariety;
uniform float uPracticals;
uniform float uHalation;
uniform float uHaloSize;
uniform vec3 uHaloColor;
uniform float uExposure;
uniform float uGrain;

vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a), sa = sin(a);
  return max(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0);
}
// film characteristic curve: a logistic in log exposure; mid is the exposure that lands on middle density
vec3 filmCurve(vec3 x, vec3 mid, vec3 gamma) {
  vec3 e = pow(max(x, 1e-5) / mid, gamma);
  return e / (e + 1.0);
}
// grain: a new pattern every film frame, one cloud per colour layer
vec3 filmGrain(vec2 px, float size, float fps) {
  float fr = floor(uTime * fps);
  vec2 g = px / size + fr * vec2(37.7, 91.3);
  vec3 fine = hash33(vec3(floor(g), fr)) - 0.5;
  float clump = vnoise(vec3(g * 0.45, fr * 3.1)) - 0.5;
  return fine * 0.7 + clump * 0.9;
}
// a street of practical lamps, one per slice of the horizon.
// rgb = the lamp itself, a = how much halation it throws around itself
vec4 practicals(vec3 d, float rScale) {
  const float SEG = 6.28318 / 15.0;
  float az = atan(d.z, d.x) / SEG;
  float id0 = floor(az);
  vec4 acc = vec4(0.0);
  for (int i = -1; i <= 1; i++) {
    float id = mod(id0 + float(i), 15.0);                  // wraps, so the ring has no seam
    vec3 h = hash33(vec3(id, 3.0, 7.0));
    float azc = (id0 + float(i) + 0.3 + 0.4 * h.x) * SEG;
    float el = 0.04 + 0.62 * h.y * h.y;
    vec3 c = vec3(cos(azc) * cos(el), sin(el), sin(azc) * cos(el));
    float dist = length(d - c);
    float r0 = 0.024 + 0.026 * h.z;
    float r = r0 * rScale;
    float aa = min(fwidth(dist), r * 0.5) + 1e-4;
    float core = 1.0 - smoothstep(r - aa, r + aa, dist);
    float halo = exp(-max(dist - r, 0.0) / (r0 * mix(1.2, 3.2, rScale) * uHaloSize));
    float pick = fract(h.z * 9.7 + h.x * 3.1);
    vec3 lamp = pick < 0.34 ? vec3(1.0, 0.66, 0.34)          // tungsten bulb
              : pick < 0.56 ? vec3(1.0, 0.10, 0.16)          // red neon
              : pick < 0.78 ? vec3(0.35, 1.0, 0.80)          // green fluorescent
              : vec3(0.75, 0.85, 1.0);                       // cold LED
    float power = 0.6 + 0.8 * h.y;
    acc += vec4(lamp * core * power * 9.0, halo * power);
  }
  return acc;
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;
  vec3 albedo = hueTurn(uSubject, (0.54 * o.x - 1.55 * o.z) * uVariety);

  // the key is a tungsten practical: it falls off fast and the night fills in cyan
  vec3 toL = uLightPos - vWorldPos;
  float att = 1.0 / (1.0 + 0.045 * dot(toL, toL));
  vec3 key = uLightColor * vec3(1.0, 0.86, 0.68) * 4.2 * att;
  float ndl = max(s.ndl, 0.0);
  float fres = 0.05 + 0.95 * pow(1.0 - s.ndv, 5.0);
  vec3 night = vec3(0.02, 0.07, 0.10) * (0.4 + 0.6 * (s.N.y * 0.5 + 0.5));
  vec3 scene = albedo * (key * ndl + night);
  scene += vec3(0.02, 0.06, 0.08) * fres * 0.6;
  float spec = pow(s.ndh, 520.0) * ndl;
  scene += key * spec * 3.0;

  // a flat mirror shows a lamp far bigger than a curved one does: keep them all points of light
  float curv = length(fwidth(s.N)) / (length(fwidth(vWorldPos)) + 1e-6);
  float curved = smoothstep(0.0, 0.8, curv);
  vec4 pr = practicals(reflect(-s.V, s.N), mix(0.26, 1.0, curved));
  float mirror = 0.12 + 0.88 * fres;
  scene += pr.rgb * mirror * uPracticals;

  // halation: light that went through the film, bounced off the back and came up red
  float hal = pr.a * (0.55 + 0.45 * mirror) * uPracticals * 0.7;
  hal += pow(s.ndh, 60.0 / uHaloSize) * smoothstep(0.0, 0.15, s.ndl) * att * 1.6;
  hal += pow(1.0 - s.ndv, 3.0) * ndl * att * 1.2 * curved;             // lit edges against the dark
  vec4 lc = projectionMatrix * viewMatrix * vec4(uLightPos, 1.0);
  if (lc.w > 0.0) {
    vec2 lpx = (lc.xy / lc.w * 0.5 + 0.5) * uResolution;
    float dd = length(gl_FragCoord.xy - lpx) / uDpr;
    hal += 0.5 * exp(-dd / (46.0 * uHaloSize));
  }
  scene += uHaloColor * hal * uHalation * 1.1;

  vec2 q = (gl_FragCoord.xy / uResolution - 0.5) * 2.0;
  float fall = 1.0 + 0.3 * dot(q, q);
  scene *= exp2(uExposure) / (fall * fall);

  // 800T pushed at night: soft shoulder, blacks lifted toward green-teal
  vec3 enc = filmCurve(scene, vec3(0.20, 0.21, 0.22), vec3(1.22, 1.18, 1.12));
  enc = enc * 0.95 + vec3(0.010, 0.030, 0.034);

  float l = luma(enc);
  enc += filmGrain(screenPx(), 1.7, 24.0) * uGrain * 0.16 * (0.5 + 2.2 * l * (1.0 - l));

  vec3 col = pow(clamp(enc, 0.0, 1.0), vec3(2.2));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
