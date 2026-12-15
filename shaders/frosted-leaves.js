import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'frosted-leaves',
  name: 'Frosted Leaves',
  family: 'Shenandoah: water & ice',
  tagline: 'Hoarfrost on the forest floor: drifts of fallen oak, maple and beech leaves, every rim and vein fringed with white crystals',
  concepts: ['oak, maple and beech outlines as decals in 3D cells, stacked by layer and gathered in drifts', 'cast shadows (second lookup toward the light) + contact darkness under overlaps', 'curled leaf height + raised veins as a derivative bump', 'hoarfrost needle fringe inside and past every rim, on veins, sugar on exposed tops', 'time-twinkling crystal glints', 'wrapped diffuse + frost translucency'],
  perf: 'Moderate: two lookups of 8 leaf cells each (shape, veins, overlap distances) and a few value-noise lookups.',
  background: '#1d1a17',
  floor: { uScale: 0.75, uFrost: 0.7 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uFrost: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Frost' },
    uLobes: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Lobe depth' },
    uCurl: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Curl and shadow' },
    uSparkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Sparkle' },
    uLeaf: { type: 'color', value: '#7c4720', label: 'Leaf brown' },
    uOutlineColor: { type: 'color', value: '#120e0b', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uFrost;
uniform float uLobes;
uniform float uCurl;
uniform float uSparkle;
uniform vec3 uLeaf;
uniform mat4 modelMatrix;

vec3 gT;   // surface frame (object space) the leaves lie in
vec3 gB;
vec3 gCellPos[8];
vec3 gCellId[8];
void cellsPrepare(vec3 x) {
  vec3 b = floor(x - 0.5);
  int n = 0;
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    gCellId[n] = c;
    gCellPos[n] = c + 0.5 + (hash33(c) - 0.5) * 0.5;
    n++;
  }
}

struct Leaf {
  float cover;   // 1 inside the top leaf
  float layer;   // stacking order of that leaf
  float u;       // along the midrib, -1 stem .. 1 tip
  float v;       // across, -1 .. 1
  float edge;    // distance inside the top leaf's rim (cell units)
  float vein;    // 1 on its veins
  float kind;    // 0 oak, 1 maple, 2 beech
  float over;    // distance to the rim of a higher leaf, seen from outside it (overlap shadows)
  float out_;    // distance to the nearest rim from outside, for frost needles past the edge
  vec3 rnd;
};

float gDrift;   // leaves lie in drifts: low-frequency density, once per pixel

// one leaf in its own frame: x = signed distance inside the rim, y = u, z = v, w = vein
vec4 leafShape(vec2 lp, vec3 rnd, float kind, float len) {
  if (kind < 0.5) {
    // white oak: rounded lobes, alternating sides, narrowing to the stem
    float wid = len * (0.50 + 0.12 * rnd.z);
    float u = lp.x / len, v = lp.y / wid;
    float lobe = 1.0 - uLobes * 0.42 * (1.0 - abs(cos((u + 1.0) * 3.1416 * 2.3 + (v > 0.0 ? 0.0 : 0.9))));
    float hw = sqrt(max(1.0 - u * u, 0.0)) * lobe * smoothstep(-1.05, -0.55, u) * mix(1.0, 0.75, smoothstep(0.3, 1.0, u));
    float mid = 1.0 - smoothstep(0.02, 0.06, abs(v));
    float lat = 1.0 - smoothstep(0.03, 0.08, abs(fract((u - abs(v) * 0.9) * 2.3 + 0.5) - 0.5));
    return vec4((hw - abs(v)) * wid, u, v, max(mid, lat * 0.6 * smoothstep(0.95, 0.5, abs(v))));
  } else if (kind < 1.5) {
    // maple: five pointed lobes around the stem, veins running out to each point
    float r = length(lp) / len;
    float th = atan(lp.y, lp.x);
    float c = abs(cos(2.5 * th));
    float R = 0.82 * (0.42 + 0.58 * mix(1.0, pow(c, 0.7), uLobes)) * smoothstep(3.1, 2.6, abs(th));
    R *= 0.92 + 0.08 * abs(sin(th * 14.0));                       // small teeth
    float vein = (1.0 - smoothstep(0.004, 0.012, abs(sin(2.5 * th)) * r * len)) * step(r, R) * smoothstep(0.03, 0.1, r);
    return vec4((R - r) * len, lp.x / len, lp.y / len, vein);
  }
  // beech: a pointed oval with a fine-toothed rim and straight parallel veins
  float wid = len * 0.40;
  float u = lp.x / len, v = lp.y / wid;
  float hw = sqrt(max(1.0 - u * u, 0.0)) * mix(1.0, 0.7, smoothstep(0.2, 1.0, u)) * (0.96 + 0.04 * sin(u * 45.0));
  float mid = 1.0 - smoothstep(0.02, 0.05, abs(v));
  float lat = 1.0 - smoothstep(0.03, 0.07, abs(fract(u * 4.5 - abs(v) * 0.7) - 0.5));
  return vec4((hw - abs(v)) * wid, u, v, max(mid, lat * 0.6 * smoothstep(0.95, 0.4, abs(v))));
}

Leaf leaves(vec3 p, bool full) {
  Leaf L;
  L.cover = 0.0; L.layer = -1.0; L.u = 0.0; L.v = 0.0; L.edge = 0.0; L.vein = 0.0; L.kind = 0.0;
  L.over = 9.0; L.out_ = 9.0; L.rnd = vec3(0.0);
  float eds[8];
  float lays[8];
  for (int n = 0; n < 8; n++) {
    vec3 rnd = hash33(gCellId[n] * 1.7 + 0.3);
    vec3 r2 = hash33(gCellId[n] * 2.3 + 1.9);
    // drifts: a leaf only lands where the drift is deep enough
    float present = step(r2.x, gDrift);
    vec3 d = p - gCellPos[n];
    vec2 lp = vec2(dot(d, gT), dot(d, gB));
    float a = rnd.x * 6.2832;
    float ca = cos(a), sa = sin(a);
    lp = vec2(ca * lp.x + sa * lp.y, -sa * lp.x + ca * lp.y);
    float kind = r2.y < 0.55 ? 0.0 : (r2.y < 0.82 ? 1.0 : 2.0);
    float len = (0.50 + 0.22 * rnd.y) * (kind == 1.0 ? 0.85 : 1.0);
    vec4 sh = leafShape(lp, rnd, kind, len);
    float stem = (1.0 - smoothstep(0.012, 0.02, abs(lp.y))) * step(-1.3 * len, lp.x) * step(lp.x, -0.8 * len);
    float ed = mix(-1.0, max(sh.x, stem > 0.5 ? 0.001 : -1.0), present);
    float layer = rnd.z + 0.25 * rnd.y;
    eds[n] = ed; lays[n] = layer;
    if (ed >= 0.0 && layer > L.layer) {
      L.cover = 1.0; L.layer = layer; L.u = sh.y; L.v = sh.z; L.edge = ed; L.vein = sh.w; L.kind = kind; L.rnd = rnd;
    }
  }
  if (full) {
    for (int n = 0; n < 8; n++) {
      if (eds[n] < 0.0 && eds[n] > -0.9) {
        L.out_ = min(L.out_, -eds[n]);
        if (lays[n] > L.layer) L.over = min(L.over, -eds[n]);
      }
    }
  }
  return L;
}

vec3 bumpN(vec3 N, float h, float k) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - k * g);
}

