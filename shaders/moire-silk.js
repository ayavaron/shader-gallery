import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'moire-silk',
  name: 'Moire Silk',
  family: 'Light & optics',
  tagline: 'Watered silk: two ribbed layers pressed slightly out of step beat into long wavy wood-grain watermark lines over a ribbed, shimmering sheen',
  concepts: ['moire beat of two ribbed layers (strain ramp plus stretched warp, giving wood-grain lines)', 'rib micro-normals with anisotropic sheen', 'crushed and uncrushed zones reflecting opposite ways', 'rib detail fading to its average with distance', 'soft fold shading', 'weft-tinted highlight'],
  perf: 'Light: one fbm and two value-noise.',
  background: '#1a0f1c',
  floor: { uSilk: '#3a2440', uSheenAmt: 0.45, uRibs: 30.0, uLines: 1.6, uWave: 1.6, uWarpScale: 0.45 },
  params: {
    uSilk: { type: 'color', value: '#7d2a8f', label: 'Silk' },
    uSheen: { type: 'color', value: '#ffc9f0', label: 'Sheen' },
    uRibs: { type: 'float', value: 55.0, min: 20, max: 220, step: 1, label: 'Ribs per unit' },
    uLines: { type: 'float', value: 9.0, min: 0.5, max: 16, step: 0.1, label: 'Watermark lines per unit' },
    uWave: { type: 'float', value: 1.7, min: 0, max: 3, step: 0.02, label: 'Watermark waviness' },
    uWarpScale: { type: 'float', value: 1.6, min: 0.3, max: 5, step: 0.05, label: 'Flame scale' },
    uWater: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Watermark strength' },
    uSheenAmt: { type: 'float', value: 1.3, min: 0, max: 2, step: 0.02, label: 'Sheen strength' },
    uRibDepth: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.02, label: 'Rib depth' },
    uDrift: { type: 'float', value: 0.05, min: 0, max: 0.5, step: 0.005, label: 'Shimmer drift' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSilk;
uniform vec3 uSheen;
uniform float uRibs;
uniform float uLines;
uniform float uWave;
uniform float uWarpScale;
uniform float uWater;
uniform float uSheenAmt;
uniform float uRibDepth;
uniform float uDrift;

void main() {
  NPR s = nprSetup();

  // two layers of the same ribbed cloth. One is stretched a touch more than the other, so their ribs
  // drift in and out of step along the cloth (long, near-parallel bands), and a slow, sideways-stretched
  // warp bends those bands into flames and eyes like wood grain.
  vec3 q = vObjPos * uWarpScale * vec3(0.3, 1.0, 0.3);
  float w1 = fbm(q + vec3(0.0, 0.0, uTime * uDrift));
  float w2 = vnoise(q * 2.3 + vec3(3.1, 1.7, -uTime * uDrift));
  float p1 = vObjPos.y * uRibs * 6.2831853;
  float dph = (vObjPos.y * uLines + (w1 - 0.47) * uWave * 3.0 + (w2 - 0.5) * uWave * 0.5) * 6.2831853;

  // the beat: where both layers' ribs coincide they stay round, where they interleave they are crushed flat
  float beat = 0.5 + 0.5 * cos(dph);
  float ba = fwidth(dph) * 0.35;
  float water = smoothstep(0.04 - ba, 0.5 + ba, beat);    // 1 = ribs intact, 0 = crushed (the thinner line)

  // the ribs themselves, fading to their average when they get smaller than a pixel
  float lod = 1.0 - smoothstep(1.2, 3.0, fwidth(p1));
  float rib = cos(p1) * lod;
  float slope = -sin(p1) * lod;

  // rib micro-normal: tilts the normal up and down the ribbing; crushed zones are nearly flat
  vec3 ribAxis = normalize(vec3(0.0, 1.0, 0.0) - s.N * s.N.y + 1e-4);
  float depth = uRibDepth * mix(0.15, 1.0, water);
  vec3 N = normalize(s.N + ribAxis * slope * depth * 0.6);
  vec3 T = normalize(cross(ribAxis, s.N) + 1e-4);              // ribs run this way

  float ndl = dot(N, s.L);
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  vec3 col = uSilk * (0.22 + 0.85 * wrap * wrap);
  col *= 1.0 - 0.25 * depth * (0.5 - 0.5 * rib);                 // shade in the valleys

  // sheen: a band across the ribs. Intact ribs scatter it wide and soft; crushed ones mirror it tight.
  float th = dot(T, s.H);
  float sinTH = sqrt(max(1.0 - th * th, 0.0));
  float lit = smoothstep(-0.2, 0.4, s.ndl);
  float soft = pow(sinTH, 8.0) * pow(max(dot(N, s.H), 0.0), 2.0);
  float tight = pow(sinTH, 40.0) * pow(max(dot(N, s.H), 0.0), 10.0);
  float sheen = mix(tight * 2.6, soft * 1.1, water) * lit;
  // the watermark reads as light on dark from one side and dark on light from the other
  float flip = (water - 0.5) * (0.5 - pow(s.ndh, 4.0)) * 2.0;
  col *= 1.0 + 0.5 * uWater * flip;
  col += mix(uSheen, uSilk * 3.0, 0.3) * sheen * uSheenAmt;

  // grazing glow of loose filaments
  col += uSheen * pow(1.0 - s.ndv, 3.5) * 0.22 * uSheenAmt * (0.4 + 0.6 * water * uWater);
  // slub: the odd thick thread
  col *= 0.94 + 0.12 * vnoise(vec3(vObjPos.x * 3.0, vObjPos.y * uRibs * 0.5, vObjPos.z * 3.0));

  col = col / (1.0 + 0.25 * max(col - 0.7, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
