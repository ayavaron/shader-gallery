import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'statue-gold',
  name: 'Statue Gilding',
  family: 'Statuary',
  tagline: 'A gilded statue: mirror-bright leaf laid in overlapping squares, rubbed through to red bole on the high points, dirt dulled into the hollows',
  concepts: ['GGX gold with coloured Fresnel reflectance', 'procedural soft-box gallery reflection', 'leaf sheets with per-sheet tilt and tone, seams of constant width from screen derivatives', 'double-leaf overlap strips', 'rub-through to matte red bole on curvature high points', 'dirt in curvature cavities and along seams'],
  perf: 'Moderate: one fbm + four value noises, two hashes, one environment lookup.',
  background: '#14100b',
  floor: { uGold: '#4a4238', uBole: '#2a1a14', uDirt: '#0d0a07', uLeaf: 1.2, uSeams: 0.25, uRub: 0.0, uDirty: 0.3, uWrinkle: 0.0, uRough: 0.42 },
  params: {
    uGold: { type: 'color', value: '#ffdc8e', label: 'Gold' },
    uBole: { type: 'color', value: '#7e2a1b', label: 'Red bole' },
    uDirt: { type: 'color', value: '#2b1d10', label: 'Dirt' },
    uLeaf: { type: 'float', value: 4.2, min: 1, max: 10, step: 0.1, label: 'Leaves per unit' },
    uSeams: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Leaf seams' },
    uRub: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Rub-through' },
    uDirty: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Dirt' },
    uWrinkle: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Leaf wrinkle' },
    uRough: { type: 'float', value: 0.16, min: 0.04, max: 0.6, step: 0.01, label: 'Roughness' },
    uEnv: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gallery light' },
    uOutlineColor: { type: 'color', value: '#0c0906', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uGold;
uniform vec3 uBole;
uniform vec3 uDirt;
uniform float uLeaf;
uniform float uSeams;
uniform float uRub;
uniform float uDirty;
uniform float uWrinkle;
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

const mat3 LEAF_ROT = mat3(0.80, 0.52, -0.30, -0.36, 0.82, 0.45, 0.48, -0.25, 0.84);

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 No = normalize(vObjNormal);
  if (!gl_FrontFacing) No = -No;
  float curv = stCurv(s.N);
  float cav = clamp(-curv * 0.3, 0.0, 1.0);
  float cvx = clamp(curv * 0.22, 0.0, 1.0);
  float px = length(fwidth(p)) * 0.577 + 1e-6;

  float n1 = fbm(p * 2.0 + 7.3);
  float n2 = vnoise(p * 36.0 + 2.0);
  float n3 = vnoise(p * 11.0 + 5.0);

  // leaves: the surface cuts a tilted grid into squarish sheets. Distances are measured on the surface.
  vec3 q = LEAF_ROT * p * uLeaf + (n1 - 0.47) * 0.25;
  vec3 f = fract(q);
  vec3 gr = max(fwidth(q) / px, 0.35 * uLeaf);          // how fast each grid coordinate changes across the surface
  vec3 ds = min(f, 1.0 - f) / gr;                        // object units to each family of seams
  float seamD = min(ds.x, min(ds.y, ds.z));
  float seam = (1.0 - smoothstep(0.0012, 0.0012 + px * 1.3, seamD)) * uSeams;
  vec3 os = f / gr;                                      // each sheet overlaps its neighbour on one side
  float ow = 0.022 + 0.012 * n3;
  vec3 ov3 = 1.0 - smoothstep(ow - px, ow + px, os);
  float overlap = max(ov3.x, max(ov3.y, ov3.z)) * uSeams;
  vec3 sheet = hash33(floor(q) + 0.5);

  // every sheet sits a hair off true and is wrinkled where it was tamped down
  vec3 Nt = normalize(No + (sheet - 0.5) * 0.035 * uWrinkle);
  vec3 N = normalize(mat3(modelMatrix) * Nt);
  float wr = n3 * 0.0035 + n2 * 0.0006 + n1 * 0.006;
  N = stBump(N, wr * uWrinkle);

  // rub-through: years of dusting wear the leaf off proud parts, the red clay shows
  float touch = vnoise(p * 1.3 + 2.0);
  float rz = touch * 0.6 + cvx * 0.22 + (n1 - 0.47) * 0.6 - overlap * 0.12 + (uRub - 0.5) * 0.7;
  float rub = smoothstep(0.50, 0.74, rz + (n2 - 0.5) * 0.22) * step(0.001, uRub);
  float thinLeaf = smoothstep(0.35, 0.6, rz) * (1.0 - overlap);   // worn thin first: the bole warms the gold

  // dirt: hollows, a film in sheltered zones, a line along every seam
  float dz = (0.6 - n1) * 1.5 + cav * 1.2 + (0.5 - 0.5 * No.y) * 0.15 - cvx * 0.3 + (uDirty - 0.5) * 0.9 + 0.25;
  float dirt = clamp(smoothstep(0.35, 1.0, dz) * 0.8 + seam * 0.55, 0.0, 1.0) * step(0.001, uDirty + uSeams);

  vec3 gold = uGold * (0.94 + 0.12 * sheet.x) * mix(vec3(1.0), vec3(1.0, 0.86, 0.74), thinLeaf * 0.5);
  gold = mix(gold, gold * vec3(1.03, 1.0, 0.9), overlap);
  float rough = uRough * (0.8 + 0.5 * sheet.y) * (1.0 - 0.25 * overlap) + 0.3 * dirt;
  vec3 f0 = mix(gold, vec3(0.04), rub);
  rough = mix(rough, 0.38, rub);
  vec3 col = stSpecular(N, s.V, s.L, f0, rough, uEnv);
  vec3 dl = stIrr(N) * uEnv + uLightColor * max(dot(N, s.L), 0.0) * 0.8;
  col += uBole * (0.85 + 0.3 * n2) * dl * rub;
  // dirt is a matte brown film over the metal
  col = mix(col, uDirt * dl * 1.2, dirt * 0.72);
  col *= 1.0 - 0.4 * cav;

  col = stTone(col * 1.12);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
