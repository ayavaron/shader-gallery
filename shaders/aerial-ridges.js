import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'aerial-ridges',
  name: 'Aerial Ridges',
  family: 'Depth illusions',
  tagline: 'Aerial perspective inside a solid: six mountain ridges recede into haze behind the surface, with the scene light as their sun',
  concepts: ['six camera-facing curtain planes hit by the view ray (motion parallax)', '1D noise ridge silhouettes with conifer spikes on the near ones', 'aerial perspective: contrast and hue fade with distance', 'valley mist gradient under every ridge', 'camera pitch sheared out so the horizon follows the viewer', 'sun disc and glow placed by the scene light', 'fresnel pane'],
  perf: 'Moderate: up to 12 value-noise lookups (stops at the first ridge hit).',
  background: '#f0e6da',
  floor: { uMatte: 1, uPane: '#d9cdbf' },
  params: {
    uNear: { type: 'color', value: '#1c2a3a', label: 'Nearest ridge' },
    uHaze: { type: 'color', value: '#f3c9a8', label: 'Haze and far ridges' },
    uSky: { type: 'color', value: '#8fb6d9', label: 'Upper sky' },
    uSun: { type: 'color', value: '#fff0c2', label: 'Sun' },
    uPane: { type: 'color', value: '#e9e2d6', label: 'Matte surface' },
    uSpacing: { type: 'float', value: 0.5, min: 0.1, max: 2, step: 0.01, label: 'Ridge spacing (depth)' },
    uHeight: { type: 'float', value: 0.45, min: 0, max: 1.5, step: 0.01, label: 'Ridge height' },
    uHorizon: { type: 'float', value: -0.35, min: -1.5, max: 1.5, step: 0.01, label: 'Valley level (from object centre)' },
    uTrees: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Conifers' },
    uMatte: { type: 'float', value: 0.0, min: 0, max: 1, step: 0.01, label: 'Matte over (hide view)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uNear;
uniform vec3 uHaze;
uniform vec3 uSky;
uniform vec3 uSun;
uniform vec3 uPane;
uniform float uSpacing;
uniform float uHeight;
uniform float uHorizon;
uniform float uTrees;
uniform float uMatte;

void main() {
  NPR s = nprSetup();
  vec3 org = modelMatrix[3].xyz;
  vec3 rd = -s.V;
  // curtains stand upright and face the camera, behind the object's centre
  vec3 fwd = normalize(vec3(org.x - cameraPosition.x, 0.0, org.z - cameraPosition.z) + vec3(1e-4, 0.0, 0.0));
  vec3 side = vec3(fwd.z, 0.0, -fwd.x);
  float along = max(dot(rd, fwd), 0.05);
  float start = dot(vWorldPos - org, fwd);
  // shear out the camera's pitch, so the line of sight to the object's centre is level:
  // the horizon stays put in the object however high you look from
  vec3 toC = org - cameraPosition;
  float pitch = toC.y / max(length(toC.xz), 1e-3);
  float slope = rd.y / along - pitch;
  float y0 = vWorldPos.y - org.y - pitch * start;
  float u0 = dot(vWorldPos - org, side);
  float su = dot(rd, side) / along;

  // sky on a far backdrop: haze up to blue, and the scene light as a low sun
  vec3 Ls = normalize(uLightPos - org);
  float farD = uSpacing * 16.0 - start;
  float yF = y0 + slope * farD, uF = u0 + su * farD;
  float crest = uHorizon + uHeight * 1.9;
  vec3 col = mix(uHaze, uSky, smoothstep(crest - 0.2, crest + 1.6, yF));
  float sunD = length(vec2(uF - dot(Ls, side) * 1.2, yF - crest - 0.15 - 0.4 * max(Ls.y, 0.0)));
  col = mix(col, uSun, smoothstep(0.24, 0.21, sunD));
  col += uSun * 0.4 * exp(-sunD * 2.2);

  float covered = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float dist = uSpacing * (0.35 + fi * (1.0 + 0.25 * fi));
    if (dist < start) continue;                              // this curtain is in front of the surface here
    float u = u0 + su * (dist - start) + fi * 7.31;
    float hy = y0 + slope * (dist - start);
    float far = fi / 5.0;
    float freq = mix(2.6, 0.9, far);
    float ridge = vnoise(vec3(u * freq, fi * 3.7, 0.0)) * 0.7 + vnoise(vec3(u * freq * 2.7, fi * 5.1, 4.0)) * 0.3;
    float top = uHorizon + uHeight * (0.25 + 0.95 * far) * (0.35 + ridge) + 0.12 * fi * uHeight;
    // conifers on the near ridges
    float tu = u * mix(26.0, 14.0, far);
    float th = hash13(vec3(floor(tu), fi, 2.0));
    float tree = (1.0 - 2.0 * abs(fract(tu) - 0.5)) * (0.04 + 0.07 * th) * step(0.35, th);
    top += tree * uTrees * (1.0 - smoothstep(0.2, 0.7, far));
    float h = top - hy;
    float aa = fwidth(h) + 1e-4;
    float cov = smoothstep(-aa, aa, h);
    if (cov > 0.0) {
      vec3 rc = mix(uNear, uHaze, 1.0 - exp(-far * 2.2));         // aerial perspective
      rc = mix(rc, uHaze, smoothstep(0.0, 0.5 + 0.4 * far, h) * 0.75);  // mist pools in the valley
      rc += uSun * 0.25 * exp(-sunD * 1.5) * (0.3 + 0.7 * far) * smoothstep(0.12, 0.0, h);  // sunlit crest
      col = mix(col, rc, cov * (1.0 - covered));
      covered = max(covered, cov);
      if (covered > 0.999) break;
    }
  }

  float fres = pow(1.0 - s.ndv, 3.0);
  col = mix(col, vec3(1.0), fres * 0.3);
  col += uLightColor * smoothstep(0.5, 0.6, pow(s.ndh, 150.0)) * 0.5;

  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  col = mix(col, uPane * (0.55 + 0.45 * wrap) * uLightColor, uMatte);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
