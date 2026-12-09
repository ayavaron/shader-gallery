import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'burning-front',
  name: 'Burning Front',
  family: 'Fire',
  tagline: 'A sheet of paper burning: a glowing orange rim eats inward, the paper browns ahead of it, and behind it lie sunken black char and curling grey ash that flakes off the next sheet. It loops',
  concepts: ['looping burn clock from a static field (age since the front passed)', 'parallax relief march: paper stands above the char, with a burnt cliff between', 'self-shadow from the paper edge', 'blackbody rim sized by the field gradient (even width)', 'scorch ahead, dying embers and flaked ash behind', 'firelight spilling onto paper and char'],
  perf: 'Moderate: up to 13 burn-field samples per pixel (5 march + 3 refine, 3 gradient, 1 shadow, 1 final), sines only, plus 10 value-noise taps for paper, embers and ash.',
  background: '#1b1512',
  floor: { uScale: 0.45, uDepth: 0.6, uHeat: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Burn speed' },
    uFronts: { type: 'float', value: 2.0, min: 1, max: 5, step: 1, label: 'Fronts at once' },
    uHeat: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Rim heat' },
    uPaper: { type: 'color', value: '#efe4c8', label: 'Paper' },
    uAshCol: { type: 'color', value: '#8d8a86', label: 'Ash' },
    uOutlineColor: { type: 'color', value: '#1a0f08', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uFronts;
uniform float uHeat;
uniform vec3 uPaper;
uniform vec3 uAshCol;
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

// black -> deep red -> orange -> yellow -> warm white; never reaches flat white
vec3 blackbody(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = vec3(smoothstep(0.0, 0.42, t), smoothstep(0.22, 0.85, t), smoothstep(0.62, 1.15, t));
  return c * c * vec3(1.0, 0.92, 0.75);
}

const mat3 TURN = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.00, 0.48, 0.64, 0.60);
vec3 gBend;     // broad wobble, sampled once per pixel
float gClock;   // burn clock, one unit per loop

float lumps(vec3 q) { return dot(sin(q), cos(q.yzx)); }

// when each point catches fire, 0..1: a smooth static field
float burnField(vec3 p) {
  vec3 q = p + gBend;
  float big = lumps(q);
  vec3 q2 = TURN * q * 2.3 + big * 0.6;
  return 0.5 + 0.21 * big + 0.07 * lumps(q2);
}
// age: 0 the front has just passed .. 1 it is about to arrive again
float burnAge(vec3 p) { return fract(gClock - burnField(p) * uFronts); }

// paper stands at 1 and curls down as it scorches; char lies low; ash puffs up, then flakes
// away off the next sheet
float heightOf(float a) {
  float h = 0.28 + 0.16 * smoothstep(0.08, 0.24, a);
  h = mix(h, 1.0, smoothstep(0.30, 0.46, a));
  return h - 0.12 * smoothstep(0.92, 1.0, a);
}
float heightAt(vec3 p) { return heightOf(burnAge(p)); }

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  float ndv = max(dot(Ng, V), 0.0);
  gClock = uTime * uSpeed * 0.06;

  vec3 q0 = (vWorldPos - modelMatrix[3].xyz) * uScale * 3.4 + vec3(0.7, 2.3, 1.1);
  float px = length(fwidth(q0));
  gBend = 1.3 * (vec3(vnoise(q0 * 0.4), vnoise(q0 * 0.4 + 31.0), vnoise(q0 * 0.4 + 67.0)) - 0.5);

  // a fine wobble, so the burnt edge is ragged
  q0 += 0.022 * sin(q0.yzx * 21.0 + 3.0 * gBend) + 0.012 * sin(q0.zxy * 47.0);

  // relief march
  float D = 0.16 * uDepth;
  vec3 sv = -V * (D / max(ndv, 0.3));
  int steps = clamp(int(D / max(px, 1e-5) * 1.5), 2, 5);
  float fPrev = 0.0, f = 0.0;
  for (int i = 1; i <= steps; i++) {
    f = float(i) / float(steps);
    if (1.0 - heightAt(q0 + sv * f) - f <= 0.0) {
      // one bisection, then a secant step: slopes stay smooth, the cliff stays sharp
      float m = 0.5 * (fPrev + f);
      if (1.0 - heightAt(q0 + sv * m) - m <= 0.0) f = m; else fPrev = m;
      float gA = 1.0 - heightAt(q0 + sv * fPrev) - fPrev;
      float gB2 = 1.0 - heightAt(q0 + sv * f) - f;
      f = mix(fPrev, f, clamp(gA / max(gA - gB2, 1e-4), 0.0, 1.0));
      break;
    }
    fPrev = f;
  }
  vec3 p = q0 + sv * f;
  float B = burnField(p);
  float a = fract(gClock - B * uFronts);
  float h = heightOf(a);

  // gradient of the burn field: gives the relief normal and turns age into distance from the front
  vec2 e = vec2(0.03, 0.0);
  vec3 gB = (vec3(burnField(p + e.xyy), burnField(p + e.yxy), burnField(p + e.yyx)) - B) / e.x;
  float gl = max(length(gB) * uFronts, 0.08);
  float dAfter = a / gl;              // pattern units behind the front
  float dBefore = (1.0 - a) / gl;     // ... and ahead of it
  float dh = (heightOf(min(a + 0.01, 0.999)) - heightOf(max(a - 0.01, 0.0))) / 0.02;
  vec3 gh = -gB * uFronts * clamp(dh, -6.0, 6.0);
  gh -= Ng * dot(gh, Ng);
  vec3 N = normalize(Ng - gh * D);

  // self-shadow: the paper edge shades the char beside it
  float cl = dot(L, Ng);
  float occ = 0.0;
  if (cl > 0.0) {
    vec3 lv = L * (D / max(cl, 0.3));
    float df = 1.0 - h;
    float c = df * 0.6;
    occ = max(0.0, (heightAt(p + lv * c) - h - c) / (0.3 + c));
  }
  float shadow = 1.0 - clamp(occ * 4.0, 0.0, 1.0);

  // paper: fibres, browning then blackening as the front nears
  float fib = vnoise(p * 17.0);
  float blot = vnoise(p * 3.1 + 9.0);
  vec3 paper = uPaper * (0.90 + 0.12 * fib) * (0.95 + 0.08 * blot);
  float sc = exp(-dBefore / (0.11 + 0.08 * blot));
  paper = mix(paper, uPaper * vec3(0.55, 0.33, 0.14), smoothstep(0.0, 0.55, sc));
  paper = mix(paper, vec3(0.035, 0.02, 0.012), smoothstep(0.5, 1.0, sc));

  // char, with embers that die away behind the front
  float cr = vnoise(p * 8.0 + 3.0);
  vec3 charCol = vec3(0.022, 0.019, 0.018) * (0.4 + cr);
  float spark = smoothstep(0.60, 0.80, vnoise(p * 12.0 + vec3(0.0, 0.0, uTime * uSpeed * 0.25)));
  float ember = spark * exp(-dAfter / 0.55) * step(a, 0.3);

  // ash: pale curled flakes with dark seams
  float seam = abs(vnoise(p * 10.0 + 40.0) - 0.5) * 4.0;
  float flake = vnoise(p * 11.0 + 21.0);
  vec3 ash = uAshCol * (0.55 + 0.75 * flake) * (0.55 + 0.45 * smoothstep(0.02, 0.30, seam));
  float wAsh = smoothstep(0.09, 0.22, a + 0.08 * (cr - 0.5));
  // ... which flake away off the fresh sheet underneath
  float fresh = smoothstep(-0.07, 0.07, smoothstep(0.26, 0.48, a) - (0.12 + 0.76 * flake));

  vec3 alb = mix(mix(charCol, ash, wAsh), paper, fresh);

  float form = smoothstep(-0.25, 0.25, dot(Ng, L));
  float dif = clamp((dot(N, L) + 0.2) / 1.2, 0.0, 1.0) * form * mix(1.0, shadow, form);
  float amb = (0.30 + 0.16 * (N.y * 0.5 + 0.5)) * mix(0.55, 1.0, h);
  vec3 col = alb * (amb + dif * 0.82 * uLightColor);

  // the burning rim: hottest right at the edge, flickering along it
  float flick = 0.75 + 0.5 * vnoise(vec3(p.xz * 6.0, p.y * 6.0 + uTime * uSpeed * 2.2));
  float far = smoothstep(0.02, 0.10, px);
  float T = exp(-dAfter / (0.045 + 0.5 * px)) * flick + 0.55 * exp(-dBefore / (0.03 + 0.5 * px));
  T = max(T * mix(1.0, 0.6, far), 0.75 * ember);
  // firelight on what lies either side
  float spill = exp(-dAfter / 0.22) + 0.8 * exp(-dBefore / 0.16);
  col += mix(alb, vec3(0.2), 0.35) * vec3(1.0, 0.36, 0.07) * spill * 0.9 * uHeat;
  col += blackbody(T * uHeat);

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
