import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'epidote-veins',
  name: 'Epidote Veins',
  family: 'Shenandoah: rock',
  tagline: 'Grey-green greenstone shot through with pistachio-green epidote and milky quartz: veins that pinch, swell and cross, standing proud and a little glassy where freshly broken',
  concepts: ['three wandering vein sets through the solid (pinch and swell)', 'parallax relief march', 'self-shadowing toward the light', 'milky quartz with light scattered from inside', 'glassy vein / dull host specular split with fresnel', 'cavity occlusion + bent normal'],
  perf: 'Up to 13 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), each a few sines and three plane distances; the vein wander is sampled once per pixel.',
  background: '#101518',
  floor: { uScale: 0.6, uDepth: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uHost: { type: 'color', value: '#69756c', label: 'Greenstone' },
    uEpidote: { type: 'color', value: '#84925a', label: 'Epidote' },
    uQuartz: { type: 'color', value: '#bebcb5', label: 'Quartz' },
    uVeins: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Vein width' },
    uQuartzAmount: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Quartz share' },
    uFresh: { type: 'float', value: 0.35, min: 0, max: 1.5, step: 0.01, label: 'Fresh gloss' },
    uOutlineColor: { type: 'color', value: '#0c100e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uHost;
uniform vec3 uEpidote;
uniform vec3 uQuartz;
uniform float uVeins;
uniform float uQuartzAmount;
uniform float uFresh;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.015
#define RELIEF_GRAZE 0.3   // floor on the view slope: caps how far a grazing ray slides
#define RELIEF_REFINE 2   // bisections after the first hit
// cheap smooth lumps, 0..1, from warped sines: no hashing, so it can sit inside the height field
float lump(vec3 p) {
  vec3 s = sin(p + 1.7 * sin(p.yzx * 0.71 + 1.3));
  return 0.5 + 0.1667 * (s.x + s.y + s.z);
}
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
  return -Vo * (depth / max(dot(Vo, No), RELIEF_GRAZE));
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
  vec3 sv = -Vo * (depth / max(dot(Vo, No), RELIEF_GRAZE));
  // fewer steps where the whole relief is only a pixel or two deep on screen
  float deepPx = depth / max(r.px, 1e-5);
  int steps = clamp(int(deepPx * 1.5), 2, RELIEF_STEPS);
  float fPrev = 0.0, f = 0.0;
  for (int i = 1; i <= steps; i++) {
    f = float(i) / float(steps);
    if (1.0 - heightAt(q0 + sv * f) - f <= 0.0) {
      // a few bisections pin the hit down, so cliffs don't show the march steps
      for (int k = 0; k < RELIEF_REFINE; k++) {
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

vec3 gWob;    // how far each vein set has wandered here, sampled once per pixel
vec3 gWide;   // each set's local width (pinch and swell)

// x = epidote 0..1, y = quartz core 0..1
vec2 veins(vec3 p) {
  vec3 d = vec3(
    abs(fract(dot(p, vec3(0.72, 0.60, 0.35)) * 0.15 + gWob.x + 0.40) - 0.5) / 0.15,
    abs(fract(dot(p, vec3(-0.50, 0.42, 0.76)) * 0.11 + gWob.y + 0.15) - 0.5) / 0.11,
    abs(fract(dot(p, vec3(0.15, -0.55, 0.82)) * 0.19 + gWob.z + 0.70) - 0.5) / 0.19);
  vec3 w = gWide * uVeins;
  vec3 ep = 1.0 - smoothstep(w * 0.6, w + 0.05, d);
  // the quartz came later and fills the middle of the fatter veins
  vec3 wq = max(w - 0.12, 0.0) * uQuartzAmount * vec3(0.9, 0.75, 0.0);
  vec3 qz = 1.0 - smoothstep(wq * 0.6, wq + 0.03, d);
  qz *= step(0.004, wq);
  return vec2(max(ep.x, max(ep.y, ep.z)), max(qz.x, qz.y));
}

float heightAt(vec3 p) {
  vec2 v = veins(p);
  float rough = 0.65 * lump(p * 4.0) + 0.35 * lump(p.yzx * 11.0);
  float h = 0.42 + 0.24 * rough;
  h = mix(h, 0.58 + 0.18 * rough, v.x);
  h = mix(h, 0.74 + 0.06 * rough, v.y);
  return h;
}

void main() {
  vec3 q0 = vObjPos * uScale * 5.0 + vec3(0.31, 0.17, 0.45);
  vec3 wn = vec3(vnoise(q0 * 0.28), vnoise(q0 * 0.28 + 4.7), vnoise(q0 * 0.28 + 9.1));
  float w1 = vnoise(q0 * 1.3 + 2.0);
  vec3 wh = vec3(w1, 1.0 - w1, 0.5 * w1 + 0.25);
  gWob = 0.60 * wn + 0.09 * wh;
  vec3 pw = vec3(vnoise(q0 * 0.5 + 3.3), vnoise(q0 * 0.5 + 8.1), vnoise(q0 * 0.5 + 12.4));
  gWide = 0.10 + 0.9 * pw * pw + 0.10 * wh;
  float depth = 0.20 * uDepth;
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.015, 0.05, r.px);

  vec2 v = veins(r.p);
  float n1 = vnoise(r.p * 2.3), n2 = vnoise(r.p * 12.0), n3 = vnoise(r.p * 5.0 + 3.0);

  // host: medium grey-green, fine-grained, faintly foliated metabasalt
  float fol = sin(dot(r.p, vec3(0.3, 0.9, 0.2)) * 9.0 + 4.0 * n1);
  vec3 host = uHost * (0.72 + 0.4 * n1 + 0.2 * n2 * fine + 0.07 * fol);
  host = mix(host, host * vec3(1.25, 1.05, 0.75), smoothstep(0.6, 0.85, vnoise(q0 * 0.7 + 5.0)) * 0.5);

  // epidote: granular pistachio, a little darker and greener at the vein wall
  vec3 ep = uEpidote * (0.66 + 0.34 * n3 + 0.20 * n2 * fine);
  ep = mix(ep * vec3(0.72, 0.86, 0.74), ep * vec3(1.0, 1.0, 0.90), smoothstep(0.3, 1.0, v.x));
  // epidote also blooms through the host in soft pods away from the veins
  float pod = smoothstep(0.58, 0.80, vnoise(q0 * 0.55 + 14.0) + 0.25 * n1);
  host = mix(host, ep * 0.8, pod * 0.75);
  vec3 alb = mix(host, ep, v.x);

  // quartz: milky, with the light of deeper stone coming back out of it
  vec3 Vo = normalize(inverse(mat3(modelMatrix)) * r.V);
  float deepN = vnoise(r.p * 3.0 - Vo * 0.35 + 7.0);
  vec3 qz = uQuartz * (0.66 + 0.24 * deepN + 0.12 * n2 * fine);
  qz = mix(qz, qz * vec3(0.80, 0.86, 0.90), smoothstep(0.45, 0.8, deepN) * 0.6);
  alb = mix(alb, qz, v.y);

  float cav = smoothstep(0.1, 0.6, r.h);
  alb *= mix(0.5, 1.0, cav);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.40, 0.45, 0.52), vec3(0.20, 0.20, 0.15));
  vec3 col = alb * (amb + dif * 1.0 * uLightColor);

  // the veins are crystalline and glassy on a fresh break; the host stays dull
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float glass = max(v.x * 0.4, v.y) * uFresh;
  vec3 gr = hash33(floor(r.p * 22.0));
  vec3 nf = normalize(r.N + (gr - 0.5) * 0.8 + 0.04 * sin(uTime * 0.5 + gr.zxy * 6.28));
  float flash = pow(max(dot(nf, r.H), 0.0), 80.0) * fine;
  col += uLightColor * lit * (pow(ndh, 14.0) * 0.04 + glass * (pow(ndh, 90.0) * 0.5 + pow(ndh, 24.0) * 0.10 + flash * 0.3));
  float fres = pow(1.0 - max(dot(r.N, r.V), 0.0), 4.0);
  col += fres * (0.05 + 0.12 * glass) * cav * vec3(0.55, 0.68, 0.85);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
