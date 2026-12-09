import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'ember-bed',
  name: 'Ember Bed',
  family: 'Fire',
  tagline: 'Glowing charcoal: black crusted lumps under a grey ash skin, with cracks between them that breathe from deep red to yellow and shimmer with heat',
  concepts: ['cellular lump field (nearest two of eight jittered cells)', 'parallax relief march into the cracks', 'blackbody emission by depth and a breathing heat wave', 'ash skin on the tops, lit by the scene light', 'heat shimmer: the pattern wobbles on a fast rising ripple', 'whole lumps that light up and fade'],
  perf: 'Moderate: up to 7 lump-field samples per pixel (4 march + 2 refine, 1 final) at 8 hashes each, plus 7 value-noise taps. The relief normal is analytic.',
  background: '#0b0605',
  floor: { uScale: 0.55, uHeat: 0.6, uDepth: 0.8, uAsh: 0.6 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Breathing speed' },
    uHeat: { type: 'float', value: 1.0, min: 0, max: 1.6, step: 0.01, label: 'Heat' },
    uCrack: { type: 'float', value: 1.0, min: 0.3, max: 2.5, step: 0.01, label: 'Crack width' },
    uAsh: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Ash skin' },
    uShimmer: { type: 'float', value: 1.0, min: 0, max: 3, step: 0.01, label: 'Heat shimmer' },
    uCoal: { type: 'color', value: '#15110f', label: 'Charcoal' },
    uOutlineColor: { type: 'color', value: '#050202', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uHeat;
uniform float uCrack;
uniform float uAsh;
uniform float uShimmer;
uniform vec3 uCoal;
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

// black -> deep red -> orange -> yellow -> warm white; never reaches flat white
vec3 blackbody(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = vec3(smoothstep(0.0, 0.42, t), smoothstep(0.22, 0.85, t), smoothstep(0.62, 1.15, t));
  return c * c * vec3(1.0, 0.92, 0.75);
}

// Lumps: the nearest two of eight jittered cell points.
// returns x = distance to the nearest, y = gap to the second nearest (0 on a crack), z = lump random;
// g = gradient of y
vec3 lumpField(vec3 p, out vec3 g) {
  vec3 b = floor(p - 0.5), f = p - b;
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  vec3 r1 = vec3(0.0), r2 = vec3(0.0);
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = vec3(float(i), float(j), float(k));
    vec3 h = hash33(b + c);
    vec3 r = c + 0.22 + 0.56 * h - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; r2 = r1; d1 = d; r1 = r; id = h.x; }
    else if (d < d2) { d2 = d; r2 = r; }
  }
  d1 = sqrt(d1); d2 = sqrt(d2);
  g = r1 / max(d1, 1e-4) - r2 / max(d2, 1e-4);
  return vec3(d1, d2 - d1, id);
}

