import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'beetle-knit',
  name: 'Beetle Knit',
  family: 'Couture fabrics',
  tagline: 'Chunky cable knit where every stitch is a beetle-wing scale: twisting ropes of overlapping shells whose structural colour slides from green to violet with the angle',
  concepts: ['two-strand cable crossings with over/under ordering', 'overlapping scale stitches (roof-tile discs)', 'angle-driven structural colour on domed micro-normals', 'elytra striations fading with distance', 'occlusion under crossings and between scales', 'metallic per-scale glints', 'triplanar cloth mapping'],
  perf: 'Light to moderate: one cable test and two scale candidates per projection.',
  background: '#0a0f0d',
  floor: { uCables: 1.3, uRelief: 0.6, uGloss: 0.25, uHueFace: 0.38, uHueGraze: 0.6, uDark: 1.0 },
  params: {
    uHueFace: { type: 'float', value: 0.36, min: 0, max: 1, step: 0.005, label: 'Face-on hue' },
    uHueGraze: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.005, label: 'Grazing hue' },
    uShift: { type: 'float', value: 0.75, min: 0.3, max: 3, step: 0.01, label: 'Colour shift curve' },
    uChitin: { type: 'color', value: '#07140f', label: 'Chitin base' },
    uCables: { type: 'float', value: 2.6, min: 1, max: 8, step: 0.05, label: 'Cables per unit' },
    uTwist: { type: 'float', value: 0.9, min: 0.2, max: 3, step: 0.01, label: 'Cable twist' },
    uRelief: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Stitch relief' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Shell gloss' },
    uDark: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Darkening' },
    uShimmer: { type: 'float', value: 0.6, min: 0, max: 3, step: 0.02, label: 'Shimmer speed' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform float uHueFace;
uniform float uHueGraze;
uniform float uShift;
uniform vec3 uChitin;
uniform float uCables;
uniform float uTwist;
uniform float uRelief;
uniform float uGloss;
uniform float uDark;
uniform float uShimmer;

const float PI = 3.14159265;
const float TAU = 6.2831853;

vec3 hsv(float h, float sat, float v) {
  vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, sat);
}

// overlapping scales, each row lapping over the one below. p in scale units.
// tilt: dome micro-normal; occ: rim and cast shadow, 0..1; id: per-scale random
void scales(vec2 p, float fw, out vec2 tilt, out float occ, out float id) {
  const float R = 0.74;
  float r0 = floor(p.y);
  float xu = 0.5 * mod(r0 + 1.0, 2.0);
  vec2 cu = vec2(floor(p.x - xu) + 0.5 + xu, r0 + 1.5);
  vec2 du = p - cu;
  float lu = length(du);
  vec2 rel; vec2 cid; float shadow = 1.0;
  if (lu < R) { rel = du; cid = cu; }
  else {
    float x0 = 0.5 * mod(r0, 2.0);
    cid = vec2(floor(p.x - x0) + 0.5 + x0, r0 + 0.5);
    rel = p - cid;
    shadow = smoothstep(R, R + 0.3, lu);
  }
  float lr = length(rel);
  float lod = 1.0 - smoothstep(0.25, 0.6, fw);
  // dome, plus the fine ridges of a wing case running down the scale
  float ridge = sin(rel.x * 38.0) * (1.0 - smoothstep(0.03, 0.09, fw));
  tilt = (rel / R * 0.9 + vec2(ridge * 0.22, 0.25)) * lod;
  occ = mix(1.0, (0.25 + 0.75 * smoothstep(R, R - 0.22, lr)) * (0.35 + 0.65 * shadow), lod);
  id = hash13(vec3(cid, 3.0));
}

