import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'xerox-line',
  name: 'Xerox Line',
  family: 'Cel animation',
  tagline: 'The animator\'s pencil photocopied straight onto the cel: scratchy thick-and-thin toner lines with dropouts, a rough second contour and hatching that boil on twos, and flat paint that misses the line',
  concepts: ['pixel-distance contour, construction and terminator lines from N.V and N.L derivatives', 'toner breakup: line profile eroded by grain and dropout noise', 'form-following pencil hatching in shadow', 'flat fills shifted by a first-order screen-space misregistration', 'everything re-drawn per drawing on twos (boil)', 'stray toner specks near lines'],
  perf: 'Moderate: eight value noises and a few hashes.',
  background: '#d9cdb1',
  floor: { uPaint: '#b9b497', uVariety: 0, uSketch: 0.0, uLineW: 0.0, uMisreg: 0 },
  params: {
    uPaint: { type: 'color', value: '#c9523f', label: 'Paint' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hue variety per object' },
    uShade: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Shadow paint depth' },
    uLine: { type: 'color', value: '#231d1b', label: 'Toner' },
    uLineW: { type: 'float', value: 4.0, min: 0, max: 8, step: 0.1, label: 'Line weight' },
    uBreak: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Toner breakup' },
    uSketch: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Rough lines and hatching' },
    uBoil: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Line boil' },
    uMisreg: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Paint misregistration' },
    uPaper: { type: 'color', value: '#e4dac2', label: 'Bare cel over background' },
    uOutlineColor: { type: 'color', value: '#231d1b', label: 'Outer line' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 8, step: 0.1, label: 'Outer line (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uPaint;
uniform float uVariety;
uniform float uShade;
uniform vec3 uLine;
uniform float uLineW;
uniform float uBreak;
uniform float uSketch;
uniform float uBoil;
uniform float uMisreg;
uniform vec3 uPaper;

vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a), sa = sin(a);
  return max(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0);
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;
  float fr = floor(uTime * 12.0);                  // a new drawing every two frames
  vec3 jf = hash33(vec3(fr, 1.0, 4.0));
  vec3 jb = (jf - 0.5) * uBoil * 3.0;              // every drawing is traced a little differently
  float Sd = uResolution.y / 400.0;                // device px per design px
  vec2 dp = gl_FragCoord.xy / Sd;                  // design px
  vec3 p = vObjPos;

  float wobA = vnoise(p * 2.6 + jb) - 0.5;
  float wobB = vnoise(p * 6.5 + jb.zxy + 2.0);
  float brk = vnoise(p * 10.0 + jb.yzx + 1.0);

  // ---- the pencil drawing ----
  float e = s.ndv;
  vec2 ge = vec2(dFdx(e), dFdy(e));
  float a = e / max(length(ge), 1e-5) / Sd;        // design px in from the turning edge
  // contour: thick-and-thin
  float cw = uLineW * (0.9 + 2.2 * wobB);
  float cont = clamp(1.0 - (a + wobA * 2.0) / max(cw, 1e-3), 0.0, 1.0) * step(0.01, uLineW);
  // the rough underdrawing: a second, lighter stroke wandering just inside
  float ro = 13.0 + wobA * 18.0 + (wobB - 0.5) * 8.0;
  float rough = clamp(1.0 - abs(a - ro) / 2.4, 0.0, 1.0) * smoothstep(0.25, 0.5, brk) * uSketch;
  // terminator, drawn as a line for the painters to follow
  float t = s.ndl + wobA * 0.14;
  vec2 gt = vec2(dFdx(t), dFdy(t));
  float ta = abs(t - 0.05) / max(length(gt), 1e-5) / Sd;
  float term = clamp(1.0 - ta / max(uLineW * 0.42, 1e-3), 0.0, 1.0) * step(0.01, uLineW);
  // hatching in the shadow, bending a little round the form
  vec2 nV = (viewMatrix * vec4(s.N, 0.0)).xy;
  const vec2 hd = vec2(0.78, 0.62);
  const vec2 hn = vec2(-0.62, 0.78);
  float hu = dot(dp, hn) / 7.0 + dot(nV, hn) * 2.2 + wobA * 1.2;
  float hprof = clamp(1.0 - abs(fract(hu) - 0.5) * 2.0 * 7.0 / 1.9, 0.0, 1.0);
  float hrun = vnoise(vec3(dot(dp, hd) * 0.03, floor(hu) * 0.71, 1.0 + jf.x * 3.0));
  float hatch = hprof * smoothstep(0.38, 0.52, hrun) * smoothstep(-0.02, -0.28, t + (wobB - 0.5) * 0.3) * uSketch;
  // a second, sparser set the other way where the form starts to turn from the light
  const vec2 hd2 = vec2(0.93, -0.37);
  const vec2 hn2 = vec2(0.37, 0.93);
  float hu2 = dot(dp, hn2) / 11.0 + dot(nV, hn2) * 2.2 - wobA * 1.2;
  float hprof2 = clamp(1.0 - abs(fract(hu2) - 0.5) * 2.0 * 11.0 / 1.7, 0.0, 1.0);
  float hrun2 = vnoise(vec3(dot(dp, hd2) * 0.025, floor(hu2) * 0.83, 2.0 + jf.y * 3.0));
  hatch = max(hatch, hprof2 * smoothstep(0.50, 0.62, hrun2) * smoothstep(0.42, 0.18, t + (wobB - 0.5) * 0.4) * uSketch * 0.9);

  // ---- toner: the Xerox only holds the dense part of a pencil line ----
  float grain = hash13(vec3(floor(dp / 1.4), fr));
  float clump = vnoise(vec3(dp / 3.6, 1.0 + jf.y * 3.0));
  float lineV = max(max(cont, term * 0.9), max(rough * 0.72, hatch * 0.8));
  float drop = smoothstep(0.50, 0.85, brk);
  float v = lineV - uBreak * (0.34 * (grain - 0.3) + 0.30 * (clump - 0.3) + 0.55 * drop);
  float toner = smoothstep(0.16, 0.34, v);
  // stray specks of toner fused near the lines
  float halo = clamp(1.0 - a / 16.0, 0.0, 1.0);
  toner = max(toner, step(1.0 - (0.0006 + 0.03 * halo) * uBreak, hash13(vec3(floor(dp / 2.0), fr + 9.0))) * 0.85);

  // ---- ink and paint, laid in on the back and never quite in register ----
  vec2 reg = Sd * uMisreg * (vec2(7.0, -4.5) + (jf.xy - 0.5) * 3.0 * uBoil);
  float eS = e - dot(ge, reg);
  float painted = smoothstep(-0.7, 0.7, eS / max(length(ge), 1e-5));
  float tS = s.ndl - dot(vec2(dFdx(s.ndl), dFdy(s.ndl)), reg * 1.3) + 0.03;
  float w = fwidth(tS) * 0.75 + 0.002;
  float lit = smoothstep(0.05 - w, 0.05 + w, tS);
  vec3 paint = hueTurn(uPaint, (0.54 * o.x - 1.55 * o.z) * uVariety);
  vec3 col = mix(paint * mix(vec3(1.0), vec3(0.50, 0.42, 0.50), uShade), paint, lit);
  col *= 1.0 + 0.04 * (jf.z - 0.5) * uBoil + 0.05 * (vnoise(p * 1.8) - 0.5);
  col = mix(uPaper, col, painted);

  col = mix(col, uLine, toner);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
