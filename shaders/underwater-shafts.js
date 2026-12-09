import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'underwater-shafts',
  name: 'Underwater Shafts',
  family: 'Cinematic lighting',
  tagline: 'Shallow-water light: caustics rippling down from the surface, shafts of sun in the water, reds dying with distance into blue-green',
  concepts: ['projected animated caustics', 'view-space light shafts fanning from the sun', 'per-channel distance absorption', 'water-colour in-scatter fog', 'ambient from all around', 'GGX specular', 'drifting suspended particles'],
  perf: 'Moderate: four-step caustic, three shaft noise samples, one fbm, two particle layers.',
  background: '#0b5462',
  floor: { uSurface: '#b9a47a', uRough: 0.9 },
  params: {
    uWater: { type: 'color', value: '#0b5462', label: 'Water colour (match background)' },
    uSun: { type: 'color', value: '#e2fff0', label: 'Sunlight colour' },
    uSurface: { type: 'color', value: '#c9b693', label: 'Surface colour' },
    uCaustic: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.01, label: 'Caustics' },
    uShafts: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Light shafts' },
    uMurk: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Murk & particles' },
    uFill: { type: 'float', value: 0.5, min: 0, max: 1.5, step: 0.01, label: 'Water fill strength' },
    uRough: { type: 'float', value: 0.55, min: 0.08, max: 1, step: 0.01, label: 'Roughness' },
    uOutlineColor: { type: 'color', value: '#042830', label: 'Outline colour' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uWater;
uniform vec3 uSun;
uniform vec3 uSurface;
uniform float uCaustic;
uniform float uShafts;
uniform float uMurk;
uniform float uFill;
uniform float uRough;

const float PI = 3.14159265;
// GGX lobe * N.L with Schlick Fresnel; clamped so glints never run away
float specGGX(vec3 N, vec3 V, vec3 L, float rough, float f0) {
  vec3 H = normalize(L + V);
  float ndl = max(dot(N, L), 0.0), ndv = max(dot(N, V), 0.0) + 1e-3;
  float ndh = max(dot(N, H), 0.0), vdh = max(dot(V, H), 0.0);
  float a = max(rough * rough, 0.02), a2 = a * a;
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * d * d);
  float k = a * 0.5;
  float G = 0.25 / ((ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k));
  float F = f0 + (1.0 - f0) * pow(1.0 - vdh, 5.0);
  return min(D * G * F * ndl, 6.0);
}
// wrapped diffuse: w = 0 is Lambert, larger = bigger, softer source
float wrapDiff(float ndl, float w) {
  float x = clamp((ndl + w) / (1.0 + w), 0.0, 1.0);
  return x * mix(1.0, x, 0.5);
}
// filmic shoulder (ACES fit): highlights roll off instead of clipping
vec3 filmic(vec3 x) {
  return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// interfering trig waves, folded into bright caustic lines (after Dave Hoskins' tileable water)
float caustic(vec2 uv, float t) {
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) * 200.0), p.y / (cos(i.y + tt) * 200.0)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return pow(abs(c), 8.0);
}

float shaft(vec2 q) {
  return smoothstep(0.42, 0.72, vnoise(vec3(q * 1.5, uTime * 0.12)));
}

float specks(vec2 px, float cell, float seed) {
  vec2 g = px / cell + vec2(uTime * 0.07, uTime * 0.045) * (30.0 / cell);
  vec2 id = floor(g);
  vec3 h = hash33(vec3(id, seed));
  float r = length(fract(g) - 0.5 - (h.xy - 0.5) * 0.6);
  return (1.0 - smoothstep(0.03, 0.1, r)) * step(0.72, h.z) * (0.5 + 0.5 * sin(uTime * 1.3 + h.x * 40.0));
}

void main() {
  NPR s = nprSetup();
  vec3 P = vWorldPos;
  vec3 N = s.N;
  float tex = fbm(vObjPos * 5.0);
  vec3 alb = uSurface * (0.8 + 0.4 * tex);

  // sunlight arrives as parallel rays, bent toward vertical by the surface
  vec3 Ld = normalize(normalize(uLightPos - vec3(0.0, 0.7, 0.0)) + vec3(0.0, 1.1, 0.0));
  vec3 bx = normalize(cross(Ld, vec3(0.0, 0.0, 1.0)));
  vec3 by = cross(Ld, bx);
  vec2 q = vec2(dot(P, bx), dot(P, by));

  // caustic dapple, faded where it would alias
  float fw = max(fwidth(q.x), fwidth(q.y)) * 0.45;
  float ca = mix(caustic(q * 0.45, uTime * 0.7), 0.16, smoothstep(0.15, 0.5, fw));
  float sh = shaft(q);
  float d = wrapDiff(dot(N, Ld), 0.3);
  vec3 sun = uSun * uLightColor;
  vec3 light = sun * d * (0.4 + uCaustic * 2.6 * ca) * mix(1.0, 0.45 + 0.9 * sh, min(uShafts, 1.0));
  // the water itself glows from every side, a little more from above
  light += uWater * uFill * (0.9 + 1.4 * (0.5 + 0.5 * N.y));
  vec3 col = alb * light + sun * specGGX(N, s.V, Ld, uRough, 0.02) * (0.4 + ca) * 0.5;

  // absorption on the way to the lens: red goes first
  float dist = length(cameraPosition - P);
  col *= exp(-dist * uMurk * vec3(0.16, 0.035, 0.025));
  col = filmic(col);

  // shafts: parallel beams seen from inside the water fan out from the sun's direction,
  // so they are streaks around that axis in view space; brighter the more water we look through
  vec3 rd = -s.V;
  vec2 fan = normalize(vec2(dot(rd, bx), dot(rd, by)) + 1e-5);
  float rays = 0.6 * vnoise(vec3(fan * 22.0, uTime * 0.15)) + 0.4 * vnoise(vec3(fan * 51.0, 7.0 + uTime * 0.25));
  rays = smoothstep(0.38, 0.7, rays);
  float edge = smoothstep(4.5, 8.8, length(P.xz));
  float fog = 1.0 - exp(-dist * uMurk * 0.09);
  col = mix(col, uWater, clamp(max(fog, edge), 0.0, 1.0));
  col += sun * (uWater + 0.03) * rays * uShafts * 2.0 * (1.0 - exp(-dist * 0.12)) * (1.0 - edge);

  // marine snow drifting through the light
  vec2 px = screenPx();
  float sn = specks(px, 46.0, 1.0) + 0.6 * specks(px + 13.0, 27.0, 2.0);
  col += sun * sn * uMurk * 0.22 * (0.4 + 0.6 * sh) * (1.0 - edge);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
