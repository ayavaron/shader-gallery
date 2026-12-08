// Shared GLSL for every gallery shader.
// Each shader file builds its fragment shader as NPR_HEAD + NOISE (+ VORONOI) + its own code,
// so copying shaders/ (common.js, material.js and the shader you want) into another
// three.js project is all it takes to reuse one.

// World-space vertex shader used by every surface shader unless it brings its own.
export const NPR_VERTEX = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vObjPos;
varying vec3 vObjNormal;
varying vec2 vUv;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  // inverse-transpose so non-uniform scale keeps normals correct
  vWorldNormal = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
  vObjPos = position;
  vObjNormal = normal;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Uniforms every shader receives (see createSharedUniforms in material.js),
// the varyings above, and a small lighting setup.
export const NPR_HEAD = /* glsl */ `
uniform vec3 uLightPos;    // world-space point light
uniform vec3 uLightColor;
uniform float uTime;       // seconds
uniform vec2 uResolution;  // drawing-buffer pixels
uniform float uDpr;        // device pixel ratio, for screen-space patterns in CSS px

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vObjPos;
varying vec3 vObjNormal;
varying vec2 vUv;

struct NPR {
  vec3 N; vec3 V; vec3 L; vec3 H;
  float ndl;  // signed N.L, -1..1
  float ndv;  // 0..1
  float ndh;  // 0..1
};

NPR nprSetup() {
  NPR s;
  s.N = normalize(vWorldNormal);
  if (!gl_FrontFacing) s.N = -s.N;
  s.V = normalize(cameraPosition - vWorldPos);
  s.L = normalize(uLightPos - vWorldPos);
  s.H = normalize(s.L + s.V);
  s.ndl = dot(s.N, s.L);
  s.ndv = clamp(dot(s.N, s.V), 0.0, 1.0);
  s.ndh = max(dot(s.N, s.H), 0.0);
  return s;
}

vec2 screenPx() { return gl_FragCoord.xy / uDpr; }
vec3 srgbToLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

export const NOISE = /* glsl */ `
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
// value noise, 0..1
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), u.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), u.x), u.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), u.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), u.x), u.y), u.z);
}
// 4-octave fbm, roughly 0..0.94, mean ~0.47
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
`;

// 3D Voronoi with true distance to the cell border (two passes, 2 x 27 cells).
export const VORONOI = /* glsl */ `
float voronoiBorder(vec3 x, out vec3 cellId, out float f1) {
  vec3 n = floor(x), f = fract(x);
  vec3 mr = vec3(0.0), mg = vec3(0.0);
  float md = 8.0;
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 r = g + hash33(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  f1 = sqrt(md);
  cellId = n + mg;
  md = 8.0;
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = mg + vec3(float(i), float(j), float(k));
    vec3 r = g + hash33(n + g) - f;
    vec3 dr = r - mr;
    if (dot(dr, dr) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(dr)));
  }
  return md;
}
`;

// Inverted-hull outline: back faces pushed out along the normal by a constant pixel width.
export const OUTLINE_VERTEX = /* glsl */ `
uniform float uOutlineWidth; // CSS px
uniform vec2 uResolution;
uniform float uDpr;
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec3 nv = normalize(normalMatrix * normal);
  vec2 nc = (projectionMatrix * vec4(nv, 0.0)).xy;
  nc = normalize(nc + vec2(1e-6));
  clip.xy += nc * uOutlineWidth * uDpr * 2.0 / uResolution * clip.w;
  gl_Position = clip;
}
`;

export const OUTLINE_FRAGMENT = /* glsl */ `
uniform vec3 uOutlineColor;
void main() {
  gl_FragColor = vec4(uOutlineColor, 1.0);
  #include <colorspace_fragment>
}
`;

// ---------- cube maps (environment) ----------
// A cube-map shader defines `vec3 proceduralEnv(vec3 dir)` in its env code and samples through
// envLookup(dir). The environment comes from one of three sources (uEnvMapMode):
//   0 = the shader's own proceduralEnv
//   1 = an image (equirectangular panorama converted to a cube map, linear colour)
//   2 = feedback: a cube map the shader rebuilds every frame from the previous frame (see envmap.js)
// Include order in the surface fragment shader: NPR_HEAD + NOISE + ENV_HEAD + <env code> + ENV_LOOKUP + <surface code>
export const ENV_HEAD = /* glsl */ `
uniform samplerCube uEnvMap;
uniform float uEnvMapMode;
`;

export const ENV_LOOKUP = /* glsl */ `
vec3 envLookup(vec3 dir) {
  if (uEnvMapMode < 0.5) return proceduralEnv(dir);
  return texture(uEnvMap, dir).rgb;
}
// lod 0 = sharp, ~6 = very blurred (texture sources only; the procedural source ignores it)
vec3 envLookupLod(vec3 dir, float lod) {
  if (uEnvMapMode < 0.5) return proceduralEnv(dir);
  return textureLod(uEnvMap, dir, lod).rgb;
}
`;

// The feedback pass renders a cube map from the inside of a box, one direction per pixel.
// Fragment = ENV_FEEDBACK_HEAD + NOISE + <env code> + ENV_FEEDBACK_TAIL + <feedback code> + ENV_FEEDBACK_MAIN
export const ENV_FEEDBACK_HEAD = /* glsl */ `
uniform vec3 uLightPos;
uniform vec3 uLightColor;
uniform float uTime;
uniform float uDelta;       // seconds since the last feedback step
uniform samplerCube uEnvPrev;
uniform samplerCube uEnvImage;
uniform float uHasImage;
uniform float uSeed;        // 1 on the first frame: fill with the source instead of evolving
varying vec3 vDir;
`;

export const ENV_FEEDBACK_TAIL = /* glsl */ `
vec3 sourceEnv(vec3 d) { return uHasImage > 0.5 ? texture(uEnvImage, d).rgb : proceduralEnv(d); }
vec3 prevEnv(vec3 d) { return texture(uEnvPrev, d).rgb; }
vec3 prevEnvLod(vec3 d, float lod) { return textureLod(uEnvPrev, d, lod).rgb; }
`;

export const DEFAULT_ENV_FEEDBACK = /* glsl */ `
vec3 envFeedback(vec3 dir) { return mix(prevEnv(dir), sourceEnv(dir), 0.05); }
`;

export const ENV_FEEDBACK_MAIN = /* glsl */ `
void main() {
  vec3 d = normalize(vDir);
  gl_FragColor = vec4(uSeed > 0.5 ? sourceEnv(d) : envFeedback(d), 1.0);
}
`;
