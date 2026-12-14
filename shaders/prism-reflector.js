import { NPR_HEAD, NOISE } from './common.js';

// Moulded plastic reflector (bicycle reflector, road stud): clear coloured plastic with a field of
// hexagonal cube corners moulded into its back. Each pod is drawn below the glossy front face with
// parallax, shaded as three facets. A pod returns light through the part of its hexagon that overlaps
// its own point-reflection, so it is full head-on, narrows to a sliver with tilt, and goes out.
export default {
  id: 'prism-reflector',
  name: 'Prism Reflector',
  family: 'Light & optics',
  tagline: 'Ruby bike-reflector plastic: hexagonal cube-corner pods that light up from within when the light sits at your eye',
  concepts: ['retroreflection (observation-angle lobe on V·L)', 'camera-mounted flash with a beam cone', 'hexagonal cube-corner pods with a shrinking active aperture', 'parallax-mapped facets under a refracting cover', 'total-internal-reflection trefoil', 'absorbing coloured plastic with Fresnel gloss', 'derivative tangent frame on a box projection'],
  perf: 'Light: two hexagon-lattice lookups and a derivative tangent frame per pixel, no noise.',
  background: '#0a0b10',
  floor: { uBody: '#565c66', uReturn: 0.25, uPods: 2.5, uGloss: 0.12 },
  params: {
    uBody: { type: 'color', value: '#d4122a', label: 'Plastic' },
    uFlash: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Headlamp strength' },
    uFlashColor: { type: 'color', value: '#fff0d8', label: 'Headlamp colour' },
    uBeam: { type: 'float', value: 11, min: 3, max: 45, step: 0.5, label: 'Beam half-angle (°)' },
    uObs: { type: 'float', value: 0.9, min: 0, max: 8, step: 0.05, label: 'Observation angle (°)' },
    uReturn: { type: 'float', value: 4.2, min: 0, max: 6, step: 0.05, label: 'Return strength' },
    uPods: { type: 'float', value: 5.5, min: 1.5, max: 16, step: 0.1, label: 'Pods per unit' },
    uDepth: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Facet depth' },
    uGloss: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Surface gloss' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBody;
uniform float uFlash;
uniform vec3 uFlashColor;
uniform float uBeam;
uniform float uObs;
uniform float uReturn;
uniform float uPods;
uniform float uDepth;
uniform float uGloss;

vec3 camUp() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }
vec3 camFwd() { return -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); }
float angDeg(vec3 a, vec3 b) { return degrees(atan(length(cross(a, b)), dot(a, b))); }

float lobe(float a, float sig) {
  float x = a / max(sig, 0.05);
  return exp(-x * x) + 0.06 * exp(-x * 0.5);
}

// pointy-top hexagon lattice, 1 unit flat to flat: offset from the cell centre
vec2 hexLocal(vec2 p) {
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 a = mod(p, r) - 0.5 * r;
  vec2 b = mod(p - 0.5 * r, r) - 0.5 * r;
  return dot(a, a) < dot(b, b) ? a : b;
}
float hexDist(vec2 g) { g = abs(g); return max(dot(g, vec2(0.5, 0.8660254)), g.x); }  // 0.5 at the wall

// the three facets of a cube corner seen down its axis point at alternate hexagon corners
const vec2 F0 = vec2(0.8660254, 0.5);
const vec2 F1 = vec2(-0.8660254, 0.5);
const vec2 F2 = vec2(0.0, -1.0);

// direction of a ray inside the plastic (tangent frame, toward the surface)
vec3 bendIn(vec3 d) {
  vec2 xy = d.xy / 1.5;
  return vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.0)));
}

// return of one pod for a light whose inside direction is lr; g = this pixel's place in its pod
float podReturn(vec3 lr, vec2 g, float aa, float entC) {
  vec2 shift = lr.xy / lr.z * 0.7;                       // tilt slides the reflected aperture sideways
  float ap = smoothstep(-aa, aa, 0.5 - hexDist(shift - g));
  // all three facets must still reflect totally: fails first when tilted toward a facet
  float sinR = length(lr.xy);
  vec2 m = lr.xy / max(sinR, 1e-4);
  vec3 inc = sinR * 0.5 * vec3(dot(m, F0), dot(m, F1), dot(m, F2)) + lr.z * 0.5774;
  vec3 t = 1.0 - smoothstep(0.71, 0.8, inc);
  return ap * t.x * t.y * t.z * smoothstep(0.0, 0.25, entC);
}

