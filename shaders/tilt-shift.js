import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'tilt-shift',
  name: 'Tilt-Shift Miniature',
  family: 'Film & lens',
  tagline: 'A tilted lens turns the scene into a tabletop model village: roads, hedges, roofs and trees are pin-sharp in one strip across the frame and melt to soft colour above and below it',
  concepts: ['screen-space focus band with a circle of confusion above and below', 'procedural diorama ground: road grid, dashes, hedges, striped fields, roofed houses and tree crowns with sun-side shading and shadows', 'analytic defocus: every edge widens and every small feature fades with the blur radius', 'hand-painted toy bands on the objects that blur with them', 'highlights that bloom wider out of focus', 'silhouettes melting into the backdrop', 'saturation push on an S-curve, fine grain'],
  perf: 'Light: three hashes and one branch for the ground, two value noises for the flock, one value noise and a hash for the grain.',
  background: '#a9cfe6',
  floor: { uDiorama: 1 },
  params: {
    uSubject: { type: 'color', value: '#e5402a', label: 'Toy paint' },
    uDiorama: { type: 'float', value: 0, min: 0, max: 1, step: 0.01, label: 'Model village ground (for the floor)' },
    uBand: { type: 'float', value: 0.46, min: 0, max: 1, step: 0.005, label: 'Focus height on screen' },
    uBandWidth: { type: 'float', value: 0.10, min: 0, max: 0.6, step: 0.005, label: 'Focus band width' },
    uBlur: { type: 'float', value: 20.0, min: 0, max: 50, step: 0.5, label: 'Defocus strength (px)' },
    uSaturation: { type: 'float', value: 1.5, min: 0.5, max: 2.2, step: 0.01, label: 'Saturation' },
    uBackdrop: { type: 'color', value: '#a9cfe6', label: 'Backdrop (edges melt into it)' },
    uGrain: { type: 'float', value: 0.25, min: 0, max: 1.5, step: 0.01, label: 'Grain' },
    uOutlineColor: { type: 'color', value: '#0a0a0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uSubject;
uniform float uDiorama;
uniform float uBand;
uniform float uBandWidth;
uniform float uBlur;
uniform float uSaturation;
uniform vec3 uBackdrop;
uniform float uGrain;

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
vec3 skyDome(vec3 d) {
  vec3 sky = mix(vec3(0.80, 0.88, 0.96), vec3(0.22, 0.45, 0.90), smoothstep(0.0, 0.8, d.y));
  return mix(vec3(0.30, 0.34, 0.20), sky, smoothstep(-0.12, 0.08, d.y));
}
// how much of a ripple of the given wavelength survives a blur of radius e
float survive(float e, float wavelength) {
  float k = e / wavelength;
  return exp(-12.0 * k * k);
}
// blurred coverage of a shape: sd is its signed distance (negative inside), e the blur radius,
// size its half-width. The edge widens with the blur and a small shape fades as it spreads out
float inside(float sd, float e, float size) {
  return smoothstep(e, -e, sd) * size / (size + 0.8 * e);
}

// a model village seen from above: blocks between roads, each a field, a row of houses or a wood
vec3 diorama(vec2 p, float e, vec2 sunDir) {
  const float B = 1.36;
  vec2 c = floor(p / B);
  vec2 f = (fract(p / B) - 0.5) * B;
  vec3 h = hash33(vec3(c, 11.0));
  vec2 af = abs(f);
  float db = B * 0.5 - max(af.x, af.y);                 // distance in from the middle of the road
  vec3 grassA = vec3(0.13, 0.40, 0.08), grassB = vec3(0.36, 0.52, 0.10);
  vec3 col;
  if (h.x < 0.36) {
    // field: mown or ploughed in stripes
    vec3 base = mix(mix(grassA, grassB, h.y), vec3(0.58, 0.50, 0.20), step(0.55, h.z));
    float along = h.y < 0.5 ? f.x : f.y;
    col = base * (1.0 + 0.30 * sin(along * 6.28318 / 0.11) * survive(e, 0.11));
  } else if (h.x < 0.72) {
    // houses on lawns, four by four
    col = mix(grassA, grassB, 0.3 + 0.4 * h.y);
    const float S = 0.272;
    vec2 sub = f / S;
    vec2 sc = floor(sub);
    vec2 sf = (fract(sub) - 0.5) * S;
    vec3 hh = hash33(vec3(c * 7.0 + sc, 5.0));
    bool turned = hh.x > 0.5;
    vec2 hs = turned ? vec2(0.06, 0.095) : vec2(0.095, 0.06);
    float lot = step(0.22, hh.z) * step(max(abs(sc.x + 0.5), abs(sc.y + 0.5)), 1.6);
    vec2 sp = sf + sunDir * 0.05;
    float shadow = inside(max(abs(sp.x) - hs.x, abs(sp.y) - hs.y), e + 0.012, 0.09) * lot;
    col *= 1.0 - 0.6 * shadow;
    float roof = inside(max(abs(sf.x) - hs.x, abs(sf.y) - hs.y), e, 0.06) * lot;
    vec3 tile = hh.y < 0.5 ? vec3(0.72, 0.20, 0.08) : (hh.y < 0.78 ? vec3(0.24, 0.27, 0.34) : vec3(0.80, 0.10, 0.08));
    float across = turned ? sf.x : sf.y;
    float sunAcross = turned ? sunDir.x : sunDir.y;
    tile *= 1.0 - 0.38 * clamp(across * sign(sunAcross) / (e + 0.008), -1.0, 1.0);   // lit and shaded pitch
    col = mix(col, tile, roof);
  } else {
    // a wood: round crowns, lit on the sun side, each with its shadow
    col = grassA * 0.85;
    const float S = 0.17;
    vec2 sub = f / S;
    vec2 sc = floor(sub);
    vec3 th = hash33(vec3(c * 13.0 + sc, 9.0));
    vec2 sf = (fract(sub) - 0.5) * S - (th.xy - 0.5) * 0.05;
    float r = 0.042 + 0.028 * th.z;
    float grows = step(0.2, th.x) * step(0.24, db);
    col *= 1.0 - 0.6 * inside(length(sf + sunDir * 0.045) - r, e + 0.01, r) * grows;
    vec3 crown = mix(vec3(0.03, 0.19, 0.05), vec3(0.14, 0.40, 0.07), th.y);
    crown *= 1.0 - 0.5 * clamp(dot(sf, sunDir) / (r + e), -1.0, 1.0);
    col = mix(col, crown, inside(length(sf) - r, e, r) * grows);
  }
  // hedge round the block, kerb, road and its centre dashes
  col = mix(col, vec3(0.03, 0.15, 0.04), inside(abs(db - 0.185) - 0.024, e, 0.024) * step(0.3, h.z));
  col = mix(col, vec3(0.70, 0.69, 0.64), inside(abs(db - 0.125) - 0.012, e, 0.012));
  col = mix(col, vec3(0.20, 0.21, 0.23), inside(db - 0.115, e, 0.115));
  float along = af.x > af.y ? f.y : f.x;
  float dash = inside(abs(db) - 0.008, e, 0.008) * smoothstep(-e - 0.004, e + 0.004, sin(along * 6.28318 / 0.22)) * step(abs(along), B * 0.5 - 0.13);
  col = mix(col, vec3(0.92, 0.90, 0.80), dash);
  return col;
}

void main() {
  NPR s = nprSetup();
  vec3 o = modelMatrix[3].xyz;

  // the tilted lens: sharp only in one horizontal strip of the frame
  vec2 uv = gl_FragCoord.xy / uResolution;
  float cocn = smoothstep(0.0, 0.26, abs(uv.y - uBand) - uBandWidth * 0.5);
  float foot = length(fwidth(vWorldPos));              // world units per device pixel
  float sigma = cocn * uBlur * foot * uDpr * 0.5;      // blur radius in world units
  float e = max(foot * 0.7, sigma);
  float melt = cocn * clamp(uBlur / 14.0, 0.0, 2.0);

  // toys: a body colour, a cream band and dark pinstripes painted round each one
  vec3 body = hueTurn(uSubject, 0.095 * o.x + 3.3 * o.z);
  float bf = (fract(vObjPos.y / 0.62 + 0.25) - 0.5) * 0.62;
  body = mix(body, vec3(0.93, 0.89, 0.78), inside(abs(bf) - 0.075, e, 0.075));
  body = mix(body, body * 0.18, inside(abs(abs(bf) - 0.115) - 0.013, e, 0.013));

  vec3 ground = diorama(vWorldPos.xz, e, normalize(s.L.xz + 1e-5));
  vec3 albedo = mix(body, ground, uDiorama);
  // flock and paint texture, the first thing the blur takes away
  float flock = (vnoise(vWorldPos * 60.0) - 0.5) * survive(e, 0.033) + (vnoise(vWorldPos * 23.0 + 3.0) - 0.5) * survive(e, 0.087);
  albedo *= 1.0 + flock * mix(0.16, 0.5, uDiorama);

  float ndl = max(s.ndl, 0.0);
  float fres = 0.04 + 0.96 * pow(1.0 - s.ndv, 5.0);
  vec3 sun = uLightColor * vec3(1.0, 0.97, 0.90) * 2.3;
  vec3 fill = mix(vec3(0.26, 0.30, 0.16), vec3(0.42, 0.52, 0.72), s.N.y * 0.5 + 0.5) * 0.8;
  vec3 scene = albedo * (sun * ndl + fill);
  float gloss = 1.0 - 0.85 * uDiorama;
  float m = clamp(melt, 0.0, 1.0);
  float shin = mix(190.0, 7.0, m);
  scene += sun * (shin + 2.0) * 0.125 * pow(s.ndh, shin) * ndl * 0.05 * gloss;
  scene += sun * m * 0.22 * pow(s.ndh, 3.0) * ndl * gloss;               // highlights bloom out of focus
  scene += skyDome(reflect(-s.V, s.N)) * fres * 0.55 * gloss;

  // out of the band, edges dissolve into what is behind them
  scene = mix(scene, uBackdrop * 0.95, clamp(melt * 0.7, 0.0, 0.85) * pow(1.0 - s.ndv, 2.0));

  vec2 q = (uv - 0.5) * 2.0;
  float fall = 1.0 + 0.16 * dot(q, q);
  scene /= fall * fall;

  // punchy, like a postcard of a model village
  vec3 enc = filmCurve(scene, vec3(0.36), vec3(1.4));
  enc = mix(vec3(luma(enc)), enc, uSaturation);
  float l = luma(enc);
  enc += filmGrain(screenPx(), 1.2, 24.0) * uGrain * 0.10 * (0.35 + 2.6 * l * (1.0 - l));

  vec3 col = pow(clamp(enc, 0.0, 1.0), vec3(2.2));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
