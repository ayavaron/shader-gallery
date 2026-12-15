import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'spray-zone-moss',
  name: 'Spray-Zone Moss',
  family: 'Shenandoah: water & ice',
  tagline: 'Beside the falls: dripping, glistening bright green moss cushions and liverworts on black wet rock, drops running down the stone',
  concepts: ['moss cushions as a height field', 'parallax relief march with self-shadowing', 'fine strand bump from screen derivatives', 'wrapped + back-lit translucent moss', 'animated drops: beads that swell, runners that slide down', 'wet black rock with a flowing film sheen'],
  perf: 'Moderate: up to 13 height samples (one value-noise lookup each), a handful of detail lookups and two drop cells.',
  background: '#111813',
  floor: { uScale: 0.75, uDepth: 0.8, uMoss: 0.55 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Cushion depth' },
    uMoss: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Moss cover' },
    uDrips: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Drops' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Drip speed' },
    uMossColor: { type: 'color', value: '#3a6a20', label: 'Moss' },
    uLiverwort: { type: 'color', value: '#2d5a1a', label: 'Liverwort' },
    uOutlineColor: { type: 'color', value: '#070a08', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uMoss;
uniform float uDrips;
uniform float uSpeed;
uniform vec3 uMossColor;
uniform vec3 uLiverwort;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.03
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

float gRock;   // rock undulation, once per pixel
float gClump;  // cushions break into tufts
float gClump2; // second octave of the cushion outline, once per pixel
const mat3 ROT = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.80, 0.60);

// 0 = bare rock .. 1 = deep moss
float mossCover(vec3 p) {
  float m = vnoise(p * 1.1) * 0.6 + gClump2 * 0.4;
  return smoothstep(0.40, 0.66, m + (uMoss - 0.5) * 0.5);
}
float heightAt(vec3 p) {
  float c = mossCover(p);
  float dome = c * c * (3.0 - 2.0 * c);                     // a soft rounded shoulder, no cliff
  dome = pow(dome, 0.6) * (0.75 + 0.25 * gClump);
  return clamp(0.08 + 0.20 * gRock + 0.70 * dome, 0.0, 1.0);
}

vec3 bumpN(vec3 N, float h, float k) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - k * g);
}

