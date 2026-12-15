import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sd-extra-eyes',
  name: 'Extra Eyes',
  family: 'Early diffusion',
  tagline: 'Blotchy painted fur where far too many eyes open, blink out of sync and look around',
  concepts: ['jittered-cell eye decals (object space)', 'almond lids with per-eye blink and gaze', 'streaked fur blotches', 'goggle rings and over-sharpened sockets', 'wall-paint speckle'],
  perf: 'Light: two single-cell eye lookups, one fbm pair and two stretched noises.',
  background: '#2c68cf',
  floor: { uHalo: 0, uDensity: 0.12, uEyes: 0.5, uGrain: 0.25, uGoggle: 0 },
  params: {
    uFur: { type: 'color', value: '#c98a4b', label: 'Fur' },
    uDark: { type: 'color', value: '#17110f', label: 'Dark fur' },
    uIris: { type: 'color', value: '#b4541c', label: 'Iris' },
    uEyes: { type: 'float', value: 1.05, min: 0.5, max: 4, step: 0.05, label: 'Eyes per unit' },
    uDensity: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Eye count' },
    uBlink: { type: 'float', value: 1, min: 0, max: 4, step: 0.05, label: 'Blink speed' },
    uGoggle: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Goggle rings' },
    uHalo: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Sharpen halo' },
    uGrain: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Paint speckle' },
    uOutlineColor: { type: 'color', value: '#120d0c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uFur;
uniform vec3 uDark;
uniform vec3 uIris;
uniform float uEyes;
uniform float uDensity;
uniform float uBlink;
uniform float uGoggle;
uniform float uHalo;
uniform float uGrain;

// One eye per grid cell, kept wholly inside its cell so a single lookup is enough.
// "Up" is object Y, so lids stay level whatever the surface does.
// Returns premultiplied-style rgb + coverage; socket = dark patch around it, ring = sharpen halo.
vec4 jankEye(vec3 q, float seed, float lit, out float socket, out float ring) {
  socket = 0.0; ring = 0.0;
  q += seed * vec3(0.37, 0.61, 0.13);
  vec3 id = floor(q);
  vec3 h = hash33(id + seed);
  vec3 h2 = hash33(id + seed + 5.3);
  if (h.x > uDensity) return vec4(0.0);

  float r = mix(0.2, 0.31, h.y);
  vec3 e = (fract(q) - 0.5 - (h2 - 0.5) * 0.18) / r;
  float dist = length(e);
  if (dist > 1.6) return vec4(0.0);
  float dx2 = max(dist * dist - e.y * e.y, 0.0);

  float t = uTime * uBlink * (0.6 + 0.8 * h.z) + h2.x * 30.0;
  float ph = fract(t * 0.23);
  float open = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.92, 0.98, ph));
  open *= mix(0.5, 1.0, h2.y);                       // some are sleepy

  float goggle = step(h2.x, uGoggle);
  float lid = mix(open * 0.72 * (1.0 - dx2) - abs(e.y), 0.8 - dist, goggle);
  float aa = fwidth(lid) + 1e-4;
  float inside = smoothstep(-aa, aa, lid);

  // gaze wanders; the offset is 3D so it works on any facing
  vec3 g = 0.17 * vec3(sin(t * 0.6 + h.y * 6.28), 0.5 * sin(t * 0.43 + h2.z * 6.28), cos(t * 0.6 + h.y * 6.28));
  float ir = length(e - g);
  float aai = fwidth(ir) + 1e-4;
  float irisR = mix(0.36, 0.52, h2.z);
  float pupR = irisR * (0.45 + 0.1 * sin(t * 1.3));

  vec3 sclera = mix(vec3(0.96, 0.94, 0.88), vec3(0.74, 0.5, 0.44), smoothstep(0.45, 1.0, dist));
  sclera *= 1.0 - 0.3 * smoothstep(-0.1, 0.5, e.y) * (1.0 - goggle);   // upper lid shadow
  vec3 irisCol = mix(uIris, vec3(0.42, 0.62, 0.7), step(0.78, h.z));
  irisCol *= 0.55 + 0.9 * smoothstep(pupR, irisR, ir);
  irisCol *= 1.0 - 0.6 * smoothstep(irisR * 0.82, irisR, ir);          // limbal ring
  vec3 c = mix(sclera, irisCol, 1.0 - smoothstep(irisR - aai, irisR + aai, ir));
  c = mix(c, vec3(0.015), 1.0 - smoothstep(pupR - aai, pupR + aai, ir));
  float glint = 1.0 - smoothstep(0.07, 0.07 + aai, length(e - g - vec3(0.06, 0.13, 0.06)));
  c = mix(c, vec3(1.0), glint);
  c *= 0.6 + 0.5 * lit;

  // lid line (a closed eye is just this slit) and the goggle's white ring
  float within = 1.0 - smoothstep(0.95, 1.1, dx2);
  float rim = (1.0 - smoothstep(0.07, 0.07 + aa, abs(lid))) * within * (1.0 - goggle);
  float aad = fwidth(dist) + 1e-4;
  float gRing = goggle * smoothstep(0.8 - aad, 0.8 + aad, dist) * (1.0 - smoothstep(1.02 - aad, 1.02 + aad, dist));
  float gLine = goggle * (1.0 - smoothstep(0.03, 0.03 + aad, abs(dist - 0.8)));

  vec3 rgb = mix(c, vec3(0.03, 0.02, 0.02), rim * (1.0 - inside));
  rgb = mix(rgb, vec3(0.97, 0.96, 0.93) * (0.7 + 0.4 * lit), gRing);
  rgb = mix(rgb, vec3(0.03), gLine);
  float a = max(max(inside, rim), gRing);

  socket = (1.0 - smoothstep(0.85, 1.35, dist)) * (1.0 - a);
  ring = smoothstep(1.2, 1.38, dist) * (1.0 - smoothstep(1.38, 1.58, dist));
  return vec4(rgb, a);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float lit = smoothstep(0.2, 0.8, wrap);

  // fur: tan and black blotches, combed downwards, melting into each other
  float warp = fbm(p * 1.6 + 3.0);
  float blot = smoothstep(0.4, 0.54, fbm(p * 1.15 + warp * 0.9 + 1.7));
  float strand = vnoise(vec3(p.x * 34.0, p.y * 4.0 + warp * 7.0, p.z * 34.0));
  float strand2 = vnoise(vec3(p.x * 70.0, p.y * 9.0 - warp * 5.0, p.z * 70.0) + 4.0);
  vec3 fur = mix(uFur, uDark, blot);
  fur = mix(fur, uFur * 1.3, (1.0 - blot) * smoothstep(0.55, 0.9, strand) * 0.5);
  fur = mix(fur, uFur * 0.7, blot * smoothstep(0.72, 0.95, strand2) * 0.3);
  fur *= 0.62 + 0.6 * strand * strand2 + 0.25 * strand;

  vec3 col = fur * (0.38 + 0.85 * lit) * mix(vec3(1.0), uLightColor, 0.6);

  // two generations of eyes, the small ones crowding over the big ones
  float so1, ri1, so2, ri2;
  vec4 e1 = jankEye(p * uEyes, 0.0, lit, so1, ri1);
  vec4 e2 = jankEye(p * uEyes * 1.87 + 0.4, 7.0, lit, so2, ri2);
  float so = max(so1, so2 * (1.0 - e1.a));
  col *= 1.0 - 0.72 * so;
  col += uHalo * 0.14 * max(ri1, ri2) * (1.0 - so) * (0.4 + lit) * fur * 4.0;
  col = mix(col, e1.rgb, e1.a);
  col = mix(col, e2.rgb, e2.a);

  // wall-paint speckle and a sky-coloured rim so the shape holds against the backdrop
  float sp = smoothstep(0.74, 0.82, vnoise(p * 46.0));
  float sp2 = smoothstep(0.78, 0.86, vnoise(p * 61.0 + 9.0));
  col = mix(col, vec3(0.93, 0.95, 1.0) * (0.5 + 0.6 * lit), sp * uGrain * 0.4);
  col *= 1.0 - sp2 * uGrain * 0.5;
  col += vec3(0.25, 0.4, 0.75) * pow(1.0 - s.ndv, 3.0) * 0.5;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
