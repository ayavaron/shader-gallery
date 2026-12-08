import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'topo-map',
  name: 'Topo Map',
  family: 'Signals & abstraction',
  tagline: 'Contour lines of world height on a tinted, hill-shaded survey sheet',
  concepts: ['world-height contour lines', 'index-contour hierarchy', 'hypsometric tinting', 'hillshade from the light', 'fbm terrain warp', 'survey graticule'],
  perf: 'Cheap: 3 fbm taps per pixel.',
  background: '#e9e2cf',
  floor: { uTerrain: 4.2, uRelief: 1.0, uInterval: 0.2, uRange: 2.0, uBase: -0.75 },
  params: {
    uInterval: { type: 'float', value: 0.14, min: 0.04, max: 0.6, step: 0.01, label: 'Contour interval' },
    uRange: { type: 'float', value: 2.4, min: 0.5, max: 6, step: 0.05, label: 'Tint range (height)' },
    uBase: { type: 'float', value: -0.15, min: -3, max: 1, step: 0.05, label: 'Sea level' },
    uTerrain: { type: 'float', value: 0.6, min: 0, max: 6, step: 0.05, label: 'Terrain wobble' },
    uRelief: { type: 'float', value: 0.45, min: 0, max: 2, step: 0.01, label: 'Hillshade relief' },
    uShade: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Hillshade strength' },
    uInk: { type: 'color', value: '#7a4a2c', label: 'Contour ink' },
    uIndexInk: { type: 'color', value: '#4d2a16', label: 'Index contour ink' },
    uGrid: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Graticule' },
    uOutlineColor: { type: 'color', value: '#4d2a16', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.6, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uInterval;
uniform float uRange;
uniform float uBase;
uniform float uTerrain;
uniform float uRelief;
uniform float uShade;
uniform vec3 uInk;
uniform vec3 uIndexInk;
uniform float uGrid;

float terrainH(vec2 p) {
  return fbm(vec3(p * 0.3, 3.7)) - 0.45;
}

// hypsometric tint ramp in sRGB: sea, lowland green, straw, ochre, brown, snow
vec3 hypso(float t) {
  vec3 sea = vec3(0.62, 0.79, 0.88);
  vec3 c0 = vec3(0.60, 0.78, 0.56);
  vec3 c1 = vec3(0.83, 0.88, 0.58);
  vec3 c2 = vec3(0.95, 0.82, 0.52);
  vec3 c3 = vec3(0.80, 0.56, 0.38);
  vec3 c4 = vec3(0.97, 0.95, 0.93);
  vec3 c = c0;
  c = mix(c, c1, smoothstep(0.12, 0.30, t));
  c = mix(c, c2, smoothstep(0.34, 0.52, t));
  c = mix(c, c3, smoothstep(0.58, 0.78, t));
  c = mix(c, c4, smoothstep(0.86, 1.00, t));
  return mix(sea, c, smoothstep(-0.02, 0.02, t));
}

float contour(float fh, float halfPx) {
  float w = fwidth(fh) + 1e-5;
  float d = abs(fract(fh - 0.5) - 0.5) / w;       // distance to nearest line in px
  float line = 1.0 - smoothstep(halfPx - 0.6, halfPx + 0.6, d);
  return line * (1.0 - smoothstep(0.22, 0.5, w)); // fade where lines would moire
}

void main() {
  NPR s = nprSetup();
  vec2 xz = vWorldPos.xz;
  float e = 0.1;
  float t0 = terrainH(xz);
  float tx = terrainH(xz + vec2(e, 0.0));
  float tz = terrainH(xz + vec2(0.0, e));

  float h = vWorldPos.y + t0 * uTerrain;
  float t = (h - uBase) / uRange;

  // hillshade: bump the geometric normal with the terrain gradient
  vec2 grad = vec2(tx - t0, tz - t0) / e * uTerrain;
  float flatness = smoothstep(0.4, 0.95, s.N.y);
  vec3 Nb = normalize(s.N + vec3(-grad.x, 0.0, -grad.y) * uRelief * flatness);
  float hs = clamp(dot(Nb, s.L) * 0.5 + 0.5, 0.0, 1.0);
  float shade = mix(1.0, 0.45 + 1.0 * hs * hs * (3.0 - 2.0 * hs) * 0.9, uShade);

  vec3 col = hypso(t);
  col *= shade;
  col += vec3(0.1, 0.09, 0.04) * pow(s.ndh, 40.0);   // faint paper sheen

  // blue graticule on the horizontal planes
  float gridMask = flatness * uGrid;
  vec2 gp = xz;
  vec2 gw = fwidth(gp) + 1e-5;
  vec2 gd = abs(fract(gp - 0.5) - 0.5) / gw;
  float gl = 1.0 - smoothstep(0.3, 1.1, min(gd.x, gd.y));
  gl *= 1.0 - smoothstep(0.2, 0.5, max(gw.x, gw.y));
  col = mix(col, vec3(0.30, 0.52, 0.72), gl * gridMask * 0.55);

  // contour lines, every fifth is an index contour
  float fh = h / uInterval;
  float minor = contour(fh, 0.55);
  float major = contour(fh / 5.0, 0.9);
  col = mix(col, uInk, minor * 0.85);
  col = mix(col, uIndexInk, major);

  // paper grain
  col *= 0.97 + 0.06 * vnoise(vObjPos * 90.0 + xz.xyx * 30.0);

  col = srgbToLinear(col);
  col *= 0.55 + 0.45 * uLightColor;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
