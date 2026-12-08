import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'kinetic-shells',
  name: 'Kinetic Shells',
  family: 'Depth illusions',
  tagline: 'Kinetic depth: still, it is a scatter of dots; turning, three nested transparent globes appear inside the solid',
  concepts: ['analytic ray-sphere hits on three nested shells (front and back)', 'per-shell rotation about its own axis (structure from motion)', 'hashed dot cells on each shell', 'optional depth cue that resolves the ambiguous spin', 'dark glass body with fresnel and a glint'],
  perf: 'Cheap: three ray-sphere solves, six dot lookups.',
  background: '#0d0f16',
  floor: { uDots: 0, uBody: '#191c27' },
  params: {
    uBody: { type: 'color', value: '#11131c', label: 'Body' },
    uDotA: { type: 'color', value: '#ffe9b0', label: 'Outer shell dots' },
    uDotB: { type: 'color', value: '#ff6b8a', label: 'Middle shell dots' },
    uDotC: { type: 'color', value: '#62d8ff', label: 'Inner shell dots' },
    uRadius: { type: 'float', value: 0.62, min: 0.2, max: 2, step: 0.01, label: 'Outer shell radius' },
    uDensity: { type: 'float', value: 8.0, min: 2, max: 16, step: 0.1, label: 'Dot density' },
    uDots: { type: 'float', value: 0.17, min: 0, max: 0.48, step: 0.005, label: 'Dot size' },
    uSpin: { type: 'float', value: 0.6, min: -3, max: 3, step: 0.01, label: 'Spin speed' },
    uDepthCue: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Dim the far side (0 = ambiguous)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uBody;
uniform vec3 uDotA;
uniform vec3 uDotB;
uniform vec3 uDotC;
uniform float uRadius;
uniform float uDensity;
uniform float uDots;
uniform float uSpin;
uniform float uDepthCue;

vec3 spin(vec3 p, vec3 ax, float a) {
  return p * cos(a) + cross(ax, p) * sin(a) + ax * dot(ax, p) * (1.0 - cos(a));
}
// a dot where the shell cuts through a jittered cell
float dotAt(vec3 q, float seed, float px) {
  vec3 P = q * uDensity + seed;
  vec3 c = floor(P);
  float d = length(P - c - 0.5 - (hash33(c + seed) - 0.5) * 0.4);
  return (1.0 - smoothstep(uDots - px, uDots + px, d)) * step(0.35, hash13(c + seed * 1.7));
}

void main() {
  NPR s = nprSetup();
  vec3 ro = vWorldPos - modelMatrix[3].xyz;
  vec3 rd = -s.V;
  float px = uDensity * length(fwidth(vWorldPos)) * 1.2 + 0.01;

  vec3 col = uBody * (0.55 + 0.45 * clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0));
  vec3 glow = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float R = uRadius * (1.0 - 0.3 * fk);
    float b = dot(ro, rd);
    float h = b * b - dot(ro, ro) + R * R;
    if (h <= 0.0) continue;
    float sq = sqrt(h);
    vec3 ax = normalize(vec3(0.3 + 0.5 * fk, 1.0, 0.2 - 0.6 * fk));
    float ang = uTime * uSpin * (1.0 - 0.75 * fk) * (k == 1 ? -1.0 : 1.0);
    vec3 tint = k == 0 ? uDotA : (k == 1 ? uDotB : uDotC);
    float seed = 11.3 * fk + 2.1;
    float t1 = -b - sq, t2 = -b + sq;
    // dots keep one size on screen whichever side they are on: nothing but motion tells near from far
    if (t1 > 0.0) glow += tint * dotAt(spin(ro + rd * t1, ax, ang), seed, px);
    if (t2 > 0.0) glow += tint * dotAt(spin(ro + rd * t2, ax, ang), seed, px) * (1.0 - uDepthCue);
  }
  col += glow * step(0.001, uDots);

  float fres = pow(1.0 - s.ndv, 3.5);
  col += vec3(0.45, 0.55, 0.8) * fres * 0.3;
  col += uLightColor * smoothstep(0.5, 0.6, pow(s.ndh, 140.0)) * 0.5;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