void main() {
  NPR s = nprSetup();
  vec3 q = vObjPos * uScale * 1.5 + vec3(0.21, 0.43, 0.17);
  vec3 no = normalize(vObjNormal);
  gT = normalize(cross(no, normalize(vec3(0.37, 0.83, 0.42))) + 1e-5);
  gB = cross(no, gT);
  cellsPrepare(q);
  gDrift = smoothstep(0.25, 0.75, 0.7 * vnoise(q * 0.45 + 1.0) + 0.3 * vnoise(q * 1.1 + 4.0)) * 0.85 + 0.15;
  float px = length(fwidth(q));
  float fine = 1.0 - smoothstep(0.012, 0.045, px);

  Leaf L = leaves(q, true);
  // cast shadow: is a higher leaf between this point and the light?
  mat3 inv = inverse(mat3(modelMatrix));
  vec3 Lo = normalize(inv * s.L);
  vec3 Lt = Lo - no * dot(Lo, no);
  Leaf S = leaves(q + Lt * 0.06 * uCurl, false);
  float shade = (S.cover > 0.5 && S.layer > L.layer + 0.001) ? 1.0 : 0.0;
  shade *= step(0.0, dot(s.N, s.L));
  // contact darkness right where a higher leaf overlaps this one (or the litter)
  float contact = 1.0 - smoothstep(0.0, 0.07, L.over);

  // ---- the ground between the drifts: dark soil and rotted fragments ----
  float n1 = vnoise(q * 5.0), n2 = vnoise(q * 15.0);
  vec3 litter = vec3(0.075, 0.050, 0.032) * (0.6 + 0.6 * n1) * (0.8 + 0.4 * n2 * fine);

  // ---- leaf colour by species: oak browns, faded maple orange-red, pale coppery beech ----
  vec3 rnd = L.rnd;
  vec3 tone = uLeaf * mix(vec3(1.0), vec3(0.62, 0.52, 0.42), rnd.y);
  if (L.kind > 0.5 && L.kind < 1.5) tone = mix(vec3(0.26, 0.085, 0.03), vec3(0.30, 0.16, 0.045), rnd.y);
  if (L.kind > 1.5) tone = mix(vec3(0.30, 0.19, 0.10), vec3(0.24, 0.14, 0.07), rnd.y);
  float blot = vnoise(q * 6.0 + rnd * 4.0);
  tone *= 0.78 + 0.4 * blot;
  float vein = L.vein;
  tone = mix(tone, tone * 1.2 + 0.02, vein * 0.4);
  vec3 alb = mix(litter, tone, L.cover);
  alb *= mix(0.6, 1.0, smoothstep(0.0, 1.0, L.layer) * L.cover + (1.0 - L.cover) * 0.7);
  alb *= 1.0 - 0.6 * contact;

  // ---- hoarfrost: a white needle fringe along every rim (inside and just past it), along the veins,
  // and a sugar of crystals over the exposed tops. None where a higher leaf shelters the surface. ----
  float crystals = vnoise(q * 60.0) * 0.4 + vnoise(q * 18.0) * 0.6;
  float rimIn = (1.0 - smoothstep(0.015, 0.085, L.edge)) * L.cover;
  float rimOut = (1.0 - smoothstep(0.0, 0.05, L.out_)) * (1.0 - L.cover);
  float needles = smoothstep(0.35, 0.65, crystals);
  float sugarAmt = uFrost * mix(0.3, 0.72, L.cover * smoothstep(0.0, 1.0, L.layer));
  float sugar = smoothstep(1.0 - sugarAmt, 1.0 - sugarAmt * 0.6, crystals);
  float frost = uFrost * (rimIn * (0.85 + 0.3 * needles) + rimOut * needles * 0.9 + vein * L.cover * 0.4) + sugar * 0.8;
  frost = clamp(frost, 0.0, 1.0) * (1.0 - 0.85 * contact) * mix(1.0, 0.5, shade);
  vec3 ice = vec3(0.84, 0.87, 0.91) * (0.88 + 0.18 * crystals);
  alb = mix(alb, ice, frost * mix(0.6, 1.0, fine));

  // ---- shape: leaves curl up at the rims and stand proud of the pile ----
  float curl = L.cover * (L.layer * 0.4 + 0.35 * L.v * L.v + 0.06 * vein);
  vec3 N = bumpN(s.N, curl * uCurl + crystals * 0.2 * frost, 0.012);

  float wrap = 0.3;
  float dif = clamp((dot(N, s.L) + wrap) / (1.0 + wrap), 0.0, 1.0) * smoothstep(-0.3, 0.25, s.ndl);
  dif *= 1.0 - 0.75 * shade;
  float occ = mix(0.5, 1.0, L.cover * smoothstep(0.0, 0.8, L.layer + 0.2)) * (1.0 - 0.5 * contact);
  vec3 amb = mix(vec3(0.16, 0.13, 0.11), vec3(0.34, 0.37, 0.42), N.y * 0.5 + 0.5) * occ;
  vec3 col = alb * (amb + dif * uLightColor);
  col += frost * vec3(0.7, 0.8, 0.95) * uLightColor * 0.2 * pow(max(dot(-s.L, s.V), 0.0), 3.0);

  // ---- glints: individual crystals flash on their own beat ----
  vec3 gc = floor(q * 90.0);
  float gh = hash13(gc + 0.37);
  float beat = 0.5 + 0.5 * sin(uTime * (1.0 + 3.0 * gh) + gh * 40.0);
  vec3 fN = normalize(N + (hash33(gc + 1.3) - 0.5) * 1.2);
  vec3 H = normalize(s.L + s.V);
  float glint = step(0.85, gh) * pow(max(dot(fN, H), 0.0), 40.0) * beat * frost * fine;
  col += glint * uLightColor * 3.0 * uSparkle * (1.0 - 0.8 * shade);
  col += uLightColor * pow(max(dot(N, H), 0.0), 16.0) * 0.03 * L.cover * (1.0 - shade);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
