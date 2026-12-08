import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'fauve-colour',
  name: 'Fauve Colour',
  family: 'Painterly',
  tagline: 'A few big flat planes of arbitrary colour: green shadow, vermilion light, violet turn-away, held by a dark contour',
  concepts: ['light and form cut into four flat colour planes', 'arbitrary hue per plane instead of light and dark', 'fresnel turn-away plane on the shadow side', 'complementary stripe along the terminator', 'broad loose brushwork with canvas slivers at plane edges', 'dark brushed contour + hull outline'],
  perf: 'Moderate: one fbm + three value-noise per pixel.',
  background: '#efe6d0',
  floor: { uHot: '#e3c3a2', uSun: '#eee0b6', uPink: '#ecd5c4', uCool: '#b9cfb4', uDeep: '#aeb2cf', uGap: 0.3, uStrokes: 1.6 },
  params: {
    uDeep: { type: 'color', value: '#4a2fb0', label: 'Turn-away (violet)' },
    uCool: { type: 'color', value: '#12976a', label: 'Shadow (viridian)' },
    uHot: { type: 'color', value: '#f04a26', label: 'Half-light (vermilion)' },
    uPink: { type: 'color', value: '#ff9a8a', label: 'Light (rose)' },
    uSun: { type: 'color', value: '#ffd640', label: 'Highlight (yellow)' },
    uCanvas: { type: 'color', value: '#efe6d0', label: 'Canvas' },
    uStrokes: { type: 'float', value: 4.5, min: 1, max: 14, step: 0.1, label: 'Brush scale' },
    uGap: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Canvas slivers' },
    uOutlineColor: { type: 'color', value: '#1b1f5e', label: 'Contour' },
    uOutlineWidth: { type: 'float', value: 3.2, min: 0, max: 8, step: 0.1, label: 'Contour (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uCool;
uniform vec3 uHot;
uniform vec3 uPink;
uniform vec3 uSun;
uniform vec3 uCanvas;
uniform float uStrokes;
uniform float uGap;

float streak(vec3 p, vec3 d, float freq, float squash) {
  return vnoise((p - d * dot(p, d) * (1.0 - squash)) * freq);
}

// one plane boundary: returns the plane mask and adds a canvas sliver where the two colours do not quite meet
float plane(float x, float thr, float rag, inout float sliver) {
  float w = fwidth(x) + 0.004;
  float d = x - thr;
  float gapW = 0.02 * uGap * (0.4 + 1.6 * rag);
  sliver = max(sliver, (1.0 - smoothstep(gapW - w, gapW + w, abs(d))) * step(0.3, rag) * step(0.001, uGap));
  return smoothstep(-w, w, d);
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  const vec3 D1 = vec3(0.58, 0.72, 0.38);

  // broad, loose brush: long wide strokes that push the plane edges about and vary the paint
  float broad = streak(p, D1, uStrokes, 0.22);
  float fine = streak(p + 3.0, D1, uStrokes * 5.0, 0.08);
  float drift = fbm(p * 0.9 + 2.0) - 0.47;
  float rag = vnoise(p * uStrokes * 1.3 + 7.0);

  // the light, simplified hard: three thresholds make four planes
  float t = s.ndl * 0.5 + 0.5 + drift * 0.16 + (broad - 0.5) * 0.1;
  float sliver = 0.0;
  float mHot = plane(t, 0.44, rag, sliver);
  float mPink = plane(t, 0.7, rag, sliver);
  float mSun = plane(t + pow(s.ndh, 8.0) * 0.12, 0.93, rag, sliver);
  vec3 col = uCool;
  col = mix(col, uHot, mHot);
  col = mix(col, uPink, mPink);
  col = mix(col, uSun, mSun);

  // the turn-away takes its own colour, on the shadow side only
  float fres = 1.0 - s.ndv;
  float turn = fres + drift * 0.3 + (broad - 0.5) * 0.12 - mHot * 0.5;
  float mDeep = plane(turn, 0.5, rag, sliver);
  col = mix(col, uDeep, mDeep);

  // a stripe of the complement laid along the terminator, where warm meets cool
  float stripe = (1.0 - smoothstep(0.012, 0.03, abs(t - 0.47))) * (1.0 - mDeep) * smoothstep(0.35, 0.6, rag);
  col = mix(col, mix(uCool, uSun, 0.35), stripe * 0.8);

  // flat paint is not dead flat: stroke by stroke it is fuller or thinner
  col *= 0.9 + 0.2 * broad;
  col = mix(col, uCanvas, 0.16 * smoothstep(0.55, 0.9, fine) * smoothstep(0.5, 0.2, broad));
  col = mix(col, uCanvas * (0.96 + 0.06 * fine), sliver * 0.9);

  // the contour is brushed, not ruled: a dark line inside the silhouette that swells and thins
  float cf = fres - (broad - 0.5) * 0.14 - drift * 0.2;
  float cw = fwidth(cf) + 0.004;
  float contour = smoothstep(0.86 - cw, 0.86 + cw, cf);
  col = mix(col, uDeep * 0.28, contour * 0.92);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
