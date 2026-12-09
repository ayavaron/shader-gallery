import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'infrared-aerochrome',
  name: 'Aerochrome Infrared',
  family: 'Film & lens',
  tagline: 'False-colour infrared film: mossy stone where every green turns red, pink or magenta by its shade, shadows fall to deep blue and the foliage glows',
  concepts: ['four-band scene: red, green, blue and near infrared reflectance', 'foliage cover over stone from layered noise, per-object range of greens', 'infrared-bright sun against an infrared-dark blue sky', 'band shift: infrared to red, red to green, green to blue', 'infrared passing through back-lit leaves', 'dreamy highlight glow on the infrared band', 'screen-space dye grain at 24 fps'],
  perf: 'Moderate: two fbm and one value noise for the cover, one value noise and a hash for the grain.',
  background: '#0d2f57',
  floor: { uCover: 0.3, uGlow: 0.3 },
  params: {
    uFoliage: { type: 'color', value: '#3f7d2a', label: 'Foliage (true colour)' },
    uGround: { type: 'color', value: '#716c66', label: 'Stone (true colour)' },
    uCover: { type: 'float', value: 0.68, min: 0, max: 1, step: 0.01, label: 'Foliage cover' },
    uHueRange: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Range of greens per object' },
    uInfrared: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Infrared film (0 = true colour)' },
    uGlow: { type: 'float', value: 0.6, min: 0, max: 2, step: 0.01, label: 'Dreamy glow' },
    uExposure: { type: 'float', value: 0.0, min: -2, max: 2, step: 0.05, label: 'Exposure (stops)' },
    uGrain: { type: 'float', value: 0.55, min: 0, max: 1.5, step: 0.01, label: 'Grain' },
    uOutlineColor: { type: 'color', value: '#0a0a0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uFoliage;
uniform vec3 uGround;
uniform float uCover;
uniform float uHueRange;
uniform float uInfrared;
uniform float uGlow;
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

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;

  // subject: stone under moss and leaves. Each object grows a different green, from lime to blue-green
  vec3 leaf = hueTurn(uFoliage, sin(o.x * 1.7 + o.z * 1.3 + 0.5) * 1.15 * uHueRange);
  float n1 = fbm(vObjPos * 2.1 + 3.0);
  float n2 = fbm(vObjPos * 8.5);
  float field = n1 * 0.7 + n2 * 0.3;
  float th = mix(0.80, 0.16, uCover);
  float cover = smoothstep(th - 0.07, th + 0.07, field);
  float canopy = 0.5 * vnoise(vObjPos * 30.0) + 0.5 * n2 / 0.94;
  float leafTone = 0.35 + 0.95 * canopy;
  leaf = mix(leaf, hueTurn(leaf, 0.5), smoothstep(0.4, 0.7, n1) * uHueRange);   // patches of a second green
  vec3 vis = mix(uGround * (0.75 + 0.5 * n2), leaf * leafTone, cover);
  float ir = mix(uGround.r * 1.1 * (0.75 + 0.5 * n2), 0.70 * (0.5 + 0.6 * canopy), cover);  // chlorophyll is bright in infrared

  // light in four bands: the sun carries infrared, the blue sky almost none
  float ndl = max(s.ndl, 0.0);
  float hemi = s.N.y * 0.5 + 0.5;
  float fres = pow(1.0 - s.ndv, 5.0);
  vec3 sunV = uLightColor * vec3(1.0, 0.96, 0.88) * 2.3;
  float sunI = luma(uLightColor) * 2.3;
  vec3 skyV = mix(vec3(0.14, 0.13, 0.10), vec3(0.22, 0.40, 0.80), hemi) * 0.6;
  vec3 sceneV = vis * (sunV * ndl + skyV) + vec3(0.25, 0.45, 0.85) * fres * 0.25;
  float through = cover * 0.32 * max(-s.ndl, 0.0);            // infrared goes straight through a leaf
  float sceneI = ir * (sunI * (ndl + through) + 0.10 + 0.16 * hemi);

  // Aerochrome behind its yellow filter: infrared prints red, red prints green, green prints blue
  vec3 eir = vec3(sceneI, sceneV.r, sceneV.g * 0.75);
  eir += uGlow * vec3(1.0, 0.62, 0.72) * (0.10 * sceneI * sceneI + 0.05 * sceneI * pow(1.0 - s.ndv, 2.0));
  vec3 scene = mix(sceneV, eir, uInfrared);

  vec2 q = (gl_FragCoord.xy / uResolution - 0.5) * 2.0;
  float fall = 1.0 + 0.3 * dot(q, q);
  scene *= exp2(uExposure) / (fall * fall);

  vec3 enc = filmCurve(scene, mix(vec3(0.36), vec3(0.48, 0.45, 0.42), uInfrared), vec3(1.4, 1.3, 1.3));
  enc = mix(vec3(luma(enc)), enc, 1.0 + 0.15 * uInfrared);
  float l = luma(enc);
  enc += uInfrared * vec3(-0.012, 0.004, 0.035) * (1.0 - smoothstep(0.0, 0.5, l));
  enc += filmGrain(screenPx(), 1.6, 24.0) * uGrain * 0.14 * (0.45 + 2.3 * l * (1.0 - l));

  vec3 col = pow(clamp(enc, 0.0, 1.0), vec3(2.2));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
