import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'voxel-relief',
  name: 'Voxel Relief',
  family: 'Depth illusions',
  tagline: 'Smooth forms that look built from stacked cubes: a per-pixel grid walk under the surface finds real cube faces, with true parallax',
  concepts: ['per-pixel DDA through an object-space voxel grid', 'solid test against the local tangent plane plus hashed roughness', 'axis-aligned face normals lit by the scene light (Necker-cube tones)', 'edge lines from in-face coordinates', 'depth occlusion in the pits', 'per-voxel colour jitter'],
  perf: 'Moderate: up to 10 grid steps, one hash each.',
  background: '#2b3140',
  floor: { uRough: 0, uVox: 1.2, uBlock: '#4a5266', uJitter: 0.05 },
  params: {
    uBlock: { type: 'color', value: '#e9b872', label: 'Blocks' },
    uBlock2: { type: 'color', value: '#d9603f', label: 'Block variation' },
    uShade: { type: 'color', value: '#27314f', label: 'Shadow' },
    uVox: { type: 'float', value: 7.0, min: 1, max: 24, step: 0.1, label: 'Voxels per unit' },
    uRough: { type: 'float', value: 0.9, min: 0, max: 2.5, step: 0.01, label: 'Pit depth' },
    uJitter: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Colour variation' },
    uEdges: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Edge lines' },
    uChurn: { type: 'float', value: 0.15, min: 0, max: 2, step: 0.01, label: 'Blocks rise and sink' },
    uOutlineColor: { type: 'color', value: '#161a26', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uBlock;
uniform vec3 uBlock2;
uniform vec3 uShade;
uniform float uVox;
uniform float uRough;
uniform float uJitter;
uniform float uEdges;
uniform float uChurn;

void main() {
  NPR s = nprSetup();
  mat3 m3 = mat3(modelMatrix);
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;
  vec3 rd = normalize(inverse(m3) * (-s.V));
  rd = mix(vec3(-1.0), vec3(1.0), step(0.0, rd)) * max(abs(rd), 1e-4);

  vec3 P = vObjPos * uVox + 0.5;
  vec3 cell = floor(P);
  vec3 stp = sign(rd);
  vec3 tDelta = abs(1.0 / rd);
  vec3 tMax = (cell + max(stp, 0.0) - P) / rd;
  // if the walk never leaves the first cell, the face is the one most square to the surface
  vec3 an = abs(nO);
  vec3 mask = step(an.yzx, an.xyz) * step(an.zxy, an.xyz);
  vec3 nrm = mask * sign(nO);
  float t = 0.0;
  bool hit = false;
  for (int i = 0; i < 10; i++) {
    // a voxel is solid when its centre lies far enough under the tangent plane; each has its own level
    float hv = hash13(cell);
    float lvl = 0.5 + uRough * (0.5 + 0.5 * sin(hv * 6.2832 + uTime * uChurn * (0.5 + hv)));
    if (dot(cell + 0.5 - P, nO) < -lvl + 0.5) { hit = true; break; }
    mask = step(tMax.xyz, tMax.yzx) * step(tMax.xyz, tMax.zxy);
    t = dot(mask, tMax);
    tMax += mask * tDelta;
    cell += mask * stp;
    nrm = -mask * stp;
  }

  vec3 hp = P + rd * t;
  vec3 fc = hp - cell;                                    // 0..1 inside the voxel
  // distance to the face's border, ignoring the axis we came in along
  vec3 ed = min(fc, 1.0 - fc) + abs(nrm);
  float e = min(ed.x, min(ed.y, ed.z));
  float px = uVox * length(fwidth(vObjPos)) * (1.0 + t) + 1e-4;
  float line = (1.0 - smoothstep(0.03, 0.03 + px, e)) * clamp(1.0 - px * 1.5, 0.0, 1.0);

  vec3 N = normalize(m3 * nrm);
  float ndl = dot(N, s.L);
  float tone = 0.2 + 0.5 * smoothstep(-0.05, 0.35, ndl) + 0.3 * smoothstep(0.55, 0.85, ndl);
  tone *= 1.0 / (1.0 + 0.22 * t);                         // pits are darker
  if (!hit) tone *= 0.35;

  float hc = hash13(cell + 5.5);
  vec3 block = mix(uBlock, uBlock2, smoothstep(0.5, 1.0, hc) * uJitter);
  block *= 1.0 - 0.25 * uJitter * (hash13(cell + 9.1) - 0.5);
  vec3 col = mix(uShade, block, tone) * uLightColor;
  col = mix(col, uShade * 0.7, line * uEdges);
  col += uLightColor * pow(max(dot(N, s.H), 0.0), 30.0) * 0.15 * tone;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
