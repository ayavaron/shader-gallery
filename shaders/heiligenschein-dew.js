import { NPR_HEAD, NOISE } from './common.js';

// Heiligenschein: natural retroreflection from dew. Each droplet focuses the sun onto the leaf just
// behind it and sends the light back the way it came, so a bright halo sits around the anti-solar
// point: the spot where the shadow of your own head falls.
// The sun here is its own directional light, fixed to the camera: behind and a little above the viewer,
// so the anti-solar point is always on screen and follows you, as the real halo does.
// The scene light (uLightPos) is only ordinary lighting for the green.
export default {
  id: 'heiligenschein-dew',
  name: 'Heiligenschein Dew',
  family: 'Light & optics',
  tagline: 'Dewy turf with a glowing halo around the shadow of your own head',
  concepts: ['retroreflection from droplet lenses (halo around the anti-solar point)', 'camera-fixed directional sun', 'opposition surge (shadow hiding)', 'observer head-and-shoulders shadow', 'dew-drop lattice with rim, caustic and glint', 'fbm turf with blade streaks', 'camera flash term', 'distance LOD to mean return'],
  perf: 'Moderate: one fbm, one value noise and two droplet lattices per pixel.',
  background: '#101a22',
  floor: { uDrops: 26, uGrass: '#235a2a' },
  params: {
    uGrass: { type: 'color', value: '#6aa32c', label: 'Grass' },
    uDew: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Dew amount' },
    uDrops: { type: 'float', value: 34, min: 6, max: 80, step: 0.5, label: 'Drops per unit' },
    uSunDown: { type: 'float', value: 8, min: -15, max: 40, step: 0.25, label: 'Sun elevation above view axis (°)' },
    uSunSide: { type: 'float', value: -1, min: -30, max: 30, step: 0.25, label: 'Sun offset sideways (°)' },
    uHalo: { type: 'float', value: 7, min: 2, max: 20, step: 0.25, label: 'Halo width (°)' },
    uHaloGain: { type: 'float', value: 3.4, min: 0, max: 5, step: 0.05, label: 'Halo strength' },
    uShadow: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Head shadow' },
    uShimmer: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.02, label: 'Dew glints' },
    uFlash: { type: 'float', value: 0.0, min: 0, max: 2, step: 0.01, label: 'Camera flash' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uGrass;
uniform float uDew;
uniform float uDrops;
uniform float uSunDown;
uniform float uSunSide;
uniform float uHalo;
uniform float uHaloGain;
uniform float uShadow;
uniform float uShimmer;
uniform float uFlash;

const vec3 SUN = vec3(1.0, 0.93, 0.78);

vec3 camRight() { return vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); }
vec3 camUp() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }
vec3 camFwd() { return -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); }
float angDeg(vec3 a, vec3 b) { return degrees(atan(length(cross(a, b)), dot(a, b))); }

// droplets return in a soft lobe (the leaf sits a little out of focus): bright core, fading by ~2.5 widths
float halo(float a, float sig) {
  float x = a / max(sig, 0.05);
  return 0.65 * exp(-x * x) + 0.35 * exp(-x * x * 0.22);
}

