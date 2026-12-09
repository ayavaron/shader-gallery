import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'dark-lamp',
  name: 'Dark Lamp',
  family: 'Impossible optics',
  tagline: 'The lamp shines darkness: glowing ivory forms are burnt indigo where it strikes them, the highlight is a black glint, and their shaded sides are the brightest',
  concepts: ['inverted Lambert: N·L subtracts from a self-lit body', 'darkness with inverse-square falloff and stepped cel bands', 'black specular glint ringed by a bright inverse halo', 'chromatic fringe where the darkness thins out', 'shade side brighter than the body, with a glowing terminator', 'fresnel inner glow'],
  perf: 'Very light: no noise in the main path.',
  background: '#efe3cc',
  floor: { uPower: 1.5, uReach: 2.6, uBands: 6, uGloss: 0.3 },
  params: {
    uGlow: { type: 'color', value: '#fff3d6', label: 'Body glow' },
    uDark: { type: 'color', value: '#1a1446', label: 'Darkness' },
    uFringe: { type: 'color', value: '#ff5a3c', label: 'Fringe' },
    uPower: { type: 'float', value: 1.25, min: 0, max: 3, step: 0.01, label: 'Lamp darkness' },
    uReach: { type: 'float', value: 6, min: 1, max: 20, step: 0.1, label: 'Reach' },
    uBands: { type: 'float', value: 4, min: 1, max: 12, step: 1, label: 'Bands' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Black glint' },
    uRim: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Bright shade' },
    uOutlineColor: { type: 'color', value: '#1a1446', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uGlow;
uniform vec3 uDark;
uniform vec3 uFringe;
uniform float uPower;
uniform float uReach;
uniform float uBands;
uniform float uGloss;
uniform float uRim;

void main() {
  NPR s = nprSetup();
  float dist = distance(vWorldPos, uLightPos);
  float att = 1.0 / (1.0 + (dist * dist) / (uReach * uReach));
  float dk = max(s.ndl, 0.0) * att * uPower;      // darkness received

  // stepped, with soft joins
  float x = dk * uBands;
  float fl = floor(x), fr = x - fl;
  float aa = fwidth(x) + 1e-4;
  float q = (fl + smoothstep(0.5 - aa, 0.5 + aa, fr)) / uBands;
  q = clamp(mix(q, dk, 0.25), 0.0, 1.0);

  // the body is its own light; its shaded side, free of the lamp, is the brightest
  float sx = clamp(-s.ndl, 0.0, 1.0) * 3.0;
  float sfl = floor(sx), sfr = sx - sfl;
  float saa = fwidth(sx) + 1e-4;
  float shade = (sfl + smoothstep(0.5 - saa, 0.5 + saa, sfr)) / 3.0;   // brightness climbs in steps into the shade
  vec3 emit = mix(uGlow * vec3(1.0, 0.86, 0.74), uGlow, 0.35 + 0.65 * shade) * (0.74 + 0.06 * s.N.y + 0.26 * uRim * shade);
  emit += uGlow * 0.18 * uRim * pow(1.0 - s.ndv, 2.5);
  // a glowing seam along the terminator, where the darkness lets go
  float ta = fwidth(s.ndl) + 1e-4;
  emit += vec3(1.0) * 0.25 * uRim * (1.0 - smoothstep(0.0, 3.0 * ta + 0.03, abs(s.ndl)));

  emit = mix(emit, emit * vec3(1.0, 0.74, 0.58), 0.8 * pow(1.0 - s.ndv, 1.6));
  // the darkness burns in through the fringe colour: ivory, ember, wine, ink
  vec3 col = mix(emit, uFringe, smoothstep(0.0, 0.45, q) * 0.85);
  col = mix(col, uDark, smoothstep(0.3, 1.0, q));
  // the edge of the darkness is dispersed into colour
  float fringe = smoothstep(0.0, 0.5 / uBands, dk) * (1.0 - smoothstep(0.5 / uBands, 1.6 / uBands, dk));
  col = mix(col, uFringe, fringe * 0.35);
  col = mix(col, uFringe * 0.6 + uDark * 0.4, 0.35 * smoothstep(0.55, 1.0, q) * pow(1.0 - s.ndv, 2.0));

  // black glint with a bright ring round it
  float sp = s.ndh;
  float sa = fwidth(sp) + 1e-5;
  float glint = smoothstep(0.9965 - sa, 0.9965 + sa, sp) * step(0.0, s.ndl);
  float halo = pow(sp, 90.0) * (1.0 - glint) * step(0.0, s.ndl);
  col += uGlow * halo * 0.5 * uGloss;
  col = mix(col, vec3(0.0), glint * min(uGloss, 1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
