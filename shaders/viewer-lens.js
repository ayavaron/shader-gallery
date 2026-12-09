import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'viewer-lens',
  name: 'Viewer Lens',
  family: 'Impossible optics',
  tagline: 'A lens with no shape: each object bends a star chart around the line from your eye to its centre, with a perfect ring and a black core that ignore its surface',
  concepts: ['refraction from the eye-to-centre axis instead of the surface normal (point-mass lens equation)', 'Einstein ring, inverted inner image and magnification brightening', 'black core with a thin photon line', 'procedural star chart: gilt latitude/longitude graticule, ecliptic and hashed stars', 'the scene lamp drawn into the chart, so it is lensed into arcs when it passes behind', 'thin glass rim and glint from the true normal'],
  perf: 'Light: one star-cell hash and a few line functions.',
  background: '#0a1030',
  floor: { uRing: 0, uStars: 0.6, uSheen: 0.3 },
  params: {
    uSkyA: { type: 'color', value: '#0b1445', label: 'Chart deep' },
    uSkyB: { type: 'color', value: '#27418f', label: 'Chart pale' },
    uInk: { type: 'color', value: '#f2c66a', label: 'Chart lines' },
    uRing: { type: 'float', value: 0.55, min: 0, max: 1.2, step: 0.01, label: 'Ring radius (object units)' },
    uHole: { type: 'float', value: 0.5, min: 0, max: 0.95, step: 0.01, label: 'Black core (of the ring)' },
    uGrid: { type: 'float', value: 60, min: 12, max: 120, step: 4, label: 'Chart lines per half-turn' },
    uStars: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Stars' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Glass rim' },
    uOutlineColor: { type: 'color', value: '#f2c66a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSkyA;
uniform vec3 uSkyB;
uniform vec3 uInk;
uniform float uRing;
uniform float uHole;
uniform float uGrid;
uniform float uStars;
uniform float uSheen;

uniform mat4 modelMatrix; // three.js sets this for every program

float gridLine(float x, float w) {
  float a = fwidth(x) + 1e-5;
  float d = abs(fract(x + 0.5) - 0.5);
  return (1.0 - smoothstep(w * a, (w + 1.2) * a, d)) * (1.0 - smoothstep(0.3, 0.6, a));
}

// a celestial chart wrapped round the world: graticule, ecliptic, stars and the lamp as its sun
vec3 starChart(vec3 d, vec3 lampDir) {
  float lat = asin(clamp(d.y, -1.0, 1.0));
  float lon = atan(d.z, d.x);
  vec3 col = mix(uSkyA, uSkyB, 0.5 + 0.5 * sin(lat * 2.0 + 0.6));
  col = mix(col, uSkyB * 1.25, 0.35 * smoothstep(0.35, 0.75, fbm(d * 2.2 + 3.0)));

  float cl = cos(lat);
  float g = gridLine(lat * uGrid / 3.14159, 0.5);
  g = max(g, gridLine(lon * uGrid / 3.14159, 0.5) * smoothstep(0.12, 0.3, cl));
  // every sixth line heavier
  float gh = gridLine(lat * uGrid / 18.8496, 1.2);
  gh = max(gh, gridLine(lon * uGrid / 18.8496, 1.2) * smoothstep(0.12, 0.3, cl));
  col = mix(col, uInk, g * 0.38 + gh * 0.45);

  // ecliptic: a dashed great circle
  float ec = dot(d, normalize(vec3(0.25, 0.92, 0.3)));
  float ea = fwidth(ec) + 1e-5;
  float dash = step(0.5, fract(lon * 90.0 / 3.14159));
  col = mix(col, vec3(1.0, 0.55, 0.45), (1.0 - smoothstep(1.0 * ea, 2.4 * ea, abs(ec))) * dash * 0.9);

  // stars: one per cell near the unit sphere
  vec3 p = d * 64.0;
  vec3 id = floor(p);
  vec3 h = hash33(id);
  float sr = length(p - (id + 0.2 + 0.6 * h));
  float mag = h.x * h.x;
  float star = (1.0 - smoothstep(0.03 + 0.10 * mag, 0.06 + 0.14 * mag, sr));
  col += mix(vec3(1.0, 0.95, 0.8), vec3(0.75, 0.88, 1.0), h.y) * star * (0.5 + mag) * uStars;

  // the lamp: a small sun on the chart
  float ld = dot(d, lampDir);
  col += uLightColor * (smoothstep(0.9990, 0.9994, ld) * 2.0 + 0.5 * pow(max(ld, 0.0), 400.0) + 0.1 * pow(max(ld, 0.0), 30.0));
  return col;
}

void main() {
  NPR s = nprSetup();
  vec3 I = -s.V;
  vec3 C = modelMatrix[3].xyz;
  float sc = length(modelMatrix[0].xyz);
  vec3 toC = C - cameraPosition;
  float Dc = length(toC);
  vec3 cd = toC / Dc;

  // where this sight line crosses the lens plane (through the centre, facing the eye)
  vec3 b = I * (Dc / max(dot(I, cd), 0.15)) - toC;
  float r = length(b);
  vec3 bh = b / max(r, 1e-4);
  float rE = uRing * sc;

  // point-lens equation: a ray passing at r comes from beta = r - rE^2 / r
  float beta = r - rE * rE / max(r, 1e-4);
  vec3 dir = normalize(toC + bh * beta);
  vec3 lampDir = normalize(uLightPos - cameraPosition);
  vec3 col = starChart(dir, lampDir);

  // images brighten as they are stretched round the ring
  float q = rE / max(r, 1e-4);
  float magn = 1.0 / max(abs(1.0 - q * q * q * q), 0.22);
  col *= mix(1.0, min(magn, 4.0), 0.3 * step(0.001, rE));

  // black core, edged by a thin bright line of trapped light
  float rH = rE * uHole;
  float ra = fwidth(r) + 1e-4;
  float core = 1.0 - smoothstep(rH - ra, rH + ra, r);
  float photon = exp(-abs(r - rH) / (0.012 * sc + ra)) * step(0.001, rH);
  col = mix(col, vec3(0.0), core);
  col += vec3(1.0, 0.8, 0.5) * photon * 0.9;

  // the object itself is only a thin skin of glass: rim, a breath of shading and a glint
  float rim = pow(1.0 - s.ndv, 3.0);
  col += uSkyB * rim * 0.9 * uSheen;
  col *= 1.0 + 0.12 * uSheen * s.ndl;
  col += uLightColor * pow(s.ndh, 500.0) * 0.9 * uSheen;

  col = col / (1.0 + 0.12 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
