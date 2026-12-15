import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'whiteoak-falls',
  name: 'Whiteoak Falls',
  family: 'Shenandoah: water & ice',
  tagline: 'Whiteoak Canyon: water sheeting down fractured greenstone steps, glassy on the treads, white over each lip, foam where it lands',
  concepts: ['irregular fractured steps as a height field (riser, tread, broken lip)', 'parallax relief march with self-shadowing under each lip', 'one continuous water sheet that rounds each edge, with a refraction offset', 'lengthwise flow threads moving down with time', 'aerated bands only over the lip and at the impact zone', 'rough wet rock with sparse twinkling glints'],
  perf: 'Moderate-heavy: up to 15 height samples (one value-noise lookup each); water and rock detail come from screen-derivative bumps.',
  background: '#18211d',
  floor: { uScale: 0.7, uDepth: 0.8, uFlow: 0.4 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Ledge depth' },
    uFlow: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Water volume' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Flow speed' },
    uFoam: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Foam' },
    uRock: { type: 'color', value: '#596056', label: 'Dry greenstone' },
    uWaterTint: { type: 'color', value: '#9fb7b4', label: 'Water tint' },
    uOutlineColor: { type: 'color', value: '#0b0f0d', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uFlow;
uniform float uSpeed;
uniform float uFoam;
uniform vec3 uRock;
uniform vec3 uWaterTint;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.025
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

float gWarp;   // uneven step spacing, sampled once per pixel
float gWet;    // water cover at the pixel, 0..1
float gCrack;  // fracture grooves, once per pixel
float gFade;   // flattens the steps where they get too small on screen to resolve
float gRough;  // knobbly rock surface, once per pixel

// Fractured greenstone steps. Going down one step: a riser that leans out a little, then a tread
// that ramps out toward the viewer (it faces up), then the broken lip, under which the rock drops
// back to the next riser. Spacing, tread width and lip height change from step to step, and the
// lip line wanders.
vec3 stepAt(vec3 p) {
  float t = p.y * 0.8 + gWarp;
  return vec3(floor(t), fract(t), 0.0);
}
float rockH(vec3 p, out float u, out float tr) {
  vec3 st = stepAt(p);
  u = st.y;
  vec3 hk = hash33(vec3(st.x, 2.1, 0.7));
  tr = 0.18 + 0.30 * hk.x;
  float tread = clamp((tr - u) / tr, 0.0, 1.0);                     // a flat, tilted facet
  float h = 0.20 + 0.16 * hk.y + 0.10 * (1.0 - u) + (0.26 + 0.22 * hk.z) * tread;
  // just under the lip above, the rock climbs steeply back out to it (a steep face, not a seam)
  vec3 ha = hash33(vec3(st.x + 1.0, 2.1, 0.7));
  float lipAbove = 0.20 + 0.16 * ha.y + 0.10 + (0.26 + 0.22 * ha.z);
  h = mix(h, lipAbove, smoothstep(0.82, 1.0, u) * smoothstep(0.82, 1.0, u));
  h += 0.16 * (gRough - 0.5) - 0.30 * gCrack;
  return mix(h, 0.42, gFade);
}
float heightAt(vec3 p) {
  float u, tr;
  float h = rockH(p, u, tr);
  // the water is one sheet: it follows the steps but rounds every edge and bends over each lip
  float hw = 0.40 + 0.45 * h;
  return clamp(mix(h, hw, gWet), 0.0, 1.0);
}

// bump from screen derivatives of a scalar (k = world-space amplitude)
vec3 bumpN(vec3 N, float h, float k) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - k * g);
}

// greenstone colour: muted grey-green, varied smoothly, never in flat patches
vec3 rockAlb(vec3 p, float fine) {
  float m1 = vnoise(p * 1.3), m2 = vnoise(p * 4.1 + 1.7);
  vec3 c = uRock * (0.70 + 0.45 * m1 + 0.35 * (m2 - 0.5));
  c *= mix(vec3(1.0), vec3(0.92, 1.04, 0.90), m2);                       // a breath of epidote green
  return c;
}

