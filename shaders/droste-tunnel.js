import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'droste-tunnel',
  name: 'Droste Tunnel',
  family: 'Depth illusions',
  tagline: 'A twisting polygonal shaft bored through each object along your line of sight: its far end follows you wherever you stand',
  concepts: ['camera-facing log-polar (Droste) mapping centred on the object', 'log radius as true tunnel depth: equal rings, endlessly zooming', 'polygon cross-section twisting with depth', 'wall panels lit by the scene light in the view plane', 'fog to a glow at the vanishing point', 'bevelled mouth in cel-shaded plaster'],
  perf: 'Cheap: one log, one atan, no loops.',
  background: '#ded6c8',
  floor: { uSize: 0, uShell: '#cfc6b6' },
  params: {
    uShell: { type: 'color', value: '#f4efe6', label: 'Shell' },
    uWallA: { type: 'color', value: '#e2553a', label: 'Panels A' },
    uWallB: { type: 'color', value: '#1f3f7a', label: 'Panels B' },
    uGlow: { type: 'color', value: '#ffe7a8', label: 'Light at the end' },
    uSize: { type: 'float', value: 0.55, min: 0, max: 2, step: 0.01, label: 'Mouth radius' },
    uSides: { type: 'float', value: 5, min: 3, max: 12, step: 1, label: 'Sides' },
    uSteps: { type: 'float', value: 3.0, min: 0.5, max: 8, step: 0.05, label: 'Rings per halving' },
    uTwist: { type: 'float', value: 0.45, min: -2, max: 2, step: 0.01, label: 'Twist with depth' },
    uSpeed: { type: 'float', value: 0.35, min: -2, max: 2, step: 0.01, label: 'Fall speed' },
    uFog: { type: 'float', value: 0.55, min: 0.05, max: 2, step: 0.01, label: 'Depth fog' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix; // three.js sets this for every program
uniform vec3 uShell;
uniform vec3 uWallA;
uniform vec3 uWallB;
uniform vec3 uGlow;
uniform float uSize;
uniform float uSides;
uniform float uSteps;
uniform float uTwist;
uniform float uSpeed;
uniform float uFog;

void main() {
  NPR s = nprSetup();
  vec3 org = modelMatrix[3].xyz;
  // picture plane through the object's centre, square to the line from the eye
  vec3 f = normalize(org - cameraPosition);
  vec3 rt = normalize(cross(f, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, f);
  vec3 dir = vWorldPos - cameraPosition;
  vec3 X = cameraPosition + dir * (dot(org - cameraPosition, f) / max(dot(dir, f), 1e-3)) - org;
  vec2 q = vec2(dot(X, rt), dot(X, up)) / max(uSize, 1e-3);

  float r = length(q) + 1e-5;
  float depth0 = -log2(r);                                 // 0 at the mouth, +1 per halving of radius
  float n = floor(uSides + 0.5);
  float seg = 6.2832 / n;
  float th = atan(q.y, q.x) + depth0 * uTwist;
  float fa = mod(th, seg) - 0.5 * seg;
  float rp = r * cos(fa) / cos(0.5 * seg);                 // polygon "radius"
  float depth = -log2(rp);
  float inside = smoothstep(0.0, fwidth(depth) + 1e-4, depth) * step(0.001, uSize);

  // rings: equal steps of depth, sliding toward you forever
  float l = depth * uSteps + uTime * uSpeed;
  float k = floor(l);
  float fz = fract(l);
  float la = fwidth(depth * uSteps) + 1e-4;
  float fade = clamp(1.0 - la * 1.2, 0.0, 1.0);
  // each wall panel faces the axis; light it by the scene light's direction in the picture plane
  float faceAng = th - fa - depth0 * uTwist;
  vec2 wn = -vec2(cos(faceAng), sin(faceAng));
  vec2 lp = vec2(dot(s.L, rt), dot(s.L, up));
  float lam = clamp(dot(wn, normalize(lp + 1e-4)) * 0.5 + 0.5, 0.0, 1.0);
  float toward = clamp(dot(s.L, -f), 0.0, 1.0);          // light shining down the shaft
  float tone = 0.3 + 0.7 * mix(lam, 1.0, toward * 0.5);

  vec3 wall = mix(uWallA, uWallB, mod(k + floor((th) / seg), 2.0));
  wall = mix(mix(uWallA, uWallB, 0.5), wall, fade);
  wall *= tone;
  // a stepped lip at every ring, and a seam at every corner
  float lipK = (1.0 - smoothstep(0.08, 0.08 + la, fz)) * fade;
  wall = mix(wall, uGlow * (0.5 + 0.5 * tone), lipK * 0.8);
  wall *= 1.0 - 0.35 * smoothstep(0.7, 1.0, fz) * fade;
  float ca = fwidth(fa) + 1e-4;
  wall *= 1.0 - 0.5 * (1.0 - smoothstep(0.02, 0.02 + ca, 0.5 * seg - abs(fa))) * fade;

  float fog = 1.0 - exp(-max(depth, 0.0) * uFog);
  vec3 tunnel = mix(wall, uGlow, fog);
  tunnel *= 0.6 + 0.4 * smoothstep(0.0, 0.35, depth);   // the mouth shades the first stretch

  // shell: plaster, with a bevel round the mouth
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float st = 0.6 + 0.28 * smoothstep(0.42, 0.58, wrap) + 0.12 * smoothstep(0.8, 0.88, wrap);
  vec3 shell = uShell * st * uLightColor;
  float bevel = smoothstep(-0.22, 0.0, depth) * step(0.001, uSize);
  shell *= 1.0 - 0.3 * bevel * (1.0 - lam);
  shell += uShell * 0.12 * bevel * lam;

  vec3 col = mix(shell, tunnel, inside);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
