import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'roadcut-icicles',
  name: 'Roadcut Icicles',
  family: 'Shenandoah: water & ice',
  tagline: 'A Skyline Drive roadcut in January: rippled frozen-seep curtains with icicle fringes along the ledges, milky blue-white over dark greenstone',
  concepts: ['frozen-seep curtains: lobed, rippled sheets as a height field', 'icicle fringes as tapered columns along the ledges', 'parallax relief march with self-shadowing', 'fake depth: dark blue cores, bright thin edges, soft fresnel, wide-wrap scattering', 'a sharp highlight stripe down each icicle', 'frosty matte growth bands + trapped bubbles', 'subdued reflections with twinkling glints'],
  perf: 'Moderate: up to 13 height samples (two icicle layers, two hashes each; the angle is linearised once per pixel) and a few value-noise lookups.',
  background: '#1e252d',
  floor: { uScale: 0.8, uDepth: 0.7, uSeep: 0.38 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Ice depth' },
    uLength: { type: 'float', value: 0.85, min: 0.1, max: 1, step: 0.01, label: 'Icicle length' },
    uSeep: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Frozen seeps' },
    uBlue: { type: 'color', value: '#5f9cc4', label: 'Thick-ice blue' },
    uRock: { type: 'color', value: '#4d544b', label: 'Greenstone' },
    uSparkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Glints' },
    uOutlineColor: { type: 'color', value: '#0d1116', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uLength;
uniform float uSeep;
uniform vec3 uBlue;
uniform vec3 uRock;
uniform float uSparkle;

#define RELIEF_STEPS 7
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 3.5
#define RELIEF_EPS 0.012
// ---- relief kit (shared by the Heightened materials family; self-contained in each file) ----
// The material is a solid 3D height field in object space. The view ray is marched a little way
// under the surface until it meets that field (parallax occlusion without UVs or vertex
// displacement), a second short march toward the light gives self-shadowing, and the gradient
// of the field gives the relief normal.
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

float heightAt(vec3 p);     // this material's height, 0 (deepest) .. 1 (top), in pattern space

struct Relief {
  vec3 p;        // pattern-space point the view ray lands on
  float h;       // height there
  vec3 N;        // world relief normal
  vec3 Ng;       // world geometric normal
  vec3 V;
  vec3 L;
  vec3 H;
  float shadow;  // 1 lit .. 0 inside a cast shadow
  float px;      // pattern units per pixel (for fading fine detail)
};

// how far the view ray slides sideways (pattern space) on its way down to full depth
vec3 reliefSlide(float depth) {
  mat3 M = mat3(modelMatrix);
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 No = normalize(Ng * M);
  vec3 Vo = normalize(inverse(M) * normalize(cameraPosition - vWorldPos));
  return -Vo * (depth / max(dot(Vo, No), 0.3));
}

Relief reliefMarch(vec3 q0, float depth) {
  Relief r;
  mat3 M = mat3(modelMatrix);
  mat3 inv = inverse(M);
  r.Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) r.Ng = -r.Ng;
  r.V = normalize(cameraPosition - vWorldPos);
  r.L = normalize(uLightPos - vWorldPos);
  r.H = normalize(r.L + r.V);
  r.px = length(fwidth(q0));
  vec3 No = normalize(r.Ng * M);
  vec3 Vo = normalize(inv * r.V);
  vec3 Lo = normalize(inv * r.L);

  // view march: f is the depth fraction, 0 at the surface, 1 at full depth
  vec3 sv = -Vo * (depth / max(dot(Vo, No), 0.3));
  // fewer steps where the whole relief is only a pixel or two deep on screen
  float deepPx = depth / max(r.px, 1e-5);
  int steps = clamp(int(deepPx * 1.5), 2, RELIEF_STEPS);
  float fPrev = 0.0, f = 0.0;
  for (int i = 1; i <= steps; i++) {
    f = float(i) / float(steps);
    if (1.0 - heightAt(q0 + sv * f) - f <= 0.0) {
      // two bisections pin the hit down, so cliffs don't show the march steps
      for (int k = 0; k < 2; k++) {
        float m = 0.5 * (fPrev + f);
        if (1.0 - heightAt(q0 + sv * m) - m <= 0.0) f = m; else fPrev = m;
      }
      f = 0.5 * (fPrev + f);
      break;
    }
    fPrev = f;
  }
  r.p = q0 + sv * f;
  r.h = heightAt(r.p);

  // relief normal from the height gradient, tangent part only
  vec2 e = vec2(RELIEF_EPS, 0.0);
  vec3 g3 = (vec3(heightAt(r.p + e.xyy), heightAt(r.p + e.yxy), heightAt(r.p + e.yyx)) - r.h) / e.x;
  g3 -= No * dot(g3, No);
  r.N = normalize(normalize(No - g3 * depth) * inv);

  // self-shadow: climb from the hit point toward the light and see what stands in the way
  float cl = dot(Lo, No);
  float occ = 0.0;
  if (cl > 0.0 && deepPx > 2.0) {
    vec3 lv = Lo * (depth / max(cl, 0.3));
    float df = 1.0 - r.h;
    for (int j = 1; j <= RELIEF_SHADOW_STEPS; j++) {
      float c = df * float(j) / float(RELIEF_SHADOW_STEPS);
      occ = max(occ, (heightAt(r.p + lv * c) - r.h - c) / (0.35 + c));
    }
  }
  r.shadow = 1.0 - clamp(occ * RELIEF_SHADOW_HARD, 0.0, 1.0);
  return r;
}

// wrapped diffuse with the relief shadow and the form's own terminator
float reliefDiffuse(Relief r, float wrap) {
  float d = clamp((dot(r.N, r.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.25, 0.25, dot(r.Ng, r.L));
  return d * form * mix(1.0, r.shadow, form);
}
// hemisphere ambient on a normal bent back toward the open side in cavities
vec3 reliefAmbient(Relief r, float cavity, vec3 sky, vec3 ground) {
  vec3 nb = normalize(mix(r.Ng, r.N, cavity));
  return mix(ground, sky, nb.y * 0.5 + 0.5) * cavity;
}
// how much direct light reaches the relief surface (for highlights)
float reliefLit(Relief r) {
  return max(dot(r.N, r.L), 0.0) * r.shadow * smoothstep(-0.1, 0.2, dot(r.Ng, r.L));
}
// ---- end relief kit ----

const float TAU = 6.2831853;
float gCols;    // icicles around the object (a whole number, so the ring closes)
float gHang;    // 1 on walls, 0 on tops (icicles only hang from walls)
float gSeep;    // frozen sheet cover, once per pixel
float gRock;
vec3 gQ0;       // where the march starts
float gU0;      // angle coordinate there, and its gradient (atan once per pixel, linear after)
vec3 gGradU;

float gSF;      // seep field: where water ran down the cut before it froze
float gLobe;    // flowing lobes inside a curtain
float gLedge;   // smooth wander of the ledge lines

// x = ice thickness 0..1, y = distance from the icicle's axis (0 centre .. 1 edge)
vec2 icicle(vec3 p, float shift) {
  float u = gU0 + dot(gGradU, p - gQ0) + shift;
  float ci = floor(u);
  float xl = fract(u) - 0.5;
  float yb = p.y * 0.62 + shift * 0.37 + gLedge;                // the ledge line wanders smoothly, no per-column steps
  float ti = floor(yb);
  float s = 1.0 - fract(yb);                                   // 0 at the ledge, 1 at the next one down
  vec3 rnd = hash33(vec3(mod(ci, gCols), ti, shift * 3.0 + 1.0));
  float len = uLength * (0.25 + 0.75 * rnd.x * rnd.x);
  float w = 0.22 + 0.24 * rnd.y;
  float hw = w * pow(clamp(1.0 - s / max(len, 0.05), 0.0, 1.0), 0.9);
  float es = (xl - (rnd.z - 0.5) * 0.15) / max(hw, 1e-3);      // signed: -1 left flank .. 1 right flank
  float e = abs(es);
  float th = max(1.0 - e * e, 0.0) * smoothstep(0.0, 0.04, hw);     // a rounded column with soft flanks
  th *= step(0.25, rnd.z + 0.1);
  // the frozen lip along the ledge the fringe grows from
  float drape = (1.0 - smoothstep(0.02, 0.10 + 0.06 * rnd.x, s)) * smoothstep(0.0, 0.025, s) * 0.55;
  th = max(th, drape);
  return vec2(th * gHang * smoothstep(0.40, 0.52, gSF), es);       // fringes hang where the seeps ran
}
float heightAt(vec3 p) {
  float a = icicle(p, 0.0).x;
  float b = icicle(p, 0.5).x * 0.85;
  float ice = max(a, b);
  // curtains: rippled sheets that bulge in flowing lobes
  float rip = sin(p.y * 26.0 + gSF * 8.0 + gLobe * 3.0);
  float sheet = gSeep * (0.30 + 0.30 * gLobe + 0.035 * rip);
  return clamp(0.08 + 0.16 * gRock + 0.72 * max(ice, sheet), 0.0, 1.0);
}

vec3 bumpN(vec3 N, float h, float k) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - k * g);
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.0 + vec3(0.0, 0.29, 0.0);
  gCols = floor(16.0 * uScale + 0.5);
  gHang = 1.0 - smoothstep(0.45, 0.8, normalize(vWorldNormal).y);   // gravity decides where icicles can hang
  gRock = vnoise(q0 * 1.4);
  gQ0 = q0;
  gU0 = (atan(q0.z, q0.x) / TAU + 0.5) * gCols;
  gGradU = vec3(-q0.z, 0.0, q0.x) / max(dot(q0.xz, q0.xz), 1e-4) / TAU * gCols;
  // broad seep curtains: long down the wall, patchy across it
  gSF = 0.65 * vnoise(vec3(q0.x * 0.8, q0.y * 0.20, q0.z * 0.8) + 2.0) + 0.35 * vnoise(vec3(q0.x * 2.2, q0.y * 0.5, q0.z * 2.2));
  gLobe = vnoise(vec3(q0.x * 3.2, q0.y * 0.7, q0.z * 3.2) + 5.0);
  gLedge = 0.6 * vnoise(vec3(q0.x * 0.9, 0.0, q0.z * 0.9) + 7.0);
  float sfE = gSF + (uSeep - 0.5) * 0.5;
  gSeep = smoothstep(0.56, 0.62, sfE + 0.08 * (gLobe - 0.5));

  Relief r = reliefMarch(q0, 0.30 * uDepth);
  float fine = 1.0 - smoothstep(0.01, 0.04, r.px);
  vec2 ia = icicle(r.p, 0.0);
  vec2 ib = icicle(r.p, 0.5);
  ib.x *= 0.85;
  vec2 ic = ia.x >= ib.x ? ia : ib;
  float sheetT = gSeep * (0.30 + 0.30 * gLobe);
  float th = max(ic.x, sheetT);
  float iceMask = smoothstep(0.0, 0.06, th);
  float onIcicle = smoothstep(-0.02, 0.02, ic.x - sheetT);

  // ---- rock: dark jointed greenstone, damp, quiet ----
  float mott = vnoise(r.p * 3.0);
  vec3 rock = uRock * (1.0 + 0.5 * mott) * (0.9 + 0.3 * gRock);
  float joint = 1.0 - smoothstep(0.0, 0.03, abs(vnoise(vec3(r.p.x * 1.2, r.p.y * 0.4, r.p.z * 1.2) + 4.0) - 0.5));
  rock *= 1.0 - 0.5 * joint;

  // ---- ice: milky blue-white, bluer where thick, brighter where thin, frosty matte bands ----
  float rip = 0.5 + 0.5 * sin(r.p.y * 26.0 + gSF * 8.0 + gLobe * 3.0);
  vec3 milk = vec3(0.17, 0.22, 0.27);
  vec3 deep = mix(milk, uBlue * 0.55, 0.6);
  // fake depth: the thick middle of a column or lobe looks deep and blue, its thin edges light up
  float ae = abs(ic.y);
  float depthLook = mix(smoothstep(0.08, 0.4, th), (1.0 - ae * ae) * smoothstep(0.1, 0.4, ic.x), onIcicle);
  vec3 edgeLit = vec3(0.28, 0.35, 0.41);
  vec3 coreDeep = mix(uBlue * vec3(0.20, 0.30, 0.40), vec3(0.06, 0.08, 0.10), 0.45);
  vec3 iceCol = mix(edgeLit, coreDeep, depthLook);
  iceCol = mix(rock * 0.9 + milk * 0.18, iceCol, smoothstep(0.03, 0.2, th));          // the thinnest film lets the rock through
  float frostBand = smoothstep(0.72, 0.95, rip) * smoothstep(0.45, 0.7, vnoise(r.p * 2.0 + 3.0)) * (1.0 - onIcicle);
  iceCol = mix(iceCol, vec3(0.40, 0.45, 0.50), frostBand * 0.5);
  // trapped bubbles
  vec3 bq = vec3(r.p.x, r.p.y * 0.5, r.p.z) * 22.0;
  vec3 bc = floor(bq);
  float bh = hash13(bc);
  float bub = (1.0 - smoothstep(0.10, 0.22, length(fract(bq) - 0.5 - (hash33(bc) - 0.5) * 0.4))) * step(0.85, bh) * iceMask * fine;
  iceCol = mix(iceCol, vec3(0.80, 0.86, 0.90), bub * 0.6);
  vec3 alb = mix(rock, iceCol, iceMask);
  float cav = mix(0.55, 1.0, smoothstep(0.05, 0.5, r.h));         // never zero: low rock still sees the sky
  alb *= mix(0.6, 1.0, max(cav, iceMask));

  vec3 N = bumpN(r.N, rip * iceMask * 0.15 + mott * (1.0 - iceMask), 0.0016 * fine + 0.0005);
  vec3 Ns = normalize(mix(N, r.Ng, 0.45 * iceMask));               // light scattered inside the ice softens the shading

  // soft, scattered light in the ice: wide wrap, a glow that does not need the sun
  float wrap = mix(0.1, 0.8, iceMask);
  float d = clamp((dot(Ns, r.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.3, 0.25, dot(r.Ng, r.L));
  float dif = d * form * mix(1.0, r.shadow, form * (1.0 - 0.5 * iceMask));
  vec3 amb = reliefAmbient(r, max(cav, iceMask), vec3(0.32, 0.37, 0.44), vec3(0.20, 0.21, 0.22));
  vec3 col = alb * (amb + dif * uLightColor);
  float thinGlow = iceMask * (1.0 - depthLook);
  col += edgeLit * uLightColor * 0.10 * thinGlow * (0.4 + 0.6 * form);
  float back = pow(max(dot(-r.L, r.V), 0.0), 2.0);
  col += iceMask * mix(uBlue, vec3(0.80, 0.88, 0.94), 0.5 + 0.5 * thinGlow) * uLightColor * back * 0.35;

  // ---- surface: subdued reflections, small sharp highlights, glints ----
  float lit = max(dot(N, r.L), 0.0) * r.shadow * smoothstep(-0.1, 0.2, dot(r.Ng, r.L));
  float ndh = max(dot(N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(N, r.V), 0.0), 5.0);
  vec3 R = reflect(-r.V, N);
  vec3 sky = mix(vec3(0.18, 0.21, 0.26), vec3(0.60, 0.68, 0.78), smoothstep(-0.2, 0.8, R.y));
  float gloss = iceMask * (1.0 - 0.8 * frostBand);
  col += gloss * (uLightColor * pow(ndh, 160.0) * 0.5 * lit + fres * 0.10 * edgeLit);
  // each icicle is a glassy cylinder: a sharp highlight runs down the flank facing the light
  vec3 Th = normalize(cross(vec3(0.0, 1.0, 0.0), r.Ng) + vec3(1e-4, 0.0, 0.0));
  float side = dot(Th, normalize(r.L + r.V));
  float stripe = 1.0 - smoothstep(0.0, 0.10, abs(ic.y - 0.45 * sign(side + 1e-3)));
  col += onIcicle * iceMask * stripe * smoothstep(0.1, 0.4, ic.x) * uLightColor * (0.25 + 0.6 * max(dot(r.Ng, r.L), 0.0) + 0.4 * back);
  col += (1.0 - iceMask) * (uLightColor * pow(ndh, 30.0) * 0.04 * lit + 0.02 * fres * sky);   // damp rock
  vec3 gc = floor(r.p * 40.0);
  float gh = hash13(gc + 0.7);
  float beat = 0.5 + 0.5 * sin(uTime * (1.2 + 2.5 * gh) + gh * 50.0);
  vec3 fN = normalize(N + (hash33(gc + 2.0) - 0.5) * 0.7);
  col += iceMask * fine * step(0.94, gh) * beat * pow(max(dot(fN, r.H), 0.0), 80.0) * uLightColor * 1.6 * uSparkle;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
