import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'risograph',
  name: 'Risograph',
  family: 'Print & graphic',
  tagline: 'Fluorescent pink, blue and yellow spot inks, grainy and slightly out of register',
  concepts: ['stochastic grain screening', 'per-ink misregistration (derivative shift)', 'multiply-blended spot inks', 'ink-density mottling', 'paper knock-out highlight'],
  perf: 'Cheap: three hash lookups and three low-frequency noises per pixel.',
  background: '#f1e9d6',
  floor: { uInk2: '#f3ecdc', uInk3: '#f3ecdc', uDensity: 0.26, uMisreg: 0.0, uMottle: 0.4, uGrain: 2.2 },
  params: {
    uPaper: { type: 'color', value: '#f3ecdc', label: 'Paper' },
    uInk1: { type: 'color', value: '#ff4fa8', label: 'Ink 1 (light tones)' },
    uInk2: { type: 'color', value: '#1f6fe0', label: 'Ink 2 (shadows)' },
    uInk3: { type: 'color', value: '#ffe21a', label: 'Ink 3 (top glow)' },
    uGrain: { type: 'float', value: 1.6, min: 0.7, max: 4, step: 0.05, label: 'Grain size (px)' },
    uMisreg: { type: 'float', value: 3.5, min: 0, max: 12, step: 0.1, label: 'Misregistration (px)' },
    uMottle: { type: 'float', value: 0.9, min: 0, max: 2, step: 0.05, label: 'Density mottling' },
    uDensity: { type: 'float', value: 1.0, min: 0.2, max: 1.6, step: 0.02, label: 'Ink density' },
    uOutlineColor: { type: 'color', value: '#1f4fb8', label: 'Outline ink' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 5, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uInk1;
uniform vec3 uInk2;
uniform vec3 uInk3;
uniform float uGrain;
uniform float uMisreg;
uniform float uMottle;
uniform float uDensity;

// value of v as it would be seen offPx screen pixels away (first-order, via derivatives)
float shiftTo(float v, vec2 offPx) {
  float d = dot(vec2(dFdx(v), dFdy(v)), offPx * uDpr);
  return v + clamp(d, -0.3, 0.3);
}

// one ink plate: stochastic screen of the density, mottled
float plate(float dens, vec2 px, float k) {
  vec2 c = floor(px / uGrain);
  float g = hash13(vec3(c, k * 13.0));
  float clump = vnoise(vec3(px / (uGrain * 2.5), k * 7.0));
  float thr = g * 0.78 + clump * 0.22;
  float mot = fbm(vec3(px * 0.011, k * 3.7));
  dens *= 1.0 + uMottle * (mot - 0.47) * 1.5;
  // fine uneven roller pressure
  dens *= 1.0 + uMottle * 0.25 * (vnoise(vec3(px * 0.35, k)) - 0.5);
  return step(thr, dens * uDensity);
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();

  float lit = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float hemi = 0.5 + 0.5 * s.N.y;
  float fres = 1.0 - s.ndv;
  float spec = smoothstep(0.88, 0.97, s.ndh);

  // each ink sees the form from a slightly different place
  vec2 o1 = vec2(0.0);
  vec2 o2 = vec2(1.0, 0.55) * uMisreg;
  vec2 o3 = vec2(-0.7, 1.0) * uMisreg;

  float t1 = 1.0 - shiftTo(lit, o1);
  float t2 = 1.0 - shiftTo(lit, o2);
  float t3 = 1.0 - shiftTo(lit, o3);
  float h3 = shiftTo(hemi, o3);

  // ink 1: pink, a pale wash in the light, solid in the dark
  float d1 = 0.16 + 0.95 * smoothstep(0.0, 0.85, t1);
  // ink 2: blue, shadows and a faint rim
  float d2 = 0.95 * smoothstep(0.5, 0.95, t2) + 0.35 * pow(fres, 2.5) * (0.4 + t2);
  // ink 3: yellow glow from above, gives way in deep shadow
  float d3 = (0.05 + 0.55 * h3 * h3) * (1.0 - smoothstep(0.5, 0.95, t3));

  // paper shows through at the highlight
  float keep = 1.0 - spec;
  d1 *= keep; d2 *= keep; d3 *= keep;

  float c1 = plate(d1, px + o1, 1.0);
  float c2 = plate(d2, px + o2, 2.0);
  float c3 = plate(d3, px + o3, 3.0);

  // inks overprint by multiplication, on off-white paper with a little tooth
  vec3 col = uPaper * (0.97 + 0.05 * vnoise(vec3(px * 0.8, 9.0)));
  col *= mix(vec3(1.0), uInk3, c3);
  col *= mix(vec3(1.0), uInk1, c1);
  col *= mix(vec3(1.0), uInk2, c2);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
