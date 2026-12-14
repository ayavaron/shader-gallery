import { NPR_HEAD, NOISE } from './common.js';

// Glass-bead retroreflective sheeting (engineering grade, as on road signs).
// Matte by day. A light close to the eye comes straight back, so the camera-mounted flash
// makes it blaze while the scene light (usually far from the view direction) only lights it diffusely.
export default {
  id: 'bead-sheeting',
  name: 'Bead Sheeting',
  family: 'Light & optics',
  tagline: 'Road-sign sheeting: matte by day, blazing with bead sparkle in the headlamp beam',
  concepts: ['retroreflection (observation-angle lobe on V·L)', 'camera-mounted flash with a beam cone', 'entrance-angle falloff and lobe softening', 'glass-bead lattice with per-bead lobes', 'distance LOD to mean return', 'matte diffuse day state'],
  perf: 'Light: three jittered bead lattices (six hashes) per pixel.',
  background: '#0a0c11',
  floor: { uFace: '#3b3f46', uReturn: 0.22, uSparkle: 0.3 },
  params: {
    uFace: { type: 'color', value: '#f2b705', label: 'Sign face' },
    uFlash: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Headlamp strength' },
    uFlashColor: { type: 'color', value: '#fff1d6', label: 'Headlamp colour' },
    uBeam: { type: 'float', value: 11, min: 3, max: 45, step: 0.5, label: 'Beam half-angle (°)' },
    uObs: { type: 'float', value: 1.5, min: 0, max: 10, step: 0.05, label: 'Observation angle (°)' },
    uLobe: { type: 'float', value: 4.0, min: 0.5, max: 15, step: 0.1, label: 'Return lobe width (°)' },
    uReturn: { type: 'float', value: 3.0, min: 0, max: 5, step: 0.05, label: 'Return strength' },
    uBeads: { type: 'float', value: 40, min: 10, max: 120, step: 1, label: 'Beads per unit' },
    uSparkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Bead sparkle' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uFace;
uniform float uFlash;
uniform vec3 uFlashColor;
uniform float uBeam;
uniform float uObs;
uniform float uLobe;
uniform float uReturn;
uniform float uBeads;
uniform float uSparkle;

vec3 camUp() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }
vec3 camFwd() { return -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); }
float angDeg(vec3 a, vec3 b) { return degrees(atan(length(cross(a, b)), dot(a, b))); }

// retro lobe over the observation angle: tight core plus a faint skirt
float lobe(float a, float sig) {
  float x = a / max(sig, 0.05);
  return exp(-x * x) + 0.08 * exp(-x * 0.5);
}

void beadAt(vec3 gp, out float d, out float r, out float h) {
  vec3 cell = floor(gp);
  h = hash13(cell);
  vec3 q = fract(gp) - 0.5 - (hash33(cell) - 0.5) * 0.25;
  d = length(q);
  r = 0.33 + 0.13 * h;
}

// return of one light: x = this pixel's bead (resolved), y = sheet mean (far away)
vec2 beadReturn(float a, float c, float h, float lens) {
  float ent = smoothstep(0.08, 0.75, c);                 // entrance-angle falloff
  float sig = uLobe * (1.0 + 1.4 * (1.0 - c));           // the lobe softens toward grazing
  float mean = lobe(a, sig) * ent;
  float one = lobe(a, sig * (0.55 + 0.9 * h)) * ent * (0.25 + 3.0 * lens * lens) * (0.65 + 0.7 * fract(h * 7.3));
  return vec2(one, mean);
}

void main() {
  NPR s = nprSetup();

  // camera-mounted headlamp: sits a small observation angle off the eye, shines down the view axis
  float obs = uObs * (1.0 - 0.5 * cos(uTime * 0.45));    // slow drift makes the return breathe
  vec3 Lf = normalize(s.V + camUp() * tan(radians(obs)));
  float cF = max(dot(s.N, Lf), 0.0);
  float off = angDeg(-s.V, camFwd());
  float beam = (1.0 - smoothstep(uBeam * 0.82, uBeam * 1.1, off)) * (0.8 + 0.2 * exp(-off * off / (0.3 * uBeam * uBeam)));
  float aS = angDeg(s.V, s.L);                           // scene light: returns only when it nears the eye
  float cS = max(s.ndl, 0.0);

  // beads: two interleaved jittered lattices, cut by the surface into discs
  vec3 gp = vObjPos * uBeads;
  float d, r, h, d2, r2, h2;
  beadAt(gp, d, r, h);
  beadAt(gp.yzx + 0.5, d2, r2, h2);
  if (d2 / r2 < d / r) { d = d2; r = r2; h = h2; }
  float pw = length(fwidth(gp));
  float lod = 1.0 - smoothstep(0.3, 1.0, pw);
  float ba = pw * 0.6 + 1e-4;
  float bead = 1.0 - smoothstep(r - ba, r + ba, d);
  float lens = clamp(1.0 - d / r, 0.0, 1.0);

  vec2 rF = beadReturn(obs, cF, h, lens);
  vec2 rS = beadReturn(aS, cS, h, lens);
  float retF = mix(rF.y, rF.x * bead, lod);
  float retS = mix(rS.y, rS.x * bead, lod);

  // sparkle: a few well-made beads fire hard, each at its own observation angle
  vec3 gg = vObjPos * uBeads * 0.8 + 3.7;
  vec3 gc = floor(gg);
  float gh = hash13(gc);
  float gd = length(fract(gg) - 0.5 - (hash33(gc) - 0.5) * 0.5);
  float gpw = length(fwidth(gg));
  float glint = (1.0 - smoothstep(0.08, 0.2 + gpw * 0.5, gd)) * step(0.6, gh) * (1.0 - smoothstep(0.6, 1.6, gpw));
  float pref = fract(gh * 13.7) * 1.3;
  float sigF = uLobe * (1.0 + 1.4 * (1.0 - cF));
  float tw = exp(-pow((obs / sigF - pref) / 0.3, 2.0));
  retF += glint * uSparkle * (0.5 + 2.0 * tw) * lobe(obs, sigF) * smoothstep(0.08, 0.75, cF);
  retS += glint * uSparkle * 1.5 * lobe(aS, uLobe) * smoothstep(0.08, 0.75, cS);

  // day state: matte, slightly greyed by the bead layer, flash ignored
  vec3 face = mix(uFace, vec3(luma(uFace)), 0.18) * 0.85;
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float diff = 0.05 + 0.4 * pow(wrap, 1.6);
  vec3 col = face * diff * (1.0 - 0.2 * bead * lod) * uLightColor;
  col += vec3(0.05) * pow(s.ndh, 10.0) * smoothstep(0.0, 0.3, s.ndl) * uLightColor;

  // the return keeps the face colour
  vec3 retCol = mix(uFace, vec3(1.0), 0.08);
  col += retCol * uReturn * (retF * uFlash * beam * uFlashColor + retS * uLightColor);

  float mx = max(col.r, max(col.g, col.b)) + 1e-4;       // shoulder on the peak channel keeps the hue
  col *= (1.0 - exp(-mx * 1.1)) / mx;
  col += vec3(0.6) * (1.0 - exp(-max(mx - 0.9, 0.0) * 0.5));   // the hottest returns spill toward white
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