void main() {
  vec3 q0 = vObjPos * uScale * 3.2 + vec3(0.21, 0.13, 0.37);
  float t = uTime * uSpeed;
  gRock = vnoise(q0 * 0.6 + 0.4);
  gClump = vnoise(q0 * 4.0 + 1.3);
  gClump2 = vnoise(q0 * 2.6 + 3.1);
  Relief r = reliefMarch(q0, 0.55 * uDepth);
  float fine = 1.0 - smoothstep(0.01, 0.045, r.px);
  float moss = mossCover(r.p);

  // ---- moss: star-tipped shoots, yellower at the sunlit tips, dark in the hollows ----
  // noise on rotated axes so the tufts don't line up with the lattice
  vec3 rp = ROT * r.p;
  float tuft = smoothstep(0.2, 0.8, vnoise(rp * 7.0));
  float s1 = vnoise(ROT * rp * 21.0);
  float s2 = vnoise(rp * 47.0);
  float strands = mix(0.5, smoothstep(0.2, 0.8, 0.6 * s1 + 0.4 * s2), fine);
  // deep green in the hollows of the cushion, yellow-green on the crowns and tips, browner at the thin edge
  float crown = smoothstep(0.35, 0.85, r.h);
  vec3 deep = uMossColor * vec3(0.45, 0.55, 0.50);
  vec3 tip = mix(uMossColor, vec3(0.13, 0.15, 0.03), 0.4);
  vec3 mossAlb = mix(deep, tip, clamp(crown * 0.55 + strands * 0.4 * tuft, 0.0, 1.0));
  mossAlb *= 0.60 + 0.40 * tuft;
  mossAlb = mix(mossAlb, vec3(0.055, 0.045, 0.020), (1.0 - smoothstep(0.1, 0.45, moss)) * 0.6);
  mossAlb = mix(mossAlb, mossAlb * vec3(0.85, 1.0, 0.7), smoothstep(0.4, 0.8, vnoise(r.p * 1.7 + 4.0)) * 0.5);

  // ---- liverwort: flat lobed thalli on the rock with a snakeskin of pores ----
  float lw = vnoise(r.p * 1.6 + 2.0);
  float liver = smoothstep(0.42, 0.50, lw) * (1.0 - smoothstep(0.05, 0.35, moss));
  float lobe = vnoise(r.p * 6.0 + 1.0);
  float pores = smoothstep(0.35, 0.6, abs(vnoise(r.p * 16.0) - 0.5) * 2.0);
  vec3 liverAlb = uLiverwort * (0.75 + 0.35 * lobe) * mix(1.0, 0.72, pores * fine);
  liver *= smoothstep(0.3, 0.45, lobe + 0.15);

  // ---- rock: almost black wet greenstone ----
  vec3 rockAlb = vec3(0.10, 0.104, 0.10) * (0.65 + 0.55 * vnoise(r.p * 4.0)) * (0.85 + 0.3 * gRock);
  vec3 alb = mix(rockAlb, liverAlb, liver);
  alb = mix(alb, mossAlb, smoothstep(0.02, 0.3, moss));
  float cav = smoothstep(0.05, 0.6, r.h);
  float isMoss = smoothstep(0.02, 0.3, moss);
  alb *= mix(mix(0.35, 1.0, cav), 0.85, (1.0 - isMoss) * 0.7);     // bare rock keeps its grey

  // ---- drops running down the rock ----
  float isMossEarly = smoothstep(0.1, 0.4, moss);
  vec3 no = normalize(vObjNormal);
  float u = abs(no.x) > abs(no.z) ? r.p.z : r.p.x;
  float cu = u * 3.2;
  float ci = floor(cu);
  vec3 cr = hash33(vec3(ci, 7.1, 2.3));
  float xl = (fract(cu) - 0.5) / 3.2;
  float v = fract((r.p.y + t * (0.25 + 0.35 * cr.x)) * 0.45 + cr.y);
  float run = step(0.15, cr.z) * uDrips;
  float headD = length(vec2(xl * 1.0, (v - 0.85) / 0.45 * 0.7));
  float head = (1.0 - smoothstep(0.045, 0.058, headD)) * run * (1.0 - isMossEarly);
  float trail = (1.0 - smoothstep(0.012, 0.022, abs(xl))) * smoothstep(0.85, 0.9, v) * (1.0 - smoothstep(0.9, 1.0, v)) * run;
  trail += (1.0 - smoothstep(0.012, 0.022, abs(xl))) * smoothstep(0.98, 0.86, v) * smoothstep(0.45, 0.84, v) * run * 0.6;
  // drop as a little lens: its own normal
  vec2 dq = vec2(xl, (v - 0.85) / 0.45 * 0.7) / 0.058;
  float dz = sqrt(max(1.0 - dot(dq, dq), 0.0));

  // ---- beads on the moss tips, swelling and letting go ----
  vec3 bq = r.p * 5.0;
  vec3 bc = floor(bq);
  vec3 br = hash33(bc + 0.3);
  vec3 bo = fract(bq) - 0.5 - (br - 0.5) * 0.5;
  float swell = fract(t * (0.12 + 0.2 * br.x) + br.y);
  float brad = 0.17 * smoothstep(0.0, 0.85, swell) * (1.0 - smoothstep(0.9, 1.0, swell));
  float bead = (1.0 - smoothstep(brad * 0.8, brad, length(bo))) * step(0.30, br.z) * isMoss * uDrips;
  vec3 bn = bo / max(brad, 1e-3);
  float bz = sqrt(max(1.0 - dot(bn, bn), 0.0));

  // ---- normals ----
  float film = vnoise(vec3(r.p.x * 3.0, r.p.y * 1.2 + t * 0.8, r.p.z * 3.0));
  vec3 N = bumpN(r.N, (strands + tuft) * isMoss + film * (1.0 - isMoss) * 0.4 + pores * liver * 0.3, 0.010 * fine + 0.003);
  float waterHere = max(max(head, trail * 0.6), bead);
  // drop normals bulge out of the surface like little lenses
  vec3 Ty = normalize(vec3(0.0, 1.0, 0.0) - N * N.y + vec3(1e-4, 0.0, 0.0));
  vec3 Tx = cross(Ty, N);
  vec3 hN = normalize(N * max(dz, 0.15) + (Tx * dq.x + Ty * dq.y) * 0.9);
  vec3 bW = mat3(modelMatrix) * bn;
  bW -= N * dot(bW, N);
  vec3 bN = normalize(N * max(bz, 0.15) + bW * 0.9);
  float hw = max(head, trail * 0.4);
  N = normalize(mix(mix(N, hN, hw), bN, bead));

  // ---- light ----
  float wrap = mix(0.15, 0.55, isMoss);
  float d = clamp((dot(N, r.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.3, 0.25, dot(r.Ng, r.L));
  float dif = d * form * mix(1.0, r.shadow, form);
  vec3 amb = reliefAmbient(r, mix(cav, 0.8, (1.0 - isMoss) * 0.6), vec3(0.36, 0.42, 0.42), vec3(0.12, 0.14, 0.11));
  vec3 col = alb * (amb + dif * 1.1 * uLightColor);
  // light glowing through moss from behind
  float back = pow(max(dot(-r.L, r.V), 0.0), 2.0);
  col += isMoss * uMossColor * vec3(0.9, 1.1, 0.5) * uLightColor * back * 0.35 * (0.5 + strands);

  // velvet sheen: the shoot tips catch light at grazing angles
  col += isMoss * vec3(0.55, 0.70, 0.25) * uLightColor * pow(1.0 - max(dot(N, r.V), 0.0), 2.5) * 0.25 * strands * max(dot(r.Ng, r.L), 0.0);

  // ---- gloss ----
  float lit = max(dot(N, r.L), 0.0) * r.shadow * smoothstep(-0.1, 0.2, dot(r.Ng, r.L));
  float ndh = max(dot(N, r.H), 0.0);
  float fres = pow(1.0 - max(dot(N, r.V), 0.0), 4.0);
  vec3 R = reflect(-r.V, N);
  vec3 sky = mix(vec3(0.12, 0.16, 0.13), vec3(0.62, 0.72, 0.78), smoothstep(-0.2, 0.8, R.y));
  float gloss = mix(1.0, 0.04, isMoss) + liver * 0.4;
  col += gloss * (uLightColor * (pow(ndh, 120.0) * 1.1 + pow(ndh, 20.0) * 0.06) * lit + (0.03 + 0.25 * fres) * sky * cav);
  // glinting droplets on the moss: tiny, twinkling
  float gl = hash13(floor(r.p * 40.0) + floor(t * 2.0) * 0.0);
  float tw = 0.5 + 0.5 * sin(t * 3.0 + gl * 40.0);
  col += isMoss * step(0.985, gl) * tw * fine * uLightColor * 1.2 * pow(max(dot(r.N, r.H), 0.0), 8.0) * r.shadow;
  // the drops themselves: dark lens, bright highlight, sky rim
  float dropSpec = pow(ndh, 200.0) * 2.5 * max(lit, 0.2);
  col = mix(col, col * 0.6 + sky * 0.25 * (1.0 - max(dz, bz)) + uLightColor * dropSpec, waterHere);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
