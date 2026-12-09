import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'bleach-bypass',
  name: 'Bleach Bypass',
  family: 'Film & lens',
  tagline: 'Chipped olive-drab steel on film that kept its silver: drained colour, hard contrast, coarse grain and a cold metallic sheen',
  concepts: ['painted steel with chips down to bare metal and settled dust', 'metal / dielectric fresnel under an overcast dome', 'retained silver image overlaid on the dye image', 'log-exposure S-curve with crushed blacks', 'green-cold shadow tint', 'coarse screen-space silver grain at 24 fps', 'lens falloff vignette'],
  perf: 'Light to moderate: two fbm for the wear, one value noise and a hash for the grain.',
  background: '#1f2526',
  floor: { uSubject: '#5c5648', uVariety: 0, uWear: 0.05 },
  params: {
    uSubject: { type: 'color', value: '#5d6a36', label: 'Paint' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Paint variety per object' },
    uWear: { type: 'float', value: 0.42, min: 0, max: 1, step: 0.01, label: 'Chips and dust' },
    uBypass: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Silver retained' },
    uContrast: { type: 'float', value: 1.0, min: 0.5, max: 1.6, step: 0.01, label: 'Contrast' },
    uExposure: { type: 'float', value: 0.0, min: -2, max: 2, step: 0.05, label: 'Exposure (stops)' },
    uGrain: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Grain' },
    uVignette: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Vignette' },
    uOutlineColor: { type: 'color', value: '#0a0a0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uSubject;
uniform float uVariety;
uniform float uWear;
uniform float uBypass;
uniform float uContrast;
uniform float uExposure;
uniform float uGrain;
uniform float uVignette;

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
vec3 overcast(vec3 d) {
  return mix(vec3(0.09, 0.09, 0.08), vec3(0.95, 0.98, 1.0), smoothstep(-0.15, 0.55, d.y));
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;

  // subject: service paint over steel, chipped and dusty
  vec3 paint = hueTurn(uSubject, sin(o.x * 1.3 + o.z * 0.9) * 0.55 * uVariety);
  float n1 = fbm(vObjPos * 3.2);
  float n2 = fbm(vObjPos * 13.0 + 5.0);
  float wearField = n1 * 0.62 + n2 * 0.48 + (uWear - 0.5) * 0.34;
  float aa = fwidth(wearField) + 1e-4;
  float chip = smoothstep(0.635 - aa, 0.65 + aa, wearField) * step(0.001, uWear);
  float chipEdge = smoothstep(0.60, 0.64, wearField) * (1.0 - chip);
  float dust = smoothstep(0.38, 0.62, n1) * (0.3 + 0.7 * clamp(s.N.y, 0.0, 1.0)) * uWear;

  vec3 albedo = paint * (0.85 + 0.3 * n2);
  albedo = mix(albedo, paint * 1.6 + 0.05, chipEdge * 0.5);      // primer showing round each chip
  albedo = mix(albedo, vec3(0.50, 0.46, 0.38), dust * 0.2);
  float metal = chip;
  float f0 = mix(0.04, 0.62, metal);
  float shin = mix(mix(34.0, 9.0, dust), 120.0, metal);

  float ndl = max(s.ndl, 0.0);
  float fres = f0 + (1.0 - f0) * pow(1.0 - s.ndv, 5.0);
  vec3 key = uLightColor * vec3(1.0, 0.98, 0.94) * 2.3;
  vec3 fill = mix(vec3(0.10, 0.10, 0.09), vec3(0.42, 0.45, 0.48), s.N.y * 0.5 + 0.5) * 2.0;
  vec3 scene = albedo * (1.0 - 0.85 * metal) * (key * ndl + fill);
  scene += key * (shin + 2.0) * 0.125 * pow(s.ndh, shin) * ndl * mix(0.05, 0.5, metal) * (1.0 - 0.7 * dust);
  scene += vec3(0.32, 0.32, 0.34) * metal * (key * ndl * 0.4 + fill * 0.7);          // scuffed bare steel
  scene += key * pow(s.ndh, 12.0) * ndl * 0.10 * (1.0 - dust);                        // satin sheen over the paint
  scene += overcast(reflect(-s.V, s.N)) * fres * mix(0.45, 0.8, metal) * (1.0 - 0.6 * dust);

  vec2 q = (gl_FragCoord.xy / uResolution - 0.5) * 2.0;
  float fall = 1.0 + uVignette * 0.5 * dot(q, q);
  scene *= exp2(uExposure) / (fall * fall);

  // the dye image, and the silver image that was never bleached out of it
  vec3 enc = filmCurve(scene, vec3(0.30), vec3(1.25 * uContrast));
  float silver = filmCurve(vec3(luma(scene)), vec3(0.27), vec3(1.7 * uContrast)).x;
  vec3 pale = mix(enc, vec3(luma(enc)), 0.6);
  vec3 over = mix(2.0 * pale * silver, 1.0 - 2.0 * (1.0 - pale) * (1.0 - silver), step(0.5, pale));
  enc = mix(enc, over, uBypass);
  float l = luma(enc);
  enc += uBypass * vec3(-0.014, 0.010, 0.006) * (1.0 - l);

  vec3 gr = filmGrain(screenPx(), 1.8, 24.0);
  float mono = (gr.x + gr.y + gr.z) * 0.6;
  enc += mix(gr, vec3(mono), 0.5 + 0.5 * uBypass) * uGrain * 0.15 * (0.4 + 2.4 * l * (1.0 - l));

  vec3 col = pow(clamp(enc, 0.0, 1.0), vec3(2.2));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
