import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'chrome-denim',
  name: 'Chrome Denim',
  family: 'Couture fabrics',
  tagline: 'Selvedge denim woven from chrome yarn: a slubby diagonal wale in two tones of steel, creased into rust-gold whisker fans and honeycombs, with copper seams',
  concepts: ['3/1 twill wale with thread micro-normals that fall back to a smooth wale, then to an average', 'two-tone yarn streaks tinting a rough studio reflection', 'anisotropic woven-metal highlight along the warp', 'whisker fans and honeycomb creases as short tapered streaks', 'felled seams with contrast stitching and a selvedge line', 'triplanar cloth mapping'],
  perf: 'Moderate: twill, crease cell and seams per projection with three value-noise lookups, plus one studio lookup.',
  background: '#14171c',
  floor: { uChrome: '#8f9cb3', uIndigo: '#2c3a5c', uFade: 0.55, uSeam: 1.9, uSheen: 0.5 },
  params: {
    uChrome: { type: 'color', value: '#e6edf9', label: 'Bright yarn' },
    uIndigo: { type: 'color', value: '#5f79b4', label: 'Deep yarn' },
    uFadeCol: { type: 'color', value: '#cf9a4e', label: 'Fade (rust gold)' },
    uStitch: { type: 'color', value: '#ff9a1f', label: 'Stitching' },
    uWales: { type: 'float', value: 36.0, min: 8, max: 90, step: 1, label: 'Wales per unit' },
    uRelief: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Wale relief' },
    uSlub: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Slub and yarn streaks' },
    uFade: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Whiskers and honeycombs' },
    uSeam: { type: 'float', value: 0.85, min: 0.3, max: 4, step: 0.01, label: 'Seam spacing' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Metal sheen' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uChrome;
uniform vec3 uIndigo;
uniform vec3 uFadeCol;
uniform vec3 uStitch;
uniform float uWales;
uniform float uRelief;
uniform float uSlub;
uniform float uFade;
uniform float uSeam;
uniform float uSheen;

const float PI = 3.14159265;
const float TAU = 6.2831853;

// a soft photo studio for the metal to pick up: pale ceiling, dark horizon, warm floor, slowly turning strip lights
vec3 studio(vec3 d) {
  vec3 sky = mix(vec3(0.4, 0.47, 0.6), vec3(0.9, 0.94, 1.0), smoothstep(-0.1, 0.9, d.y));
  vec3 gnd = mix(vec3(0.08, 0.09, 0.12), vec3(0.3, 0.25, 0.2), smoothstep(0.1, -0.9, d.y));
  vec3 c = mix(gnd, sky, smoothstep(-0.3, 0.3, d.y));
  float az = atan(d.z, d.x) + uTime * 0.06;
  return c + vec3(0.6, 0.58, 0.52) * smoothstep(0.3, 1.0, sin(az * 3.0)) * smoothstep(-0.1, 0.5, d.y);
}

float hexEdge(vec2 p) {
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 a = mod(p, r) - r * 0.5;
  vec2 b = mod(p - r * 0.5, r) - r * 0.5;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(g.x, dot(g, vec2(0.5, 0.8660254)));
}

// one projection. uv in object units, fwu = units per pixel.
// k = (crest height, weft showing, stitch thread, seam shade); x = (crease streaks, selvedge red, yarn tone, worn zone)
void denim(vec2 uv, float fwu, out vec2 tilt, out vec4 k, out vec4 x) {
  float T = uWales * 2.8284;                              // threads per unit: a wale is four threads on the diagonal
  vec2 g = uv * T;
  float lodT = 1.0 - smoothstep(0.2, 0.5, fwu * T);       // single threads resolvable
  float lodW = 1.0 - smoothstep(0.3, 0.62, fwu * uWales); // wales resolvable

  // yarn: long streaks down the warp, thick and thin, deep-dyed and pale
  float yarn = 0.5 + (vnoise(vec3(uv.x * uWales * 0.8, uv.y * 0.7, 3.0)) - 0.5) * 0.75 + (vnoise(vec3(uv * 1.3, 8.0)) - 0.5) * 0.3;
  float fine = vnoise(vec3(g.x * 0.5, uv.y * 5.0, 7.0));
  float tone = mix(yarn, 0.5 * (yarn + fine), lodW);
  float slub = (tone - 0.5) * uSlub;

  // the wale, smooth: ridge of warp floats, groove where the weft shows
  float sph = (g.x + g.y) * 0.25;
  float waleH = 0.5 - 0.5 * cos(TAU * sph);
  vec2 waleT = vec2(-0.64) * sin(TAU * sph);

  // the threads themselves, close up: 3/1 twill
  vec2 c = floor(g), f = fract(g);
  float m = mod(c.x + c.y, 4.0);
  bool weft = m > 2.5;
  float a = weft ? f.y - 0.5 : f.x - 0.5;
  float t = weft ? f.x : (m + f.y) / 3.0;
  float prof = sqrt(max(1.0 - 4.0 * a * a, 0.0));
  vec2 A = weft ? vec2(0.0, 1.0) : vec2(1.0, 0.0);
  vec2 thrT = A * a * 1.6 - A.yx * cos(PI * t) * (weft ? 0.3 : 0.55);
  float thrH = prof * (0.45 + 0.55 * sin(PI * t)) * (weft ? 0.3 : 1.0);

  tilt = mix(waleT, thrT, lodT) * lodW * (1.0 + slub * 0.8);
  float crest = mix(0.52, mix(waleH, thrH, lodT), lodW) * (1.0 + slub * 0.5);
  float weftShow = mix(0.2, mix(smoothstep(0.3, 0.02, waleH), weft ? 1.0 : 0.0, lodT), lodW);

  // creases, one kind per patch of cloth: a fan of whiskers or a net of honeycombs, each a short tapered streak
  vec2 cp = uv / 1.5 + vec2(0.37, 0.11);
  vec2 ci = floor(cp), cf = fract(cp) - 0.5;
  vec3 ch = hash33(vec3(ci, 4.0));
  float wob = vnoise(vec3(uv * 6.0, 1.0)) - 0.5;
  float streaks = 0.0, zone = 0.0;
  float aa = fwu / 1.5;
  if (ch.x < 0.4) {
    vec2 p = vec2(cf.x * (ch.z < 0.5 ? 1.0 : -1.0) + 0.78, cf.y - (ch.y - 0.5) * 0.25);   // the fan springs from a point well off to one side
    float r = length(p);
    float ang = atan(p.y, p.x) + wob * 0.1;
    const float da = 0.062;
    float li = floor(ang / da + 0.5);
    float la = ang - li * da;
    vec3 lh = hash33(vec3(li, ci.x * 7.0 + ci.y, 9.0));
    float r0 = 0.46 + 0.16 * lh.x, r1 = 0.86 + 0.3 * lh.y;
    float along = clamp((r - r0) / (r1 - r0), 0.0, 1.0);
    float wdt = 0.024 * sin(PI * along) * (0.5 + 0.7 * lh.z) + aa;
    streaks = smoothstep(wdt, 0.0, abs(r * sin(la))) * sin(PI * along) * step(abs(li), 4.5) * step(r0, r) * step(r, r1) * step(0.2, lh.z);
    zone = smoothstep(0.42, 0.15, abs(r - 0.8)) * smoothstep(0.34, 0.15, abs(ang));
  } else if (ch.x < 0.68) {
    vec2 hp = uv * vec2(7.0, 11.0) + wob * 0.9;
    float brk = smoothstep(0.3, 0.6, vnoise(vec3(hp * 0.9, 5.0)));
    zone = smoothstep(0.36, 0.12, length(cf));
    streaks = smoothstep(0.17 + aa * 9.0, 0.0, hexEdge(hp)) * brk * zone * 0.9;
  }

  // felled seams every uSeam units, two rows of stitches and the selvedge beside them; yoke seams run across
  float sx = (fract(uv.x / uSeam - 0.27) - 0.5) * uSeam;
  float sy = (fract(uv.y / (uSeam * 1.7) - 0.4) - 0.5) * uSeam * 1.7;
  float aw = fwu * 1.1;
  float wid = max(0.009, fwu * 0.7);
  float vis = min(0.009 / wid * 1.8, 1.0);
  float dW = fwu / 0.05;
  float dashV = smoothstep(0.4 + dW, 0.4 - dW, abs(fract(uv.y / 0.05) - 0.5));
  float dashH = smoothstep(0.4 + dW, 0.4 - dW, abs(fract(uv.x / 0.05) - 0.5));
  float stitch = smoothstep(wid + aw, wid - aw, abs(abs(sx) - 0.032)) * dashV;
  stitch = max(stitch, smoothstep(wid + aw, wid - aw, abs(sy - 0.03)) * dashH) * vis;
  float seamShade = 1.0 - 0.5 * max(smoothstep(0.014 + aw, 0.0, abs(abs(sx) - 0.058)), smoothstep(0.014 + aw, 0.0, abs(sy)));
  tilt.x += sign(sx) * smoothstep(0.075, 0.052, abs(sx)) * smoothstep(0.035, 0.055, abs(sx)) * 0.9;
  tilt.y += smoothstep(0.03, 0.0, abs(sy)) * sign(sy) * 0.8;
  tilt *= 1.0 - 0.6 * stitch;
  float sel = smoothstep(0.022 + aw, 0.022 - aw, abs(sx - 0.1));
  float red = smoothstep(0.005 + aw, 0.005 - aw, abs(sx - 0.1)) * min(0.005 / max(aw, 0.005) * 2.0, 1.0);

  k = vec4(mix(crest, 0.85, sel * 0.7), weftShow * (1.0 - sel), stitch, seamShade);
  x = vec4(streaks, red, mix(tone, 0.95, sel), zone);
}

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 w = pow(abs(normalize(vObjNormal)), vec3(8.0));
  w /= (w.x + w.y + w.z);
  vec3 fp = fwidth(vObjPos);

  vec3 tiltO = vec3(0.0); vec4 k = vec4(0.0), x = vec4(0.0); float ws = 0.0;
  vec2 tl; vec4 kk, xx;
  if (w.x > 0.02) { denim(vObjPos.zy, max(fp.z, fp.y), tl, kk, xx); tiltO += w.x * vec3(0.0, tl.y, tl.x); k += w.x * kk; x += w.x * xx; ws += w.x; }
  if (w.y > 0.02) { denim(vObjPos.xz, max(fp.x, fp.z), tl, kk, xx); tiltO += w.y * vec3(tl.x, 0.0, tl.y); k += w.y * kk; x += w.y * xx; ws += w.y; }
  if (w.z > 0.02) { denim(vObjPos.xy, max(fp.x, fp.y), tl, kk, xx); tiltO += w.z * vec3(tl.x, tl.y, 0.0); k += w.z * kk; x += w.z * xx; ws += w.z; }
  tiltO /= ws; k /= ws; x /= ws;

  // warp direction in world space, and a brushed jitter across it so reflections smear into yarn streaks
  vec3 Tv = M * normalize(vec3(0.0, w.x + w.z, w.y) + 1e-4);
  vec3 Tu = M * normalize(vec3(w.y + w.z, 0.0, w.x) + 1e-4);
  vec3 N = normalize(s.N + M * tiltO * 0.5 * uRelief + Tu * (x.z - 0.5) * 0.5 * uSlub);
  Tv = normalize(Tv - N * dot(Tv, N) + 1e-4);

  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  float litSide = smoothstep(-0.2, 0.3, s.ndl);

  // metal yarn in two tones: the deep-dyed ends and the pale ones
  vec3 yarnCol = mix(uIndigo, uChrome, smoothstep(0.25, 0.75, x.z + (k.x - 0.5) * 0.3));
  vec3 env = studio(reflect(-s.V, N));
  float th = dot(Tv, s.H);
  float sinTH = sqrt(max(1.0 - th * th, 0.0));
  float metal = (pow(sinTH, 26.0) * 0.8 + pow(sinTH, 5.0) * 0.25) * litSide + pow(ndh, 60.0) * 0.8 * litSide;
  vec3 warp = yarnCol * (env * 0.75 + 0.06 + 0.22 * wrap * wrap + metal * uSheen) * (0.42 + 0.75 * k.x);
  vec3 weft = uIndigo * (0.14 + 0.3 * wrap + luma(env) * 0.25);
  vec3 col = mix(warp, weft, k.y * 0.8);

  // wear: lighter matte rust-gold, taking the wale crests first, with a soft halo over the creased patch
  float fade = clamp((x.x * 0.8 + x.w * 0.14) * uFade, 0.0, 0.85) * (0.45 + 0.55 * k.x / 0.6);
  vec3 worn = uFadeCol * (0.3 + 0.75 * wrap + luma(env) * 0.25) + mix(uFadeCol, vec3(1.0), 0.5) * pow(sinTH, 8.0) * 0.25 * litSide;
  col = mix(col, worn, clamp(fade, 0.0, 0.95));
  col *= k.w;
  vec3 thread = uStitch * (0.35 + 0.8 * wrap) + vec3(1.0, 0.9, 0.7) * pow(ndh, 20.0) * 0.4;
  col = mix(col, vec3(0.85, 0.08, 0.1) * (0.4 + 0.7 * wrap), clamp(x.y, 0.0, 1.0));
  col = mix(col, thread, clamp(k.z, 0.0, 1.0));

  col = col / (1.0 + 0.3 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
