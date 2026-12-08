import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'oil-impasto',
  name: 'Oil Impasto',
  family: 'Painterly',
  tagline: 'Thick knife-laid oil paint whose bristle ridges catch the light, canvas showing where it runs thin',
  concepts: ['object-space stroke dabs, direction per region', 'height field bending the normal (derivative bump)', 'limited palette picked by tone', 'glossy relief highlight', 'screen-space canvas weave in thin paint'],
  perf: 'Moderate: six value-noise per pixel, plus screen derivatives for the bump.',
  background: '#2e3438',
  floor: { uPaint: '#4f6658', uShadow: '#27353d', uLight: '#667a60', uAccent: '#4f5a70', uPatch: 2.2, uBristle: 9, uRelief: 0.7, uThin: 0.16, uGloss: 0.25 },
  params: {
    uPaint: { type: 'color', value: '#cf4a2b', label: 'Body paint' },
    uShadow: { type: 'color', value: '#232c66', label: 'Shadow paint' },
    uLight: { type: 'color', value: '#f4b450', label: 'Light paint' },
    uAccent: { type: 'color', value: '#1f8f86', label: 'Accent dabs' },
    uCanvas: { type: 'color', value: '#d8c7a0', label: 'Canvas' },
    uPatch: { type: 'float', value: 7, min: 1, max: 20, step: 0.1, label: 'Strokes per unit' },
    uRelief: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.05, label: 'Paint relief' },
    uBristle: { type: 'float', value: 26, min: 8, max: 80, step: 1, label: 'Bristle fineness' },
    uThin: { type: 'float', value: 0.28, min: 0, max: 0.8, step: 0.01, label: 'Thin paint (canvas)' },
    uGloss: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.05, label: 'Oil gloss' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPaint;
uniform vec3 uShadow;
uniform vec3 uLight;
uniform vec3 uAccent;
uniform vec3 uCanvas;
uniform float uPatch;
uniform float uRelief;
uniform float uBristle;
uniform float uThin;
uniform float uGloss;

// noise squashed along d: streaks that run in direction d
float streak(vec3 p, vec3 d, float freq, float squash) {
  return vnoise((p - d * dot(p, d) * (1.0 - squash)) * freq);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // regions of the painting are worked in different directions
  float reg = vnoise(p * uPatch * 0.35 + 7.0);
  vec3 d = reg < 0.42 ? vec3(0.80, 0.53, 0.28) : (reg < 0.6 ? vec3(-0.35, 0.62, 0.70) : vec3(0.24, -0.45, 0.86));

  // each stroke is a long dab; bristles leave fine grooves along it
  float dab = streak(p, d, uPatch, 0.2);
  float dab2 = streak(p + 5.3, d, uPatch * 2.3, 0.22);
  float bristle = streak(p, d, uBristle, 0.06);
  float body = dab * 0.65 + dab2 * 0.35;
  // paint piles up toward the middle of a dab and leaves a lip at its edge
  float lip = abs(fract(body * 5.0) - 0.5) * 2.0;
  float h = body * 1.4 + lip * 0.22 + bristle * 0.3;

  // bend the normal by the height's screen-space gradient
  float hs = h * uRelief * 0.03;
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, s.N), r2 = cross(s.N, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dFdx(hs) * r1 + dFdy(hs) * r2);
  grad *= min(1.0, 1.2 * abs(det) / max(length(grad), 1e-9));   // keep region seams from spiking
  vec3 nb = normalize(abs(det) * s.N - grad);
  float ndlB = dot(nb, s.L);

  // limited palette: tone, pushed around by the dabs, picks one of five mixes
  float t = smoothstep(-0.35, 1.15, s.ndl) + (body - 0.5) * 0.62;
  float w = 0.012 + fwidth(t);
  float accN = streak(p + 11.0, d, uPatch * 0.8, 0.25);
  float acc = smoothstep(0.68, 0.72, accN);
  vec3 dark = mix(uShadow, mix(uShadow, uAccent, 0.5), acc);
  vec3 mid = mix(uPaint, mix(uPaint, uAccent, 0.3), acc * step(0.8, accN));
  vec3 col = dark;
  col = mix(col, mix(uShadow, uPaint, 0.6), smoothstep(0.22 - w, 0.22 + w, t));
  col = mix(col, mid, smoothstep(0.42 - w, 0.42 + w, t));
  col = mix(col, mix(uPaint, uLight, 0.55), smoothstep(0.66 - w, 0.66 + w, t));
  col = mix(col, uLight, smoothstep(0.86 - w, 0.86 + w, t));
  col = mix(col, mix(uLight, vec3(1.0, 0.96, 0.85), 0.3), smoothstep(1.02 - w, 1.02 + w, t));
  // half-mixed paint streaks along the bristles
  col *= 0.9 + 0.2 * bristle;

  // relief catches the light, wet oil gleams on the ridges
  col *= clamp(1.0 + 1.3 * (ndlB - s.ndl), 0.6, 1.5);
  float spec = pow(max(dot(nb, s.H), 0.0), 30.0);
  col += uLightColor * spec * uGloss * 0.35;

  // thin paint: the weave shows and only its tops hold pigment
  vec2 px = screenPx();
  float weave = 0.5 + 0.5 * sin(px.x * 1.57) * sin(px.y * 1.57);
  float thick = dab2 * 0.6 + bristle * 0.4 - (1.0 - s.ndv) * 0.2;
  float thin = 1.0 - smoothstep(uThin - 0.08, uThin + 0.08, thick);
  vec3 bare = mix(uCanvas, col, 0.5 + 0.3 * weave) * (0.85 + 0.2 * weave);
  col = mix(col, bare, thin);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
