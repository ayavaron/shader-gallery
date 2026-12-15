import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'statue-copper',
  name: 'Statue Copper',
  family: 'Statuary',
  tagline: 'Hammered sheet copper from a colossal statue: planished facets, salmon metal weathering through brown oxide to pale green in rain streaks',
  concepts: ['GGX metal with coloured Fresnel reflectance', 'procedural soft-box gallery reflection', 'hammer facets from a cellular normal field', 'three-stage weathering ramp: metal, oxide, patina', 'matte chalky patina crust, translucent where thin', 'rain-run lines along gravity', 'patina gathering in facet seams and curvature cavities'],
  perf: 'Moderate: eight-cell facet search, one fbm + four value noises, one environment lookup.',
  background: '#12100f',
  floor: { uCopper: '#6a5a50', uOxide: '#1b1512', uWeather: 0.12, uStreaks: 0.0, uHammer: 0.0, uRough: 0.5 },
  params: {
    uCopper: { type: 'color', value: '#f7b49c', label: 'Fresh copper' },
    uOxide: { type: 'color', value: '#5a3222', label: 'Brown oxide' },
    uPatina: { type: 'color', value: '#a3cdbf', label: 'Green patina' },
    uWeather: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Weathering' },
    uStreaks: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Rain streaks' },
    uHammer: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Hammer depth' },
    uFacets: { type: 'float', value: 7.0, min: 2, max: 16, step: 0.1, label: 'Facets per unit' },
    uRough: { type: 'float', value: 0.3, min: 0.1, max: 0.8, step: 0.01, label: 'Roughness' },
    uEnv: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gallery light' },
    uOutlineColor: { type: 'color', value: '#0c0907', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uCopper;
uniform vec3 uOxide;
uniform vec3 uPatina;
uniform float uWeather;
uniform float uStreaks;
uniform float uHammer;
uniform float uFacets;
uniform float uRough;
uniform float uEnv;
uniform mat4 modelMatrix; // three.js sets this for every program

// ---------- statuary kit: a small gallery to reflect, a GGX metal BRDF, curvature and bump ----------
// (each Statuary shader carries its own copy, so one file is all you need to lift)
const vec3 ST_KEY = vec3(-0.433, 0.619, 0.656);   // warm key soft box, upper front left
const vec3 ST_FILL = vec3(0.905, 0.302, -0.302);  // big cool fill, right
const vec3 ST_RIM = vec3(-0.588, 0.392, -0.707);  // narrow cool kicker, behind
const vec3 ST_TOP = vec3(0.100, 0.985, -0.140);   // overhead strip
const vec3 ST_KEYC = vec3(1.0, 0.80, 0.56);
const vec3 ST_FILLC = vec3(0.55, 0.70, 1.0);

// a rectangular light panel centred on direction c; hs = half size (tangent of the half angle), b = edge blur
float stPanel(vec3 d, vec3 c, vec2 hs, float b) {
  vec3 u = normalize(vec3(c.z, 0.0, -c.x));
  vec3 v = cross(c, u);
  float z = dot(d, c);
  vec2 q = abs(vec2(dot(d, u), dot(d, v))) / max(z, 0.05) - hs;
  return (1.0 - smoothstep(-b, b, max(q.x, q.y))) * smoothstep(0.0, 0.15 + b * 0.4, z);
}
// the room, by direction: dark floor, dim walls, soft boxes. rough widens every edge. Drifts very slowly.
vec3 stEnv(vec3 d, float rough) {
  float b = 0.025 + rough * 0.85;
  float a = 0.07 * sin(uTime * 0.11);
  d.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * d.xz;
  vec3 col = mix(vec3(0.022, 0.019, 0.016), vec3(0.105, 0.098, 0.09), smoothstep(-0.3 - b, 0.12 + b, d.y));
  col = mix(col, vec3(0.045, 0.052, 0.068), smoothstep(0.25, 0.95, d.y));
  col += ST_KEYC * 0.09 * smoothstep(0.1 + b, -0.7, d.y) * (0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(ST_KEY.xz)));
  col += ST_KEYC * 3.0 * stPanel(d, ST_KEY, vec2(0.50, 0.38), b);
  col += ST_FILLC * 0.85 * stPanel(d, ST_FILL, vec2(0.75, 0.95), b);
  col += vec3(0.80, 0.90, 1.0) * 1.5 * stPanel(d, ST_RIM, vec2(0.13, 0.85), b);
  col += vec3(1.0, 0.97, 0.92) * 1.3 * stPanel(d, ST_TOP, vec2(1.1, 0.16), b);
  return col;
}
// the same room as diffuse light
vec3 stIrr(vec3 n) {
  vec3 c = mix(vec3(0.03, 0.026, 0.022), vec3(0.075, 0.08, 0.095), n.y * 0.5 + 0.5);
  float k = max(dot(n, ST_KEY) * 0.6 + 0.4, 0.0);
  c += ST_KEYC * 0.40 * k * k;
  c += ST_FILLC * 0.15 * max(dot(n, ST_FILL) * 0.6 + 0.4, 0.0);
  c += vec3(0.80, 0.90, 1.0) * 0.08 * max(dot(n, ST_RIM), 0.0);
  return c;
}
float stD(float ndh, float a) { float a2 = a * a; float d = ndh * ndh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
float stVis(float ndl, float ndv, float a) { float k = a * 0.5; return 0.25 / ((ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k)); }
vec3 stFresnel(vec3 f0, float c) { return f0 + (1.0 - f0) * pow(1.0 - c, 5.0); }
// split-sum stand-in (Karis): how much of the room a rough surface of reflectance f0 returns
vec3 stEnvBRDF(vec3 f0, float rough, float ndv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * ndv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
// GGX specular of the point light plus the room's reflection
vec3 stSpecular(vec3 N, vec3 V, vec3 L, vec3 f0, float rough, float envAmt) {
  float ndv = max(dot(N, V), 1e-3), ndl = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float a = max(rough * rough, 0.003);
  vec3 spec = stD(max(dot(N, H), 0.0), a) * stVis(ndl, ndv, a) * stFresnel(f0, max(dot(V, H), 0.0)) * ndl;
  vec3 env = stEnv(reflect(-V, N), rough) * stEnvBRDF(f0, rough, ndv);
  return min(spec, vec3(5.0)) * uLightColor + env * envAmt;
}
// mean curvature from screen derivatives, in 1/world units: + convex, - concave
float stCurv(vec3 N) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  return (dot(dFdx(N), dpx) + dot(dFdy(N), dpy)) / (dot(dpx, dpx) + dot(dpy, dpy) + 1e-9);
}
// tilt N by the slope of a height h (world units)
vec3 stBump(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= min(1.0, 0.8 * abs(det) / max(length(g), 1e-9));
  return normalize(abs(det) * N - g);
}
// filmic shoulder (ACES fit): keeps hot reflections from clipping
vec3 stTone(vec3 c) { return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
// ---------- end of kit ----------

// nearest hammer blow: xyz = from its centre to x, w = a random number for the blow
vec4 hammerCell(vec3 x) {
  vec3 b = floor(x - 0.5);
  vec4 best = vec4(0.0, 0.0, 0.0, 0.0);
  float md = 9.0;
  for (int k = 0; k <= 1; k++)
  for (int j = 0; j <= 1; j++)
  for (int i = 0; i <= 1; i++) {
    vec3 g = b + vec3(float(i), float(j), float(k));
    vec3 h = hash33(g);
    vec3 r = x - (g + 0.28 + 0.44 * h);
    float d = dot(r, r);
    if (d < md) { md = d; best = vec4(r, h.x + h.y * 0.37); }
  }
  return best;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 No = normalize(vObjNormal);
  if (!gl_FrontFacing) No = -No;
  float curv = stCurv(s.N);
  float cav = clamp(-curv * 0.3, 0.0, 1.0);

  // planishing: every blow leaves a shallow dished facet with its own slight tilt
  vec4 hc = hammerCell(p * uFacets);
  float hd = length(hc.xyz);
  vec3 tilt = hc.xyz - No * dot(hc.xyz, No);
  vec3 rnd = hash33(vec3(hc.w * 91.0, hc.w * 37.0, 5.0)) - 0.5;
  vec3 Nf = normalize(No + (tilt * 0.55 + rnd * 0.1) * uHammer);
  vec3 N = normalize(mat3(modelMatrix) * Nf);
  float n1 = fbm(p * 1.6 + 2.3);
  float n2 = vnoise(p * 38.0 + 1.0);
  N = stBump(N, n2 * 0.0015);

  // rain runs: thin lines along object-space gravity, barely wandering
  float side = smoothstep(0.05, 0.6, 1.0 - abs(No.y));
  float run = vnoise(vec3(p.x * 11.0, p.y * 0.2, p.z * 11.0) + n1 * 0.7 + 3.0) * 0.55
            + vnoise(vec3(p.x * 27.0, p.y * 0.45, p.z * 27.0) + n1 * 0.5 + 6.0) * 0.45;
  float streak = (smoothstep(0.28, 0.8, run) - 0.45) * side * uStreaks;
  float n3 = vnoise(p * 8.0 + 4.0);

  // how far along each spot is: 0 fresh metal, 0.5 brown oxide, 1 green patina
  float hm = min(uHammer * 2.0, 1.0);
  float w = 0.47 + (n1 - 0.47) * 0.9 + (n3 - 0.5) * 0.22 + streak * 1.05 + No.y * 0.07
          + ((hd - 0.35) * 0.2 + (hc.w - 0.6) * 0.1) * hm + cav * 0.5 + (uWeather - 0.5) * 0.9;
  float fresh = 1.0 - smoothstep(0.24, 0.52, w + (n2 - 0.5) * 0.08);
  float green = smoothstep(0.40, 0.95, w + (n2 - 0.5) * 0.16);    // a thin bloom first
  float thick = smoothstep(0.62, 0.92, w + (n3 - 0.5) * 0.2);     // then a crust, mostly in the runs

  // the crust is rough: it has its own tooth, and it hides the facets' shine
  N = stBump(N, (n2 * 0.004 + n3 * 0.006) * green);

  vec3 oxide = uOxide * (0.75 + 0.9 * smoothstep(0.62, 0.3, w)) + 0.02;   // oxide starts as a red-brown tarnish
  vec3 f0 = mix(oxide, uCopper, fresh * fresh);
  float rough = mix(uRough + 0.2, uRough * 0.75, fresh) + 0.06 * n2;
  vec3 metal = stSpecular(N, s.V, s.L, f0, rough, uEnv);
  vec3 dl = stIrr(N) * uEnv + uLightColor * max(dot(N, s.L), 0.0) * 0.8;
  metal += uOxide * dl * 0.45 * (1.0 - fresh);

  // chalky and matte: no highlight at all, paler and bluer where it is thick, mottled like dried salt
  vec3 pcol = mix(uPatina * vec3(0.66, 0.74, 0.66), uPatina * vec3(0.97, 1.03, 1.08), thick);
  pcol *= 0.78 + 0.3 * n2 + 0.14 * n3;
  vec3 crust = pcol * dl * (1.0 + 0.15 * pow(1.0 - s.ndv, 2.0));
  // thin patina is translucent over the brown; only the thick crust covers
  float cover = green * (0.42 + 0.58 * thick) * (0.82 + 0.18 * smoothstep(0.3, 0.6, n2));
  vec3 col = mix(metal, crust, cover);
  col *= 1.0 - 0.4 * cav;
  // soot settles in the seams between blows
  col *= 1.0 - 0.22 * smoothstep(0.38, 0.62, hd) * hm;

  col = stTone(col * 1.15);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