void main() {
  vec3 q0 = vObjPos * uScale * 2.2 + vec3(0.13, 0.37, 0.21);
  float t = uTime * uSpeed;
  gWarp = 0.55 * vnoise(vec3(q0.x * 0.45, q0.y * 0.30, q0.z * 0.45)) + 0.14 * (vnoise(q0 * vec3(2.4, 1.1, 2.4)) - 0.5);   // uneven spacing, wandering broken lips
  gFade = smoothstep(0.035, 0.11, length(fwidth(q0)));
  gRough = 0.6 * vnoise(q0 * 3.1) + 0.4 * vnoise(q0 * 7.3 + 2.0);
  float cr = abs(vnoise(vec3(q0.x * 1.5, q0.y * 0.32, q0.z * 1.5) + 1.3) - 0.5);
  gCrack = (1.0 - smoothstep(0.0, 0.025, cr)) * smoothstep(0.35, 0.6, vnoise(q0 * 0.7 + 4.0));

  // streams: noise stretched along the fall line, so they braid and split as they drop
  float sm = 0.7 * vnoise(vec3(q0.x * 0.8, q0.y * 0.14, q0.z * 0.8)) + 0.3 * vnoise(vec3(q0.x * 2.2, q0.y * 0.4, q0.z * 2.2));
  float wl = sm + (uFlow - 0.5) * 0.7;
  gWet = smoothstep(0.57, 0.63, wl);
  float damp = smoothstep(0.53, 0.60, wl);
  float thick = smoothstep(0.58, 0.74, wl);

  Relief r = reliefMarch(q0, 0.34 * uDepth);
  float fine = 1.0 - smoothstep(0.02, 0.08, r.px);
  float u, tr;
  float hr = rockH(r.p, u, tr);
  float cav = smoothstep(0.12, 0.6, r.h);

  // ---- water: one continuous sheet, streaked along the flow; white only over the lip and where it lands ----
  float streak = 0.55 * vnoise(vec3(r.p.x * 22.0, r.p.y * 0.45 + t * 1.5, r.p.z * 22.0))
               + 0.45 * vnoise(vec3(r.p.x * 48.0, r.p.y * 1.0 + t * 2.6, r.p.z * 48.0));
  float boil = vnoise(vec3(r.p.x * 7.0, r.p.y * 7.0 + t * 1.1, r.p.z * 7.0 + t * 0.6));
  // breaking white as it tips over the edge, then a streaky veil down the face that thins as it falls
  float lipBand = (1.0 - smoothstep(0.0, 0.07, u)) * smoothstep(0.35, 0.65, streak + 0.15);
  float veil = smoothstep(tr + 0.05, 1.0, u) * smoothstep(0.45, 0.8, streak);
  float impact = (1.0 - smoothstep(0.0, 0.09, abs(u - tr + 0.01))) * smoothstep(0.35, 0.7, boil + 0.3 * streak);  // churned where it lands
  // on flat ground the sheet glides instead of falling: no veils, only a little churn
  float fall = 1.0 - smoothstep(0.5, 0.85, normalize(vWorldNormal).y);
  float aer = clamp((lipBand * 0.9 + veil * 0.85) * fall + impact * uFoam * mix(0.35, 1.0, fall), 0.0, 1.0) * mix(0.2, 1.0, thick);
  float lines = smoothstep(0.55, 0.85, streak);                                           // fine white threads in the clear sheet
  float sheetWhite = clamp(aer + lines * 0.35 * thick, 0.0, 1.0);

  // the rock seen through the clear sheet wobbles with the flow (a refraction offset)
  vec3 refr = vec3(streak - 0.5, 0.0, boil - 0.5) * 0.12 * gWet;
  vec3 dry = rockAlb(r.p + refr, fine);
  float grit = vnoise(r.p * 22.0);
  float knob = vnoise(r.p * 8.0 + 3.0);
  dry *= (0.75 + 0.45 * grit * fine) * (0.8 + 0.4 * gRough) * (0.85 + 0.3 * knob);
  float lich = smoothstep(0.66, 0.80, vnoise(r.p * 6.0 + 1.0)) * (1.0 - damp) * fine;
  dry = mix(dry, uRock * 1.6, lich * 0.35);
  vec3 wetRock = dry * 0.5;
  vec3 alb = mix(dry, wetRock, max(damp, 0.15));
  alb *= mix(1.0, 0.55, gCrack);

  vec3 white = mix(uWaterTint, vec3(0.80, 0.84, 0.85), 0.75) * (0.85 + 0.2 * boil);
  vec3 film = mix(wetRock * vec3(0.9, 0.97, 1.0), uWaterTint * 0.22, 0.35 * thick);
  alb = mix(alb, mix(film, white, sheetWhite), gWet);
  alb *= mix(mix(0.45, 1.0, cav), 1.0, gWet);

  vec3 N = bumpN(r.N, streak * 0.8 + boil * impact, 0.004 * gWet);
  N = bumpN(N, grit * fine * 0.8 + knob * 1.2 + gRough * 2.0 + gCrack * 2.0, 0.007 * (1.0 - gWet));

  float wrap = mix(0.2, 0.6, gWet * sheetWhite);
  float d = clamp((dot(N, r.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.3, 0.25, dot(r.Ng, r.L));
  float dif = d * form * mix(1.0, r.shadow, form * (1.0 - 0.6 * gWet));
  vec3 amb = reliefAmbient(r, mix(cav, 1.0, gWet), vec3(0.38, 0.44, 0.46), vec3(0.14, 0.16, 0.13));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);
  col += gWet * sheetWhite * white * uLightColor * 0.25 * pow(max(dot(-r.L, r.V), 0.0), 3.0);   // backlit spray

  // no mirror on the rock: wet, rough, with a scatter of small glints. The sheet catches the sun along its threads.
  float lit = max(dot(N, r.L), 0.0) * r.shadow * smoothstep(-0.1, 0.2, dot(r.Ng, r.L));
  float ndh = max(dot(N, r.H), 0.0);
  vec3 gc = floor(r.p * 45.0);
  float gh = hash13(gc + 0.3);
  vec3 gN = normalize(N + (hash33(gc + 1.0) - 0.5) * 0.8);
  float glint = step(0.93, gh) * pow(max(dot(gN, r.H), 0.0), 60.0) * (0.6 + 0.4 * sin(uTime * 2.0 + gh * 40.0));
  col += (1.0 - gWet) * max(damp, 0.3) * glint * uLightColor * 1.2 * lit * fine;
  col += (1.0 - gWet) * uLightColor * pow(ndh, 8.0) * 0.025 * lit;
  float fres = pow(1.0 - max(dot(N, r.V), 0.0), 5.0);
  col += gWet * (1.0 - sheetWhite) * (uLightColor * (pow(ndh, 90.0) * 0.6 * (0.4 + lines)) * lit + fres * 0.06 * vec3(0.5, 0.58, 0.64));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