// height 0 (crack floor) .. 1 (lump top); s is the unshaped ramp
float lumpHeight(vec3 v, out float s) {
  s = clamp((v.y - 0.03 * uCrack) / 0.17, 0.0, 1.0);
  return s * (2.0 - s) * (0.70 + 0.30 * v.z);
}
float heightAt(vec3 p) {
  vec3 g; float s;
  return lumpHeight(lumpField(p, g), s);
}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  float ndv = max(dot(Ng, V), 0.0);
  float t = uTime * uSpeed;

  // pattern space: the object's own space, kept upright so heat rises in world space
  vec3 q0 = (vWorldPos - modelMatrix[3].xyz) * uScale * 6.5 + vec3(3.7, 1.3, 5.1);
  float px = length(fwidth(q0));
  // bend the cells so the lumps are not tidy polyhedra
  q0 += 0.22 * sin(q0.yzx * 1.7 + vec3(0.0, 2.1, 4.2)) + 0.12 * sin(q0.zxy * 3.9 + vec3(1.3, 0.2, 2.9));

  // heat shimmer: the whole pattern wobbles on a fast rising ripple
  vec3 g;
  vec3 rp = vec3(q0.x * 2.6, q0.y * 2.6 - t * 3.2, q0.z * 2.6);
  vec2 rip = vec2(vnoise(rp), vnoise(rp + 19.0)) - 0.5;
  q0 += uShimmer * 0.045 * vec3(rip.x, 0.4 * (rip.x - rip.y), rip.y);

  // relief march down into the cracks
  float D = 0.42 * uDepth;
  vec3 sv = -V * (D / max(ndv, 0.3));
  int steps = clamp(int(D / max(px, 1e-5) * 1.5), 2, 4);
  float fPrev = 0.0, f = 0.0;
  for (int i = 1; i <= steps; i++) {
    f = float(i) / float(steps);
    if (1.0 - heightAt(q0 + sv * f) - f <= 0.0) {
      for (int k = 0; k < 2; k++) {
        float m = 0.5 * (fPrev + f);
        if (1.0 - heightAt(q0 + sv * m) - m <= 0.0) f = m; else fPrev = m;
      }
      f = 0.5 * (fPrev + f);
      break;
    }
    fPrev = f;
  }
  vec3 p = q0 + sv * f;
  float s;
  vec3 fld = lumpField(p, g);
  float h = lumpHeight(fld, s);

  // relief normal from the analytic gradient
  vec3 gh = g * ((2.0 - 2.0 * s) / 0.17) * (0.70 + 0.30 * fld.z);
  gh -= Ng * dot(gh, Ng);
  vec3 N = normalize(Ng - gh * D * 0.9);

  // heat: a slow wave drifting through the bed, plus each lump breathing on its own clock
  float wave = vnoise(p * 0.32 + vec3(t * 0.13, -t * 0.05, -t * 0.09));
  float breath = 0.5 + 0.5 * sin(t * 0.9 + fld.z * 6.283 + wave * 5.0);
  float heat = uHeat * (0.20 + 0.30 * breath + 1.15 * wave * wave + 0.25 * wave);
  float mott = vnoise(p * 4.3);
  float grain = vnoise(p * 11.0);
  float pit = 1.0 - h;
  float T = heat * pit * pit * (0.92 + 0.16 * mott);
  // some lumps glow right through
  float hot = smoothstep(0.78, 1.0, fld.z * 0.55 + wave * 0.75) * smoothstep(0.2, 0.6, breath + 0.3);
  T = max(T, hot * heat * (0.34 + 0.22 * mott) * (0.75 + 0.25 * pit));

  // ash skin: settles on the tops, thicker where the coal is cooler
  float ash = clamp(uAsh * smoothstep(0.30, 0.85, h) * smoothstep(0.52, 0.80, 0.6 * vnoise(p * 2.3 + 7.0) + 0.4 * mott + 0.2 * (1.0 - breath)), 0.0, 1.0);
  vec3 alb = mix(uCoal * (0.6 + 0.8 * grain), vec3(0.30, 0.29, 0.28) * (0.45 + 0.9 * grain), ash);

  float form = smoothstep(-0.2, 0.3, dot(Ng, L));
  float dif = max(dot(N, L), 0.0) * form;
  float amb = (0.16 + 0.14 * (N.y * 0.5 + 0.5)) * mix(0.25, 1.0, h);
  vec3 col = alb * (amb + dif * 0.9 * uLightColor);
  // glassy facets of the charcoal
  vec3 H = normalize(L + V);
  col += (1.0 - ash) * 0.10 * pow(max(dot(N, H), 0.0), 26.0) * form * step(0.55, grain + 0.3 * mott) * uLightColor;

  // the cracks light the lump sides from below
  float side = pit * (1.0 - pit) * 4.0;
  col += mix(alb, vec3(0.08), 0.5) * blackbody(heat * 0.5) * side * 1.6;

  vec3 glow = blackbody(T) * (1.0 - 0.8 * ash * (1.0 - pit));
  // far away the cracks are thinner than a pixel: settle to a dull mean glow
  float far = smoothstep(0.25, 0.8, px);
  col = mix(col + glow, uCoal + blackbody(heat * 0.45) * 0.5, far);

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
