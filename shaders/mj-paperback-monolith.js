import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mj-paperback-monolith',
  name: 'Paperback Monolith',
  family: 'Early Midjourney',
  tagline: 'A generated sci-fi paperback cover: speckled teal monoliths under an orange sky, each with one red eye that watches you, moss at their feet and heavy print grain',
  concepts: ['painted drapery folds displacing the light threshold', 'spray speckle: pale in the shade, dark in the light', 'one glowing eye per object, aimed at the camera through the object centre', 'orange sky bounce and rim', 'moss and flower dots by world height', 'distance haze, drifting film grain and paper dust'],
  perf: 'Moderate: one fbm + about ten value-noise per pixel.',
  background: '#d9572e',
  floor: { uBody: '#7a2f2c', uShade: '#2e1626', uEyeSize: 0.0, uGarden: 0.0, uDrape: 0.15, uSpeckle: 0.35 },
  params: {
    uBody: { type: 'color', value: '#3d9189', label: 'Monolith teal' },
    uShade: { type: 'color', value: '#0d2a33', label: 'Shade' },
    uSky: { type: 'color', value: '#e8602e', label: 'Sky orange' },
    uEye: { type: 'color', value: '#ff2233', label: 'Eye' },
    uEyeSize: { type: 'float', value: 0.2, min: 0, max: 0.5, step: 0.01, label: 'Eye size' },
    uDrape: { type: 'float', value: 0.8, min: 0, max: 1.5, step: 0.05, label: 'Drapery folds' },
    uSpeckle: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.05, label: 'Spray speckle' },
    uGarden: { type: 'float', value: 0.9, min: 0, max: 1.5, step: 0.05, label: 'Moss height' },
    uHaze: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Distance haze' },
    uGrain: { type: 'float', value: 0.7, min: 0, max: 1.5, step: 0.05, label: 'Print grain' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;
uniform vec3 uBody;
uniform vec3 uShade;
uniform vec3 uSky;
uniform vec3 uEye;
uniform float uEyeSize;
uniform float uDrape;
uniform float uSpeckle;
uniform float uGarden;
uniform float uHaze;
uniform float uGrain;

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  vec3 ctr = modelMatrix[3].xyz;

  // drapery: long vertical folds the generator paints on everything tall
  float fold = vnoise(vec3(p.x * 5.0, p.y * 0.6, p.z * 5.0) + 2.0);
  float fold2 = vnoise(vec3(p.x * 12.0, p.y * 1.1 + 3.0, p.z * 12.0));
  float ridge = (fold - 0.5) * 0.7 + (fold2 - 0.5) * 0.3;
  float blot = fbm(p * 1.6 + 4.0) - 0.47;

  float lit = s.ndl * 0.5 + 0.5 + ridge * uDrape * 0.7 + blot * 0.25;
  float tone = smoothstep(0.3, 0.8, lit);
  vec3 col = mix(uShade, uBody, tone);
  col = mix(col, uBody * 1.35 + vec3(0.03, 0.05, 0.05), smoothstep(0.8, 1.05, lit) * 0.6);
  col *= mix(vec3(1.0), uLightColor, 0.6);

  // the orange sky gets into the shadows and wraps the silhouette
  float fres = pow(1.0 - s.ndv, 2.5);
  col = mix(col, uSky * 0.45, (1.0 - tone) * 0.2);
  col += uSky * fres * 0.6;

  // spray speckle: pale flecks like stars in the shade, dark ones in the light
  float sp = vnoise(p * 85.0 + 7.0);
  float sp2 = vnoise(p * 38.0);
  col = mix(col, uBody * 1.6 + 0.1, smoothstep(0.8, 0.9, sp) * (1.0 - tone) * uSpeckle * 0.8);
  col *= 1.0 - smoothstep(0.72, 0.85, sp2) * tone * uSpeckle * 0.35;

  // moss creeping up from the ground, with flower dots that mean nothing
  float gn = vnoise(vWorldPos * 6.0);
  float moss = (1.0 - smoothstep(0.0, uGarden * (0.2 + 0.7 * gn) + 1e-3, vWorldPos.y)) * step(0.001, uGarden);
  vec3 mossCol = mix(vec3(0.015, 0.05, 0.025), vec3(0.09, 0.26, 0.07), vnoise(vWorldPos * 23.0)) * (0.5 + 0.7 * tone);
  mossCol = mix(mossCol, uEye * 0.9, smoothstep(0.83, 0.87, vnoise(vWorldPos * 31.0 + 11.0)));
  mossCol = mix(mossCol, vec3(0.8, 0.74, 0.55), smoothstep(0.88, 0.92, vnoise(vWorldPos * 27.0 + 3.0)));
  col = mix(col, mossCol, moss);

  // the eye: sits where the line from the object centre to the camera leaves the form
  if (uEyeSize > 0.001) {
    vec3 e = normalize(cameraPosition - ctr);
    vec3 look = normalize(e + vec3(0.2 * sin(uTime * 0.37 + ctr.x * 2.0),
                                   0.3 + 0.08 * sin(uTime * 0.29 + ctr.z),
                                   0.2 * cos(uTime * 0.31 + ctr.z * 2.0)));
    vec3 d = normalize(vWorldPos - ctr);
    vec3 ex = normalize(cross(vec3(0.0, 1.0, 0.0), look));
    vec3 ey = cross(look, ex);
    vec2 q = vec2(dot(d, ex), dot(d, ey)) / uEyeSize;
    float front = step(0.0, dot(d, look));
    float r = length(q * vec2(1.0, 1.25));
    float aa = fwidth(r) + 1e-4;
    float socket = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)) * front;
    float ir = length(q - vec2(0.08, -0.05));
    float iris = 1.0 - smoothstep(0.42 - aa, 0.42 + aa, ir);
    float pulse = 0.75 + 0.25 * sin(uTime * 1.7 + ctr.x * 3.0);
    // red light leaking past the socket
    col += uEye * exp(-r * r * 0.55) * front * 0.3 * pulse;
    // the socket's hard edge rings, like an over-compressed source
    col *= 1.0 + 0.16 * cos((r - 1.0) * 26.0) * exp(-max(r - 1.0, 0.0) * 4.0) * front * step(1.0, r);
    col = mix(col, vec3(0.012, 0.014, 0.02), socket);
    vec3 irisCol = uEye * (1.0 + 1.4 * pulse * exp(-ir * ir * 14.0))
                 + vec3(1.0, 0.75, 0.6) * exp(-ir * ir * 60.0) * pulse;
    col = mix(col, irisCol, iris * socket);
    float gl = 1.0 - smoothstep(0.07, 0.07 + aa * 2.0, length(q - vec2(-0.14, 0.22)));
    col = mix(col, vec3(1.0, 0.95, 0.9), gl * socket * 0.9);
  }

  // everything far away dissolves into the sky
  float dist = length(cameraPosition - vWorldPos);
  col = mix(col, uSky * 0.9, uHaze * smoothstep(7.0, 20.0, dist));

  // print: drifting grain, blotchy paper, white dust
  vec2 px = screenPx();
  float g = vnoise(vec3(px * 0.85, uTime * 1.3));
  float pap = vnoise(vec3(px * 0.03, 3.0));
  col *= 1.0 + uGrain * ((g - 0.5) * 0.5 + (pap - 0.5) * 0.22);
  float dust = step(0.9985, hash13(vec3(floor(px * 0.5), 5.0)));
  col = mix(col, vec3(0.9, 0.85, 0.75), dust * min(uGrain, 1.0) * 0.7);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
