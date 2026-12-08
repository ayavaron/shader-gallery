import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
  id: 'gem-fire',
  name: 'Gem Fire',
  family: 'Light & optics',
  tagline: 'Brilliant-cut facets that each wink on and off: white flashes, spectral fire at the edge of a flash, and black between',
  concepts: ['Voronoi facets with their own tilted normals', 'scintillation (per-facet on/off flash)', 'fire (spectral colour by how far a facet is from flashing)', 'light and dark facet contrast pattern', 'bright facet junction lines', 'slow twinkle so it sparkles when still'],
  perf: 'Moderate: Voronoi facets (54 hashes) plus three hashes.',
  background: '#0a0c14',
  floor: { uFacets: 1.5, uFire: 0.0, uFlash: 0.0, uBody: '#1c2236', uEdges: 0.25, uContrast: 0.4 },
  params: {
    uBody: { type: 'color', value: '#b8cdfa', label: 'Stone tint' },
    uDark: { type: 'color', value: '#070b1c', label: 'Dark facets' },
    uFacets: { type: 'float', value: 3.2, min: 0.8, max: 9, step: 0.05, label: 'Facets per unit' },
    uTilt: { type: 'float', value: 0.55, min: 0.05, max: 1.2, step: 0.01, label: 'Facet tilt' },
    uFlash: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'White flash' },
    uFire: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Fire' },
    uSpread: { type: 'float', value: 0.08, min: 0.01, max: 0.3, step: 0.005, label: 'Fire spread' },
    uContrast: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet contrast' },
    uTwinkle: { type: 'float', value: 0.4, min: 0, max: 2, step: 0.02, label: 'Twinkle speed' },
    uEdges: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.02, label: 'Facet junctions' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uBody;
uniform vec3 uDark;
uniform float uFacets;
uniform float uTilt;
uniform float uFlash;
uniform float uFire;
uniform float uSpread;
uniform float uContrast;
uniform float uTwinkle;
uniform float uEdges;

// 0 = violet ... 1 = red
vec3 spectrum(float t) {
  t = clamp(t, 0.0, 1.0);
  float r = smoothstep(0.42, 0.78, t) + 0.45 * (1.0 - smoothstep(0.0, 0.22, t));
  float g = clamp(1.0 - abs(t - 0.52) * 2.7, 0.0, 1.0);
  float b = 1.0 - smoothstep(0.18, 0.55, t);
  return vec3(r, g * 0.95, b);
}

void main() {
  NPR s = nprSetup();

  // facets: cells in a mix of position and normal, so curved parts get many and flat parts still break up
  vec3 cid; float f1;
  float border = voronoiBorder((vObjPos + normalize(vObjNormal) * 0.6) * uFacets, cid, f1);
  vec3 h = hash33(cid);
  float hk = hash13(cid + 4.2);

  // each facet is a flat mirror leaning its own way, rocking slowly
  vec3 lean = h * 2.0 - 1.0;
  lean += 0.35 * sin(uTime * uTwinkle * (0.6 + hk) + hk * 40.0) * vec3(h.y, h.z, h.x);
  vec3 Nf = normalize(s.N + lean * uTilt);
  float a = max(dot(Nf, s.H), 0.0);              // 1 = this facet throws the light straight at the eye
  // light from behind comes through the stone instead: a facet lights when it bends that ray to the eye
  float through = dot(normalize(s.V + lean * uTilt * 0.7), -s.L);
  a = max(a, 1.0 - (1.0 - through) * 1.1);

  // contrast pattern: facets that leak light look black, the rest carry the stone's tint
  float facing = dot(Nf, s.L) * 0.5 + 0.5;
  float leak = step(0.55, fract(hk * 13.7 + dot(Nf, s.V) * 1.5));
  vec3 lightFacet = uBody * (0.25 + 0.75 * facing);
  vec3 col = mix(lightFacet, uDark * (0.6 + 0.8 * facing), leak * uContrast);

  // scintillation: the whole facet switches on at once
  float on = smoothstep(0.985, 0.992, a);
  // fire: just short of a flash, dispersion sends one colour to the eye. Red first, violet last.
  float ft = (0.985 - a) / uSpread;
  float fireW = smoothstep(0.0, 0.08, ft) * (1.0 - smoothstep(0.75, 1.0, ft));
  vec3 fire = spectrum(1.0 - ft) * fireW;
  float lit = 1.0;
  col = mix(col, fire * 1.15, clamp(fireW * uFire * lit, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(on * uFlash * lit, 0.0, 1.0));

  // junctions: thin bright lines where facets meet, hot where they catch the light
  float aa = fwidth(border) * 1.2 + 1e-4;
  float lod = 1.0 - smoothstep(0.2, 0.6, aa);
  float line = (1.0 - smoothstep(0.012 - aa, 0.012 + aa, border)) * lod;
  col += mix(uBody, vec3(1.0), 0.5) * line * uEdges * (0.2 + 0.8 * pow(s.ndh, 6.0));

  // polished table reflection and pale rim
  col += uBody * pow(1.0 - s.ndv, 3.0) * 0.35;

  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
