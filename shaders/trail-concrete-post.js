import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'trail-concrete-post',
  name: 'AT Concrete Post',
  family: 'Shenandoah: built & historic',
  tagline: 'An Appalachian Trail marker post: weathered grey concrete with its aggregate showing, chipped and streaked, wearing a stamped aluminium band',
  concepts: ['exposed-aggregate cells (two nearest of eight prepared cells)', 'parallax relief march', 'self-shadowing toward the light', 'procedural embossed glyph rows on a wrapped band', 'metal vs. mineral shading split', 'rain-streak staining below the band', 'screen-derivative grit bump'],
  perf: 'Up to 15 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow); eight cells hashed once per pixel, glyph strokes only inside the band.',
  background: '#1c2226',
  floor: { uScale: 0.7, uDepth: 0.6, uBandH: 0.0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Aggregate size (inverse)' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Depth exaggeration' },
    uConcrete: { type: 'color', value: '#95938b', label: 'Concrete' },
    uExposure: { type: 'float', value: 0.65, min: 0, max: 1, step: 0.01, label: 'Exposed aggregate' },
    uMetal: { type: 'color', value: '#c2c5c4', label: 'Aluminium' },
    uBandY: { type: 'float', value: 0.22, min: -0.8, max: 0.8, step: 0.01, label: 'Band height' },
    uBandH: { type: 'float', value: 0.34, min: 0, max: 0.7, step: 0.01, label: 'Band width (0 = none)' },
    uStain: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Stains and lichen' },
    uOutlineColor: { type: 'color', value: '#121518', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uConcrete;
uniform float uExposure;
uniform vec3 uMetal;
uniform float uBandY;
uniform float uBandH;
uniform float uStain;

#define RELIEF_STEPS 6
#define RELIEF_REFINE 4
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.02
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
// shallower relief at grazing angles, where the march would show its layers
float grazeK() {
  float ndv = abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPos)));
  return mix(0.35, 1.0, smoothstep(0.12, 0.55, ndv));
}

float gK;      // pattern units per object unit
vec3 gBend;    // small wobble, sampled once per pixel, that makes every stone a different shape

float h11(float k, float seed) { return fract(sin(k * 12.9898 + seed * 78.233) * 43758.5453); }

// jittered cells: the 8 around the pixel are placed once, later lookups only measure distances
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
    gCellPos[n] = c + 0.5 + (hash33(c) - 0.5) * 0.75;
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

// distance (glyph-box units) to the strokes of a random block letter on a 2x2 sub-grid:
// verticals at u = 0, .5, 1 and horizontals at v = 0, .5, 1 (each in two halves), one diagonal per quarter
float glyphDist(vec2 uv, float gid) {
  float d = 9.0;
  float hv = step(0.5, uv.y), hh = step(0.5, uv.x);
  float cu = clamp(floor(uv.x * 2.0 + 0.5), 0.0, 2.0);
  if (h11(gid + cu * 2.0 + hv, 11.0) < 0.55) d = min(d, length(vec2(uv.x - cu * 0.5, uv.y - clamp(uv.y, hv * 0.5, hv * 0.5 + 0.5))));
  float cv = clamp(floor(uv.y * 2.0 + 0.5), 0.0, 2.0);
  if (h11(gid + cv * 2.0 + hh, 23.0) < 0.5) d = min(d, length(vec2(uv.y - cv * 0.5, uv.x - clamp(uv.x, hh * 0.5, hh * 0.5 + 0.5))));
  float hd = h11(gid + hh + hv * 2.0, 37.0);
  if (hd < 0.3) {
    vec2 w = uv - vec2(hh, hv) * 0.5;
    if (hd < 0.15) w.y = 0.5 - w.y;
    float t = clamp((w.x + w.y) * 0.5, 0.0, 0.5);
    d = min(d, length(w - vec2(t)));
  }
  return d;
}

