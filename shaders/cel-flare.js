import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cel-flare',
  name: 'Cel Flare',
  family: 'Cel animation',
  tagline: 'Flat ink-and-paint under a sheet of acetate that catches the rostrum lamps: a glare band, Newton rings where the cel is pressed flat, and dust and scratches lit up inside the sheen',
  concepts: ['two-tone ink and paint with a painted highlight shape', 'pixel-width fresnel ink line', 'screen-space glare band bent by a buckled-sheet height field', 'thin-film Newton rings from the same height field', 'veiling colour shift toward the lamp colour', 'dust per drawing (on twos) and persistent platen scratches'],
  perf: 'Light: five value noises, a few hashes and one segment distance.',
  background: '#4c5a73',
  floor: { uPaint: '#7f8b93', uVariety: 0, uInk: 0, uHighlight: 0 },
  params: {
    uPaint: { type: 'color', value: '#e2553a', label: 'Paint' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hue variety per object' },
    uHighlight: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Painted highlight' },
    uInk: { type: 'float', value: 2.0, min: 0, max: 6, step: 0.1, label: 'Inside ink line' },
    uGlare: { type: 'color', value: '#d9ecff', label: 'Glare colour' },
    uGlareAmt: { type: 'float', value: 0.75, min: 0, max: 1.5, step: 0.01, label: 'Glare strength' },
    uGlareAngle: { type: 'float', value: 0.62, min: -1.57, max: 1.57, step: 0.01, label: 'Glare angle' },
    uBuckle: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Cel buckle' },
    uRings: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Newton rings' },
    uDust: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Dust and scratches' },
    uOutlineColor: { type: 'color', value: '#15121a', label: 'Ink' },
    uOutlineWidth: { type: 'float', value: 2.2, min: 0, max: 8, step: 0.1, label: 'Ink outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uPaint;
uniform float uVariety;
uniform float uHighlight;
uniform float uInk;
uniform vec3 uGlare;
uniform float uGlareAmt;
uniform float uGlareAngle;
uniform float uBuckle;
uniform float uRings;
uniform float uDust;

vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a), sa = sin(a);
  return max(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0);
}
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;
  float fr = floor(uTime * 12.0);              // shot on twos
  vec3 jf = hash33(vec3(fr, 3.0, 7.0));        // what changes with each new cel
  float Hs = uResolution.y / uDpr;
  float S = Hs / 400.0;
  vec2 px = screenPx();
  vec2 q = px / Hs;

  // ---- ink and paint ----
  vec3 paint = hueTurn(uPaint, (0.54 * o.x - 1.55 * o.z) * uVariety);
  float wob = (vnoise(vObjPos * 3.0 + jf * 2.0) - 0.5) * 0.07;
  float t = s.ndl + wob;
  float w = fwidth(t) * 0.75 + 0.002;
  float lit = smoothstep(0.06 - w, 0.06 + w, t);
  vec3 shadowPaint = paint * mix(vec3(1.0), vec3(0.30, 0.26, 0.48), 0.6);
  vec3 col = mix(shadowPaint, paint, lit);
  float hs = pow(s.ndh, 36.0) + wob;
  float hw = fwidth(hs) * 0.75 + 0.004;
  col = mix(col, mix(paint, vec3(1.0, 0.97, 0.9), 0.55), smoothstep(0.5 - hw, 0.5 + hw, hs) * lit * uHighlight);
  // inked line a constant few pixels inside every turning edge
  float e = s.ndv;
  float a = e / max(fwidth(e), 1e-4) / uDpr;
  float ink = (1.0 - smoothstep(uInk * S - 0.8, uInk * S + 0.8, a + wob * 20.0 * S)) * step(0.01, uInk);
  col = mix(col, vec3(0.012, 0.010, 0.016), ink);

  // ---- the acetate on top ----
  col *= vec3(0.95, 0.94, 0.90);               // a stack of cels is never quite clear
  // the sheet does not lie flat: a slow height field that settles differently under the platen each drawing
  float buck = vnoise(vec3(q * 1.7, 1.0 + jf.x * 0.5));
  float buck2 = vnoise(vec3(q * 4.3 + 2.0, 4.0 + jf.y * 0.4));
  float bend = ((buck - 0.5) + (buck2 - 0.5) * 0.35) * uBuckle;

  // glare band: the lamp's reflection, a soft stripe across the frame that the buckle bends
  vec2 gd = vec2(cos(uGlareAngle), sin(uGlareAngle));
  float slide = 0.035 * clamp(uLightPos.x - uLightPos.z, -6.0, 6.0);
  float d = dot(q - vec2(0.8, 0.5), gd) - slide + bend * 0.45;
  float band = exp(-d * d / 0.022);
  float band2 = exp(-(d - 0.34) * (d - 0.34) / 0.0016) * 0.55;   // second lamp, thinner
  float glare = clamp((band + band2) * uGlareAmt, 0.0, 1.0);

  // Newton rings: interference where two cels press together, contours of the same height field
  float press = smoothstep(0.52, 0.74, vnoise(vec3(q * 2.1 + 5.0, 2.0 + jf.z * 0.3)));
  float ph = (buck * 1.0 + buck2 * 0.25) * 16.0;
  vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (ph + vec3(0.0, 0.33, 0.67)));
  col += (rainbow - 0.5) * uRings * press * (0.24 + 0.5 * glare) * (0.35 + luma(col));

  // dust: a fresh scatter on every cel, so it hops on twos
  float cs = 13.0 * S;
  vec2 dc = floor(px / cs);
  vec3 dh = hash33(vec3(dc, fr));
  vec2 dp = (fract(px / cs) - 0.2 - 0.6 * dh.xy) * cs;
  float rad = (0.8 + 2.2 * dh.z * dh.z) * S;
  float speck = (1.0 - smoothstep(rad - 0.7, rad + 0.7, length(dp)))
              * step(1.0 - 0.06 * uDust, hash13(vec3(dc, fr + 0.5)));
  // hairs and scratches: these live on the platen glass, so they stay put
  float hc = 62.0 * S;
  vec2 hcI = floor(px / hc);
  vec3 hh = hash33(vec3(hcI, 11.0));
  vec3 hh2 = hash33(vec3(hcI, 23.0));
  vec2 hp = fract(px / hc) * hc;
  vec2 ha = (0.2 + 0.6 * hh.xy) * hc;
  float ang = hh.z * 6.2832;
  vec2 hb = ha + vec2(cos(ang), sin(ang)) * hc * (0.15 + 0.3 * hh2.x);
  vec2 bow = vec2(-sin(ang), cos(ang)) * sin(dot(hp - ha, vec2(cos(ang), sin(ang))) / hc * 9.0) * 2.0 * S;
  float sd = segDist(hp + bow, ha, hb);
  float scratch = (1.0 - smoothstep(0.5 * S, 0.5 * S + 1.1, sd)) * step(1.0 - 0.38 * uDust, hh2.y);

  // where the cel catches the light everything lifts toward the lamp colour and the dirt lights up
  col = mix(col, uGlare, glare * 0.72);
  float dirtLit = smoothstep(0.08, 0.5, glare);
  col = mix(col, col * 0.45, speck * (1.0 - dirtLit) * 0.7);
  col += uGlare * (speck * dirtLit * 0.6 + scratch * (0.10 + 0.75 * dirtLit));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
