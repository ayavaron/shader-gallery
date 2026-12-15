import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sd-upscaled-4x',
  name: 'Upscaled 4×',
  family: 'Early diffusion',
  tagline: 'A 512 px render blown up: blocky colour underneath, razor edges with ringing halos, invented detail on top',
  concepts: ['low-res chroma blocks (derivative extrapolation to block centres)', 'tone bands with unsharp-mask ringing', 'silhouette halo', 'hallucinated hairline detail', 'upscaler tile seams that re-roll', 'oversaturated flat palette'],
  perf: 'Light: one fbm, two noises, derivatives.',
  background: '#efe7d6',
  floor: { uShade: '#6f7fc4', uLit: '#e2a898', uWorms: 0.15, uTiles: 0.12, uHalo: 0.4, uBands: 3, uSaturate: 0.85 },
  params: {
    uShade: { type: 'color', value: '#1a3fc0', label: 'Shadow' },
    uLit: { type: 'color', value: '#e8201c', label: 'Light' },
    uHot: { type: 'color', value: '#fff3d6', label: 'Highlight' },
    uBands: { type: 'float', value: 4, min: 2, max: 8, step: 1, label: 'Tone bands' },
    uHalo: { type: 'float', value: 1, min: 0, max: 2, step: 0.01, label: 'Sharpen halo' },
    uPixel: { type: 'float', value: 9, min: 2, max: 32, step: 1, label: 'Source pixel (px)' },
    uWorms: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Invented detail' },
    uTiles: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Tile seams' },
    uSaturate: { type: 'float', value: 1.25, min: 0.5, max: 2, step: 0.01, label: 'Saturation' },
    uOutlineColor: { type: 'color', value: '#0c0b16', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uShade;
uniform vec3 uLit;
uniform vec3 uHot;
uniform float uBands;
uniform float uHalo;
uniform float uPixel;
uniform float uWorms;
uniform float uTiles;
uniform float uSaturate;

vec3 ramp(float t) {
  vec3 c = mix(uShade * 0.55, uShade, smoothstep(0.0, 0.3, t));
  c = mix(c, uLit, smoothstep(0.36, 0.62, t));
  return mix(c, uHot, smoothstep(0.86, 0.98, t));
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec2 sp = screenPx();

  // the 512 px source: slide the object position to the centre of its big pixel
  vec2 off = ((floor(sp / uPixel) + 0.5) * uPixel - sp) * uDpr;
  vec3 pc = p + dFdx(p) * off.x + dFdy(p) * off.y;
  float blot = fbm(pc * 1.9 + 4.0);                         // blocky colour variation
  float chroma = vnoise(pc * 5.0 + 8.0);

  // tone bands: crisp at full resolution, with the upscaler's overshoot either side of each edge
  float tone = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0) * 0.8 + (blot - 0.47) * 0.36 + 0.02;
  tone += 0.25 * pow(s.ndh, 40.0);
  float x = clamp(tone, 0.0, 0.999) * uBands;
  float f = fract(x), b = floor(x);
  float fw = fwidth(x) + 1e-4;
  float up = f / fw, dn = (1.0 - f) / fw;                   // px past / before a band edge
  float hw = 3.5;
  float ringUp = exp(-up / hw) * cos(up / hw * 1.6) * step(0.5, b);
  float ringDn = exp(-dn / hw) * cos(dn / hw * 1.6) * step(b, uBands - 1.5);
  float halo = uHalo * 0.22 * (ringUp - ringDn);

  float t = (b + 0.5) / uBands;
  vec3 col = ramp(t);
  // blocky chroma drift: hue leans by source pixel, not by output pixel
  col = mix(col, col.gbr * 0.6 + col * 0.5, (chroma - 0.5) * 0.35);
  col *= 0.9 + 0.25 * blot;

  // invented detail: hairlines the upscaler is sure it saw
  float wn = vnoise(p * 7.0 + vec3(0.0, uTime * 0.04, 0.0)) * 6.0 + vnoise(p * 19.0) * 0.6;
  float wl = abs(fract(wn) - 0.5);
  float aw = fwidth(wn) + 1e-4;
  float worm = (1.0 - smoothstep(aw * 0.6, aw * 1.6, wl)) * smoothstep(0.35, 0.6, vnoise(p * 2.6 + 3.0));
  col = mix(col, col * 0.45, worm * uWorms * 0.8);
  float wl2 = abs(fract(wn + 0.12) - 0.5);
  col += (1.0 - smoothstep(aw * 0.6, aw * 1.6, wl2)) * worm * uWorms * 0.25;   // and its sharpened twin

  col += halo;

  // silhouette halo: bright fringe, then a dark one, just inside the edge
  float ev = s.ndv / (fwidth(s.ndv) + 1e-4);
  col += uHalo * 0.25 * exp(-ev / 5.0) * cos(ev / 5.0 * 1.3);

  // the upscaler works in tiles and they never quite agree
  vec2 tile = floor(sp / 112.0);
  float tick = floor(uTime * 0.5 + hash13(vec3(tile, 5.0)) * 4.0);
  vec3 th = hash33(vec3(tile, tick));
  col *= 1.0 + (th.x - 0.5) * 0.3 * uTiles;
  col = mix(col, col.brg, (th.y - 0.5) * 0.16 * uTiles);

  col = mix(vec3(luma(col)), col, uSaturate);
  col = clamp(col, 0.0, 1.0) * mix(vec3(1.0), uLightColor, 0.4);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
