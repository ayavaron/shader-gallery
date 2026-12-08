import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'frozen-depths',
  name: 'Frozen Depths',
  family: 'Depth illusions',
  tagline: 'Lake ice: columns of white gas bubbles frozen at six depths, and crack sheets hanging down into the blue',
  concepts: ['six parallax strata along the view ray', 'bubble columns: one disc per 3D cell, restacked at every depth', 'iso-noise crack lines extruded into sheets by depth', 'depth absorption tint', 'back-light transmission through the bubbles', 'fresnel glaze and specular'],
  perf: 'Moderate: 6 layers of two value-noise and three hashes, plus one fbm.',
  background: '#0c1a2b',
  floor: { uBubbles: 0.2, uCracks: 0, uScale: 0.8, uShallow: '#1f5a78', uDeep: '#06121f' },
  params: {
    uShallow: { type: 'color', value: '#3aa6c9', label: 'Ice near the surface' },
    uDeep: { type: 'color', value: '#071a3a', label: 'Deep ice' },
    uBubble: { type: 'color', value: '#eefaff', label: 'Bubbles and cracks' },
    uScale: { type: 'float', value: 2.3, min: 0.8, max: 8, step: 0.05, label: 'Bubble columns per unit' },
    uGap: { type: 'float', value: 0.085, min: 0.005, max: 0.15, step: 0.001, label: 'Layer spacing' },
    uBubbles: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Bubble amount' },
    uCracks: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Crack sheets' },
    uGloss: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Surface glaze' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uBubble;
uniform float uScale;
uniform float uGap;
uniform float uBubbles;
uniform float uCracks;
uniform float uGloss;

void main() {
  NPR s = nprSetup();
  vec3 rd = normalize(inverse(mat3(modelMatrix)) * (-s.V));
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;
  // sideways slide per unit of depth below the tangent plane
  vec3 slide = (rd / max(-dot(rd, nO), 0.25)) + nO;

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float trans = pow(clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  float lightK = 0.35 + 0.65 * wrap + 0.8 * trans;

  // the body: dark where you look straight in, paler toward the rim, with a milky veil hung at mid depth
  float fresB = 1.0 - s.ndv;
  vec3 col = mix(uDeep, uShallow, 0.15 + 0.6 * fresB * fresB) * (0.55 + 0.45 * wrap + 0.5 * trans);
  float veil = fbm((vObjPos + slide * uGap * 4.5) * 2.2 + 3.0);
  col = mix(col, uShallow * lightK, smoothstep(0.42, 0.75, veil) * 0.45);

  // deepest layer first
  for (int i = 5; i >= 0; i--) {
    float fi = float(i);
    float depth = (fi + 0.6) * uGap;
    float k = fi / 5.0;
    vec3 q = vObjPos + slide * depth;                 // same column, seen deeper
    vec3 tint = mix(uShallow, uDeep, 0.2 + 0.7 * k);

    // crack sheets: the same iso-line at every depth reads as a hanging curtain
    float cr = abs(vnoise(q * 1.6 + 4.0) - 0.5);
    float ca = fwidth(cr) + 1e-4;
    float cw = 0.012 * (1.0 - 0.5 * k);
    float crack = (1.0 - smoothstep(cw, cw + ca * 1.3, cr)) * clamp(1.0 - ca * 25.0, 0.0, 1.0)
                * smoothstep(0.3, 0.5, vnoise(q * 0.7 + 11.0));
    col = mix(col, mix(uBubble, tint, 0.1 + 0.75 * k) * lightK, crack * uCracks * (0.8 - 0.45 * k));

    // bubbles: a column keeps its place, each pancake has its own size, some are missing
    vec3 P = q * uScale + 0.37;
    vec3 cell = floor(P);
    vec3 hc = hash33(cell);
    float hl = hash13(cell + fi * 17.3);
    vec3 p = P - cell - 0.5 - (hc - 0.5) * 0.2;
    float r = (0.2 + 0.2 * hc.x) * (0.5 + 0.5 * hl) * (1.0 - 0.3 * k);
    float pl = length(p);
    float ba = fwidth(pl) + 1e-4;
    float disc = 1.0 - smoothstep(r - ba, r + ba, pl);
    float ring = disc * smoothstep(r * 0.72, r * 0.9, pl);
    float present = step(1.0 - uBubbles, hash13(cell + 3.1)) * step(0.25, hl);
    vec3 bc = mix(uBubble, tint, 0.05 + 0.75 * k) * lightK;
    col = mix(col, bc, present * (disc * 0.3 + ring * 0.6) * (1.0 - 0.4 * k));
  }

  // the surface itself: frost grain, glaze, a hard glint
  float fres = pow(1.0 - s.ndv, 4.0);
  col += uBubble * 0.04 * vnoise(vObjPos * 90.0) * clamp(1.0 - fwidth(vObjPos.x) * 60.0, 0.0, 1.0);
  col += uBubble * fres * 0.45 * uGloss;
  col += uLightColor * smoothstep(0.5, 0.6, pow(s.ndh, 140.0)) * 0.8 * uGloss;
  col += uLightColor * pow(s.ndh, 12.0) * 0.08 * uGloss;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
