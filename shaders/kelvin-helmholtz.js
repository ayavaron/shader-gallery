import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'kelvin-helmholtz',
  name: 'Kelvin-Helmholtz',
  family: 'Cloud surfaces',
  tagline: "Breaking-wave clouds: a row of crests curling over along each shear line, sunlit on the lip and shadowed inside the curl",
  concepts: ["cloud layer wound up by a vortex per wave (differential rotation of the domain)", "parallax relief march", "light march through the density (soft volume shadow)", "rolling crests (the winding breathes and the rows slide)", "frayed edges into sky", "forward-scatter silver lining"],
  perf: "Moderate: up to 14 height samples per pixel (5 march + 3 refine, 4 normal, 2 light), each a rotation and two exponentials; value noise is sampled once per pixel.",
  background: '#4f86c6',
  floor: { uScale: 0.6, uDepth: 0.8, uLining: 0.4 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSun: { type: 'color', value: '#fff3e2', label: 'Sunlit' },
    uShade: { type: 'color', value: '#6f86ad', label: 'Shade' },
    uSky: { type: 'color', value: '#4f86c6', label: 'Sky (match the backdrop)' },
    uCurl: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Curl winding' },
    uRoll: { type: 'float', value: 1.0, min: 0, max: 5, step: 0.05, label: 'Roll speed' },
    uLining: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Silver lining' },
    uOutlineColor: { type: 'color', value: '#101018', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uSun;
uniform vec3 uShade;
uniform vec3 uSky;
uniform float uCurl;
uniform float uRoll;
uniform float uLining;

#define RELIEF_STEPS 5
#define RELIEF_SHADOW_STEPS 2
#define RELIEF_SHADOW_HARD 6.0
#define RELIEF_EPS 0.012
// ---- relief kit (shared by the Cloud surfaces family; self-contained in each file) ----
// The material is a solid 3D height field in object space. The view ray is marched a little way
// under the surface until it meets that field (parallax occlusion without UVs or vertex
// displacement), a second short march toward the light adds up the cloud in the way (soft volume shadow), and the gradient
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
      // one bisection, then a secant step between the two ends: exact enough on smooth
      // density that the march never shows as terraces
      float m = 0.5 * (fPrev + f);
      if (1.0 - heightAt(q0 + sv * m) - m <= 0.0) f = m; else fPrev = m;
      float gA = 1.0 - heightAt(q0 + sv * fPrev) - fPrev;
      float gB = 1.0 - heightAt(q0 + sv * f) - f;
      f = mix(fPrev, f, clamp(gA / max(gA - gB, 1e-4), 0.0, 1.0));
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

  // light march: climb from the hit point toward the light through the density above
  float cl = dot(Lo, No);
  float occ = 0.0;
  if (cl > 0.0 && deepPx > 2.0) {
    vec3 lv = Lo * (depth / max(cl, 0.3));
    float df = 1.0 - r.h;
    for (int j = 1; j <= RELIEF_SHADOW_STEPS; j++) {
      float c = df * float(j) / float(RELIEF_SHADOW_STEPS);
      occ += max(heightAt(r.p + lv * c) - r.h - c, 0.0);   // how much cloud the light has to cross
    }
  }
  r.shadow = exp(-occ * RELIEF_SHADOW_HARD / float(RELIEF_SHADOW_STEPS));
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

// turns each finer scale so it never lines up with the one above
const mat3 TURN = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.00, 0.48, 0.64, 0.60);
// a smooth lumpy field, about -1.5..1.5, made of sines only
float lumps(vec3 q) { return dot(sin(q), cos(q.yzx)); }
// soft volume light, 0..1: wrapped far round, on a normal blended back toward the form's own so
// no billow gets a hard terminator, dimmed by the density in the way and by depth in the hollows
float softLight(Relief r, float keep, float wrap, float shadowAmt) {
  vec3 Ns = normalize(mix(r.Ng, r.N, keep));
  float sun = clamp((dot(Ns, r.L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float form = smoothstep(-0.45, 0.45, dot(r.Ng, r.L));
  return sun * form * mix(1.0, r.shadow, shadowAmt) * mix(0.45, 1.0, smoothstep(0.0, 0.75, r.h));
}

vec2 gWob;    // bends the shear lines, sampled once per pixel

// Shear lines are rows stacked along y. Along each, one vortex per cell winds the top of the
// cloud layer round itself, the way the real instability does: turn the space near the eye by an
// angle that dies off with distance, then ask which side of the layer's edge you are on.
// arm returns how close to the eye of the curl this is.
float wave(vec3 p, out float arm) {
  float y = p.y + gWob.y;
  float row = floor(y), fy = fract(y) - 0.5;
  float rr = fract(row * 0.618034);
  float su = (p.x * 0.94 + p.z * 0.34 + gWob.x) * 0.75 + rr * 5.0 - uTime * uRoll * (0.05 + 0.04 * rr);
  vec2 d = vec2(fract(su) - 0.5, fy - 0.04);
  float r2 = dot(d, d);
  arm = exp(-r2 / 0.03);
  float ang = uCurl * (5.2 + 0.7 * sin(uTime * uRoll * 0.5 + rr * 6.2832)) * exp(-r2 / 0.036);
  float ca = cos(ang), sa = sin(ang);
  float ty = sa * d.x + ca * d.y;                      // height above the layer's edge, after winding
  float lean = 0.10 * sin((fract(su) - 0.5) * 6.2832 + 1.2) * (1.0 - arm);      // the crests lean before they break
  return smoothstep(0.045, -0.045, ty - lean) * smoothstep(-0.36, -0.26, ty);
}

float heightAt(vec3 p) {
  float arm;
  return clamp(wave(p, arm), 0.0, 1.0);
}

void main() {
  vec3 q0 = vObjPos * uScale * 1.9 + vec3(0.2, 0.35, 0.1);
  gWob = 0.5 * (vec2(vnoise(q0 * 0.45), vnoise(q0 * 0.45 + 41.0)) - 0.5);
  Relief r = reliefMarch(q0, 0.22 * uDepth);
  float arm;
  float d = wave(r.p, arm);
  float fray = 0.6 * (vnoise(r.p * 5.0 + 3.0) - 0.5) + 0.4 * (vnoise(r.p * 13.0) - 0.5);
  float body = smoothstep(0.05, 0.6, d + 0.7 * fray * (1.0 - d));

  float toSun = dot(r.Ng, r.L);
  float lit = softLight(r, 0.75, 0.5, 0.9) * (0.9 + 0.3 * fray);
  lit *= mix(1.0, 1.0 - exp(-4.0 * r.h - 0.2), 0.5 * smoothstep(0.0, 0.6, toSun));     // powder
  vec3 shade = uShade * (0.7 + 0.4 * (r.N.y * 0.5 + 0.5)) * (1.0 - 0.3 * arm);
  vec3 col = mix(shade, uSun * 0.97 * uLightColor, smoothstep(0.0, 0.85, lit));
  float thin = 1.0 - smoothstep(0.0, 0.5, d);
  col = mix(col, mix(uShade * 1.1, uSky, 0.35), thin * 0.4);
  float fwd = pow(clamp(dot(-r.V, r.L), 0.0, 1.0), 3.0);
  float edge = 1.0 - max(dot(r.Ng, r.V), 0.0);
  col += uLining * fwd * (0.5 * arm + 0.5 * thin + 0.8 * pow(edge, 3.0)) * uSun * uLightColor;
  vec3 sky = uSky * (0.92 + 0.14 * smoothstep(-0.5, 1.0, toSun));
  col = mix(sky, min(col, vec3(1.0)), body * (1.0 - 0.5 * pow(edge, 3.0)));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
