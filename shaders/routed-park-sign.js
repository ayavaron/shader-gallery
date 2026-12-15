import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'routed-park-sign',
  name: 'Routed Park Sign',
  family: 'Shenandoah: built & historic',
  tagline: 'A trailhead signpost: a dark brown stained board with a few lines of big routed letters painted cream-yellow, plain varnished wood around them, greying at the edges',
  concepts: ['short centred words of procedural block glyphs on a 2x2 stroke lattice', 'U-profile router grooves in a parallax relief march', 'self-shadowing in the grooves', 'flat-sawn growth rings with raised latewood', 'worn paint and stain revealing bare wood', 'satin varnish sheen', 'drifting canopy dapple'],
  perf: 'Up to 15 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow), each a ring lookup and one glyph (three sine hashes).',
  background: '#1b1f1c',
  floor: { uScale: 0.6, uDepth: 0.6, uLetters: 0.0 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Letter size (inverse)' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Groove depth' },
    uStainCol: { type: 'color', value: '#4b301f', label: 'Wood stain' },
    uPaint: { type: 'color', value: '#e8d595', label: 'Letter paint' },
    uWear: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Wear' },
    uRings: { type: 'float', value: 18, min: 6, max: 40, step: 0.1, label: 'Ring density' },
    uLetters: { type: 'float', value: 3, min: 0, max: 3, step: 1, label: 'Lines of text' },
    uGloss: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Varnish' },
    uOutlineColor: { type: 'color', value: '#120d09', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uStainCol;
uniform vec3 uPaint;
uniform float uWear;
uniform float uRings;
uniform float uGloss;
uniform float uLetters;

#define RELIEF_STEPS 6
#define RELIEF_REFINE 4
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 4.0
#define RELIEF_EPS 0.002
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

float h11(float k, float seed) { return fract(sin(k * 12.9898 + seed * 78.233) * 43758.5453); }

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

float gFace;   // 1 on faces turned toward +-z, where the letters are routed

const float PLANK = 1.1;
// x = height, y = groove (0 none .. 1 at the bottom), z = latewood, w = plank seam
vec4 boards(vec3 p) {
  vec2 o = p.xy - vec2(0.03, 0.11);              // object-centred x, y (the offset added in main)
  // wide flat-sawn boards, seams kept clear of the lettering
  float py = (o.y + 0.5 * PLANK) / (PLANK);
  float pk = floor(py);
  float ly = (fract(py) - 0.5) * PLANK;
  float pr = h11(pk, 2.0);
  vec2 rc2 = vec2(ly * 0.6 + 0.7 + 0.4 * pr, p.z + 0.9);
  float rc = length(rc2) + 0.014 * sin(p.x * 2.4 + pr * 10.0) + 0.006 * sin(p.x * 9.0 + pk);
  float ring = fract(rc * uRings);
  float late = smoothstep(0.55, 0.8, ring) * (1.0 - smoothstep(0.88, 1.0, ring));
  float h = 0.86 + 0.06 * late * uWear;
  float es = (0.5 - abs(fract(py) - 0.5)) * PLANK;
  float seam = 1.0 - smoothstep(0.0, 0.009, es);
  h = min(h, 0.15 + 0.71 * smoothstep(0.0, 0.009, es));
  // a few centred lines of big routed letters, each line a short word
  float groove = 0.0;
  float n = floor(uLetters + 0.5);
  float pitch = 0.37;
  float li = floor(-o.y / pitch + n * 0.5);
  if (gFace > 0.01 && n > 0.5 && li >= 0.0 && li < n) {
    float yc = -(li + 0.5 - n * 0.5) * pitch;
    float gh = 0.25;
    float v = (o.y - yc) / gh + 0.5;
    float nw = 3.0 + floor(h11(li, 41.0) * 3.0);          // 3 to 5 letters
    float cw = 0.185;
    float gx = o.x / cw + nw * 0.5;
    float gi = floor(gx);
    if (gi >= 0.0 && gi < nw && v > -0.3 && v < 1.3) {
      float gid = gi * 7.0 + li * 1301.0 + 17.0;
      vec2 uv = vec2((fract(gx) - 0.15) / 0.7, v);
      float d = glyphDist(uv, gid) * gh;
      float w = 0.026;
      groove = sqrt(max(1.0 - (d * d) / (w * w), 0.0)) * gFace;
      h = mix(h, 0.86 - 0.8 * groove, step(d, w));
    }
  }
  return vec4(h, groove, late, seam);
}

float heightAt(vec3 p) { return boards(p).x; }

vec3 bumpN(vec3 N, float h) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  g *= smoothstep(0.12, 0.45, abs(dot(N, normalize(cameraPosition - vWorldPos))));   // fade at grazing angles, where march layers alias
  return normalize(abs(det) * N - g);
}

