import { NPR_HEAD, NOISE, ENV_HEAD, ENV_LOOKUP } from './common.js';

// Environment: a cobalt sky whose cumulus are fans of fingers. Direction-driven, no derivatives,
// so the same function fills a cube map (envmap.js) or is drawn straight onto a sky dome.
const ENV = /* glsl */ `
uniform vec3 uSky;
uniform vec3 uHaze;
uniform vec3 uCloud;
uniform vec3 uShade;
uniform float uCover;
uniform float uPuff;
uniform float uFingers;
uniform float uJank;
uniform float uDrift;

// One billow = a fan of fingers round a centre. rel is in billow radii. rgb + coverage.
vec4 fingerPuff(vec2 rel, vec3 h, vec2 sun2) {
  // lumpy, wider than tall: a billow, not a sunburst
  rel += 0.13 * vec2(sin(rel.y * 5.0 + h.x * 9.0), sin(rel.x * 4.0 + h.y * 9.0));
  rel.y *= 1.2;
  float r = length(rel);
  if (r > 1.08) return vec4(0.0);
  float nF = floor(uFingers * (0.7 + 0.6 * h.x));
  float u = (atan(rel.y, rel.x) / 6.2832 + 0.5) * nF + 0.4 * sin(r * 3.0 + h.z * 6.0);   // fingers bend as they go
  float fi = mod(floor(u), nF), ac = fract(u) - 0.5;
  vec3 hf = hash33(vec3(fi, h.x * 91.0, h.y * 57.0));

  // tip radius; now and then one curls in and out
  float rt = mix(0.62, 1.0, hf.x * hf.x) + 0.07 * step(0.55, hf.y) * sin(uTime * (0.5 + hf.z) + hf.x * 20.0);
  // jank: a finger that forks toward the tip, a finger pointing back into the cloud
  float fork = step(1.0 - uJank * 0.4, hf.z) * smoothstep(rt * 0.5, rt * 0.62, r);
  float wrong = step(hf.y, uJank * 0.22);
  float acw = mix(ac, fract((ac + 0.5) * 2.0) - 0.5, fork);          // across, in this finger's own widths
  float wloc = 6.2832 / nF * rt * mix(1.0, 0.5, fork);               // its width, in billow radii
  float a = mix((r - rt) / wloc + 0.5, (0.6 - r) / wloc + 0.5, wrong);   // along, 0 at the centre of the round tip

  float dF = a < 0.0 ? abs(acw) : length(vec2(acw, a));
  float cover = 1.0 - smoothstep(0.4, 0.47, dF);
  cover *= mix(1.0, 1.0 - smoothstep(0.98, 1.0, r), wrong);          // the wrong-way one is cut off square at the rim
  float palm = 1.0 - smoothstep(0.42, 0.56, r);                      // the middle of the billow is plain cloud
  cover = max(cover, palm);
  cover *= smoothstep(-0.36, -0.27, rel.y + 0.05 * sin(rel.x * 8.0 + h.y * 6.0));   // flat cumulus base

  // soft cloud shading: the billow's sunny side, each finger's own roundness on top
  float prof = mix(sqrt(max(1.0 - 4.0 * acw * acw, 0.0)), 0.8 + 0.2 * sin(r * 26.0 + h.x * 9.0), palm);
  float sunSide = dot(rel, sun2);
  float lit = 0.5 + 0.3 * sunSide + 0.22 * rel.y + 0.3 * (prof - 0.65) + 0.18 * sqrt(max(1.0 - r * r, 0.0));
  lit = smoothstep(0.12, 0.85, lit);
  vec3 c = mix(uShade, uCloud, lit);
  c = mix(c, mix(mix(uShade, uHaze, 0.55), vec3(1.0), lit), palm * 0.75);   // the cloud proper is whiter than its fingers
  float edge = smoothstep(0.22, 0.44, dF) * (1.0 - palm);
  c = mix(c, uShade * 0.85, edge * 0.5);                             // blood under the edges
  c += 0.3 * edge * (lit - 0.45);                                    // over-sharpened rim: bright in sun, dark in shade

  // knuckles: creases run round the billow like its scalloped shading
  float bow = 0.4 * acw * acw * wloc;
  float k3 = mix(9.0, abs(r + bow - rt * 0.76), step(hf.x, uJank * 0.5));   // one knuckle too many
  float kd = min(min(abs(r + bow - rt * 0.68), abs(r + bow - rt * 0.84)), k3) / wloc;
  float crease = (1.0 - smoothstep(0.03, 0.08, kd)) + 0.45 * (1.0 - smoothstep(0.02, 0.06, abs(kd - 0.17)));
  crease *= (1.0 - smoothstep(0.24, 0.38, abs(acw))) * (1.0 - palm);
  c = mix(c, uShade * 0.55, clamp(crease, 0.0, 1.0) * 0.75);
  c *= 1.0 + 0.12 * (1.0 - smoothstep(0.0, 0.5, kd)) * lit;

  // nail at the tip only, catching the sun
  vec2 nq = vec2(acw / 0.24, (a + 0.05) / 0.38);
  float nd = length(max(abs(nq) - 0.5, 0.0)) - 0.45;
  float nail = (1.0 - smoothstep(-0.05, 0.05, nd)) * step(hf.z, 0.92) * (1.0 - palm);
  vec3 nc = mix(uCloud, vec3(1.0), 0.4) * (0.62 + 0.42 * lit);
  nc = mix(nc, vec3(1.0), smoothstep(0.45, 0.85, nq.y) * 0.6);
  nc += 0.5 * smoothstep(0.14, 0.0, abs(nq.x + 0.3)) * smoothstep(0.8, 0.0, abs(nq.y)) * max(sunSide + 0.4, 0.0);
  c = mix(c, nc, nail);
  c = mix(c, uShade * 0.5, (1.0 - smoothstep(0.04, 0.1, abs(nd))) * step(hf.z, 0.92) * (1.0 - palm) * 0.6);
  return vec4(c, cover);
}

vec3 proceduralEnv(vec3 d) {
  float below = step(d.y, 0.0);
  d.y = abs(d.y);                                                    // below the horizon: the sky again, as a hazy reflection
  vec3 sun = normalize(vec3(uLightPos.x, max(uLightPos.y, 1.0), uLightPos.z));

  // sky: cobalt overhead, pale haze along the horizon, glow round the sun
  float el = pow(smoothstep(0.0, 0.45, d.y), 0.6);
  vec3 col = mix(uHaze, uSky * mix(1.0, 0.72, d.y), el);
  float sd = max(dot(d, sun), 0.0);
  col += uHaze * (pow(sd, 6.0) * 0.25 + pow(sd, 60.0) * 0.5) + vec3(1.0, 0.97, 0.9) * smoothstep(0.9985, 0.9992, sd);

  // cloud band: clouds are laid out by compass bearing and elevation, like a painted backdrop,
  // so every cumulus is seen side-on wherever you look (the slightly wrong perspective)
  float nX = max(floor(22.0 * uPuff), 3.0);
  float az = atan(d.z, d.x) / 6.2832 + 0.5;
  float sunAz = atan(sun.z, sun.x) / 6.2832 + 0.5;
  vec2 cp = vec2((az + uTime * uDrift * 0.002) * nX, asin(min(d.y, 1.0)) * nX / 6.2832 + 0.25);
  vec2 cell = floor(cp);
  vec2 sun2 = normalize(vec2(sin((sunAz - az) * 6.2832), 0.8));
  float r1 = 9.0, r2 = 9.0;
  vec2 rel1 = vec2(0.0), rel2 = vec2(0.0);
  vec3 h1 = vec3(0.0), h2 = vec3(0.0);
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 id = cell + vec2(float(i), float(j));
    vec2 idw = vec2(mod(id.x, nX), id.y);                            // bearings wrap
    vec3 h = hash33(vec3(idw, 7.0));
    // billows gather into masses, and thin out with height
    float ang = idw.x / nX * 6.2832;
    float mass = vnoise(vec3(cos(ang) * 1.6, sin(ang) * 1.6, idw.y * 0.6 + 3.0)) + (h.z - 0.5) * 0.4 - 0.07 * idw.y;
    if (mass < 1.0 - uCover || idw.y < 0.0) continue;
    float R = mix(0.7, 1.05, h.z);
    vec2 rel = (cp - (id + 0.5 + (h.xy - 0.5) * vec2(0.7, 0.5))) / R;
    float rr = length(rel);
    if (rr < r1) { r2 = r1; rel2 = rel1; h2 = h1; r1 = rr; rel1 = rel; h1 = h; }
    else if (rr < r2) { r2 = rr; rel2 = rel; h2 = h; }
  }
  float fade = (1.0 - exp(-d.y * 9.0));                               // cloud masses sit above the horizon and haze out toward it
  vec4 pb = r2 < 1.08 ? fingerPuff(rel2, h2, sun2) : vec4(0.0);
  vec4 pa = r1 < 1.08 ? fingerPuff(rel1, h1, sun2) : vec4(0.0);
  float halo = smoothstep(1.1, 0.95, r1) * (1.0 - pa.a) * (1.0 - pb.a);
  col *= 1.0 - 0.16 * halo * fade;                                   // dark sharpen fringe in the sky round each cloud
  vec3 hz = mix(uHaze, vec3(1.0), 0.3);
  col = mix(col, mix(hz, pb.rgb * 0.92, 0.35 + 0.65 * fade), pb.a * smoothstep(0.0, 0.05, d.y) * (1.0 - smoothstep(0.8, 0.96, d.y)));
  col = mix(col, mix(hz, pa.rgb, 0.35 + 0.65 * fade), pa.a * smoothstep(0.0, 0.05, d.y) * (1.0 - smoothstep(0.8, 0.96, d.y)));

  col = mix(col, mix(col, uHaze, 0.45) * 0.78, below);
  return col;
}
`;

