import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'stratified-dye',
  name: 'Stratified Dye',
  family: 'Dye in water',
  tagline: 'Still water holding dye in flat sheets at six depths: pale straw near the surface, rose in the middle, deep violet-blue at the bottom, sliding past each other and wobbling with the ripples',
  concepts: ['six horizontal dye sheets at increasing depth (strong view-ray parallax)', 'colour and strength by depth: pale shallow, saturated deep', 'Beer-law stacking of the sheets', 'refraction wobble that grows with depth', 'layers sliding in different directions', 'rippled water skin: bent highlight, glass edge'],
  perf: 'Light to moderate: 6 value-noise taps per pixel (one per sheet) and a few sines.',
  background: '#1c232b',
  floor: { uScale: 0.5, uStrength: 0.75 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Slide speed' },
    uWobble: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Refraction wobble' },
    uStrength: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Dye strength' },
    uShallow: { type: 'color', value: '#ffd67a', label: 'Shallow dye' },
    uMid: { type: 'color', value: '#ff4f8f', label: 'Middle dye' },
    uDeep: { type: 'color', value: '#2a25c8', label: 'Deep dye' },
    uOutlineColor: { type: 'color', value: '#0c1220', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uWobble;
uniform float uStrength;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
const vec3 uWater = vec3(0.80, 0.89, 0.88);   // clear water, very faintly green
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  float ndv = max(dot(Ng, V), 0.0);
  float t = uTime * uSpeed;

  // the object's own space, kept upright so the sheets lie level in world space
  vec3 p = (vWorldPos - modelMatrix[3].xyz) * uScale * 2.0 + vec3(0.3, 0.8, 0.6);

  // ripples on the water's skin: they bend the normal, and so the view into the depths
  vec3 rip = vec3(sin(p.x * 3.1 + p.y * 1.3 + t * 1.3) + sin(p.z * 2.3 - p.y * 1.7 - t * 0.9),
                  sin(p.y * 2.7 + p.x * 1.1 - t * 1.1) + sin(p.z * 1.9 + t * 0.8),
                  sin(p.z * 2.9 - p.x * 1.5 + t * 1.0) + sin(p.x * 1.7 + p.y * 2.1 + t * 0.7)) * 0.5;
  rip -= Ng * dot(rip, Ng);
  vec3 N = normalize(Ng + rip * 0.07 * uWobble);
  vec3 rd = refract(-V, Ng, 0.75);
  float D = 1.25 * uDepth;
  vec3 sv = rd * (D / max(dot(rd, -Ng), 0.3));

  vec3 tau = vec3(0.0);
  const int LAYERS = 6;
  for (int i = 0; i < LAYERS; i++) {
    float fi = (float(i) + 0.5) / float(LAYERS);
    vec3 x = p + sv * fi + rip * (0.22 * uWobble * fi * D);
    // each sheet slides its own way, deeper ones slower
    float dir = float(i) * 2.4;
    x.xz += vec2(cos(dir), sin(dir)) * t * 0.11 * (1.3 - fi);
    // flat sheets: broad across, thin in height, with a slow internal wave
    x.y += 0.10 * sin(x.x * 1.3 + x.z * 0.9 + t * 0.35 + float(i));
    float n = vnoise(vec3(x.x * 0.55, x.y * 3.6, x.z * 0.55) + float(i) * 17.3);
    float dens = smoothstep(0.57, 0.72, n);
    vec3 dyeCol = fi < 0.5 ? mix(uShallow, uMid, fi * 2.0) : mix(uMid, uDeep, fi * 2.0 - 1.0);
    tau += dens * (0.5 + 1.5 * fi * fi) * -log(max(dyeCol, vec3(0.02)));
  }
  tau *= uStrength * 0.30 * (0.55 + 0.45 * length(sv) / max(D, 1e-3));

  // clear water lit softly from all round, with a little light coming through from behind
  float wrap = clamp((dot(Ng, L) + 0.6) / 1.6, 0.0, 1.0);
  float thru = pow(clamp(dot(-V, L), 0.0, 1.0), 2.0);
  vec3 col = uWater * (0.62 + 0.36 * wrap * uLightColor + 0.22 * thru);
  col = mix(col, uWater * vec3(0.52, 0.70, 0.76), 0.7 * pow(1.0 - ndv, 2.5));      // thick glass at the edge
  col *= exp(-tau);

  // rippled skin: the highlight breaks up on the wavelets
  vec3 H = normalize(L + V);
  float form = smoothstep(-0.1, 0.2, dot(Ng, L));
  col += (0.85 * pow(max(dot(N, H), 0.0), 160.0) + 0.12 * pow(max(dot(N, H), 0.0), 16.0)) * form * uLightColor;
  col += 0.07 * pow(1.0 - max(dot(N, V), 0.0), 4.0);

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
