import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'statue-marble',
  name: 'Statue Marble',
  family: 'Statuary',
  tagline: 'Carved statuary marble: light sinks in and glows through the thin parts, faint grey veins, sugar-crystal sparkle, grime in the hollows and rain-washed tops',
  concepts: ['wrapped subsurface diffuse with a warm terminator', 'back-light transmission through thin parts (curvature as thickness)', 'honed dielectric GGX sheen reflecting a soft-box gallery', 'view-dependent crystal sparkle', 'faint veins from warped-noise zero crossings', 'grime in curvature cavities, rain-washed upper surfaces'],
  perf: 'Moderate: one fbm + five value noises, one hash, one environment lookup.',
  background: '#1a1917',
  floor: { uStone: '#33312f', uVein: '#77787b', uVeins: 0.12, uGrime: 0.0, uTranslucency: 0.0, uSparkle: 0.25, uHone: 0.8 },
  params: {
    uStone: { type: 'color', value: '#f1ede6', label: 'Marble' },
    uVein: { type: 'color', value: '#8b9099', label: 'Vein' },
    uDirt: { type: 'color', value: '#8c7850', label: 'Grime' },
    uVeins: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Veining' },
    uTranslucency: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Translucency' },
    uSparkle: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Crystal sparkle' },
    uGrime: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Grime' },
    uHone: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Honed sheen' },
    uEnv: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gallery light' },
    uOutlineColor: { type: 'color', value: '#2a2825', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uStone;
uniform vec3 uVein;
uniform vec3 uDirt;
uniform float uVeins;
uniform float uTranslucency;
uniform float uSparkle;
uniform float uGrime;
uniform float uHone;
uniform float uEnv;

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

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 No = normalize(vObjNormal);
  if (!gl_FrontFacing) No = -No;
  float curv = stCurv(s.N);
  float cav = clamp(-curv * 0.3, 0.0, 1.0);
  float thin = clamp(curv * 0.2, 0.0, 1.0);     // tightly curved = thin = lets light through

  float n1 = fbm(p * 1.8 + 3.3);
  float n2 = vnoise(p * 26.0 + 2.0);
  // the chisel and rasp leave the faintest tooth
  vec3 N = stBump(s.N, n2 * 0.0012 + n1 * 0.004);

  // veins: soft grey threads along the zero set of a warped, stretched noise, plus cloudy banding
  vec3 q = p * 1.3 + vec3(1.5, 1.1, -1.3) * n1;
  float vn = vnoise(vec3(q.x * 0.6 + q.y * 0.8, q.y * 0.5 - q.x * 0.3, q.z * 1.6) * 1.7 + 4.0) - 0.5;
  float vd = abs(vn) / max(fwidth(vn) * 6.0, 0.03);
  float vein = (exp(-vd * 2.2) * 0.75 + exp(-abs(vn) * 9.0) * 0.3) * (0.3 + 0.7 * smoothstep(0.35, 0.6, n1));
  vec3 alb = mix(uStone, uVein, clamp(vein * uVeins, 0.0, 0.85));
  alb *= 0.96 + 0.08 * n1;

  // grime: yellow-grey in hollows and on sheltered undersides, washed off wherever rain lands
  float washed = smoothstep(-0.1, 0.75, No.y);
  float side = smoothstep(0.05, 0.6, 1.0 - abs(No.y));
  float run = vnoise(vec3(p.x * 9.0, p.y * 0.6, p.z * 9.0) + n1 * 1.4 + 3.0) * 0.6 + vnoise(vec3(p.x * 23.0, p.y * 1.1, p.z * 23.0) + 6.0) * 0.4;
  float gr = (0.62 - n1) * 1.3 + cav * 0.8 + (1.0 - washed) * 0.45 + smoothstep(0.4, 0.9, run) * side * 0.3 - thin * 0.15;
  float grime = smoothstep(0.35, 1.0, gr + (uGrime - 0.5) * 0.9) * (1.0 - 0.8 * washed * washed) * step(0.001, uGrime);
  alb = mix(alb, alb * mix(vec3(1.0), uDirt * 1.7, 0.7), grime * 0.7);

  // light sinks into the stone: wrap the terminator, red travelling furthest
  vec3 wr = uTranslucency * vec3(0.50, 0.34, 0.24);
  float ndl = dot(N, s.L);
  vec3 wrap = clamp((ndl + wr) / (1.0 + wr), 0.0, 1.0);
  vec3 dl = stIrr(N) * uEnv + uLightColor * wrap * 0.78;
  // and comes out the far side of thin parts, warm, strongest looking toward the light
  float vl = clamp(dot(s.V, -s.L), 0.0, 1.0);
  float through = (0.55 + 0.45 * thin) * (0.35 + 0.65 * vl * vl) * clamp(0.6 - ndl, 0.0, 1.0);
  through += pow(1.0 - s.ndv, 2.5) * vl * 0.5;
  vec3 col = alb * dl + alb * alb * vec3(1.0, 0.70, 0.46) * through * uTranslucency * 0.85 * uLightColor * (1.0 - 0.6 * grime);
  // room light also softens: a little of the opposite side leaks around
  col += alb * stIrr(-N) * 0.25 * uTranslucency * uEnv;

  // honed surface sheen
  col += stSpecular(N, s.V, s.L, vec3(0.045), mix(0.62, 0.2, uHone), uEnv) * (0.35 + 0.65 * uHone) * (1.0 - 0.6 * grime);

  // sugar crystals: tiny calcite faces flash as the view or the light moves
  vec3 cp = p * 170.0;
  vec3 ch = hash33(floor(cp));
  vec3 cn = normalize(ch - 0.5 + N * 0.35);
  vec3 H = normalize(s.L + s.V);
  float fade = 1.0 / (1.0 + 4.0 * dot(fwidth(cp), fwidth(cp)));
  float tw = 0.9 + 0.1 * sin(uTime * 0.6 + ch.x * 40.0);
  float glint = pow(max(dot(cn, H), 0.0), 90.0) + 0.35 * pow(max(dot(cn, normalize(ST_KEY + s.V)), 0.0), 90.0);
  col += vec3(1.0, 0.98, 0.94) * glint * tw * fade * uSparkle * 1.6 * max(ndl + 0.3, 0.0) * (1.0 - grime);

  col *= 1.0 - 0.35 * cav;
  col = stTone(col * 1.05);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
