import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'licking-flames',
  name: 'Licking Flames',
  family: 'Fire',
  tagline: 'Tongues of flame crawl up and over a charred form, three sheets deep: white-yellow cores, orange bodies, tips that tear loose and soot-red edges',
  concepts: ['three parallax flame sheets under the surface (depth by view-ray offset)', 'rising stretched noise with tearing tips', 'blackbody ramp from soot red to pale yellow', 'tongues thin out with world height and on upward faces', 'charred, ember-veined body lit by its own fire', 'thick fire at the silhouette'],
  perf: 'Moderate: 10 value-noise taps per pixel (3 per flame sheet, 1 for the char).',
  background: '#070403',
  floor: { uScale: 0.6, uHeat: 0.62, uCover: 0.3 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Flame speed' },
    uHeat: { type: 'float', value: 1.0, min: 0.2, max: 1.5, step: 0.01, label: 'Heat' },
    uCover: { type: 'float', value: 0.6, min: 0, max: 1, step: 0.01, label: 'Flame cover' },
    uStretch: { type: 'float', value: 1.0, min: 0.4, max: 2.5, step: 0.01, label: 'Tongue length' },
    uChar: { type: 'color', value: '#120b08', label: 'Charred body' },
    uOutlineColor: { type: 'color', value: '#050201', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uHeat;
uniform float uCover;
uniform float uStretch;
uniform vec3 uChar;
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

// black -> deep red -> orange -> yellow -> warm white; never reaches flat white
vec3 blackbody(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = vec3(smoothstep(0.0, 0.42, t), smoothstep(0.22, 0.85, t), smoothstep(0.62, 1.15, t));
  return c * c * vec3(1.0, 0.92, 0.75);
}

// one sheet of flame: 0 none .. 1 the hot core. thin raises the threshold (fewer, narrower tongues)
float flameSheet(vec3 q, float t, float thin, float seed) {
  float ys = 1.0 / uStretch;
  // tongues lean and sway as they climb
  q.xz += 0.16 * sin(q.y * 1.7 + t * 2.3 + vec2(0.0, 1.9) + seed) + 0.07 * sin(q.y * 4.1 - t * 4.0 + vec2(2.3, 0.4) + seed);
  // where the tongues stand: columns that hardly change with height, drifting slowly
  float column = vnoise(vec3(q.x * 2.3, q.y * 0.10 * ys - t * 0.22, q.z * 2.3) + seed);
  float lick = vnoise(vec3(q.x * 3.4, q.y * 0.62 * ys - t * 1.7, q.z * 3.4) + seed * 1.7);        // quick licks running up them
  float tear = vnoise(vec3(q.x * 7.0, q.y * 2.0 * ys - t * 3.4, q.z * 7.0) + seed * 2.3);         // tips torn apart
  float f = 0.66 * column + 0.40 * lick - thin;
  f -= (0.30 * tear - 0.06) * (1.0 - smoothstep(0.0, 0.30, f));    // only the thin parts tear
  return smoothstep(0.0, 0.34, f);
}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  float ndv = max(dot(Ng, V), 0.0);
  float t = uTime * uSpeed;

  // the object's own space, kept upright so the flames rise in world space
  vec3 pw = vWorldPos - modelMatrix[3].xyz;
  vec3 p = pw * uScale * 2.6 + vec3(1.3, 0.0, 4.2);
  vec3 sv = -V / max(ndv, 0.3);

  // fire is thick low down and under overhangs, and breaks into tips higher up and on top
  float thin = 0.62 - 0.30 * uCover + 0.20 * clamp(pw.y * 1.1, -1.0, 1.0) + 0.04 * Ng.y;

  float D = 0.30 * uDepth;
  float aBack = flameSheet(p + sv * D, t * 0.85, thin - 0.05, 0.0);
  float aMid = flameSheet(p + sv * D * 0.5 + 7.3, t, thin, 5.0);
  float aFront = flameSheet(p + sv * D * 0.08 + 13.9, t * 1.2, thin + 0.05, 11.0);

  // the body under the fire: char with ember veins that brighten where flames sit on it
  vec3 pc = p + sv * D * 1.15;
  float ch = vnoise(pc * 5.0);
  float fireOn = max(aBack, max(aMid, aFront));
  float vein = smoothstep(0.10, 0.0, abs(ch - 0.5)) * (0.25 + 0.55 * aBack);
  vec3 col = uChar * (0.5 + ch) * (0.25 + 0.6 * max(dot(Ng, L), 0.0) * uLightColor);
  col += blackbody(0.42 * vein * uHeat) * 0.8;
  // firelight on the char
  col += uChar * vec3(1.0, 0.32, 0.06) * 3.0 * (0.3 + fireOn);

  // sheets add up: where they overlap the fire is deeper and hotter
  float heat = 0.50 * aBack + 0.42 * aMid + 0.36 * aFront;
  heat += 0.22 * fireOn * pow(1.0 - ndv, 2.0);          // looking along the surface crosses more flame
  heat *= uHeat;
  float cover = 1.0 - (1.0 - aBack) * (1.0 - aMid) * (1.0 - aFront);
  vec3 fire = blackbody(0.16 + 0.84 * heat);
  col = mix(col, fire, smoothstep(0.0, 0.55, cover));

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