// the band, in object space: x = height, y = glyph stroke 0..1, z = 1 on the band, w = rivet 0..1
vec4 band(vec3 o) {
  if (uBandH < 0.005) return vec4(0.0);
  float by = (o.y - uBandY) / uBandH;
  if (abs(by) > 0.5) return vec4(0.0);
  float R = max(length(o.xz), 0.15);
  float ang = atan(o.z, o.x);
  float s = ang * R;
  float sd = (3.14159 - abs(ang)) * R;                        // distance from the band's lapped seam at the back
  float h = 0.86 - 0.16 * smoothstep(0.40, 0.5, abs(by));      // rolled edges
  h += 0.035 * step(0.0, ang) * (1.0 - smoothstep(0.0, 0.004, sd)) + 0.035 * step(0.0, ang) * step(sd, 0.05);
  // two rows of stamped glyphs
  float gy = (by + 0.34) / 0.68 * 2.0;
  float row = floor(gy);
  float cw = 0.068 * uBandH / 0.34;
  float gx = s / cw;
  float gi = floor(gx);
  vec2 uv = (vec2(fract(gx), fract(gy)) - vec2(0.17, 0.14)) / vec2(0.66, 0.72);
  float gid = gi * 7.0 + row * 1301.0;
  float st = 0.0;
  if (abs(by) < 0.34 && sd > 0.07 && h11(gid, 5.0) > 0.16) {
    float d = glyphDist(uv, gid);
    st = 1.0 - smoothstep(0.07, 0.13, d);
  }
  h += 0.12 * st;
  // rivets at the seam
  vec2 rp = vec2(sd - 0.03, (abs(by) - 0.27) * uBandH);
  float rv = sqrt(max(1.0 - dot(rp, rp) / (0.014 * 0.014), 0.0));
  h += 0.12 * rv;
  return vec4(h, st, 1.0, rv);
}

float rough(vec3 p) {
  return 0.5 + 0.25 * sin(p.x * 1.3 + 1.7 * sin(p.y * 0.9 + p.z * 1.1)) * sin(p.z * 1.2 + 1.3 * sin(p.x * 1.4 - p.y * 0.7));
}

float heightAt(vec3 p) {
  vec4 b = band(p / gK);
  if (b.z > 0.5) return b.x;
  vec3 id;
  vec2 F = cells8(p + gBend, id);
  float rr = h11(dot(id, vec3(1.0, 57.0, 113.0)), 1.9);
  float rad = (0.34 + 0.24 * rr) * step(0.12, fract(rr * 7.1));       // some cells hold no stone
  float dome = sqrt(max(1.0 - F.x * F.x / max(rad * rad, 1e-4), 0.0));
  float n = rough(p);
  float h = 0.34 + 0.1 * n + 0.5 * dome * uExposure;
  if (fract(rr * 17.3) < 0.07) h = mix(h, 0.04, step(F.x, 0.22));         // bug holes
  return h;
}

vec3 bumpN(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= smoothstep(0.12, 0.45, abs(dot(N, normalize(cameraPosition - vWorldPos))));   // fade at grazing angles, where march layers alias
  return normalize(abs(det) * N - g);
}

