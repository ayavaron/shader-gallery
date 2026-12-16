import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'lily-pads',
  name: "Lily Pads",
  family: 'Leaves',
  tagline: "Puffy rafts of lily pads on glossy dark water: plump round cushions with a slit and a pale rim, a few blushing red, a soft pink flower here and there",
  concepts: ["round pads with a wedge slit, lying flat rather than fanned", "rafts with open water between: dark, glossy, sky-reflecting, gently rippling", "pink many-petalled flowers as hero cards", "older pads blushing red, pale rolled rims", "two scales of jittered 3D cells (big puffs, big leaf cards in two layers) in object space", "sphere normals borrowed from the puffs, one soft facet per leaf, pillowed across its width", "warm crown to cool saturated core gradient", "glow through the leaves from behind", "leaves poking past the puff edges + airy fresnel rim for a fluffy silhouette", "breeze: puffs bob, leaves flutter"],
  perf: "One pass, no marching: 8 puff cells and 8 leaf cells are hashed per pixel (8 more where the top layer leaves a gap), plus a few value-noise lookups.",
  background: '#0b1214',
  floor: {uScale: 0.8, uCover: 0.55},
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uLeaf: { type: 'color', value: '#4f9a40', label: 'Pad green' },
    uShade: { type: 'color', value: '#2a6a3a', label: 'Older pad' },
    uBlush: { type: 'color', value: '#a04a40', label: 'Blush' },
    uFlower: { type: 'color', value: '#f2a0c4', label: 'Flowers' },
    uWater: { type: 'color', value: '#0c2a30', label: 'Water' },
    uFlowers: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Flowers' },
    uCover: { type: 'float', value: 0.72, min: 0, max: 1.2, step: 0.01, label: 'Cover' },
    uCore: { type: 'color', value: '#0c2a30', label: 'Cool core' },
    uFluff: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Fluffy rim' },
    uGlow: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Glow through leaves' },
    uSway: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Breeze' },
    uOutlineColor: { type: 'color', value: '#0c1a14', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform vec3 uLeaf;
uniform vec3 uShade;
uniform vec3 uBlush;
uniform vec3 uFlower;
uniform vec3 uWater;
uniform float uFlowers;
uniform float uCover;
uniform vec3 uCore;
uniform float uFluff;
uniform float uGlow;
uniform float uSway;
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

// ---- fluffy leaf kit (shared by the 'Leaves' family; self-contained in each file) ----
// A fluffy heap of leaves in two scales of jittered 3D cells, both in object space so they stick to
// the surface. PUFFS: a few big soft balls of uneven size. The pixel borrows its normal from the
// sphere it lies on, so the surface shades as a heap of cloud-like clumps whatever the mesh
// underneath: a warm bright crown on each, falling off to a cool saturated core in the crevices.
// LEAVES: big plump cards lying on the puffs in two layers, fanned out from the puff's centre. Each
// one is tipped to the puff's curvature where it sits and pillowed across its width, so it catches
// the light as one soft facet; its outline is this shader's species. Leaves poke past the puff
// edges, which makes the fluffy outline; the rim fades to a lighter, airier tone.
vec3 gNo;        // object-space surface normal
vec3 gPc;        // centre of the pixel's puff
vec3 gPr;        // its three randoms
float gW;        // 1 at the puff's crown .. 0 at its edge (negative outside every puff)
float gW2;       // the runner-up puff, for the creases where two meet
float gTop;      // -1 at the foot of the puff .. 1 at its top (object y)

// a soft pointed card: tip at +x, a = half length, b = half width; 1 at the centre, 0 at the edge
float card(vec2 uv, float a, float b) {
  vec2 k = vec2(uv.x / a, uv.y / (b * (1.0 - 0.4 * uv.x / a)));
  return 1.0 - dot(k, k);
}
// winding stems: the iso-lines of a noise field
float vine(vec3 q, float wid) {
  return 1.0 - smoothstep(wid * 0.5, wid, abs(vnoise(q + 7.1) - 0.5));
}

// this shader's leaf: uv in leaf-cell units (stalk toward -x, tip toward +x), fr = three randoms.
// Returns how far inside the outline the point is (> 0 inside, roughly 1 at the middle; add 1 to win
// over its neighbours); info.x = kind, info.yz = whatever the colouring needs.
float leaf(vec2 uv, vec3 fr, out vec3 info) {

  float rr = length(uv), th = atan(uv.y, uv.x);
  if (fr.x < uFlowers * 0.10 && gW > 0.25) {
    // a water lily: two rings of pointed petals round a yellow heart
    float R = 0.56 * (0.50 + 0.50 * pow(abs(cos(th * 4.0 + fr.y * 6.0)), 0.7));
    float R2 = 0.34 * (0.50 + 0.50 * pow(abs(sin(th * 4.0 + fr.y * 6.0)), 0.7));
    info = vec3(1.0, rr, step(rr, R2));
    return 1.0 - rr / max(R, R2) + step(rr, max(R, R2));
  }
  float r = rr / (0.60 + 0.08 * fr.z);
  float slit = (3.1416 - abs(th)) * rr * 9.0 - 0.25;                                        // the wedge cut to the middle
  info = vec3(0.0, r, th);
  return min(1.0 - r * r, slit);

}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  mat3 M = mat3(modelMatrix);
  gNo = normalize(Ng * M);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 q = vObjPos * uScale * 1.0 + vec3(0.31, 0.17, 0.5);
  vec3 up = vec3(0.0, 1.0, 0.0);

  // puffs: the nearest two of the eight cells around the pixel
  vec3 b = floor(q - 0.5);
  gW = -4.0; gW2 = -4.0; gPc = q - gNo; gPr = vec3(0.5);
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 r = hash33(c);
    if (hash13(c + 5.5) > uCover + 0.5 * (hash13(floor(c * 0.5) + 9.5) - 0.5)) continue;                // gaps, in patches
    vec3 ctr = c + 0.5 + (r - 0.5) * 0.6 + uSway * 0.03 * sin(uTime * (0.6 + 0.6 * r.x) + 6.283 * r.yzx);   // puffs bob in the breeze
    vec3 dd = q - ctr;
    float R = 0.76 * (0.68 + 0.37 * r.z);
    float w = 1.0 - dot(dd, dd) / (R * R);
    if (w > gW) { gW2 = gW; gW = w; gPc = ctr; gPr = r; } else if (w > gW2) gW2 = w;
  }
  vec3 radial = q - gPc;
  radial -= gNo * dot(radial, gNo);
  gTop = dot(radial, up) / 0.76;

  // leaves: the top layer's strongest card, or failing that the layer tucked underneath
  vec3 tq = q * 2.6;
  float e = -4.0, under = 0.0;
  vec3 info = vec3(0.0), fr = vec3(0.5), fA = vec3(1.0, 0.0, 0.0), fS = vec3(0.0, 1.0, 0.0), fC = q;
  vec2 fuv = vec2(0.0);
  for (int l = 0; l < 2; l++) {
    if (l == 1 && e > 0.03) break;
    vec3 sh = float(l) * vec3(0.5, 0.37, 0.61);
    vec3 tl = tq + sh;
    b = floor(tl - 0.5);
    for (int k = 0; k < 2; k++)
    for (int j = 0; j < 2; j++)
    for (int i = 0; i < 2; i++) {
      vec3 c = b + vec3(float(i), float(j), float(k));
      vec3 r = hash33(c + float(l) * 3.7);
      vec3 ctr = c + 0.5 + (r - 0.5) * 0.7;
      vec3 dd = tl - ctr;
      vec3 cq = (ctr - sh) / 2.6;
      vec3 rad = cq - gPc;
      vec3 a = r.yzx - 0.5;
      a -= gNo * dot(a, gNo);
      a = normalize(a + vec3(1e-4, 2e-4, -1e-4));
      vec3 sd = cross(gNo, a);
      float fl = uSway * 0.16 * sin(uTime * (0.8 + 1.2 * r.x) + 6.283 * r.y);            // each one flutters
      float z = dot(dd, gNo);
      vec2 uv = vec2(dot(dd, a), dot(dd, sd));
      uv = uv * cos(fl) + vec2(uv.y, -uv.x) * sin(fl);
      vec3 inf;
      float ee = leaf(uv, r, inf) - z * z * 1.6;
      if (ee > e) { e = ee; info = inf; fr = r; fuv = uv; fA = a; fS = sd; fC = cq; under = float(l); }
    }
  }
  float prof = clamp(e - floor(max(e, 0.0)), 0.0, 1.0);        // the profile without its priority
  float px = length(fwidth(tq));
  float onLeaf = smoothstep(0.0, max(0.05, px * 1.5), e > 1.0 ? prof : e);   // the outline, kept crisp
  float plump = smoothstep(0.0, 0.5, e > 1.0 ? prof : e);
  float fuzz = vnoise(tq * 7.0);  // felt
  float feather = gW + (0.25 + 0.2 * uFluff) * (onLeaf - 0.5) + 0.10 * (fuzz - 0.5);
  float inP = smoothstep(-0.04, 0.18, feather);                 // inside a puff; whole leaves poke past its edge
  float dome = clamp(gW, 0.0, 1.0);
  float crease = smoothstep(0.0, 0.30, gW - max(gW2, 0.0));

  // normals: the puff's sphere, flattened into one facet per leaf, then pillowed across the leaf
  vec3 dn = q - gPc;
  dn -= 2.0 * min(dot(dn, gNo), 0.0) * gNo;
  vec3 dc = fC - gPc;
  dc -= 2.0 * min(dot(dc, gNo), 0.0) * gNo;
  vec3 ns = mix(normalize(dn + gNo * 0.2), normalize(dc + gNo * 0.2), 0.6 * onLeaf);
  vec3 nObj = mix(gNo, ns, 0.35 * inP);
  nObj += onLeaf * (fA * fuv.x * 0.15 + fS * fuv.y * 0.35);
  nObj += (fuzz - 0.5) * 0.12 * fA;
  vec3 N = normalize(normalize(nObj) * inverse(M));
  float upw = N.y * 0.5 + 0.5;

  vec3 alb = vec3(0.3);
  vec3 trans = vec3(0.9, 1.0, 0.35);
  float sheen = 0.0, thinLeaf = 0.5;

  {
    if (info.x > 0.5) {
      vec3 c = mix(vec3(1.0, 0.97, 0.95), uFlower, smoothstep(0.08, 0.45, info.y) * (1.0 - 0.45 * info.z));
      c *= 0.80 + 0.25 * smoothstep(0.0, 0.5, prof);
      c = mix(c, vec3(0.98, 0.78, 0.2), 1.0 - smoothstep(0.07, 0.12, info.y));
      alb = c; thinLeaf = 0.8; trans = vec3(1.0, 0.6, 0.7);
    } else {
      vec3 c = mix(uShade, uLeaf, 0.45 + 0.55 * fr.z) * (0.88 + 0.24 * gPr.x);
      c = mix(c, uBlush, step(0.78, fr.y) * (0.35 + 0.4 * smoothstep(0.3, 1.0, info.y)));  // older pads blush from the rim
      c *= 1.0 - 0.10 * pow(abs(cos(info.z * 9.0)), 12.0) * smoothstep(0.1, 0.5, info.y);  // radial veins
      c = mix(c, c * 1.35 + 0.03, smoothstep(0.80, 0.97, info.y));                         // the pale rolled rim
      alb = c; sheen = 0.5; thinLeaf = 0.2;
    }
  }

  alb *= 0.90 + 0.20 * fuzz;
  // a warm crown falling off to the cool core: down every puff's flank and deepest in the crevices;
  // each leaf darkens toward its edge and where it lies under another
  float dB = smoothstep(0.0, 0.6, dome);
  float depth = inP * mix(0.12, 1.0, dB) * mix(0.55, 1.0, crease) * onLeaf * mix(0.62, 1.0, plump) * mix(1.0, 0.62, under);
  vec3 coreC = uWater;
  vec3 a2 = mix(coreC, alb * mix(vec3(0.88, 0.98, 1.08), vec3(1.12, 1.04, 0.86), upw) * (0.70 + 0.52 * dB), depth);

  float form = smoothstep(-0.55, 0.45, dot(Ng, L));
  float wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
  wrap = wrap * wrap * (3.0 - 2.0 * wrap) * form;
  vec3 warm = uLightColor * vec3(1.10, 1.0, 0.84);
  vec3 amb = mix(vec3(0.20, 0.27, 0.33), vec3(0.50, 0.57, 0.60), upw);
  vec3 col = a2 * (amb + warm * wrap);
  // light soaking through the leaves: at the thin edges of the puffs, and everywhere from behind
  float thin = inP * (1.0 - smoothstep(0.0, 0.8, dome));
  float back = pow(max(dot(V, -L), 0.0), 2.0);
  col += alb * trans * uGlow * onLeaf * (thin * 0.45 * form + back * mix(0.25 + 0.75 * thin, 1.0, thinLeaf) * 0.6 * inP + thinLeaf * 0.25 * (1.0 - form)) * uLightColor;
  col += sheen * warm * wrap * pow(max(dot(N, normalize(L + V)), 0.0), 18.0) * 0.45 * onLeaf * inP * (0.4 + 0.6 * dB);
  // the fluffy rim: toward the silhouette the leaves fade into a lighter, airier tone
  float rim = pow(1.0 - max(dot(Ng, V), 0.0), 2.2);
  float rn = rim * (0.75 + 0.5 * onLeaf) + rim * (fuzz - 0.5) * 1.0;
  vec3 airy = mix(alb, vec3(0.72, 0.86, 0.80), 0.40) * (amb * 1.35 + warm * (0.30 + 0.55 * wrap));
  col = mix(col, airy, smoothstep(0.22, 0.85, rn) * min(uFluff, 1.5) * 0.7);

  {
    // open water between the rafts: dark and glossy, mirroring a soft sky, ripples drifting slowly
    float wat = 1.0 - inP * onLeaf;
    vec3 rq = q * 5.0 + vec3(0.0, 0.0, uTime * 0.15);
    vec3 wn = normalize(Ng + 0.10 * (vec3(vnoise(rq), vnoise(rq + 3.3), vnoise(rq + 6.6)) - 0.5));
    float fres = pow(1.0 - max(dot(wn, V), 0.0), 5.0);
    vec3 refl = mix(vec3(0.03, 0.06, 0.07), vec3(0.22, 0.32, 0.38), smoothstep(-0.2, 0.9, reflect(-V, wn).y));
    vec3 wc = uWater * (0.5 + 0.5 * smoothstep(-0.6, 0.1, gW)) * (amb + 0.4 * warm * form);     // greener, shallower near a raft
    wc = mix(wc, refl, 0.10 + 0.5 * fres);
    wc += uLightColor * pow(max(dot(wn, normalize(L + V)), 0.0), 220.0) * 1.2 * form;
    wc *= 0.55 + 0.45 * smoothstep(0.25, -0.35, gW);                                         // the rafts shade the water beside them
    col = mix(col, wc, wat);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
