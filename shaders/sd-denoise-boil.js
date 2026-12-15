import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sd-denoise-boil',
  name: 'Denoise Boil',
  family: 'Early diffusion',
  tagline: 'A picture caught mid-diffusion: colour static, a blocky guess at a horizon and shadows that are almost faces, sharpening step by step and never quite done',
  concepts: ['stepped denoising schedule (uTime)', 'Gaussian colour static plus latent blocks (screen space)', 'coarse-to-fine picture (derivative extrapolation to shrinking blocks)', 'pareidolia smudge triplets and a horizon in the wrong places', 'colour layout sliding from screen space onto the form', 'light that only arrives late'],
  perf: 'Light: one fbm, a few noises and hashes, derivatives.',
  background: '#17151c',
  floor: { uStare: 0, uFaces: 0.16, uNoise: 0.7, uCoarse: 28 },
  params: {
    uColA: { type: 'color', value: '#d9281f', label: 'Ground' },
    uColB: { type: 'color', value: '#1d52c8', label: 'Sky' },
    uColC: { type: 'color', value: '#f2e6cc', label: 'Pale shapes' },
    uSteps: { type: 'float', value: 12, min: 3, max: 30, step: 1, label: 'Sampling steps' },
    uSpeed: { type: 'float', value: 1, min: 0, max: 4, step: 0.05, label: 'Speed' },
    uHold: { type: 'float', value: 0.2, min: 0, max: 0.8, step: 0.01, label: 'Hold last step' },
    uNoise: { type: 'float', value: 1, min: 0, max: 1.5, step: 0.01, label: 'Static' },
    uCoarse: { type: 'float', value: 40, min: 4, max: 80, step: 1, label: 'Coarsest block (px)' },
    uFaces: { type: 'float', value: 0.75, min: 0, max: 1, step: 0.01, label: 'Almost-faces' },
    uStare: { type: 'float', value: 1, min: 0, max: 1.5, step: 0.01, label: 'Stare (one per object)' },
    uSmudge: { type: 'float', value: 1, min: 0, max: 1.5, step: 0.01, label: 'Smudge darkness' },
    uFlat: { type: 'float', value: 0.8, min: 0, max: 1, step: 0.01, label: 'Colour ignores form early' },
    uOutlineColor: { type: 'color', value: '#0b0a0e', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform float uSteps;
uniform float uSpeed;
uniform float uHold;
uniform float uNoise;
uniform float uCoarse;
uniform float uFaces;
uniform float uSmudge;
uniform float uStare;
uniform mat4 modelMatrix;
uniform float uFlat;

// Two eye-smudges over a wider, fainter one, all uneven; some sets are scrambled so they don't quite add up.
float smudgeFace(vec2 q, vec3 fh, vec3 fk, float sz) {
  float miss = step(0.72, fk.z);
  vec2 pL = vec2(-0.18 - 0.05 * fk.x, 0.09 + 0.08 * (fh.y - 0.5));
  vec2 pR = vec2(0.17 + 0.06 * fk.y, 0.1 + 0.1 * (fh.z - 0.5) + 0.16 * miss * (fk.x - 0.3));
  vec2 pM = vec2(0.05 * (fk.z - 0.5) + 0.14 * miss, -0.23 - 0.06 * fk.y);
  vec2 qw = q - pM; qw.x *= mix(0.45, 0.7, fk.x);
  float bL = exp(-dot(q - pL, q - pL) / (sz * sz * mix(0.7, 1.5, fk.y)));
  float bR = exp(-dot(q - pR, q - pR) / (sz * sz * mix(1.4, 0.6, fk.x)));
  float bM = exp(-dot(qw, qw) / (sz * sz * 0.8)) * step(0.2, fh.y) * mix(0.5, 0.9, fk.z);
  vec2 q3 = q - vec2(0.02, 0.26);
  float third = exp(-dot(q3, q3) / (sz * sz * 0.6)) * step(0.85, fk.y) * 0.6;
  return clamp(bL * mix(0.6, 1.0, fk.z) + bR * mix(1.0, 0.55, fk.y) + bM + third, 0.0, 1.0);
}

void main() {
  NPR s = nprSetup();
  vec2 sp = screenPx();
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);

  // one seed every 5 s at speed 1. Even the last step keeps some noise: it never finishes.
  float T = uTime * uSpeed * 0.2;
  float seed = floor(T), ph = fract(T);
  float prog = clamp(ph / max(1.0 - uHold, 0.01), 0.0, 1.0);
  float stepI = min(floor(prog * uSteps), uSteps - 1.0);
  float left = clamp(1.0 - stepI / max(uSteps - 1.0, 1.0), 0.0, 1.0);
  float sigma = 0.1 + 0.9 * left * sqrt(left);              // noise still in the picture
  float early = smoothstep(0.25, 0.9, sigma);

  // low-res guess: everything below is evaluated at the centre of a block that shrinks each step
  float bs = max(mix(1.0, uCoarse, sigma * sigma), 1.0);
  vec2 cen = (floor(sp / bs) + 0.5) * bs;
  vec2 off = (cen - sp) * uDpr;
  vec3 po = vObjPos + dFdx(vObjPos) * off.x + dFdy(vObjPos) * off.y;

  // early on the colours are laid out flat on the screen; they slide onto the object as it resolves
  vec3 so = hash33(vec3(seed, 3.0, 9.0)) * 20.0;
  vec3 pscr = vec3(cen / 170.0 - 2.0, 0.3);
  vec3 P = mix(po, pscr, uFlat * early) + (hash33(vec3(stepI, seed, 1.0)) - 0.5) * 0.25 * sigma;

  // the picture: sky over ground with a horizon that can't keep level, pale cloud shapes, ground blotches
  float n = fbm(P * 1.2 + so);
  float soft = mix(0.01, 0.2, sigma);
  float hz = P.y - (so.x / 20.0 - 0.5) * 0.9 + (n - 0.47) * 0.9;
  float sky = smoothstep(-soft, soft, hz);
  float n2 = vnoise(P * 2.6 - so.yzx);
  vec3 ground = mix(uColA, uColA * 0.45 + uColB * 0.1, smoothstep(0.5 - soft, 0.5 + soft, n2));
  vec3 skyCol = mix(uColB, uColC, smoothstep(0.56 - soft, 0.56 + soft, n + 0.15 * n2));
  vec3 img = mix(ground, skyCol, sky);
  float band = (1.0 - smoothstep(0.0, 0.05 + soft, abs(hz))) * (1.0 - early);
  img = mix(img, vec3(0.04, 0.04, 0.06), band * 0.7);                    // skyline scrawl

  // almost-faces: two or three soft dark smudges in a loose triangle, sometimes a fainter wide one
  // below. Nothing is drawn; they are shadows in the guess that the eye insists on reading.
  float settle = 1.0 - sigma;
  float sz = mix(0.2, 0.125, settle);                                  // blurred at first, tighter as it resolves
  float showUp = 1.0 - smoothstep(0.78, 1.0, sigma);
  // camera axes, so the triangles sit upright on screen
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 camF = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  mat3 M3 = mat3(modelMatrix);
  vec3 on = normalize(vObjNormal);
  vec3 oR = normalize(camR * M3), oU = normalize(camU * M3), oF = normalize(camF * M3);
  // layout axes in the surface: screen-right and screen-up laid onto it. Where the surface tilts
  // away (the floor), the layout is stretched along the view depth to undo the foreshortening.
  vec3 tx = normalize(oR - on * dot(oR, on) + on.yzx * 1e-4);
  vec3 ty = normalize(oU - on * dot(oU, on) + on.zxy * 1e-4);
  float stretch = clamp(1.0 / max(abs(dot(on, oF)), 0.2), 1.0, 2.1);

  // 1) scattered ones on a loose grid
  for (int layer = 0; layer < 2; layer++) {
    vec3 fq = P * 0.5 + so.zxy + float(layer) * vec3(0.5, 0.41, 0.5);
    vec3 fid = floor(fq) + float(layer) * 23.0;
    vec3 fh = hash33(fid + seed);
    if (fh.x < uFaces) {
      vec3 fk = hash33(fid + seed + 4.7);
      vec3 d = fract(fq) - 0.5 - (fh - 0.5) * 0.2;
      vec2 q = vec2(dot(d, tx), dot(d, ty) / stretch) * mix(1.0, 1.35, (stretch - 1.0) / 1.1);
      q += (fk.xy - 0.5) * 0.12 * sigma + 0.03 * vec2(sin(prog * 5.0 + fk.z * 6.0), cos(prog * 4.0 + fk.x * 6.0));
      float dn = dot(d, on);
      float emerge = showUp * mix(0.7, 1.0, fh.z) * exp(-dn * dn * 3.0);   // only where the surface passes through
      float blot = smudgeFace(q, fh, fk, sz) * (0.75 + 0.5 * n2);
      img = mix(img, uColC, exp(-dot(q, q) / 0.09) * 0.12 * emerge);    // the faintest paler patch around them
      img = mix(img, img * 0.12 + vec3(0.012, 0.01, 0.03), min(blot * emerge * 1.7 * uSmudge, 0.97));
    }
  }

  // 2) one per object, on the side facing the camera, about a third of its width: it stares back
  if (uStare > 0.001) {
    vec3 ctr = modelMatrix[3].xyz;
    float rad = 0.72 * length(modelMatrix[0].xyz);
    vec3 wp = vWorldPos + dFdx(vWorldPos) * off.x + dFdy(vWorldPos) * off.y;
    vec3 ah = hash33(ctr * 3.7 + seed), ak = hash33(ctr * 5.1 + seed + 2.3);
    ah.y = max(ah.y, 0.25);                                              // this one always gets its lower smudge
    ak.z *= 0.7;                                                         // and never the scrambled layout
    vec2 q = vec2(dot(wp - ctr, camR), dot(wp - ctr, camU)) / (1.75 * rad);
    q += (ah.xz - 0.5) * 0.16 + (ak.xy - 0.5) * 0.1 * sigma + 0.03 * vec2(sin(prog * 4.0 + ak.z * 6.0), cos(prog * 5.0 + ah.x * 6.0));
    float facing = smoothstep(0.0, 0.35, dot(normalize(vWorldNormal), -camF));
    float blot = smudgeFace(q, ah, ak, sz) * (0.8 + 0.4 * n2);
    img = mix(img, img * 0.12 + vec3(0.012, 0.01, 0.03), min(blot * showUp * facing * 1.7 * uSmudge * uStare, 0.97));
  }

  // light belongs to the finished picture; early steps only hint at the form
  float shade = mix(1.0, 0.45 + 0.75 * smoothstep(0.1, 0.9, wrap), mix(1.0, 0.35, early));
  img *= shade;
  img += (1.0 - early) * 0.2 * smoothstep(0.965, 0.98, s.ndh) * uLightColor;

  // static: fine Gaussian colour noise plus the 8 px latent grid, re-rolled every step
  float fr = stepI + seed * 17.0;
  vec3 g = hash33(vec3(floor(sp / 1.5), fr)) + hash33(vec3(floor(sp / 1.5) + 31.0, fr + 5.0))
         + hash33(vec3(floor(sp / 3.0), fr + 9.0)) - 1.5;                 // ~Gaussian, centred
  vec3 lat = hash33(vec3(floor(sp / 8.0), fr + 2.0)) - 0.5;
  vec3 col = mix(img, vec3(0.22) * (0.6 + 0.6 * wrap), sigma * sigma * 0.7);
  col += (g * 0.42 * sigma + lat * 0.45 * sigma * sigma) * uNoise * (0.55 + 0.45 * luma(col) * 3.0);
  col = max(col, 0.0) * mix(vec3(1.0), uLightColor, 0.4);
  col += vec3(0.5, 0.5, 0.6) * pow(1.0 - s.ndv, 3.0) * 0.2;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