void main() {
  gK = uScale * 10.0;
  vec3 q0 = vObjPos * gK + vec3(0.31, 0.17, 0.5);
  float w1 = vnoise(q0 * 0.7);
  gBend = 0.35 * (vec3(w1, vnoise(q0 * 0.7 + 4.0), 1.0 - w1) - 0.5);
  cellsPrepare(q0 + gBend);
  float fine = 1.0 - smoothstep(0.05, 0.25, length(fwidth(q0)));

  Relief r = reliefMarch(q0, 0.24 * uDepth * grazeK());
  vec3 o = r.p / gK;
  vec4 b = band(o);
  vec3 id;
  vec2 F = cells8(r.p + gBend, id);
  vec3 rnd = hash33(id + 0.5);
  float rr = h11(dot(id, vec3(1.0, 57.0, 113.0)), 1.9);
  float rad = (0.34 + 0.24 * rr) * step(0.12, fract(rr * 7.1));
  float isAgg = (1.0 - smoothstep(rad * 0.8, rad, F.x)) * step(0.01, rad) * uExposure;
  float m1 = vnoise(vObjPos * 3.0), m2 = vnoise(r.p * 1.3);

  // concrete paste and its aggregate: grey limestone, buff, white quartz, dark basalt
  vec3 paste = uConcrete * (0.8 + 0.24 * m2);
  vec3 agg = rnd.x < 0.45 ? vec3(0.50, 0.50, 0.48) : rnd.x < 0.7 ? vec3(0.55, 0.46, 0.37) : rnd.x < 0.85 ? vec3(0.66, 0.64, 0.60) : vec3(0.28, 0.28, 0.29);
  agg *= 0.8 + 0.4 * rnd.y;
  vec3 alb = mix(paste, agg * (0.75 + 0.5 * smoothstep(0.4, 0.9, r.h)), isAgg * 0.85);
  // chipped spots are fresher and paler; pits are dark
  alb *= 0.78 + 0.4 * m1;                                                 // weathered mottling
  alb *= 0.85 + 0.25 * vnoise(vec3(atan(vObjPos.z, vObjPos.x) * 6.0, vObjPos.y * 0.8, 1.0));   // long vertical weather streaks
  alb *= mix(0.45, 1.0, smoothstep(0.05, 0.3, r.h));
  // rain streaks running down from the band, green-black growth toward the ground, lichen spots
  float bandBot = uBandY - 0.5 * uBandH;
  float below = (uBandH > 0.005 ? (1.0 - smoothstep(-0.05, 0.02, o.y - bandBot)) * smoothstep(-0.9, -0.1, o.y - bandBot) : 0.4);
  float streak = smoothstep(0.45, 0.75, vnoise(vec3(atan(o.z, o.x) * 9.0, o.y * 0.7, 0.0)));
  alb = mix(alb, alb * vec3(0.62, 0.55, 0.47), streak * below * uStain);
  float ground = (1.0 - smoothstep(-0.8, -0.2, vObjPos.y)) * smoothstep(0.35, 0.65, m1);
  alb = mix(alb, alb * vec3(0.45, 0.52, 0.40), ground * uStain);
  float grit0 = vnoise(r.p * 3.2);
  float lich = smoothstep(0.84, 0.87, vnoise(r.p * 0.9 + 2.0) + 0.12 * m2) * uStain * (1.0 - b.z);
  alb = mix(alb, (m1 > 0.7 ? vec3(0.72, 0.50, 0.22) : vec3(0.60, 0.64, 0.53)) * (0.8 + 0.35 * grit0), lich * 0.75);

  // pores and sand grain on the concrete, fine brushed scratches on the band
  float grit = grit0;
  float scratch = vnoise(vec3(atan(o.z, o.x) * 120.0, o.y * 4.0, 0.0));
  r.N = bumpN(r.N, mix(grit * 0.006 * (1.0 - isAgg * 0.7), scratch * 0.0008, b.z) * fine / uScale);

  float cav = smoothstep(0.0, 0.4, r.h);
  float dif = reliefDiffuse(r, 0.15);
  float dap = 0.84 + 0.26 * smoothstep(0.3, 0.7, vnoise(vWorldPos * 1.1 + vec3(uTime * 0.05, 0.0, uTime * 0.035)));
  vec3 amb = reliefAmbient(r, mix(0.35, 1.0, cav), vec3(0.37, 0.41, 0.47), vec3(0.20, 0.19, 0.17));
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  vec3 col = alb * (amb + dif * dap * 1.1 * uLightColor);
  col += lit * pow(ndh, 12.0) * 0.03 * uLightColor;

  // aluminium: dull oxidised metal, a soft sky reflection, a brushed highlight that slides slowly
  if (b.z > 0.5) {
    float ox = 0.75 + 0.3 * vnoise(vObjPos * 9.0);
    vec3 met = uMetal * ox * mix(0.55, 1.0, smoothstep(0.62, 0.8, r.h));
    vec3 R = reflect(-r.V, r.N);
    vec3 up = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
    vec3 env = mix(vec3(0.16, 0.15, 0.13), vec3(0.62, 0.68, 0.76), smoothstep(-0.3, 0.5, dot(R, up)));
    float glint = 1.0 + 0.35 * sin(uTime * 0.4 + atan(o.z, o.x) * 6.0);
    col = met * (env * 0.55 + dif * dap * 0.55 * uLightColor);
    col += met * lit * (pow(ndh, 40.0) * 1.3 * glint + pow(ndh, 8.0) * 0.25) * uLightColor;
    col *= mix(1.0, 0.6, (1.0 - smoothstep(0.88, 0.95, r.h)) * step(0.8, r.h));   // grime caught round the glyphs
  }
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.08 * cav * vec3(0.50, 0.58, 0.70);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
