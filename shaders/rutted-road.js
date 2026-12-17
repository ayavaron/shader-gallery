import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'rutted-road',
  name: 'Rutted Road',
  family: 'Island Outpost',
  tagline: 'A packed tan jungle track: two damp tyre ruts holding sky puddles, a pale dusty crown between them, a few fat pebbles and grass creeping in from the verges',
  concepts: ['object-space road profile (cross-section function)', 'profile-derived bump shading', 'fresnel sky puddles with sun glint', 'faceted normals from screen derivatives', 'sparse cell scatter (pebbles)', 'noisy verge blend'],
  perf: 'Light: one fbm, four value noises and one pebble cell per pixel.',
  background: '#dcece8',
  floor: { uWidth: 2.6, uPuddles: 0.55 },
  params: {
    uDirt: { type: 'color', value: '#b48d5c', label: 'Packed dirt' },
    uDust: { type: 'color', value: '#dcc49a', label: 'Dusty crown' },
    uDamp: { type: 'color', value: '#6f5236', label: 'Damp ruts' },
    uGrass: { type: 'color', value: '#6c9a3a', label: 'Verge grass' },
    uSky: { type: 'color', value: '#74b6dc', label: 'Sky in puddles' },
    uWidth: { type: 'float', value: 0.95, min: 0.3, max: 4, step: 0.01, label: 'Road half-width' },
    uAngle: { type: 'float', value: 0, min: 0, max: 180, step: 1, label: 'Direction (deg)' },
    uPuddles: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Puddles' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uDirt;
uniform vec3 uDust;
uniform vec3 uDamp;
uniform vec3 uGrass;
uniform vec3 uSky;
uniform float uWidth;
uniform float uAngle;
uniform float uPuddles;
uniform float uFacet;

vec3 islandFacetN(vec3 Ns, vec3 V, float k) {
  vec3 Nf = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
  if (dot(Nf, V) < 0.0) Nf = -Nf;
  return normalize(mix(Ns, Nf, k));
}
vec3 islandLight(vec3 N, vec3 V, vec3 L, float occ) {
  float ndl = dot(N, L);
  float key = smoothstep(-0.04, 0.3, ndl);
  float lam = clamp(ndl, 0.0, 1.0);
  vec3 sun = vec3(1.0, 0.84, 0.64) * uLightColor * (0.52 * key + 0.3 * lam);
  // teal sky fill from above, warm ground bounce from the sides and below
  vec3 sky = mix(vec3(0.16, 0.24, 0.31), vec3(0.28, 0.41, 0.52), N.y * 0.5 + 0.5);
  sky += vec3(0.09, 0.05, 0.02) * (1.0 - max(N.y, 0.0));
  // warm rim where the sun is behind the surface
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * smoothstep(0.0, 0.7, dot(-V, L));
  return sky * (0.55 + 0.45 * occ) + sun * occ + vec3(1.0, 0.78, 0.5) * uLightColor * rim * 0.5;
}

const float RUT = 0.56;   // rut centre, in half-widths from the road centre

// depth of the ruts (0..1) across the road
float rutDepth(float x) {
  float d = abs(abs(x) - RUT);
  return 1.0 - smoothstep(0.05, 0.2, d);
}

void main() {
  NPR s = nprSetup();
  vec3 N = islandFacetN(s.N, s.V, uFacet);
  vec3 p = vObjPos;

  float a = radians(uAngle);
  vec3 acrossDir = vec3(cos(a), 0.0, sin(a));
  vec3 alongDir = vec3(-sin(a), 0.0, cos(a));
  // + p.y: on a y-up road mesh that is a harmless shear, and it keeps the road running on xy-plane meshes too
  float along = dot(p, alongDir) + p.y;
  // the road wanders a little
  float wob = (vnoise(vec3(along * 0.6, 1.7, 0.0) + p * 0.15) - 0.5) * 0.18 * uWidth;
  float x = (dot(p, acrossDir) + wob) / uWidth;
  float ax = abs(x);

  // each rut wobbles on its own
  float rw = (vnoise(p * 2.2 + 5.0) - 0.5) * 0.08;
  float rut = rutDepth(x + rw);

  // bump: the slope of the rut walls tilts the shading normal across the road
  float e = 0.02;
  float slope = (rutDepth(x + rw + e) - rutDepth(x + rw - e)) / (2.0 * e);
  vec3 acrossW = normalize(mat3(modelMatrix) * acrossDir);
  N = normalize(N + acrossW * slope * 0.12);
  float ndl = dot(N, s.L);

  // albedo: packed dirt, pale dusty crown between the ruts, dark damp ruts
  float big = fbm(p * 0.9 + 3.0) - 0.47;
  vec3 albedo = uDirt * (1.0 + big * 0.35);
  float crown = 1.0 - smoothstep(0.22, 0.42, ax + big * 0.15);
  albedo = mix(albedo, uDust, crown * 0.85);
  // dust also blown onto the shoulders
  albedo = mix(albedo, uDust, smoothstep(0.72, 0.9, ax) * 0.35);
  float damp = smoothstep(0.15, 0.8, rut + big * 0.3);
  albedo = mix(albedo, uDamp, damp);

  // pebbles: sparse fat soft dots with a soft contact shadow, mostly on the crown and shoulders
  // each cell holds at most one pebble, kept inside its cell, so one lookup is enough
  vec2 q = vec2(dot(p, acrossDir), along) * 2.6;
  vec2 c = floor(q);
  vec3 ph = hash33(vec3(c, 11.0));
  // centre within 0.3..0.7 and radius <= 0.2 keep the dot (and its 1.45x shadow ring) inside the cell
  float best = ph.x < 0.13 ? length(q - (c + 0.3 + 0.4 * hash33(vec3(c, 3.0)).xy)) / (0.13 + 0.07 * ph.y) : 1.5;
  best = min(best, 1.5);
  float bh = ph.z;
  float onRoad = (1.0 - rut * 0.85) * (1.0 - smoothstep(0.8, 0.95, ax));
  float paa = fwidth(best) + 1e-4;
  float peb = (1.0 - smoothstep(1.0 - paa, 1.0 + paa, best)) * onRoad;
  vec3 pebCol = mix(vec3(0.30, 0.25, 0.20), vec3(0.62, 0.55, 0.45), bh) * (1.05 - 0.4 * best * best);
  float occ = 1.0 - 0.35 * onRoad * smoothstep(1.45, 1.0, best) * (1.0 - peb);
  albedo = mix(albedo, pebCol, peb);

  // grass creeping in at the verges, in tufty lobes
  float gn = fbm(p * 2.0 + 9.0) - 0.47;
  float verge = smoothstep(0.82, 0.92, ax + gn * 0.45 + (vnoise(p * 6.0) - 0.5) * 0.1);
  // a stripe of grass down the crown where the road is little used
  verge = max(verge, (1.0 - smoothstep(0.05, 0.12, ax + gn * 0.25 + 0.06)) * 0.9);
  vec3 grass = uGrass * (0.85 + 0.35 * vnoise(p * 3.0 + 2.0));
  albedo = mix(albedo, grass, verge);

  vec3 col = albedo * islandLight(N, s.V, s.L, occ);

  // puddles in the deepest part of the ruts: dark water mirroring the sky
  // rounded pools: a noise field along the road, pinched toward the rut walls
  float pn = vnoise(vec3(along * 1.6 / uWidth, (x > 0.0 ? 3.0 : 7.0), 0.0));
  float rd = abs(abs(x + rw) - RUT) / 0.17;
  float pv = pn - rd * rd * 0.35;
  float thr = 1.0 - uPuddles * 0.6;
  float paw = fwidth(pv) + 0.01;
  float pud = smoothstep(thr - paw, thr + paw, pv);
  float wetHalo = smoothstep(thr - 0.16, thr - 0.01, pv) * (1.0 - verge);
  pud *= 1.0 - verge;
  // dark soaked mud round each pool
  col *= 1.0 - 0.3 * wetHalo * (1.0 - pud);
  if (pud > 0.0) {
    vec3 Nw = islandFacetN(s.N, s.V, uFacet);   // still water: no rut bump
    vec3 R = reflect(-s.V, Nw);
    float fres = 0.5 + 0.5 * pow(1.0 - clamp(dot(Nw, s.V), 0.0, 1.0), 3.0);
    vec3 skyR = mix(vec3(0.78, 0.86, 0.86), uSky, smoothstep(0.0, 0.6, R.y));
    vec3 water = uDamp * 0.35 * islandLight(Nw, s.V, s.L, 1.0);
    vec3 pc = mix(water, skyR, fres);
    pc += vec3(1.0, 0.92, 0.78) * uLightColor * pow(max(dot(R, s.L), 0.0), 120.0) * 1.5;
    col = mix(col, pc, pud);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