void main() {
  NPR s = nprSetup();

  // moulding coordinates: box projection of object space
  vec3 an = abs(vObjNormal);
  vec2 uv;
  float m1 = max(an.x, max(an.y, an.z));
  if (an.x >= m1) uv = vObjPos.zy; else if (an.y >= m1) uv = vObjPos.xz; else uv = vObjPos.xy;
  float m2 = an.x + an.y + an.z - m1 - min(an.x, min(an.y, an.z));
  float pd = m1 - m2;
  float ridge = 1.0 - smoothstep(0.0, max(fwidth(pd) * 2.0, 1e-4), pd);

  // tangent frame of those coordinates, from screen derivatives
  vec3 dp1 = dFdx(vWorldPos), dp2 = dFdy(vWorldPos);
  vec2 d1 = dFdx(uv), d2 = dFdy(uv);
  vec3 p2 = cross(dp2, s.N), p1 = cross(s.N, dp1);
  vec3 T = p2 * d1.x + p1 * d2.x, B = p2 * d1.y + p1 * d2.y;
  float inv = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-20);
  T *= inv; B *= inv;

  // look into the plastic: refract the view ray and slide down it to the facets (two parallax steps)
  vec3 vr = bendIn(vec3(dot(s.V, T), dot(s.V, B), s.ndv));
  vec2 par = vr.xy / max(vr.z, 0.2);
  vec2 pp = uv * uPods;
  vec2 g = hexLocal(pp - par * uDepth * 0.7);
  float elev = 1.4142 * max(dot(g, F0), max(dot(g, F1), dot(g, F2)));
  g = hexLocal(pp - par * uDepth * (1.1 - elev));
  vec3 fd = vec3(dot(g, F0), dot(g, F1), dot(g, F2));
  float top = max(fd.x, max(fd.y, fd.z));
  float mid = fd.x + fd.y + fd.z - top - min(fd.x, min(fd.y, fd.z));
  vec2 fdir = fd.x >= top ? F0 : (fd.y >= top ? F1 : F2);
  float fk = fd.x >= top ? 1.0 : (fd.y >= top ? 0.86 : 0.93);
  vec3 fn = vec3(-fdir * 0.8165, 0.5774);                 // facet normal (concave corner)

  float aa = length(fwidth(vObjPos)) * uPods * 0.8 + 1e-4;
  float wall = 1.0 - smoothstep(0.025, 0.025 + 2.0 * aa, 0.5 - hexDist(g));
  float crease = 1.0 - smoothstep(0.0, 0.02 + 1.5 * aa, top - mid);
  float lines = max(wall, crease * 0.7);

  // camera-mounted headlamp
  float obs = uObs * (1.0 - 0.5 * cos(uTime * 0.45));
  vec3 Lf = normalize(s.V + camUp() * tan(radians(obs)));
  float cF = dot(Lf, s.N);
  float off = angDeg(-s.V, camFwd());
  float beam = (1.0 - smoothstep(uBeam * 0.82, uBeam * 1.1, off)) * (0.8 + 0.2 * exp(-off * off / (0.3 * uBeam * uBeam)));
  vec3 lrF = bendIn(vec3(dot(Lf, T), dot(Lf, B), max(cF, 0.0)));
  vec3 ls = vec3(dot(s.L, T), dot(s.L, B), max(s.ndl, 0.0));
  vec3 lrS = bendIn(ls);
  float retF = podReturn(lrF, g, aa, cF) * lobe(obs, 2.2);
  float retS = podReturn(lrS, g, aa, s.ndl) * lobe(angDeg(s.V, s.L), 2.2);

  // unlit: dark ruby. Light that gets in is tinted more the longer its path through the plastic
  float path = (0.5 + uDepth * (1.1 - elev)) / max(vr.z, 0.3);
  vec3 deep = pow(uBody, vec3(0.7 + 0.9 * path));
  float lit = smoothstep(0.0, 0.25, s.ndl);
  float facet = 0.3 + 0.7 * max(dot(fn, lrS), 0.0);
  float sparkle = pow(max(dot(reflect(-lrS, fn), vr), 0.0), 18.0);   // single-bounce facet glint
  vec3 col = deep * (0.04 + 0.24 * facet * lit * fk) * uLightColor;
  col += uBody * sparkle * lit * 0.6 * uLightColor;
  col *= 1.0 - 0.6 * lines;

  // the return: each pod lit from within, filtered by the plastic
  vec3 retCol = pow(uBody, vec3(0.55)) * (0.8 + 0.2 * fk) * (1.0 - 0.75 * lines);
  col += retCol * uReturn * (retF * uFlash * beam * uFlashColor + retS * uLightColor);
  float mx = max(col.r, max(col.g, col.b)) + 1e-4;
  col *= (1.0 - exp(-mx * 1.1)) / mx;
  col += vec3(1.0, 0.42, 0.2) * 0.9 * (1.0 - exp(-max(mx - 0.6, 0.0) * 0.7));   // hot pods bloom toward orange-white

  // moulded ridge where two panels meet, then the glossy front face over everything
  col = mix(col, deep * 0.12, ridge);
  float fres = 0.04 + 0.96 * pow(1.0 - s.ndv, 5.0);
  vec3 sky = mix(vec3(0.05, 0.06, 0.09), vec3(0.3, 0.36, 0.48), smoothstep(-0.3, 0.9, reflect(-s.V, s.N).y));
  col = mix(col, sky, clamp(fres * uGloss, 0.0, 1.0));
  col += uLightColor * uGloss * (0.9 * pow(s.ndh, 260.0) + 0.03 * pow(s.ndh, 30.0)) * lit;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