// one projection of the knit. uv in cable columns.
void knit(vec2 uv, float fw, out vec2 tilt, out float occ, out float id) {
  float col = floor(uv.x);
  float x = fract(uv.x) - 0.5;
  float flip = mod(col, 2.0) * 2.0 - 1.0;
  float phi = uv.y * PI * uTwist * flip + col * 1.9;
  float c1 = 0.155 * sin(phi), z1 = cos(phi);
  const float r = 0.2;
  float d1 = (x - c1) / r, d2 = (x + c1) / r;
  float s1 = abs(d1) < 1.0 ? sqrt(1.0 - d1 * d1) + z1 * 0.9 : -9.0;
  float s2 = abs(d2) < 1.0 ? sqrt(1.0 - d2 * d2) - z1 * 0.9 : -9.0;
  const float SC = 6.5;                    // scales per column width
  vec2 st; float so, sid;
  if (max(s1, s2) < -8.0) {
    // the purl ground between cables: small flat scales, recessed
    scales(vec2(x, uv.y) * SC * 1.25, fw * SC * 1.25, st, so, sid);
    float edge = min(abs(d1), abs(d2));
    tilt = st * 0.6;
    occ = so * (0.16 + 0.22 * smoothstep(1.0, 1.9, edge));
    id = sid;
    return;
  }
  bool first = s1 > s2;
  float d = first ? d1 : d2;
  float z = first ? z1 : -z1;
  float other = first ? d2 : d1;
  float slope = (first ? 1.0 : -1.0) * 0.155 * cos(phi) * PI * uTwist * flip;   // dx/dy of the strand
  // scale coordinates follow the strand
  vec2 sp = vec2(d * 1.25 + (first ? 0.0 : 5.5) + col * 3.0, (uv.y + slope * (x - (first ? c1 : -c1))) * SC);
  scales(sp, fw * SC, st, so, sid);
  float prof = sqrt(max(1.0 - d * d, 0.0));
  // the strand as a rope: cylinder tilt across, lean along where it climbs over its partner
  tilt = st + vec2(d * 1.1, (first ? -1.0 : 1.0) * sin(phi) * 0.16 * flip);
  float under = smoothstep(1.3, 0.2, abs(other)) * smoothstep(0.3, -0.6, z);   // tucked under the other strand
  occ = so * (0.3 + 0.7 * prof) * (1.0 - 0.6 * under) * (0.8 + 0.2 * z);
  id = sid;
}

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 w = pow(abs(normalize(vObjNormal)), vec3(8.0));
  w /= (w.x + w.y + w.z);
  vec3 p = vObjPos * uCables;
  vec3 fp = fwidth(p);

  vec3 tiltO = vec3(0.0); float occ = 0.0, id = 0.0, ws = 0.0;
  vec2 tl; float oc, sid;
  if (w.x > 0.02) { knit(p.zy, max(fp.z, fp.y), tl, oc, sid); tiltO += w.x * vec3(0.0, tl.y, tl.x); occ += w.x * oc; id += w.x * sid; ws += w.x; }
  if (w.y > 0.02) { knit(p.xz, max(fp.x, fp.z), tl, oc, sid); tiltO += w.y * vec3(tl.x, 0.0, tl.y); occ += w.y * oc; id += w.y * sid; ws += w.y; }
  if (w.z > 0.02) { knit(p.xy, max(fp.x, fp.y), tl, oc, sid); tiltO += w.z * vec3(tl.x, tl.y, 0.0); occ += w.z * oc; id += w.z * sid; ws += w.z; }
  tiltO /= ws; occ /= ws; id /= ws;

  vec3 N = normalize(s.N + M * tiltO * 0.55 * uRelief);
  float ndv = clamp(dot(N, s.V), 0.0, 1.0);
  float ndl = dot(N, s.L);
  float ndh = max(dot(N, s.H), 0.0);

  // structural colour: the hue depends on the angle the shell is seen and lit from
  float a = pow(1.0 - ndv, uShift);
  float shimmer = 0.025 * sin(uTime * uShimmer + id * TAU);
  float hue = mix(uHueFace, uHueGraze, clamp(a * 1.15, 0.0, 1.0)) + (id - 0.5) * 0.09 + shimmer;
  vec3 shell = hsv(hue, 0.9, 1.0);
  shell *= shell;                                        // deepen: metallic, not pastel
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  float lit = (0.1 + 1.25 * pow(wrap, 1.0 + 1.6 * uDark)) * (1.0 - 0.75 * uDark * uDark);
  vec3 col = mix(uChitin, shell, 0.28 + 0.72 * occ) * lit * (0.25 + 0.75 * occ);

  // coloured metallic glint per scale: the highlight sits further round the spectrum
  vec3 glintCol = mix(hsv(hue - 0.1, 0.55, 1.0), vec3(1.0), 0.25);
  col += glintCol * (pow(ndh, 48.0) * 1.5 + pow(ndh, 9.0) * 0.22) * occ * uGloss * smoothstep(-0.1, 0.3, s.ndl);
  // violet edge light, as if the whole garment were one wing case
  col += hsv(uHueGraze + 0.04, 0.75, 1.0) * pow(1.0 - s.ndv, 3.0) * 0.32 * (0.35 + 0.65 * occ) * uGloss;

  col = col / (1.0 + 0.25 * max(col - 0.75, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
