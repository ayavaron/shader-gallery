import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'weather-satin',
  name: 'Weather Satin',
  family: 'Couture fabrics',
  tagline: 'Dove-grey duchess satin embroidered with small padded clouds that drift across the cloth, each trailing fine stitched rain',
  concepts: ['broad two-lobe anisotropic satin lustre, banded by slow folds', 'padded satin-stitch clouds with their own cross-grain sheen', 'French-knot domes along each cloud base', 'two scattered cloud layers clustered by a drifting weather front', 'falling dashed running-stitch rain with glints', 'derivative bump from embroidery height', 'satin weave detail fading with distance'],
  perf: 'Moderate: two cloud cells (four circles, knots, rain) and a satin grid per projection.',
  background: '#2a2d36',
  floor: { uSatin: '#666b7a', uSheen: 0.5, uClouds: 1.0, uRelief: 0.7, uRainAmt: 0.8 },
  params: {
    uSatin: { type: 'color', value: '#aab0c4', label: 'Satin' },
    uCloud: { type: 'color', value: '#f6f2ea', label: 'Cloud thread' },
    uRain: { type: 'color', value: '#7fb2f0', label: 'Rain thread' },
    uClouds: { type: 'float', value: 1.9, min: 0.6, max: 6, step: 0.05, label: 'Clouds per unit' },
    uDrift: { type: 'float', value: 0.05, min: 0, max: 0.5, step: 0.005, label: 'Cloud drift' },
    uRainAmt: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Rain' },
    uRainSpeed: { type: 'float', value: 0.5, min: 0, max: 3, step: 0.02, label: 'Rain speed' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Satin sheen' },
    uRelief: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Embroidery relief' },
    uWeave: { type: 'float', value: 110.0, min: 40, max: 300, step: 1, label: 'Threads per unit' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uSatin;
uniform vec3 uCloud;
uniform vec3 uRain;
uniform float uClouds;
uniform float uDrift;
uniform float uRainAmt;
uniform float uRainSpeed;
uniform float uSheen;
uniform float uRelief;
uniform float uWeave;

const float TAU = 6.2831853;

vec3 bumpN(vec3 N, float h) {
  vec3 dpdx = dFdx(vWorldPos), dpdy = dFdy(vWorldPos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - grad);
}

// one layer of clouds. p in cloud cells (already scaled); aa0 = cells per pixel.
// m = (cloud cover, rain thread, French knot, satin-stitch ridge); hgt in cell units
void cloudLayer(vec2 p, float aa0, float seed, out vec4 m, out float hgt) {
  float row = floor(p.y);
  float rh = hash13(vec3(row, 3.0, seed));
  p.x += rh * 7.0 + uTime * uDrift * (0.3 + 1.5 * rh);          // each row drifts at its own pace
  vec2 c = vec2(floor(p.x), row);
  vec2 f = vec2(fract(p.x), fract(p.y)) - 0.5;
  vec3 h = hash33(vec3(c, seed));
  // weather comes in fronts: a slow field decides where clouds crowd together and where the sky is open
  float front = vnoise(vec3(c * 0.37, seed + uTime * uDrift * 0.2));
  float has = step(mix(0.02, 0.98, smoothstep(0.62, 0.3, front)), h.z);
  float sz = 0.58 + 0.57 * h.y * h.y + 0.25 * smoothstep(0.5, 0.75, front);
  vec2 g = vec2(f.x - (h.x - 0.5) * 0.3, f.y - 0.12 - (fract(h.z * 7.3) - 0.5) * 0.1) / sz;
  float aa = aa0 / sz;

  // cloud: puffs on a flat base, their proportions varying
  float d = length(g - vec2(0.02 * h.x, 0.1 + 0.03 * h.y)) - 0.15;
  d = min(d, length(g - vec2(-0.15, 0.055)) - (0.085 + 0.04 * h.x));
  d = min(d, length(g - vec2(0.155, 0.05)) - (0.115 - 0.035 * h.x));
  d = min(d, length(g - vec2(-0.02, 0.03)) - 0.1);
  d = max(d, -g.y);
  float cloud = has * smoothstep(aa, -aa, d);
  float dome = has * smoothstep(0.0, 0.085, -d);
  float rl = 1.0 - smoothstep(0.15, 0.4, aa * 60.0);
  float ridge = cos(TAU * g.x * 60.0) * rl;                      // satin stitch: threads laid side by side

  // French knots strung along the base
  vec2 k = vec2(fract(g.x * 12.0 + 0.5) - 0.5, (g.y + 0.014) * 12.0);
  float kr = length(k);
  float ka = aa * 12.0;
  float knot = has * step(abs(g.x), 0.24) * smoothstep(0.4 + ka, 0.4 - ka, kr);
  float knotH = knot * sqrt(max(1.0 - kr * kr * 5.0, 0.0));

  // rain: long slanted running stitches below the cloud, sliding down; some clouds stay dry
  float below = -g.y - 0.035;
  float rx = g.x + below * 0.2;
  float li = floor(rx / 0.062 + 0.5);
  float lx = rx - li * 0.062;
  float lh = hash13(vec3(li, c.x + seed, c.y + 9.0));
  float dash = fract(below * 3.4 - uTime * uRainSpeed * (0.5 + 0.5 * lh) + lh * 5.0);
  float da = aa * 3.4;
  float dm = smoothstep(0.0, 0.05 + da, dash) * smoothstep(0.8 + da, 0.74, dash);
  float wid = max(0.008, aa * 0.6);
  float reach = 0.3 + 0.5 * fract(h.x * 5.7);
  float rain = has * step(0.3, fract(h.y * 9.1) + uRainAmt - 1.0) * step(1.0 - uRainAmt * 0.8, lh) * step(abs(li), 3.5) * dm
             * smoothstep(wid + aa, wid - aa, abs(lx)) * smoothstep(0.0, 0.03, below) * smoothstep(reach, reach - 0.2, below)
             * smoothstep(-0.5, -0.44, f.y) * min(0.008 / wid * 1.7, 1.0);

  m = vec4(cloud, rain, knot, ridge * cloud);
  hgt = (dome * (0.05 + 0.006 * ridge) + knotH * 0.03 + rain * 0.012) * sz;
}

// one projection. uv in object units, fwu = units per pixel.
void sky(vec2 uv, float fwu, out vec4 m, out float hgt, out float ground) {
  // two scatterings of clouds at different sizes, so they never line up into a grid
  vec4 m2; float h2;
  cloudLayer(uv * uClouds, fwu * uClouds, 2.0, m, hgt);
  cloudLayer(uv * uClouds * 0.61 + vec2(3.37, 1.71), fwu * uClouds * 0.61, 6.0, m2, h2);
  h2 /= 0.61;
  // the larger cloud lies on top
  m = mix(m, m2, step(m.x + m.z, m2.x + m2.z - 0.001) * step(0.001, m2.x + m2.z));
  m.y = max(m.y, m2.y) * (1.0 - max(m.x, m.z));
  hgt = max(hgt, h2);

  // ground satin: long floats along u, with the sparse binding points of a 5-end satin
  vec2 gw = uv * uWeave;
  float wl = 1.0 - smoothstep(0.2, 0.55, fwu * uWeave);
  vec2 wc = floor(gw), wf = fract(gw) - 0.5;
  float bind = step(mod(wc.x - 2.0 * wc.y, 5.0), 0.5) * smoothstep(0.5, 0.1, length(wf));
  ground = (0.5 + 0.5 * cos(TAU * gw.y) - 0.55 * bind) * wl * (1.0 - m.x);
}

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 w = pow(abs(normalize(vObjNormal)), vec3(16.0));
  w /= (w.x + w.y + w.z);
  vec3 fp = fwidth(vObjPos);

  vec4 m = vec4(0.0); float hgt = 0.0, ground = 0.0, ws = 0.0;
  vec4 mm; float hh, gg;
  if (w.x > 0.02) { sky(vObjPos.zy, max(fp.z, fp.y), mm, hh, gg); m += w.x * mm; hgt += w.x * hh; ground += w.x * gg; ws += w.x; }
  if (w.y > 0.02) { sky(vObjPos.xz, max(fp.x, fp.z), mm, hh, gg); m += w.y * mm; hgt += w.y * hh; ground += w.y * gg; ws += w.y; }
  if (w.z > 0.02) { sky(vObjPos.xy, max(fp.x, fp.y), mm, hh, gg); m += w.z * mm; hgt += w.z * hh; ground += w.z * gg; ws += w.z; }
  m /= ws; hgt /= ws; ground /= ws;

  // embroidery stands proud of the cloth
  vec3 N = bumpN(s.N, (hgt / uClouds + ground * 0.12 / uWeave) * uRelief * 1.6);

  // thread directions: ground floats run along u, the cloud's satin stitch along v
  vec3 Tu = M * normalize(vec3(w.y + w.z, 0.0, w.x) + 1e-4);
  vec3 Tv = M * normalize(vec3(0.0, w.x + w.z, w.y) + 1e-4);
  float stitch = clamp(m.x + m.z, 0.0, 1.0);
  // slow undulation of a heavy cloth: tips the grain so the lustre gathers into bands along the folds
  float fold = vnoise(vObjPos * vec3(2.4, 0.7, 2.4) + 2.0) + 0.5 * vnoise(vObjPos * vec3(5.1, 1.3, 5.1) + 6.0) - 0.75;
  N = normalize(N + Tu * fold * 0.6 * (1.0 - stitch));
  vec3 T = normalize(mix(Tu, Tv, stitch));
  T = normalize(T - N * dot(T, N) + 1e-4);

  float ndl = dot(N, s.L);
  float wrap = clamp(ndl * 0.55 + 0.45, 0.0, 1.0);
  float th = dot(T, s.H);
  float sinTH = sqrt(max(1.0 - th * th, 0.0));
  float litSide = smoothstep(-0.25, 0.35, ndl);

  // duchess satin: heavy and soft. A coloured body, and a broad band of lustre across the floats
  // that the cloth's own slow undulation breaks into bands along the folds. No mirror.
  vec3 satin = uSatin * (0.3 + 0.5 * wrap) * (1.0 + 0.1 * ground);
  float lobe = pow(sinTH, 16.0) * 0.5 + pow(sinTH, 4.0) * 0.26;
  satin += mix(uSatin, vec3(1.0, 0.98, 0.95), 0.35) * lobe * litSide * uSheen * (0.85 + 0.15 * ground);
  satin += uSatin * pow(1.0 - s.ndv, 3.0) * 0.3 * uSheen;

  // cloud thread: brighter, softer, lit along its own grain and shaded in the stitch grooves
  vec3 cloudCol = uCloud * (0.36 + 0.6 * wrap) * (0.9 + 0.1 * m.w);
  cloudCol += uCloud * (pow(sinTH, 20.0) * 0.4 + pow(sinTH, 5.0) * 0.14) * litSide * uSheen;
  vec3 knotCol = uCloud * (0.3 + 0.75 * wrap) + vec3(1.0) * pow(max(dot(N, s.H), 0.0), 30.0) * 0.5 * litSide;
  // rain thread: a metallic filament, glinting as it runs
  float glint = 0.55 + 0.45 * sin(uTime * 2.3 + dot(vObjPos, vec3(37.0, 53.0, 41.0)));
  vec3 rainCol = uRain * (0.5 + 0.6 * wrap) + mix(uRain, vec3(1.0), 0.6) * (pow(max(dot(N, s.H), 0.0), 10.0) * 0.9 * litSide + pow(1.0 - s.ndv, 2.0) * 0.25) * glint;

  vec3 col = satin;
  col = mix(col, rainCol, clamp(m.y, 0.0, 1.0));
  col = mix(col, cloudCol, clamp(m.x, 0.0, 1.0));
  col = mix(col, knotCol, clamp(m.z, 0.0, 1.0));

  col = col / (1.0 + 0.25 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
