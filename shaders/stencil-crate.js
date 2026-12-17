import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'stencil-crate',
  name: 'Stencil Crate',
  family: 'Island Outpost',
  tagline: 'A military supply crate dropped on the beach: olive drab brushed over plank grain, a big sprayed stencil of block arrows, and corners scuffed back to pale wood',
  concepts: ['per-face planar coordinates with crate tiling', 'distance-field stencil with bridges and overspray falloff', 'paint over board grain with cupped boards', 'edge and gap wear masks revealing wood', 'derivative facet flattening', 'warm-key / teal-shade daylight'],
  perf: 'Light: six value-noise per pixel, closed-form shapes.',
  background: '#d3e6e2',
  floor: { uHalf: 1.2, uBoardW: 0.3, uWear: 0.4 },
  params: {
    uPaint: { type: 'color', value: '#5d6238', label: 'Olive drab' },
    uStencilC: { type: 'color', value: '#e0d3a3', label: 'Stencil paint' },
    uBoardW: { type: 'float', value: 0.2, min: 0.06, max: 0.6, step: 0.01, label: 'Board width' },
    uMark: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Stencil size' },
    uWear: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Edge wear' },
    uHalf: { type: 'float', value: 0.5, min: 0.2, max: 3, step: 0.01, label: 'Crate half-size' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#262818', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it
uniform vec3 uPaint;
uniform vec3 uStencilC;
uniform float uBoardW;
uniform float uMark;
uniform float uWear;
uniform float uHalf;
uniform float uFacet;

vec3 ioFlatN(vec3 N) {
  vec3 fn = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  float l2 = dot(fn, fn);
  if (l2 < 1e-24) return N;
  fn *= inversesqrt(l2);
  if (dot(fn, N) < 0.0) fn = -fn;
  return normalize(mix(N, fn, uFacet));
}

float sdBox2(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// one block arrow pointing +y, with a stencil bridge between shaft and head
float sdArrow(vec2 p) {
  float shaft = sdBox2(p - vec2(0.0, -0.13), vec2(0.075, 0.23));
  float k = 0.2 / 0.34;
  float head = max(-(p.y - 0.1), (abs(p.x) - (0.44 - p.y) * k) / sqrt(1.0 + k * k));
  float d = min(shaft, head);
  return max(d, 0.022 - abs(p.y - 0.1));
}

float sdMark(vec2 q) {
  float d = min(sdArrow(q - vec2(-0.3, 0.0)), sdArrow(q - vec2(0.3, 0.0)));
  float bar = sdBox2(q - vec2(0.0, -0.55), vec2(0.52, 0.06));
  bar = max(bar, 0.02 - abs(abs(q.x) - 0.17));                 // two bridges in the bar
  return min(d, bar);
}

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 N0 = ioFlatN(s.N);
  vec3 p = vObjPos;
  vec3 on = abs(normalize(vObjNormal));

  // face frame: sides use (horizontal, y), lids use (x, z); boards run horizontally
  bool lid = on.y > max(on.x, on.z);
  vec2 ab = lid ? p.xz : vec2(on.x > on.z ? p.z : p.x, p.y);
  vec3 aB = lid ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  // tile crate faces so big surfaces read as stacked crates
  vec2 cell = floor(ab / (2.0 * uHalf) + 0.5);
  vec2 fc = ab - cell * 2.0 * uHalf;                  // -uHalf..uHalf on each face
  vec3 ch = hash33(vec3(cell, lid ? 5.0 : 1.0));

  // boards across b
  float bx = fc.y / uBoardW + 0.5;
  float bid = floor(bx);
  float bt = fract(bx);
  vec3 bh = hash33(vec3(bid, cell.x + ch.x * 7.0, 2.0));
  float fwb = max(fwidth(bx), 1e-4);
  float far = smoothstep(0.08, 0.25, fwb);
  float gapD = min(bt, 1.0 - bt) * uBoardW;
  float gap = 1.0 - smoothstep(0.006, 0.006 + fwb * uBoardW * 1.5, gapD);

  float grain = vnoise(vec3(fc.x * 1.6 + bh.x * 9.0, bt * 5.0, bid * 3.0 + bh.y * 7.0));
  float grainF = vnoise(vec3(fc.x * 4.0, bt * 16.0, bid + 4.0));

  // olive drab, faded where the sun reaches and per board
  float up = max(N0.y, 0.0);
  vec3 paint = uPaint * (0.85 + 0.25 * bh.z) * (0.92 + 0.16 * grain + 0.08 * (grainF - 0.5) * (1.0 - far));
  paint = mix(paint, vec3(luma(paint)) * vec3(1.25, 1.22, 1.05), 0.25 * up + 0.15 * ch.y);

  // wear: scuffs along the face edges and the board edges
  float edgeD = uHalf - max(abs(fc.x), abs(fc.y));
  float wn = vnoise(p * 6.0 + 3.0);
  float wn2 = vnoise(p * 2.2 + 9.0);
  float waa = max(fwidth(edgeD), 1e-4) * 1.5;
  float wearW = uWear * (0.02 + 0.09 * wn2 * wn2 + 0.03 * wn);
  float wearE = 1.0 - smoothstep(wearW - waa, wearW + waa, edgeD);
  float wearB = (1.0 - smoothstep(0.0, 0.02 + 0.03 * wn, gapD)) * smoothstep(0.62, 0.72, wn2 + 0.3 * uWear * wn);
  float wear = max(wearE, wearB * uWear);
  vec3 wood = vec3(0.50, 0.38, 0.22) * (0.85 + 0.3 * grain);

  // stencil, sprayed: crisp core, soft overspray halo, worn with the paint
  vec2 q = fc / (uHalf * max(uMark, 1e-3) * 0.78);
  q.y -= 0.05;
  float d = sdMark(q) * uHalf * uMark * 0.78;          // back to object units
  float daa = max(fwidth(d), 1e-4);
  float core = 1.0 - smoothstep(-daa, daa, d);
  float spray = exp(-max(d, 0.0) / (0.007 + 0.008 * wn)) * 0.28;
  float speck = mix(vnoise(p * 70.0), 0.5, far);
  float mark = clamp(core * (0.88 + 0.12 * speck) + spray * (0.3 + 1.0 * speck) * (1.0 - core), 0.0, 1.0);
  mark *= step(0.01, uMark) * (1.0 - 0.85 * smoothstep(0.74, 0.86, wn * 0.55 + wn2 * 0.65));
  vec3 stc = uStencilC * (0.9 + 0.1 * grain);
  paint = mix(paint, stc, mark * (1.0 - gap));

  vec3 alb = mix(paint, wood, wear);
  alb = mix(alb, vec3(0.03, 0.03, 0.02), gap);
  float occ = mix(0.6, 1.0, smoothstep(0.0, 0.22, min(bt, 1.0 - bt)));

  // each board cups a little
  vec3 Bw = normalize(M * aB);
  vec3 Nb = normalize(N0 + Bw * (bt - 0.5) * 0.45 * (1.0 - far));

  float ndl = dot(Nb, s.L);
  vec3 sun = uLightColor * vec3(1.0, 0.87, 0.70) * 1.3;
  float key = smoothstep(-0.02, 0.4, ndl) * 0.45 + max(ndl, 0.0) * 0.6;
  vec3 sky = mix(vec3(0.12, 0.21, 0.23), vec3(0.30, 0.43, 0.46), 0.5 + 0.5 * Nb.y);
  vec3 bounce = vec3(0.20, 0.15, 0.10) * (0.5 - 0.5 * Nb.y);
  vec3 col = alb * ((sky + bounce) * occ + sun * key * mix(1.0, occ, 0.6));
  // flat paint has a faint satin; raw wood none
  col += sun * 0.05 * pow(s.ndh, 16.0) * (1.0 - wear) * (1.0 - gap) * smoothstep(0.0, 0.2, ndl);
  float back = max(dot(-s.V, s.L), 0.0);
  col += alb * sun * pow(1.0 - s.ndv, 3.0) * back * 0.9;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
