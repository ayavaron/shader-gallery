import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'holly-berries',
  name: "Holly Berries",
  family: 'Bushes',
  tagline: "Fluffy holly: big plush dark clumps of soft spiny leaves with a gentle shine, bright red berries nestled in clusters, some clumps edged in cream",
  concepts: ["spined leaf cards from a scalloped width, kept soft", "berry clusters on sub-puffs: crisp red beads with their own sphere shading", "cream-edged variegated puffs", "soft gloss", "three scales of jittered 3D cells (big puffs, sub-puffs, tufts) in object space", "sphere normals borrowed from the puffs for cloud-like shading", "warm crown to cool saturated core gradient", "glow through thin puff edges + back-light", "noisy airy fresnel rim for a fluffy silhouette", "breeze: puffs bob, tufts flutter"],
  perf: "One pass, no marching: three sets of 8 cells (puffs, sub-puffs, tufts) are hashed per pixel, plus about a dozen value-noise lookups.",
  background: '#121d1b',
  floor: {uScale: 0.8, uCover: 0.67},
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uLeaf: { type: 'color', value: '#2f7240', label: 'Leaf green' },
    uShade: { type: 'color', value: '#164630', label: 'Inner leaf' },
    uBerry: { type: 'color', value: '#e0202a', label: 'Berries' },
    uCream: { type: 'color', value: '#d9d49a', label: 'Variegation' },
    uBerries: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Berries' },
    uVariegated: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Variegated sprigs' },
    uCover: { type: 'float', value: 0.95, min: 0, max: 1.2, step: 0.01, label: 'Cover' },
    uCore: { type: 'color', value: '#15404a', label: 'Cool core' },
    uFluff: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Fluffy rim' },
    uGlow: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Glow through edges' },
    uSway: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Breeze' },
    uOutlineColor: { type: 'color', value: '#0c1a14', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform vec3 uLeaf;
uniform vec3 uShade;
uniform vec3 uBerry;
uniform vec3 uCream;
uniform float uBerries;
uniform float uVariegated;
uniform float uCover;
uniform vec3 uCore;
uniform float uFluff;
uniform float uGlow;
uniform float uSway;
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

// ---- fluff kit (shared by the 'Bushes' family; self-contained in each file) ----
// A fluffy bush in three scales of jittered 3D cells, all in object space so they stick to the surface.
// PUFFS: a few big soft balls of uneven size, with gaps. SUB-PUFFS: smaller lumps riding on them; some
// are this shader's flower heads or berry clusters, which sit proud as round pompoms. The pixel takes
// its normal from the spheres it lies on, so the surface shades as a heap of cloud-like clumps whatever
// the mesh underneath: a warm bright crown on each, falling off to a cool saturated core in the
// crevices. TUFTS: small soft leaf cards fanned outward from the puff's centre; a gentle felt-like
// breakup on the foliage, crisp only where they draw florets and berries. They also feather the puff
// edges and break up the airy rim.
vec3 gNo;        // object-space surface normal
vec3 gPc;        // centre of the pixel's puff
vec3 gPr;        // its three randoms
float gW;        // 1 at the puff's crown .. 0 at its edge (negative outside every puff)
float gW2;       // the runner-up puff, for the creases where two meet
float gFeat;     // low-frequency noise that gathers features into clusters
float gTop;      // -1 at the foot of the puff .. 1 at its top (object y)
float gCrown;    // gW, pulled down to 0 along the creases
vec3 gSr;        // the sub-puff's randoms
float gSub;      // 1 at the sub-puff's crown .. 0 at its edge
float gSubKind;  // 1 = a flower head / feature cluster (each shader's own meaning)

// a soft leaf card: tip at +x, a = half length, b = half width; 1 at the centre, 0 at the edge
float card(vec2 uv, float a, float b) {
  vec2 k = vec2(uv.x / a, uv.y / (b * (1.0 - 0.4 * uv.x / a)));
  return 1.0 - dot(k, k);
}
// winding stems: the iso-lines of a noise field
float vine(vec3 q, float wid) {
  return 1.0 - smoothstep(wid * 0.5, wid, abs(vnoise(q + 7.1) - 0.5));
}

// this shader's tuft: uv in tuft-cell units, fr = three randoms. Returns its soft profile (> 0 inside,
// more than 1 to win over its neighbours); info.x = kind, info.yz = whatever the colouring needs.
float tuft(vec2 uv, vec3 fr, out vec3 info) {

  // berries come in clusters, on some of the lumps; each a plump bead that wins over the leaves
  if (gSr.y < uBerries * 0.5 && gSub > 0.15 && gW > 0.05 && fr.x < 0.5) {
    vec2 k = uv / 0.40;
    float bd = dot(k, k);
    info = vec3(2.0, k);
    return 1.0 - bd + 2.0 * step(bd, 1.0);
  }
  // a holly leaf: scalloped between its spines
  float xa = uv.x / 0.62;
  float sp = 0.55 + 0.45 * pow(abs(cos(xa * 4.71)), 2.0);
  float ky = uv.y / (0.34 * sp);
  info = vec3(0.0, uv.x, abs(ky));
  return 1.0 - xa * xa - ky * ky;

}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  mat3 M = mat3(modelMatrix);
  gNo = normalize(Ng * M);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 q = vObjPos * uScale * 1.15 + vec3(0.31, 0.17, 0.5);
  vec3 up = vec3(0.0, 1.0, 0.0);
  gFeat = vnoise(q * 0.9 + 4.0);

  // puffs: the nearest two of the eight cells around the pixel
  vec3 b = floor(q - 0.5);
  gW = -4.0; gW2 = -4.0; gPc = q - gNo; gPr = vec3(0.5);
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 r = hash33(c);
    if (hash13(c + 5.5) > uCover + 0.5 * (hash13(floor(c * 0.5) + 9.5) - 0.5)) continue;                       // gaps, in patches
    vec3 ctr = c + 0.5 + (r - 0.5) * 0.6 + uSway * 0.03 * sin(uTime * (0.6 + 0.6 * r.x) + 6.283 * r.yzx);   // puffs bob in the breeze
    vec3 dd = q - ctr;
    float R = 0.76 * (0.68 + 0.37 * r.z);
    float w = 1.0 - dot(dd, dd) / (R * R);
    if (w > gW) { gW2 = gW; gW = w; gPc = ctr; gPr = r; } else if (w > gW2) gW2 = w;
  }
  gCrown = gW * smoothstep(0.0, 0.35, gW - gW2);
  vec3 radial = q - gPc;
  radial -= gNo * dot(radial, gNo);
  gTop = dot(radial, up) / 0.74;

  // sub-puffs: smaller lumps on the big ones; feature heads win over plain lumps so they stay round
  vec3 sq = q * 2.6;
  b = floor(sq - 0.5);
  float sW = -4.0, sBest = -4.0, sW2 = -4.0;
  vec3 sPc = sq - gNo;
  gSr = vec3(0.5); gSubKind = 0.0;
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 r = hash33(c + 2.5);
    vec3 ctr = c + 0.5 + (r - 0.5) * 0.6 + uSway * 0.03 * sin(uTime * (0.8 + 0.8 * r.y) + 6.283 * r.zxy);
    vec3 dd = sq - ctr;
    float R = 0.68 * (0.6 + 0.45 * r.z);
    float w = 1.0 - dot(dd, dd) / (R * R);
    float fk = 0.0;
    float sc = w > 0.0 ? w + fk : w;
    if (sc > sBest) { sW2 = sBest; sBest = sc; sW = w; sPc = ctr; gSr = r; gSubKind = fk; } else if (sc > sW2) sW2 = sc;
  }
  gSub = sW;

  // tufts: the strongest of the eight around the pixel
  vec3 tq = q * 8.5;
  b = floor(tq - 0.5);
  float e = -4.0;
  vec3 info = vec3(0.0), fr = vec3(0.5);
  vec2 fuv = vec2(0.0);
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 r = hash33(c);
    vec3 dd = tq - (c + 0.5 + (r - 0.5) * 0.7);
    vec3 a = normalize(radial + 1e-3) + (r.yzx - 0.5) * 1.3;
    a -= gNo * dot(a, gNo);
    a = normalize(a + vec3(1e-4, 2e-4, -1e-4));
    vec3 sd = cross(gNo, a);
    float fl = uSway * 0.22 * sin(uTime * (0.8 + 1.2 * r.x) + 6.283 * r.y);            // each one flutters
    float z = dot(dd, gNo);
    vec2 uv = vec2(dot(dd, a), dot(dd, sd));
    uv = uv * cos(fl) + vec2(uv.y, -uv.x) * sin(fl);
    vec3 inf;
    float ee = tuft(uv, r, inf) - z * z * 2.2;
    if (ee > e) { e = ee; info = inf; fr = r; fuv = uv; }
  }
  float prof = clamp(e - floor(max(e, 0.0)), 0.0, 1.0);        // the profile without its priority
  float fl = smoothstep(-0.12, 0.40, e > 1.0 ? prof - 0.1 : e);   // 0 in the gaps between tufts
  float fuzz = 0.6 * vnoise(tq * 2.2) + 0.4 * vnoise(tq * 6.0);  // felt
  float feather = gW + (0.22 + 0.2 * uFluff) * (fl - 0.55) + 0.14 * (fuzz - 0.5);
  float inP = smoothstep(-0.04, 0.22, feather);                 // inside a puff, with a tufty edge
  float dome = clamp(gW, 0.0, 1.0);
  float crease = smoothstep(0.0, 0.30, gW - max(gW2, 0.0));
  float pom = gSubKind * step(0.0, sW);                         // on a feature head
  float inS = mix(smoothstep(-0.10, 0.30, sW + 0.3 * (fuzz - 0.5)), smoothstep(0.0, 0.06, sW), gSubKind);
  float sDome = clamp(sW, 0.0, 1.0);

  // sphere normals: the big puff's, then the sub-puff's on top, softened toward the mesh
  vec3 dn = q - gPc;
  dn -= 2.0 * min(dot(dn, gNo), 0.0) * gNo;
  vec3 sn = sq - sPc;
  sn -= 2.0 * min(dot(sn, gNo), 0.0) * gNo;
  vec3 nObj = mix(gNo, normalize(dn + gNo * 0.2), 0.8 * inP);
  nObj = mix(nObj, normalize(sn + gNo * 0.25), inS * mix(0.5, 0.85, pom));
  nObj += (fuzz - 0.5) * 0.18 * normalize(radial + 1e-3) * inP;
  vec3 N = normalize(normalize(nObj) * inverse(M));
  float upw = N.y * 0.5 + 0.5;

  vec3 alb = vec3(0.3);
  vec3 trans = vec3(0.9, 1.0, 0.35);
  float sheen = 0.0, vivid = 0.0;       // vivid > 0 marks a hero feature (flower, berry): drawn crisp

  {
    vec3 c = mix(uShade, uLeaf, 0.55 + 0.45 * fr.z) * (0.88 + 0.24 * gPr.x) * (0.92 + 0.16 * gSr.x);
    c *= 0.92 + 0.14 * smoothstep(-0.5, 0.6, info.y);
    c += 0.05 * uLeaf * (1.0 - smoothstep(0.0, 0.12, info.z));                              // midrib
    c = mix(c, uCream * (0.85 + 0.15 * fr.z), step(gSr.x, uVariegated * 0.6) * smoothstep(0.55, 0.90, info.z) * smoothstep(0.0, 0.25, gSub) * 0.4);    // cream margins
    sheen = 1.0;
    if (info.x > 1.5) {
      // berry: its own little sphere, a soft highlight, the dark dot of the old flower
      float bz = sqrt(max(1.0 - dot(info.yz, info.yz), 0.0));
      c = uBerry * (0.85 + 0.3 * fr.z) * (0.50 + 0.50 * bz);
      c = mix(c, vec3(0.10, 0.02, 0.03), 1.0 - smoothstep(0.10, 0.20, length(info.yz - vec2(0.25, 0.15))));
      c += 0.55 * pow(max(1.0 - length(info.yz + vec2(0.3, 0.25)) * 1.6, 0.0), 2.0);
      vivid = 1.0; trans = vec3(1.0, 0.3, 0.2); sheen = 0.4;
    }
    alb = c;
  }

  float hero = step(0.01, vivid);
  alb *= 1.0 + pom * (0.35 * smoothstep(0.2, 0.9, sDome) - 0.12);          // a head's crown catches the light
  alb *= mix(0.86 + 0.28 * fuzz, 0.95 + 0.1 * fuzz, hero);
  // a warm crown falling off to the cool core: down every big puff's flank, a little between its
  // lumps, deepest in the crevices between puffs. Leaf cards only stir this gently; heroes stay crisp.
  float dB = smoothstep(0.0, 0.6, dome);
  float depth = inP * mix(0.18, 1.0, dB) * mix(0.55, 1.0, crease) * mix(mix(0.52, 1.0, inS * smoothstep(0.0, 0.5, sDome)), 1.0, pom);
  depth *= mix(mix(0.84, 1.0, fl), mix(0.45, 1.0, fl), hero);
  depth = mix(depth, mix(0.10, 1.0, smoothstep(0.0, 0.55, sDome)) * mix(0.5, 1.0, fl) * (0.75 + 0.25 * dB), pom);   // a head rounds off on its own
  depth = max(depth, vivid * (1.0 - pom) * 0.85);
  vec3 coreC = mix(uCore, alb * 0.6, 0.45) * (0.85 + 0.25 * fl);
  vec3 a2 = mix(coreC, alb * mix(vec3(0.88, 0.98, 1.08), vec3(1.12, 1.04, 0.86), upw) * (0.80 + 0.40 * dB), depth);

  float form = smoothstep(-0.55, 0.45, dot(Ng, L));
  float wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
  wrap = wrap * wrap * (3.0 - 2.0 * wrap) * form;
  vec3 warm = uLightColor * vec3(1.10, 1.0, 0.84);
  vec3 amb = mix(vec3(0.20, 0.27, 0.33), vec3(0.50, 0.57, 0.60), upw);
  vec3 col = a2 * (amb + warm * wrap);
  // light soaking through the thin edges of the puffs, and through the whole bush from behind
  float thin = inP * (1.0 - smoothstep(0.0, 0.8, dome));
  float back = pow(max(dot(V, -L), 0.0), 2.0);
  col += alb * trans * uGlow * (thin * 0.45 * form + back * (0.25 + 0.75 * thin) * 0.55 * inP) * uLightColor;
  col += sheen * warm * wrap * pow(max(dot(N, normalize(L + V)), 0.0), 14.0) * 0.28 * inP * dB;
  // the fluffy rim: toward the silhouette the tufts fade into a lighter, airier tone
  float rim = pow(1.0 - max(dot(Ng, V), 0.0), 2.2);
  float rn = rim * (0.75 + 0.5 * fl) + rim * (fuzz - 0.5) * 1.0;
  vec3 airy = mix(alb, vec3(0.72, 0.86, 0.80), 0.40) * (amb * 1.35 + warm * (0.30 + 0.55 * wrap));
  col = mix(col, airy, smoothstep(0.22, 0.85, rn) * min(uFluff, 1.5) * 0.75);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
