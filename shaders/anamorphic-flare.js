import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'anamorphic-flare',
  name: 'Anamorphic Flare',
  family: 'Film & lens',
  tagline: 'Metallic paint through a squeezed lens: long blue streaks through every highlight and across the light, tall oval bokeh out of focus, a teal and amber grade',
  concepts: ['view-space anisotropic highlight lobe (horizontal streak on the surface)', 'screen-space streak through the projected light', 'tall oval bokeh lattice sized by distance from focus', 'metal-flake glints that fade with defocus', 'vertically stretched strip-light reflection (squeeze)', 'oval vignette and teal / amber split tone', 'screen-space grain at 24 fps'],
  perf: 'Light: one bokeh cell (two hashes), one flake hash, one value noise and a hash for the grain.',
  background: '#05090d',
  floor: { uSubject: '#1a272c', uFlare: 0.35, uBokeh: 0.4, uFlakes: 0 },
  params: {
    uSubject: { type: 'color', value: '#1d5a68', label: 'Metallic paint' },
    uStreak: { type: 'color', value: '#2f7dff', label: 'Streak colour' },
    uFlare: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Flare strength' },
    uStreakLen: { type: 'float', value: 1.0, min: 0.2, max: 3, step: 0.01, label: 'Streak length' },
    uBokeh: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Oval bokeh' },
    uFocus: { type: 'float', value: 9.6, min: 2, max: 20, step: 0.1, label: 'Focus distance' },
    uGrain: { type: 'float', value: 0.35, min: 0, max: 1.5, step: 0.01, label: 'Grain' },
    uFlakes: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Metal flakes' },
    uOutlineColor: { type: 'color', value: '#0a0a0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uSubject;
uniform vec3 uStreak;
uniform float uFlare;
uniform float uStreakLen;
uniform float uBokeh;
uniform float uFocus;
uniform float uGrain;
uniform float uFlakes;

vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a), sa = sin(a);
  return max(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0);
}
// film characteristic curve: a logistic in log exposure; mid is the exposure that lands on middle density
vec3 filmCurve(vec3 x, vec3 mid, vec3 gamma) {
  vec3 e = pow(max(x, 1e-5) / mid, gamma);
  return e / (e + 1.0);
}
// grain: a new pattern every film frame, one cloud per colour layer
vec3 filmGrain(vec2 px, float size, float fps) {
  float fr = floor(uTime * fps);
  vec2 g = px / size + fr * vec2(37.7, 91.3);
  vec3 fine = hash33(vec3(floor(g), fr)) - 0.5;
  float clump = vnoise(vec3(g * 0.45, fr * 3.1)) - 0.5;
  return fine * 0.7 + clump * 0.9;
}
// dark stage: one long strip light overhead and a low amber glow at the horizon
vec3 stage(vec3 d) {
  float strip = smoothstep(0.11, 0.03, abs(d.y - 0.5)) * smoothstep(-0.3, 0.5, dot(normalize(d.xz + 1e-5), vec2(0.6, 0.8)));
  float low = smoothstep(0.3, 0.0, abs(d.y + 0.02));
  return vec3(0.85, 0.93, 1.0) * strip * 1.7 + vec3(0.55, 0.24, 0.07) * low * 0.5 + vec3(0.03, 0.05, 0.065) * smoothstep(-0.1, 0.4, d.y) + vec3(0.008, 0.016, 0.022);
}

