import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'light-lace',
  name: 'Light Lace',
  family: 'Couture fabrics',
  tagline: 'Plain linen with no lace on it at all: the lace is in the light, a warm soft-focus pool of sun through a curtain falling across the folds',
  concepts: ['gobo projection from the light (lace as a light cookie)', 'procedural lace distance field (hex net, petals, cordonnet)', 'caustic rims on the open side of each thread', 'chromatic fringe (two-tap split)', 'soft window pool with distance falloff, plain ambient on the shadow side', 'triplanar plain weave with soft sheen'],
  perf: 'Moderate: two lace evaluations and three weave lookups per pixel.',
  background: '#23262c',
  floor: { uCloth: '#6f7c84', uSheen: 0.3 },
  params: {
    uCloth: { type: 'color', value: '#a7b7bf', label: 'Cloth' },
    uCaustic: { type: 'color', value: '#ffbf6e', label: 'Lace light' },
    uScale: { type: 'float', value: 2.6, min: 0.5, max: 12, step: 0.05, label: 'Lace scale' },
    uSoft: { type: 'float', value: 0.3, min: 0, max: 2, step: 0.01, label: 'Shadow softness' },
    uCausticAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Caustics' },
    uFringe: { type: 'float', value: 0.5, min: 0, max: 2, step: 0.01, label: 'Colour fringe' },
    uDrift: { type: 'float', value: 0.5, min: 0, max: 2, step: 0.01, label: 'Curtain drift' },
    uPool: { type: 'float', value: 0.8, min: 0.1, max: 2, step: 0.01, label: 'Pool of light size' },
    uAmbient: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Room light' },
    uSheen: { type: 'float', value: 0.6, min: 0, max: 2, step: 0.01, label: 'Cloth sheen' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uCloth;
uniform vec3 uCaustic;
uniform float uScale;
uniform float uSoft;
uniform float uCausticAmt;
uniform float uFringe;
uniform float uDrift;
uniform float uPool;
uniform float uAmbient;
uniform float uSheen;

// distance to the edge of a hexagonal cell of width 1
float hexEdge(vec2 p) {
  const vec2 hs = vec2(1.0, 1.7320508);
  vec2 a = mod(p, hs) - 0.5 * hs, b = mod(p + 0.5 * hs, hs) - 0.5 * hs;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(g.x, dot(g, vec2(0.5, 0.8660254)));
}

// x = light let through (blurred by e), y = signed distance to the heavy outline threads.
// One medallion per unit cell, staggered, on a fine tulle ground.
vec2 laceD(vec2 uv, float e) {
  vec2 g = uv;
  float row = floor(g.y);
  g.x += 0.5 * mod(row, 2.0);
  vec2 f = fract(g) - 0.5;
  float r = length(f);
  float th = atan(f.y, f.x);
  float petal = r - 0.33 * (0.42 + 0.58 * abs(cos(th * 3.0)));     // six petals
  float ring = r - (0.44 + 0.02 * cos(th * 12.0));                 // scalloped medallion
  float eye = r - 0.06;
  // cordonnet: the heavy outlining threads, plus a vein down each petal
  float cord = min(min(abs(petal), abs(ring)), abs(eye)) - 0.013;
  float pv = (floor(th / 1.0472 + 0.5)) * 1.0472;
  vec2 vd = vec2(cos(pv), sin(pv));
  float along = dot(f, vd);
  float vein = max(abs(dot(f, vec2(-vd.y, vd.x))) - 0.006, max(0.09 - along, along - 0.27));
  cord = min(cord, vein);
  // picots: little knots round the medallion
  float pa = (floor(th / 0.5236) + 0.5) * 0.5236;
  cord = min(cord, length(f - 0.485 * vec2(cos(pa), sin(pa))) - 0.018);
  // a small sprig in the gaps between medallions
  vec2 f2 = fract(g + 0.5) - 0.5;
  float sprig = length(f2) - 0.12 * (0.3 + 0.7 * abs(cos(atan(f2.y, f2.x) * 2.0)));
  cord = min(cord, abs(sprig) - 0.012);
  // grounds: airy tulle outside, closer mesh in the medallion, toile with pinholes in petals and sprigs
  float tulle = hexEdge(uv * 30.0) / 30.0 - 0.0035;
  float mesh = hexEdge(uv * 44.0 + 3.0) / 44.0 - 0.0042;
  float toile = 0.0045 - length(fract(uv * 52.0) - 0.5) / 52.0;
  // each ground blurs to its own average density once its holes are smaller than the penumbra
  float gd = tulle, mean = 0.86, cell = 1.0 / 30.0;
  if (ring < 0.0) { gd = mesh; mean = 0.62; cell = 1.0 / 44.0; }
  if ((petal < 0.0 && eye > 0.0) || sprig < 0.0) { gd = toile; mean = 0.1; cell = 1.0 / 52.0; }
  float Tg = mix(smoothstep(-e, e, gd), mean, smoothstep(0.12, 0.45, e / cell));
  return vec2(Tg * smoothstep(-e, e, cord), cord);
}

// x = light let through, y = caustic: a bright rim and a thin focused line just outside the heavy threads
vec2 lace(vec2 uv, float e) {
  vec2 d = laceD(uv, e);
  float dc = max(d.y, 0.0);
  float q = (dc - 0.028) / (0.007 + e * 0.6);
  float c = (0.55 * exp(-dc / (0.014 + e)) + 0.75 * exp(-q * q)) * smoothstep(-e, e, d.y) * d.x;
  return vec2(d.x, c);
}

float weave(vec2 uv) {
  vec2 c = floor(uv), f = fract(uv) - 0.5;
  vec2 g = mod(c.x + c.y, 2.0) < 0.5 ? f : f.yx;
  return cos(g.x * 3.14159) * (0.5 + 0.5 * cos(g.y * 3.14159));
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // the invisible curtain hangs between the light and the scene: project along rays from the light
  vec3 ax = normalize(vec3(0.0, 0.6, 0.0) - uLightPos);
  vec3 upv = abs(ax.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 t1 = normalize(cross(ax, upv));
  vec3 t2 = cross(ax, t1);
  vec3 toP = vWorldPos - uLightPos;
  vec3 d = normalize(toP);
  float den = max(dot(d, ax), 0.2);
  vec2 raw = vec2(dot(d, t1), dot(d, t2)) / den;
  vec2 uv = raw * uScale;
  // the curtain stirs
  uv += uDrift * (0.035 * sin(uTime * 0.5 + uv.yx * 1.7) + vec2(uTime * 0.012, 0.0));

  // the window: a soft pool of light that falls away at its edges and with distance
  float pool = 1.0 - smoothstep(uPool * 0.4, uPool, length(raw * vec2(1.0, 1.2)));
  pool *= smoothstep(0.0, 0.2, dot(d, ax));
  float fall = min(24.0 / (dot(toP, toP) + 6.0), 1.2);

  // slightly out of focus
  float e = 0.004 + 0.03 * uSoft + length(fwidth(uv)) * 0.6;
  float fr = 0.006 * uFringe;
  vec2 la = lace(uv * (1.0 + fr), e);
  vec2 lb = lace(uv * (1.0 - fr), e);
  vec3 T = vec3(la.x, 0.5 * (la.x + lb.x), lb.x);
  vec3 causC = vec3(la.y, 0.5 * (la.y + lb.y), lb.y);

  // plain cloth: a fine tabby weave, slightly slubbed like linen
  vec3 w = pow(abs(normalize(vObjNormal)), vec3(5.0));
  w /= (w.x + w.y + w.z);
  float ws = 110.0;
  float wl = 1.0 - smoothstep(0.35, 0.9, length(fwidth(p * ws)));
  float hgt = 0.5;
  if (wl > 0.0) {
    float hx = w.x > 0.01 ? weave(p.zy * ws) : 0.0;
    float hy = w.y > 0.01 ? weave(p.xz * ws) : 0.0;
    float hz = w.z > 0.01 ? weave(p.xy * ws) : 0.0;
    hgt = mix(0.5, hx * w.x + hy * w.y + hz * w.z, wl);
  }
  float slub = vnoise(vec3(p.x * 5.0, p.y * 90.0, p.z * 5.0)) * 0.6 + vnoise(vec3(p.x * 90.0, p.y * 5.0, p.z * 90.0)) * 0.4;
  vec3 cloth = uCloth * (0.84 + 0.22 * hgt) * (0.92 + 0.16 * slub);

  // the room: cool, even, patternless. This is all the shadow side ever gets.
  float ndl = s.ndl;
  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = cloth * vec3(0.9, 0.96, 1.06) * uAmbient * (0.62 + 0.2 * s.N.y + 0.3 * wrap);
  col += cloth * pow(1.0 - s.ndv, 4.0) * 0.12 * uSheen;

  // the sun through the curtain: warm, lace-shaped, only on surfaces that face it
  float lit = smoothstep(0.0, 0.3, ndl) * (0.3 + 0.7 * clamp(ndl, 0.0, 1.0));
  vec3 key = uCaustic * lit * pool * fall;
  col += cloth * key * (T * 1.25 + 0.1);
  // light gathers along the thread edges, and twinkles as the curtain moves
  float tw = 0.55 + 1.1 * pow(vnoise(vec3(uv * 26.0, uTime * 1.3)), 2.0);
  col += key * causC * uCausticAmt * 0.8 * tw;
  // the cloth's own sheen only shows inside the light
  col += mix(cloth, uCaustic, 0.5) * pow(s.ndh, 20.0) * 0.3 * uSheen * pool * fall * T.g * smoothstep(0.0, 0.3, ndl);

  col = col / (1.0 + 0.3 * max(col - 0.85, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
