import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'milk-burst',
  name: 'Milk Burst',
  family: 'Dye in water',
  tagline: 'Food colouring on milk, touched with soap: each wandering soap point clears a white disc and drives the colour outward into rings of thin, feathery, veined streaks; the rest stays milk-white with a few floating ribbons',
  concepts: ['looping soap bursts in polar coordinates round moving points', 'colour bands by radius, feathered into radial streaks and cut by fine veins', 'crowded pigment at the rim of each cleared disc, thinning outward', 'floating colour ribbons pushed aside by the bursts (inverse-mapped advection)', 'pale sunk pigment below the surface (parallax ghost layer) + raised wet rim (analytic bump)', 'soft milk shading: wrapped light, warm shade, wet gloss'],
  perf: 'Moderate: two 8-point burst loops (surface and sunk layer) and 4 value-noise taps per pixel; the streaks are sines of the burst direction.',
  background: '#2b2530',
  floor: { uScale: 0.6, uColour: 0.8 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Depth exaggeration' },
    uSpeed: { type: 'float', value: 1.0, min: 0, max: 4, step: 0.05, label: 'Burst speed' },
    uBurst: { type: 'float', value: 1.0, min: 0.2, max: 1.25, step: 0.01, label: 'Burst size' },
    uColour: { type: 'float', value: 1.0, min: 0, max: 1.5, step: 0.01, label: 'Colour strength' },
    uDyeA: { type: 'color', value: '#e8203c', label: 'Colour 1' },
    uDyeB: { type: 'color', value: '#1f58e8', label: 'Colour 2' },
    uDyeC: { type: 'color', value: '#ffc61a', label: 'Colour 3' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
    uOutlineColor: { type: 'color', value: '#3a2a35', label: 'Outline' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uSpeed;
uniform float uBurst;
uniform float uColour;
const vec3 uMilk = vec3(0.92, 0.88, 0.79);   // whole milk, slightly warm
uniform vec3 uDyeA;
uniform vec3 uDyeB;
uniform vec3 uDyeC;
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it

float gT;
vec3 gN;    // surface normal: the bursts spread in the surface, not through the solid
// how the normal turns per unit step along the surface (from screen derivatives), so each burst
// can estimate the normal at its own centre and keep its streaks radial on curved forms
vec3 gNx, gNy, gUa, gUb;

// the three food colours in turn, blending where they meet
vec3 palette(float u) {
  float k = fract(u / 3.0) * 3.0;
  vec3 c = mix(uDyeA, uDyeB, smoothstep(0.75, 1.25, k));
  c = mix(c, uDyeC, smoothstep(1.75, 2.25, k));
  return mix(c, uDyeA, smoothstep(2.75, 3.0, k));
}

struct Burst {
  vec3 dir;      // direction from the ruling soap point
  float r;       // distance from it
  float rc;      // radius of its cleared disc
  float seed;
  float rule;    // 0 where two bursts meet .. 1 well inside one
  float life;    // fades in at the touch of soap, out as the colour disperses
  vec3 disp;     // how far the surface film has been pushed here
  vec4 ridge;    // gradient (xyz) and height (w) of the wet rim
};

// Soap points sit one per cell, wander, and burst on a looping clock: the cleared disc grows
// fast and slows, then the colour disperses and the point starts again.
Burst B;    // the burst ruling the point last asked about
void burstAt(vec3 x) {
  B.dir = vec3(0.0, 1.0, 0.0); B.r = 1.0; B.rc = 0.0; B.seed = 0.0; B.life = 0.0;
  B.disp = vec3(0.0); B.ridge = vec4(0.0);
  vec3 b = floor(x - 0.5), f = x - b;
  float w1 = 0.0, w2 = 0.0;
  for (int k = 0; k < 2; k++)
  for (int j = 0; j < 2; j++)
  for (int i = 0; i < 2; i++) {
    vec3 c = vec3(float(i), float(j), float(k));
    vec3 h = hash33(b + c + 3.0);
    float ph = fract(gT * 0.085 + h.x);
    vec3 ctr = c + 0.5 + 0.22 * sin(gT * 0.21 * (0.5 + h.zxy) + h * 6.283);
    vec3 d = f - ctr;
    float off = dot(d, gN);                 // how far the point sits above or below the surface
    d -= gN * off;
    float r = length(d);
    vec3 dir = d / max(r, 1e-4);
    // only points lying near the surface touch it
    float life = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.72, 1.0, ph)) * (1.0 - smoothstep(0.28, 0.5, abs(off)));
    float rc = 0.30 * uBurst * sqrt(ph) * (1.0 + 0.10 * sin(dir.x * 7.0 + h.y * 6.0) * sin(dir.y * 6.0 + dir.z * 5.0 + h.z * 5.0));
    // how strongly this burst holds this spot: its ring reaches about 2.6 disc radii
    float w = life * (1.0 - smoothstep(1.2 * rc, 2.6 * rc + 0.02, r));
    if (w > w1) {
      w2 = w1; w1 = w; B.r = r; B.rc = rc; B.seed = h.y; B.life = life;
      // direction measured round the normal at the burst's centre, not at this pixel
      vec3 dN = gNx * dot(gUa, d) + gNy * dot(gUb, d);
      vec3 Nc = normalize(gN - dN * min(1.0, 0.9 / max(length(dN), 1e-4)));
      vec3 d3 = d + gN * off;
      B.dir = normalize(d3 - Nc * dot(d3, Nc) + 1e-5);
    }
    else if (w > w2) w2 = w;
    B.disp -= dir * life * rc * 1.6 * exp(-1.4 * r * r / (rc * rc + 1e-4));
    float bump = life * exp(-(r - rc) * (r - rc) / 0.0016);
    B.ridge += vec4(dir * bump * (-2.0 * (r - rc) / 0.0016), bump);
  }
  B.rule = smoothstep(0.0, 0.35, w1 - w2);
}

// colour lying on the milk at x: rgb = pigment colour, a = how much. detail 1 = the crisp
// surface film, lower = the soft sunk layer
vec4 film(vec3 x, float detail) {
  // the burst ring: crowded at the rim of the cleared disc, feathering out to nothing
  float u = (B.r - B.rc) / (1.6 * B.rc + 0.02);                 // 0 at the rim .. 1 at the ring's outer edge
  // patterns that depend only on the direction from the soap point are radial streaks;
  // each burst gets its own three axes to measure the direction against
  float s0 = B.seed * 6.283;
  float d1 = dot(B.dir, normalize(sin(vec3(1.0, 2.3, 3.7) * (s0 + 1.0))));
  float d2 = dot(B.dir, normalize(sin(vec3(2.9, 1.3, 4.1) * (s0 + 2.0))));
  float d3 = dot(B.dir, normalize(cos(vec3(1.7, 3.1, 2.2) * (s0 + 3.0))));
  float ang = 0.5 + 0.5 * sin(d1 * 2.6 + s0);                     // slow change round the ring
  float st = 0.5 + 0.22 * sin(d2 * 9.0 + s0 * 3.0)      // radial streaks, three widths
                 + 0.16 * sin(d3 * 17.0 + d1 * 5.0 + s0 * 5.0)
                 + 0.10 * sin(d1 * 31.0 + d2 * 13.0);
  float fw = fwidth(st) * 3.0;
  float reach = 0.6 + 0.5 * ang + 0.7 * smoothstep(0.45, 0.8, st);        // streaks fling the colour further                                 // some directions fling the colour further
  float body = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.25 * reach, reach, u));
  // feathers: solid near the rim, splitting into thin streaks further out
  float feather = smoothstep(0.22 + 0.45 * u / reach - fw, 0.40 + 0.45 * u / reach + fw, st + 0.25 * (1.0 - u));
  // veins: hair-thin milk lines running out through the colour
  float vp = st * 4.0 + ang * 3.0;
  float vw = fwidth(vp);
  float vein = mix(smoothstep(0.0, 0.07 + vw, abs(fract(vp) - 0.5)), 0.85, smoothstep(0.25, 0.6, vw));
  float ring = body * mix(0.8, 1.25 * feather * (0.2 + 0.8 * vein), detail) * B.rule * B.life;
  vec3 ringCol = palette(u * 2.2 / reach + ang * 1.5 + B.seed * 3.0 + 0.8 * (st - 0.5));

  // floating ribbons of colour, carried along by the push of the bursts
  vec3 y = x + B.disp;
  float n1 = vnoise(y * 2.2 + 3.1);
  float n2 = vnoise(y.zxy * 1.2 + 5.7);
  float e = 0.012 + 0.03 * (1.0 - detail) + fwidth(n1);
  float ribbon = (1.0 - smoothstep(0.035, 0.035 + 2.0 * e, abs(n1 - 0.5))) * smoothstep(0.52, 0.66, n2);
  ribbon *= 1.0 - smoothstep(B.rc * 1.05, B.rc * 0.8, B.r) * B.life;       // swept off the cleared disc
  vec3 ribCol = palette(n2 * 9.0 + n1 * 2.0);

  float a = max(ring, 0.8 * ribbon);
  return vec4(mix(ribCol, ringCol, clamp(ring / max(a, 1e-3), 0.0, 1.0)), a);
}

