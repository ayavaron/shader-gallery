import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'impossible-weave',
  name: 'Impossible Weave',
  family: 'Depth illusions',
  tagline: 'Three families of straps, each passing over the next in a circle that cannot exist: A over B over C over A',
  concepts: ['three object-space plane families as straps', 'cyclic (Penrose) over-under ordering', 'drop shadows offset along the light tangent', 'rounded strap normals bent across the width', 'parallax lift of the straps above a dotted ground', 'cel light with fwidth edges'],
  perf: 'Cheap: closed-form stripes, evaluated twice for the shadows.',
  background: '#1c2230',
  floor: { uWidth: 0, uGround: '#262d3d' },
  params: {
    uA: { type: 'color', value: '#f2b632', label: 'Strap A' },
    uB: { type: 'color', value: '#e2496b', label: 'Strap B' },
    uC: { type: 'color', value: '#38b6a6', label: 'Strap C' },
    uGround: { type: 'color', value: '#1a2236', label: 'Ground' },
    uScale: { type: 'float', value: 1.9, min: 0.6, max: 8, step: 0.05, label: 'Straps per unit' },
    uWidth: { type: 'float', value: 0.14, min: 0, max: 0.4, step: 0.005, label: 'Strap width' },
    uLift: { type: 'float', value: 0.05, min: 0, max: 0.2, step: 0.002, label: 'Lift (parallax and shadow)' },
    uRound: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Strap roundness' },
    uSlide: { type: 'float', value: 0.04, min: -0.5, max: 0.5, step: 0.005, label: 'Slide speed' },
    uOutlineColor: { type: 'color', value: '#0d111b', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform vec3 uGround;
uniform float uScale;
uniform float uWidth;
uniform float uLift;
uniform float uRound;
uniform float uSlide;

const vec3 AX0 = vec3(0.9250, 0.3238, 0.1988);
const vec3 AX1 = vec3(-0.2683, 0.8944, 0.3578);
const vec3 AX2 = vec3(0.2261, -0.3617, 0.9044);

// signed offset from the strap centre line of each family, -0.5..0.5
vec3 straps(vec3 p) {
  vec3 c = vec3(dot(p, AX0), dot(p, AX1), dot(p, AX2)) * uScale + uTime * uSlide * vec3(1.0, -0.7, 0.85);
  return fract(c) - 0.5;
}

void main() {
  NPR s = nprSetup();
  mat3 m3 = mat3(modelMatrix);
  mat3 inv = inverse(m3);
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;
  vec3 Lo = normalize(inv * s.L);
  vec3 Vo = normalize(inv * s.V);
  vec3 Lt = Lo - nO * dot(Lo, nO);
  vec3 Vt = (Vo - nO * dot(Vo, nO)) / max(s.ndv, 0.3);

  // straps float a little above the surface: look them up where the view ray meets that height
  vec3 ps = vObjPos + Vt * uLift;
  vec3 f = straps(ps);
  vec3 af = abs(f);
  vec3 aa = fwidth(af) + 1e-4;
  vec3 on = (1.0 - smoothstep(uWidth - aa, uWidth + aa, af)) * step(0.001, uWidth);

  // who is on top: A over B, B over C, C over A. Where all three meet, the most central wins.
  vec3 top = vec3(on.x * (1.0 - on.z), on.y * (1.0 - on.x), on.z * (1.0 - on.y));
  float triple = on.x * on.y * on.z;
  vec3 cen = 1.0 - af / max(uWidth, 1e-3);
  vec3 best = step(max(cen.yzx, cen.zxy), cen);
  top = mix(top, best, triple);
  float any = clamp(top.x + top.y + top.z, 0.0, 1.0);

  // shadows: the same straps, displaced along the light and softened
  vec3 fs = abs(straps(ps - Lt * uLift * 1.6));
  float sw = uWidth + 0.02;
  vec3 sh = (1.0 - smoothstep(sw - 0.03, sw + 0.03, fs)) * step(0.001, uWidth);
  // each strap is shadowed only by the one that passes over it; the ground by all
  float shA = sh.z, shB = sh.x, shC = sh.y;
  float shG = max(sh.x, max(sh.y, sh.z));

  // rounded strap: bend the normal across the width, along that family's axis
  vec3 axis = top.x * AX0 + top.y * AX1 + top.z * AX2;
  float u = dot(top, f) / max(uWidth, 1e-3);
  vec3 No = normalize(nO + (axis - nO * dot(axis, nO)) * u * uRound * any);
  vec3 N = normalize(m3 * No);
  float ndl = dot(N, s.L);
  float tone = 0.45 + 0.4 * smoothstep(-0.05, 0.1, ndl) + 0.15 * smoothstep(0.6, 0.7, ndl);

  vec3 strap = (top.x * uA + top.y * uB + top.z * uC) / max(top.x + top.y + top.z, 1e-3);
  float shS = (top.x * shA + top.y * shB + top.z * shC) / max(top.x + top.y + top.z, 1e-3);
  strap *= tone * (1.0 - 0.7 * shS);
  strap *= 1.0 - 0.25 * smoothstep(0.75, 1.0, abs(u));       // edge darkening
  strap += uLightColor * pow(max(dot(N, s.H), 0.0), 30.0) * 0.25;

  // ground: fine dots that stay on the true surface, so the lift reads as parallax
  vec3 gp = fract(vObjPos * uScale * 6.0) - 0.5;
  float gd = length(gp);
  float dots = 1.0 - smoothstep(0.16, 0.16 + fwidth(gd) + 1e-4, gd);
  float gl = 0.55 + 0.45 * smoothstep(-0.05, 0.1, s.ndl);
  vec3 ground = uGround * gl * (1.0 + 0.45 * dots) * (1.0 - 0.6 * shG);

  vec3 col = mix(ground, strap * uLightColor, any);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
