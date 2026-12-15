import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'mj-rim-haze',
  name: 'Epic Rim Haze',
  family: 'Early Midjourney',
  tagline: 'Overdone "epic" lighting: near-black teal forms with a blown orange rim that glows past the silhouette, god-ray shafts fanning from the light, thick haze swallowing the far side of the scene, all banded and blocky like an over-compressed upload',
  concepts: ['orange key / teal shadow split with a clipped, blown highlight', 'fresnel rim with per-channel widths, boosted when the light is behind', 'glow hull: the outline pair used as light spilling past the silhouette', 'god rays as noise of the direction from the light', 'distance haze and ground mist that turn orange toward the light', 'gamma-space banding, per-block level offsets and mosquito noise in the gradients'],
  perf: 'Moderate: one fbm + about five value-noise and one hash per pixel.',
  background: '#a9c6bf',
  floor: { uBody: '#123a42', uRimPower: 0.0, uFog: 0.75 },
  params: {
    uBody: { type: 'color', value: '#04161c', label: 'Body (shadow teal)' },
    uWarm: { type: 'color', value: '#ff8a2a', label: 'Light orange' },
    uHaze: { type: 'color', value: '#a9c6bf', label: 'Haze teal' },
    uRimWidth: { type: 'float', value: 0.45, min: 0.1, max: 1, step: 0.01, label: 'Rim width' },
    uRimPower: { type: 'float', value: 1.6, min: 0, max: 4, step: 0.05, label: 'Rim power' },
    uRays: { type: 'float', value: 0.85, min: 0, max: 1.5, step: 0.05, label: 'God rays' },
    uFog: { type: 'float', value: 0.55, min: 0, max: 1.5, step: 0.05, label: 'Ground mist' },
    uDepth: { type: 'float', value: 0.95, min: 0, max: 1, step: 0.01, label: 'Distance haze' },
    uCrush: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.05, label: 'Banding / blocks' },
    uOutlineColor: { type: 'color', value: '#ffd9a6', label: 'Glow past the edge' },
    uOutlineWidth: { type: 'float', value: 2.2, min: 0, max: 5, step: 0.1, label: 'Glow (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uBody;
uniform vec3 uWarm;
uniform vec3 uHaze;
uniform float uRimWidth;
uniform float uRimPower;
uniform float uRays;
uniform float uFog;
uniform float uDepth;
uniform float uCrush;

void main() {
  NPR s = nprSetup();
  vec2 px = screenPx();

  // god rays: shafts are a function of the direction from the light only, so they fan out from it
  vec3 dl = normalize(vWorldPos - uLightPos);
  vec2 fan = normalize(dl.xz + 1e-4);
  float shaft = vnoise(vec3(fan * 5.0, 0.37 + uTime * 0.05)) * 0.6 + vnoise(vec3(fan * 13.0, 3.3 - uTime * 0.08)) * 0.4;
  float ray = mix(1.0, smoothstep(0.4, 0.56, shaft), min(uRays, 1.0));

  // how much we are looking into the light, and how far behind the surface the light sits
  vec3 ld = normalize(uLightPos - cameraPosition);
  float gd = max(dot(-s.V, ld), 0.0);
  float back = smoothstep(-0.3, 0.7, dot(s.L, -s.V));

  // body: teal-black in the shade, a hard orange key that clips to white
  // the key is a hot pool: it falls off fast and only catches what faces it squarely
  float dL = length(uLightPos - vWorldPos);
  float atten = 1.0 / (1.0 + dL * dL * 0.035);
  float key = smoothstep(0.35, 0.8, s.ndl) * ray * atten * 1.6;
  key = clamp(key, 0.0, 1.0);
  vec3 col = uBody * (0.55 + 0.9 * smoothstep(-1.0, 0.3, s.ndl)) + uHaze * uBody * 1.5 * (0.5 + 0.5 * s.N.y);
  vec3 lit = uWarm * (0.55 + 0.75 * s.ndl) + vec3(1.0, 0.9, 0.75) * (pow(s.ndh, 18.0) * 0.9 + pow(max(s.ndl, 0.0), 4.0) * 0.35);
  col = mix(col, lit * uLightColor, key);

  // rim: red reaches furthest in, blue least; it blows out when the light is behind
  float fres = 1.0 - s.ndv;
  float w = uRimWidth;
  vec3 fringe = vec3(smoothstep(1.0 - w * 1.25, 1.0, fres),
                     smoothstep(1.0 - w, 1.0, fres),
                     smoothstep(1.0 - w * 0.62, 1.0, fres));
  float rimAmt = uRimPower * (0.3 + 1.7 * back) * (0.93 + 0.07 * sin(uTime * 0.6));
  col += uWarm * fringe * fringe * fringe * rimAmt;
  col += vec3(1.0, 0.95, 0.85) * pow(fres, 5.0) * rimAmt * 0.7;

  // haze: teal by default, orange and thicker toward the light
  float toward = pow(gd, 10.0);
  vec3 hazeCol = mix(uHaze, mix(uWarm, vec3(1.0, 0.93, 0.8), 0.55) * 1.15, toward * 0.85);
  float dist = length(cameraPosition - vWorldPos);
  float far = smoothstep(8.0, 15.5, dist) * uDepth;
  float drift = fbm(vWorldPos * vec3(0.7, 1.5, 0.7) + vec3(uTime * 0.05, 0.37, uTime * 0.03) + 7.0);
  float mist = uFog * exp(-max(vWorldPos.y, 0.0) * 2.6) * (0.05 + 1.0 * smoothstep(0.32, 0.66, drift));
  // shafts light the mist they pass through
  vec3 mistCol = hazeCol * (0.3 + 0.8 * ray) + uWarm * ray * uRays * 0.35 * atten;
  col = mix(col, mistCol, clamp(mist, 0.0, 0.92));
  col = mix(col, hazeCol, clamp(far, 0.0, 1.0));
  // the far haze must end on the backdrop colour, so the orange only shows nearer in
  col = mix(col, uHaze, smoothstep(13.0, 17.5, dist) * uDepth);

  // lens glare straight into the light
  col += mix(uWarm, vec3(1.0), 0.5) * (pow(gd, 40.0) * 0.7 + pow(gd, 12.0) * 0.08) * (1.0 - far) * (0.12 + 0.88 * clamp(mist + far, 0.0, 1.0));

  // an over-compressed upload: gradients step in bands, blocks sit a little off, edges buzz
  float crush = clamp(uCrush, 0.0, 1.5);
  float blockPx = max(6.0, floor(uResolution.y / uDpr / 64.0));
  vec2 bq = px / blockPx;
  vec3 bk = hash33(vec3(floor(bq), 7.0));
  vec2 bf = fract(bq);
  float basis = cos(3.14159 * bf.x * (1.0 + floor(bk.x * 4.0))) * cos(3.14159 * bf.y * (1.0 + floor(bk.y * 4.0)));
  float edgy = fringe.g * min(rimAmt, 1.5) + abs(key - 0.5) * 0.0;
  vec3 cg = sqrt(max(col, 0.0));
  cg += ((bk.z - 0.5) * 0.045 + basis * (0.008 + 0.07 * edgy)) * crush;
  float lv = mix(64.0, 11.0, min(crush, 1.0));
  // chroma is quantised more coarsely than luma, so the bands change hue as well as level
  vec3 lvv = vec3(lv, lv * 1.25, lv * 0.7);
  cg = mix(cg, floor(cg * lvv + 0.5) / lvv, min(crush * 1.2, 1.0));
  col = cg * cg;

  col *= 1.0 + 0.07 * (vnoise(vec3(px * 0.9, uTime * 1.1)) - 0.5);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
