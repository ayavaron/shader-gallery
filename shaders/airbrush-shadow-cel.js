import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'airbrush-shadow-cel',
  name: 'Airbrush & Shadow Cels',
  family: 'Cel animation',
  tagline: 'Feature-film effects passes: two hard shadow cels shot at part exposure so they darken twice where they cross, a painted highlight shape, and a spattered airbrush glow burnt in along the rims',
  concepts: ['flat paint with a self-colour ink line', 'two hard shadow shapes from two light directions, multiplied at part exposure', 'double-exposure ghost edge from a derivative-shifted second pass', 'hard highlight cel with a hot core', 'fresnel airbrush glow, screen-blended', 'stippled spatter and droplets where the airbrush fades', 'register and exposure hopping on twos'],
  perf: 'Light: two value noises and a few hashes.',
  background: '#252b47',
  floor: { uPaint: '#5a658f', uVariety: 0, uHighlight: 0, uGlowAmt: 0.2, uSecond: 0, uSpatter: 0 },
  params: {
    uPaint: { type: 'color', value: '#ee8a3a', label: 'Paint' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hue variety per object' },
    uShadowTint: { type: 'color', value: '#5d4f94', label: 'Shadow cel colour' },
    uExposure: { type: 'float', value: 0.62, min: 0, max: 1, step: 0.01, label: 'Shadow exposure' },
    uSecond: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Second shadow cel' },
    uGhost: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Double-exposure ghost' },
    uHighlight: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Highlight cel' },
    uGlow: { type: 'color', value: '#ffd9a0', label: 'Airbrush glow' },
    uGlowAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Glow strength' },
    uSpatter: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Airbrush spatter' },
    uOutlineColor: { type: 'color', value: '#120f1c', label: 'Ink' },
    uOutlineWidth: { type: 'float', value: 2.0, min: 0, max: 8, step: 0.1, label: 'Ink outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uPaint;
uniform float uVariety;
uniform vec3 uShadowTint;
uniform float uExposure;
uniform float uSecond;
uniform float uGhost;
uniform float uHighlight;
uniform vec3 uGlow;
uniform float uGlowAmt;
uniform float uSpatter;

vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a), sa = sin(a);
  return max(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0);
}
// a hard-edged cel shape shot twice, the second pass a few pixels out of register
float twiceShot(float t, float thr, vec2 shift) {
  float w = fwidth(t) * 0.75 + 0.002;
  float t2 = t - dot(vec2(dFdx(t), dFdy(t)), shift);
  return 0.5 * ((1.0 - smoothstep(thr - w, thr + w, t)) + (1.0 - smoothstep(thr - w, thr + w, t2)));
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;
  float fr = floor(uTime * 12.0);                  // on twos
  vec3 jf = hash33(vec3(fr, 6.0, 2.0));
  float Sd = uResolution.y / 400.0;                // device px per design px
  vec2 dp = gl_FragCoord.xy / Sd;
  vec3 p = vObjPos;

  vec3 paint = hueTurn(uPaint, (0.54 * o.x - 1.55 * o.z) * uVariety);
  vec3 col = paint;
  // self-colour ink line
  float a = s.ndv / max(fwidth(s.ndv), 1e-5) / Sd;
  float line = 1.0 - smoothstep(1.0, 2.4, a);

  // shadow cels: each drawn by hand, so the edge wanders a little per drawing
  float wob = (vnoise(p * 2.4 + jf * 1.5) - 0.5) * 0.10;
  vec2 ghost = Sd * uGhost * (vec2(3.0, 1.8) + (jf.xy - 0.5) * 2.0);
  float mA = twiceShot(s.ndl + wob, 0.10, ghost);
  // the second cel belongs to another light, swung round and dropped
  const float cr = 0.42, sr = 0.91;
  vec3 L2 = normalize(vec3(cr * s.L.x - sr * s.L.z, s.L.y * 0.35 + 0.75, sr * s.L.x + cr * s.L.z));
  float wob2 = (vnoise(p * 2.0 + jf.zxy * 1.5 + 3.0) - 0.5) * 0.10;
  float mB = twiceShot(dot(s.N, L2) + wob2, 0.02, -ghost.yx) * uSecond;
  col *= mix(vec3(1.0), uShadowTint * 1.6, uExposure * mA);
  col *= mix(vec3(1.0), uShadowTint.brg * 1.9, uExposure * 0.8 * mB);

  // highlight cel: a lighter fill with a hot core, only where no shadow cel covers it
  float hl = pow(s.ndh, 22.0) + wob;
  float hw = fwidth(hl) * 0.75 + 0.004;
  float open = (1.0 - mA) * uHighlight;
  col = mix(col, mix(paint, vec3(1.0, 0.96, 0.88), 0.5), smoothstep(0.30 - hw, 0.30 + hw, hl) * open);
  col = mix(col, vec3(1.0, 0.97, 0.92), smoothstep(0.78 - hw, 0.78 + hw, hl) * open * 0.9);

  col = mix(col, paint * 0.16, line * 0.9);

  // airbrush pass: soft glow along the rims facing the lamp and around the highlight, exposed on top
  float rim = pow(1.0 - s.ndv, 2.0);
  float facing = smoothstep(-0.9, 0.35, s.ndl);
  float against = 1.0 + 0.9 * smoothstep(0.1, -0.5, dot(s.V, s.L));   // contre-jour: the spray is heavier
  float g = clamp((rim * (0.25 + 0.75 * facing) * 1.25 * against + 0.30 * pow(s.ndh, 5.0) * uHighlight) * uGlowAmt, 0.0, 1.0);
  // an airbrush lays down dots: fine stipple where the spray thins, and a few fat droplets
  float fade = 4.0 * g * (1.0 - g);
  float stip = hash13(vec3(floor(dp / 1.5), fr));
  float gs = g + (stip - 0.5) * 0.9 * fade * uSpatter * g;
  vec2 cell = floor(dp / 7.0);
  vec3 ch = hash33(vec3(cell, fr * 0.5 + 3.0));
  float dr = length(fract(dp / 7.0) - 0.25 - 0.5 * ch.xy) * 7.0;
  float drop = (1.0 - smoothstep(0.6 + 1.6 * ch.z - 0.6, 0.6 + 1.6 * ch.z + 0.6, dr))
             * step(1.0 - 0.55 * smoothstep(0.03, 0.3, g) * (1.0 - g), hash13(vec3(cell, 4.0 + fr)));
  gs = clamp(gs + drop * 0.45 * uSpatter, 0.0, 1.0);
  col = 1.0 - (1.0 - col) * (1.0 - uGlow * gs);

  // each frame gets a slightly different exposure
  col *= 1.0 + 0.04 * (jf.z - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
