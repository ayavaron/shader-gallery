import { NPR_HEAD, NOISE } from './common.js';

export default {
id: 'float-glass',
  name: 'Float Glass',
  family: 'Heightened materials',
  tagline: 'Thick clean float glass: a crisp inverted world inside, green deepening where the path runs long at the edges, sharp window reflections',
  concepts: ['local-sphere thick-glass refraction (in and out)', 'Beer-law tint by path length', 'grazing-path edge thickening', 'internal reflection off the far wall', 'Fresnel mirror of a studio', 'refracted light glint'],
  perf: 'Light: three studio lookups, no marching.',
  background: '#3a444b',
  floor: { uScale: 3.0, uDensity: 0.35, uDepth: 0.8, uReflect: 0.8 },
  params: {
    uTint: { type: 'color', value: '#8fd1b0', label: 'Edge tint' },
    uDensity: { type: 'float', value: 0.5, min: 0, max: 3, step: 0.01, label: 'Tint density' },
    uScale: { type: 'float', value: 0.8, min: 0.2, max: 4, step: 0.01, label: 'Thickness scale' },
    uDepth: { type: 'float', value: 1.4, min: 0.3, max: 3, step: 0.01, label: 'Depth exaggeration' },
    uIor: { type: 'float', value: 1.52, min: 1.1, max: 2.0, step: 0.01, label: 'Refractive index' },
    uReflect: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Reflection' },
    uOutlineColor: { type: 'color', value: '#1d3a30', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uTint;
uniform float uDensity;
uniform float uScale;
uniform float uDepth;
uniform float uIor;
uniform float uReflect;

const vec3 ST_TOP = vec3(0.20, 0.25, 0.31);
const vec3 ST_HOR = vec3(0.50, 0.55, 0.58);
const vec3 ST_WIN = vec3(1.05, 1.06, 1.02);
const vec3 ST_BOX = vec3(1.25, 1.22, 1.15);
const vec3 ST_GA = vec3(0.15, 0.16, 0.17);
const vec3 ST_GB = vec3(0.32, 0.33, 0.33);

uniform mat4 modelMatrix; // three.js sets this for every program

// Object-space frame: the relief is mapped on vObjPos, so view and light go to object space too
// (exact for rotation and uniform scale).
struct OS { vec3 P; vec3 N; vec3 V; vec3 L; vec3 Nw; vec3 Vw; vec3 Lw; };
OS osSetup() {
  OS o;
  mat3 mi = transpose(mat3(modelMatrix));
  o.Nw = normalize(vWorldNormal);
  o.N = normalize(vObjNormal);
  if (!gl_FrontFacing) { o.N = -o.N; o.Nw = -o.Nw; }
  o.Vw = normalize(cameraPosition - vWorldPos);
  o.Lw = normalize(uLightPos - vWorldPos);
  o.V = normalize(mi * o.Vw);
  o.L = normalize(mi * o.Lw);
  o.P = vObjPos;
  return o;
}
vec3 objToWorld(vec3 d) { return normalize(mat3(modelMatrix) * d); }
vec3 worldToObj(vec3 d) { return normalize(transpose(mat3(modelMatrix)) * d); }
float schlick(float ndv, float f0) { return f0 + (1.0 - f0) * pow(1.0 - clamp(ndv, 0.0, 1.0), 5.0); }

// Studio surroundings in world space: sky gradient, a ring of tall mullioned windows on the
// horizon, an overhead softbox and a tiled ground below. blur widens every edge (0 = sharp).
vec3 studio(vec3 ro, vec3 d, float blur) {
  float b = 0.004 + blur;
  vec3 col = mix(ST_HOR, ST_TOP, smoothstep(0.0, 0.8, d.y));
  float az = atan(d.z, d.x) * 1.9099 + 0.25;  // 12 bays
  float fa = abs(fract(az) - 0.5);
  float wa = b * 1.9099 / max(length(d.xz), 0.1);
  float pa = 1.0 - smoothstep(0.36 - wa, 0.36 + wa, fa);
  float pv = smoothstep(0.03 - b, 0.03 + b, d.y) * (1.0 - smoothstep(0.42 - b, 0.42 + b, d.y));
  float tr = 1.0 - smoothstep(0.012 - b, 0.012 + b, abs(d.y - 0.24));
  float win = pa * pv * (1.0 - tr);
  col = mix(col, ST_WIN * (0.8 + 0.35 * smoothstep(0.03, 0.42, d.y)), win);
  if (d.y > 0.05) {
    float t = (6.0 - ro.y) / d.y;
    vec2 g = ro.xz + d.xz * t;
    vec2 q = abs(g - vec2(-0.5, 0.3)) - vec2(2.6, 1.3);
    float w = b * t + 0.02;
    col = mix(col, ST_BOX, 1.0 - smoothstep(-w, w, max(q.x, q.y)));
  }
  if (d.y < 0.0) {
    float t = (-0.6 - ro.y) / min(d.y, -1e-3);
    vec2 g = ro.xz + d.xz * t;
    float w = b * t * 3.0 + 0.02;
    float cx = smoothstep(-w, w, sin(g.x * 2.2));
    float cz = smoothstep(-w, w, sin(g.y * 2.2));
    vec3 gc = mix(ST_GA, ST_GB, cx * cz + (1.0 - cx) * (1.0 - cz));
    vec2 lp = g - uLightPos.xz;
    gc *= 0.6 + 0.8 * exp(-dot(lp, lp) * 0.05);
    col = mix(ST_HOR * 0.8, gc, exp(-t * 0.04) * smoothstep(0.0, -0.08, d.y));
  }
  return col;
}
vec3 studioAmb(vec3 n) {
  return mix(mix(ST_GA, ST_GB, 0.5) * 0.8, mix(ST_HOR, ST_TOP, 0.4) * 1.1, n.y * 0.5 + 0.5);
}

// Thick glass: refract in, cross a local sphere of radius R (world units) under the surface,
// refract out on the far side. Total internal reflection falls back to a mirror bounce.
struct GlassRay { vec3 r1; vec3 e; vec3 eN; vec3 d; float path; };
GlassRay glassThrough(vec3 P, vec3 N, vec3 I, float eta, float R) {
  GlassRay g;
  g.r1 = refract(I, N, 1.0 / eta);
  float t1 = 2.0 * R * max(-dot(g.r1, N), 0.05);
  vec3 c = P - N * R;
  g.e = P + g.r1 * t1;
  g.eN = normalize(g.e - c);
  g.d = refract(g.r1, -g.eN, eta);
  if (dot(g.d, g.d) < 1e-4) g.d = reflect(g.r1, -g.eN);
  g.path = t1;
  return g;
}

void main() {
  OS o = osSetup();
  vec3 N = o.Nw, V = o.Vw, L = o.Lw, I = -V;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float eta = 1.0 + (uIor - 1.0) * (0.6 + 0.4 * uDepth);
  GlassRay g = glassThrough(vWorldPos, N, I, eta, uScale);

  // grazing rays skim along inside the skin before they escape: the long green path of a pane edge
  float rim = pow(1.0 - ndv, 1.6);
  float path = (g.path + rim * uScale * 3.5) * uDepth;
  vec3 absorb = -log(clamp(uTint, 0.02, 1.0)) * uDensity;
  vec3 through = studio(g.e, g.d, 0.0) * exp(-absorb * path);

  // internal reflection: part of the light bounces off the far wall and leaves through the near side
  vec3 rb = reflect(g.r1, -g.eN);
  float t2 = 2.0 * uScale * max(-dot(rb, g.eN), 0.05);
  vec3 e2 = g.e + rb * t2;
  vec3 n2 = normalize(e2 - (vWorldPos - N * uScale));
  vec3 r3 = refract(rb, -n2, eta);
  if (dot(r3, r3) < 1e-4) r3 = reflect(rb, -n2);
  vec3 inner = studio(e2, r3, 0.01) * exp(-absorb * (path + t2 * uDepth));
  float wi = mix(0.06, 0.55, rim);

  // back face: a faint green line where the far wall is seen edge-on
  float farEdge = pow(1.0 - abs(dot(g.r1, g.eN)), 6.0);
  vec3 col = mix(through, inner, wi);
  col *= 1.0 - 0.35 * farEdge;

  float F = schlick(ndv, 0.045) * uReflect;
  vec3 refl = studio(vWorldPos, reflect(I, N), 0.0);
  col = col * (1.0 - F) + refl * F;

  vec3 Hh = normalize(L + V);
  col += uLightColor * (pow(max(dot(N, Hh), 0.0), 900.0) * 2.2 + pow(max(dot(N, Hh), 0.0), 120.0) * 0.12);
  vec3 toL = normalize(uLightPos - g.e);
  col += uLightColor * pow(max(dot(g.d, toL), 0.0), 220.0) * 1.4 * exp(-absorb * path);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
