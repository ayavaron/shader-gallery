import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mj-ink-bleed',
  name: 'Bleeding Ink Line',
  family: 'Early Midjourney',
  tagline: 'Every drawn line bleeds: ink wicks out of the contours in capillary fingers, the lines are drawn twice and slip, pool into blots where they meet, split into teal and violet at the bleed front and sit in a damp halo on clean paper',
  concepts: ['silhouette, shade edge and wandering strokes as ink line fields', 'capillary fingers: bleed reach driven by noise of the screen-space normal direction, so it runs across the line', 'slipped, fainter second copy of every line', 'blots where lines widen, cross or turn', 'ink chromatography at the bleed front with a dried tide line', 'damp halo round the whole line network', 'floor of loose bleeding strokes and contour loops'],
  perf: 'Moderate: about thirteen value-noise per pixel (objects), about twelve value-noise (floor).',
  background: '#3fa39b',
  floor: { uPaper: '#67b5ad', uContour: 0.0, uStrokes: 0.0, uRings: 1.0 },
  params: {
    uPaper: { type: 'color', value: '#f6ece4', label: 'Paper' },
    uInk: { type: 'color', value: '#0a0b11', label: 'Ink' },
    uFringeA: { type: 'color', value: '#2b8fa3', label: 'Bleed, near the line' },
    uFringeB: { type: 'color', value: '#b877d6', label: 'Bleed front' },
    uContour: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Contour weight' },
    uFeather: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Capillary fingers' },
    uDouble: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Doubled lines' },
    uBlot: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Blots / pooling' },
    uStrokes: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Inner strokes' },
    uRings: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Loose strokes (floor)' },
    uOutlineColor: { type: 'color', value: '#0a0b11', label: 'Ink line' },
    uOutlineWidth: { type: 'float', value: 1.3, min: 0, max: 4, step: 0.1, label: 'Ink line (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uFringeA;
uniform vec3 uFringeB;
uniform float uContour;
uniform float uFeather;
uniform float uDouble;
uniform float uBlot;
uniform float uStrokes;
uniform float uRings;

// bleed of a line: 1 on the line, falling to 0 at 'reach' on the side it wicks into (d < 0)
// and much sooner on the other side
float mjBleed(float d, float reach) {
  float side = d < 0.0 ? reach : reach * 0.3;
  float t = clamp(1.0 - abs(d) / max(side, 1e-4), 0.0, 1.0);
  return t * t;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec2 px = screenPx();
  float seed = dot(modelMatrix[3].xyz, vec3(1.3, 0.7, 2.1));

  float core = 0.0;    // solid ink
  float faint = 0.0;   // the slipped second copy, greyer
  float B = 0.0;       // dilute ink that has wicked into the paper
  float halo = 0.0;    // damp paper round the lines
  float grainy = vnoise(p * 48.0);

  if (uContour > 0.001 || uStrokes > 0.001) {
    float n1 = vnoise(p * 1.9 + 2.0) * 0.65 + vnoise(p * 4.1 + 6.0) * 0.35 - 0.5;
    float n2 = vnoise(p * 6.5 + 4.0) - 0.5;
    float creep = 1.0 + 0.12 * sin(uTime * 0.4 + n1 * 9.0);

    // capillary fingers: noise of the normal's screen direction is constant along the way the ink
    // travels and changes quickly along the line, so the bleed breaks into fingers across it
    vec3 nv = (viewMatrix * vec4(s.N, 0.0)).xyz;
    vec2 nd = nv.xy / (length(nv.xy) + 0.04);
    float f1 = vnoise(vec3(nd * 7.0, seed));
    float f2 = vnoise(vec3(nd * 19.0, seed + 5.0));
    float f3 = vnoise(vec3(nd.yx * 11.0, seed + 9.0));
    float fing = f1 * f1 * (0.35 + 1.3 * f2);
    // the shade edge wicks along the paper more than toward the centre, so it does not make a starburst
    float f4 = vnoise(p * 8.0 + seed);
    float fingC = mix(f3 * f3 * (0.35 + 1.3 * f2), f4 * f4, 0.65);
    float wet = smoothstep(0.25, 0.6, vnoise(p * 1.3 + 11.0));
    float blot = smoothstep(0.6, 0.78, vnoise(p * 4.6 + 8.0)) * uBlot;

    // 1. the silhouette contour
    float e = 1.0 - s.ndv;
    float ae = fwidth(e) + 1e-4;
    float c0 = 1.0 - uContour * (0.22 + 0.18 * blot) + n1 * 0.16;
    float dA = e - c0;                                   // > 0 on the line, < 0 further in
    float onA = step(0.001, uContour);
    float coreA = smoothstep(0.0, ae * 1.5, dA) * onA;
    float reachA = uFeather * creep * (0.05 + (0.25 + 0.75 * wet) * 0.62 * fing) * (1.0 + blot);
    float bleedA = max(coreA, mjBleed(dA, reachA)) * onA;
    halo = max(halo, (1.0 - smoothstep(0.0, 0.62, -dA)) * onA);

    // 2. the same contour drawn again, slipped inward, fainter
    float dB = e - (c0 - 0.13 - 0.16 * (n2 + 0.5) - 0.05 * sin(nd.x * 5.0 + seed));
    float partB = smoothstep(0.3, 0.45, vnoise(p * 2.4 + 9.0)) * uDouble * onA;
    faint = max(faint, (1.0 - smoothstep(0.012, 0.012 + ae, abs(dB))) * partB);
    float bleedB = mjBleed(dB, reachA * 0.6) * partB * 0.6;

    // 3. a line along the edge of the shade, wicking into the shadow side; and its slipped copy
    float tl = s.ndl + 0.1 + n1 * 0.7;
    float at = fwidth(tl) + 1e-4;
    float wC = 0.014 * (1.0 + 5.0 * blot);
    float coreC = (1.0 - smoothstep(wC, wC + at, abs(tl))) * onA;
    float reachC = uFeather * creep * (0.05 + (0.3 + 0.7 * wet) * 0.85 * fingC) * (1.0 + blot);
    float bleedC = mjBleed(tl, reachC) * onA;
    float tl2 = tl + 0.11 + 0.08 * n2;
    faint = max(faint, (1.0 - smoothstep(0.011, 0.011 + at, abs(tl2))) * partB);
    halo = max(halo, (1.0 - smoothstep(0.0, 0.55, abs(tl))) * onA * 0.9);

    // 4. strokes that wander off on their own, each with a small bleed and a slipped copy
    float sv = vnoise(p * 3.1 + n1 * 1.6 + 1.0) - 0.5;
    float as2 = fwidth(sv) + 1e-4;
    float partS = smoothstep(0.42, 0.56, vnoise(p * 1.5 + 6.0 + seed)) * uStrokes * (1.0 - smoothstep(0.03, 0.08, as2));
    float wS = max(0.004 * (1.0 + 6.0 * blot), as2 * 0.7);
    float coreS = (1.0 - smoothstep(wS, wS + as2, abs(sv))) * partS;
    float bleedS = mjBleed(sv, uFeather * (0.012 + 0.09 * grainy * grainy * (0.3 + wet))) * partS;
    faint = max(faint, (1.0 - smoothstep(0.004, 0.004 + as2, abs(sv + 0.03 + 0.02 * n2))) * partS * uDouble);
    halo = max(halo, (1.0 - smoothstep(0.0, 0.11, abs(sv))) * partS * 0.8);

    core = max(max(coreA, coreC), coreS);
    B = max(max(bleedA, bleedB), max(bleedC * 0.9, bleedS * 0.8));
    // pooling: where two bleeds overlap, or a line meets the contour, the ink collects into a blot
    float cross = min(bleedA, bleedC) + min(max(bleedA, bleedC), bleedS);
    B = min(1.0, B + cross * (0.6 + 0.8 * uBlot));
    core = max(core, smoothstep(0.75, 1.0, cross * (0.8 + uBlot)));
  }

  if (uRings > 0.001) {
    // floor: a few loose strokes and contour loops, thin, open, wicking and drawn twice
    vec2 q = p.xy;
    float qpx = 0.5 * (fwidth(q.x) + fwidth(q.y)) + 1e-5;
    float wetF = smoothstep(0.3, 0.65, vnoise(vec3(q * 0.4, 11.0)));
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      // a level line of slow noise is a long wandering curve; a mask leaves only stretches of it
      float sv = vnoise(vec3(q * (0.42 + 0.2 * fi) + fi * 5.3, 1.0 + fi * 3.0)) - 0.5;
      vec2 gs = vec2(dFdx(sv), dFdy(sv));
      float gl = length(gs) + 1e-6;
      float d = sv / gl * qpx;                              // distance to the stroke, in floor units
      float part = smoothstep(0.43, 0.55, vnoise(vec3(q * 0.33 + fi * 9.0, 6.0))) * step(fi * 0.5, uRings);
      // fingers: noise of the direction the ink travels in, so they run across the stroke
      vec2 gd = gs / gl;
      float fa = vnoise(vec3(gd * 9.0 + fi * 3.0, 2.0));
      float fb = vnoise(vec3(q * 2.3, 4.0 + fi));
      float fing = fa * fa * (0.3 + 1.4 * fb);
      float press = vnoise(vec3(q * 1.1 + fi * 4.0, 8.0));   // pen pressure: mostly thin
      float w = max(0.006 + 0.03 * press * press * press, qpx * 0.7);
      float reach = uFeather * (0.05 + (0.3 + 0.7 * wetF) * 1.0 * fing) * (1.0 + 0.1 * sin(uTime * 0.4 + fi * 2.0));
      core = max(core, (1.0 - smoothstep(w, w + qpx, abs(d))) * part);
      B = max(B, mjBleed(d, reach) * part * 0.62);          // capped: the bleed never fills in black
      // the slipped copy, fainter, drifting away from the first
      float d2 = d + 0.07 + 0.09 * (fb - 0.5);
      faint = max(faint, (1.0 - smoothstep(0.005, 0.005 + qpx, abs(d2))) * part * uDouble);
      B = max(B, mjBleed(d2, reach * 0.5) * part * uDouble * 0.3);
      halo = max(halo, (1.0 - smoothstep(0.0, 0.45, abs(d))) * part);
    }
  }

  // paper: clean and barely modelled, so the ink is what you look at
  vec3 col = uPaper * (0.9 + 0.1 * clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0));
  col *= mix(vec3(1.0), uLightColor, 0.5);

  // damp halo: the paper round the lines is greyer and cooler, with a faint rim where it dried
  float rim = smoothstep(0.02, 0.1, halo) * (1.0 - smoothstep(0.1, 0.22, halo));
  col *= mix(vec3(1.0), vec3(0.84, 0.9, 0.93), smoothstep(0.0, 0.5, halo) * 0.75 + rim * 0.5);

  // chromatography: the front of the bleed is only the ink's violet, behind it the teal, then black;
  // a darker tide line marks where the front stopped
  float gr = 0.7 + 0.6 * grainy;
  float front = smoothstep(0.0, 0.12, B) * (1.0 - smoothstep(0.25, 0.6, B));
  float tide = smoothstep(0.0, 0.05, B) * (1.0 - smoothstep(0.05, 0.14, B));
  col *= pow(max(uFringeB, 1e-3), vec3((front * 1.1 + tide * 0.9 + smoothstep(0.25, 0.6, B) * 0.5) * gr));
  col *= pow(max(uFringeA, 1e-3), vec3(smoothstep(0.22, 0.7, B) * 1.6 * gr));
  col = mix(col, uInk, smoothstep(0.6, 0.95, B) * 0.92);
  col = mix(col, mix(col * 0.5, uInk, 0.45), faint * 0.75);
  col = mix(col, uInk, core);

  // paper tooth and slow grain
  col *= 1.0 + 0.1 * (vnoise(vec3(px * 0.7, uTime * 1.0)) - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
