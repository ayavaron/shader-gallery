import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'screenprint-pop',
  name: 'Screenprint Pop',
  family: 'Print & graphic',
  tagline: 'Warhol-style flat colour blocks, region by region, with an off-register black layer',
  concepts: ['posterised 3-tone bands', 'object-space regions with colour schemes', 'misregistered colour and key plates', 'contour key line', 'rim reflected-light band', 'screen-mesh ink grit'],
  perf: 'Cheap: one fbm and a few smoothsteps per pixel.',
  background: '#f4f0e6',
  floor: { uKey: 0.0, uFade: 0.82, uRegionScale: 0.18, uOffset: 3.0 },
  params: {
    uPaper: { type: 'color', value: '#f6f1e4', label: 'Paper' },
    uInk: { type: 'color', value: '#16121f', label: 'Black layer' },
    uOffset: { type: 'float', value: 9.0, min: 0, max: 30, step: 0.5, label: 'Off-register (px)' },
    uRegionScale: { type: 'float', value: 0.7, min: 0.1, max: 2.5, step: 0.02, label: 'Region size' },
    uScheme: { type: 'float', value: 0.0, min: 0, max: 5, step: 1, label: 'Colour scheme' },
    uKey: { type: 'float', value: 0.28, min: 0, max: 0.6, step: 0.01, label: 'Black shadow cut-off' },
    uFade: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.02, label: 'Fade to paper' },
    uGrit: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Ink grit' },
    uOutlineColor: { type: 'color', value: '#16121f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 5, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uInk;
uniform float uOffset;
uniform float uRegionScale;
uniform float uScheme;
uniform float uKey;
uniform float uFade;
uniform float uGrit;

// six schemes of (light, mid, dark), as sRGB
const vec3 SCHEME[18] = vec3[18](
  vec3(1.00, 0.88, 0.20), vec3(1.00, 0.25, 0.62), vec3(0.45, 0.10, 0.62),
  vec3(0.30, 0.95, 0.88), vec3(0.10, 0.52, 1.00), vec3(0.13, 0.12, 0.55),
  vec3(1.00, 0.72, 0.25), vec3(1.00, 0.22, 0.18), vec3(0.55, 0.06, 0.25),
  vec3(0.76, 0.97, 0.35), vec3(0.08, 0.72, 0.42), vec3(0.03, 0.34, 0.38),
  vec3(1.00, 0.95, 0.65), vec3(1.00, 0.55, 0.78), vec3(0.28, 0.20, 0.70),
  vec3(0.50, 0.98, 1.00), vec3(1.00, 0.42, 0.02), vec3(0.22, 0.05, 0.45)
);

float shiftTo(float v, vec2 offPx) {
  float d = dot(vec2(dFdx(v), dFdy(v)), offPx * uDpr);
  return v + clamp(d, -0.35, 0.35);
}
float band(float v, float th) {
  float w = fwidth(v) * 0.8 + 1e-4;
  return smoothstep(th - w, th + w, v);
}

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();

  float lit = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float fres = 1.0 - s.ndv;
  float spec = s.ndh;
  float reg = fbm(vObjPos * uRegionScale + 4.0);

  // the colour plate is printed shifted one way, the black key the other
  vec2 oc = vec2(0.6, -0.8) * uOffset;
  vec2 ok = vec2(-0.6, 0.8) * uOffset;

  float lc = shiftTo(lit, oc);
  float rc = shiftTo(reg, oc);
  float lk = shiftTo(lit, ok);

  // colour block: region picks the scheme, tone picks the colour
  float rq = clamp(floor((rc - 0.3) * 11.0), 0.0, 3.0);
  int sch = int(mod(rq * 2.0 + floor(uScheme + 0.5), 6.0));
  vec3 cL = srgbToLinear(SCHEME[sch * 3]);
  vec3 cM = srgbToLinear(SCHEME[sch * 3 + 1]);
  vec3 cD = srgbToLinear(SCHEME[sch * 3 + 2]);

  float b1 = band(lc, 0.42);
  float b2 = band(lc, 0.84);
  vec3 col = mix(mix(cD, cM, b1), cL, b2);

  // reflected-light rim on the dark side
  float rim = band(shiftTo(fres, oc), 0.72) * (1.0 - band(lc, 0.45));
  col = mix(col, cL, rim);

  col = mix(col, uPaper, uFade);

  // paper-white highlight shape
  float hl = band(spec, 0.975);
  col = mix(col, uPaper, hl * (1.0 - uFade));

  // black layer: deep-shadow shape plus a contour key line
  float shadowK = 1.0 - band(lk, uKey);
  float lw = 0.018 + fwidth(lk) * 0.9;
  float contour = (1.0 - smoothstep(lw * 0.5, lw, abs(lk - 0.84))) * step(0.001, uKey);
  float key = max(shadowK, contour * 0.95);
  col = mix(col, uInk, key);

  // silkscreen mesh: slight density variation and pinholes
  float grit = vnoise(vec3(px * 0.7, 2.0)) * 0.6 + vnoise(vec3(px * 0.18, 5.0)) * 0.4;
  col *= 1.0 - uGrit * 0.14 * grit;
  float pin = step(0.997, hash13(vec3(floor(px / 1.5), 7.0)));
  col = mix(col, uPaper, pin * uGrit * 0.8);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
