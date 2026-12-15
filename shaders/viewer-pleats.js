import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'viewer-pleats',
  name: 'Viewer Pleats',
  family: 'Couture fabrics',
  tagline: 'Knife-pleated crepe whose crisp creases always turn to face you: orbit and the folds slide round, flashing their lining',
  concepts: ['view-derived pleat field (camera right axis)', 'sawtooth knife-pleat faces with tilted normals', 'value ramp up each face with a hard cast shadow at the crease', 'soft drape wave bending the pleats', 'dim lining sliver in the tuck', 'crepe grain micro-texture', 'strand sheen along the pleats'],
  perf: 'Light: four value-noise per pixel.',
  background: '#e4dfd6',
  floor: { uCrepe: '#3d4a78', uPleats: 1.8, uDepth: 0.8, uSheen: 0.3, uDrape: 0.45 },
  params: {
    uCrepe: { type: 'color', value: '#6474a8', label: 'Crepe' },
    uLining: { type: 'color', value: '#e0603c', label: 'Lining sliver' },
    uPleats: { type: 'float', value: 4.6, min: 1, max: 24, step: 0.1, label: 'Pleats per unit' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Pleat depth' },
    uFold: { type: 'float', value: 0.24, min: 0.05, max: 0.45, step: 0.005, label: 'Cast shadow width' },
    uFlare: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'Sunray flare' },
    uSway: { type: 'float', value: 0.35, min: 0, max: 1.5, step: 0.01, label: 'Sway' },
    uGrain: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Crepe grain' },
    uSheen: { type: 'float', value: 0.7, min: 0, max: 2, step: 0.01, label: 'Sheen' },
    uDrape: { type: 'float', value: 0.5, min: 0, max: 2, step: 0.01, label: 'Drape wave' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uCrepe;
uniform vec3 uLining;
uniform float uPleats;
uniform float uDepth;
uniform float uFold;
uniform float uFlare;
uniform float uSway;
uniform float uGrain;
uniform float uSheen;
uniform float uDrape;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 rel = vWorldPos - modelMatrix[3].xyz;

  // the pleats run up the screen: their spacing is measured along the camera's right axis,
  // so they are a property of where you stand, not of the cloth
  vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
  vec3 Rt = right - s.N * dot(right, s.N);
  float rl = length(Rt);
  Rt /= max(rl, 1e-3);
  vec3 Up = normalize(cross(s.N, Rt) + 1e-4);                 // the creases run this way on the surface

  float flare = 1.0 + uFlare * clamp(0.7 - rel.y, 0.0, 2.0);  // wider toward the hem
  float u = dot(rel, right) * uPleats / flare;
  // drape: the whole pleated panel hangs in a soft wave, so the pleats bend together like cloth
  vec3 dq = rel * vec3(0.3, 0.5, 0.3) + vec3(0.0, uTime * 0.02, 0.0);
  float dw = vnoise(dq + 2.0) - 0.5;
  float dw2 = vnoise(dq * 2.1 + 5.0) - 0.5;
  u += (dw * 2.6 + dw2 * 0.8) * uDrape;
  u += uSway * 0.3 * sin(uTime * 0.7 + rel.y * 2.2 + rel.x * 0.6);
  float aa = fwidth(u);
  float lod = 1.0 - smoothstep(0.35, 0.8, aa);
  float f = fract(u);

  // knife pleat: each face comes out from under its neighbour's crease in a hard shadow,
  // then rises, lighter and lighter, to its own crease. The crease is just where light meets dark.
  float wrapE = smoothstep(1.0 - aa, 1.0, f);                           // anti-aliased step at the crease
  float sw = uFold;
  float shade = max(1.0 - smoothstep(sw * 0.8 - aa, sw + aa, f), wrapE) * lod;
  float sliver = (1.0 - smoothstep(sw * 0.16 - aa, sw * 0.16 + aa, f)) * (1.0 - wrapE) * lod;   // lining, deep in the tuck
  float ramp = mix(0.5, f, lod);

  float tilt = -0.9 * uDepth * rl * lod;
  vec3 Np = normalize(s.N + Rt * tilt);

  // crepe: pebbly grain and fine crinkle running with the pleat
  float gl = 1.0 - smoothstep(0.5, 1.5, length(fwidth(p * 190.0)));
  float grain = (vnoise(p * 190.0) - 0.5) * gl;
  float crink = (vnoise(vec3(u * 5.0, dot(rel, Up) * 26.0, 0.5)) - 0.5) * lod;
  float tex = 1.0 + (grain * 0.4 + crink * 0.22) * uGrain;

  float ndl = dot(Np, s.L);
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  vec3 deep = pow(uCrepe, vec3(1.5)) * 0.4;
  vec3 col = mix(deep, uCrepe, wrap * wrap) * tex;
  float dk = clamp(uDepth, 0.0, 1.3);
  col *= 1.0 + (mix(-0.42, 0.42, ramp)) * dk;                             // mid at the base, lighter at the crease
  col *= 1.0 + dw2 * 0.35 * clamp(uDrape, 0.0, 1.5);                      // the drape wave catches the light too
  vec3 tuck = mix(col * 0.2, uLining * 0.14 * (0.4 + 0.6 * wrap), sliver);
  col = mix(col, tuck, shade * min(dk, 1.0));

  // soft strand sheen along the pleat faces
  float lit = smoothstep(-0.2, 0.5, s.ndl);
  float th = dot(Up, s.H);
  float strand = pow(max(1.0 - th * th, 0.0), 18.0) * pow(max(dot(Np, s.H), 0.0), 3.0) * lit;
  col += mix(uCrepe, vec3(1.0), 0.4) * strand * uSheen * 0.45 * tex * (1.0 - shade) * (0.5 + 0.7 * ramp);
  col += mix(uCrepe, vec3(1.0), 0.3) * pow(1.0 - s.ndv, 3.5) * 0.18 * uSheen * (1.0 - shade);

  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