export default {
  id: 'sd-too-many-fingers',
  name: 'Too Many Fingers',
  family: 'Early diffusion',
  tagline: 'A cobalt sky of cumulus that turn out to be fans of fingers: knuckled billows, nails catching the sun, a few pointing the wrong way',
  concepts: ['direction-driven sky (cube map or sky dome)', 'cellular billows as radial finger fans', 'rounded tips with nail decals', 'knuckle creases, forks and wrong-way fingers', 'elevation haze and sun glow', 'over-sharpened cloud fringes', 'normal / view-ray projection blend'],
  perf: 'Moderate: nine billow candidates, two finger fans evaluated per pixel.',
  background: '#1f4fc0',
  floor: { uWindow: 1 },
  params: {
    uSky: { type: 'color', value: '#1846c8', label: 'Sky' },
    uHaze: { type: 'color', value: '#a9c6ee', label: 'Horizon haze' },
    uCloud: { type: 'color', value: '#fbe9dc', label: 'Cloud / skin light' },
    uShade: { type: 'color', value: '#d27f86', label: 'Cloud / skin shadow' },
    uCover: { type: 'float', value: 0.62, min: 0, max: 1, step: 0.01, label: 'Cloud cover' },
    uPuff: { type: 'float', value: 1.0, min: 0.3, max: 4, step: 0.05, label: 'Billow scale' },
    uFingers: { type: 'float', value: 34, min: 8, max: 60, step: 1, label: 'Fingers per billow' },
    uJank: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Forks / wrong way / extra knuckles' },
    uDrift: { type: 'float', value: 1, min: 0, max: 5, step: 0.05, label: 'Drift' },
    uWindow: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Sky direction: normal → view ray' },
    uOutlineColor: { type: 'color', value: '#101a52', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  env: { code: ENV },
  fragmentShader: NPR_HEAD + NOISE + ENV_HEAD + ENV + ENV_LOOKUP + /* glsl */ `
uniform float uWindow;

void main() {
  NPR s = nprSetup();
  // Which way is "sky" at this pixel? The outward normal wraps the sky round an object
  // (zenith on top, horizon round the sides). The view ray makes the surface a window onto it.
  // On a sky dome seen from its centre the two agree; set 1 for a dome seen from anywhere inside.
  vec3 nOut = normalize(vWorldNormal);
  vec3 ray = normalize(vWorldPos - cameraPosition);
  vec3 dir = normalize(mix(nOut, ray, uWindow) + vec3(0.0, 0.55 * (1.0 - uWindow), 0.0));   // objects lean toward the sky half
  vec3 col = envLookup(dir);

  // on objects: a little form shading and a haze rim, so they read as things in the sky
  float form = 1.0 - uWindow;
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  col *= mix(1.0, 0.74 + 0.36 * smoothstep(0.1, 0.9, wrap), form);
  col = mix(col, uHaze, pow(1.0 - s.ndv, 3.0) * 0.35 * form);
  // upscaler grain
  col *= 0.97 + 0.06 * hash13(vec3(floor(screenPx() / 1.5), floor(uTime * 8.0)));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
