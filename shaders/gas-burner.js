import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'gas-burner',
  name: 'Gas Burner',
  family: 'Fire',
  tagline: 'Rows of small blue gas flames standing on steel burner bars, several ranks deep: bright cyan inner cones, violet-blue mantles and faint orange tips that flicker',
  concepts: ['solid lattice of teardrop flames marched as an emissive volume (parallax ranks)', 'inner cone shell + outer mantle + sooty tip per flame', 'burner bars as shaded steel tubes that stop the ray', 'soft-saturating additive glow (no white-out)', 'blue spill light on the steel', 'per-flame flicker and sway'],
  perf: 'Moderate: 9 analytic flame samples per pixel along the view ray, no noise lookups except one dither hash.',
  background: '#05070c',
  floor: { uScale: 0.7, uGlow: 0.4, uDepth: 0.7 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Flicker speed' },
    uFlicker: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Flicker amount' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Flame brightness' },
    uMantle: { type: 'color', value: '#2a4dff', label: 'Outer flame' },
    uCone: { type: 'color', value: '#7af4ff', label: 'Inner cone' },
    uTip: { type: 'color', value: '#ff8a2a', label: 'Tip' },
    uOutlineColor: { type: 'color', value: '#020308', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uFlicker;
uniform float uGlow;
uniform vec3 uMantle;
uniform vec3 uCone;
uniform vec3 uTip;
const vec3 uSteel = vec3(0.042, 0.05, 0.068);   // burner steel
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

const float ROW = 2.4;      // row spacing (pattern units)
const float BAR = 0.42;     // burner bar thickness
const float CELL = 0.62;    // flame spacing along a bar and between ranks
const float FLAME_H = 1.55; // flame height
const float FLAME_R = 0.20; // widest radius of the mantle

float gT;

// emission of the flame lattice at p: rgb, and a = 1 when p is inside a burner bar
vec4 burner(vec3 p) {
  float row = floor(p.y / ROW);
  float yl = p.y - row * ROW;
  if (yl < BAR) return vec4(0.0, 0.0, 0.0, 1.0);
  vec2 cid = floor(p.xz / CELL);
  vec2 c = p.xz - (cid + 0.5) * CELL;
  float rnd = fract(sin(dot(cid + row * 17.0, vec2(12.9898, 78.233))) * 43758.5453);
  // each flame breathes and trembles on its own clock
  float fl = uFlicker * (0.6 * sin(gT * 9.0 + rnd * 40.0) + 0.4 * sin(gT * 23.0 + rnd * 91.0));
  float hgt = FLAME_H * (0.92 + 0.16 * rnd + 0.07 * fl);
  float u = (yl - BAR) / hgt;
  if (u > 1.0) return vec4(0.0);
  c += 0.05 * u * u * uFlicker * vec2(sin(gT * 6.0 + rnd * 20.0), cos(gT * 7.3 + rnd * 33.0));
  float r = length(c);
  // mantle: a teardrop, widest a third of the way up
  float ro = FLAME_R * 2.6 * sqrt(u) * (1.0 - u) + 0.012;
  float mantle = smoothstep(ro, ro * 0.35, r);
  // inner cone: a bright thin shell, hollow in the middle
  float ui = u / 0.42;
  float ri = FLAME_R * 0.52 * (1.0 - ui);
  float cone = step(ui, 1.0) * smoothstep(ri + 0.03, ri, r) * (0.35 + 0.65 * smoothstep(ri * 0.2, ri, r));
  // tip: a little soot burning orange, coming and going
  float tip = mantle * smoothstep(0.55, 0.95, u) * (0.5 + 0.5 * fl);
  vec3 e = uMantle * mantle * (0.55 + 0.6 * (1.0 - u)) + uCone * cone * 3.2 + uTip * tip * 1.3;
  return vec4(e, 0.0);
}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 H = normalize(L + V);
  float ndv = max(dot(Ng, V), 0.0);
  gT = uTime * uSpeed;

  // the object's own space, kept upright so the flames stand up in world space
  vec3 p = (vWorldPos - modelMatrix[3].xyz) * uScale * 4.6 + vec3(0.31, 0.9, 0.17);
  float px = length(fwidth(p));
  float D = 1.7 * uDepth;
  vec3 sv = -V * (D / max(ndv, 0.3));

  // steel: bars are round tubes; whatever lies behind the flames is the dark burner body
  float yl = p.y - floor(p.y / ROW) * ROW;
  float onBar = 1.0 - smoothstep(BAR - px, BAR + px, yl);
  float across = clamp(yl / BAR, 0.0, 1.0) * 2.0 - 1.0;
  vec3 Nb = normalize(Ng + vec3(0.0, 1.0, 0.0) * across * 0.9);
  float form = smoothstep(-0.2, 0.3, dot(Ng, L));
  vec3 steel = uSteel * (0.20 + 0.75 * max(dot(Nb, L), 0.0) * form) * uLightColor
             + 0.35 * pow(max(dot(Nb, H), 0.0), 40.0) * form * uLightColor;
  // ports along the bar, and the flames above lighting its top edge
  vec2 pc = fract(p.xz / CELL) - 0.5;
  steel *= 1.0 - 0.5 * smoothstep(0.75, 1.0, across) * smoothstep(0.30, 0.12, length(pc));
  steel += uMantle * 0.55 * uGlow * smoothstep(-0.2, 1.0, across) * (0.4 + 0.6 * max(Nb.y, 0.0));

  // march the flames as a glowing volume under the surface
  vec3 acc = vec3(0.0);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float hitBar = 0.0;
  const int STEPS = 9;
  for (int i = 0; i < STEPS; i++) {
    float f = (float(i) + jit) / float(STEPS);
    vec4 e = burner(p + sv * f);
    if (e.a > 0.5) { hitBar = 1.0 - f; break; }
    acc += e.rgb;
  }
  acc *= uGlow * 2.6 * length(sv) / float(STEPS);

  // behind everything: dark cast iron picking up blue light
  float lum = dot(acc, vec3(0.3, 0.5, 0.2));
  vec3 back = uSteel * (0.05 + 0.10 * form * max(dot(Ng, L), 0.0)) + uMantle * 0.06 * uGlow;
  back = mix(back, uSteel * 0.22 + uMantle * 0.25 * uGlow, hitBar);       // a bar seen through the flames
  vec3 flames = back + (1.0 - exp(-acc * 1.25));          // soft saturation keeps the hue
  // far away the flames are smaller than a pixel: settle to an even blue glow
  float far = smoothstep(0.25, 0.7, px);
  flames = mix(flames, uSteel * 0.12 + uMantle * 0.35 * uGlow, far);
  vec3 col = mix(flames, steel, onBar * (1.0 - far));

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
