import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'brook-pebbles',
  name: 'Brook Pebbles',
  family: 'Shenandoah: water & ice',
  tagline: 'A brook-trout run seen through clear, gently rippling shallows: rounded quartzite and greenstone pebbles with caustic light dancing over them',
  concepts: ['3D cell pebbles (two nearest cells)', 'parallax relief march with self-shadowing', 'refraction offset from an animated ripple field', 'animated ridged-noise caustics', 'depth absorption tint between stones', 'fresnel sky reflection + sun glints on the water film'],
  perf: 'Moderate-heavy: up to 13 height samples (8 prepared cells each), one ripple lookup with a derivative bump, two caustic lookups.',
  background: '#18201c',
  floor: { uScale: 0.6, uDepth: 0.6 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Pebble relief' },
    uRipple: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Ripples' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Current' },
    uCaustics: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Caustics' },
    uWaterTint: { type: 'color', value: '#6f7a4c', label: 'Water tint' },
    uSand: { type: 'color', value: '#8a7552', label: 'Sand between' },
    uOutlineColor: { type: 'color', value: '#0c100e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uRipple;
uniform float uSpeed;
uniform float uCaustics;
uniform vec3 uWaterTint;
uniform vec3 uSand;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 3.0
#define RELIEF_EPS 0.02
// Jittered 3D cells, the 8 around the pixel hashed once; later lookups only measure distances.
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
    gCellPos[n] = c + 0.5 + (hash33(c) - 0.5) * 0.8;
    n++;
  }
}
vec2 cells8(vec3 x, out vec3 id) {
  float d1 = 9.0, d2 = 9.0;
  id = gCellId[0];
  for (int n = 0; n < 8; n++) {
    vec3 o = gCellPos[n] - x;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; id = gCellId[n]; } else if (d < d2) d2 = d;
  }
  return sqrt(vec2(d1, d2));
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

vec3 gBend;

// x = pebble dome 0..1, yzw = pebble randoms
vec4 pebble(vec3 p, out vec3 id) {
  vec2 F = cells8(p + gBend, id);
  vec3 rnd = hash33(id + 1.7);
  float rad = 0.46 + 0.22 * rnd.x;
  float egg = sqrt(max(1.0 - F.x * F.x / (rad * rad), 0.0));
  float inv = 1.0 - clamp((F.y - F.x - 0.03) / 0.24, 0.0, 1.0);
  return vec4(min(egg, sqrt(1.0 - inv * inv)), rnd);
}
float heightAt(vec3 p) {
  vec3 id;
  vec4 pb = pebble(p, id);
  return 0.18 + pb.x * (0.52 + 0.28 * pb.z);
}

vec3 bumpN(vec3 N, float h, float k) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - k * g);
}

// quartzite in white, pink and tan; greenstone; brown sandstone; dark shale
const vec3 STONES[6] = vec3[6](
  vec3(0.86, 0.83, 0.76),
  vec3(0.80, 0.64, 0.56),
  vec3(0.72, 0.62, 0.46),
  vec3(0.36, 0.42, 0.33),
  vec3(0.52, 0.40, 0.28),
  vec3(0.20, 0.20, 0.21)
);

float ridge(vec3 p) { return 1.0 - abs(vnoise(p) * 2.0 - 1.0); }

