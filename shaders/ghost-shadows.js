import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ghost-shadows',
  name: 'Ghost Shadows',
  family: 'Depth illusions',
  tagline: 'Shadow-only depth: invisible glass beads, rings and rods hover over the surface, known only by the shadows they drop',
  concepts: ['shadow lookup slid along the light tangent by hover height / N·L', 'three hover heights with height-scaled penumbra', 'bright focal spot inside each bead shadow (reads as glass)', 'bobbing heights so shadows slide and blur', 'tinted shadow with warm paper cel shading', 'hashed 3D cell shapes'],
  perf: 'Cheap: three cell lookups per pixel.',
  background: '#efe9df',
  floor: { uAmount: 0.6, uScale: 1.6, uPaper: '#e4dccf' },
  params: {
    uPaper: { type: 'color', value: '#fbf7ef', label: 'Paper' },
    uShadow: { type: 'color', value: '#5a5fa8', label: 'Shadow tint' },
    uCaustic: { type: 'color', value: '#fff6d8', label: 'Focal light' },
    uScale: { type: 'float', value: 3.6, min: 0.6, max: 8, step: 0.05, label: 'Things per unit' },
    uHover: { type: 'float', value: 0.12, min: 0, max: 0.5, step: 0.005, label: 'Hover height' },
    uBob: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Bobbing' },
    uSoft: { type: 'float', value: 0.6, min: 0, max: 2, step: 0.01, label: 'Penumbra growth' },
    uAmount: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Shadow strength' },
    uGlass: { type: 'float', value: 0.3, min: 0, max: 1.5, step: 0.01, label: 'Focal spots' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uPaper;
uniform vec3 uShadow;
uniform vec3 uCaustic;
uniform float uScale;
uniform float uHover;
uniform float uBob;
uniform float uSoft;
uniform float uAmount;
uniform float uGlass;

// offset from the thing that lives in this cell, and its hashes
vec3 thing(vec3 q, float seed, out vec3 hh) {
  vec3 P = q + seed;
  vec3 c = floor(P);
  hh = hash33(c + seed);
  return P - c - 0.5 - (hh - 0.5) * 0.3;
}

void main() {
  NPR s = nprSetup();
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;
  vec3 Lo = normalize(inverse(mat3(modelMatrix)) * s.L);
  float nl = dot(Lo, nO);
  // where the light ray through this point passes, one unit of height above the surface
  vec3 slide = (Lo - nO * nl) / max(nl, 0.4);
  float facing = smoothstep(0.05, 0.35, s.ndl);

  float dark = 0.0, spot = 0.0;
  vec3 hh;

  // low: small glass beads, crisp
  float h0 = uHover * 0.45 * (1.0 + uBob * 0.5 * sin(uTime * 1.3));
  vec3 p = thing((vObjPos + slide * h0) * uScale * 1.6 + 0.37, 3.1, hh);
  float r = 0.16 + 0.1 * hh.x;
  float b = 0.012 + h0 * uSoft * uScale * 0.5;
  float d = length(p);
  float on = step(0.45, hh.y);
  dark = max(dark, on * (1.0 - smoothstep(r - b, r + b, d)) * 0.85);
  spot += on * (1.0 - smoothstep(0.0, r * 0.4, length(p + slide * 0.03))) * (1.0 - smoothstep(r - b, r + b, d)) * 0.9;

  // middle: rings
  float h1 = uHover * (1.0 + uBob * 0.5 * sin(uTime * 0.9 + 2.0));
  p = thing((vObjPos + slide * h1) * uScale + 0.37, 17.9, hh);
  r = 0.26 + 0.1 * hh.x;
  b = 0.012 + h1 * uSoft * uScale * 0.5;
  d = abs(length(p) - r) - 0.05;
  on = step(0.5, hh.y);
  dark = max(dark, on * (1.0 - smoothstep(-b, b, d)) * 0.7);

  // high: long rods, very soft
  float h2 = uHover * 2.2 * (1.0 + uBob * 0.5 * sin(uTime * 0.6 + 4.0));
  vec3 q2 = (vObjPos + slide * h2) * uScale * 0.55;
  float rod = abs(fract(dot(q2, vec3(0.62, 0.7, 0.35))) - 0.5);
  float rodOn = step(0.5, hash13(vec3(floor(dot(q2, vec3(0.62, 0.7, 0.35))), 4.0, 9.0)));
  b = 0.012 + h2 * uSoft * uScale * 0.28;
  dark = max(dark, rodOn * (1.0 - smoothstep(0.07 - b, 0.07 + b, rod)) * 0.5);

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float tone = 0.62 + 0.3 * smoothstep(0.45, 0.6, wrap) + 0.08 * smoothstep(0.82, 0.9, wrap);
  vec3 col = uPaper * tone * uLightColor;
  col = mix(col, mix(col, uShadow, 0.5) * 0.9, (1.0 - smoothstep(0.42, 0.6, wrap)) * 0.6);   // form shadow, same tint

  float sh = dark * uAmount * facing;
  col = mix(col, col * mix(vec3(1.0), uShadow, 0.85) * 0.75, sh);
  col += uCaustic * spot * uGlass * 0.45 * uAmount * facing;
  col *= 1.0 - 0.035 * vnoise(vObjPos * 80.0);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
