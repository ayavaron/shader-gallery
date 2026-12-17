import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'aviation-stripes',
  name: 'Aviation Stripes',
  family: 'Island Outpost',
  tagline: 'Radio-mast paint in the salt wind: bold international-orange and chalky white bands, chipped along the tape lines and in patches to dark steel, with rust weeping down from every chip',
  concepts: ['object-space banding with hand-taped edges', 'threshold chipping biased to band seams', 'rust runs from look-up samples of the chip field', 'chalking and sun-fade per paint', 'metal vs enamel vs chalk specular', 'derivative facet flattening'],
  perf: 'Light: seven value-noise per pixel, no loops.',
  background: '#cfe4ec',
  floor: { uBand: 1.4, uChip: 0.25, uWeep: 0.4 },
  params: {
    uOrange: { type: 'color', value: '#c95a30', label: 'Orange' },
    uWhite: { type: 'color', value: '#d0ccc0', label: 'White' },
    uBand: { type: 'float', value: 0.36, min: 0.08, max: 3, step: 0.01, label: 'Band height' },
    uChip: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Paint chipping' },
    uWeep: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Rust weeping' },
    uChalk: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Chalky fade' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#2e2a28', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it
uniform vec3 uOrange;
uniform vec3 uWhite;
uniform float uBand;
uniform float uChip;
uniform float uWeep;
uniform float uChalk;
uniform float uFacet;

vec3 ioFlatN(vec3 N) {
  vec3 fn = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  float l2 = dot(fn, fn);
  if (l2 < 1e-24) return N;
  fn *= inversesqrt(l2);
  if (dot(fn, N) < 0.0) fn = -fn;
  return normalize(mix(N, fn, uFacet));
}

void main() {
  NPR s = nprSetup();
  vec3 N0 = ioFlatN(s.N);
  vec3 p = vObjPos;
  float v = p.y;
  vec3 on = abs(normalize(vObjNormal));
  float u = on.x < on.z ? p.x : p.z;

  // bands, their tape lines wandering a little
  float bb = (v + 0.025 * (vnoise(vec3(u * 2.5, v * 0.5, 1.0)) - 0.5) * min(uBand * 4.0, 1.0)) / uBand;
  float id = floor(bb);
  float f = fract(bb);
  float de = min(f, 1.0 - f) * uBand;                 // object units to the nearest tape line
  float fv = max(fwidth(v), 1e-4);
  float isOrange = mod(id, 2.0);
  // the band across the nearest line is always the other colour: blend toward it at the line
  float edgeMix = 0.5 - 0.5 * smoothstep(0.0, fv * 1.2, de);   // 0.5 at the line, 0 inside
  float orange = mix(isOrange, 1.0 - isOrange, edgeMix);

  // paint: orange sun-faded toward salmon, white chalking and yellowing in soft clouds
  float cloud = vnoise(p * 1.7 + 3.0);
  float up = max(N0.y, 0.0);
  vec3 oc = mix(uOrange, uOrange * vec3(1.05, 1.25, 1.35) + 0.04, uChalk * (0.25 + 0.45 * cloud + 0.3 * up));
  vec3 wc = mix(uWhite, uWhite * vec3(1.0, 0.95, 0.84), uChalk * smoothstep(0.35, 0.8, cloud) * 0.8);
  wc *= 1.0 - 0.07 * uChalk * vnoise(p * 6.0);
  vec3 paint = mix(wc, oc, orange);

  // chips: two-octave field pushed up along the tape lines
  float cnA = vnoise(p * 3.2 + 7.0);
  float cn = cnA * 0.75 + vnoise(p * 7.5) * 0.25;
  float seam = 1.0 - smoothstep(0.0, 0.05, de);
  float th = 0.86 - uChip * 0.32;
  float fieldC = cn + seam * 0.22 + 0.05 * orange;     // orange over white lifts first
  float caa = clamp(fwidth(fieldC), 0.004, 0.04);
  float chip = smoothstep(th - caa, th + caa, fieldC);
  float rim = smoothstep(th - 0.07, th - caa, fieldC) * (1.0 - chip);   // rust ring round each chip

  // rust weeping: look up the coarse chip field above this point
  float weep = 0.0;
  for (int k = 1; k <= 4; k++) {
    float d = 0.03 + 0.025 * float(k * k);
    vec3 q = p + vec3(0.0, d, 0.0);
    float ca = vnoise(q * 3.2 + 7.0) * 0.75 + 0.25 * 0.5;
    weep = max(weep, smoothstep(th - 0.08, th + 0.02, ca + 0.08) * (1.0 - float(k) * 0.17));
  }
  float drip = smoothstep(0.35, 0.6, vnoise(vec3(u * 18.0, v * 0.5, 2.0)));
  weep *= drip * uWeep * (1.0 - chip);

  vec3 steel = vec3(0.075, 0.08, 0.085) * (0.8 + 0.4 * cnA);
  vec3 rust = mix(vec3(0.20, 0.06, 0.018), vec3(0.34, 0.11, 0.03), cnA);
  vec3 alb = paint;
  alb = mix(alb, mix(paint, rust, 0.85), clamp(weep * 1.2, 0.0, 1.0));
  alb = mix(alb, rust, rim * 0.85);
  alb = mix(alb, mix(steel, rust * 0.7, smoothstep(0.5, 0.8, vnoise(p * 7.0))), chip);

  // light: warm low sun, teal shade
  float ndl = dot(N0, s.L);
  vec3 sun = uLightColor * vec3(1.0, 0.88, 0.72) * 1.2;
  float key = smoothstep(-0.02, 0.4, ndl) * 0.45 + max(ndl, 0.0) * 0.55;
  vec3 sky = mix(vec3(0.12, 0.21, 0.24), vec3(0.30, 0.43, 0.47), 0.5 + 0.5 * N0.y);
  vec3 bounce = vec3(0.20, 0.15, 0.10) * (0.5 - 0.5 * N0.y);
  vec3 col = alb * (sky + bounce + sun * key);

  // specular: enamel orange keeps some gloss, chalky white little, bare steel a hard glint
  float gloss = mix(mix(0.05, 0.16, orange) * (1.0 - uChalk * 0.6), 0.5, chip) * (1.0 - weep * 0.8);
  float shin = mix(24.0, 70.0, chip);
  col += sun * gloss * pow(s.ndh, shin) * smoothstep(0.0, 0.2, ndl);
  float back = max(dot(-s.V, s.L), 0.0);
  col += alb * sun * pow(1.0 - s.ndv, 3.0) * back * 0.9;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
