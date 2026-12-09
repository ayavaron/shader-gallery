import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cutout-paper',
  name: 'Cutout Paper',
  family: 'Stop motion',
  tagline: 'Layered cut and torn paper pieces that get nudged a little between frames',
  concepts: ['stepped time (pieces hop on threes)', 'Voronoi pieces with jittered sites', 'layer order drop shadows toward the light', 'torn white core vs scissor edges', 'paper chosen by light (flat tone steps)', 'fibre texture'],
  perf: 'Heavier than most (about 1.4-1.5 ms): a two-pass 3D Voronoi (54 cells) with per-frame site jitter.',
  background: '#e9dcc3',
  floor: { uPaperA: '#c9b08a', uPaperB: '#c4a981', uAccent: '#c9b08a', uDark: '#b59a72', uScale: 0.55, uHop: 0.0, uShadowAmt: 0.5 },
  params: {
    uPaperA: { type: 'color', value: '#e8503a', label: 'Paper A' },
    uPaperB: { type: 'color', value: '#f2a03d', label: 'Paper B' },
    uAccent: { type: 'color', value: '#2f9c95', label: 'Accent paper' },
    uDark: { type: 'color', value: '#3b3a6b', label: 'Shadow paper' },
    uScale: { type: 'float', value: 2.3, min: 0.4, max: 6, step: 0.05, label: 'Pieces per unit' },
    uHop: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Nudge between frames' },
    uTorn: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Torn vs scissor' },
    uShadowAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Drop shadows' },
    uFibre: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Paper fibres' },
    uFps: { type: 'float', value: 12, min: 2, max: 24, step: 1, label: 'Frames per second' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uPaperA;
uniform vec3 uPaperB;
uniform vec3 uAccent;
uniform vec3 uDark;
uniform float uScale;
uniform float uHop;
uniform float uTorn;
uniform float uShadowAmt;
uniform float uFibre;
uniform float uFps;

float gFrame;

// where a paper piece sits this frame: it is nudged every third frame, each piece on its own beat
vec3 pieceSite(vec3 c) {
  vec3 h = hash33(c);
  float ep = mod(floor((gFrame + h.x * 9.0) / 3.0), 53.0);
  vec3 j = 0.5 * sin(h.yzx * 40.0 + ep * vec3(2.4, 3.9, 5.3));   // cheap per-beat nudge
  return 0.12 + h * 0.76 + j * 0.16 * uHop;
}

void main() {
  NPR s = nprSetup();
  gFrame = floor(uTime * uFps);
  vec3 x = vObjPos * uScale;

  // nearest piece
  vec3 n = floor(x), f = fract(x);
  vec3 mr = vec3(0.0), mg = vec3(0.0);
  float md = 8.0;
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 r = g + pieceSite(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  // nearest edge and the piece on the other side of it
  float bd = 8.0;
  vec3 bg = mg, bdir = vec3(0.0, 1.0, 0.0);
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = mg + vec3(float(i), float(j), float(k));
    vec3 r = g + pieceSite(n + g) - f;
    vec3 dr = r - mr;
    if (dot(dr, dr) > 1e-5) {
      vec3 dn = normalize(dr);
      float d = dot(0.5 * (mr + r), dn);
      if (d < bd) { bd = d; bg = g; bdir = dn; }
    }
  }
  vec3 idMe = n + mg, idNb = n + bg;
  vec3 hMe = hash33(idMe + 0.5), hNb = hash33(idNb + 0.5);
  float above = step(hNb.x, hMe.x);                  // 1 when this piece lies on top of its neighbour

  // each piece lies a little crooked, so it takes the light as one flat tone
  vec3 Np = normalize(s.N + (hMe - 0.5) * 0.45);
  float ndl = dot(Np, s.L);
  // the animator picks paper by tone: light papers on the lit side, dark paper in shadow
  float tone = s.ndl + (hMe.y - 0.5) * 0.7;
  float tw = fwidth(tone) + 1e-4;
  float inShade = 1.0 - smoothstep(-0.12 - tw, -0.12 + tw, tone);
  vec3 paper = hMe.z < 0.52 ? uPaperA : (hMe.z < 0.84 ? uPaperB : uAccent);
  paper *= 0.90 + 0.20 * hMe.x;
  vec3 dark = mix(uDark, uDark * 0.75 + paper * 0.12, hMe.z);
  vec3 base = mix(paper, dark, inShade);

  // paper fibres: long faint streaks in a direction per piece, and pale flecks
  vec3 p = vObjPos;
  float pw = length(fwidth(p));
  vec3 fq = hMe.y < 0.33 ? p.xyz : (hMe.y < 0.66 ? p.yzx : p.zxy);
  float ffade = 1.0 - smoothstep(0.4, 1.3, pw * 95.0);
  float fib = (vnoise(fq * vec3(7.0, 95.0, 95.0) + hMe * 4.0) - 0.5) * ffade;
  float fleck = smoothstep(0.80, 0.90, vnoise(p * 40.0 + 2.0)) * (1.0 - smoothstep(0.4, 1.3, pw * 40.0));
  float mott = vnoise(p * 5.0 + hMe * 3.0) - 0.5;
  base *= 1.0 + (fib * 0.22 + mott * 0.08) * uFibre;
  base = mix(base, vec3(0.95, 0.93, 0.86), fleck * 0.16 * uFibre);

  // edges: torn pieces show a ragged white core, scissor cuts a thin pale lip
  float aa = fwidth(bd) + 1e-4;
  float torn = step(1.0 - uTorn, hMe.y * 0.5 + hMe.z * 0.5);
  float rag = (vnoise(p * 24.0 + 1.0) - 0.5) * 0.07 + (vnoise(p * 70.0) - 0.5) * 0.025 * ffade;
  float coreW = mix(0.008, 0.050 + rag, torn);
  float core = (1.0 - smoothstep(coreW, coreW + aa, bd)) * above;
  vec3 coreCol = mix(vec3(0.97, 0.95, 0.90), base, 0.12) * (0.93 + 0.14 * vnoise(p * 60.0));
  base = mix(base, coreCol, core * mix(0.45, 0.95, torn));

  // drop shadow from the piece lying on top, longer on the side away from the light
  vec3 Lobj = normalize(transpose(mat3(modelMatrix)) * (uLightPos - vWorldPos));
  float away = clamp(dot(bdir, Lobj) * 0.75 + 0.55, 0.12, 1.0);
  float reach = 0.05 + 0.10 * away;
  float sh = (1.0 - smoothstep(0.0, reach, bd)) * (1.0 - above);
  base *= 1.0 - (0.42 * sh * sh + 0.18 * sh) * uShadowAmt;
  // a hairline of contact shadow right at the cut
  base *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, aa * 1.5, bd)) * min(uShadowAmt, 1.0);

  float fo = hash13(vec3(mod(gFrame, 97.0), 8.0, 3.0)) - 0.5;
  float shade = 0.80 + 0.24 * smoothstep(-0.3, 0.9, ndl);
  vec3 col = base * shade * mix(vec3(1.0), uLightColor, 0.6) * (1.0 + 0.05 * fo);
  // matte paper tooth catches a faint grazing sheen
  col += vec3(1.0, 0.97, 0.9) * pow(1.0 - s.ndv, 4.0) * 0.05;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