// out-of-focus points through a squeezed lens: ovals twice as tall as wide, premultiplied colour
vec3 ovalBokeh(vec2 px, float size, float energy) {
  vec2 g = px / vec2(size, size * 1.9);
  g.y += 0.5 * mod(floor(g.x), 2.0);
  vec3 cell = vec3(floor(g), 4.0);
  vec3 h = hash33(cell);
  vec2 q = fract(g) - 0.5 - (h.xy - 0.5) * 0.3;
  float r = 0.22 + 0.12 * h.z;
  float d = length(q);
  float aa = 1.3 / size;
  float fill = 1.0 - smoothstep(r - aa, r + aa, d);
  float rim = fill * smoothstep(r * 0.62, r * 0.97, d);
  float t = hash13(cell + 9.3);
  float on = smoothstep(t * 0.8, t * 0.8 + 0.25, energy);
  vec3 tint = mix(vec3(1.0, 0.62, 0.30), vec3(0.45, 0.75, 1.0), step(0.45, fract(t * 5.3)));
  return tint * (0.45 * fill + 0.55 * rim) * on * (0.55 + 0.45 * h.z);
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;
  vec3 paint = hueTurn(uSubject, (0.54 * o.x - 1.55 * o.z) * 0.3);

  float dist = 1.0 / gl_FragCoord.w;
  float defocus = clamp(abs(dist - uFocus) / uFocus * 2.4, 0.0, 1.0);

  float ndl = max(s.ndl, 0.0);
  float fres = 0.08 + 0.92 * pow(1.0 - s.ndv, 5.0);
  vec3 key = uLightColor * 3.0;

  // metallic paint: tinted lobe, clear coat, and flakes that only resolve in focus
  vec3 fp = vObjPos * 85.0;
  float fl = hash13(floor(fp));
  float flakeVis = (1.0 - smoothstep(0.35, 0.9, length(fwidth(fp)))) * (1.0 - defocus);
  float flake = step(0.9, fl) * flakeVis * uFlakes * pow(s.ndh, 9.0) * ndl;
  vec3 scene = paint * (key * (0.6 * ndl + 1.5 * pow(s.ndh, 14.0) * ndl) + vec3(0.07, 0.10, 0.12) * (0.4 + 0.6 * (s.N.y * 0.5 + 0.5)));
  scene += (paint * 2.0 + 0.35) * flake * 2.2;
  float shin = mix(600.0, 60.0, defocus);
  scene += key * (shin + 2.0) * 0.125 * pow(s.ndh, shin) * ndl * 0.06;
  vec3 R = reflect(-s.V, s.N);
  R.xz *= 0.55;                                    // the squeeze: reflections stand taller
  vec3 env = stage(normalize(R));
  scene += env * fres;

  // streak 1: the highlight, kept thin vertically and let run sideways in view space
  vec2 dv = (mat3(viewMatrix) * (s.N - s.H)).xy;
  float sA = (exp(-dv.y * dv.y * 1400.0) + 0.22 * exp(-dv.y * dv.y * 110.0)) * exp(-dv.x * dv.x * 0.6 / (uStreakLen * uStreakLen)) * smoothstep(-0.1, 0.25, s.ndl);
  // streak 2: the light itself, a line across the whole frame at its screen height
  float sB = 0.0;
  vec4 lc = projectionMatrix * viewMatrix * vec4(uLightPos, 1.0);
  if (lc.w > 0.0) {
    vec2 dd = (gl_FragCoord.xy - (lc.xy / lc.w * 0.5 + 0.5) * uResolution) / uDpr;
    float along = 1.0 / (1.0 + pow(abs(dd.x) / (240.0 * uStreakLen), 2.0));
    sB = (exp(-abs(dd.y) / 2.2) + 0.22 * exp(-abs(dd.y) / 14.0)) * along;
  }
  float streak = (sA * 1.3 + sB * 0.8) * uFlare;
  scene += (uStreak * 2.6 + 0.12) * streak + vec3(0.8, 0.9, 1.0) * streak * streak * 0.8;

  // oval bokeh where the surface is out of focus
  float energy = (pow(s.ndh, 5.0) * step(0.0, s.ndl) + luma(env) * fres * 0.9 + pow(1.0 - s.ndv, 2.5) * 0.45) * uBokeh;
  vec3 discs = ovalBokeh(screenPx(), mix(9.0, 30.0, defocus), energy) * smoothstep(0.15, 0.6, defocus);
  scene += discs * 0.8;

  // oval vignette: the squeeze darkens the sides first
  vec2 q = (gl_FragCoord.xy / uResolution - 0.5) * 2.0;
  float fall = 1.0 + (0.5 * q.x * q.x + 0.25 * q.y * q.y);
  scene /= fall * fall;

  vec3 enc = filmCurve(scene, vec3(0.22), vec3(1.25));
  float l = luma(enc);
  enc += vec3(-0.012, 0.012, 0.022) * (1.0 - l) + vec3(0.03, 0.008, -0.03) * smoothstep(0.4, 0.95, l);
  enc += filmGrain(screenPx(), 1.4, 24.0) * uGrain * 0.12 * (0.4 + 2.4 * l * (1.0 - l));

  vec3 col = pow(clamp(enc, 0.0, 1.0), vec3(2.2));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
