import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'hawksbill-rime',
  name: 'Hawksbill Rime',
  family: 'Shenandoah: water & ice',
  tagline: 'Winter on Hawksbill summit: feathery white rime built out sideways into the wind over rock and twigs, crystalline and fragile',
  concepts: ['packed feather vanes (spine, swept barbs, serrated fringe) as overlapping decals, all pointing upwind', 'a thick striated crust with a ragged edge on windward faces', 'growth into the wind from windward faces and twigs', 'windward accretion mask from the surface normal', 'parallax relief march with self-shadowing', 'blue cavity light + translucent back-lit fins', 'time-twinkling crystal glints', 'rimed twigs as noise contours'],
  perf: 'Moderate: the two nearest feathers are picked once per pixel (8 cells), then up to 11 height samples of those two; a few value-noise lookups.',
  background: '#27303b',
  floor: { uScale: 0.8, uDepth: 0.7, uCover: 0.52 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Feather depth' },
    uCover: { type: 'float', value: 0.65, min: 0, max: 1, step: 0.01, label: 'Rime cover' },
    uWind: { type: 'float', value: 0.25, min: 0, max: 6.28, step: 0.01, label: 'Wind from (angle)' },
    uSparkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Sparkle' },
    uRock: { type: 'color', value: '#575b55', label: 'Rock' },
    uIceShade: { type: 'color', value: '#8ea8c8', label: 'Shadowed ice' },
    uOutlineColor: { type: 'color', value: '#151a20', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uCover;
uniform float uWind;
uniform float uSparkle;
uniform vec3 uRock;
uniform vec3 uIceShade;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.015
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

vec3 gW;       // direction the wind comes from (object space)
vec3 gB;       // two axes across the wind
vec3 gC;
float gRock;   // rock undulation, once per pixel
float gCover;  // rime thickness at the pixel, 0..1
float gCoat;   // the dense crust the feathers sit in, ragged at its edge

// Feathers: discrete vanes a few centimetres long, one per 3D cell, laid on the surface like decals
// (their frame is the wind direction laid into the surface). Each is rooted on its downwind end and
// grows into the wind, with a spine and fine barbs swept back from the tip. Not every cell grows one:
// gCover decides, so they come in clusters on the windward side and leave the lee bare.
vec3 gWt;      // the wind laid into the surface, and across it
vec3 gSt;
// The two present feathers nearest the pixel are picked once (from 8 cells); the march only tests those.
vec3 gFP[2];    // their roots' centres
vec3 gFR[2];    // their randoms
vec3 gFA[2];    // their own axis (along, scaled by 1/length) and across (scaled by 1/width)
vec3 gFC[2];
void featherPick(vec3 x) {
  vec3 b = floor(x - 0.5);
  float d1 = 9.0, d2 = 9.0;
  gFP[0] = x + 9.0; gFP[1] = x + 9.0; gFR[0] = vec3(0.0); gFR[1] = vec3(0.0);
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = b + vec3(float(i), float(j), float(k));
    vec3 rnd = hash33(c + 0.7);
    if (rnd.z > gCover * 1.15) continue;                            // packed wherever the coat is thick
    vec3 pc = c + 0.5 + (hash33(c) - 0.5) * 0.5;
    vec3 d = x - pc;
    float dd = dot(d, d);
    if (dd < d1) { d2 = d1; gFP[1] = gFP[0]; gFR[1] = gFR[0]; d1 = dd; gFP[0] = pc; gFR[0] = rnd; }
    else if (dd < d2) { d2 = dd; gFP[1] = pc; gFR[1] = rnd; }
  }
}
// x = height (0 = no feather), y = barb pattern
vec2 feather(vec3 p) {
  vec2 best = vec2(0.0);
  for (int n = 0; n < 2; n++) {
    vec3 rnd = gFR[n];
    vec3 d = p - gFP[n];
    float s = dot(d, gFA[n]) + 0.5;                                // 0 at the root .. 1 at the upwind tip
    float lc = dot(d, gFC[n]);
    float ss = clamp(s, 0.0, 1.0);
    float barb = fract(ss * 10.0 - abs(lc) * 2.2);
    float w = 1.25 * sqrt(ss) * sqrt(sqrt(1.0 - ss));
    w *= 0.80 + 0.20 * barb;                                       // a fringed, serrated edge
    float e = abs(lc) / max(w, 1e-3);
    float inside = step(0.0, s) * step(s, 1.0) * step(e, 1.0);
    float h = (1.0 - min(e * e, 1.0)) * (0.55 + 0.45 * ss) * (0.8 + 0.2 * barb) + 0.15 * (1.0 - smoothstep(0.0, 0.1, abs(lc)));
    h *= (0.75 + 0.25 * rnd.y) * inside;
    if (h > best.x) best = vec2(h, barb);
  }
  return best;
}

float heightAt(vec3 p) {
  vec2 f = feather(p * 0.6);
  float crust = gCoat * 0.32;                                   // a thin granular crust the feathers grow out of
  return clamp(0.10 + 0.20 * gRock + max(crust, 0.70 * f.x), 0.0, 1.0);
}

vec3 bumpN(vec3 N, float h, float k) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - k * g);
}

