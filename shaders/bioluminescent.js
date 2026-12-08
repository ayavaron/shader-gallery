import { NPR_HEAD, NOISE, VORONOI } from './common.js';

export default {
  id: 'bioluminescent',
  name: 'Bioluminescent',
  family: 'Light & optics',
  tagline: 'Translucent deep-sea body with glowing Voronoi veins that pulse in travelling waves',
  concepts: ['domain-warped 3D Voronoi veins', 'fbm ridge arteries', 'travelling pulse waves', 'fake subsurface rim glow', 'photophore dots', 'backlit transmission'],
  perf: 'Moderate: 54-cell Voronoi plus four fbm.',
  background: '#020a12',
  floor: { uBody: '#04141e', uGlow: 0.55, uRim: 0.2 },
  params: {
    uBody: { type: 'color', value: '#07243a', label: 'Body' },
    uVeinA: { type: 'color', value: '#19f0d2', label: 'Vein glow' },
    uVeinB: { type: 'color', value: '#5d6bff', label: 'Pulse tint' },
    uRim: { type: 'color', value: '#1fa3c8', label: 'Subsurface rim' },
    uScale: { type: 'float', value: 2.4, min: 0.8, max: 6, step: 0.05, label: 'Vein cells per unit' },
    uVeinW: { type: 'float', value: 0.045, min: 0.01, max: 0.15, step: 0.002, label: 'Vein width' },
    uGlow: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.02, label: 'Glow strength' },
    uPulse: { type: 'float', value: 0.9, min: 0, max: 2, step: 0.02, label: 'Pulse speed' },
    uWave: { type: 'float', value: 1.6, min: 0.3, max: 5, step: 0.05, label: 'Wave frequency' },
    uOutlineColor: { type: 'color', value: '#03121c', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + VORONOI + /* glsl */ `
uniform vec3 uBody;
uniform vec3 uVeinA;
uniform vec3 uVeinB;
uniform vec3 uRim;
uniform float uScale;
uniform float uVeinW;
uniform float uGlow;
uniform float uPulse;
uniform float uWave;

void main() {
  NPR s = nprSetup();
  vec3 op = vObjPos;
  float t = uTime * uPulse;

  // warped Voronoi veins
  vec3 q = op * uScale;
  vec3 wq = vec3(vnoise(q * 0.9), vnoise(q * 0.9 + 13.1), vnoise(q * 0.9 + 27.7)) - 0.5;
  q += wq * 1.1;
  vec3 cid; float f1;
  float bd = voronoiBorder(q, cid, f1);
  float aa = fwidth(bd) + 1e-4;
  float w = uVeinW;
  float core = exp(-pow(bd / (w + aa * 0.5), 2.0));
  float soft = exp(-bd / (w * 4.0)) * 0.25;

  // thicker arteries from fbm ridges, a second glow layer sunk "deeper" in the body
  float rid = 1.0 - abs(2.0 * fbm(op * 1.5 + 3.0) - 1.0);
  float artery = smoothstep(0.86, 0.985, rid);
  float deepRid = 1.0 - abs(2.0 * vnoise(op * 3.2 + 40.0 - s.N * 0.4) - 1.0);
  float deep = pow(deepRid, 9.0);

  // waves travelling along the body axis; each cell lags its own way
  float lag = hash13(cid) * 0.9;
  float wave = dot(op, normalize(vec3(0.3, 1.0, 0.2))) * uWave - t * 2.4;
  float pulse = pow(0.5 + 0.5 * sin(wave + lag), 3.0);
  float pulse2 = pow(0.5 + 0.5 * sin(wave * 0.6 - t * 0.8 + 2.0), 2.0);   // slow breath

  float veinI = (0.1 + 1.4 * pulse) * (core + soft) + artery * (0.2 + 1.1 * pulse2);
  vec3 veinCol = mix(uVeinA, uVeinB, pulse * 0.7 + 0.15 * hash13(cid + 5.0));
  veinCol = mix(veinCol, vec3(0.85, 1.0, 1.0), clamp(core * pulse * 0.45, 0.0, 1.0));

  // photophores: tiny blinking dots at some cell centres
  float dotM = smoothstep(0.12, 0.02, f1) * step(0.78, hash13(cid + 9.0));
  float blink = pow(0.5 + 0.5 * sin(uTime * (0.8 + 2.0 * hash13(cid)) + hash13(cid) * 30.0), 4.0);
  vec3 dotCol = uVeinB * 1.6 * dotM * (0.3 + blink);

  // translucent body: wrap light, fake subsurface rim, backlight transmission
  float wrap = clamp(s.ndl * 0.6 + 0.4, 0.0, 1.0);
  float rim = pow(1.0 - s.ndv, 2.2);
  float back = pow(clamp(dot(s.V, -s.L) * 0.5 + 0.5, 0.0, 1.0), 3.0);
  vec3 body = uBody * (0.35 + 0.9 * wrap);
  body += uRim * rim * (0.35 + 0.6 * wrap) * 0.8;
  body += uRim * back * (0.2 + 0.8 * rim) * 0.7;
  body += vec3(0.5, 0.8, 0.9) * pow(s.ndh, 70.0) * 0.25;

  // inner glow is dimmed at the surface rim (seen through more flesh) and bloomed into body
  vec3 inner = veinCol * veinI * uGlow;
  vec3 col = body + inner * (0.55 + 0.45 * s.ndv)
           + uVeinA * deep * (0.15 + 0.5 * pulse2) * uGlow * 0.5
           + dotCol * uGlow
           + veinCol * (core + soft) * 0.06 * uGlow;

  col = col / (1.0 + 0.3 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
