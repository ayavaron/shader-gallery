import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'multiplane-glass',
  name: 'Multiplane Glass',
  family: 'Cel animation',
  tagline: 'A rostrum scene on stacked glass: each form is three clean painted shapes (light, body, shade) on separate panes, every pane dropping a soft offset shadow on the one below, with painted haze behind',
  concepts: ['three flat painted tone shapes per form, one per pane', 'derivative-projected soft drop shadow from each pane onto the next, thrown away from the light', 'pane parallax: upper shapes slide a few pixels against the lower ones, stepped on twos', 'depth of field: lower panes and far objects get softer edges', 'cool painted aerial haze by view depth and pane', 'broad brushy dabs and a faint reflection streak per pane'],
  perf: 'Light: four value noises and a few derivatives.',
  background: '#a9c2c4',
  floor: { uPaint: '#7d9a6a', uVariety: 0, uEdge: 70, uShadow: 0, uBleed: 0.5, uDabs: 1.3 },
  params: {
    uPaint: { type: 'color', value: '#cf5a2e', label: 'Paint' },
    uVariety: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Hue variety per object' },
    uShadow: { type: 'float', value: 12.0, min: 0, max: 24, step: 0.1, label: 'Pane shadow offset (px)' },
    uEdge: { type: 'float', value: 0.8, min: 0.5, max: 80, step: 0.1, label: 'Painted edge softness (px)' },
    uDefocus: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Depth of field' },
    uHaze: { type: 'color', value: '#a6c6d2', label: 'Far haze' },
    uHazeAmt: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Haze strength' },
    uBleed: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Soft-focus rim on far forms' },
    uDabs: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Brush dabs' },
    uDrift: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Pane parallax drift' },
    uOutlineColor: { type: 'color', value: '#22303c', label: 'Ink' },
    uOutlineWidth: { type: 'float', value: 1.6, min: 0, max: 8, step: 0.1, label: 'Ink outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uPaint;
uniform float uVariety;
uniform float uShadow;
uniform float uEdge;
uniform float uDefocus;
uniform vec3 uHaze;
uniform float uHazeAmt;
uniform float uBleed;
uniform float uDabs;
uniform float uDrift;

vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a), sa = sin(a);
  return max(c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca), 0.0);
}
// broad brush dabs, stretched along one direction; soft-edged
float dabs(vec3 p, float seed) {
  const vec3 d = vec3(0.60, 0.72, 0.35);
  vec3 q = (p - d * dot(p, d) * 0.6) * 1.7 + seed;
  return smoothstep(0.42, 0.62, vnoise(q));
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;
  float fr = floor(uTime * 12.0);                 // on twos
  float Sd = uResolution.y / 400.0;               // device px per design px
  vec2 q = gl_FragCoord.xy / uResolution.y;
  vec3 p = vObjPos;

  vec3 paint = hueTurn(uPaint, (0.54 * o.x - 1.55 * o.z) * uVariety);
  float depth = -(viewMatrix * vec4(vWorldPos, 1.0)).z;
  float hz = smoothstep(8.8, 16.0, depth);        // how far back in the stack this form sits
  float focus = clamp(hz * 1.6, 0.0, 1.0) * uDefocus;

  // the three painted shapes, one per pane
  vec3 cLit = mix(paint, vec3(1.0, 0.95, 0.82), 0.30) * (1.0 + 0.05 * uDabs * (dabs(p, 1.0) - 0.5));
  vec3 cMid = paint * (1.0 - 0.16 * uDabs * dabs(p, 2.3));
  vec3 cSha = paint * vec3(0.26, 0.27, 0.52) * (1.0 + 0.30 * uDabs * dabs(p, 3.9));
  cSha = mix(cSha, uHaze, 0.10 * uHazeAmt);       // the bottom pane sits deepest in the air

  // tone decides which pane a point is painted on
  float t = 0.72 * s.ndl + 0.34 * s.N.y + 0.08 + (vnoise(p * 1.8 + 4.0) - 0.5) * 0.10;   // key light plus a little sky from above
  vec2 g = vec2(dFdx(t), dFdy(t));
  float gl = max(length(g), 1e-5);
  vec2 down = -g / gl;                            // screen direction toward the lower pane
  // parallax: as the camera drifts, upper panes slide against lower ones
  vec2 pan = Sd * uDrift * 2.5 * vec2(sin(fr * 0.21), 0.5 * sin(fr * 0.13 + 1.0));
  float sd1 = (0.52 - (t - dot(g, pan))) / gl;        // px outside the light shape (top pane)
  float sd2 = (0.02 - (t - dot(g, pan * 0.4))) / gl;  // px outside the body shape (middle pane)

  vec2 lV = (viewMatrix * vec4(s.L, 0.0)).xy;
  vec2 shDir = -normalize(lV + 1e-5);
  float reach = Sd * uShadow * (0.35 + 0.65 * max(dot(down, shDir), 0.0)) + 1e-3;
  const vec3 SH = vec3(0.34, 0.36, 0.60);
  float on = step(0.01, uShadow);
  float sh1 = 1.0 - smoothstep(0.0, reach, sd1);
  float sh2 = 1.0 - smoothstep(0.0, reach, sd2);
  cMid *= mix(vec3(1.0), SH, sh1 * 0.9 * on);
  cSha *= mix(vec3(1.0), SH, sh2 * 0.85 * on);

  // painted edges: crisp on the top pane, softer further down and further back
  float soft1 = Sd * (uEdge + 3.0 * focus);
  float soft2 = Sd * (uEdge + 1.6 * uDefocus + 4.0 * focus);
  vec3 col = mix(cMid, cSha, smoothstep(-soft2, soft2, sd2));
  col = mix(cLit, col, smoothstep(-soft1, soft1, sd1));

  // a faint reflection streak in the glass, different on each pane
  float pane = step(0.0, sd1) + step(0.0, sd2);
  float glint = smoothstep(0.90, 1.0, sin(dot(q, vec2(7.0, 4.0)) + pane * 1.9 + 0.5));
  col += vec3(0.85, 0.95, 1.0) * glint * 0.06;

  // painted haze: far forms pale toward the background and lose their edge
  col = mix(col, uHaze, hz * uHazeAmt);
  float rim = 1.0 - smoothstep(0.0, 0.30, s.ndv);
  col = mix(col, uHaze, rim * uBleed * hz);

  // exposure breathes a little from frame to frame
  col *= 1.0 + 0.03 * (hash13(vec3(fr, 2.0, 5.0)) - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
