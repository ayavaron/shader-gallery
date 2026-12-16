import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'root-soil',
  name: "Root Soil",
  family: 'Soil',
  tagline: "A cut bank in wool: fluffy chocolate topsoil over pale plush subsoil, roots running through both like plump fuzzy yarn in two thicknesses",
  concepts: ["soil horizons by object height with a ragged boundary", "yarn roots: iso-lines of two noise fields, girth held constant by the screen-space gradient", "ply twist stripes, a rounded profile and a fuzzy halo on each root", "clumps from billowy (folded) value noise in two turned octaves: rounded domes parted by soft winding valleys, no cell lattice", "bump normals from the height field by screen derivatives, so every clump has its own wrapped shading", "broad warp noise doubling as low hills", "felt nap on the tops and a fuzzy fringe where clumps meet", "wrapped matte light, warm tops to cool cores that never go black", "soft light through the thin clump edges", "fuzzy nap at grazing angles, the body kept solid and opaque"],
  perf: "One pass, no marching: billowy value-noise clumps with a derivative bump normal (no extra height samples); two sets of 8 cells (feature lumps, fine cards) are hashed per pixel, plus about eight value-noise lookups.",
  background: '#1d1612',
  floor: {uScale: 0.8},
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uRelief: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Relief' },
    uSoil: { type: 'color', value: '#5c4232', label: 'Topsoil' },
    uSub: { type: 'color', value: '#b89c7c', label: 'Subsoil' },
    uDust: { type: 'color', value: '#9a7c60', label: 'Dry tops' },
    uRoot: { type: 'color', value: '#cdb48c', label: 'Roots' },
    uRoots: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Root girth' },
    uCore: { type: 'color', value: '#2e2630', label: 'Cool core' },
    uFluff: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Fuzzy rim' },
    uGlow: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Soft light through crumbs' },
    uSway: { type: 'float', value: 0.15, min: 0, max: 1, step: 0.01, label: 'Breathing' },
    uOutlineColor: { type: 'color', value: '#140e0a', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uRelief;
uniform vec3 uSoil;
uniform vec3 uSub;
uniform vec3 uDust;
uniform vec3 uRoot;
uniform float uRoots;
uniform vec3 uCore;
uniform float uFluff;
uniform float uGlow;
uniform float uSway;
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

// ---- fluff kit (the 'Bushes' family's kit, tuned for soil; self-contained in each file) ----
// Fluffy soil: billowy-noise clumps with bump relief; cells only for sparse features and hero cards.
// (The remaining comment describes the bush kit this grew from.) Three scales of jittered 3D cells, all in object space so they stick to the surface.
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
  info = vec3(0.0, uv);
  return 1.0 - dot(uv, uv) / 0.28;
}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  mat3 M = mat3(modelMatrix);
  gNo = normalize(Ng * M);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 q = vObjPos * uScale * 1.2 + vec3(0.31, 0.17, 0.5);
  vec3 up = vec3(0.0, 1.0, 0.0);
  gFeat = vnoise(q * 0.9 + 4.0);

  // a broad warp keeps everything off any lattice; the same three noises are the ground's low hills
  vec3 wv = vec3(vnoise(q * 0.42 + 1.3), vnoise(q * 0.42 + 4.1), vnoise(q * 0.42 + 7.7)) - 0.5;
  const mat3 ROT = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60);
  // clumps: rounded bumps of noise. Each of three turned noise fields raises soft domes wherever it runs
  // high; the three are joined without creases, so clumps crowd and overlap irregularly with broad soft
  // dips between them, and nothing sits on a cell lattice. A finer field puts smaller lumps on top.
  vec3 qa = (q + wv * 0.8) * 2.0;
  float d1 = clamp((vnoise(qa) - 0.42) / 0.34, 0.0, 1.0);
  float d2 = clamp((vnoise(ROT * qa * 1.23 + 5.3) - 0.42) / 0.34, 0.0, 1.0);
  float d3 = clamp((vnoise(qa * ROT * 0.81 + 11.1) - 0.42) / 0.34, 0.0, 1.0);
  d1 *= d1 * (3.0 - 2.0 * d1); d2 *= d2 * (3.0 - 2.0 * d2); d3 *= d3 * (3.0 - 2.0 * d3);   // domed tops that ease into the dips: no kink, so no edge line
  float c1 = 1.0 - (1.0 - d1) * (1.0 - d2) * (1.0 - d3);
  float n1 = (0.35 * (d3 - d1)) / (d1 + d2 + d3 + 0.35);          // which field made this clump, fading to nothing in the dips
  float n2 = vnoise(ROT * (q + wv.yzx * 0.6) * 2.0 * 2.6 + vec3(3.7, 1.9, 5.3)) - 0.5;
  float c2 = clamp((n2 + 0.30) / 0.60, 0.0, 1.0);                 // gently rolling: no plateaus, so no outlines
  c2 *= c2 * (3.0 - 2.0 * c2);
  gW = c1; gW2 = -4.0; gCrown = c1; gTop = 0.0;
  gPc = q - gNo;
  gPr = vec3(0.5 + 0.8 * n1 + 0.3 * wv.x, 0.5 + wv.y, 0.5 + wv.z);     // neighbouring clumps differ a little
  vec3 b;
  float topsoil = smoothstep(-0.05, 0.05, vObjPos.y * uScale - 0.10 + 0.5 * (gFeat - 0.5) + 0.08 * (gPr.x - 0.5));
  vec3 uDeep = mix(uSub * 0.72, uSoil * 0.6, topsoil);

  // feature lumps (each shader's own: perlite, nodules, casts, pebbles, pins): sparse round cells, turned against the axes
  vec3 gNoR = ROT * gNo;
  vec3 sq = ROT * (q + wv.yzx * 0.8) * 2.8 + vec3(3.7, 1.9, 5.3);
  b = floor(sq - 0.5);
  float sW = -4.0, sAcc = 0.0;
  vec3 sPc = sq - gNoR, snsum = vec3(0.0), srsum = vec3(0.0);
  gSr = vec3(0.5);
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 r = hash33(c + 2.5);
    vec3 ctr = c + 0.5 + (r - 0.5) * 0.5;
    vec3 dd = sq - ctr;
    float R = 0.70 * (0.45 + 0.60 * r.z);
    float w = 1.0 - dot(dd, dd) / (R * R);
    float fk = 0.0;
    if (fk > 0.5) {
      if (w > sW) { sW = w; sPc = ctr; gSr = r; }             // feature lumps keep their own round outline
    }
  }
  gSubKind = step(0.0, sW);
  float sSoft = c2;
  float fk01 = clamp(sW * 5.0, 0.0, 1.0);                      // 0 on plain crumbs .. 1 well inside a feature lump
  if (gSubKind < 0.5) gSr = vec3(0.5 + n2, 0.5, 0.5);
  gSub = gSubKind > 0.5 ? sW : sSoft;

  // tufts: the strongest of the eight around the pixel
  vec3 tq = (q + wv.zxy * 0.7) * 9.0;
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
    vec3 a = r.yzx - 0.5;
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
  float fuzz = vnoise(tq * 1.6 + 2.0);
  float fine = vnoise(tq * 7.0);                                // nap  // felt
  float feather = c1 + 0.30 * (fuzz - 0.5) + (0.10 + 0.15 * uFluff) * (fine - 0.5);   // the edge of every clump frays into fuzz
  float inP = smoothstep(-0.06, 0.24, feather);                 // inside a puff, with a tufty edge
  float dome = clamp(gW, 0.0, 1.0);
  float crease = 1.0;
  float pom = gSubKind * smoothstep(0.0, 0.30, sW + 0.25 * (fuzz - 0.5));   // feature lumps, felted into the soil round them                         // on a feature head
  float inS = mix(sSoft, 1.0, fk01);
  float sDome = mix(sSoft, clamp(sW, 0.0, 1.0), fk01);

  // sphere normals: the big puff's, then the sub-puff's on top, softened toward the mesh
  // the height field: clumps, the smaller lumps on them, feature lumps standing proud, felt on top
  float hgt = 0.62 * c1 + 0.30 * c2 * (0.35 + 0.65 * c1) + 0.42 * smoothstep(0.0, 0.9, sW)
            + 0.06 * (fuzz - 0.5) + 0.035 * (fine - 0.5) * c1 ;
  // bump normal from the height's screen-space derivatives: every clump gets its own wrapped shading
  vec3 dpx = dFdx(q), dpy = dFdy(q);
  vec3 r1 = cross(dpy, gNo), r2 = cross(gNo, dpx);
  float det = dot(dpx, r1);
  vec3 grad = (dFdx(hgt) * r1 + dFdy(hgt) * r2) * (sign(det) / max(abs(det), 1e-9));
  float rel = 0.26 * uRelief;
  grad *= min(1.0, 2.2 / max(length(grad) * rel, 1e-4));       // keeps one-pixel cliffs from going black
  vec3 nObj = normalize(gNo - grad * rel);
  nObj += (wv - gNo * dot(wv, gNo)) * 0.5;                       // broad low hills

  vec3 N = normalize(normalize(nObj) * inverse(M));
  float upw = N.y * 0.5 + 0.5;

  vec3 alb = vec3(0.3);
  vec3 trans = vec3(1.0, 0.75, 0.5);
  float sheen = 0.0, vivid = 0.0;       // vivid > 0 marks a hero feature (flower, berry): drawn crisp

  {
    vec3 c = mix(uDeep, mix(uSub, uSoil, topsoil), 0.5 + 0.5 * fr.z) * (0.90 + 0.20 * gPr.x) * (0.93 + 0.14 * gSr.x);
    c = mix(c, mix(uSub * 1.15, uDust, topsoil), 0.3 * smoothstep(0.30, 0.95, gW) * (0.4 + 0.6 * fuzz));
    // yarn roots: two families of wandering cords, thick and thin
    float pxq = length(fwidth(q)) * 0.7 + 1e-5;
    float n1 = vnoise(q * 0.7 + 1.7), n2 = vnoise(q * 1.1 + 5.2);
    float d1 = abs(n1 - 0.5) / max(length(vec2(dFdx(n1), dFdy(n1))) / pxq, 0.25);
    float d2 = abs(n2 - 0.5) / max(length(vec2(dFdx(n2), dFdy(n2))) / pxq, 0.45);
    float r1 = 0.13 * uRoots + 1e-4, r2 = 0.065 * uRoots + 1e-4;
    float t1 = d1 / r1, t2 = d2 / r2;
    float tt = min(t1, t2);
    float along = t1 < t2 ? n2 * 30.0 : n1 * 40.0;
    float across = t1 < t2 ? (n1 - 0.5) : (n2 - 0.5);
    float cord = 1.0 - smoothstep(0.75, 1.0, tt + 0.35 * (fuzz - 0.5));                    // a soft woolly edge
    float ply = 0.5 + 0.5 * sin(along + sign(across) * tt * 2.6);                          // the twist of the plies
    vec3 rc = uRoot * (t1 < t2 ? 0.92 : 1.05) * (0.62 + 0.42 * sqrt(max(1.0 - tt * tt, 0.0))) * (0.86 + 0.2 * ply);
    float halo = exp(-max(tt - 0.8, 0.0) * 2.2) * (0.3 + 0.7 * smoothstep(0.35, 0.8, fuzz));   // stray fibres standing off the root
    c = mix(c, uRoot * 0.85, halo * 0.40 * (1.0 - cord));
    c = mix(c, rc, cord);
    vivid = max(vivid, max(cord * 0.95, halo * 0.3));
    alb = c;
  }

  float hero = step(0.01, vivid);
            // a head's crown catches the light
  alb *= mix(0.90 + 0.20 * fuzz, 0.95 + 0.1 * fuzz, hero) * (1.0 + 0.16 * (fine - 0.5) * c1);     // felt on the tops
  // a warm crown falling off to the cool core: down every big puff's flank, a little between its
  // lumps, deepest in the crevices between puffs. Leaf cards only stir this gently; heroes stay crisp.
  float dB = smoothstep(0.0, 0.9, dome);
  float depth = mix(0.66, 1.0, smoothstep(0.0, 0.9, c1)) * (0.97 + 0.10 * wv.y) * mix(mix(0.90, 1.0, c2), 1.0, pom);   // one broad, soft shade in the dips; no edge band
  depth *= mix(mix(0.96, 1.0, fl), mix(0.45, 1.0, fl), hero);
  depth = mix(depth, mix(0.78, 1.0, smoothstep(0.0, 0.7, sDome)), pom);   // a feature lump rounds off softly, with no drawn edge   // a head rounds off on its own
  depth = max(depth, vivid * (1.0 - pom) * 0.85);
  depth *= 1.0;
  vec3 coreC = mix(uCore, alb * 0.8, 0.6);
  vec3 a2 = mix(coreC, alb * mix(vec3(0.88, 0.98, 1.08), vec3(1.12, 1.04, 0.86), upw) * (0.80 + 0.40 * dB), depth);

  float form = smoothstep(-0.55, 0.45, dot(Ng, L));
  float wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
  wrap = wrap * wrap * (3.0 - 2.0 * wrap) * form;
  vec3 warm = uLightColor * vec3(1.10, 1.0, 0.84);
  vec3 amb = mix(vec3(0.26, 0.27, 0.32), vec3(0.52, 0.54, 0.56), upw);
  vec3 col = a2 * (amb + warm * wrap);
  // light soaking through the thin edges of the puffs, and through the whole bush from behind
  float thin = 0.35 * (1.0 - dB);
  float back = pow(max(dot(V, -L), 0.0), 2.0);
  col += alb * trans * uGlow * (thin * 0.45 * form + back * (0.25 + 0.75 * thin) * 0.55) * uLightColor;
  col += sheen * warm * wrap * pow(max(dot(N, normalize(L + V)), 0.0), 14.0) * 0.28 * dB;
  // a fuzzy rim: nap catching the light at grazing angles; the body stays solid and opaque
  float rim = pow(1.0 - max(dot(Ng, V), 0.0), 2.2);
  float rn = rim * (0.75 + 0.5 * fl) + rim * (fuzz - 0.5) * 1.0;
  vec3 airy = alb * 1.15 * (amb * 1.2 + warm * (0.25 + 0.55 * wrap));       // the soil's own colour, a touch lighter: fuzz, not haze
  col = mix(col, airy, smoothstep(0.35, 0.95, rn) * min(uFluff, 1.5) * 0.45);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
