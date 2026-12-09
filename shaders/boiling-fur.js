import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'boiling-fur',
  name: 'Boiling Fur',
  family: 'Stop motion',
  tagline: 'Puppet fur whose nap jumps wherever the animator touched it, so the coat crawls',
  concepts: ['stepped time (fur boil on ones, grips held 4 frames)', 'noise flow field for nap direction', 'sawtooth tuft locks with dark roots', 'Kajiya-Kay strand highlight', 'fuzzy rim light', 'derivative bump'],
  perf: 'Moderate: about ten value-noise lookups and a derivative bump.',
  background: '#1f3f47',
  floor: { uFur: '#3d6a62', uTip: '#5d8a78', uRoot: '#16302f', uBoil: 0.0, uSwirl: 0.0, uTuft: 0.3, uRim: 0.2, uSheen: 0.4 },
  params: {
    uFur: { type: 'color', value: '#c9652a', label: 'Fur' },
    uTip: { type: 'color', value: '#ffd9a0', label: 'Tips' },
    uRoot: { type: 'color', value: '#3a1420', label: 'Roots' },
    uTuft: { type: 'float', value: 0.24, min: 0.06, max: 0.5, step: 0.01, label: 'Tuft length' },
    uSwirl: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Nap swirl' },
    uBoil: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Boil (touched fur)' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Strand sheen' },
    uRim: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Fuzzy rim' },
    uFps: { type: 'float', value: 12, min: 2, max: 24, step: 1, label: 'Frames per second' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uFur;
uniform vec3 uTip;
uniform vec3 uRoot;
uniform float uTuft;
uniform float uSwirl;
uniform float uBoil;
uniform float uSheen;
uniform float uRim;
uniform float uFps;

vec3 bumpNormal(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * N - g);
}
vec3 vecNoise(vec3 q) {
  return vec3(vnoise(q), vnoise(q + vec3(5.2, 1.3, 2.8)), vnoise(q + vec3(2.1, 7.7, 4.4))) - 0.5;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float fr = floor(uTime * uFps);
  vec3 fo = hash33(vec3(mod(fr, 97.0), 3.0, 7.0));                    // changes every frame
  vec3 fo4 = hash33(vec3(mod(floor(fr / 4.0), 89.0), 1.0, 4.0));      // where the hands are, held 4 frames

  // where the animator gripped the puppet this pose
  float touched = smoothstep(0.50, 0.60, vnoise(p * 1.25 + fo4 * 3.0 + 1.0)) * min(uBoil, 2.0);

  // nap direction: combed downward, swirled, and scrambled where touched
  vec3 dir = vec3(0.15, -1.0, 0.1);
  if (uSwirl > 0.0) dir += vecNoise(p * 1.1 + 1.7) * 1.1 * uSwirl;
  if (touched > 0.0) dir += vecNoise(p * 1.3 + fo * 3.0) * 2.2 * touched;
  dir = normalize(dir);

  float along = dot(p, dir);
  vec3 across = p - dir * along;

  // strands: thin streaks running along the nap
  float aw = length(fwidth(across));
  float strand = mix(0.5, vnoise(across * 44.0 + dir * along * 3.0), 1.0 - smoothstep(0.5, 1.6, aw * 44.0));
  float strand2 = mix(0.5, vnoise(across * 15.0 + dir * along * 1.2 + 3.0), 1.0 - smoothstep(0.5, 1.6, aw * 15.0));

  // clumps: strips that run along the nap; each lock sits on its own phase, its tip frayed into strands
  vec3 cq = across * 9.0 + (vnoise(across * 3.0 + 2.0) - 0.5) * 1.6;
  vec3 cc = floor(cq);
  vec3 cf = fract(cq) - 0.5;
  float ch = hash13(cc + 0.5);
  float cedge = max(abs(cf.x), max(abs(cf.y), abs(cf.z)));       // 0 at the clump centre, 0.5 at its border
  float lockPh = along / uTuft + ch * 7.0 - cedge * cedge * 1.6 + strand2 * 0.9 + strand * 0.35;
  float ew = fwidth(along) / uTuft * 1.5 + 0.10;
  float t = fract(lockPh);
  float jump = smoothstep(1.0 - ew, 1.0, t);          // soft wrap from tip back to root
  float tt = t * (1.0 - jump);
  float lockFade = 1.0 - smoothstep(0.45, 1.0, ew);
  tt = mix(0.55, tt, lockFade);

  float h = tt * 0.012 + strand * 0.003 + strand2 * 0.007;
  vec3 N = bumpNormal(s.N, h);
  float ndl = dot(N, s.L);
  float ndv = s.ndv;

  float depth = smoothstep(0.0, 0.32, tt);            // 0 at the roots, showing in the partings
  vec3 base = mix(uRoot, uFur, 0.30 + 0.70 * depth);
  base = mix(base, uTip, smoothstep(0.45, 1.0, tt) * (0.15 + 0.75 * strand * strand2 * 2.0));
  base *= 0.72 + 0.40 * strand2 + 0.24 * strand;
  // fur brushed the wrong way reads lighter or darker
  base *= 1.0 + touched * 0.16 * (fo.y - 0.35);

  float flick = 1.0 + 0.05 * (fo.x - 0.5);
  float lit = smoothstep(-0.55, 0.9, ndl);
  vec3 col = base * mix(uRoot * 0.9 + vec3(0.02, 0.03, 0.06), uLightColor * flick, lit);

  // strand highlight (Kajiya-Kay) along the nap
  vec3 dw = normalize(mat3(modelMatrix) * dir);
  vec3 T = dw - s.N * dot(dw, s.N);
  T = normalize(T + s.N * 0.25 + 1e-4);
  float th = dot(T, s.H);
  float kk = pow(sqrt(max(1.0 - th * th, 0.0)), 36.0);
  col += uTip * uLightColor * kk * 0.30 * uSheen * (0.3 + 1.2 * strand) * smoothstep(-0.2, 0.4, s.ndl) * (0.4 + 0.6 * depth);

  // fuzz catching light at the silhouette
  float rim = pow(1.0 - ndv, 2.6);
  col += mix(uFur, uTip, 0.6) * rim * 0.55 * uRim * (0.25 + 0.75 * smoothstep(-0.7, 0.6, s.ndl)) * (0.7 + 0.6 * strand);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
