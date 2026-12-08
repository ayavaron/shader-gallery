import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'rainbow-mist',
  name: 'Rainbow Mist',
  family: 'Light & optics',
  tagline: 'Forms made of lit mist: a double rainbow hangs in the scene opposite the light, ice halos ring it when you look toward it',
  concepts: ['scattering-angle bows (42 and 51 degrees from the antisolar point)', "Alexander's dark band", 'supernumerary fringes', '22 and 46 degree ice halos and corona when back-lit', 'soft cel mist body', 'form and fbm droplet wobble'],
  perf: 'Light: one fbm; the rest is arithmetic on one angle.',
  background: '#33415e',
  floor: { uMist: '#7f8fae', uShade: '#46557a', uWrap: 0.0, uBow: 0.8 },
  params: {
    uMist: { type: 'color', value: '#b4c1d8', label: 'Lit mist' },
    uShade: { type: 'color', value: '#53658f', label: 'Shaded mist' },
    uBow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Rainbow strength' },
    uAngle: { type: 'float', value: 27.0, min: 10, max: 70, step: 0.5, label: 'Bow radius (deg)' },
    uWidth: { type: 'float', value: 5.0, min: 1, max: 14, step: 0.1, label: 'Bow width (deg)' },
    uSecondary: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Second bow' },
    uHalo: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Ice halos (back-lit)' },
    uWrap: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.02, label: 'Bend over forms' },
    uFog: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.02, label: 'Mist wobble' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uMist;
uniform vec3 uShade;
uniform float uBow;
uniform float uAngle;
uniform float uWidth;
uniform float uSecondary;
uniform float uHalo;
uniform float uWrap;
uniform float uFog;

// 0 = violet ... 1 = red
vec3 spectrum(float t) {
  t = clamp(t, 0.0, 1.0);
  float r = smoothstep(0.42, 0.78, t) + 0.45 * (1.0 - smoothstep(0.0, 0.22, t));
  float g = clamp(1.0 - abs(t - 0.52) * 2.7, 0.0, 1.0);
  float b = 1.0 - smoothstep(0.18, 0.55, t);
  return vec3(r, g * 0.95, b);
}

void main() {
  NPR s = nprSetup();

  // angle between the line of sight and the light: 0 = light behind the eye, 180 = looking into it
  float theta = degrees(acos(clamp(dot(s.V, s.L), -1.0, 1.0)));
  float mist = fbm(vObjPos * 1.5 + vec3(0.0, uTime * 0.04, 0.0)) - 0.47;
  float bend = mist * uFog * 9.0 + (0.5 - s.ndv) * uWrap * 12.0;
  float th = theta + bend;

  // soft cel body: two tones of mist with a hazy rim
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float tone = smoothstep(0.32, 0.5, wrap + mist * 0.12) * 0.6 + smoothstep(0.62, 0.86, wrap + mist * 0.12) * 0.4;
  vec3 col = mix(uShade, uMist, tone);
  col += (uMist - col) * pow(1.0 - s.ndv, 2.5) * 0.45;
  float lit = 0.3 + 0.7 * smoothstep(-0.25, 0.45, s.ndl);

  // primary bow: violet inside, red outside
  float t1 = (th - uAngle) / uWidth;
  float w1 = clamp(1.0 - t1 * t1, 0.0, 1.0);
  vec3 bow = spectrum(t1 * 0.5 + 0.5) * w1 * w1;
  // supernumerary fringes just inside it
  float inner = (uAngle - uWidth - th) / uWidth;
  float sup = step(0.0, inner) * exp(-inner * 1.6);
  bow += mix(vec3(0.75, 0.3, 0.7), vec3(0.3, 0.8, 0.5), 0.5 + 0.5 * sin(inner * 9.0)) * sup * 0.4 * (0.5 - 0.5 * cos(inner * 9.0));
  // secondary bow: wider, fainter, colours reversed
  float c2 = uAngle + uWidth * 2.9;
  float t2 = (th - c2) / (uWidth * 1.35);
  float w2 = clamp(1.0 - t2 * t2, 0.0, 1.0);
  bow += spectrum(0.5 - t2 * 0.5) * w2 * w2 * uSecondary * 0.55;

  // the sky is brighter inside the primary and darkest between the two bows
  float inside = 1.0 - smoothstep(uAngle - uWidth * 1.2, uAngle - uWidth * 0.2, th);
  float alex = smoothstep(uAngle + uWidth * 0.6, uAngle + uWidth * 1.1, th) * (1.0 - smoothstep(c2 - uWidth * 1.3, c2 - uWidth * 0.6, th));
  col *= 1.0 + 0.16 * inside * uBow - 0.22 * alex * uBow * uSecondary;

  // looking toward the light: corona, 22 and 46 degree ice halos (red inner edge, pale outside)
  float phi = 180.0 - theta - bend * 0.5;
  float h22 = smoothstep(20.0, 22.5, phi) * exp(-max(phi - 22.5, 0.0) / 5.0);
  float h46 = smoothstep(43.0, 46.5, phi) * exp(-max(phi - 46.5, 0.0) / 7.0);
  vec3 halo = mix(vec3(1.0, 0.45, 0.25), vec3(0.85, 0.93, 1.0), smoothstep(21.0, 25.0, phi)) * h22;
  halo += mix(vec3(1.0, 0.5, 0.3), vec3(0.8, 0.9, 1.0), smoothstep(44.5, 49.0, phi)) * h46 * 0.6;
  float cor = exp(-phi / 5.0);
  halo += mix(vec3(0.9, 0.5, 0.3), vec3(0.9, 0.95, 1.0), smoothstep(0.25, 0.7, cor)) * cor * 0.9;

  // screen blend so the mist never blows out
  vec3 add = clamp(bow * uBow * 0.85 * lit + halo * uHalo * 0.6, 0.0, 1.0);
  col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - add);

  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
