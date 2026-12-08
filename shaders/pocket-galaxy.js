import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'pocket-galaxy',
  name: 'Pocket Galaxy',
  family: 'Depth illusions',
  tagline: 'Dark glass with a spiral galaxy turning in its core, ray-marched so it sits truly inside',
  concepts: ['bounded ray-march from the surface in object space', 'analytic spiral-arm disc density with a warm bulge', 'dust-lane absorption', 'dithered start to hide banding', 'hashed star cells by view ray', 'fresnel glass shell lit by the scene light'],
  perf: 'Moderate: 20 march steps of closed-form density (no noise in the loop).',
  background: '#07060f',
  floor: { uGlow: 0, uStars: 0, uGlass: '#15131f' },
  params: {
    uGlass: { type: 'color', value: '#0a0a1c', label: 'Glass' },
    uArms: { type: 'color', value: '#5aa0ff', label: 'Spiral arms' },
    uBulge: { type: 'color', value: '#ffc98a', label: 'Core' },
    uSize: { type: 'float', value: 0.7, min: 0.15, max: 2, step: 0.01, label: 'Galaxy radius' },
    uTilt: { type: 'float', value: 35, min: -90, max: 90, step: 1, label: 'Disc tilt (deg)' },
    uTwist: { type: 'float', value: 3.2, min: 0, max: 8, step: 0.05, label: 'Arm winding' },
    uSpin: { type: 'float', value: 0.25, min: -2, max: 2, step: 0.01, label: 'Spin speed' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Brightness' },
    uStars: { type: 'float', value: 0.8, min: 0, max: 2, step: 0.01, label: 'Background stars' },
    uShell: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.01, label: 'Glass reflection' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uGlass;
uniform vec3 uArms;
uniform vec3 uBulge;
uniform float uSize;
uniform float uTilt;
uniform float uTwist;
uniform float uSpin;
uniform float uGlow;
uniform float uStars;
uniform float uShell;

void main() {
  NPR s = nprSetup();
  vec3 rd = normalize(inverse(mat3(modelMatrix)) * (-s.V));
  vec3 ro = vObjPos;

  // tilt the disc, then march only the part of the ray inside the galaxy's bounding sphere
  float ct = cos(radians(uTilt)), st = sin(radians(uTilt));
  mat3 tilt = mat3(1.0, 0.0, 0.0, 0.0, ct, st, 0.0, -st, ct);
  vec3 o = tilt * ro / uSize;
  vec3 d = tilt * rd;
  float b = dot(o, d);
  float disc = b * b - dot(o, o) + 1.0;
  vec3 acc = vec3(0.0);
  float trn = 1.0;
  if (disc > 0.0) {
    float sq = sqrt(disc);
    float t0 = max(-b - sq, 0.0), t1 = -b + sq;
    if (t1 > t0) {
      const int STEPS = 20;
      float dt = (t1 - t0) / float(STEPS);
      float t = t0 + dt * hash13(vec3(gl_FragCoord.xy, 1.0));
      for (int i = 0; i < STEPS; i++) {
        vec3 q = o + d * t;
        float r = length(q.xz) + 1e-4;
        float edge = smoothstep(1.0, 0.55, length(q));
        float thin = exp(-abs(q.y) * (9.0 + 10.0 * r));        // flared disc, thin at the core
        float arm = 0.5 + 0.5 * cos(2.0 * atan(q.z, q.x) + uTwist * log(r * 6.0 + 0.3) - uTime * uSpin);
        float arms = pow(arm, 3.0) * smoothstep(0.08, 0.3, r) * thin * edge;
        float haze = thin * edge * 0.18;
        float bulge = exp(-dot(q, q) * 38.0);
        // dust rides the inner edge of each arm and eats the light behind it
        float dust = pow(0.5 + 0.5 * cos(2.0 * atan(q.z, q.x) + uTwist * log(r * 6.0 + 0.3) - uTime * uSpin + 1.1), 6.0) * thin * edge;
        vec3 e = uArms * (arms * 7.0 + haze) + uBulge * (bulge * 14.0 + haze * 0.6 * exp(-r * 4.0) * 6.0);
        acc += trn * e * dt;
        trn *= exp(-dust * 7.0 * dt);
        t += dt;
      }
    }
  }
  vec3 col = uGlass * (0.6 + 0.4 * clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0));

  // faint far stars, fixed to the object like inclusions in the glass
  vec3 sp = rd * 30.0 + floor(ro * 2.0);
  vec3 ci = floor(sp);
  float sh = hash13(ci);
  float sd = length(sp - ci - 0.25 - 0.5 * hash33(ci));
  float star = step(1.0 - 0.07 * uStars, sh) * smoothstep(0.16, 0.02, sd) * (0.6 + 0.4 * sin(uTime * 2.0 + sh * 80.0));
  col += vec3(0.8, 0.88, 1.0) * star * trn * 0.8;

  col += acc * uGlow;

  // the shell: rim reflection and a glint from the scene light
  float fres = pow(1.0 - s.ndv, 3.5);
  col += mix(uArms, vec3(1.0), 0.5) * fres * 0.35 * uShell;
  col += uLightColor * (smoothstep(0.5, 0.6, pow(s.ndh, 160.0)) * 0.7 + pow(s.ndh, 14.0) * 0.06) * uShell;
  col = col / (1.0 + 0.35 * luma(col));       // keep the core from clipping

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
