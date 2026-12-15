import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'droste-weave',
  name: 'Droste Weave',
  family: 'Couture fabrics',
  tagline: 'A two-tone twill whose every thread is itself a tiny twill, and so on down: each level of weave fades in as you get close enough to resolve it',
  concepts: ['recursive 2/2 twill in thread-local coordinates', 'scale-adaptive levels from screen derivatives', 'analytic thread micro-normals summed over levels', 'anisotropic thread sheen along the finest resolved thread', 'gap occlusion between threads', 'triplanar cloth mapping'],
  perf: 'Light to moderate: up to five weave levels per projection, each a handful of floor/fract operations and one hash.',
  background: '#14121b',
  floor: { uWarp: '#141a3a', uWeft: '#6f5c3c', uThreads: 7.0, uSheen: 0.35, uRelief: 0.7 },
  params: {
    uWarp: { type: 'color', value: '#1f2c78', label: 'Warp' },
    uWeft: { type: 'color', value: '#e6c486', label: 'Weft' },
    uThreads: { type: 'float', value: 12.0, min: 2, max: 40, step: 0.1, label: 'Threads per unit' },
    uRatio: { type: 'float', value: 6.0, min: 3, max: 12, step: 1, label: 'Threads inside a thread' },
    uLevels: { type: 'float', value: 5, min: 1, max: 5, step: 1, label: 'Levels' },
    uInner: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Inner weave contrast' },
    uRelief: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Thread relief' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Thread sheen' },
    uShimmer: { type: 'float', value: 0.5, min: 0, max: 3, step: 0.02, label: 'Lustre drift' },
    uOutlineColor: { type: 'color', value: '#0a0a14', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uWarp;
uniform vec3 uWeft;
uniform float uThreads;
uniform float uRatio;
uniform float uLevels;
uniform float uInner;
uniform float uRelief;
uniform float uSheen;
uniform float uShimmer;

const float PI = 3.14159265;

// The weave, level after level. uv is in threads of the coarsest level, fw is threads per pixel there.
// tilt: summed micro-normal offset in uv space. dir: direction of the finest resolved thread.
void weave(vec2 uv, float fw, out vec2 tilt, out vec2 dir, out float shade, out vec3 col) {
  vec2 A = vec2(1.0, 0.0), L = vec2(0.0, 1.0);   // the parent thread's across and along axes in uv space
  tilt = vec2(0.0); dir = vec2(0.7071); shade = 1.0;
  col = mix(uWarp, uWeft, 0.5);
  for (int i = 0; i < 5; i++) {
    if (float(i) >= uLevels) break;
    float wgt = 1.0 - smoothstep(0.14, 0.42, fw);     // this level is resolvable once a thread spans a few pixels
    if (wgt <= 0.0) break;
    vec2 c = floor(uv), f = fract(uv);
    float m = mod(c.x + c.y, 4.0);
    bool warp = m < 2.0;                               // 2/2 twill: each thread floats over two
    float a = warp ? f.x - 0.5 : f.y - 0.5;            // across the thread, -0.5..0.5
    float t = warp ? (m + f.y) * 0.5 : (m - 2.0 + f.x) * 0.5;   // along its float, 0..1
    float prof = sqrt(max(1.0 - 4.0 * a * a, 0.0));
    vec2 Ai = warp ? A : L, Li = warp ? L : A;
    tilt += wgt * (Ai * a * 1.7 - Li * cos(PI * t) * 0.45);
    float sh = (0.22 + 0.78 * prof) * (0.72 + 0.28 * sin(PI * t));
    shade *= i == 0 ? mix(0.62, sh, wgt) : mix(1.0, sh / 0.62, wgt);   // unresolved weave keeps its average shade
    col = mix(col, warp ? uWarp : uWeft, i == 0 ? 1.0 - smoothstep(0.65, 1.4, fw) : wgt * uInner);
    dir = mix(dir, Li, wgt);
    // descend into the thread: its width becomes uRatio finer threads, its length runs on
    float h = hash13(vec3(c, float(i) + (warp ? 0.0 : 7.0)));
    uv = (warp ? vec2(f.x, uv.y) : vec2(f.y, uv.x)) * uRatio + vec2(0.0, floor(h * 4.0));
    A = Ai; L = Li;
    fw *= uRatio;
  }
}

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 w = pow(abs(normalize(vObjNormal)), vec3(8.0));
  w /= (w.x + w.y + w.z);
  vec3 p = vObjPos * uThreads;
  vec3 fp = fwidth(p) * 0.75;

  vec3 tiltO = vec3(0.0), dirO = vec3(0.0), col = vec3(0.0);
  float shade = 0.0, ws = 0.0;
  vec2 tl, dr; float sh; vec3 c;
  if (w.x > 0.02) { weave(p.zy, max(fp.z, fp.y), tl, dr, sh, c); tiltO += w.x * vec3(0.0, tl.y, tl.x); dirO += w.x * vec3(0.0, dr.y, dr.x); shade += w.x * sh; col += w.x * c; ws += w.x; }
  if (w.y > 0.02) { weave(p.xz, max(fp.x, fp.z), tl, dr, sh, c); tiltO += w.y * vec3(tl.x, 0.0, tl.y); dirO += w.y * vec3(dr.x, 0.0, dr.y); shade += w.y * sh; col += w.y * c; ws += w.y; }
  if (w.z > 0.02) { weave(p.xy, max(fp.x, fp.y), tl, dr, sh, c); tiltO += w.z * vec3(tl.x, tl.y, 0.0); dirO += w.z * vec3(dr.x, dr.y, 0.0); shade += w.z * sh; col += w.z * c; ws += w.z; }
  shade /= ws; col /= ws; tiltO /= ws;

  vec3 N = normalize(s.N + M * tiltO * 0.55 * uRelief);
  vec3 T = M * dirO;
  T = normalize(T - N * dot(T, N) + 1e-4);

  float ndl = dot(N, s.L);
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  vec3 lit = col * (0.2 + 0.95 * wrap * wrap) * mix(1.0, shade, min(uRelief, 1.0));

  // thread sheen: a band across the thread direction, tinted by the thread
  float th = dot(T, s.H);
  float sinTH = sqrt(max(1.0 - th * th, 0.0));
  float lustre = 0.75 + 0.25 * sin(dot(vObjPos, vec3(2.1, 2.9, 1.6)) - uTime * uShimmer);
  float sheen = (pow(sinTH, 30.0) * 0.9 + pow(sinTH, 6.0) * 0.18) * smoothstep(-0.15, 0.45, s.ndl) * shade * lustre;
  lit += mix(col * 2.2, vec3(1.0, 0.96, 0.9), 0.35) * sheen * uSheen;
  // soft grazing lift, like a fine wool nap
  lit += col * pow(1.0 - s.ndv, 3.0) * 0.35;

  lit = lit / (1.0 + 0.2 * max(lit - 0.75, 0.0));
  gl_FragColor = vec4(lit * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
