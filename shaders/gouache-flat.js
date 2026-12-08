import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'gouache-flat',
  name: 'Gouache Poster',
  family: 'Painterly',
  tagline: 'Matte opaque tone steps with brushy edges and dry-brush scumble at the silhouette',
  concepts: ['four opaque tone steps', 'stroke-noise displaced thresholds', 'bounce-light tint in shadow', 'fresnel dry-brush scumble over underpainting', 'screen-space paper speckle'],
  perf: 'Moderate: one fbm + three value-noise per pixel.',
  background: '#efe1c6',
  floor: { uColor: '#d9c39b', uShadow: '#a9a08f', uLight: '#ead9b4', uBounce: '#d9c39b', uScumble: 0.0, uBrush: 0.5 },
  params: {
    uColor: { type: 'color', value: '#e2603f', label: 'Body colour' },
    uShadow: { type: 'color', value: '#34497d', label: 'Shadow colour' },
    uLight: { type: 'color', value: '#f8cf8e', label: 'Light colour' },
    uBounce: { type: 'color', value: '#b0507a', label: 'Bounce in shadow' },
    uUnder: { type: 'color', value: '#f3e6cb', label: 'Underpainting' },
    uBrush: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.05, label: 'Brushy edges' },
    uBrushScale: { type: 'float', value: 5.0, min: 1, max: 14, step: 0.1, label: 'Brush scale' },
    uScumble: { type: 'float', value: 0.85, min: 0, max: 1, step: 0.01, label: 'Dry-brush scumble' },
    uSpeckle: { type: 'float', value: 0.5, min: 0, max: 1, step: 0.01, label: 'Paper speckle' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uColor;
uniform vec3 uShadow;
uniform vec3 uLight;
uniform vec3 uBounce;
uniform vec3 uUnder;
uniform float uBrush;
uniform float uBrushScale;
uniform float uScumble;
uniform float uSpeckle;

float streak(vec3 p, vec3 d, float freq, float squash) {
  return vnoise((p - d * dot(p, d) * (1.0 - squash)) * freq);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  const vec3 D1 = vec3(0.56, 0.74, 0.37);

  float br = streak(p, D1, uBrushScale * 5.0, 0.12) - 0.5;
  float lo = fbm(p * uBrushScale * 0.45) - 0.47;
  float t = s.ndl * 0.5 + 0.5 + (br * 0.2 + lo * 0.3) * uBrush;
  float w = fwidth(t) * 0.8 + 0.004;

  // four opaque steps
  float s1 = smoothstep(0.33 - w, 0.33 + w, t);
  float s2 = smoothstep(0.55 - w, 0.55 + w, t);
  float s3 = smoothstep(0.83 - w, 0.83 + w, t);
  vec3 col = uShadow;
  // warm bounce on down-facing shadow planes, as its own flat shape
  float bn = -s.N.y + lo * 0.6 * uBrush;
  float bw = fwidth(bn) + 0.004;
  col = mix(col, uBounce, 0.55 * smoothstep(0.3 - bw, 0.3 + bw, bn));
  col = mix(col, mix(uShadow, uColor, 0.6) * 0.95, s1);
  col = mix(col, uColor, s2);
  col = mix(col, uLight, s3);

  // opaque paint is slightly streaky in value
  col *= 1.0 + 0.1 * br + 0.06 * lo;

  // scumble: bristles run dry toward the silhouette and skip, showing the underpainting
  float fres = 1.0 - s.ndv;
  float dry = streak(p, D1, uBrushScale * 16.0, 0.05);
  float g = dry + (fres - 0.78) * 2.2 + lo * 0.5;
  float gw = fwidth(g) + 0.02;
  float gaps = smoothstep(0.55 - gw, 0.55 + gw, g);
  col = mix(col, uUnder * (0.96 + 0.08 * dry), gaps * uScumble);

  // paper: tooth and tiny pale flecks
  vec2 px = screenPx();
  float tooth = vnoise(vec3(px * 0.9, 2.0));
  col *= 1.0 - 0.05 * uSpeckle * (tooth - 0.5) * 2.0;
  float fleck = step(0.985, hash13(vec3(floor(px * 0.75), 5.0)));
  col = mix(col, uUnder, fleck * 0.35 * uSpeckle);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
