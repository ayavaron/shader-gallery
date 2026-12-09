import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ink-bloom',
  name: 'Ink Bloom',
  family: 'Dye in water',
  tagline: 'A few big clouds of blue-black ink billowing slowly through clear water at four depths: dense dark cores, smoky edges, and fine tendrils curling off them',
  concepts: ['four parallax cloud layers along the refracted view ray', 'three-scale domain warp (billow, curl, fine fray) for fractal edges', 'ridged filaments confined to the cloud edges (tendrils)', 'Beer-law colour: thin ink is blue, thick ink is black', 'slow sinking and churning', 'clear-water body: wrapped light, glass edge, sharp highlight'],
  perf: 'Moderate: 15 value-noise taps per pixel (7 for the shared warp, 2 per cloud layer).',
  background: '#27323a',
  floor: { uScale: 0.6, uInkAmount: 0.75, uCover: 0.36 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Billow speed' },
    uInkAmount: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Ink strength' },
    uCover: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Ink cover' },
    uCurl: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Curl' },
    uInk: { type: 'color', value: '#0d1a4a', label: 'Ink' },
    uWater: { type: 'color', value: '#d9e9f2', label: 'Water' },
    uOutlineColor: { type: 'color', value: '#0c1220', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uInkAmount;
uniform float uCover;
uniform float uCurl;
uniform vec3 uInk;
uniform vec3 uWater;
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

float gT;
vec3 gWarp;    // billow + curl + fray, sampled once per pixel
float gThr;

// one layer of ink cloud at x: dense core, smoky falloff, tendrils on the edge
float cloud(vec3 x, float seed) {
  // each layer also has its own slow sine churn, so the layers do not move as one
  vec3 q = x + gWarp + 0.20 * uCurl * sin(x.yzx * 1.3 + seed + gT * 0.11);
  q.y += gT * 0.035;                                       // the ink sinks
  float body = vnoise(q * 0.95 + seed);
  float fine = vnoise(q.zxy * vec3(3.4, 3.4, 2.2) + seed * 1.7);
  float d = smoothstep(gThr, gThr + 0.30, body + 0.10 * (fine - 0.5));
  // tendrils: thin ridges of the fine field, only where the cloud is thinning out
  float ridge = 1.0 - abs(2.0 * fine - 1.0);
  float edge = d * (1.0 - d) * 4.0;
  return d * d * (0.75 + 0.5 * fine) + 0.40 * edge * smoothstep(0.72, 0.97, ridge);
}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 H = normalize(L + V);
  float ndv = max(dot(Ng, V), 0.0);
  gT = uTime * uSpeed * 2.5;
  gThr = 0.70 - 0.26 * uCover;

  // the object's own space, kept upright so the ink sinks in world space
  vec3 p = (vWorldPos - modelMatrix[3].xyz) * uScale * 1.5 + vec3(0.4, 0.7, 0.2);
  // the view ray bends as it enters the water
  vec3 rd = refract(-V, Ng, 0.75);
  float D = 0.75 * uDepth;
  vec3 sv = rd * (D / max(dot(rd, -Ng), 0.3));

  // warp at three scales: slow billows, curls, and a fine fray for the tendrils
  vec3 pm = p + sv * 0.4;
  vec3 w1 = pm * 1.3 + vec3(0.0, gT * 0.06, 0.0);
  vec3 w2 = pm * 3.6 + vec3(gT * 0.05, gT * 0.09, 0.0);
  vec3 w3 = pm * 9.5 + vec3(0.0, gT * 0.12, gT * 0.05);
  // (offsets between taps are kept small and the axes swapped: large offsets made the shared
  // value noise speckle)
  gWarp = 0.55 * (vec3(vnoise(w1), vnoise(w1.yzx + 3.1), vnoise(w1.zxy + 6.7)) - 0.5)
        + 0.20 * (vec3(vnoise(w2), 0.5, vnoise(w2.zxy + 4.3)) - 0.5)
        + 0.07 * (vec3(vnoise(w3), 0.5, vnoise(w3.zxy + 1.9)) - 0.5);
  gWarp *= uCurl;

  float tau = cloud(p + sv * 0.10, 0.0)
            + cloud(p + sv * 0.40, 2.7)
            + cloud(p + sv * 0.70, 5.1)
            + cloud(p + sv * 1.00, 7.9);
  tau *= uInkAmount * 2.5 * (0.6 + 0.4 * length(sv) / max(D, 1e-3));

  // clear water with a faint blue tint, lit softly from all round
  float wrap = clamp((dot(Ng, L) + 0.6) / 1.6, 0.0, 1.0);
  float thru = pow(clamp(dot(-V, L), 0.0, 1.0), 2.0);
  vec3 col = uWater * (0.62 + 0.36 * wrap * uLightColor + 0.20 * thru);
  col = mix(col, uWater * vec3(0.50, 0.68, 0.78), 0.7 * pow(1.0 - ndv, 2.5));      // thick glass at the edge

  // Beer's law: thin ink keeps its blue, thick ink goes black
  vec3 absorb = -log(max(uInk, vec3(0.004))) * vec3(0.34, 0.32, 0.25);
  col *= exp(-tau * absorb);

  // the water's skin: a sharp highlight and a faint sheen
  float form = smoothstep(-0.1, 0.2, dot(Ng, L));
  col += (0.8 * pow(max(dot(Ng, H), 0.0), 220.0) + 0.06 * pow(max(dot(Ng, H), 0.0), 18.0)) * form * uLightColor;
  col += 0.06 * pow(1.0 - ndv, 4.0);

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