void main() {
  vec3 q = vObjPos * uScale * 4.5 + vec3(0.31, 0.17, 0.5);
  float t = uTime * uSpeed;
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;

  // the water surface: a slow ripple field drifting downstream
  vec3 wq = vObjPos * uScale * 2.2;
  float wave = 0.6 * vnoise(wq * vec3(1.0, 1.6, 1.0) + vec3(-t * 0.55, 0.0, t * 0.25))
             + 0.4 * vnoise(wq * 2.3 + vec3(t * 0.3, -t * 0.7, -t * 0.4));
  vec3 Nw = bumpN(Ng, wave, 0.045 * uRipple);
  // refraction: the bed seen through the tilted surface slides sideways (object-space gradient, smooth per pixel)
  vec3 w0 = wq * vec3(1.0, 1.6, 1.0) + vec3(-t * 0.55, 0.0, t * 0.25);
  float wa = vnoise(w0);
  vec3 bend = vec3(vnoise(w0 + vec3(0.12, 0.0, 0.0)) - wa, vnoise(w0 + vec3(0.0, 0.12, 0.0)) - wa, vnoise(w0 + vec3(0.0, 0.0, 0.12)) - wa);
  vec3 q0 = q - bend * 3.0 * uRipple;

  gBend = 0.30 * (vnoise(q0 * 1.4) - 0.5) * vec3(1.0, -0.8, 0.6) + bend * 0.5;
  float depth = 0.34 * uDepth;
  cellsPrepare(q0 + gBend + 0.5 * reliefSlide(depth));
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.015, 0.05, r.px);
  vec3 id;
  vec4 pb = pebble(r.p, id);
  float stone = smoothstep(0.0, 0.10, pb.x);

  int k = int(floor(pb.w * 5.999));
  vec3 base = STONES[k] * (0.8 + 0.4 * pb.y);
  float spk = vnoise(r.p * 11.0 + pb.w * 9.0);
  base *= 0.85 + 0.3 * spk * fine;
  vec3 dir = normalize(hash33(id * 1.3 + 5.0) - 0.5);
  float band = sin(dot(r.p, dir) * 10.0 + 3.0 * spk) * 0.5 + 0.5;
  base = mix(base, vec3(0.92, 0.90, 0.86), smoothstep(0.88, 0.97, band) * step(0.5, pb.z) * 0.75);   // quartz veins
  vec3 sand = uSand * (0.8 + 0.45 * vnoise(r.p * 24.0) * fine);
  vec3 alb = mix(sand, base, stone);
  // a thin golden-brown film of diatoms on the stones
  alb = mix(alb, alb * vec3(0.85, 0.75, 0.50), 0.35 * smoothstep(0.4, 0.7, vnoise(r.p * 2.6)) * stone);

  // depth absorption: the low places sit under more water
  float wd = 1.0 - r.h;
  vec3 tint = mix(vec3(1.0), uWaterTint * 1.6, 0.35 + 0.45 * wd);
  alb *= tint;
  alb *= mix(0.45, 1.0, smoothstep(0.1, 0.7, r.h));

  // caustics: two drifting ridged layers that focus where they meet
  vec3 cp = r.p * 0.55 + vec3(0.0, 0.0, 0.0);
  float c1 = ridge(cp * 2.0 + vec3(t * 0.35, t * 0.2, -t * 0.28) + wave * 0.6);
  float c2 = ridge(cp * 2.7 + vec3(-t * 0.25, t * 0.31, t * 0.22) + 1.7);
  float caus = pow(c1, 7.0) + pow(c2, 7.0) + 2.0 * pow(c1 * c2, 5.0);
  caus *= uCaustics * 1.3;

  float dif = reliefDiffuse(r, 0.25);
  vec3 amb = reliefAmbient(r, smoothstep(0.05, 0.7, r.h), vec3(0.38, 0.45, 0.46), vec3(0.20, 0.19, 0.14));
  vec3 col = alb * (amb + dif * uLightColor * (0.8 + 0.9 * caus));
  col += alb * caus * uLightColor * 0.35 * smoothstep(-0.2, 0.3, dot(r.Ng, r.L));

  // the water film on top: sky reflection, sun glints, a faint green body colour
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 Hh = normalize(V + L);
  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(Nw, V), 0.0), 5.0);
  vec3 R = reflect(-V, Nw);
  vec3 sky = mix(vec3(0.16, 0.22, 0.17), vec3(0.62, 0.74, 0.84), smoothstep(-0.2, 0.9, R.y));
  float sunUp = smoothstep(-0.1, 0.2, dot(Ng, L));
  col = mix(col, sky, fres * 0.8);
  float ndh = max(dot(Nw, Hh), 0.0);
  col += uLightColor * (pow(ndh, 300.0) * 0.7 + pow(ndh, 50.0) * 0.04) * sunUp;
  // light through the water from behind
  col += uWaterTint * uLightColor * 0.10 * pow(max(dot(-L, V), 0.0), 4.0) * (1.0 - fres);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
