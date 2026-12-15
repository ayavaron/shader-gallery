import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'iron-seep-rock',
  name: 'Iron Seep Rock',
  family: 'Shenandoah: rock',
  tagline: 'A weeping roadcut on Skyline Drive: dark wet ledges under a thin sheet of trickling water, orange-red iron bloom where it runs and slick green-black algae at its edges',
  concepts: ['ledged rock height field with parallax relief march', 'self-shadowing toward the light', 'flow paths that follow gravity in object space', 'animated water film with screen-space ripple normals', 'iron oxide and algae deposition bands', 'wet / dry specular split with fresnel sky'],
  perf: 'Up to 13 height samples per pixel (6 march + 2 refine, 4 normal, 2 shadow) of a few sines each, plus nine value-noise lookups for flow, stains and ripples.',
  background: '#0e1417',
  floor: { uScale: 0.6, uDepth: 0.8, uSpeed: 0.2, uSeep: 0.32 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uRock: { type: 'color', value: '#3f4346', label: 'Rock' },
    uIron: { type: 'color', value: '#a5501e', label: 'Iron oxide' },
    uAlgae: { type: 'color', value: '#33491f', label: 'Algae' },
    uSeep: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Seep amount' },
    uIronAmount: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Iron staining' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Trickle speed' },
    uOutlineColor: { type: 'color', value: '#0a0d0e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform vec3 uRock;
uniform vec3 uIron;
uniform vec3 uAlgae;
uniform float uSeep;
uniform float uIronAmount;
uniform float uSpeed;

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

vec3 gUp;   // world up, in object space: water runs the other way

float heightAt(vec3 p) {
  // blocky rock: broad lumps, cut into ledges that overhang a little on their lower side
  float n = lump(p * 2.3 + 2.0);
  float s = fract(dot(p, gUp) * 0.55 + 1.1 * n);
  return 0.16 + 0.40 * n + 0.07 * lump(p.zxy * 8.0) + 0.36 * smoothstep(0.0, 0.06, s) * (1.0 - 0.8 * s);
}

void main() {
  vec3 q0 = vObjPos * uScale * 4.0 + vec3(0.31, 0.17, 0.45);
  gUp = normalize(inverse(mat3(modelMatrix)) * vec3(0.0, 1.0, 0.0));
  float depth = 0.26 * uDepth;
  Relief r = reliefMarch(q0, depth);
  float fine = 1.0 - smoothstep(0.012, 0.045, r.px);

  // gravity frame: u runs up the face, lat spans across it
  float u = dot(r.p, gUp);
  vec3 lat = r.p - gUp * u;
  float t = uTime * uSpeed;

  // flow paths: long threads down the face that gather in the low places
  float path = vnoise(lat * 1.15 + gUp * (u * 0.10) + 3.0);
  float braid = vnoise(lat * 4.6 + gUp * (u * 0.35) + 6.0);
  float f = path + 0.22 * (braid - 0.5) - 0.20 * (r.h - 0.5) + 0.55 * (uSeep - 0.5);
  float wet = smoothstep(0.40, 0.52, f) * step(0.001, uSeep);
  float film = smoothstep(0.52, 0.64, f) * step(0.001, uSeep);

  float n1 = vnoise(r.p * 2.6 + 1.0), n2 = vnoise(r.p * 12.0);
  vec3 alb = uRock * (0.70 + 0.45 * n1 + 0.22 * n2 * fine);
  alb = mix(alb, alb * vec3(1.10, 1.0, 0.86), smoothstep(0.5, 0.8, vnoise(q0 * 0.6 + 8.0)) * 0.6);
  alb = mix(alb, alb * alb * 1.6 + alb * 0.12, wet * 0.85);       // wet rock goes dark

  // iron: thin rusty wash along the damp margins, thick orange bloom where the film runs
  float streak = 0.6 * vnoise(lat * 5.5 + gUp * (u * 0.30) + 9.0) + 0.4 * vnoise(lat * 13.0 + gUp * (u * 0.6) + 3.0);
  float bloom = smoothstep(0.58, 0.78, f + 0.30 * (streak - 0.5)) * uIronAmount * step(0.001, uSeep);
  float wash = wet * (1.0 - bloom) * smoothstep(0.35, 0.65, streak) * uIronAmount;
  vec3 iron = mix(uIron * vec3(0.38, 0.28, 0.22), uIron * vec3(1.10, 0.98, 0.70), smoothstep(0.30, 0.85, streak));
  iron *= 0.75 + 0.35 * n1;
  alb = mix(alb, iron * 0.5, wash * 0.6);
  alb = mix(alb, iron, bloom * (0.55 + 0.4 * streak));

  // algae: slimy green-black mats along the edges of the flow, never in its fast middle
  float marg = wet * (1.0 - smoothstep(0.58, 0.70, f));
  float alg = marg * smoothstep(0.36, 0.56, vnoise(lat * 3.0 + gUp * (u * 0.5) + 12.0) + 0.2 * n2) * (1.0 - 0.7 * bloom);
  alb = mix(alb, uAlgae * (0.45 + 0.9 * n1), alg * 0.85);

  float cav = smoothstep(0.08, 0.6, r.h);
  alb *= mix(0.45, 1.0, cav);

  // the water film: ripples sliding down the face, as a bump on top of the rock relief
  float rip = vnoise(lat * 7.0 + gUp * (u * 1.6 + t * 1.4)) + 0.5 * vnoise(lat * 15.0 + gUp * (u * 3.0 + t * 2.6));
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 R1 = cross(dpy, r.Ng), R2 = cross(r.Ng, dpx);
  float det = dot(dpx, R1);
  vec3 grad = sign(det) * (dFdx(rip) * R1 + dFdy(rip) * R2);
  vec3 Nw = normalize(mix(r.N, r.Ng, 0.45 * film) - grad / max(abs(det), 1e-9) * 0.012 * film * fine);

  float dif = reliefDiffuse(r, 0.2);
  vec3 amb = reliefAmbient(r, cav, vec3(0.38, 0.45, 0.52), vec3(0.18, 0.19, 0.14));
  vec3 col = alb * (amb + dif * 1.05 * uLightColor);

  float lit = reliefLit(r);
  float ndhR = max(dot(r.N, r.H), 0.0);
  float ndhW = max(dot(Nw, r.H), 0.0);
  float fres = pow(1.0 - max(dot(Nw, r.V), 0.0), 4.0);
  vec3 refl = reflect(-r.V, Nw);
  vec3 sky = mix(vec3(0.10, 0.14, 0.10), vec3(0.62, 0.72, 0.82), smoothstep(-0.2, 0.6, refl.y));
  float skyFace = 0.3 + 0.7 * smoothstep(-0.3, 0.5, dot(r.Ng, r.L));
  float slick = max(wet * 0.45, max(film, alg * 0.8));
  vec3 wetSpec = uLightColor * lit * (pow(ndhW, 220.0) * 1.6 + pow(ndhW, 36.0) * 0.16) + (0.03 + 0.5 * fres) * sky * skyFace * cav;
  // pulses of thicker water running down the film
  float pulse = smoothstep(0.62, 0.8, vnoise(lat * 5.0 + gUp * (u * 0.7 + t * 0.9) + 4.0));
  wetSpec += film * pulse * 0.05 * sky * skyFace;
  vec3 drySpec = uLightColor * lit * pow(ndhR, 14.0) * 0.04;
  col += mix(drySpec, wetSpec, slick);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
