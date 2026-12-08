import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'marquetry',
  name: 'Marquetry',
  family: 'Materials & craft',
  tagline: 'Harlequin veneers of six woods, each with its own growth rings, grain and pores, under warm glossy varnish',
  concepts: ['skewed-lattice triangle regions', 'per-region growth-ring field', 'stretched grain noise', 'seam bump from derivatives', 'varnish gloss modulated by grain'],
  perf: 'Light: three fbm/noise reads plus a derivative bump per pixel.',
  background: '#241a14',
  floor: { uSize: 1.1, uRings: 4.0, uGloss: 0.5, uGrain: 0.7 },
  params: {
    uVarnish: { type: 'color', value: '#ffe2ae', label: 'Varnish tint' },
    uSize: { type: 'float', value: 3.0, min: 0.8, max: 7, step: 0.05, label: 'Inlay size' },
    uRings: { type: 'float', value: 4.5, min: 1.5, max: 16, step: 0.1, label: 'Growth rings' },
    uGrain: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Grain' },
    uSeam: { type: 'float', value: 0.011, min: 0.002, max: 0.03, step: 0.001, label: 'Seam width' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Varnish gloss' },
    uShift: { type: 'float', value: 0, min: 0, max: 1, step: 0.01, label: 'Wood mix shift' },
    uOutlineColor: { type: 'color', value: '#1a0f08', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uVarnish;
uniform float uSize;
uniform float uRings;
uniform float uGrain;
uniform float uSeam;
uniform float uGloss;
uniform float uShift;

const vec3 WL[6] = vec3[6](
  vec3(0.86, 0.69, 0.45),  // maple
  vec3(0.45, 0.28, 0.17),  // walnut
  vec3(0.76, 0.42, 0.25),  // cherry
  vec3(0.24, 0.18, 0.15),  // ebony
  vec3(0.94, 0.86, 0.66),  // holly
  vec3(0.62, 0.26, 0.17)   // mahogany
);
const vec3 WD[6] = vec3[6](
  vec3(0.62, 0.40, 0.20),
  vec3(0.25, 0.14, 0.08),
  vec3(0.50, 0.20, 0.10),
  vec3(0.10, 0.08, 0.07),
  vec3(0.80, 0.68, 0.42),
  vec3(0.36, 0.12, 0.08)
);

vec3 bumpN(vec3 N, float h) {
  vec3 dpdx = dFdx(vWorldPos), dpdy = dFdy(vWorldPos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - grad);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;

  // skewed lattice: diamonds split into two triangles, stacked in depth
  vec3 uvw = vec3(dot(p, vec3(0.8, 0.6, 0.0)), dot(p, vec3(-0.8, 0.6, 0.0)), p.z * 0.9) * uSize;
  vec3 cell = floor(uvw);
  vec3 f = fract(uvw);
  float tri = step(1.0, f.x + f.y);
  vec3 rid = cell + vec3(0.37, 0.11, 0.53) * (1.0 + tri * 2.0);

  vec3 fdv = min(f, 1.0 - f) / uSize;
  float dd = abs(f.x + f.y - 1.0) / uSize * 0.75;
  float seamD = min(min(fdv.x, fdv.y), min(fdv.z, dd));
  float aa = fwidth(seamD) * 0.9 + 1e-4;
  float seam = 1.0 - smoothstep(uSeam - aa, uSeam + aa, seamD);

  // wood choice and growth-ring frame for this piece
  float hw = hash13(rid);
  int wi = int(floor(fract(hw + uShift) * 5.999));
  float h2 = hash13(rid + 9.1);
  int ax = int(floor(h2 * 2.999));
  vec3 a = (ax == 0) ? p : ((ax == 1) ? p.yzx : p.zxy);
  vec3 hc = hash33(rid + 2.3) - 0.5;
  float warp = fbm(a * 3.0 + rid);
  float r = length(a.yz + hc.xy * 3.2) * uRings + a.x * 0.5 * (hc.z + 0.5) + warp * 3.2;
  float t = fract(r);
  float ringW = pow(t, 2.6) * (1.0 - 0.7 * smoothstep(0.97, 1.0, t));
  // fine long grain, pores
  float streak = vnoise(vec3(a.x * 3.0, a.y * 60.0, a.z * 60.0)) * 0.6 + vnoise(vec3(a.x * 6.0, a.y * 130.0, a.z * 130.0)) * 0.4;
  float pore = smoothstep(0.78, 0.92, vnoise(vec3(a.x * 9.0, a.y * 150.0, a.z * 150.0)));

  vec3 lite = srgbToLinear(WL[wi]);
  vec3 dark = srgbToLinear(WD[wi]);
  vec3 wood = mix(lite, dark, clamp(ringW * 0.95 + (streak - 0.5) * 0.35 * uGrain, 0.0, 1.0));
  wood *= 0.86 + 0.28 * h2;
  wood *= 1.0 - 0.28 * pore * uGrain;
  // varnish deepens the colour
  wood = wood * 1.4 * uVarnish;
  wood = mix(wood, vec3(0.03, 0.02, 0.012), seam * 0.9);

  float h = (streak - 0.5) * 0.0025 * uGrain - seam * 0.005;
  vec3 N = bumpN(s.N, h);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);
  float fres = 0.03 + 0.35 * pow(1.0 - clamp(dot(N, s.V), 0.0, 1.0), 4.0);

  float diff = mix(0.66, 1.12, smoothstep(-0.25, 0.9, ndl));
  vec3 col = wood * diff * uLightColor;
  vec3 R = reflect(-s.V, N);
  vec3 env = mix(vec3(0.22, 0.17, 0.12), vec3(1.0, 0.95, 0.88), smoothstep(-0.3, 0.8, R.y));
  float spec = pow(ndh, 150.0) * 1.1 * (0.65 + 0.7 * streak) + pow(ndh, 16.0) * 0.1;
  col += env * fres * uGloss * 0.7 + spec * uGloss * uLightColor * uVarnish * (1.0 - seam);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
