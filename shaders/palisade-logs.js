import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'palisade-logs',
  name: 'Palisade Logs',
  family: 'Island Outpost',
  tagline: 'A camp stockade of split logs stood side by side: sun-bleached silver faces, black gaps between them, damp dark feet, two bands of sisal lashing and warm end grain on top',
  concepts: ['jittered object-space columns', 'half-round log normals with gap occlusion', 'twisted-rope lashing bands with contact shadow', 'height-driven damp and bleach gradients', 'end-grain rings on upward faces', 'derivative facet flattening'],
  perf: 'Light: about eight value-noise per pixel, no loops.',
  background: '#cfe6e1',
  floor: { uDamp: -20, uLash: 20, uLogW: 0.45, uRound: 0.4 },
  params: {
    uWood: { type: 'color', value: '#8e8f8a', label: 'Weathered wood' },
    uRope: { type: 'color', value: '#b39c70', label: 'Rope' },
    uLogW: { type: 'float', value: 0.24, min: 0.08, max: 0.8, step: 0.01, label: 'Log width' },
    uRound: { type: 'float', value: 0.75, min: 0, max: 1.5, step: 0.01, label: 'Log roundness' },
    uDamp: { type: 'float', value: -0.25, min: -3, max: 1, step: 0.01, label: 'Damp line height' },
    uLash: { type: 'float', value: 0.4, min: -1, max: 3, step: 0.01, label: 'Lashing height' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#2c2620', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it
uniform vec3 uWood;
uniform vec3 uRope;
uniform float uLogW;
uniform float uRound;
uniform float uDamp;
uniform float uLash;
uniform float uFacet;

vec3 ioFlatN(vec3 N) {
  vec3 fn = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  float l2 = dot(fn, fn);
  if (l2 < 1e-24) return N;
  fn *= inversesqrt(l2);
  if (dot(fn, N) < 0.0) fn = -fn;
  return normalize(mix(N, fn, uFacet));
}

float logEdge(float k) { return k + 0.32 * (hash13(vec3(k, 7.1, 3.3)) - 0.5); }

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 N0 = ioFlatN(s.N);

  vec3 on = abs(normalize(vObjNormal));
  vec3 aU = on.x < on.z ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec3 aD = on.x < on.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  float u = dot(vObjPos, aU);
  float v = vObjPos.y;
  float topFace = smoothstep(0.75, 0.9, on.y);

  // columns: one log each, edges jittered so widths vary
  float x = u / uLogW;
  float i = floor(x);
  float b0 = logEdge(i), b1 = logEdge(i + 1.0);
  if (x < b0) { i -= 1.0; b1 = b0; b0 = logEdge(i); }
  else if (x > b1) { i += 1.0; b0 = b1; b1 = logEdge(i + 1.0); }
  float lw = (b1 - b0) * uLogW;                 // this log's width, object units
  float t = (x - b0) / (b1 - b0);               // 0..1 across the log
  vec3 lh = hash33(vec3(i, 1.3, 8.9));
  float edgeD = min(t, 1.0 - t) * lw;           // distance to the gap
  float fwu = max(fwidth(u), 1e-4);

  // ---- weathered face ----
  float far = smoothstep(0.08, 0.25, fwidth(t));    // detail fades once a log is a few px wide
  float grain = vnoise(vec3(t * 5.0 + i * 13.0, v * 0.7, lh.x * 9.0));
  float fibre = vnoise(vec3(t * 22.0 + i * 5.0, v * 2.5, 2.0));
  vec3 wood = uWood * mix(0.82, 1.1, lh.y) * mix(vec3(1.04, 1.0, 0.94), vec3(0.95, 0.99, 1.04), lh.z);
  wood *= 0.86 + 0.26 * grain + 0.12 * (fibre - 0.5) * (1.0 - far);

  // one long check per log, opening and closing along its length
  float ck = abs(t - (0.32 + 0.36 * lh.x) - 0.03 * sin(v * 3.0 + lh.z * 6.0)) * lw;
  float ckOpen = smoothstep(0.45, 0.7, vnoise(vec3(v * 0.9, i * 3.1, 5.0)));
  float check = (1.0 - smoothstep(0.0, 0.004 + fwu, ck)) * ckOpen * (1.0 - far) * step(0.6, lh.z);
  // a knot now and then
  float kc = floor(v / 0.9 + lh.y);
  vec3 kh = hash33(vec3(i, kc, 4.4));
  vec2 kd = vec2((t - 0.3 - 0.4 * kh.x) * lw, (v / 0.9 + lh.y - kc - 0.5) * 0.9) / vec2(0.05, 0.08);
  float knot = step(0.8, kh.y) * (1.0 - smoothstep(0.7, 1.0, length(kd)));
  wood = mix(wood, wood * vec3(0.55, 0.48, 0.40), knot * 0.8);
  wood = mix(wood, wood * 0.4, check * 0.7);

  // sun-bleach high up, damp and a little green at the foot
  float wob = 0.1 * vnoise(vec3(u * 4.0, 0.0, i));
  float damp = 1.0 - smoothstep(uDamp - 0.28, uDamp + 0.12, v + wob);
  wood = mix(wood, wood * vec3(0.36, 0.36, 0.28) + vec3(0.0, 0.01, 0.006), damp);
  wood = mix(wood, wood * vec3(1.12, 1.1, 1.06), smoothstep(uDamp + 0.3, uDamp + 1.6, v) * (1.0 - damp) * 0.6);

  // ---- end grain on the tops ----
  vec2 ec = vec2((t - 0.5) * lw, dot(vObjPos, aD) * 0.9);
  float rr = length(ec) / (0.5 * lw);
  float rn = vnoise(vec3(ec * 12.0, i));
  float rings = smoothstep(0.55, 0.9, sin((rr * 6.0 + rn * 0.6) * 6.2832) * 0.5 + 0.5) * (1.0 - far);
  vec3 endC = mix(vec3(0.42, 0.27, 0.14), vec3(0.56, 0.40, 0.23), smoothstep(0.0, 0.8, rr));
  endC *= 1.0 - 0.18 * rings;
  endC = mix(endC, uWood * 0.8, smoothstep(0.85, 1.0, rr));            // grey sapwood rim
  wood = mix(wood, endC, topFace);

  // ---- gaps between logs ----
  float gap = 1.0 - smoothstep(0.011, 0.011 + fwu * 1.5, edgeD);
  float occ = mix(0.55, 1.0, smoothstep(0.0, 0.3, min(t, 1.0 - t)) * (1.0 - topFace) + topFace);

  // half-round faces: tilt the normal across the log
  vec3 Uw = normalize(M * aU);
  vec3 Nb = N0 + Uw * (2.0 * t - 1.0) * uRound * (1.0 - topFace) * (1.0 - far * 0.5);

  // ---- rope lashing, two turns of twisted sisal ----
  float rope = 0.0, ropeSh = 0.0, rr2 = 0.0;
  for (int k = 0; k < 2; k++) {
    float yb = uLash - float(k) * 0.75 + 0.012 * (lh.x - 0.5);
    float r = (v - yb) / 0.07;
    float inside = 1.0 - smoothstep(1.0 - fwidth(r) * 1.5, 1.0, abs(r));
    if (inside > rope) { rope = inside; rr2 = r; }
    ropeSh = max(ropeSh, (1.0 - smoothstep(0.0, 1.6, -r - 1.0)) * step(r, -1.0));
  }
  rope *= 1.0 - topFace;
  float twist = sin((v * 2.0 + u * 1.0) / 0.07 * 2.4);
  float tw = mix(twist, 0.0, smoothstep(0.1, 0.4, fwidth(v / 0.07)));
  vec3 ropeC = uRope * (0.78 + 0.22 * tw) * mix(0.9, 1.06, lh.z);
  ropeC *= mix(1.0, 0.55, damp);
  occ *= 1.0 - 0.55 * ropeSh * (1.0 - topFace);
  vec3 Vw = normalize(M * vec3(0.0, 1.0, 0.0));
  Nb = mix(Nb, N0 + Vw * rr2 * 0.9 + Uw * tw * 0.12, rope);
  Nb = normalize(Nb);

  vec3 alb = mix(wood, ropeC, rope);
  alb = mix(alb, vec3(0.035, 0.03, 0.025), gap * (1.0 - rope) * (1.0 - topFace * 0.6));

  // ---- tropical daylight ----
  float ndl = dot(Nb, s.L);
  vec3 sun = uLightColor * vec3(1.0, 0.87, 0.70) * 1.3;
  float key = smoothstep(-0.02, 0.4, ndl) * 0.45 + max(ndl, 0.0) * 0.6;
  vec3 sky = mix(vec3(0.12, 0.21, 0.23), vec3(0.30, 0.43, 0.46), 0.5 + 0.5 * Nb.y);
  vec3 bounce = vec3(0.20, 0.15, 0.10) * (0.5 - 0.5 * Nb.y);
  vec3 col = alb * ((sky + bounce) * occ + sun * key * mix(1.0, occ, 0.6));
  // dry silver sheen across the grain
  vec3 T = normalize(Vw - Nb * dot(Nb, Vw) + 1e-5);
  float tH = dot(T, s.H);
  col += sun * pow(sqrt(max(1.0 - tH * tH, 0.0)), 24.0) * 0.06 * (1.0 - damp) * (1.0 - gap) * smoothstep(0.0, 0.3, ndl) * (1.0 - topFace);
  float back = max(dot(-s.V, s.L), 0.0);
  col += alb * sun * pow(1.0 - s.ndv, 3.0) * back * 0.9;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
