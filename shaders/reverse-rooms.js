import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'reverse-rooms',
  name: 'Reverse Rooms',
  family: 'Depth illusions',
  tagline: 'A reverspective doll house: lamp-lit rooms inside the solid whose perspective turns the wrong way as you move',
  concepts: ['interior mapping with the view ray mirrored about the normal (reverse parallax)', 'per-room hashed wallpaper, floors and windows', 'point-lamp falloff and corner occlusion in each room', 'cutaway slabs lit by the scene light', 'glass sheen and fresnel'],
  perf: 'Cheap: one ray-box step and a few hashes per pixel.',
  background: '#1b1a2b',
  floor: { uFrost: 1, uPlaster: '#4a4660' },
  params: {
    uPlaster: { type: 'color', value: '#efe6d8', label: 'Wall slabs' },
    uLamp: { type: 'color', value: '#ffc670', label: 'Lamp light' },
    uMoon: { type: 'color', value: '#5d78c8', label: 'Unlit room light' },
    uRooms: { type: 'float', value: 2.0, min: 0.8, max: 6, step: 0.05, label: 'Rooms per unit' },
    uReverse: { type: 'float', value: 1.0, min: -1, max: 1, step: 0.01, label: 'Perspective (1 reversed, -1 true)' },
    uWall: { type: 'float', value: 0.06, min: 0.01, max: 0.2, step: 0.005, label: 'Slab thickness' },
    uLit: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Rooms with lamps on' },
    uHue: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Wallpaper hue shift' },
    uFrost: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Plaster over (hide rooms)' },
    uOutlineColor: { type: 'color', value: '#15131f', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uPlaster;
uniform vec3 uLamp;
uniform vec3 uMoon;
uniform float uRooms;
uniform float uReverse;
uniform float uWall;
uniform float uLit;
uniform float uHue;
uniform float uFrost;

void main() {
  NPR s = nprSetup();
  vec3 nO = normalize(vObjNormal);
  if (!gl_FrontFacing) nO = -nO;
  vec3 rd = normalize(inverse(mat3(modelMatrix)) * (-s.V));
  // keep the part of the ray that goes inward, flip the sideways part: the rooms now slide
  // against your movement, as a painted reverspective does
  vec3 rn = nO * dot(rd, nO);
  rd = normalize(rn - (rd - rn) * uReverse);

  vec3 ro = vObjPos * uRooms + 0.5;
  vec3 cell = floor(ro);
  vec3 f = ro - cell;

  vec3 e = min(f, 1.0 - f);
  float edge = min(e.x, min(e.y, e.z));
  float aa = fwidth(edge) + 1e-4;
  float slab = 1.0 - smoothstep(uWall - aa, uWall + aa, edge);

  vec3 sg = step(0.0, rd);
  vec3 rds = mix(vec3(-1.0), vec3(1.0), sg) * max(abs(rd), 1e-4);
  vec3 tv = (sg - f) / rds;
  float t = min(tv.x, min(tv.y, tv.z));
  vec3 hit = clamp(f + rd * t, 0.0, 1.0);
  vec3 wn; vec3 base;
  float h = hash13(cell);
  vec3 paper = 0.5 + 0.5 * cos(6.2832 * (h + uHue + vec3(0.0, 0.33, 0.67)));
  paper = mix(paper, vec3(0.92, 0.88, 0.8), 0.45);
  vec3 e2 = min(hit, 1.0 - hit);
  if (tv.y <= tv.x && tv.y <= tv.z) {
    wn = vec3(0.0, -sign(rds.y), 0.0);
    e2.y = 1.0;
    if (rds.y < 0.0) {
      vec2 c = floor(hit.xz * 4.0);
      base = mix(vec3(0.42, 0.27, 0.18), vec3(0.75, 0.62, 0.45), mod(c.x + c.y, 2.0));
    } else base = vec3(0.9, 0.88, 0.84);
  } else {
    float u;
    if (tv.x <= tv.z) { wn = vec3(-sign(rds.x), 0.0, 0.0); e2.x = 1.0; u = hit.z; }
    else { wn = vec3(0.0, 0.0, -sign(rds.z)); e2.z = 1.0; u = hit.x; }
    base = paper * mix(0.62, 1.0, smoothstep(0.3, 0.32, hit.y));         // wainscot
    base *= 0.92 + 0.08 * step(0.5, fract(u * 9.0));                       // wallpaper stripes
    vec2 w = abs(vec2(u - 0.5, hit.y - 0.62)) - vec2(0.16, 0.14);         // a little window
    float win = 1.0 - smoothstep(0.0, 0.02, max(w.x, w.y));
    float bars = step(0.012, abs(u - 0.5)) * step(0.012, abs(hit.y - 0.62));
    base = mix(base, uMoon * 1.6 * bars + 0.03, win * step(0.5, hash13(cell + wn * 3.3)));
  }
  float ao = 0.55 + 0.45 * smoothstep(0.0, 0.14, min(e2.x, min(e2.y, e2.z)));

  float ph = hash13(cell + 3.7);
  float on = step(ph, uLit);
  on *= 1.0 - 0.2 * smoothstep(0.72, 0.8, vnoise(vec3(uTime * 5.0, ph * 57.0, 0.0)));
  vec3 lp = vec3(0.5, 0.78, 0.5);
  vec3 toL = lp - hit;
  float lam = max(dot(wn, normalize(toL)), 0.0) / (0.35 + 2.2 * dot(toL, toL));
  vec3 room = base * ao * (uMoon * (0.22 + 0.25 * hit.y) + on * uLamp * lam * 2.4);
  vec3 oc = lp - f;
  float tl = dot(oc, rd);
  float dl = length(oc - rd * tl);
  room += on * uLamp * (0.006 / (dl * dl + 0.006)) * smoothstep(0.0, 0.05, tl) * step(tl, t);

  room += vec3(0.5, 0.6, 0.8) * pow(1.0 - s.ndv, 3.0) * 0.25;
  room += uLightColor * pow(s.ndh, 80.0) * 0.5;

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 plaster = uPlaster * (0.3 + 0.7 * wrap * wrap) * uLightColor;

  vec3 col = mix(room, plaster, max(slab, uFrost));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
