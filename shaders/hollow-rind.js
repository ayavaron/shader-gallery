import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'hollow-rind',
  name: 'Hollow Rind',
  family: 'Depth illusions',
  tagline: 'The solid becomes a peeled ribbon winding around nothing; through the gaps you see its own far side',
  concepts: ['object-space helix band', 'fake far wall by view-ray chord parallax', 'reflected-normal lighting for the inside face', 'curl normal bend and cut-edge thickness', 'occlusion of the hollow behind the front ribbon', 'seam-free fwidth anti-aliasing'],
  perf: 'Cheap: two atan and a 3x3 inverse per pixel.',
  background: '#cfe0e4',
  floor: { uWidth: 1, uCurl: 0, uEdge: 0, uPeel: '#b9cdd1' },
  params: {
    uPeel: { type: 'color', value: '#f6e7c8', label: 'Ribbon outside' },
    uInside: { type: 'color', value: '#e8663c', label: 'Ribbon inside' },
    uVoid: { type: 'color', value: '#cfe0e4', label: 'Seen through (match backdrop)' },
    uTurns: { type: 'float', value: 3.2, min: 0.5, max: 10, step: 0.05, label: 'Turns per unit' },
    uWidth: { type: 'float', value: 0.56, min: 0.1, max: 1, step: 0.01, label: 'Ribbon width' },
    uDepth: { type: 'float', value: 0.75, min: 0, max: 2, step: 0.01, label: 'Hollow depth' },
    uSpin: { type: 'float', value: 0.06, min: -1, max: 1, step: 0.01, label: 'Unwind speed' },
    uCurl: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Ribbon curl' },
    uEdge: { type: 'float', value: 0.12, min: 0, max: 0.4, step: 0.01, label: 'Cut thickness' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uPeel;
uniform vec3 uInside;
uniform vec3 uVoid;
uniform float uTurns;
uniform float uWidth;
uniform float uDepth;
uniform float uSpin;
uniform float uCurl;
uniform float uEdge;

float helix(vec3 q) { return q.y * uTurns + atan(q.z, q.x) / 6.2832 + uTime * uSpin; }

void main() {
  NPR s = nprSetup();
  vec3 rdW = -s.V;
  vec3 rdO = normalize(inverse(mat3(modelMatrix)) * rdW);
  float w2 = uWidth * 0.5 + step(0.999, uWidth);   // full width: no gaps at all

  // front ribbon. fract() of the helix is continuous across the atan seam (it jumps by exactly 1)
  float f1 = fract(helix(vObjPos)) - 0.5;
  float tri = abs(f1);
  float aa = fwidth(tri) + 1e-4;
  float front = 1.0 - smoothstep(w2 - aa, w2 + aa, tri);
  float u = clamp(f1 / max(w2, 1e-3), -1.0, 1.0);   // -1 lower edge .. +1 upper edge

  vec3 Nc = normalize(s.N + vec3(0.0, 1.0, 0.0) * u * uCurl * 0.7);
  float ndl = dot(Nc, s.L);
  float sh = 0.58 + 0.3 * smoothstep(-0.1, 0.0, ndl) + 0.12 * smoothstep(0.55, 0.62, ndl);
  vec3 ribbon = uPeel * sh * uLightColor;
  // the cut edge shows the ribbon's thickness in the inside colour
  float ua = aa / max(w2, 1e-3);
  float cut = 1.0 - smoothstep(uEdge - ua, uEdge + ua, u + 1.0);
  ribbon = mix(ribbon, uInside * 0.75 * (0.7 + 0.3 * sh), cut * step(0.001, uEdge));
  ribbon += uLightColor * pow(max(dot(Nc, s.H), 0.0), 40.0) * 0.18;

  // far wall: step along the view ray by a chord that shrinks toward the silhouette
  vec3 q = vObjPos + rdO * uDepth * 2.0 * s.ndv;
  float tri2 = abs(fract(helix(q)) - 0.5);
  float aa2 = min(fwidth(tri2), 0.2) + 1e-4;
  float back = 1.0 - smoothstep(w2 - aa2, w2 + aa2, tri2);
  vec3 Nin = -reflect(s.N, rdW);                       // inward normal of the far wall (exact for a sphere)
  float li = clamp(dot(Nin, s.L) * 0.5 + 0.5, 0.0, 1.0);
  vec3 inner = uInside * (0.4 + 0.6 * smoothstep(0.25, 0.75, li)) * uLightColor;
  inner *= 1.0 - 0.25 * smoothstep(w2 * 0.5, w2, tri2);  // rolls away at its edges
  vec3 gap = mix(uVoid, inner, back);
  // the front ribbon shades the hollow just behind its edges
  gap *= 0.72 + 0.28 * smoothstep(0.0, 0.1, tri - w2);

  vec3 col = mix(gap, ribbon, front);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
