import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'star-sapphire',
  name: 'Star Sapphire',
  family: 'Light & optics',
  tagline: 'Cabochon gem with a six-ray star that glides under the light, hexagonal growth zoning and a lit far side',
  concepts: ['asterism (three needle sets, great-circle rays)', 'hexagonal growth zoning', 'silk streak sheen', 'fake gem transmission', 'cel window highlight'],
  perf: 'Light: one fbm and three value-noise lookups, a 3-step loop.',
  background: '#070a1c',
  floor: { uGloss: 0.0, uStarAmt: 0.35, uZoning: 0.3, uBody: '#0c1440', uGlow: '#24348a' },
  params: {
    uBody: { type: 'color', value: '#14238f', label: 'Body' },
    uGlow: { type: 'color', value: '#5a86ff', label: 'Inner glow' },
    uStar: { type: 'color', value: '#eaf2ff', label: 'Star' },
    uStarAmt: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Star strength' },
    uSharp: { type: 'float', value: 0.07, min: 0.02, max: 0.3, step: 0.005, label: 'Ray width' },
    uReach: { type: 'float', value: 0.55, min: 0.1, max: 1, step: 0.01, label: 'Ray length' },
    uSilk: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.02, label: 'Silk' },
    uZoning: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.02, label: 'Growth zoning' },
    uGloss: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Polish highlight' },
    uTilt: { type: 'float', value: 0.35, min: -1.57, max: 1.57, step: 0.01, label: 'Crystal tilt' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;   // three.js fills this in: the crystal turns with the object
uniform vec3 uBody;
uniform vec3 uGlow;
uniform vec3 uStar;
uniform float uStarAmt;
uniform float uSharp;
uniform float uReach;
uniform float uSilk;
uniform float uZoning;
uniform float uTilt;
uniform float uGloss;

void main() {
  NPR s = nprSetup();

  // crystal frame in object space: c is the optic axis, the needles lie in the plane across it
  float ct = cos(uTilt), st = sin(uTilt);
  vec3 cO = vec3(st, ct, 0.0);
  vec3 aO = vec3(ct, -st, 0.0);
  vec3 bO = vec3(0.0, 0.0, 1.0);
  mat3 M = mat3(modelMatrix);

  float u = dot(vObjPos, aO), v = dot(vObjPos, bO), w = dot(vObjPos, cO);

  // three needle sets 60 degrees apart. Each one smears the highlight into a great circle through N = H.
  float star = 0.0, silk = 0.0;
  for (int i = 0; i < 3; i++) {
    float a = float(i) * 1.0471976;
    float ca = cos(a), sa = sin(a);
    vec3 T = normalize(M * (aO * ca + bO * sa));
    vec3 p = cross(s.H, T);
    float pl = length(p) + 1e-4;
    float d = dot(s.N, p / pl);
    float wd = uSharp + fwidth(d);
    star += exp(-d * d / (wd * wd)) * pl;
    // silk: fine streaks running along this needle set
    float along = u * ca + v * sa, across = -u * sa + v * ca;
    silk += vnoise(vec3(across * 70.0, along * 2.5 + w * 9.0, float(i) * 7.3));
  }
  silk /= 3.0;
  float reach = pow(s.ndh, mix(14.0, 0.6, uReach)) * smoothstep(-0.1, 0.35, s.ndl);
  star *= reach * (1.0 - uSilk * 0.5 + uSilk * silk);

  // hexagonal growth zoning: concentric hexagons around the optic axis, wobbling a little
  float hexd = max(abs(u), max(abs(0.5 * u + 0.866 * v), abs(0.5 * u - 0.866 * v)));
  float zf = hexd * 7.0 + w * 1.5 + (fbm(vObjPos * 1.7) - 0.47) * 1.6;
  float zone = abs(fract(zf) - 0.5) * 2.0;
  zone = smoothstep(0.25, 0.75, zone);

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float fres = 1.0 - s.ndv;
  float back = pow(1.0 - wrap, 1.5);

  // dark where you look deep into the stone, lit where the light leaves it again
  vec3 body = uBody * (0.16 + 0.75 * wrap * wrap);
  body *= 1.0 - uZoning * 0.45 * zone;
  vec3 col = body;
  col += uGlow * (0.85 * back * (0.25 + 0.75 * fres) + 0.3 * fres * fres);
  col += uGlow * uZoning * 0.12 * (1.0 - zone) * wrap;

  // milky schiller under the star, then the star itself
  col += mix(uGlow, uStar, 0.5) * pow(s.ndh, 5.0) * (0.1 + 0.25 * uSilk * silk) * smoothstep(0.0, 0.4, s.ndl);
  col += uStar * star * uStarAmt * 0.55;

  // polished dome: one hard window highlight
  float g = pow(s.ndh, 220.0);
  float ga = fwidth(g) + 1e-4;
  col += vec3(1.0) * smoothstep(0.5 - ga, 0.5 + ga, g) * uGloss;

  col = 1.0 - exp(-col * 1.15);
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