void dropAt(vec3 gp, out vec3 q, out float r, out float h) {
  vec3 cell = floor(gp);
  h = hash13(cell);
  q = fract(gp) - 0.5 - (hash33(cell) - 0.5) * 0.35;
  r = (0.2 + 0.22 * fract(h * 5.3)) * step(h, uDew);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // turf: soft tufts with blade streaks
  float tuft = fbm(p * 2.3);
  float blade = vnoise(vec3(p.x * 44.0, p.y * 7.0, p.z * 44.0) + tuft * 4.0);
  vec3 grass = uGrass * (0.5 + 1.0 * tuft);
  grass = mix(grass * vec3(0.55, 0.7, 0.6), grass * vec3(1.25, 1.2, 0.8), blade);

  // dew: two interleaved lattices of droplets
  vec3 gp = p * uDrops;
  vec3 q, q2; float r, h, r2, h2;
  dropAt(gp, q, r, h);
  dropAt(gp.zxy + 0.5, q2, r2, h2);
  q2 = q2.yzx;
  if (length(q2) * r < length(q) * r2) { q = q2; r = r2; h = h2; }
  float d = length(q);
  float pw = length(fwidth(gp));
  float lod = 1.0 - smoothstep(0.5, 1.4, pw);
  float da = pw * 0.6 + 1e-4;
  float drop = (1.0 - smoothstep(r - da, r + da, d)) * step(0.01, r);
  float rr = clamp(d / max(r, 0.01), 0.0, 1.0);
  float lens = 1.0 - rr * rr;
  float cover = uDew * 0.3;                                // share of the surface under drops

  // the sun: behind the viewer. Its anti-solar direction is the view axis turned down and sideways
  vec3 R = camRight(), U = camUp(), F = camFwd();
  vec3 anti = normalize(F - U * tan(radians(uSunDown)) + R * tan(radians(uSunSide)));
  vec3 toSun = -anti;
  vec3 ray = -s.V;
  float aS = angDeg(ray, anti);                            // angle from the anti-solar point
  float cS = smoothstep(-0.05, 0.35, dot(s.N, toSun));
  // shadow of the observer's head and shoulders, in degrees around the anti-solar point
  vec3 ax = normalize(cross(anti, U)), ay = cross(ax, anti);
  vec2 sp = degrees(vec2(dot(ray, ax), dot(ray, ay)) / max(dot(ray, anti), 0.2));
  float breathe = 1.0 + 0.03 * sin(uTime * 0.8);
  float head = 1.0 - smoothstep(0.8, 1.9, length(sp) / breathe);
  float shoulders = 1.0 - smoothstep(0.55, 1.25, length((sp + vec2(0.0, 3.3)) / vec2(3.6, 2.0)));
  float torso = (1.0 - smoothstep(1.6, 2.8, abs(sp.x))) * (1.0 - smoothstep(-3.6, -2.6, sp.y)) * smoothstep(-14.0, -5.0, sp.y);
  float shadow = uShadow * max(head, max(shoulders, torso * 0.8)) * cS;
  float sunVis = 1.0 - shadow;

  // camera flash: the same optics, everything in a soft cone
  float obs = 1.2 * (1.0 - 0.5 * cos(uTime * 0.45));
  float cF = smoothstep(-0.05, 0.35, s.ndv);
  float off = angDeg(ray, F);
  float beam = exp(-off * off / 90.0) * uFlash;

  // ordinary green from the scene light, with a touch of warm sun and a fuzzy rim
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float diff = 0.08 + 0.62 * pow(wrap, 1.4);
  vec3 col = grass * diff * uLightColor;
  col += grass * 0.22 * max(dot(s.N, toSun), 0.0) * sunVis * SUN;
  col += grass * 0.2 * pow(1.0 - s.ndv, 3.0) * wrap * uLightColor;

  // each drop by day: dark refracting rim, a caustic on the far side, a pin glint
  vec3 Lt = s.L - s.N * s.ndl;
  float shim = 0.5 + 0.5 * sin(uTime * (0.6 + 1.7 * h) + h * 40.0);
  float caustic = smoothstep(0.75, 0.2, length(q / max(r, 0.01) + Lt * 0.45)) * 0.5;
  float pin = smoothstep(0.22, 0.08, length(q / max(r, 0.01) - Lt * 0.5));
  col = mix(col, col * (0.55 + 0.9 * caustic) + grass * 0.1, drop * lod);
  col += uLightColor * pin * drop * lod * 0.35 * step(0.5, fract(h * 3.7)) * smoothstep(0.0, 0.3, s.ndl) * (0.6 + 0.4 * shim);
  vec3 jn = normalize(s.N + (vec3(h, fract(h * 17.3), fract(h * 71.7)) - 0.5) * 1.1);
  float gl = pow(max(dot(jn, s.H), 0.0), 260.0) * smoothstep(0.0, 0.2, s.ndl);
  col += uLightColor * gl * uShimmer * 1.6 * (0.5 + 0.5 * shim) * mix(cover, drop * lens * 2.0, lod);

  // opposition surge: near the anti-solar point the blades hide their own shadows
  float surgeS = exp(-aS / (uHalo * 1.3)) * cS * sunVis;
  col += grass * (0.9 * surgeS * SUN + 0.6 * exp(-obs / 9.0) * cF * beam);

  // heiligenschein: droplets glow from within around the anti-solar point.
  // Far away the drops merge, but the glow still rides on the blades, so it never turns to fog.
  float hS = halo(aS, uHalo) * cS * sunVis;
  float hF = halo(obs, 8.0) * cF * beam;
  float oneDrop = drop * (0.3 + 2.4 * lens * lens) * (0.4 + 1.3 * fract(h * 9.1 + 0.15 * shim));
  float merged = cover * (0.35 + 1.5 * blade) * (0.7 + 0.6 * tuft);
  float dew = mix(merged, oneDrop, lod);
  vec3 glow = mix(vec3(1.0), uGrass * 2.4, 0.5);
  col += glow * uHaloGain * dew * (hS * SUN + hF);

  float mx = max(col.r, max(col.g, col.b)) + 1e-4;
  col *= (1.0 - exp(-mx * 1.15)) / mx;
  col += vec3(0.6) * (1.0 - exp(-max(mx - 0.9, 0.0) * 0.5));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
