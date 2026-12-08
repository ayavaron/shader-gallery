import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'impressionist-light',
  name: 'Impressionist Light',
  family: 'Painterly',
  tagline: 'Sunlit broken colour: warm saturated comma strokes in the light, violet-blue strokes with sky in them in the shade',
  concepts: ['four layers of soft elongated dabs in object space', 'clear light/shadow split where shadows turn violet-blue rather than grey', 'sky colour reflected on upward planes in shade', 'lost edges (fresnel fade into the air colour)', 'contre-jour warm rim'],
  perf: 'Light: eight hashes for the dabs + two value-noise per pixel.',
  background: '#cfe0ea',
  floor: { uColor: '#8fb86a', uColor2: '#c6cf7c', uLilac: '#7f86c4', uSky: '#8fb4dc', uSun: '#f1e9a8', uDabs: 4.5, uHaze: 0.2 },
  params: {
    uColor: { type: 'color', value: '#e2452f', label: 'Local colour' },
    uColor2: { type: 'color', value: '#f08a2a', label: 'Local colour 2' },
    uSun: { type: 'color', value: '#ffe27a', label: 'Sunlight' },
    uLilac: { type: 'color', value: '#5d4bb8', label: 'Shadow lilac' },
    uSky: { type: 'color', value: '#4f8fd8', label: 'Sky in shadow' },
    uAir: { type: 'color', value: '#cfe0ea', label: 'Air' },
    uDabs: { type: 'float', value: 9.5, min: 4, max: 34, step: 0.5, label: 'Dabs per unit' },
    uLength: { type: 'float', value: 2.6, min: 1, max: 5, step: 0.05, label: 'Dab length' },
    uHaze: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Lost edges' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uColor;
uniform vec3 uColor2;
uniform vec3 uSun;
uniform vec3 uLilac;
uniform vec3 uSky;
uniform vec3 uAir;
uniform float uDabs;
uniform float uLength;
uniform float uHaze;

// one lattice of soft comma strokes, long along q.x; returns coverage and two per-dab randoms
float dabs(vec3 q, out vec2 rnd) {
  q.x /= uLength;
  q.x += 0.5 * floor(q.y);
  vec3 c = floor(q);
  vec3 h = hash33(c);
  vec3 f = q - c - 0.5 - (h - 0.5) * 0.2;
  // the stroke tails off to one side, like a comma
  f.y += 0.18 * f.x * (h.z - 0.5) * 4.0;
  float d = length(f * vec3(0.95, 1.25, 1.25));
  rnd = vec2(hash13(c + 5.3), h.y);
  return smoothstep(0.5, 0.4, d);
}

vec3 dabColour(vec2 rnd, float t, float up, vec3 local) {
  // light side: local colour, warmed and paled by the sun
  vec3 lit = mix(local, uSun, smoothstep(0.55, 1.0, t) * (0.05 + 0.75 * rnd.x * rnd.x)) * (0.92 + 0.2 * rnd.y);
  // shadow side: no black. Lilac, with sky where the plane looks up, and a little local colour left
  vec3 sh = mix(uLilac, uSky, clamp(up * 0.7 + (rnd.y - 0.5) * 0.5, 0.0, 1.0));
  sh = mix(sh, local * 0.6, 0.12 + 0.3 * rnd.x);
  // the deepest shade gets strokes of darker ultramarine, never black
  sh *= mix(1.0, 0.62 + 0.3 * rnd.y, smoothstep(0.35, 0.05, t));
  float k = smoothstep(0.43, 0.53, t + (rnd.y - 0.5) * 0.22);
  return mix(sh, lit, k);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos * uDabs;
  float fres = 1.0 - s.ndv;
  float t = clamp(s.ndl * 0.5 + 0.5 + (vnoise(vObjPos * 2.6) - 0.5) * 0.14, 0.0, 1.0);
  float up = s.N.y * 0.5 + 0.5;
  vec3 local = mix(uColor, uColor2, smoothstep(0.3, 0.7, vnoise(vObjPos * 1.5 + 4.0)));

  // underpainting: a quiet version of the same tone
  vec3 col = dabColour(vec2(0.5), t, up, local);
  col *= 0.9;

  vec2 rnd; float m;
  m = dabs(p, rnd);
  col = mix(col, dabColour(rnd, t, up, local), m);
  m = dabs(p.zyx * 1.11 + 13.7, rnd);
  col = mix(col, dabColour(rnd, t, up, local), m);
  m = dabs(vec3(p.x * 0.8 + p.z * 0.6, p.y * 0.93 + p.x * 0.3, p.z * 0.8 - p.x * 0.6) + 5.1, rnd);
  col = mix(col, dabColour(rnd, t, up, local), m);
  m = dabs(vec3(p.z * 0.7 - p.x * 0.7, p.y * 1.2 - p.z * 0.25, p.x * 0.7 + p.z * 0.7) * 1.27 + 9.4, rnd);
  col = mix(col, dabColour(rnd, t, up, local), m);

  // contre-jour: a warm fringe where the light comes round from behind
  float behind = clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0);
  col = mix(col, uSun, 0.6 * pow(fres, 2.5) * behind * behind);
  // lost edges: the form dissolves into the air where it turns away
  float lost = uHaze * smoothstep(0.7, 1.0, fres + (vnoise(vObjPos * 7.0) - 0.5) * 0.35);
  col = mix(col, uAir, lost * 0.8);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