void main() {
  vec3 q0 = vObjPos * uScale * 3.0 + vec3(0.37, 0.11, 0.23);
  gW = normalize(vec3(cos(uWind), 0.12, sin(uWind)));
  gB = normalize(cross(gW, vec3(0.0, 1.0, 0.0)));
  gC = cross(gB, gW);
  gRock = vnoise(q0 * 0.9);

  // rime piles up on the faces that meet the wind, thins out behind them
  vec3 no = normalize(vObjNormal);
  float facing = dot(no, gW);
  vec3 wt = gW - no * dot(gW, no);
  vec3 alt = normalize(cross(no, vec3(0.0, 0.0, 1.0)) + vec3(1e-4, 0.0, 0.0));
  gWt = normalize(mix(alt, normalize(wt + 1e-5), smoothstep(0.05, 0.3, length(wt))));
  gSt = cross(no, gWt);
  float clump = 0.6 * vnoise(q0 * 0.7 + 2.0) + 0.4 * vnoise(q0 * 1.9 + 5.0);
  // twigs: winding contour lines with rime built out on their windward side
  float tw = abs(vnoise(q0 * vec3(0.55, 0.8, 0.55) + 5.0) - 0.5);
  float twig = 1.0 - smoothstep(0.014, 0.026, tw);
  float nearTwig = 1.0 - smoothstep(0.02, 0.09, tw);
  float rag = 0.6 * (vnoise(q0 * 5.5 + 1.0) - 0.5) + 0.4 * (vnoise(q0 * 13.0 + 2.0) - 0.5);   // a fine, torn edge
  gCover = smoothstep(-0.02, 0.32, facing + (uCover - 0.5) * 0.9 + (clump - 0.5) * 0.3 + rag * 0.35);
  gCover = max(gCover, nearTwig * smoothstep(0.0, 1.0, uCover * 1.5));
  gCover *= step(0.001, uCover);
  gCoat = smoothstep(0.45, 0.6, gCover + rag * 0.25);

  featherPick((q0 + 0.5 * reliefSlide(0.34 * uDepth)) * 0.6);
  for (int n = 0; n < 2; n++) {
    float ang = (gFR[n].x - 0.5) * 0.5;                            // each a little off the wind
    vec3 ax = cos(ang) * gWt + sin(ang) * gSt;
    vec3 cx = -sin(ang) * gWt + cos(ang) * gSt;
    float len = 0.85 + 0.30 * gFR[n].y;
    gFA[n] = ax / len;
    gFC[n] = cx / (0.42 * len);
  }
  Relief r = reliefMarch(q0, 0.34 * uDepth);
  float fine = 1.0 - smoothstep(0.01, 0.04, r.px);
  vec2 f = feather(r.p * 0.6);
  float rime = max(smoothstep(0.0, 0.08, f.x), gCoat);

  // ---- rock: grey summit greenstone with pale lichen rosettes ----
  float mott = vnoise(r.p * 2.0);
  vec3 rock = uRock * (0.7 + 0.5 * mott);
  float lich = smoothstep(0.55, 0.8, vnoise(r.p * 5.0 + 1.0)) * fine;
  rock = mix(rock, uRock * vec3(1.5, 1.6, 1.35), lich * 0.5);
  rock = mix(rock, vec3(0.035, 0.026, 0.02) * (0.8 + 0.4 * mott), twig);                       // dark bark of the twigs
  vec3 alb = rock;

  // ---- rime ----
  float grain = vnoise(r.p * 38.0);
  // the coat is striated along the wind, the feathers carry their barbs
  float stri = vnoise(vec3(dot(r.p, gW) * 2.5, dot(r.p, gB) * 22.0, dot(r.p, gC) * 22.0));
  float onF = smoothstep(0.0, 0.08, f.x);
  float fibre = mix(stri, f.y, onF);
  // white and granular-opaque; the barbs catch the light in fine lines
  vec3 ice = vec3(0.80, 0.83, 0.86) * (0.82 + 0.22 * grain * fine) * (0.88 + 0.12 * smoothstep(0.3, 0.7, f.y) * fine);
  float thin = (1.0 - smoothstep(0.0, 0.25, f.x)) * onF;          // the fringed edges of each feather
  ice *= mix(0.74 + 0.2 * stri, 1.0, onF);                       // the coat between them a touch greyer
  ice = mix(ice, ice * uIceShade * 1.2, thin * 0.4);
  alb = mix(alb, ice, rime);
  float cav = smoothstep(0.05, 0.6, r.h);

  vec3 N = bumpN(r.N, (fibre * 0.5 + grain * 0.4) * rime + mott * (1.0 - rime), 0.0025 * fine + 0.001);

  float wrap = mix(0.15, 0.5, rime);
  float d = clamp((dot(N, r.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.3, 0.25, dot(r.Ng, r.L));
  float dif = d * form * mix(1.0, r.shadow, form);
  // shadowed rime goes sky-blue, not grey
  vec3 skyAmb = mix(vec3(0.30, 0.34, 0.40), uIceShade * 0.8, rime);
  vec3 amb = reliefAmbient(r, mix(max(cav, 0.5), 1.0, rime * 0.4), skyAmb, vec3(0.20, 0.20, 0.21));
  vec3 col = alb * (amb + dif * 1.0 * uLightColor);
  // thin fins glow when the light is behind them
  float back = pow(max(dot(-r.L, r.V), 0.0), 2.5);
  col += rime * (0.4 + 0.6 * thin) * vec3(0.70, 0.82, 0.95) * uLightColor * back * 0.35;

  // ---- crystal glints: a few facets flash, each on its own beat ----
  float lit = max(dot(N, r.L), 0.0) * r.shadow * smoothstep(-0.1, 0.2, dot(r.Ng, r.L));
  vec3 gc = floor(r.p * 55.0);
  float gh = hash13(gc + 0.5);
  float beat = 0.5 + 0.5 * sin(uTime * (1.5 + 3.0 * gh) + gh * 60.0);
  vec3 facetN = normalize(N + (hash33(gc) - 0.5) * 0.9);
  float glint = pow(max(dot(facetN, r.H), 0.0), 60.0) * step(0.9, gh) * beat;
  col += rime * fine * glint * uLightColor * 2.0 * uSparkle * (0.3 + 0.7 * lit);
  float ndh = max(dot(N, r.H), 0.0);
  col += rime * uLightColor * pow(ndh, 24.0) * 0.06 * lit;
  col += (1.0 - rime) * uLightColor * pow(ndh, 12.0) * 0.03 * lit;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
