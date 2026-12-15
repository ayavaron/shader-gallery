import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'statue-plaster',
  name: 'Statue Plaster',
  family: 'Statuary',
  tagline: 'A clean, finished plaster cast: chalky matte white with a fine grain, a soft terminator, a few air-bubble pinholes and a little dust on the upward faces',
  concepts: ['chalky flattened diffuse with soft-box gallery light', 'wrapped soft terminator with a faint warm bleed', 'fine grain as derivative bump', 'air-bubble pinholes from a sparse jittered cell scatter', 'dust settling on upward faces', 'soft darkening in curvature cavities'],
  perf: 'Moderate: one fbm + two value noises, two hashes, one environment lookup.',
  background: '#2a2824',
  floor: { uPlaster: '#57524a', uDust: '#3f3a33', uPinholes: 0.0, uDusty: 0.25, uGrain: 0.3, uSoft: 0.0 },
  params: {
    uPlaster: { type: 'color', value: '#e8e6df', label: 'Plaster' },
    uDust: { type: 'color', value: '#8a8478', label: 'Dust' },
    uGrain: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Grain' },
    uPinholes: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Air-bubble pinholes' },
    uSoft: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Terminator softness' },
    uDusty: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Dust' },
    uHollows: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Hollow darkening' },
    uEnv: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gallery light' },
    uOutlineColor: { type: 'color', value: '#3a362f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPlaster;
uniform vec3 uDust;
uniform float uGrain;
uniform float uPinholes;
uniform float uSoft;
uniform float uDusty;
uniform float uHollows;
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

  float n1 = fbm(p * 2.2 + 6.1);
  float n2 = vnoise(p * 55.0 + 2.0);
  float n3 = vnoise(p * 13.0 + 9.0);

  // air bubbles caught against the mould: a sparse scatter of tiny round pits, in loose drifts
  vec3 bq = p * 24.0;
  vec3 bc = floor(bq);
  vec3 bh = hash33(bc);
  float br = length(fract(bq) - 0.3 - 0.4 * bh) / 24.0;                 // object units from the bubble's centre
  float rad = 0.0025 + 0.0035 * bh.x;
  float drift = 0.35 + 0.65 * smoothstep(0.35, 0.6, n3);
  float has = step(hash13(bc + 7.0), 0.16 * uPinholes * drift);
  float px = length(fwidth(p)) * 0.577 + 1e-6;
  float hole = (1.0 - smoothstep(rad - px, rad + px, br)) * has * clamp(rad / px, 0.0, 1.0);

  // fine chalky tooth, and the faintest unevenness of a hand-finished cast
  float hgt = (n2 * 0.0010 + n1 * 0.003) * uGrain - (1.0 - smoothstep(rad * 0.4, rad * 1.3, br)) * has * 0.002;
  vec3 N = stBump(s.N, hgt);

  vec3 alb = uPlaster * (0.95 + 0.07 * n1) * (0.975 + 0.05 * n2 * uGrain);
  alb *= 1.0 - 0.5 * hole;

  // dust: a thin grey veil on whatever faces up
  float dust = smoothstep(0.2, 0.95, No.y + (n1 - 0.47) * 0.5) * (0.6 + 0.4 * n3);
  dust = clamp(dust * uDusty * 1.2, 0.0, 0.85);
  alb = mix(alb, uDust * (0.92 + 0.16 * n2), dust);

  // chalk: light falls off softly, wraps a little past the terminator and the edges do not darken
  float ndl = dot(N, s.L);
  vec3 wr = uSoft * vec3(0.28, 0.25, 0.23);
  vec3 lam = clamp((ndl + wr) / (1.0 + wr), 0.0, 1.0);
  lam = mix(lam, sqrt(lam), 0.35) * (1.0 + 0.2 * pow(1.0 - s.ndv, 2.0));
  vec3 col = alb * (stIrr(N) * uEnv * 1.1 + uLightColor * lam * 0.78);
  col += alb * stIrr(-N) * 0.12 * uSoft * uEnv;
  col += stSpecular(N, s.V, s.L, vec3(0.03), 0.72, uEnv) * 0.4 * (1.0 - dust);
  col *= 1.0 - 0.6 * uHollows * cav;

  col = stTone(col * 1.02);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
