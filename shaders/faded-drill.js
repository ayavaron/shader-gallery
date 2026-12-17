import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'faded-drill',
  name: 'Faded Drill',
  family: 'Island Outpost',
  tagline: 'Plain sun-faded cotton drill for figures seen in groups: two flat bands of one colour, faint big seams, dust on the shoulders and sweat dark in the hollows',
  concepts: ['two-band cel with warm key and teal shade', 'sun fading by upward exposure', 'dust settling on up-facing faces', 'signed curvature from derivatives for hollows', 'distance-faded seam lines'],
  perf: 'Light: three value noises and some derivatives per pixel.',
  background: '#d6ebef',
  floor: { uCloth: '#b9a27a', uSeams: 0, uDust: 0.3 },
  params: {
    uCloth: { type: 'color', value: '#a8513a', label: 'Cloth' },
    uDustColor: { type: 'color', value: '#cdb994', label: 'Dust' },
    uFade: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Sun fading' },
    uDust: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Dust' },
    uSeams: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Seams' },
    uSweat: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Sweat in hollows' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#2e1f19', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.2, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uCloth;
uniform vec3 uDustColor;
uniform float uFade;
uniform float uDust;
uniform float uSeams;
uniform float uSweat;
uniform float uFacet;

NPR facetSetup(float k) {
  NPR s = nprSetup();
  vec3 fn = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  float fl = length(fn);
  if (fl > 1e-12) {
    fn /= fl;
    if (dot(fn, s.V) < 0.0) fn = -fn;
    s.N = normalize(mix(s.N, fn, k));
  }
  s.ndl = dot(s.N, s.L);
  s.ndv = clamp(dot(s.N, s.V), 0.0, 1.0);
  s.ndh = max(dot(s.N, s.H), 0.0);
  return s;
}

void main() {
  vec3 Ns = normalize(vWorldNormal);          // smooth normal, for curvature
  NPR s = facetSetup(uFacet);
  vec3 p = vObjPos;

  // signed curvature: normals spreading apart = convex, closing in = concave (a hollow)
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  float curv = (dot(dFdx(Ns), dpx) + dot(dFdy(Ns), dpy)) / (dot(dpx, dpx) + dot(dpy, dpy) + 1e-10);
  float hollow = smoothstep(0.2, -2.5, curv);
  hollow = max(hollow, smoothstep(-0.2, -0.9, Ns.y) * 0.6);   // undersides: armpits, under the brim

  // sun-faded where the cloth faces the sky, in a couple of big soft patches
  float blot = vnoise(p * 1.3 + 2.0);
  float fade = uFade * (0.35 + 0.65 * smoothstep(-0.3, 0.9, Ns.y)) * (0.7 + 0.5 * blot);
  vec3 cloth = mix(uCloth, vec3(luma(uCloth)) * 1.35 + vec3(0.04, 0.03, 0.01), clamp(fade * 0.65, 0.0, 1.0));

  // sweat: darker, a little richer
  cloth = mix(cloth, uCloth * uCloth * 1.6, uSweat * hollow * 0.55);

  // dust settles on up-facing faces, in big blotches
  float dustMask = smoothstep(0.35, 0.85, s.N.y) * smoothstep(0.35, 0.6, vnoise(p * 2.2 + 7.0) * 0.7 + blot * 0.4);
  cloth = mix(cloth, uDustColor, dustMask * uDust * 0.9);

  // seams: one down the middle, hems every 0.9 units; dropped before they alias
  float dy = abs(fract(p.y / 0.9 + 0.5) - 0.5) * 0.9;
  float dsn = min(abs(p.x), dy);
  float fw = fwidth(dsn) + 1e-5;
  float groove = 1.0 - smoothstep(0.006 - fw, 0.006 + fw, dsn);
  float ridge = smoothstep(0.009 - fw, 0.009 + fw, dsn) * (1.0 - smoothstep(0.024 - fw, 0.024 + fw, dsn));
  float seamVis = uSeams * (1.0 - smoothstep(0.006, 0.02, fw));
  cloth *= 1.0 - groove * 0.35 * seamVis;
  cloth *= 1.0 + ridge * 0.1 * seamVis;

  // two flat cel bands
  float aa = fwidth(s.ndl) + 1e-3;
  float lit = smoothstep(-aa, aa, s.ndl - 0.02);
  vec3 sun = cloth * vec3(1.06, 1.0, 0.88) * uLightColor;
  vec3 shade = cloth * vec3(0.46, 0.55, 0.62);
  vec3 col = mix(shade, sun, lit);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
