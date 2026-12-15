import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mercury-sequins',
  name: 'Mercury Sequins',
  family: 'Couture fabrics',
  tagline: 'Sequins of liquid metal on midnight twill: mirror beads roll downhill, crowd together and merge into puddles at the hem',
  concepts: ['metaball bead field (8 neighbours, analytic gradient)', 'dome normals from the field gradient', 'mirror reflection of a procedural studio', 'gravity-driven density (world height + pocket noise)', 'anisotropic twill sheen on the base cloth', 'contact shadow under beads'],
  perf: 'Moderate: 8 jittered beads, one fbm and two value-noise per pixel.',
  background: '#0b0d16',
  floor: { uLevel: -0.3, uPockets: 2.0, uCloth: '#0d1120', uBeads: 5.0 },
  params: {
    uCloth: { type: 'color', value: '#141b38', label: 'Base cloth' },
    uSheen: { type: 'color', value: '#6f8fe0', label: 'Twill sheen' },
    uMercury: { type: 'color', value: '#e6edf5', label: 'Mercury' },
    uBeads: { type: 'float', value: 7.0, min: 3, max: 24, step: 0.1, label: 'Beads per unit' },
    uSize: { type: 'float', value: 1.0, min: 0.5, max: 1.5, step: 0.01, label: 'Bead size' },
    uLevel: { type: 'float', value: 0.2, min: -1.5, max: 1.5, step: 0.01, label: 'Pool level' },
    uSpread: { type: 'float', value: 1.2, min: 0.3, max: 3, step: 0.01, label: 'Crowding height' },
    uPockets: { type: 'float', value: 0.9, min: 0, max: 2, step: 0.01, label: 'Fold pockets' },
    uDrift: { type: 'float', value: 0.12, min: 0, max: 1, step: 0.005, label: 'Roll speed' },
    uOutlineColor: { type: 'color', value: '#05060c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uCloth;
uniform vec3 uSheen;
uniform vec3 uMercury;
uniform float uBeads;
uniform float uSize;
uniform float uLevel;
uniform float uSpread;
uniform float uPockets;
uniform float uDrift;

// what the mirror sees: a dark studio with soft boxes, a horizon glow and the light itself
vec3 studio(vec3 r, vec3 L, vec3 cloth) {
  float up = r.y * 0.5 + 0.5;
  vec3 c = mix(cloth * 0.6, vec3(0.30, 0.34, 0.43), smoothstep(0.35, 0.95, up));
  float az = atan(r.z, r.x);
  float box = smoothstep(0.22, 0.36, r.y) * smoothstep(0.9, 0.72, r.y) * smoothstep(0.25, 0.6, sin(az * 3.0 + 0.6) * 0.5 + 0.5);
  c += vec3(1.0, 0.97, 0.92) * box * 0.7;
  c += vec3(0.45, 0.55, 0.8) * exp(-abs(r.y) * 8.0) * 0.3;
  c += vec3(1.0) * pow(max(dot(r, L), 0.0), 50.0) * 1.1;
  return c;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // how crowded the beads are here: low on the garment (world height) and in fold pockets
  float h = vWorldPos.y - modelMatrix[3].y;
  float pocket = fbm(p * 1.7 + vec3(0.0, uTime * uDrift * 0.15, 0.0)) - 0.47;
  float D = clamp(0.5 - (h - uLevel) / uSpread + pocket * uPockets, 0.0, 1.0);

  // bead lattice, slowly rolling down
  vec3 q = p * uBeads;
  q.y += uTime * uDrift;
  vec3 base = floor(q - 0.5);
  float F = 0.0;
  vec3 G = vec3(0.0);
  const float RK = 0.66;
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 c = base + o;
    vec3 hh = hash33(c);
    float r = hash13(c + 3.7);
    vec3 ctr = c + 0.5 + (hh - 0.5) * 0.62 + 0.05 * sin(uTime * (0.6 + hh.yzx) + hh * 6.28);
    // beads appear and swell as it gets more crowded
    float sz = smoothstep(0.95 - D * 1.3, 1.2 - D * 1.3, r) * (0.5 + 0.6 * D) * uSize;
    vec3 d = q - ctr;
    float t = max(1.0 - dot(d, d) / (RK * RK), 0.0);
    F += sz * t * t;
    G += sz * (-4.0 * t / (RK * RK)) * d;
  }
  float pool = smoothstep(0.62, 0.9, D);
  F += pool * 0.7;
  const float TH = 0.36;
  float aa = fwidth(F) * 0.8 + 1e-4;
  float m = smoothstep(TH - aa, TH + aa, F);

  // ---- base cloth: midnight twill with a strand sheen across the ribs
  float tw = dot(p, vec3(1.0, 1.0, 1.0)) * 330.0;
  float lod = 1.0 - smoothstep(0.7, 1.8, fwidth(tw));
  float rib = sin(tw) * lod;
  vec3 diag = normalize(vec3(1.0, 1.0, 1.0));
  vec3 Tt = normalize(cross(s.N, diag) + 1e-4);
  vec3 Nc = normalize(s.N + cross(Tt, s.N) * rib * 0.14);
  float wrap = clamp(dot(Nc, s.L) * 0.6 + 0.4, 0.0, 1.0);
  vec3 cloth = uCloth * (0.25 + 1.0 * wrap * wrap) * (0.95 + 0.05 * rib);
  float th = dot(Tt, s.H);
  float strand = pow(max(1.0 - th * th, 0.0), 24.0) * smoothstep(-0.1, 0.4, s.ndl);
  cloth += uSheen * strand * 0.35 * (0.8 + 0.2 * rib);
  cloth += uSheen * pow(1.0 - s.ndv, 4.0) * 0.12;
  // contact shadow where a bead sits close
  cloth *= 1.0 - 0.65 * smoothstep(TH - 0.3, TH, F);

  // ---- mercury: dome normal from the field gradient, flat with slow ripples in the puddles
  vec3 Gw = mat3(modelMatrix) * G;
  vec3 Gt = Gw - s.N * dot(Gw, s.N);
  float a = clamp((F - TH) / 0.42, 0.0, 1.0);
  a = sqrt(a);
  vec3 outw = -Gt / (length(Gt) + 1e-4);
  vec3 Nm = normalize(s.N * (0.12 + a) + outw * (1.0 - a) * 1.1);
  vec3 rp = vec3(vnoise(p * 6.0 + vec3(0.0, uTime * 0.25, 1.3)), vnoise(p * 6.0 + vec3(4.1, 0.0, uTime * 0.25)), vnoise(p * 6.0 + 8.2)) - 0.5;
  Nm = normalize(Nm + rp * 0.22 * a);
  vec3 R = reflect(-s.V, Nm);
  vec3 env = studio(R, s.L, uCloth * 3.0 + 0.02);
  float fres = pow(1.0 - clamp(dot(Nm, s.V), 0.0, 1.0), 4.0);
  vec3 merc = uMercury * env * (0.9 + 0.5 * fres);
  merc += uMercury * 0.12 * clamp(dot(Nm, s.L) * 0.5 + 0.5, 0.0, 1.0);
  merc *= mix(0.55, 1.0, a);                                   // dark meniscus rim

  vec3 col = mix(cloth, merc, m);
  col = col / (1.0 + 0.25 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
