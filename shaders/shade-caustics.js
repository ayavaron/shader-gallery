import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'shade-caustics',
  name: 'Shade Caustics',
  family: 'Impossible optics',
  tagline: 'Solid stone that somehow focuses light: gold caustic nets appear only on the side the lamp cannot reach, and crawl uphill away from it',
  concepts: ['caustic net projected radially from the lamp (stereographic log-polar, so it is seamless and conformal)', 'shown only where N·L is negative: light that passed through an opaque body', 'outward log-radius flow: away from the lamp and up every far side', 'brightening with distance (inverse of inverse-square)', 'two-colour chromatic split of the net', 'matte mottled stone with soft cel light on the lit side'],
  perf: 'Light: two five-step trigonometric caustic evaluations and one fbm.',
  background: '#10131c',
  floor: { uFar: 0.9, uShade: 0.0, uGain: 0.55 },
  params: {
    uBody: { type: 'color', value: '#566179', label: 'Stone' },
    uCaustic: { type: 'color', value: '#ffc24a', label: 'Caustic' },
    uFringe: { type: 'color', value: '#3fe0d0', label: 'Caustic fringe' },
    uCells: { type: 'float', value: 18, min: 3, max: 24, step: 1, label: 'Cells round the lamp' },
    uSpeed: { type: 'float', value: 0.12, min: -0.5, max: 0.5, step: 0.01, label: 'Uphill flow' },
    uShade: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'In the shade' },
    uFar: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Far from the lamp' },
    uGain: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Caustic brightness' },
    uOutlineColor: { type: 'color', value: '#06070c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBody;
uniform vec3 uCaustic;
uniform vec3 uFringe;
uniform float uCells;
uniform float uSpeed;
uniform float uShade;
uniform float uFar;
uniform float uGain;

// tileable water-caustic net (period 1 in both axes)
float causticNet(vec2 uv, float t) {
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  const float inten = 0.005;
  for (int n = 0; n < 5; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 5.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}

void main() {
  NPR s = nprSetup();
  vec3 D = vWorldPos - uLightPos;
  float dist = length(D);
  D /= dist;

  // direction from the lamp, flattened stereographically about straight down, then log-polar:
  // equal steps of angle and of log radius, so the cells stay square and wrap without a seam
  float r = length(D.xz) / (1.0 - D.y + 1e-3);
  float lr = log(max(r, 1e-4));
  float m = uCells / 6.28318;
  vec2 uv = vec2(atan(D.z, D.x) * m, lr * m - uTime * uSpeed);
  float t = uTime * 0.35 + 20.0;
  float c1 = causticNet(uv, t);
  float c2 = causticNet(uv + vec2(0.018, -0.022), t + 0.25);

  // where it shows: the unlit side, and (for the floor) ground far from the lamp
  float shade = smoothstep(0.3, -0.25, s.ndl);
  float far = smoothstep(2.5, 7.5, dist);
  float show = clamp(uShade * shade + uFar * far, 0.0, 1.0);
  show *= smoothstep(0.03, 0.2, r) * (1.0 - smoothstep(0.2, 0.5, fwidth(lr) * m));
  float grow = 0.55 + 0.14 * dist;

  // the stone itself: matte, mottled, softly cel-lit on the side the lamp reaches
  float mott = fbm(vObjPos * 5.0);
  vec3 stone = uBody * (0.8 + 0.4 * mott);
  float att = 1.0 / (1.0 + dist * dist * 0.02);
  float lit = (0.4 * smoothstep(-0.05, 0.3, s.ndl) + 0.6 * smoothstep(0.35, 0.8, s.ndl)) * att;
  vec3 col = stone * (vec3(0.10, 0.12, 0.18) + uLightColor * lit * 1.5);
  col += uLightColor * pow(s.ndh, 24.0) * 0.06 * step(0.0, s.ndl);

  vec3 ca = uCaustic * c1 + uFringe * c2 * 0.7;
  col += ca * show * grow * uGain * (0.75 + 0.5 * mott);
  // a little of the focused light soaks into the stone around the net
  col += stone * uCaustic * show * 0.1 * uGain;

  col = col / (1.0 + 0.15 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
