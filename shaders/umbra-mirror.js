import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: the inside of a striped big top: canvas panels running up to a gold cap,
// a scalloped valance at the horizon and a sawdust ring below.
const ENV = /* glsl */ `
uniform vec3 uTentA;
uniform vec3 uTentB;
uniform float uStripes;

vec3 proceduralEnv(vec3 d) {
  const vec3 GOLD = vec3(1.0, 0.72, 0.22);
  float az = atan(d.z, d.x);
  float y = d.y;
  float n = floor(uStripes + 0.5);
  float sw = sin(az * n);
  float soft = 0.004 * n / max(length(d.xz), 0.05);
  float st = smoothstep(-soft, soft, sw);
  // canvas: lit from the cap, each panel sagging a little darker toward its seams
  vec3 tent = mix(uTentA, uTentB, st) * (0.55 + 0.6 * smoothstep(0.0, 1.0, y)) * (0.8 + 0.2 * abs(sw));
  tent = mix(tent, GOLD * 1.3, smoothstep(0.955, 0.965, y));
  tent += vec3(1.0, 0.9, 0.7) * 0.6 * pow(max(y, 0.0), 14.0);
  // valance: scalloped gold band with a dark hem
  float hem = 0.07 + 0.05 * abs(sin(az * n * 0.5));
  tent = mix(tent, GOLD * (0.7 + 0.5 * st), smoothstep(hem + 0.006, hem - 0.006, y));
  tent = mix(tent, vec3(0.10, 0.03, 0.06), smoothstep(0.022, 0.014, abs(y - hem)));
  // ring: sawdust inside a striped curb, darkness beyond
  vec2 gp = d.xz / max(-y, 0.02);
  float gr = length(gp);
  vec3 ground = vec3(0.86, 0.62, 0.36) * (0.75 + 0.25 * vnoise(vec3(gp * 3.0, 4.0)));
  ground *= 1.0 - 0.35 * smoothstep(1.0, 3.2, gr);
  float curb = smoothstep(3.2, 3.3, gr) * smoothstep(4.2, 4.1, gr);
  ground = mix(ground, mix(uTentA, uTentB, step(0.0, sin(az * n * 2.0))) * 1.05, curb);
  ground = mix(ground, vec3(0.07, 0.03, 0.08), smoothstep(4.1, 4.3, gr));
  return mix(ground, tent, smoothstep(-0.004, 0.004, y));
}
`;

export default {
  id: 'umbra-mirror',
  name: 'Umbra Mirror',
  family: 'Impossible optics',
  tagline: 'Only the shadows reflect: lit, it is matte white paper; past the terminator it is a perfect mirror of a striped big top, with a black sun opposite the lamp',
  concepts: ['material switched by illumination: matte in light, mirror in shade', 'lamp reach (inverse-square) decides where shade begins, so floors mirror at a distance', 'gilded terminator line, fwidth anti-aliased', 'anti-highlight: an eclipsed sun with a corona at the mirror direction away from the lamp', 'striped-tent cube map', 'paper grain and soft cel light on the lit side'],
  perf: 'Light: one environment lookup, one value-noise tap.',
  background: '#3a1f2e',
  floor: { uReach: 3.4 },
  params: {
    uPaper: { type: 'color', value: '#f4efe6', label: 'Lit paper' },
    uTentA: { type: 'color', value: '#d8323c', label: 'Tent stripe A' },
    uTentB: { type: 'color', value: '#f6ead2', label: 'Tent stripe B' },
    uEdge: { type: 'color', value: '#e2a93b', label: 'Terminator line' },
    uStripes: { type: 'float', value: 14, min: 4, max: 32, step: 1, label: 'Tent panels' },
    uShade: { type: 'float', value: 0.28, min: 0.0, max: 0.6, step: 0.01, label: 'Shade begins at' },
    uReach: { type: 'float', value: 9, min: 1, max: 20, step: 0.1, label: 'Lamp reach' },
    uEclipse: { type: 'float', value: 0.12, min: 0, max: 0.4, step: 0.005, label: 'Black sun size' },
    uOutlineColor: { type: 'color', value: '#2a1420', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  env: { code: ENV },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uEdge;
uniform float uShade;
uniform float uReach;
uniform float uEclipse;

void main() {
  NPR s = nprSetup();
  float dist = distance(vWorldPos, uLightPos);
  float att = 1.0 / (1.0 + (dist * dist) / (uReach * uReach));
  float lit = s.ndl * att;                       // how much lamp light actually arrives

  float aa = fwidth(lit) + 1e-4;
  float inLight = smoothstep(uShade - aa, uShade + aa, lit);
  float px = (lit - uShade) / aa;                // signed distance to the terminator, in pixels
  float edge = 1.0 - smoothstep(1.2, 2.4, abs(px + 1.2));

  // lit side: matte paper, two soft tones, a little tooth
  float grain = vnoise(vObjPos * 90.0);
  float tone = 0.72 + 0.2 * smoothstep(uShade, uShade + 0.25, lit) + 0.12 * smoothstep(0.45, 0.6, lit);
  vec3 paper = uPaper * tone * (0.97 + 0.05 * grain) * mix(vec3(1.0), uLightColor, 0.5);

  // shade side: a clean mirror
  vec3 R = reflect(-s.V, s.N);
  vec3 mir = envLookup(R);
  mir *= 0.9 + 0.5 * pow(1.0 - s.ndv, 4.0);
  // the shadow's own highlight: a black sun straight opposite the lamp, ringed by a corona
  float sd = acos(clamp(dot(R, -s.L), -1.0, 1.0));
  float sa = fwidth(sd) + 1e-4;
  float disc = 1.0 - smoothstep(uEclipse - sa, uEclipse + sa, sd);
  float corona = exp(-max(sd - uEclipse, 0.0) * 9.0) * step(0.001, uEclipse);
  mir += vec3(1.0, 0.93, 0.8) * corona * 0.9;
  mir = mix(mir, vec3(0.0), disc);

  vec3 col = mix(mir, paper, inLight);
  col = mix(col, uEdge, edge * 0.9);
  col += uEdge * edge * pow(s.ndh, 8.0) * 0.4;

  col = col / (1.0 + 0.08 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
