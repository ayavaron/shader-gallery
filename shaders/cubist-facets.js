import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'cubist-facets',
  name: 'Cubist Facets',
  family: 'Painterly',
  tagline: 'Analytic cubism: big angular planes overlapping, each lit from its own viewpoint, bleeding into the next in ochre, grey and olive',
  concepts: ['four overlapping layers of oblique angular planes (skewed lattices)', 'a tilted normal per plane (shifted viewpoints)', 'passage: each plane has one drawn edge and fades out toward the other', 'planes that ignore the light', 'restrained ochre / grey / olive ramp', 'faux-bois grain and stipple planes'],
  perf: 'Light: eight hashes for the planes + three value-noise per pixel.',
  background: '#5c5244',
  floor: { uFacets: 0.3, uShatter: 0.2, uLines: 0.3, uSurface: 0.0, uLight: '#b3a688', uOchre: '#93825f', uCool: '#8b867a', uUmber: '#6e6048' },
  params: {
    uDark: { type: 'color', value: '#28241f', label: 'Charcoal' },
    uUmber: { type: 'color', value: '#6c5639', label: 'Umber' },
    uOchre: { type: 'color', value: '#bf9a5e', label: 'Ochre' },
    uLight: { type: 'color', value: '#eadfc4', label: 'Light' },
    uCool: { type: 'color', value: '#7c878a', label: 'Grey planes' },
    uFacets: { type: 'float', value: 1.15, min: 0.2, max: 4, step: 0.05, label: 'Planes per unit' },
    uShatter: { type: 'float', value: 0.9, min: 0, max: 1.5, step: 0.01, label: 'Viewpoint shift' },
    uPassage: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Passage (bleed)' },
    uLines: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Drawn edges' },
    uSurface: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Grain and stipple planes' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uDark;
uniform vec3 uUmber;
uniform vec3 uOchre;
uniform vec3 uLight;
uniform vec3 uCool;
uniform float uFacets;
uniform float uShatter;
uniform float uPassage;
uniform float uLines;
uniform float uSurface;

// four skewed lattices: their cells cut the surface into big irregular angular planes
const mat3 LAT[4] = mat3[4](
  mat3(0.92, 0.31, -0.18, -0.42, 0.80, 0.37, 0.25, -0.52, 0.86),
  mat3(0.55, -0.71, 0.40, 0.78, 0.30, -0.62, 0.12, 0.66, 0.95),
  mat3(-0.30, 0.88, 0.52, 0.95, 0.10, -0.38, -0.44, -0.36, 0.90),
  mat3(0.70, 0.62, 0.48, -0.66, 0.74, -0.22, -0.20, -0.45, 1.05)
);

vec3 ramp(float t) {
  vec3 c = mix(uDark, uUmber, smoothstep(0.05, 0.36, t));
  c = mix(c, uOchre, smoothstep(0.34, 0.66, t));
  return mix(c, uLight, smoothstep(0.68, 1.0, t));
}

void main() {
  NPR s = nprSetup();
  vec3 x = vObjPos * uFacets;
  vec3 olive = mix(uOchre, uCool, 0.5) * vec3(0.86, 0.95, 0.62);

  // ground: the form itself, softly, so there is always something for planes to bleed into
  float t0 = s.ndl * 0.5 + 0.5;
  vec3 col = mix(ramp(t0 * 0.8 + 0.1), uCool * (0.5 + 0.6 * t0), 0.3);
  float topGrain = 0.0, topStipple = 0.0, topA = 0.0;

  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec3 q = LAT[i] * x * (0.85 + 0.12 * fi) + fi * 7.3;
    vec3 c = floor(q);
    vec3 f = q - c;
    vec3 h = hash33(c + fi * 19.7);
    vec3 h2 = hash33(c * 1.7 + fi * 5.1 + 3.0);
    if (h.x > 0.64) continue;                      // not every cell holds a plane

    // a runs across the plane: 0 at its drawn edge, 1 where it dissolves
    bool alongX = h.y < 0.5;
    float a = alongX ? f.x : f.y;
    float b = alongX ? f.y : f.z;
    float o = alongX ? f.z : f.x;
    if (h2.x < 0.5) a = 1.0 - a;
    vec3 fw = fwidth(q) + 1e-4;
    float wa = min(alongX ? fw.x : fw.y, 0.3);
    float wb = min(alongX ? fw.y : fw.z, 0.3);
    float wo = min(alongX ? fw.z : fw.x, 0.3);

    // passage: opaque by the drawn edge, fading to nothing at the far side
    float alpha = 1.0 - uPassage * smoothstep(0.3, 1.0, a);
    alpha *= smoothstep(0.0, wa, a);
    alpha *= smoothstep(0.0, wb, b) * smoothstep(0.0, wb, 1.0 - b);
    alpha *= smoothstep(0.0, wo, o) * smoothstep(0.0, wo, 1.0 - o);

    // each plane is seen from its own side; some simply ignore the light
    vec3 nf = normalize(s.N + (h2 - 0.5) * 1.6 * uShatter);
    float tl = dot(nf, s.L) * 0.5 + 0.5;
    tl = h.z < 0.3 ? 0.12 + 0.8 * h2.y : tl;
    tl = clamp((tl - 0.5) * 1.25 + 0.5 + (a - 0.45) * 0.6, 0.0, 1.0);   // dark against its edge, opening to light

    vec3 pc = ramp(tl);
    pc = h2.z < 0.36 ? mix(pc, uCool * (0.4 + 0.95 * tl), 0.8) : (h2.z < 0.6 ? mix(pc, olive * (0.35 + 1.0 * tl), 0.7) : pc);
    col = mix(col, pc, alpha);

    // the drawn edge, and sometimes a second one meeting it at the corner
    float line = (1.0 - smoothstep(0.035 - wa, 0.035 + wa, a)) * smoothstep(0.0, wa, a);
    float side = (1.0 - smoothstep(0.03 - wb, 0.03 + wb, b)) * step(0.55, h2.y) * (1.0 - smoothstep(0.2, 0.75, a));
    float within = smoothstep(0.0, wo, o) * smoothstep(0.0, wo, 1.0 - o);
    col = mix(col, uDark, max(line, side) * within * uLines * 0.9);

    // remember what the topmost plane here is made of
    topA = mix(topA, a, step(0.5, alpha));
    topGrain = mix(topGrain, step(h.z, 0.2 + 0.25 * uSurface) * step(0.62, h2.x), step(0.5, alpha));
    topStipple = mix(topStipple, step(0.86, h.z), step(0.5, alpha));
  }

  // papier-colle surfaces: combed wood grain on some planes, stipple on a few
  float gu = dot(x, vec3(0.3, 0.2, 0.93)) * 30.0 + vnoise(x * 2.5) * 5.0;
  float ga = fwidth(gu) + 0.02;
  float grainLine = (1.0 - smoothstep(0.2 - ga, 0.2 + ga, abs(fract(gu) - 0.5) * 2.0)) * (1.0 - smoothstep(0.4, 0.9, fwidth(gu)));
  col = mix(col, uUmber * 0.6, grainLine * 0.5 * topGrain * uSurface);
  vec3 sq = x * 22.0;
  float sd = length(fract(sq) - 0.5);
  float sa = min(fwidth(sd), 0.25) + 1e-3;
  float dots = (1.0 - smoothstep(0.24 - sa, 0.24 + sa, sd)) * (1.0 - smoothstep(0.3, 0.7, fwidth(sq.x) + fwidth(sq.y)));
  col = mix(col, uDark, dots * 0.4 * topStipple * uSurface * (1.0 - topA));

  // thin dry paint, scrubbed
  col *= 0.92 + 0.14 * vnoise(vObjPos * 30.0) + 0.05 * (vnoise(vObjPos * 3.0) - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
