import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'labradorite',
  name: 'Labradorite',
  family: 'Light & optics',
  tagline: 'Dull grey stone until the angle is right, then whole twin bands flash electric blue, green and gold from inside',
  concepts: ['labradorescence (flash only near one lamella angle)', 'polysynthetic twin bands with alternating tilt', 'lamella-thickness colour zones', 'flash seen through a refracting polished skin', 'cleavage hairlines', 'feldspar grain and cel gloss'],
  perf: 'Light: two fbm and three value-noise lookups.',
  background: '#0b0d10',
  floor: { uFlashAmt: 0.35, uTwins: 1.2, uStone: '#23272c', uGloss: 0.0 },
  params: {
    uStone: { type: 'color', value: '#4b525b', label: 'Stone' },
    uFlashA: { type: 'color', value: '#1f6bff', label: 'Flash (thin lamellae)' },
    uFlashB: { type: 'color', value: '#22e0b0', label: 'Flash (medium)' },
    uFlashC: { type: 'color', value: '#ffb52e', label: 'Flash (thick)' },
    uFlashAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Flash strength' },
    uWindow: { type: 'float', value: 0.75, min: 0.1, max: 1, step: 0.01, label: 'Flash angle window' },
    uTwins: { type: 'float', value: 3.0, min: 0.5, max: 20, step: 0.1, label: 'Twin bands per unit' },
    uTilt: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Twin tilt' },
    uCracks: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.02, label: 'Cleavage lines' },
    uGloss: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Polish' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;   // three.js fills this in: the lamellae turn with the object
uniform vec3 uStone;
uniform vec3 uFlashA;
uniform vec3 uFlashB;
uniform vec3 uFlashC;
uniform float uFlashAmt;
uniform float uWindow;
uniform float uTwins;
uniform float uTilt;
uniform float uCracks;
uniform float uGloss;

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);

  // twin bands: slabs across one crystal direction, wobbling a little, alternating in tilt
  const vec3 TW = vec3(0.5145, 0.6860, 0.5145);
  float warp = fbm(vObjPos * 0.9 + 2.0) - 0.47;
  float tc = dot(vObjPos, TW) * uTwins + warp * 2.2;
  float band = floor(tc);
  float bh = hash13(vec3(band, 3.0, 7.0));
  float sgn = mod(band, 2.0) * 2.0 - 1.0;
  float ta = min(fwidth(tc), 0.5);
  float edge = smoothstep(0.0, ta + 0.02, fract(tc)) * (1.0 - smoothstep(1.0 - ta - 0.02, 1.0, fract(tc)));

  // lamella normal for this band, in world space
  vec3 lam = normalize(vec3(0.25, 0.9, 0.35) + sgn * uTilt * (0.5 + bh) * vec3(0.8, -0.1, -0.6));
  lam = normalize(M * lam);

  // the light gets in and out through the polished skin, which bends it toward the surface normal
  vec3 Hin = normalize(s.H + s.N * 0.9);
  float a = abs(dot(Hin, lam));
  float lo = 1.0 - uWindow * 0.45;
  float flash = smoothstep(lo, lo + uWindow * 0.3, a);
  flash *= (0.3 + 0.7 * smoothstep(-0.2, 0.3, s.ndl)) * edge;

  // colour: lamella thickness varies in slow zones, and shifts a little with the angle
  float zone = fbm(vObjPos * 0.7 + 11.0) * 1.3 + bh * 0.3 + (1.0 - a) * 0.8 - 0.5;
  float zt = fract(zone);
  vec3 fc = zt < 0.5 ? mix(uFlashA, uFlashB, smoothstep(0.15, 0.5, zt)) : mix(uFlashB, uFlashC, smoothstep(0.5, 0.9, zt));
  fc = mix(fc, uFlashA, smoothstep(0.92, 1.0, zt));
  // fine lamellar striping inside the flash
  float fine = 0.75 + 0.25 * sin(tc * 55.0 + warp * 20.0);
  fine = mix(1.0, fine, 1.0 - smoothstep(0.1, 0.5, fwidth(tc * 55.0)));

  // stone body: grey feldspar with speckle
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float grain = vnoise(vObjPos * 38.0) * 0.6 + vnoise(vObjPos * 9.0) * 0.4;
  vec3 col = uStone * (0.3 + 0.9 * wrap) * (0.8 + 0.4 * grain);
  col *= 0.92 + 0.16 * bh;

  // the flash comes from below the surface: it fills the band evenly and glows
  col += fc * flash * fine * uFlashAmt * (0.75 + 0.35 * grain);
  col += fc * flash * flash * 0.25 * uFlashAmt;

  // cleavage hairlines: straight, sparse, running across the twins
  float cc = dot(vObjPos, vec3(-0.62, 0.33, 0.71)) * 3.5 + warp * 0.6;
  float cl = abs(fract(cc + 0.37 * vnoise(vObjPos * 2.0)) - 0.5);
  float ca = fwidth(cc);
  float crack = (1.0 - smoothstep(0.004 + ca * 0.5, 0.012 + ca * 1.5, cl)) * step(0.45, vnoise(vObjPos * 1.7 + 6.0));
  col *= 1.0 - crack * uCracks * 0.6;

  // polish
  float g = pow(s.ndh, 160.0);
  float ga = fwidth(g) + 1e-4;
  col += vec3(1.0) * smoothstep(0.5 - ga, 0.5 + ga, g) * uGloss * 0.8;
  col += vec3(0.5, 0.56, 0.65) * pow(1.0 - s.ndv, 4.0) * 0.3 * uGloss;

  col = col / (1.0 + 0.25 * max(col - 0.7, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
