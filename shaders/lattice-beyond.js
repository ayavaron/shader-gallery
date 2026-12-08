import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'lattice-beyond',
  name: 'Lattice Beyond',
  family: 'Depth illusions',
  tagline: 'Every object is a window onto one endless scaffold that stays put in the world, warm near, blue far, lit by the scene light',
  concepts: ['world-space sphere-traced lattice behind the surface (shared by all objects)', 'depth-from-colour: warm advances, blue recedes', 'the scene point light relights the hidden space with falloff', 'exponential fog to a void colour', 'face normals from the lattice cell', 'fresnel window pane'],
  perf: 'Moderate: up to 32 sphere-trace steps of a three-beam SDF.',
  background: '#0b1026',
  floor: { uFrost: 1, uFrame: '#1b2145' },
  params: {
    uNear: { type: 'color', value: '#ff5a3c', label: 'Near beams' },
    uFar: { type: 'color', value: '#2a5cff', label: 'Far beams' },
    uVoid: { type: 'color', value: '#050818', label: 'Void' },
    uFrame: { type: 'color', value: '#e8e4dc', label: 'Frosted surface' },
    uCell: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Lattice spacing' },
    uBeam: { type: 'float', value: 0.07, min: 0.01, max: 0.3, step: 0.005, label: 'Beam thickness' },
    uFog: { type: 'float', value: 0.36, min: 0.02, max: 1.5, step: 0.01, label: 'Depth fog' },
    uDrift: { type: 'float', value: 0.05, min: -1, max: 1, step: 0.01, label: 'Lattice drift' },
    uLamp: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Scene light reaches in' },
    uFrost: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Frost over (hide lattice)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uNear;
uniform vec3 uFar;
uniform vec3 uVoid;
uniform vec3 uFrame;
uniform float uCell;
uniform float uBeam;
uniform float uFog;
uniform float uDrift;
uniform float uLamp;
uniform float uFrost;

vec3 cellPos(vec3 p) { return mod(p + 0.5 * uCell, uCell) - 0.5 * uCell; }
float lattice(vec3 p) {
  vec3 q = abs(cellPos(p));
  return min(max(q.y, q.z), min(max(q.x, q.z), max(q.x, q.y))) - uBeam;
}

void main() {
  NPR s = nprSetup();
  vec3 rd = -s.V;
  vec3 shift = vec3(0.13, uTime * uDrift, 0.29);
  vec3 ro = vWorldPos + shift;

  float t = 0.0, d = 0.0;
  bool hit = false;
  for (int i = 0; i < 32; i++) {
    d = lattice(ro + rd * t);
    if (d < 0.002 * (1.0 + t)) { hit = true; break; }
    t += d;
    if (t > 14.0) break;
  }

  vec3 col = uVoid;
  if (hit) {
    vec3 hp = ro + rd * t;
    vec3 qs = cellPos(hp);
    vec3 q = abs(qs);
    float bx = max(q.y, q.z), by = max(q.x, q.z), bz = max(q.x, q.y);
    vec3 n;
    if (bx < by && bx < bz) n = q.y > q.z ? vec3(0.0, sign(qs.y), 0.0) : vec3(0.0, 0.0, sign(qs.z));
    else if (by < bz) n = q.x > q.z ? vec3(sign(qs.x), 0.0, 0.0) : vec3(0.0, 0.0, sign(qs.z));
    else n = q.x > q.y ? vec3(sign(qs.x), 0.0, 0.0) : vec3(0.0, sign(qs.y), 0.0);
    if (t < 1e-3) n = s.N;                                  // a beam cut flush by the window

    // the scene's light exists in there too
    vec3 toL = uLightPos - (hp - shift);
    float dl = length(toL);
    float lam = max(dot(n, toL / dl), 0.0) / (1.0 + 0.12 * dl * dl);
    float amb = 0.32 + 0.18 * n.y;
    float depthK = 1.0 - exp(-t * uFog * 1.6);
    vec3 base = mix(uNear, uFar, depthK);                    // warm advances, blue recedes
    vec3 beam = base * (amb + lam * 2.6 * uLamp) * uLightColor;
    // crisp arrises help the eye lock the perspective
    float mn = min(bx, min(by, bz));
    float md = bx + by + bz - mn - max(bx, max(by, bz));
    beam *= 1.0 + 0.5 * smoothstep(uBeam * 0.25, 0.0, abs(md - uBeam) ) * step(1e-3, t);
    col = mix(beam, uVoid, 1.0 - exp(-t * uFog));
  }

  // the pane
  float fres = pow(1.0 - s.ndv, 3.0);
  col += mix(uFar, vec3(1.0), 0.6) * fres * 0.3;
  col += uLightColor * smoothstep(0.5, 0.6, pow(s.ndh, 150.0)) * 0.6;

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 frost = uFrame * (0.45 + 0.55 * wrap * wrap) * uLightColor;
  col = mix(col, frost, uFrost);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
