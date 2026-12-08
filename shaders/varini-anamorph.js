import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'varini-anamorph',
  name: 'Anamorphic Rings',
  family: 'Depth illusions',
  tagline: 'Paint scattered over every object snaps into flat floating rings from one viewpoint, and the rings cast a real shadow',
  concepts: ['projective mapping from a sweet-spot eye (anamorphosis)', 'unlit paint against cel-shaded plaster (flatness cue)', 'shadow of the virtual flat figure, ray-cast toward the scene light', 'alignment-driven saturation', 'fwidth anti-aliased rings in projected space', 'slow orbit of the sweet spot'],
  perf: 'Cheap: two projections and a ray-plane hit per pixel.',
  background: '#e6e2da',
  floor: { uPlaster: '#d9d4ca' },
  params: {
    uPlaster: { type: 'color', value: '#f5f2ec', label: 'Plaster' },
    uPaint: { type: 'color', value: '#e8402a', label: 'Paint' },
    uPaint2: { type: 'color', value: '#1f4fd8', label: 'Paint, inner ring' },
    uAzimuth: { type: 'float', value: 38, min: -180, max: 180, step: 0.5, label: 'Sweet spot azimuth (deg)' },
    uElevation: { type: 'float', value: 19, min: -10, max: 85, step: 0.5, label: 'Sweet spot elevation (deg)' },
    uDistance: { type: 'float', value: 10.5, min: 3, max: 30, step: 0.1, label: 'Sweet spot distance' },
    uSize: { type: 'float', value: 0.85, min: 0.3, max: 3, step: 0.01, label: 'Figure size' },
    uSway: { type: 'float', value: 3.0, min: 0, max: 40, step: 0.5, label: 'Sweet spot sway (deg)' },
    uShadow: { type: 'float', value: 0.4, min: 0, max: 1, step: 0.01, label: 'Figure shadow' },
    uFlat: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Paint flatness' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uPlaster;
uniform vec3 uPaint;
uniform vec3 uPaint2;
uniform float uAzimuth;
uniform float uElevation;
uniform float uDistance;
uniform float uSize;
uniform float uSway;
uniform float uShadow;
uniform float uFlat;

// x: outer rings, y: inner ring and bar. q is in figure units, aa its pixel footprint
vec2 figure(vec2 q, float aa) {
  float d = length(q);
  float outer = 1.0 - smoothstep(0.022 - aa, 0.022 + aa, abs(d - 0.21));
  outer = max(outer, 1.0 - smoothstep(0.012 - aa, 0.012 + aa, abs(d - 0.155)));
  float inner = 1.0 - smoothstep(0.02 - aa, 0.02 + aa, abs(d - 0.085));
  // a bar through the middle, clipped to the outer ring
  float bar = (1.0 - smoothstep(0.011 - aa, 0.011 + aa, abs(q.y + q.x * 0.35))) * (1.0 - smoothstep(0.188 - aa, 0.188 + aa, d));
  return vec2(outer, max(inner, bar) * (1.0 - outer));
}

void main() {
  NPR s = nprSetup();
  const vec3 T = vec3(0.0, 0.75, 0.0);
  float az = radians(uAzimuth + uSway * sin(uTime * 0.5));
  float el = radians(uElevation + uSway * 0.4 * sin(uTime * 0.37 + 1.0));
  vec3 E = T + uDistance * vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
  vec3 f = normalize(T - E);
  vec3 rt = normalize(cross(f, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, f);

  // where this point sits in the sweet spot's picture plane
  vec3 dir = vWorldPos - E;
  vec2 q = vec2(dot(dir, rt), dot(dir, up)) / max(dot(dir, f), 1e-3) / uSize;
  float aa = 0.7 * length(vec2(length(dFdx(q)), length(dFdy(q)))) + 1e-5;
  vec2 fig = figure(q, aa);

  // the figure as a real flat thing floating on a plane through the scene centre: its shadow
  vec3 toL = uLightPos - vWorldPos;
  float den = dot(toL, f);
  float sp = dot(T - vWorldPos, f) / (abs(den) < 1e-4 ? 1e-4 : den);
  vec3 X = vWorldPos + toL * sp - T;
  vec2 qs = vec2(dot(X, rt), dot(X, up)) / uDistance / uSize;
  float sa = 0.7 * length(vec2(length(dFdx(qs)), length(dFdy(qs)))) + 0.004;
  vec2 sf = figure(qs, sa);
  float shadow = max(sf.x, sf.y) * step(0.0, sp) * step(sp, 1.0) * uShadow;

  // plaster: soft two-step cel with a cool bounce
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float shade = 0.62 + 0.26 * smoothstep(0.42, 0.56, wrap) + 0.12 * smoothstep(0.8, 0.86, wrap);
  vec3 plaster = uPlaster * shade * uLightColor;
  plaster = mix(plaster, plaster * vec3(0.8, 0.86, 1.0), 0.5 * (1.0 - smoothstep(0.3, 0.6, wrap)));
  plaster *= 1.0 - shadow * 0.55 * smoothstep(0.35, 0.6, wrap);

  // paint is nearly unlit, and at its most vivid when you stand on the sweet spot
  float align = smoothstep(0.985, 1.0, dot(normalize(cameraPosition - T), normalize(E - T)));
  vec3 paint = mix(uPaint, uPaint2, fig.y / max(fig.x + fig.y, 1e-4));
  paint *= mix(shade, 1.0, uFlat) * (0.85 + 0.15 * align);
  vec3 col = mix(plaster, paint, clamp(fig.x + fig.y, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
