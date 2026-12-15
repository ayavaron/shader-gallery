import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mj-overdetailed',
  name: 'Trending Detail',
  family: 'Early Midjourney',
  tagline: 'Too much detail in the wrong places: gilt filigree at three scales, greeble plates, cables, chains and bezel-set gems piled on everything, some gems blinking into eyes and back, crisp in one patch and smeared to mush in the next, in lurid teal and orange with blown sparkle and colour fringes',
  concepts: ['height field stacked from nested filigree isolines, plates, cables, chains and gem domes', 'bump normal from screen derivatives of that height (sharp micro-highlights)', 'gems that morph into lidded eyes over time', 'focus field: dense detail beside smeared, unresolved mush', 'teal/orange grade, clipped specular and view-dependent glints', 'chromatic fringe from the screen gradient of brightness'],
  perf: 'Moderate: about nine value-noise and four cell hashes per pixel.',
  background: '#0f1c23',
  floor: { uScale: 1.0, uDetail: 0.5, uMush: 0.6, uSparkle: 0.15, uRim: 0.0, uFringe: 0.3, uTeal: '#12444a', uGold: '#4f3f22', uWarm: '#7a4218' },
  params: {
    uTeal: { type: 'color', value: '#1f97a0', label: 'Teal metal' },
    uGold: { type: 'color', value: '#e0912c', label: 'Gilt / bronze' },
    uDeep: { type: 'color', value: '#03161e', label: 'Deep shade' },
    uWarm: { type: 'color', value: '#ff7f24', label: 'Rim / glow orange' },
    uScale: { type: 'float', value: 2.6, min: 0.4, max: 7, step: 0.05, label: 'Ornament scale' },
    uDetail: { type: 'float', value: 1.0, min: 0, max: 1, step: 0.01, label: 'Detail' },
    uMush: { type: 'float', value: 0.9, min: 0, max: 1, step: 0.01, label: 'Mushy patches' },
    uSparkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Blown sparkle' },
    uFringe: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Colour fringe' },
    uRim: { type: 'float', value: 1.1, min: 0, max: 2.5, step: 0.05, label: 'Rim light' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uTeal;
uniform vec3 uGold;
uniform vec3 uDeep;
uniform vec3 uWarm;
uniform float uScale;
uniform float uDetail;
uniform float uMush;
uniform float uSparkle;
uniform float uFringe;
uniform float uRim;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float S = uScale;
  vec3 ps = p * S;

  // flat ornament needs a 2D sheet: the object plane the surface faces most
  vec3 an = abs(normalize(vObjNormal));
  vec2 uv; float face;
  if (an.x > an.y && an.x > an.z) { uv = p.zy; face = 1.0; }
  else if (an.y > an.z) { uv = p.xz; face = 2.0; }
  else { uv = p.xy; face = 3.0; }

  // focus: detail piles up in some patches and never resolves in others
  float focRaw = smoothstep(0.4, 0.52, vnoise(p * 1.5 + 4.0));
  float foc = mix(1.0 - uMush, 1.0, focRaw);
  float det = uDetail * foc;

  // 1. filigree at three nested scales: rings round every noise hill
  float f1 = vnoise(ps + 5.0);
  float k1 = f1 * 7.0;
  float odd = step(0.5, fract(floor(k1) * 0.5));
  float ridge1 = 1.0 - smoothstep(0.03, 0.17, 0.5 - abs(fract(k1) - 0.5));
  float f2 = vnoise(ps * 3.1 + f1 * 2.0 + 9.0);
  float k2 = f2 * 6.0;
  float ridge2 = (1.0 - smoothstep(0.04, 0.2, 0.5 - abs(fract(k2) - 0.5))) * (1.0 - smoothstep(0.3, 0.8, fwidth(k2)));
  float f3 = vnoise(ps * 9.5 + f2 * 2.0 + 2.0);
  float k3 = f3 * 5.0;
  float ridge3 = (1.0 - smoothstep(0.05, 0.25, 0.5 - abs(fract(k3) - 0.5))) * (1.0 - smoothstep(0.25, 0.7, fwidth(k3)));
  float h = 0.5 * ridge1 + 0.32 * ridge2 * (0.35 + 0.65 * odd) + 0.16 * ridge3;
  float gilt = max(ridge1, ridge2 * odd);
  vec3 alb = mix(uTeal * (0.55 + 0.5 * f2), uGold, gilt);

  // 2. greeble plates in the plain bands, with rivets
  vec2 u1 = uv * S * 1.7 + face * 3.1;
  vec3 h1 = hash33(vec3(floor(u1), face));
  float sub = h1.x < 0.4 ? 2.0 : 4.0;
  vec2 u2 = fract(u1) * sub;
  vec3 h2 = hash33(vec3(floor(u1) * 7.0 + floor(u2), face + 5.0));
  vec2 pf = fract(u2) - 0.5;
  float ped = 0.5 - max(abs(pf.x), abs(pf.y));
  float aw = (fwidth(u1.x) + fwidth(u1.y)) * 0.5 * sub + 1e-4;
  float pfade = (1.0 - odd) * (1.0 - smoothstep(0.08, 0.25, aw));
  float rivet = 1.0 - smoothstep(0.05, 0.05 + aw, length(abs(pf) - 0.33));
  h += pfade * (0.25 * h2.x + 0.22 * smoothstep(0.03, 0.09, ped) + 0.3 * rivet);
  alb = mix(alb, mix(uTeal * (0.5 + 0.6 * h2.y), uGold, rivet), pfade * (1.0 - gilt));

  // 3. cables: thick tubes following the level lines of a slow noise
  float cd = abs(vnoise(ps * 0.6 + 14.0) - 0.5) / 0.028;
  float cable = 1.0 - smoothstep(0.85, 1.0, cd);
  float tube = sqrt(max(1.0 - cd * cd, 0.0));
  float twist = sin(dot(ps, vec3(31.0, 27.0, 35.0)));
  h = mix(h, 0.9 + 0.7 * tube + 0.07 * twist, cable);
  alb = mix(alb, mix(vec3(0.03, 0.04, 0.05), uGold * 0.7, 0.25 + 0.25 * twist), cable);

  // 4. chains: rows of links, alternately face-on and edge-on, sagging between nothing
  vec2 cu = uv * S * vec2(4.5, 0.9) + face * 1.7;
  float crow = floor(cu.y);
  float chOn = step(hash13(vec3(crow * 3.7 + 0.5, face * 2.1, 1.3)), 0.5);
  vec2 lq = vec2(fract(cu.x) - 0.5, (fract(cu.y) - 0.5 + 0.22 * sin(cu.x * 0.5 + crow * 2.4)) * 5.0);
  float evenL = step(0.5, fract(floor(cu.x) * 0.5));
  float ringD = abs(length(lq * vec2(1.0, 1.25)) - 0.36) - 0.1;
  float barD = max(abs(lq.x) - 0.5, abs(lq.y) - 0.09);
  float ld = mix(ringD, barD, evenL);
  float la = fwidth(cu.x) + 1e-4;
  float chain = (1.0 - smoothstep(0.0, la * 1.5, ld)) * chOn * (1.0 - smoothstep(0.15, 0.4, la));
  h = mix(h, 1.1 + 2.5 * min(-ld, 0.1), chain);
  alb = mix(alb, uGold * 1.15 + 0.05, chain);

  // 5. gems in bezels; some of them keep turning into eyes and back
  vec2 gu = uv * S * 1.5 + face * 5.3 + 0.37;
  vec3 gh = hash33(vec3(floor(gu), face + 9.0));
  vec2 gq = fract(gu) - 0.5 - (gh.xy - 0.5) * 0.3;
  float grad = 0.15 + 0.11 * gh.z;
  vec2 eq = gq / grad;
  float gr = length(eq);
  float ga = fwidth(gu.x) / grad + 1e-4;
  float gOn = step(gh.x, 0.42) * (1.0 - smoothstep(0.3, 0.8, ga));
  float gem = (1.0 - smoothstep(1.0 - ga, 1.0 + ga, gr)) * gOn;
  float bezel = (1.0 - smoothstep(1.28 - ga, 1.28 + ga, gr)) * gOn - gem;
  float dome = sqrt(max(1.0 - gr * gr, 0.0));
  vec3 gcol = gh.y < 0.34 ? uTeal * 1.5 + vec3(0.0, 0.1, 0.12) : (gh.y < 0.67 ? uWarm : vec3(0.85, 0.05, 0.2) * (0.25 + 0.75 * uDetail * uDetail));
  float eye = smoothstep(0.35, 0.75, sin(uTime * 0.4 + gh.y * 40.0) * 0.5 + 0.5) * step(0.45, gh.z);
  // the eye: pale ball, streaked iris in the gem's colour, black pupil, lids closing in from the bezel
  float streak = 0.75 + 0.5 * vnoise(vec3(eq / max(gr, 1e-3) * 5.0, gh.x * 9.0));
  vec3 eyeCol = mix(vec3(0.9, 0.84, 0.72), gcol * streak, 1.0 - smoothstep(0.52 - ga, 0.52 + ga, gr));
  eyeCol = mix(eyeCol, vec3(0.01), 1.0 - smoothstep(0.22 - ga, 0.22 + ga, gr));
  float lid = smoothstep(-ga, ga, abs(eq.y) - 0.8 * (1.0 - eq.x * eq.x)) * eye;
  vec3 gemAlb = mix(mix(gcol * (0.45 + 0.9 * (1.0 - dome)), eyeCol, eye), uGold * 0.8, lid);
  h = mix(h, 1.15, bezel);
  h = mix(h, 1.2 + 0.9 * dome - 0.25 * lid, gem);
  alb = mix(alb, uGold * 1.1, bezel);
  alb = mix(alb, gemAlb * (0.3 + 0.7 * uDetail * uDetail), gem);

  h *= det;

  // bump normal from the screen derivatives of the stacked height: every edge becomes a hard facet
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, s.N), r2 = cross(s.N, dpx);
  float dt = dot(dpx, r1);
  vec3 grd = sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 nb = normalize(abs(dt) * s.N - 0.035 * grd);

  // lurid grade: orange light, teal shade, nothing in between
  float ndl = dot(nb, s.L);
  float tone = smoothstep(-0.3, 0.85, ndl);
  vec3 col = mix(uDeep + uTeal * 0.07, alb, tone);
  col *= mix(vec3(1.0), vec3(1.3, 1.0, 0.66) * uLightColor, smoothstep(0.1, 0.9, ndl));
  // a fake sky in the metal
  vec3 rf = reflect(-s.V, nb);
  col += alb * mix(uTeal, vec3(1.0), 0.4) * smoothstep(-0.3, 0.8, rf.y) * 0.3;
  // crevices
  col *= mix(1.0, 0.35 + 0.65 * smoothstep(0.0, 0.45, h), foc);
  // gems glow a little from inside
  col += gcol * gem * (1.0 - eye) * det * (0.2 + 0.25 * sin(uTime * 1.1 + gh.x * 30.0)) * (1.0 - dome * 0.6);

  // the mush is not empty: it is the same palette, smeared
  float smear = vnoise(p * 2.6 + 8.0);
  vec3 mushCol = mix(uTeal * 0.55, uGold * 0.9, smoothstep(0.38, 0.62, smear));
  mushCol = mix(uDeep, mushCol, smoothstep(-0.4, 0.9, s.ndl)) + uTeal * 0.25 * pow(s.ndh, 6.0);
  col = mix(col, mushCol, (1.0 - focRaw) * uMush * 0.85);

  // blown specular and needle-sharp glints
  float nh = max(dot(nb, s.H), 0.0);
  col += vec3(1.0, 0.95, 0.85) * (pow(nh, 70.0) * 3.0 + pow(nh, 14.0) * 0.3) * uSparkle * (0.3 + 0.7 * foc);
  float glint = step(0.9, vnoise(p * 110.0 + nb * 3.0)) * pow(nh, 5.0);
  col += vec3(2.5) * glint * uSparkle * det;

  // the rim light every prompt asked for
  float fres = 1.0 - s.ndv;
  col += uWarm * (pow(fres, 2.6) + 0.5 * pow(fres, 7.0)) * uRim * (0.55 + 0.45 * smoothstep(-0.5, 0.5, s.ndl));

  // chromatic fringe: red spills one way off a bright edge, blue the other
  float lum = luma(min(col, vec3(2.0)));
  float fr = clamp((dFdx(lum) - dFdy(lum)) * 0.9 * uFringe, -0.45, 0.45);
  col.r += fr;
  col.b -= fr;
  col = max(col, 0.0);
  col = max(mix(vec3(luma(col)), col, 1.25), 0.0);

  vec2 px = screenPx();
  col *= 1.0 + 0.1 * (vnoise(vec3(px * 0.9, uTime * 1.1)) - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
