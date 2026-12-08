import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'infinity-portholes',
  name: 'Infinity Portholes',
  family: 'Depth illusions',
  tagline: 'Round infinity mirrors set into dark metal: a ring of lamps repeats down each one, shrinking and sliding with your eye',
  concepts: ['ten mirror bounces as parallax layers along the view ray', 'perspective shrink of each reflection toward the porthole axis', 'per-bounce absorption and hue drift', 'dotted lamp ring with soft glow falloff', 'brushed-metal casing with anisotropic streak highlight', 'fresnel glass over the mirror'],
  perf: 'Moderate: 10 closed-form layers per porthole pixel.',
  background: '#0c0d12',
  floor: { uRadius: 0, uMetal: '#1d2029' },
  params: {
    uMetal: { type: 'color', value: '#3a3f4d', label: 'Casing' },
    uLampA: { type: 'color', value: '#ffd27a', label: 'Lamps, first reflection' },
    uLampB: { type: 'color', value: '#ff3d8b', label: 'Lamps, deep reflections' },
    uCells: { type: 'float', value: 1.5, min: 0.6, max: 5, step: 0.05, label: 'Portholes per unit' },
    uRadius: { type: 'float', value: 0.33, min: 0, max: 0.34, step: 0.005, label: 'Porthole radius' },
    uGap: { type: 'float', value: 0.16, min: 0.02, max: 0.6, step: 0.005, label: 'Mirror gap' },
    uDecay: { type: 'float', value: 0.82, min: 0.4, max: 0.98, step: 0.01, label: 'Mirror reflectivity' },
    uLamps: { type: 'float', value: 14, min: 0, max: 40, step: 1, label: 'Lamps per ring (0 = solid tube)' },
    uChase: { type: 'float', value: 0.3, min: -3, max: 3, step: 0.01, label: 'Lamp chase speed' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uMetal;
uniform vec3 uLampA;
uniform vec3 uLampB;
uniform float uCells;
uniform float uRadius;
uniform float uGap;
uniform float uDecay;
uniform float uLamps;
uniform float uChase;

void main() {
  NPR s = nprSetup();
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;
  vec3 rd = normalize(inverse(mat3(modelMatrix)) * (-s.V));
  vec3 slide = rd / max(-dot(rd, nO), 0.2) + nO;          // sideways travel per unit of depth

  vec3 P = vObjPos * uCells + 0.5;
  vec3 cell = floor(P);
  vec3 p = P - cell - 0.5 - (hash33(cell) - 0.5) * 0.3;
  float r = max(uRadius, 0.02);
  float pl = length(p);
  float aa = fwidth(pl) + 1e-4;
  float hole = (1.0 - smoothstep(r - aa, r + aa, pl)) * step(0.021, uRadius);

  // casing: brushed metal, streak highlight along the brushing
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float brush = vnoise(vec3(vObjPos.y * 140.0, vObjPos.x * 3.0, vObjPos.z * 3.0));
  vec3 metal = uMetal * (0.35 + 0.65 * wrap) * (0.9 + 0.2 * brush);
  metal += uLightColor * pow(s.ndh, 18.0) * 0.25 * (0.6 + 0.8 * brush);
  // bezel ring
  float bez = (1.0 - smoothstep(r + 0.035, r + 0.035 + aa, pl)) * step(0.021, uRadius);
  metal = mix(metal, uMetal * 2.0 * (0.4 + 0.6 * wrap) + pow(s.ndh, 40.0) * 0.5, bez);

  // tangent frame for counting lamps around the ring
  vec3 t1 = normalize(cross(nO, vec3(0.31, 0.95, 0.12)));
  vec3 t2 = cross(nO, t1);
  float hc = hash13(cell + 1.9);

  vec3 mirror = vec3(0.004, 0.005, 0.01);
  float refl = 1.0;
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float z = (fi + 0.5) * uGap * uCells;                  // depth of this reflection, in cell units
    // the ring as it would look that far down: slid by parallax, shrunk by perspective
    vec3 pp = p + slide * z;
    pp -= nO * dot(pp, nO);
    float persp = 1.0 + z * 1.4;
    float ringR = r * 0.9 / persp;
    float d = abs(length(pp) - ringR);
    float w = 0.022 / persp;
    float core = 1.0 - smoothstep(w, w + aa, d);
    float halo = w * w / (d * d + w * w);
    float ang = atan(dot(pp, t2), dot(pp, t1)) / 6.2832;
    float lampK = uLamps < 0.5 ? 1.0
      : smoothstep(0.25, 0.6, abs(fract(ang * floor(uLamps + 0.5) + uTime * uChase * (hc > 0.5 ? 1.0 : -1.0) + fi * 0.5) - 0.5) * 2.0);
    vec3 lamp = mix(uLampA, uLampB, clamp(fi / 6.0, 0.0, 1.0));
    mirror += lamp * refl * lampK * (core * 1.2 + halo * 0.35);
    refl *= uDecay;
  }
  // the glass in front
  mirror += vec3(0.5, 0.6, 0.8) * pow(1.0 - s.ndv, 3.0) * 0.25;
  mirror += uLightColor * smoothstep(0.5, 0.6, pow(s.ndh, 150.0)) * 0.6;
  mirror = mirror / (1.0 + 0.25 * luma(mirror));

  vec3 col = hole > 0.0 ? mix(metal, mirror, hole) : metal;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
