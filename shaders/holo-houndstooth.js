import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'holo-houndstooth',
  name: 'Holo Houndstooth',
  family: 'Couture fabrics',
  tagline: 'A woven houndstooth check in which every tooth sits at its own depth inside the cloth, sliding against its neighbours as you move, under a fine twill face with a rainbow foil sheen',
  concepts: ['true houndstooth from a coloured 2/2 twill', 'per-tooth parallax in depth layers, nearest first', 'depth fog and contact shadow inside the cloth', 'fine twill face with micro-normals, fading with distance', 'crossed diffraction-grating sheen along warp and weft', 'triplanar cloth mapping'],
  perf: 'Moderate: four depth layers of two taps each per projection (integer weave maths, one hash per tap).',
  background: '#101018',
  floor: { uLight: '#7d7a86', uDark: '#15131d', uTeeth: 1.2, uHolo: 0.12, uDepth: 0.5 },
  params: {
    uLight: { type: 'color', value: '#ece6dc', label: 'Ground' },
    uDark: { type: 'color', value: '#17141f', label: 'Teeth' },
    uDeep: { type: 'color', value: '#3a2bd0', label: 'Deep teeth tint' },
    uTeeth: { type: 'float', value: 2.6, min: 0.8, max: 10, step: 0.05, label: 'Checks per unit' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.02, label: 'Depth' },
    uWeave: { type: 'float', value: 5.0, min: 2, max: 12, step: 1, label: 'Face threads per cell' },
    uRelief: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Face relief' },
    uHolo: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.02, label: 'Rainbow sheen' },
    uGrating: { type: 'float', value: 3.0, min: 0.5, max: 10, step: 0.1, label: 'Rainbow spread' },
    uBreath: { type: 'float', value: 0.5, min: 0, max: 3, step: 0.02, label: 'Depth breathing' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uLight;
uniform vec3 uDark;
uniform vec3 uDeep;
uniform float uTeeth;
uniform float uDepth;
uniform float uWeave;
uniform float uRelief;
uniform float uHolo;
uniform float uGrating;
uniform float uBreath;

const float PI = 3.14159265;

vec3 hsv(float h, float sat, float v) {
  vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, sat);
}

// Houndstooth as it is really woven: a 2/2 twill with four dark, four light threads each way.
// uv in threads (8 per check). Returns the depth layer (0..3) of the tooth here, or -1 on the ground.
float tooth(vec2 uv) {
  vec2 c = floor(uv);
  vec2 t = floor(c / 8.0);
  vec2 ij = c - t * 8.0;
  bool warpOver = mod(ij.x + ij.y, 4.0) < 2.0;
  bool dx = ij.x < 4.0, dy = ij.y < 4.0;
  if (!(warpOver ? dx : dy)) return -1.0;
  // the arms of a tooth belong to the nearest solid block they are joined to
  if (dx && !dy) { if (ij.y >= 6.0 || ij.x == 3.0) t.y += 1.0; }
  else if (!dx && dy) { if (ij.x == 7.0) t.x += 1.0; }
  return floor(hash13(vec3(t, 5.0)) * 3.999);
}

// march the layers from the surface down; returns (hit, depth 0..1)
vec2 layers(vec2 uv, vec2 par, float breathe) {
  for (int k = 0; k < 4; k++) {
    float d = (float(k) + 0.35 + breathe * sin(uTime * uBreath + float(k) * 1.7)) * 0.25;
    if (tooth(uv - par * d) == float(k)) return vec2(1.0, d);
  }
  return vec2(0.0, 1.0);
}

