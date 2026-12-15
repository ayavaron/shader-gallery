import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'negative-velvet',
  name: 'Negative Velvet',
  family: 'Couture fabrics',
  tagline: 'Crushed velvet printed as its own photo negative: pale pile, swirling patches and a fuzzy edge sheen that arrive as ink, and shadows that glow pink to orange',
  concepts: ['inverted sheen (dark fuzzy grazing rim instead of a glow)', 'crushed-pile patches: stepped swirl field setting the nap direction', 'nap lean toward or away from the eye as tone', 'emissive shadow terminator tinted per patch', 'pile grain and tufts fading with distance', 'anisotropic fibre lobe'],
  perf: 'Light: six value-noise lookups and one hashed tuft cell.',
  background: '#0c0913',
  floor: { uPile: '#7fbdb5', uGlowAmt: 0.5, uScale: 0.8, uInkAmt: 0.7 },
  params: {
    uPile: { type: 'color', value: '#a6e2d6', label: 'Lit pile' },
    uGlow: { type: 'color', value: '#ff2e7e', label: 'Shadow glow' },
    uGlowDeep: { type: 'color', value: '#ff9a2e', label: 'Deep shadow glow' },
    uInk: { type: 'color', value: '#0d0520', label: 'Dark sheen' },
    uGlowAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Glow strength' },
    uInkAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Dark sheen strength' },
    uCrush: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Crushed patches' },
    uScale: { type: 'float', value: 1.8, min: 0.5, max: 6, step: 0.05, label: 'Crush scale' },
    uFibre: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Pile tufts' },
    uStroke: { type: 'float', value: 0.25, min: 0, max: 2, step: 0.01, label: 'Brushing speed' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uPile;
uniform vec3 uGlow;
uniform vec3 uGlowDeep;
uniform vec3 uInk;
uniform float uGlowAmt;
uniform float uInkAmt;
uniform float uCrush;
uniform float uScale;
uniform float uFibre;
uniform float uStroke;

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 q = vObjPos * uScale;

  // crushed pile: the cloth is divided into swirling patches, and in each the nap has been pressed a different way.
  // A slow invisible hand keeps brushing the patch borders along.
  vec3 wv = vec3(vnoise(q * 0.6 + 1.0), vnoise(q * 0.6 + 4.0), vnoise(q * 0.6 + 8.0)) - 0.5;
  float hand = sin(dot(vObjPos, vec3(1.4, 0.9, -1.1)) * 1.6 - uTime * uStroke);
  float sw = vnoise(q * 0.85 + wv * 2.4) + 0.05 * hand;
  float st = sw * 5.0;
  float pa = floor(st) + smoothstep(0.1, 0.9, fract(st));       // stepped, with soft borders
  float ang = 0.6 + pa * 2.4 * uCrush;                            // neighbouring patches lie far apart in direction

  vec3 down = M * vec3(0.18, -1.0, 0.12);
  vec3 T = normalize(down - s.N * dot(down, s.N) + vec3(1e-4, 0.0, 2e-4));
  vec3 B = cross(s.N, T);
  vec3 nap = T * cos(ang) + B * sin(ang);

  // pile grain at two scales: a soft mottle that survives at a distance, and single tufts close up
  float grain = vnoise(vObjPos * 85.0) - 0.5;
  vec3 gp = vObjPos * 280.0;
  float lod = 1.0 - smoothstep(0.3, 0.8, length(fwidth(gp)));
  vec3 cell = floor(gp);
  vec3 jit = hash33(cell) - 0.5;
  float tuft = (1.0 - smoothstep(0.1, 0.55, length(fract(gp) - 0.5 - jit * 0.3))) * lod;
  float fuzz = (grain * 0.6 + (tuft - 0.45 * lod) * 0.5) * uFibre;

  vec3 Np = normalize(s.N + nap * 0.8);
  float ndvP = clamp(dot(Np, s.V), 0.0, 1.0);
  float diff = clamp(dot(normalize(s.N + nap * 0.3), s.L) * 0.6 + 0.4, 0.0, 1.0);

  // everything an ordinary velvet would show as light:
  // the wide fuzzy edge sheen, the shimmer of patches whose nap leans away, and the fibres' own lobe
  float rim = pow(clamp(1.0 - s.ndv + fuzz * 0.12, 0.0, 1.0), 1.7);
  float away = smoothstep(-0.25, 0.85, -dot(nap, s.V)) * (0.35 + 0.65 * pow(1.0 - ndvP, 0.8));
  vec3 F = normalize(Np + nap * 0.5);
  float fh = dot(F, s.H);
  float fibreLobe = pow(max(1.0 - fh * fh, 0.0), 6.0) * smoothstep(-0.2, 0.5, s.ndl) * 0.35;
  float sheen = rim * 1.15 + away * 0.4 * min(uCrush * 1.5, 1.0) + fibreLobe;
  sheen *= 1.0 + fuzz * 0.45;

  // negative: the lit pile is pale where velvet is deep, and the shadow side is where light comes out
  float shadow = 1.0 - diff;
  float sh = smoothstep(0.32, 0.8, shadow) * min(uGlowAmt * 2.0, 1.0);
  vec3 body = uPile * (0.55 + 0.5 * diff) * (1.0 + fuzz * 0.3);
  float deep = smoothstep(0.4, 1.0, shadow);
  float patchTone = fract(pa * 0.37 + 0.2);
  vec3 glow = mix(uGlow, uGlowDeep, clamp(0.25 + 0.5 * patchTone + 0.45 * deep, 0.0, 1.0));
  glow *= (0.8 + 0.5 * deep) * uGlowAmt * (0.94 + 0.06 * sin(uTime * 0.9 + q.y * 2.0)) * (1.0 + fuzz * 0.5);
  vec3 col = mix(body, glow, sh);

  // the sheen arrives as ink; in the glowing shadows it bites a little less, so the swirls stay lit from inside
  col = mix(col, uInk, clamp(sheen * uInkAmt * (1.0 - 0.3 * sh), 0.0, 0.97));
  col += glow * pow(1.0 - s.ndv, 6.0) * 0.2 * sh;

  col = col / (1.0 + 0.22 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