void main() {
  vec3 q0 = vObjPos * uScale + vec3(0.03, 0.11, 0.0);
  gFace = smoothstep(0.35, 0.6, abs(normalize(vObjNormal).z));
  float fine = 1.0 - smoothstep(0.004, 0.02, length(fwidth(q0)));
  Relief r = reliefMarch(q0, 0.04 * uDepth * grazeK());
  vec4 s = boards(r.p);

  float fib = vnoise(vec3(r.p.x * 30.0, r.p.y * 300.0, r.p.z * 300.0));
  float m1 = vnoise(r.p * vec3(2.0, 6.0, 6.0));
  // stained wood: dark latewood lines, lighter earlywood, sun-faded on the upper faces
  vec3 up = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
  float sun = smoothstep(-0.2, 0.8, dot(r.Ng, up));
  vec3 wood = uStainCol * mix(1.08, 0.72, s.z) * (0.85 + 0.25 * m1 + 0.2 * (fib - 0.5) * fine);
  wood = mix(wood, wood * vec3(1.45, 1.3, 1.15), sun * uWear * 0.6);
  // bare wood where the stain has worn off the raised grain
  float bare = smoothstep(0.62, 0.75, m1 + 0.25 * s.z) * uWear * 0.7;
  wood = mix(wood, vec3(0.42, 0.30, 0.19) * (0.8 + 0.3 * fib), bare * s.z);
  // the routed letters: cream-yellow paint, worn through to raw wood in patches and along the rims
  float inG = smoothstep(0.05, 0.25, s.y);
  float pw = vnoise(r.p * 16.0) * 0.75 + vnoise(r.p * 55.0) * 0.25;
  float paint = inG * smoothstep(uWear * 0.3, uWear * 0.3 + 0.04, pw) * smoothstep(0.0, 0.3, s.y);
  vec3 raw = vec3(0.55, 0.40, 0.25) * (0.8 + 0.3 * fib);
  vec3 alb = mix(wood, mix(raw * 0.8, uPaint * (0.92 + 0.12 * m1), paint), inG);
  alb = mix(alb, vec3(0.03, 0.02, 0.015), s.w * 0.85);
  // weathering at the edges: faces turned away from the lettered front go grey and dry
  float side = 1.0 - smoothstep(0.15, 0.6, abs(normalize(vObjNormal).z));
  alb = mix(alb, vec3(0.36, 0.32, 0.27) * (0.8 + 0.4 * fib), side * uWear * 0.5 * (1.0 - inG));
  // the upper wall of each groove sits in its own shadow
  alb *= 1.0 - 0.45 * inG * clamp(-dot(r.N, up) * 2.5, 0.0, 1.0);
  alb *= mix(0.6, 1.0, smoothstep(0.1, 0.6, r.h));

  r.N = bumpN(r.N, fib * 0.0007 * fine / uScale);
  float cav = smoothstep(0.0, 0.5, r.h);
  float dif = reliefDiffuse(r, 0.15);
  float dap = 0.8 + 0.32 * smoothstep(0.3, 0.7, vnoise(vWorldPos * 1.1 + vec3(uTime * 0.05, 0.0, uTime * 0.035)));
  vec3 amb = reliefAmbient(r, mix(0.35, 1.0, cav), vec3(0.38, 0.41, 0.47), vec3(0.22, 0.19, 0.15));
  vec3 col = alb * (amb + dif * dap * 1.15 * uLightColor);
  // satin varnish: a soft highlight on the face, duller on the paint and worn patches
  float lit = reliefLit(r);
  float ndh = max(dot(r.N, r.H), 0.0);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(r.N, r.V), 0.0), 5.0);
  col += lit * (pow(ndh, 40.0) * 0.5 + fres * 0.1) * uGloss * (1.0 - inG * 0.6) * (1.0 - bare * 0.7) * uLightColor;
  float rim = pow(1.0 - max(dot(r.Ng, r.V), 0.0), 3.0);
  col += rim * 0.08 * cav * vec3(0.50, 0.58, 0.70);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
