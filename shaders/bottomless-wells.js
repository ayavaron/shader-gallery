import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'bottomless-wells',
  name: 'Bottomless Wells',
  family: 'Depth illusions',
  tagline: 'Round shafts bored straight down into the solid, with masonry courses, a real shadow line and light rising from far below',
  concepts: ['analytic ray-cylinder interior per 3D cell', 'depth-indexed masonry courses and joints', 'sunlit depth limit from the scene light angle', 'exponential depth fog to an abyss colour', 'rising pulse rings', 'embossed rim from the hole gradient'],
  perf: 'Cheap: one ray-cylinder solve and a few hashes per pixel.',
  background: '#d8cfc0',
  floor: { uRadius: 0, uStone: '#bfb5a4' },
  params: {
    uStone: { type: 'color', value: '#e9e1d2', label: 'Stone' },
    uWall: { type: 'color', value: '#b98a5e', label: 'Shaft masonry' },
    uGlow: { type: 'color', value: '#35e0c8', label: 'Light from below' },
    uCells: { type: 'float', value: 1.5, min: 0.6, max: 6, step: 0.05, label: 'Wells per unit' },
    uRadius: { type: 'float', value: 0.33, min: 0, max: 0.34, step: 0.005, label: 'Well radius' },
    uRings: { type: 'float', value: 3.0, min: 0.5, max: 10, step: 0.1, label: 'Courses per well width' },
    uFog: { type: 'float', value: 0.16, min: 0.02, max: 1.5, step: 0.01, label: 'Depth fog' },
    uPulse: { type: 'float', value: 0.8, min: 0, max: 4, step: 0.05, label: 'Pulse speed' },
    uRim: { type: 'float', value: 0.05, min: 0, max: 0.15, step: 0.005, label: 'Rim bevel' },
    uOutlineColor: { type: 'color', value: '#3b3027', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 1.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uStone;
uniform vec3 uWall;
uniform vec3 uGlow;
uniform float uCells;
uniform float uRadius;
uniform float uRings;
uniform float uFog;
uniform float uPulse;
uniform float uRim;

void main() {
  NPR s = nprSetup();
  mat3 inv = inverse(mat3(modelMatrix));
  vec3 rd = normalize(inv * (-s.V));
  vec3 Lo = normalize(inv * s.L);
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;

  // one well per 3D cell: where the surface cuts the cell's sphere, a disc opens
  vec3 P = vObjPos * uCells + 0.5;
  vec3 cell = floor(P);
  vec3 p = P - cell - 0.5 - (hash33(cell) - 0.5) * 0.3;
  float r = max(uRadius, 0.02);
  float pl = length(p);
  float aa = fwidth(pl) + 1e-4;
  float hole = (1.0 - smoothstep(r - aa, r + aa, pl)) * step(0.021, uRadius);

  // stone surface with an embossed rim around each mouth
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 pp = p - nO * dot(p, nO);
  vec3 radial = pp / (length(pp) + 1e-5);
  float rimK = (1.0 - smoothstep(r, r + uRim, pl)) * step(0.021, uRadius);
  float emb = dot(radial, Lo - nO * dot(Lo, nO));
  vec3 stone = uStone * (0.5 + 0.5 * smoothstep(0.2, 0.8, wrap));
  stone *= 1.0 - 0.07 * vnoise(vObjPos * 55.0);
  stone *= 1.0 - rimK * 0.45 * emb;

  // inside: an endless cylinder along the inward normal
  vec3 rp = rd - nO * dot(rd, nO);
  float a = max(dot(rp, rp), 1e-5);
  float b = dot(pp, rp);
  float c = dot(pp, pp) - r * r;
  float t = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
  float depth = -t * dot(rd, nO) / max(r, 1e-3);      // in well widths... (radii)
  vec3 w = (pp + rp * t) / max(r, 1e-3);               // unit, points from axis to the wall hit
  vec3 t1 = normalize(cross(nO, vec3(0.31, 0.95, 0.12)));
  vec3 t2 = cross(nO, t1);
  float ang = atan(dot(w, t2), dot(w, t1)) / 6.2832;

  // masonry: courses along depth, joints around, staggered
  float cz = depth * uRings * 0.5;
  float course = floor(cz);
  float fz = fract(cz);
  float fa = fract(ang * 9.0 + 0.5 * course);
  float da = fwidth(cz) + 1e-4;
  float joint = 1.0 - smoothstep(0.06, 0.06 + da, min(fz, 1.0 - fz))
                    * smoothstep(0.04, 0.04 + da, min(fa, 1.0 - fa));
  joint *= clamp(1.0 - da * 2.0, 0.0, 1.0);
  vec3 brick = uWall * (0.8 + 0.4 * hash13(vec3(course, floor(ang * 9.0 + 0.5 * course), cell.x + cell.y * 7.0 + cell.z * 13.0)));
  brick = mix(brick, uWall * 0.3, joint);

  // the scene light only reaches so far down: the far wall is lit deepest
  vec3 Lp = Lo - nO * dot(Lo, nO);
  float lpl = length(Lp) + 1e-4;
  float facing = -dot(w, Lp / lpl);                    // 1 on the wall facing the light
  float reach = (1.0 + facing) * max(dot(Lo, nO), 0.0) / lpl;
  float sun = (1.0 - smoothstep(reach - 0.08, reach + 0.08, depth)) * smoothstep(-0.2, 0.3, facing);
  vec3 wall = brick * (0.16 + 0.95 * sun * (0.6 + 0.4 * facing));

  // fog to the abyss, and rings of light climbing out of it
  float fog = 1.0 - exp(-depth * uFog);
  vec3 abyss = uGlow * 0.1;
  float pulse = pow(0.5 + 0.5 * sin(depth * 1.3 + uTime * uPulse + hash13(cell + 2.2) * 6.2832), 10.0);
  vec3 well = mix(wall, abyss, fog);
  well += uGlow * brick * fog * 0.5;                    // the glow tints the deep masonry
  well += uGlow * pulse * (0.15 + 0.85 * fog) * 0.8;
  well *= 0.55 + 0.45 * smoothstep(0.0, 0.5, depth);   // lip shadow just under the mouth

  vec3 col = hole > 0.0 ? mix(stone, well, hole) : stone;
  col += uLightColor * pow(s.ndh, 50.0) * 0.12 * (1.0 - hole);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
