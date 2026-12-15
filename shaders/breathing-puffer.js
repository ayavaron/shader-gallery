import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'breathing-puffer',
  name: 'Breathing Puffer',
  family: 'Couture fabrics',
  tagline: 'Glossy ripstop quilting that breathes: baffles swell and sag in a slow wave under an oil-slick film, pinched by stitched seams',
  concepts: ['brick-quilt baffle cells with pillow height field', 'travelling inflation wave', 'derivative bump with seam puckers', 'thin-film interference tint on reflections', 'ripstop grid and dashed stitching', 'glossy nylon clearcoat over a fake studio'],
  perf: 'Light: three value-noise per pixel plus cell maths.',
  background: '#15121c',
  floor: { uNylon: '#0d0a14', uPuff: 0.5, uFilm: 0.3, uBaffle: 1.6, uWrinkle: 0.5 },
  params: {
    uNylon: { type: 'color', value: '#1d1230', label: 'Nylon' },
    uStitch: { type: 'color', value: '#cfc6e6', label: 'Stitching' },
    uBaffle: { type: 'float', value: 3.6, min: 1, max: 10, step: 0.05, label: 'Baffles per unit' },
    uAspect: { type: 'float', value: 2.0, min: 1, max: 5, step: 0.05, label: 'Baffle length' },
    uPuff: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Puff' },
    uBreath: { type: 'float', value: 0.9, min: 0, max: 4, step: 0.01, label: 'Breathing speed' },
    uFilm: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Oil-slick film' },
    uFilmScale: { type: 'float', value: 1.3, min: 0.2, max: 4, step: 0.01, label: 'Film bands' },
    uRipstop: { type: 'float', value: 55.0, min: 15, max: 160, step: 1, label: 'Ripstop squares per unit' },
    uWrinkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Seam puckers' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uNylon;
uniform vec3 uStitch;
uniform float uBaffle;
uniform float uAspect;
uniform float uPuff;
uniform float uBreath;
uniform float uFilm;
uniform float uFilmScale;
uniform float uRipstop;
uniform float uWrinkle;

vec3 bumpN(vec3 N, float h) {
  vec3 dpdx = dFdx(vWorldPos), dpdy = dFdy(vWorldPos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - grad);
}

vec3 studio(vec3 r) {
  vec3 c = mix(vec3(0.03, 0.03, 0.05), vec3(0.4, 0.45, 0.55), smoothstep(-0.1, 0.9, r.y));
  float az = atan(r.z, r.x);
  c += vec3(1.0) * smoothstep(0.3, 0.45, r.y) * smoothstep(0.9, 0.75, r.y) * smoothstep(0.3, 0.6, sin(az * 2.0 + 1.0) * 0.5 + 0.5) * 0.6;
  return c;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 on = abs(normalize(vObjNormal));

  // brick quilt: rows of baffles along y, cut into lengths, every other row shifted
  vec3 sc = vec3(uBaffle / uAspect, uBaffle, uBaffle / uAspect);
  vec3 q = p * sc;
  float row = floor(q.y);
  q.xz += 0.5 * mod(row, 2.0);
  vec3 fc = fract(q);
  vec3 da = min(fc, 1.0 - fc);                                  // to the nearest wall, in cells
  // a wall only makes a seam where the surface actually crosses it
  vec2 rel = 1.0 - smoothstep(0.7, 0.92, on.xz);
  vec3 run = sqrt(max(1.0 - on * on, 0.06));                   // stretch to distance along the surface
  vec3 ds = da / run;                                           // cells
  vec3 g = pow(sin(clamp(ds, 0.0, 0.5) * 3.14159), vec3(0.55));
  float gx = mix(1.0, g.x, rel.x), gz = mix(1.0, g.z, rel.y);
  float pillow = g.y * gx * gz;

  // the breath: a wave of air moving down and around the garment
  float ph = uTime * uBreath - row * 0.95 - (p.x + p.z) * 1.3;
  float infl = 0.58 + 0.42 * sin(ph);
  infl = mix(1.0, infl, step(1e-4, uBreath) * 0.9 + 0.1);

  // seam distance in world units, and puckers radiating from the stitching (more when deflated)
  float sy = ds.y / sc.y;
  float sx = mix(1.0, ds.x / sc.x, rel.x), sz = mix(1.0, ds.z / sc.z, rel.y);
  float seamD = min(sy, min(sx, sz));
  bool ySeam = sy <= min(sx, sz);
  float along = ySeam ? (p.x + p.z) : p.y;
  float pk = vnoise(vec3(along * 55.0, row * 3.0, seamD * 20.0));
  float pucker = (pk - 0.5) * exp(-seamD * uBaffle * 7.0) * (1.5 - infl);
  float slack = (vnoise(p * 9.0 + 3.0) - 0.5) * (1.0 - infl) * 0.5;       // loose cloth sags into soft creases

  // ripstop: a fine grid of heavier threads
  vec3 rq = p * uRipstop;
  vec3 rf = abs(fract(rq) - 0.5);
  vec3 rw = fwidth(rq);
  float rl = 1.0 - smoothstep(0.25, 0.7, max(rw.x, max(rw.y, rw.z)));
  vec3 rline = smoothstep(vec3(0.42) - rw, vec3(0.46), rf) * (1.0 - smoothstep(0.75, 0.95, on));
  float rip = max(rline.x, max(rline.y, rline.z)) * rl;

  float amp = 0.3 / uBaffle * uPuff;
  float hgt = pillow * infl * amp + rip * 0.0005 + (pucker * 0.012 + slack * 0.02) * uWrinkle * uPuff / uBaffle * 3.6;
  vec3 N = bumpN(s.N, hgt);

  // nylon body
  float ndl = dot(N, s.L);
  float wrap = clamp(ndl * 0.55 + 0.45, 0.0, 1.0);
  float ao = mix(0.35, 1.0, pow(pillow, 0.5)) * mix(0.8, 1.0, infl);
  vec3 col = uNylon * (0.3 + 1.3 * wrap * wrap) * ao * (1.0 + 0.25 * rip);

  // thin film: colour swings with view angle, puff height and a slow drift
  float ndv = clamp(dot(N, s.V), 0.0, 1.0);
  float fphase = uFilmScale * (ndv * 1.6 + pillow * infl * 0.5 + vnoise(p * 1.8 + 6.0) * 0.9) + uTime * 0.03;
  vec3 film = 0.5 + 0.5 * cos(6.2831853 * (fphase + vec3(0.0, 0.33, 0.67)));
  film = mix(vec3(1.0), film * 1.25, clamp(uFilm, 0.0, 1.0));

  vec3 R = reflect(-s.V, N);
  float fres = 0.06 + 0.94 * pow(1.0 - ndv, 4.0);
  float nh = max(dot(N, s.H), 0.0);
  float spec = pow(nh, 90.0) * 1.3 + pow(nh, 14.0) * 0.22;
  spec *= smoothstep(-0.05, 0.25, ndl);
  col += studio(R) * film * fres * 0.75 * ao;
  col += mix(vec3(1.0), film, 0.6) * spec * (0.85 + 0.3 * rip);
  // the film also stains the body faintly
  col += uNylon * film * 0.35 * uFilm * wrap * ao * (0.4 + 0.6 * (1.0 - ndv));

  // stitching: a groove with dashed thread
  float sa = fwidth(seamD) * 1.2 + 1e-5;
  float tw = 0.009 / uBaffle;
  float groove = 1.0 - smoothstep(tw * 1.5, tw * 9.0, seamD);
  float dashes = smoothstep(0.3, 0.4, abs(fract(along * uBaffle * 20.0) - 0.5) * 2.0);
  float dl = 1.0 - smoothstep(0.3, 0.8, fwidth(along * uBaffle * 20.0));
  float thread = (1.0 - smoothstep(tw - sa, tw + sa, abs(seamD - tw * 1.3))) * mix(0.6, dashes, dl);
  thread *= 1.0 - smoothstep(tw * 0.5, tw * 2.5, sa);            // fade when thinner than a pixel
  col *= 1.0 - 0.6 * groove;
  col = mix(col, uStitch * (0.2 + 0.6 * wrap), thread * 0.8);

  col = col / (1.0 + 0.3 * max(col - 0.8, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