void main() {
  vec3 Ng = normalize(vWorldNormal);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 H = normalize(L + V);
  float ndv = max(dot(Ng, V), 0.0);
  gT = uTime * uSpeed;
  gN = Ng;

  vec3 p = (vWorldPos - modelMatrix[3].xyz) * uScale * 0.9 + vec3(0.6, 0.2, 0.8);
  vec3 sv = -V / max(ndv, 0.3);
  {
    vec3 a = dFdx(p), b = dFdy(p);
    float aa = dot(a, a), ab = dot(a, b), bb = dot(b, b);
    float det = max(aa * bb - ab * ab, 1e-12);
    gUa = (bb * a - ab * b) / det;
    gUb = (aa * b - ab * a) / det;
    gNx = dFdx(Ng);
    gNy = dFdy(Ng);
  }

  burstAt(p);
  vec4 top = film(p, 1.0);
  vec4 ridge = B.ridge;
  // pigment that has sunk into the milk: paler, softer, and lagging behind in parallax
  vec3 p2 = p + sv * 0.07 * uDepth;
  burstAt(p2);
  vec4 sunk = film(p2, 0.0);

  // the rim of each cleared disc stands up as a wet ridge
  vec3 gr = ridge.xyz - Ng * dot(ridge.xyz, Ng);
  vec3 N = normalize(Ng - gr * 0.012 * uDepth);

  // milk: light soaks in, so the terminator is soft and the shade is warm
  float wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
  vec3 lit = mix(vec3(0.60, 0.50, 0.46), vec3(1.0), wrap) * (0.80 + 0.20 * uLightColor);
  vec3 col = uMilk * lit * 0.97;
  col *= mix(vec3(1.0), mix(vec3(1.0), sunk.rgb, 0.75), clamp(sunk.a * 0.5 * uColour, 0.0, 1.0));
  col *= mix(vec3(1.0), top.rgb, clamp(top.a * uColour, 0.0, 1.0));

  float form = smoothstep(-0.1, 0.2, dot(Ng, L));
  col += (0.30 * pow(max(dot(N, H), 0.0), 70.0) + 0.05 * pow(max(dot(N, H), 0.0), 9.0)) * form * uLightColor;
  col += 0.05 * pow(1.0 - ndv, 3.0);

  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
}
`,
};
