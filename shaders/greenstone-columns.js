import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'greenstone-columns',
  name: 'Greenstone Columns',
  family: 'Shenandoah: rock',
  tagline: 'The underside of Compton Peak: lava that cooled into polygonal columns, their weathered ends stepped at different heights, joints dark and mossy',
  concepts: ['2D cell columns extruded through the solid (true border distance)', 'parallax relief march', 'self-shadowing toward the light', 'per-column steps and cross joints', 'moss creeping out of the joints', 'cavity occlusion + bent normal'],
  perf: 'Up to 13 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), each 9 distances to 9 column centres hashed once per pixel, plus one hash for the cross joints.',
  background: '#10161a',
  floor: { uScale: 0.5, uDepth: 0.7, uAxis: 1 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uRock: { type: 'color', value: '#5c685c', label: 'Greenstone' },
    uRind: { type: 'color', value: '#8f8a72', label: 'Weathered rind' },
    uMoss: { type: 'color', value: '#4c6426', label: 'Moss' },
    uMossAmount: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Moss amount' },
    uStep: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Column steps' },
    uAxis: { type: 'float', value: 0, min: 0, max: 1, step: 1, label: 'Column axis (0 = Y, 1 = Z)' },
    uOutlineColor: { type: 'color', value: '#0c100e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uRock;
uniform vec3 uRind;
uniform vec3 uMoss;
uniform float uMossAmount;
uniform float uStep;
uniform float uAxis;

#define RELIEF_STEPS 6
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.012
#define RELIEF_GRAZE 0.3   // floor on the view slope: caps how far a grazing ray slides
#define RELIEF_REFINE 2   // bisections after the first hit
// Jittered 2D cells (columns / tubes run along the third axis). The 9 cells around the pixel are
// hashed once; lookups only measure distances to them.
vec2 gC2Pos[9];
vec2 gC2Id[9];
void cells2Prepare(vec2 x, float jitter) {
  vec2 b = floor(x);
  int n = 0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 c = b + vec2(float(i), float(j));
    gC2Id[n] = c;
    gC2Pos[n] = c + 0.5 + (hash33(vec3(c, 3.7)).xy - 0.5) * jitter;
    n++;
  }
}
// returns the distance to the border with the next-nearest cell; f1 = distance to the cell's
// point, idx = which cell
float cells2(vec2 x, out int idx, out float f1) {
  float d1 = 99.0, d2 = 99.0;
  idx = 0;
  int i2 = 0;
  for (int n = 0; n < 9; n++) {
    vec2 o = gC2Pos[n] - x;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; i2 = idx; d1 = d; idx = n; } else if (d < d2) { d2 = d; i2 = n; }
  }
  f1 = sqrt(d1);
  vec2 a = gC2Pos[idx], b = gC2Pos[i2];
  return dot(0.5 * (a + b) - x, normalize(b - a));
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

vec3 gBend;   // slight lean and wobble of the columns, sampled once per pixel

// columns run along y (or z): xz picks the column, y runs up it
vec3 colSpace(vec3 p) { return (uAxis > 0.5 ? p.xzy : p) + gBend; }

struct Column {
  float bd;     // distance to the joint between columns
  float lvl;    // how far this column's face stands out, 0..1
  float cross;  // distance to the nearest cross joint along the column
  vec3 rnd;
};

Column column(vec3 p) {
  Column c;
  vec3 a = colSpace(p);
  int n; float f1;
  c.bd = cells2(a.xz, n, f1);
  vec2 id = gC2Id[n];
  c.rnd = hash33(vec3(id, 1.3));
  // each column breaks into drums along its length, every drum set back a little differently
  float yb = a.y * 0.55 + c.rnd.z * 9.0;
  float seg = floor(yb), fy = fract(yb);
  c.cross = min(fy, 1.0 - fy) / 0.55;
  c.lvl = 0.62 + uStep * (0.50 * (c.rnd.x - 0.5) + 0.26 * (hash13(vec3(id, seg)) - 0.5));
  return c;
}

float heightAt(vec3 p) {
  Column c = column(p);
  float j = min(c.bd, c.cross + 0.02);
  // rounded shoulders falling into a tight joint
  float sh = smoothstep(0.0, 0.075, j);
  return clamp(c.lvl, 0.0, 1.0) * (0.10 + 0.90 * sh);
}

void main() {
  vec3 q0 = vObjPos * uScale * 3.3 + vec3(0.31, 0.17, 0.45);
  gBend = 0.20 * (vec3(vnoise(q0 * 0.5), 0.0, vnoise(q0 * 0.5 + 5.3)) - vec3(0.5, 0.0, 0.5));
  float depth = 0.30 * uDepth;
  vec3 qm = colSpace(q0 + 0.5 * reliefSlide(depth));
  cells2Prepare(qm.xz, 0.62);
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.012, 0.045, r.px);

  Column c = column(r.p);
  float j = min(c.bd, c.cross + 0.02);

  // weathered basalt: grey-green, each column its own cast, tan rind blooming on the exposed faces
  float n1 = vnoise(r.p * 3.0), n2 = vnoise(r.p * 13.0), n3 = vnoise(q0 * 0.8 + 4.0);
  vec3 alb = uRock * (0.70 + 0.45 * c.rnd.y) * mix(vec3(1.0), vec3(0.90, 1.03, 0.95), c.rnd.z);
  alb *= 0.72 + 0.40 * n1 + 0.22 * n2 * fine;
  float rind = smoothstep(0.35, 0.75, n3 + 0.4 * (c.lvl - 0.6) + 0.25 * n1);
  alb = mix(alb, uRind * (0.8 + 0.3 * n1), rind * 0.65);
  // pale lichen dots on the dry faces
  float dots = smoothstep(0.80, 0.86, vnoise(r.p * 4.2 + 8.0)) * smoothstep(0.1, 0.3, j);
  alb = mix(alb, vec3(0.62, 0.68, 0.58), dots * 0.6 * fine);
  // joints: damp, dark, iron-stained at the lip
  alb = mix(alb, alb * vec3(0.75, 0.55, 0.38), (1.0 - smoothstep(0.05, 0.28, j)) * 0.6);
  alb *= mix(0.22, 1.0, smoothstep(0.0, 0.09, j));

  // moss grows out of the joints and furs their edges
  float reach = (0.035 + 0.30 * smoothstep(0.45, 0.85, vnoise(q0 * 0.8 + 2.0))) * uMossAmount * 1.6;
  float fuzz = vnoise(r.p * 16.0);
  float moss = (1.0 - smoothstep(reach * 0.5, reach, j + 0.07 * (fuzz - 0.5))) * step(0.001, uMossAmount);
  vec3 mossCol = uMoss * (0.45 + 0.9 * fuzz * fuzz + 0.3 * n1);
  mossCol = mix(mossCol, mossCol * vec3(1.25, 1.15, 0.5), smoothstep(0.6, 0.9, n2) * 0.5);
  alb = mix(alb, mossCol, moss);

  float cav = smoothstep(0.03, 0.5, r.h);
  alb *= mix(0.45, 1.0, cav);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.40, 0.46, 0.50), vec3(0.18, 0.20, 0.14));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);

  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  // dull stone; the moss holds dew that glints faintly
  float dew = moss * smoothstep(0.82, 0.95, fuzz) * (0.7 + 0.3 * sin(uTime * 0.7 + fuzz * 60.0));
  col += uLightColor * lit * (pow(ndh, 18.0) * 0.05 * (1.0 - moss) + dew * pow(ndh, 30.0) * 0.5);
  float fres = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += fres * 0.08 * cav * vec3(0.55, 0.68, 0.80);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
