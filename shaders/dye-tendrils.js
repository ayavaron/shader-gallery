import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'dye-tendrils',
  name: 'Dye Tendrils',
  family: 'Dye in water',
  tagline: 'Magenta, cyan and yellow food colouring sinking through clear water as tall translucent clouds, each twisting its own way at its own depth, streaked finely down their length and mixing to blue, green and red where they cross',
  concepts: ['three dyes, two depth layers each, interleaved along the refracted view ray (parallax)', 'tall cloud columns twisted round the vertical, each dye turning its own way', 'fine downward streaks inside each cloud', 'subtractive Beer-law mixing where dyes overlap', 'each dye sinks at its own rate', 'clear-water body: wrapped light, glass edge, sharp highlight'],
  perf: 'Moderate: 15 value-noise taps per pixel (3 for the shared warp, 2 per dye layer).',
  background: '#1f262c',
  floor: { uScale: 0.5, uStrength: 0.7, uCover: 0.36 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Sink speed' },
    uStrength: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Dye strength' },
    uCover: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Dye cover' },
    uDyeA: { type: 'color', value: '#f21fc8', label: 'Dye 1' },
    uDyeB: { type: 'color', value: '#14c4f2', label: 'Dye 2' },
    uDyeC: { type: 'color', value: '#ffe01a', label: 'Dye 3' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
    uOutlineColor: { type: 'color', value: '#0c1220', label: 'Outline' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uStrength;
uniform float uCover;
const float uTwist = 1.0;
uniform vec3 uDyeA;
uniform vec3 uDyeB;
uniform vec3 uDyeC;
const vec3 uWater = vec3(0.79, 0.87, 0.88);   // clear water, very faintly blue-green
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

float gT;
vec3 gWarp;
float gThr;

// one layer of one dye at x: a tall soft cloud, turned round the vertical as it goes down,
// with fine streaks running along its length
float dye(vec3 x, float twist, float sink, float seed) {
  float a = x.y * twist * uTwist + seed;
  float ca = cos(a), sa = sin(a);
  vec3 q = vec3(ca * x.x - sa * x.z, x.y + gT * sink, sa * x.x + ca * x.z) + gWarp;
  float body = vnoise(q * vec3(0.85, 0.24, 0.85) + seed);
  float streak = vnoise(q.zyx * vec3(7.5, 0.7, 7.5) + seed * 1.7);
  float d = smoothstep(gThr, gThr + 0.22, body + 0.09 * (streak - 0.5));
  // soft volume: dense in the middle; the streaks show most where the cloud is thin
  return d * (0.45 + 0.55 * d) * mix(0.15 + 1.5 * streak, 1.0, d * 0.5);
}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 H = normalize(L + V);
  float ndv = max(dot(Ng, V), 0.0);
  gT = uTime * uSpeed * 2.2;
  gThr = 0.74 - 0.24 * uCover;

  // the object's own space, kept upright so the dye sinks in world space
  vec3 p = (vWorldPos - modelMatrix[3].xyz) * uScale * 2.0 + vec3(0.9, 0.3, 0.5);
  vec3 rd = refract(-V, Ng, 0.75);
  float D = 0.9 * uDepth;
  vec3 sv = rd * (D / max(dot(rd, -Ng), 0.3));

  // slow curling currents shared by all layers
  vec3 wp = (p + sv * 0.4) * 1.2 + vec3(0.0, gT * 0.07, 0.0);
  gWarp = 0.6 * (vec3(vnoise(wp), vnoise(wp.yzx + 3.1), vnoise(wp.zxy + 6.7)) - 0.5);

  // the three dyes sit at interleaved depths and turn in different directions
  vec3 tau;
  tau.x = dye(p + sv * 0.08, 0.55, 0.20, 0.0) + dye(p + sv * 0.55, 0.40, 0.16, 1.9);
  tau.y = dye(p + sv * 0.25, -0.45, 0.14, 3.7) + dye(p + sv * 0.75, -0.60, 0.11, 5.3);
  tau.z = dye(p + sv * 0.40, 0.30, 0.10, 7.1) + dye(p + sv * 1.00, -0.25, 0.08, 8.9);
  tau *= uStrength * 1.5 * (0.6 + 0.4 * length(sv) / max(D, 1e-3));

  // clear water lit softly from all round, with a little light coming through from behind
  float wrap = clamp((dot(Ng, L) + 0.6) / 1.6, 0.0, 1.0);
  float thru = pow(clamp(dot(-V, L), 0.0, 1.0), 2.0);
  vec3 col = uWater * (0.64 + 0.36 * wrap * uLightColor + 0.20 * thru);
  col = mix(col, uWater * vec3(0.52, 0.70, 0.76), 0.7 * pow(1.0 - ndv, 2.5));      // thick glass at the edge

  // each dye takes out its own part of the light, so overlaps mix like real colouring
  vec3 aA = -log(max(uDyeA, vec3(0.03))), aB = -log(max(uDyeB, vec3(0.03))), aC = -log(max(uDyeC, vec3(0.03)));
  col *= exp(-(tau.x * aA + tau.y * aB + tau.z * aC) * 0.55);

  float form = smoothstep(-0.1, 0.2, dot(Ng, L));
  col += (0.8 * pow(max(dot(Ng, H), 0.0), 220.0) + 0.05 * pow(max(dot(Ng, H), 0.0), 18.0)) * form * uLightColor;
  col += 0.06 * pow(1.0 - ndv, 4.0);

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
