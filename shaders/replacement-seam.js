import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'replacement-seam',
  name: 'Replacement Seam',
  family: 'Stop motion',
  tagline: 'Replacement-face puppet: printed parts meet at split lines and swap for mismatched copies',
  concepts: ['stepped time (parts swap on twos)', 'object-space split planes with chipped core', '3D-print layer lines as bump and contour rings', 'per-part colour and gloss mismatch', 'soft resin wrap lighting'],
  perf: 'Light: a handful of hashes and value-noise lookups plus a derivative bump.',
  background: '#2c4a52',
  floor: { uSkin: '#6d8f8c', uBlush: '#6d8f8c', uSeamWidth: 0.0, uMismatch: 0.0, uLayerDepth: 0.0, uGloss: 0.4 },
  params: {
    uSkin: { type: 'color', value: '#f1c9a5', label: 'Printed skin' },
    uBlush: { type: 'color', value: '#e2705f', label: 'Blush' },
    uShadow: { type: 'color', value: '#6a3f5e', label: 'Shadow tint' },
    uGap: { type: 'color', value: '#2a1620', label: 'Seam gap' },
    uSeamY: { type: 'float', value: 0.22, min: -0.6, max: 0.9, step: 0.01, label: 'Brow seam height' },
    uSeamWidth: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.05, label: 'Seam width' },
    uMismatch: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Part mismatch' },
    uLayers: { type: 'float', value: 26, min: 8, max: 80, step: 1, label: 'Print layers per unit' },
    uLayerDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Layer line depth' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gloss' },
    uFps: { type: 'float', value: 12, min: 2, max: 24, step: 1, label: 'Frames per second' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSkin;
uniform vec3 uBlush;
uniform vec3 uShadow;
uniform vec3 uGap;
uniform float uSeamY;
uniform float uSeamWidth;
uniform float uMismatch;
uniform float uLayers;
uniform float uLayerDepth;
uniform float uGloss;
uniform float uFps;

vec3 bumpNormal(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * N - g);
}

// which copy of a part is on the puppet this frame
vec3 partVersion(float part, float fr, float hold) {
  float ep = mod(floor((fr + part * 1.0) / hold), 59.0);
  return hash33(vec3(ep * 1.37 + 0.5, part * 3.1 + 1.5, 6.5));
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float fr = floor(uTime * uFps);
  float mm = uMismatch;

  // the mouth plate swaps on twos, the brow less often, the body rarely
  vec3 vTop = partVersion(0.0, fr, 6.0);
  vec3 vMid = partVersion(1.0, fr, 2.0);
  vec3 vBot = partVersion(2.0, fr, 16.0);

  // two split surfaces, each part seated a hair differently every swap
  float d1 = dot(p, normalize(vec3(0.20, 1.0, 0.10))) - uSeamY - 0.035 * sin(p.x * 3.1 + 1.0)
           + (vMid.x - 0.5) * 0.020 * mm;
  float d2 = dot(p, normalize(vec3(-0.28, 1.0, -0.16))) - (uSeamY - 0.52) - 0.03 * sin(p.z * 2.7)
           + (vMid.y - 0.5) * 0.020 * mm;

  vec3 ver; float part;
  if (d1 > 0.0) { ver = vTop; part = 0.0; }
  else if (d2 > 0.0) { ver = vMid; part = 1.0; }
  else { ver = vBot; part = 2.0; }
  vec3 dv = (ver - 0.5) * mm;

  // print layers: each copy came off the bed at a slightly different tilt and height
  vec3 axis = normalize(vec3(dv.x * 0.45, 1.0, dv.y * 0.45));
  float ly = dot(p, axis) * uLayers + ver.z * mm;
  float lw = fwidth(ly);
  float lfade = 1.0 - smoothstep(0.35, 0.9, lw);
  float st = fract(ly);
  float bead = abs(2.0 * st - 1.0);                         // 1 at the groove between layers
  // hand sanding wipes the lines out in patches (different on every copy)
  float sanded = smoothstep(0.38, 0.62, vnoise(p * 1.9 + ver * 2.0 * min(mm, 1.0) + part));
  float lineAmt = uLayerDepth * lfade * mix(1.0, 0.22, sanded);
  float h = -pow(bead, 3.0) * 0.5 / uLayers * 0.55 * lineAmt;

  float sw = 0.011 * uSeamWidth;
  float gd = min(abs(d1), abs(d2));
  float seamOn = min(uSeamWidth * 4.0, 1.0);
  h -= exp(-gd * 55.0) * 0.012 * seamOn;                    // parts round off toward the split

  vec3 N = bumpNormal(s.N, h);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);

  // colour: every copy printed a touch warmer, paler or pinker
  vec3 base = mix(uSkin, uBlush, clamp(0.08 + dv.y * 0.36, 0.0, 1.0));
  base *= 1.0 + dv.x * 0.30;
  // the face plate is colour-printed, the rest cast: never quite the same stock
  if (mm > 0.0) base = part == 1.0 ? mix(base, uBlush, 0.10) * 1.04 : (part == 2.0 ? base * vec3(0.93, 0.92, 0.95) : base);
  // airbrushed blush that never lands in quite the same place
  float bl = smoothstep(0.46, 0.70, vnoise(p * 1.7 + 0.8 + dv * 0.9));
  base = mix(base, uBlush, bl * 0.60 * (part == 1.0 ? 1.0 : 0.5));
  // colour banding per layer and powder grain
  float band = hash13(vec3(floor(ly), part + 2.0, 3.0)) - 0.5;
  base *= 1.0 + band * 0.07 * lineAmt;
  base *= 1.0 - 0.16 * smoothstep(0.55, 1.0, bead) * lineAmt;
  float gfade = 1.0 - smoothstep(0.4, 1.3, length(fwidth(p)) * 60.0);
  base *= 1.0 + (vnoise(p * 60.0 + ver * 3.0) - 0.5) * 0.10 * gfade;

  // the split: dark gap, chipped white core on the lip, soft occlusion
  float aa = fwidth(gd) + 1e-5;
  float chipN = vnoise(p * 26.0 + part * 2.0);
  float lipW = sw * (1.6 + 3.2 * smoothstep(0.45, 0.8, chipN));
  float lip = (1.0 - smoothstep(lipW, lipW + aa, gd)) * seamOn;
  base = mix(base, vec3(0.93, 0.92, 0.88), lip * 0.8);
  base *= 1.0 - 0.28 * exp(-gd * 22.0) * seamOn;
  float gap = (1.0 - smoothstep(sw - aa, sw + aa, gd)) * step(1e-4, sw);

  float fo = hash13(vec3(mod(fr, 97.0), 4.0, 9.0)) - 0.5;
  float lit = smoothstep(-0.40, 0.95, ndl);
  vec3 col = base * mix(uShadow * 1.1, uLightColor * (1.0 + 0.05 * fo), lit);
  col += base * vec3(1.0, 0.4, 0.3) * pow(1.0 - abs(ndl), 3.0) * 0.14;
  float gl = uGloss * clamp(1.0 + dv.z * 1.3, 0.2, 2.0) * mix(1.0, 1.5, sanded);
  col += uLightColor * (pow(ndh, 34.0) * 0.20 + pow(ndh, 180.0) * 0.25) * gl * smoothstep(-0.1, 0.3, ndl);
  col += vec3(0.9, 0.95, 1.0) * pow(1.0 - s.ndv, 4.0) * 0.10 * uGloss * (0.3 + 0.7 * lit);

  col = mix(col, uGap * (0.6 + 0.4 * lit), gap);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
