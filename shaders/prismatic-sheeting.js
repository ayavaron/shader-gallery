import { NPR_HEAD, NOISE } from './common.js';

// Microprismatic ("diamond grade") retroreflective sheeting.
// A lattice of tiny triangular cube corners, grouped in sealed cells whose prism arrays are turned
// differently. Each prism returns light through the part of its triangle that overlaps its own
// point-reflection (a hexagon head-on, shrinking with tilt), and only while all three faces still
// reflect totally. That total-reflection limit depends on which way the prism faces, so tilted
// sheeting breaks into bright and dark triangles and cells that shift as the view turns.
export default {
  id: 'prismatic-sheeting',
  name: 'Prismatic Sheeting',
  family: 'Light & optics',
  tagline: 'Diamond-grade cube-corner sheeting: sealed cells that blaze and shimmer in the headlamp beam',
  concepts: ['retroreflection (tight observation-angle lobe on V·L)', 'camera-mounted flash with a beam cone', 'cube-corner active aperture (triangle ∩ its point-reflection)', 'total-internal-reflection limit per prism orientation', 'sealed-cell mosaic: turned, canted, one-handed prism arrays', 'derivative tangent frame on a box projection', 'per-prism sparkle', 'matte day state'],
  perf: 'Light: three hashes, a derivative tangent frame and two analytic cube-corner evaluations per pixel.',
  background: '#090b10',
  floor: { uFace: '#2e3238', uReturn: 0.1, uCells: 2.0, uSeam: 0.03 },
  params: {
    uFace: { type: 'color', value: '#e9edf0', label: 'Sign face' },
    uFlash: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Headlamp strength' },
    uFlashColor: { type: 'color', value: '#fff3e0', label: 'Headlamp colour' },
    uBeam: { type: 'float', value: 11, min: 3, max: 45, step: 0.5, label: 'Beam half-angle (°)' },
    uObs: { type: 'float', value: 0.7, min: 0, max: 6, step: 0.02, label: 'Observation angle (°)' },
    uLobe: { type: 'float', value: 1.5, min: 0.3, max: 8, step: 0.05, label: 'Return lobe width (°)' },
    uReturn: { type: 'float', value: 6.5, min: 0, max: 10, step: 0.05, label: 'Return strength' },
    uCells: { type: 'float', value: 6.0, min: 1, max: 12, step: 0.1, label: 'Sealed cells per unit' },
    uPrisms: { type: 'float', value: 6, min: 2, max: 20, step: 0.5, label: 'Prisms per cell' },
    uSeam: { type: 'float', value: 0.055, min: 0, max: 0.25, step: 0.005, label: 'Seam width' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uFace;
uniform float uFlash;
uniform vec3 uFlashColor;
uniform float uBeam;
uniform float uObs;
uniform float uLobe;
uniform float uReturn;
uniform float uCells;
uniform float uPrisms;
uniform float uSeam;

vec3 camUp() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }
vec3 camFwd() { return -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); }
float angDeg(vec3 a, vec3 b) { return degrees(atan(length(cross(a, b)), dot(a, b))); }

float lobe(float a, float sig) {
  float x = a / max(sig, 0.05);
  return exp(-x * x) + 0.06 * exp(-x * 0.5);
}

// directions of the three faces of an upright prism, in its lattice frame
const vec2 G0 = vec2(0.8660254, -0.5);
const vec2 G1 = vec2(0.0, 1.0);
const vec2 G2 = vec2(-0.8660254, -0.5);

// One light on one cube-corner array. lt = light direction in the tangent frame (z = N.L),
// R = the cell's prism rotation, cant = the cell's prism cant (its prisms lean that way),
// w = how much of the cell is upright / inverted prisms, b = barycentrics of this pixel in its triangle,
// flip = +1 upright / -1 inverted.
// x = prism aperture mask at this pixel (fine detail), y = the cell's return level, z = up/down imbalance for the day look
vec3 cubeCorner(vec3 lt, mat2 R, vec2 cant, vec2 w, vec3 b, float flip, float aa) {
  vec2 t = R * lt.xy / 1.5 + cant;                        // refraction into the plastic, then the cant
  float sinR = min(length(t), 0.95);
  vec2 m = t / max(length(t), 1e-4);
  float cosR = sqrt(1.0 - sinR * sinR);
  vec3 cu = vec3(dot(m, G0), dot(m, G1), dot(m, G2));
  // total internal reflection holds while the ray meets every face beyond the critical angle.
  // It fails first toward a face, so the same light is kept by one cell and lost by its neighbour.
  vec3 tu = 1.0 - smoothstep(0.715, 0.765, sinR * 0.8165 * cu + cosR * 0.5774);
  vec3 td = 1.0 - smoothstep(0.715, 0.765, -sinR * 0.8165 * cu + cosR * 0.5774);
  float tirUp = mix(0.14, 1.0, tu.x * tu.y * tu.z) * w.x;
  float tirDn = mix(0.14, 1.0, td.x * td.y * td.z) * w.y;
  // active aperture: the triangle cut by its own point-reflection, displaced by the tilt
  vec3 sh = cu * (0.45 * sinR / cosR);
  vec3 e = min(b, 0.6667 + flip * sh - b);
  float ap = smoothstep(-aa, aa, min(e.x, min(e.y, e.z)));
  vec3 c1 = clamp(0.3333 - sh, 0.0, 1.0), c2 = clamp(0.3333 + sh, 0.0, 1.0);
  float area = 0.5 * (max(1.0 - dot(c1, c1), 0.0) + max(1.0 - dot(c2, c2), 0.0));
  float ent = smoothstep(0.0, 0.3, lt.z);
  return vec3(ap * (flip > 0.0 ? w.x : w.y), area * 1.12 * (tirUp + tirDn) * ent, (tirUp - tirDn) * ent);
}

void main() {
  NPR s = nprSetup();

  // sheet coordinates: box projection of object space, applied in panels
  vec3 an = abs(vObjNormal);
  vec2 uv;
  float m1 = max(an.x, max(an.y, an.z));
  if (an.x >= m1) uv = vObjPos.zy; else if (an.y >= m1) uv = vObjPos.xz; else uv = vObjPos.xy;
  float m2 = an.x + an.y + an.z - m1 - min(an.x, min(an.y, an.z));
  float pd = m1 - m2;
  float panel = 1.0 - smoothstep(0.0, max(fwidth(pd) * 1.5, 1e-4), pd);

  // tangent frame of those coordinates, from screen derivatives
  vec3 dp1 = dFdx(vWorldPos), dp2 = dFdy(vWorldPos);
  vec2 d1 = dFdx(uv), d2 = dFdy(uv);
  vec3 p2 = cross(dp2, s.N), p1 = cross(s.N, dp1);
  vec3 T = p2 * d1.x + p1 * d2.x, B = p2 * d1.y + p1 * d2.y;
  float inv = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-20);
  T *= inv; B *= inv;

  // sealed cells: a diamond lattice with welded seams
  float px = length(fwidth(vObjPos));
  vec2 cu = vec2(uv.x + uv.y * 1.6, uv.x - uv.y * 1.6) * uCells * 0.7;
  vec2 cid = floor(cu), cf = fract(cu);
  float sd = min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y));
  float pc = px * uCells * 1.3 + 1e-4;
  float sw = max(uSeam, pc * 0.7);                        // never thinner than about a pixel, so cells stay apart
  float seam = 1.0 - smoothstep(sw - pc * 0.5, sw + pc * 0.5, sd);
  seam *= step(0.0005, uSeam);

  // one return level per cell: carry the normal to the cell's centre (first-order, from screen derivatives)
  vec2 cc = (cid + 0.5) / (uCells * 0.7);
  vec2 du = vec2((cc.x + cc.y) * 0.5, (cc.x - cc.y) / 3.2) - uv;
  float det = d1.x * d2.y - d1.y * d2.x;
  vec2 so = vec2(d2.y * du.x - d2.x * du.y, d1.x * du.y - d1.y * du.x) / (abs(det) > 1e-12 ? det : 1e-12);
  so *= min(1.0, 60.0 / (length(so) + 1e-4));
  vec3 Nc = normalize(s.N + dFdx(s.N) * so.x + dFdy(s.N) * so.y);
  float h = hash13(vec3(cid, 3.0));

  // prism array of this cell, turned by a per-cell angle
  float h2 = hash13(vec3(cid, 11.0));
  float phi = h * 3.14159;
  vec2 cant = 0.17 * vec2(cos(h2 * 6.2832), sin(h2 * 6.2832));
  vec2 w = fract(h * 7.31) > 0.5 ? vec2(1.0, 0.22) : vec2(0.22, 1.0);
  mat2 R = mat2(cos(phi), sin(phi), -sin(phi), cos(phi));
  vec2 q = R * uv * uCells * uPrisms;
  float ta = q.x - q.y * 0.57735, tb = q.y * 1.1547;
  float fa = fract(ta), fb = fract(tb);
  float up = step(1.0, fa + fb);
  vec3 b = mix(vec3(fa, fb, 1.0 - fa - fb), vec3(1.0 - fa, 1.0 - fb, fa + fb - 1.0), up);
  float flip = 1.0 - 2.0 * up;
  float pw = px * uCells * uPrisms;
  float lod = 1.0 - smoothstep(0.25, 0.8, pw);
  float aa = pw * 0.8 + 1e-4;

  // camera-mounted headlamp
  float obs = uObs * (1.0 - 0.5 * cos(uTime * 0.45));
  vec3 Lf = normalize(s.V + camUp() * tan(radians(obs)));
  float off = angDeg(-s.V, camFwd());
  float beam = (1.0 - smoothstep(uBeam * 0.82, uBeam * 1.1, off)) * (0.8 + 0.2 * exp(-off * off / (0.3 * uBeam * uBeam)));
  float zF = dot(Lf, Nc), zS = dot(s.L, Nc);
  vec3 pF = Lf - Nc * zF, pS = s.L - Nc * zS;
  vec3 ccF = cubeCorner(vec3(dot(pF, T), dot(pF, B), zF), R, cant, w, b, flip, aa);
  vec3 ccS = cubeCorner(vec3(dot(pS, T), dot(pS, B), zS), R, cant, w, b, flip, aa);
  // fine sparkle: a few prisms in each cell are near-perfect and fire harder, each at its own observation angle
  vec2 gq = q * 0.6;
  vec2 gc = floor(gq);
  float gh = hash13(vec3(gc, 7.0));
  float gpw = pw * 0.6;
  float gd = length(fract(gq) - 0.5 - (vec2(gh, fract(gh * 31.7)) - 0.5) * 0.5);
  float glint = (1.0 - smoothstep(0.1, 0.22 + gpw * 0.5, gd)) * step(0.55, gh) * (1.0 - smoothstep(0.7, 1.8, gpw));
  glint *= 0.6 + 2.4 * exp(-pow((obs / uLobe - fract(gh * 13.7) * 1.2) / 0.3, 2.0));
  float retF = ccF.y * (mix(1.0, 0.55 + 0.9 * ccF.x, lod) + glint * 1.6) * lobe(obs, uLobe);
  float retS = ccS.y * (mix(1.0, 0.55 + 0.9 * ccS.x, lod) + glint * 1.6) * lobe(angDeg(s.V, s.L), uLobe);
  // where two projections meet the frame is undefined for a pixel: fall back to a plain mid return, no line
  retF = mix(retF, 0.55 * lobe(obs, uLobe) * smoothstep(0.0, 0.3, dot(Lf, s.N)), panel);
  retS = mix(retS, 0.0, panel);

  // day state: matte pale face; cells and prisms show only as faint tone steps, seams darker
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float diff = 0.035 + 0.24 * pow(wrap, 1.5);
  float tone = 0.88 + 0.12 * (h - 0.5) + 0.04 * ccS.z * (1.0 + flip * lod);
  vec3 col = uFace * diff * mix(mix(tone, 0.88, panel), 0.62, seam) * uLightColor;   // seams: darker, matte, dead

  vec3 retCol = mix(uFace, vec3(1.0), 0.1);
  col += retCol * uReturn * (1.0 - seam) * (retF * uFlash * beam * uFlashColor + retS * uLightColor);

  float mx = max(col.r, max(col.g, col.b)) + 1e-4;
  col *= (1.0 - exp(-mx * 1.1)) / mx;
  col += vec3(0.9) * (1.0 - exp(-max(mx - 0.7, 0.0) * 0.7));   // the hottest returns spill toward white
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
