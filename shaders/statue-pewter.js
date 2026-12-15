import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'statue-pewter',
  name: 'Statue Pewter',
  family: 'Statuary',
  tagline: 'A pewter figure: soft blue-grey metal with a hazy glow, soft grey oxide in the hollows and a faint satin where it has been rubbed',
  concepts: ['GGX metal with a second wide haze lobe', 'procedural soft-box gallery reflection', 'dark oxide from curvature cavities and casting pits', 'satin rubbed high points with fine directional scratches', 'derivative bump of a fine casting skin', 'drip tarnish along gravity'],
  perf: 'Moderate: one fbm + four value noises, two environment lookups.',
  background: '#111316',
  floor: { uPewter: '#3c3f45', uOxide: '#14161a', uTarnish: 0.0, uSatin: 0.1, uCasting: 0.0, uStreaks: 0.0 },
  params: {
    uPewter: { type: 'color', value: '#8691a5', label: 'Pewter' },
    uOxide: { type: 'color', value: '#3b4049', label: 'Oxide' },
    uTarnish: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Tarnish' },
    uStreaks: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Drip tarnish' },
    uSatin: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Rubbed satin' },
    uHaze: { type: 'float', value: 0.65, min: 0, max: 1, step: 0.01, label: 'Haze' },
    uCasting: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Casting texture' },
    uRough: { type: 'float', value: 0.66, min: 0.15, max: 0.8, step: 0.01, label: 'Roughness' },
    uEnv: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Gallery light' },
    uOutlineColor: { type: 'color', value: '#08090b', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPewter;
uniform vec3 uOxide;
uniform float uTarnish;
uniform float uStreaks;
uniform float uSatin;
uniform float uHaze;
uniform float uCasting;
uniform float uRough;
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
  float cvx = clamp(curv * 0.22, 0.0, 1.0);

  // fine sand-cast skin with a scatter of pinholes
  float n1 = fbm(p * 2.4 + 5.1);
  float n2 = vnoise(p * 44.0 + 3.0);
  float n3 = vnoise(p * 95.0 + 1.0);
  float pit = smoothstep(0.25, 0.15, n2 * 0.65 + n3 * 0.35);
  // rubbing: broad zones on the proud parts, scratched finely along the stroke of a cloth
  float touch = vnoise(p * 1.2 + 6.0);
  float rub = smoothstep(0.42, 0.8, touch * 0.7 + cvx * 0.55 + (n1 - 0.47) * 0.3 + (uSatin - 0.5) * 0.7) * step(0.001, uSatin);
  vec3 sd = normalize(vec3(0.8, 0.25, 0.55));
  vec3 sp = p - sd * dot(p, sd) * 0.96;       // squash along the stroke: long thin scratches
  float fade = 1.0 / (1.0 + 30.0 * length(fwidth(p * 110.0)));
  float scr = (vnoise(sp * 110.0 + n1 * 3.0) - 0.5) * fade;
  float hgt = (n2 * 0.0020 + n3 * 0.0010 - pit * 0.0008) * uCasting * (1.0 - 0.6 * rub) + n1 * 0.006 * uCasting + scr * 0.0012 * rub;
  vec3 N = stBump(s.N, hgt);

  // oxide: sunk in hollows and pinholes, and trailing down under them
  float side = smoothstep(0.05, 0.6, 1.0 - abs(No.y));
  float run = vnoise(vec3(p.x * 9.0, p.y * 0.5, p.z * 9.0) + n1 * 1.2 + 3.0);
  float ox = (0.6 - n1) * 2.4 + cav * 1.1 + pit * 0.08 * min(uCasting * 2.0, 1.0) + smoothstep(0.5, 0.8, run) * side * uStreaks * 0.5
           + (0.5 - 0.5 * No.y) * 0.12 - cvx * 0.25 + (uTarnish - 0.5) * 0.8 + 0.2;
  float dark = smoothstep(0.15, 1.0, ox) * 0.95 * (1.0 - 0.6 * rub) * smoothstep(0.0, 0.15, uTarnish);

  vec3 f0 = mix(uPewter * (1.0 + 0.1 * rub), uOxide + 0.02, dark);
  float rough = min(mix(uRough, uRough * 0.86, rub) + 0.15 * dark, 1.0);
  vec3 col = stSpecular(N, s.V, s.L, f0, rough, uEnv) * (1.0 - 0.4 * uHaze);
  // haze: the soft, slightly milky bloom of tin, a second very wide lobe
  col += stEnv(reflect(-s.V, N), min(rough + 0.45, 1.0)) * stEnvBRDF(f0, 0.9, s.ndv) * uEnv * uHaze * 0.9;
  vec3 dl = stIrr(N) * uEnv + uLightColor * max(dot(N, s.L), 0.0) * 0.8;
  col += f0 * dl * 0.42 * uHaze;
  col += uOxide * dl * 0.5 * dark;
  col *= 1.0 - 0.3 * cav;

  col = stTone(col * 1.3 + 0.004);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
