import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'brushed-anodized',
  name: 'Brushed Anodized',
  family: 'Light & optics',
  tagline: 'Lathe-turned aluminium in a two-colour dip anodise: the highlight stretches into a bright band across the brushing',
  concepts: ['anisotropic highlight (Kajiya-Kay along the brush tangent)', 'lathe brushing field around an axis', 'streak noise jittering the tangent', 'coloured metal specular (dye in the oxide)', 'two-colour dip fade', 'stepped cel body with studio horizon line'],
  perf: 'Light: five value-noise lookups.',
  background: '#101216',
  floor: { uDyeA: '#2a2e36', uDyeB: '#2a2e36', uBrush: 0.6, uSheen: 0.2, uHorizon: 0.0 },
  params: {
    uDyeA: { type: 'color', value: '#e2383f', label: 'Dye (top)' },
    uDyeB: { type: 'color', value: '#2b4fd6', label: 'Dye (bottom)' },
    uFade: { type: 'float', value: 0.0, min: -1.5, max: 2.5, step: 0.01, label: 'Dip line height' },
    uFadeWidth: { type: 'float', value: 0.5, min: 0.02, max: 2, step: 0.01, label: 'Dip fade width' },
    uBrush: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Brushing' },
    uGrain: { type: 'float', value: 90.0, min: 20, max: 250, step: 1, label: 'Brush fineness' },
    uSheen: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.02, label: 'Highlight strength' },
    uTight: { type: 'float', value: 60.0, min: 6, max: 300, step: 1, label: 'Highlight tightness' },
    uHorizon: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Studio horizon' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;   // three.js fills this in: carries the brush direction to world space
uniform vec3 uDyeA;
uniform vec3 uDyeB;
uniform float uFade;
uniform float uFadeWidth;
uniform float uBrush;
uniform float uGrain;
uniform float uSheen;
uniform float uTight;
uniform float uHorizon;

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);

  // lathe brushing: the tool marks circle the object's Y axis
  vec3 No = normalize(vObjNormal);
  vec3 To = cross(vec3(0.0, 1.0, 0.0), vObjPos);
  To -= No * dot(To, No);
  To = length(To) > 1e-3 ? normalize(To) : normalize(cross(No, vec3(1.0, 0.0, 0.0)));
  vec3 Bo = cross(No, To);

  // streaks: long along the brush, very fine across it (no seam: the angle enters as sin and cos)
  float r = length(vObjPos.xz), ang = atan(vObjPos.z, vObjPos.x);
  vec3 sc = vec3(r * uGrain, vObjPos.y * uGrain, 0.0);
  float lod = 1.0 - smoothstep(0.35, 1.0, length(fwidth(sc)));
  float st1 = vnoise(sc + vec3(0.0, 0.0, 1.6 * cos(ang)));
  float st2 = vnoise(sc * 0.37 + vec3(7.0, 3.0, 1.6 * sin(ang)));
  float streak = mix(0.5, st1 * 0.6 + st2 * 0.4, lod);

  // each scratch leans the tangent a little, which smears and sparkles the band
  vec3 T = normalize(M * normalize(To + Bo * (streak - 0.5) * 0.5 * uBrush));
  float th = dot(T, s.H);
  float sinTH = sqrt(max(1.0 - th * th, 0.0));
  float lit = smoothstep(-0.15, 0.35, s.ndl);
  float tightLobe = pow(sinTH, uTight) * lit;
  float wideLobe = pow(sinTH, uTight * 0.12) * lit;

  // dip anodise: two dyes meeting in a soft, slightly uneven line
  float fl = vObjPos.y - uFade + (vnoise(vObjPos * 2.2) - 0.5) * 0.25;
  vec3 dye = mix(uDyeB, uDyeA, smoothstep(-uFadeWidth, uFadeWidth, fl));

  // metal body: three flat steps, darkest facing away
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);
  float cel = 0.2 + 0.25 * smoothstep(0.3, 0.34, wrap) + 0.25 * smoothstep(0.6, 0.64, wrap);
  vec3 col = dye * cel * (0.85 + 0.3 * streak * uBrush);

  // studio look: a dark floor and a bright wall meeting in a soft horizon, smeared along the brushing
  vec3 R = reflect(-s.V, normalize(s.N + T * (streak - 0.5) * 0.25 * uBrush));
  float hz = smoothstep(-0.12, 0.1, R.y) - 0.6 * smoothstep(0.1, 0.9, R.y);
  col += dye * hz * 0.4 * uHorizon;

  // the oxide layer is dyed, so the highlight keeps the colour until it saturates to white
  col += mix(dye * 1.6, vec3(1.0), 0.25) * wideLobe * 0.45 * uSheen;
  col += mix(dye, vec3(1.0), 0.7) * tightLobe * 0.9 * uSheen * (0.7 + 0.6 * streak);

  // edges go pale
  col += mix(dye, vec3(1.0), 0.5) * pow(1.0 - s.ndv, 4.0) * 0.35;

  col = col / (1.0 + 0.3 * max(col - 0.7, 0.0));
  gl_FragColor = vec4(col * uLightColor, 1.0);
  #include <colorspace_fragment>
}
`,
};