// one projection. uv in object units; par = parallax slope in uv per unit depth.
void cloth(vec2 uv, vec2 par, vec2 fwv, out vec3 base, out vec2 tilt, out float face) {
  vec2 g = uv * uTeeth * 8.0;
  vec2 pp = par * uDepth * 0.05 * uTeeth * 8.0;        // depth of the deepest layer, in threads
  vec2 off = fwv * uTeeth * 8.0 * 0.3;
  vec2 h1 = layers(g + vec2(off.x, off.y * 0.4), pp, 0.12);
  vec2 h2 = layers(g - vec2(off.x * 0.4, off.y), pp, 0.12);
  float hit = 0.5 * (h1.x + h2.x);
  float dep = 0.5 * (h1.y + h2.y);
  // the ground lies at the bottom; a tooth floating above it leaves a soft shadow there
  float sh = 0.5 * (step(0.0, tooth(g - pp * 0.55 + vec2(0.9, -0.9) * uDepth)) + step(0.0, tooth(g - pp * 0.8 + vec2(0.5, -0.5) * uDepth)));
  vec3 ground = uLight * (1.0 - 0.3 * sh * min(uDepth, 1.0)) * mix(vec3(1.0), uDeep + 0.55, 0.18 * min(uDepth, 1.0));
  float fog = smoothstep(0.05, 1.0, dep) * min(uDepth, 1.0);
  vec3 toothCol = mix(uDark, uDeep * 0.8, fog * 0.68);
  base = mix(ground, toothCol, hit);

  // the face of the cloth: a fine 2/2 twill that stays on the surface
  vec2 f = g * uWeave;
  float fw = max(fwv.x, fwv.y) * uTeeth * 8.0 * uWeave;
  float lod = 1.0 - smoothstep(0.18, 0.5, fw);
  vec2 c = floor(f), fr = fract(f);
  float m = mod(c.x + c.y, 4.0);
  bool warp = m < 2.0;
  float a = warp ? fr.x - 0.5 : fr.y - 0.5;
  float t = warp ? (m + fr.y) * 0.5 : (m - 2.0 + fr.x) * 0.5;
  vec2 A = warp ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  tilt = (A * a * 1.6 - A.yx * cos(PI * t) * 0.4) * lod;
  face = mix(1.0, (0.5 + 0.5 * sqrt(max(1.0 - 4.0 * a * a, 0.0))) * (0.82 + 0.18 * sin(PI * t)) * 1.2, lod);
}

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 w = pow(abs(normalize(vObjNormal)), vec3(8.0));
  w /= (w.x + w.y + w.z);
  vec3 Vo = normalize(s.V * M);
  vec3 par = Vo / max(s.ndv, 0.35);
  vec3 fp = fwidth(vObjPos);

  vec3 base = vec3(0.0), tiltO = vec3(0.0); float face = 0.0, ws = 0.0;
  vec3 b; vec2 tl; float fc;
  if (w.x > 0.02) { cloth(vObjPos.zy, par.zy, fp.zy, b, tl, fc); base += w.x * b; tiltO += w.x * vec3(0.0, tl.y, tl.x); face += w.x * fc; ws += w.x; }
  if (w.y > 0.02) { cloth(vObjPos.xz, par.xz, fp.xz, b, tl, fc); base += w.y * b; tiltO += w.y * vec3(tl.x, 0.0, tl.y); face += w.y * fc; ws += w.y; }
  if (w.z > 0.02) { cloth(vObjPos.xy, par.xy, fp.xy, b, tl, fc); base += w.z * b; tiltO += w.z * vec3(tl.x, tl.y, 0.0); face += w.z * fc; ws += w.z; }
  base /= ws; tiltO /= ws; face /= ws;

  vec3 N = normalize(s.N + M * tiltO * 0.45 * uRelief);
  float ndl = dot(N, s.L);
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  vec3 col = base * (0.2 + 0.9 * wrap * wrap) * mix(1.0, face, min(uRelief, 1.0) * 0.6);

  // foil sheen: warp and weft act as two crossed gratings, each fanning the highlight into a spectrum
  vec3 Tu = M * normalize(vec3(w.y + w.z, 0.0, w.x) + 1e-4);
  vec3 Tv = M * normalize(vec3(0.0, w.x + w.z, w.y) + 1e-4);
  Tu = normalize(Tu - N * dot(Tu, N) + 1e-4);
  Tv = normalize(Tv - N * dot(Tv, N) + 1e-4);
  float hu = dot(Tu, s.H), hv = dot(Tv, s.H);
  float litSide = smoothstep(-0.15, 0.35, s.ndl);
  float band = pow(max(dot(N, s.H), 0.0), 5.0);
  vec3 rainbow = hsv(hu * uGrating + 0.1, 0.85, 1.0) * pow(max(1.0 - hv * hv, 0.0), 14.0)
               + hsv(hv * uGrating + 0.6, 0.85, 1.0) * pow(max(1.0 - hu * hu, 0.0), 14.0);
  col += rainbow * band * 0.42 * uHolo * litSide * (0.55 + 0.45 * face);
  // white thread glint and a faint spectral edge
  col += vec3(1.0) * (pow(max(1.0 - hu * hu, 0.0), 60.0) + pow(max(1.0 - hv * hv, 0.0), 60.0)) * pow(max(dot(N, s.H), 0.0), 3.0) * 0.14 * litSide * (0.3 + 0.7 * min(uHolo, 1.0));
  col += hsv(s.ndv * 1.5 + 0.55, 0.7, 1.0) * pow(1.0 - s.ndv, 3.5) * 0.22 * uHolo;

  col = col / (1.0 + 0.25 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
