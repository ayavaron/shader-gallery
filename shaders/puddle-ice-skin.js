import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'puddle-ice-skin',
  name: 'Puddle Ice Skin',
  family: 'Shenandoah: water & ice',
  tagline: 'A frozen trail puddle: a thin skin of clear and white ice with radiating crystal feathers, trapped air bubbles and dark leaves showing through',
  concepts: ['a frozen-shoreline depth field: crisp white air-gap ice vs clear black ice', 'concentric growth lines and terraces following the shrinking edge', 'straight needle crystals growing along the field gradient from the shore', 'parallax offset to the bed below the clear skin', 'trapped bubbles crowded near the shore', 'glossy fresnel skin, matte white ice, twinkling glints'],
  perf: 'Light-moderate: five value-noise lookups for the shoreline field and its gradient, one leaf cell, a bubble cell.',
  background: '#1a1d21',
  floor: { uScale: 0.6, uWhite: 0.3 },
  params: {
    uScale: { type: 'float', value: 1.0, min: 0.3, max: 3, step: 0.01, label: 'Scale' },
    uDepth: { type: 'float', value: 1.0, min: 0, max: 2.5, step: 0.01, label: 'Bed depth' },
    uWhite: { type: 'float', value: 0.3, min: 0, max: 1, step: 0.01, label: 'White ice' },
    uFeathers: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Needle length' },
    uBubbles: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Bubbles' },
    uBed: { type: 'color', value: '#3a2a1c', label: 'Puddle bed' },
    uSparkle: { type: 'float', value: 1.0, min: 0, max: 2, step: 0.01, label: 'Glints' },
    uOutlineColor: { type: 'color', value: '#0d0f12', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform float uScale;
uniform float uDepth;
uniform float uWhite;
uniform float uFeathers;
uniform float uBubbles;
uniform vec3 uBed;
uniform float uSparkle;
uniform mat4 modelMatrix;

vec3 gN;   // object-space surface normal

vec3 bumpN(vec3 N, float h, float k) {
  vec3 dpx = dFdx(vWorldPos), dpy = dFdy(vWorldPos);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - k * g);
}

// the puddle's depth when it froze: low where it drained first (white air-gap ice), deep in the middle
float depthField(vec3 q, float fine2) { return 0.72 * vnoise(q * 0.42 + 1.0) + 0.28 * fine2; }

void main() {
  NPR s = nprSetup();
  vec3 q = vObjPos * uScale * 2.4 + vec3(0.31, 0.17, 0.47);
  gN = normalize(vObjNormal);
  float fine = 1.0 - smoothstep(0.01, 0.04, length(fwidth(q)));
  mat3 inv = inverse(mat3(modelMatrix));
  vec3 Vo = normalize(inv * s.V);
  vec3 Lo = normalize(inv * s.L);
  float cv = max(dot(Vo, gN), 0.25);
  float depth = 0.10 * uDepth;

  // ---- where the water stood: a shoreline field; white ice outside the line, clear black ice inside ----
  float f2 = vnoise(q * 1.1 + 3.0);
  float P = depthField(q, f2);
  vec3 e = vec3(0.08, 0.0, 0.0);
  vec3 grad = (vec3(depthField(q + e.xyy, f2), depthField(q + e.yxy, f2), depthField(q + e.yyx, f2)) - P) / 0.08;
  grad -= gN * dot(grad, gN);
  vec3 dir = normalize(grad + gN * 1e-4 + vec3(1e-5));             // points from the shore into the deep middle
  float edge0 = 0.47 + (0.3 - uWhite) * 0.5;
  float aa = fwidth(P) * 0.8 + 1e-4;
  float white = 1.0 - smoothstep(edge0 - aa, edge0 + aa, P);
  float dist = P - edge0;                                       // > 0 into the clear ice

  // growth lines: each step of the shrinking shoreline left a crisp line; bands differ in whiteness
  float gl = P * 46.0 + 0.6 * f2;
  float gaa = fwidth(gl) + 1e-4;
  float line = 1.0 - smoothstep(0.0, 0.06 + gaa, abs(fract(gl) - 0.5) - 0.40);
  float band = hash13(vec3(floor(gl), 2.0, 5.0));
  float terrace = hash13(vec3(floor(P * 9.0), 7.0, 1.0));

  // ---- the bed below, seen through the clear ice and offset by its depth ----
  vec3 bq = q - (Vo - gN * dot(Vo, gN)) / cv * depth * 1.3;
  float bn = vnoise(bq * 3.0);
  vec3 bed = uBed * (0.75 + 0.9 * bn);
  // dark sodden leaves lying on the bed
  vec3 lq = bq * 0.6;
  vec3 lc = floor(lq);
  vec3 lr = hash33(lc + 1.1);
  vec3 ld = fract(lq) - 0.5 - (lr - 0.5) * 0.3;
  vec3 lt = normalize(normalize(lr.zxy - 0.5) - gN * dot(normalize(lr.zxy - 0.5), gN) + 1e-4);
  vec2 ll = vec2(dot(ld, lt), dot(ld, cross(gN, lt)));
  float lobe = 1.0 - 0.3 * (1.0 - abs(cos(ll.x / 0.3 * 3.1416 * 2.3)));
  float lw = 0.15 * sqrt(max(1.0 - (ll.x / 0.32) * (ll.x / 0.32), 0.0)) * lobe;
  float leaf = (1.0 - smoothstep(-0.01, 0.0, abs(ll.y) - lw)) * step(0.35, lr.y);
  vec3 leafC = mix(vec3(0.045, 0.032, 0.02), vec3(0.11, 0.065, 0.03), lr.z);
  leafC *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.01, abs(ll.y)));
  bed = mix(bed, leafC, leaf);
  float bedLit = clamp(s.ndl * 0.6 + 0.5, 0.0, 1.0);
  bed *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.06, dist));        // shade under the thick shore ice
  vec3 clearCol = bed * (vec3(0.12, 0.14, 0.16) + bedLit * 0.7 * uLightColor) * vec3(0.80, 0.88, 0.96);

  // ---- needle crystals: long straight needles growing from the shoreline into the clear ice ----
  vec3 perp = cross(gN, dir);
  float nsAcross = dot(q, perp) * 4.5;
  float nid = floor(nsAcross);
  vec3 nr = hash33(vec3(nid, 3.0, 1.7));
  float nlen = (0.04 + 0.22 * nr.x * nr.x) * uFeathers;           // in depth-field units
  float nw = abs(fract(nsAcross) - 0.5 - (nr.y - 0.5) * 0.6);
  float naa = fwidth(nsAcross) + 1e-4;
  float needle = (1.0 - smoothstep(0.035, 0.035 + naa * 1.2, nw)) * step(0.3, nr.z) * step(0.0, dist) * (1.0 - smoothstep(nlen * 0.7, nlen, dist));
  // a second, slanted set of shorter needles branching off at a narrow angle
  vec3 perp2 = normalize(perp + dir * 0.45);
  float ns2 = dot(q, perp2) * 7.0;
  vec3 nr2 = hash33(vec3(floor(ns2), 8.0, 2.3));
  float nw2 = abs(fract(ns2) - 0.5);
  float needle2 = (1.0 - smoothstep(0.03, 0.03 + (fwidth(ns2) + 1e-4) * 1.2, nw2)) * step(0.55, nr2.z) * step(0.0, dist) * (1.0 - smoothstep(0.0, 0.08 * nr2.x * uFeathers, dist));
  float needles = max(needle, needle2 * 0.7) * mix(0.5, 1.0, fine);

  // ---- the skin ----
  float wl = clamp(s.ndl * 0.5 + 0.55, 0.0, 1.0);
  vec3 iceLight = vec3(0.30, 0.34, 0.40) + wl * 0.8 * uLightColor;
  vec3 whiteCol = vec3(0.66, 0.71, 0.76) * mix(0.72, 1.0, terrace) * mix(0.88, 1.05, band) * (0.94 + 0.08 * vnoise(q * 9.0) * fine);
  whiteCol *= 1.0 - 0.25 * line;                                 // the shoreline steps read as fine grey lines
  vec3 skin = mix(clearCol, whiteCol * iceLight, white);
  vec3 needleCol = vec3(0.78, 0.82, 0.86) * iceLight;
  skin = mix(skin, needleCol, needles * (1.0 - white) * 0.85);

  // ---- bubbles trapped in the clear ice, crowded near the shore ----
  vec3 uq = q * 3.6;
  vec3 uc = floor(uq);
  vec3 ur = hash33(uc + 0.9);
  vec3 uo = fract(uq) - 0.5 - (ur - 0.5) * 0.4;
  uo -= gN * dot(uo, gN);
  float brad = 0.10 + 0.22 * ur.x * ur.x;
  float bd = length(uo) / brad;
  float near = 1.0 - smoothstep(0.0, 0.12, dist);
  float isB = step(1.0 - (0.06 + 0.25 * near) * uBubbles, ur.y) * (1.0 - smoothstep(0.92, 1.0, bd)) * (1.0 - white);
  float bRim = smoothstep(0.55, 0.95, bd) * isB;
  skin = mix(skin, skin * 0.8 + 0.03, isB * 0.4);
  skin = mix(skin, vec3(0.80, 0.84, 0.88) * (0.35 + 0.7 * wl), bRim * 0.85);

  // ---- surface: thin glossy skin; the white ice is a step higher and matte-er ----
  vec3 N = bumpN(s.N, white * 1.0 + line * white * 0.2 + needles * 0.3 + (1.0 - bd) * isB * 0.8, 0.004 * mix(0.4, 1.0, fine));
  vec3 H = normalize(s.L + s.V);
  float ndh = max(dot(N, H), 0.0);
  float fres = pow(1.0 - max(dot(N, s.V), 0.0), 5.0);
  vec3 R = reflect(-s.V, N);
  vec3 sky = mix(vec3(0.20, 0.22, 0.25), vec3(0.62, 0.68, 0.76), smoothstep(-0.2, 0.8, R.y));
  vec3 col = skin + (0.03 + 0.6 * fres) * sky * mix(1.0, 0.4, white);
  float up = smoothstep(-0.1, 0.2, s.ndl);
  col += uLightColor * (pow(ndh, 250.0) * 0.8 * mix(1.0, 0.3, white) + pow(ndh, 40.0) * 0.04) * up;
  // light through the skin from behind
  col += (white * 0.5 + needles * 0.4) * vec3(0.7, 0.8, 0.9) * uLightColor * 0.25 * pow(max(dot(-s.L, s.V), 0.0), 3.0);
  // glints on the needles and the white ice
  vec3 gc = floor(q * 60.0);
  float gh = hash13(gc + 0.21);
  float beat = 0.5 + 0.5 * sin(uTime * (1.3 + 2.7 * gh) + gh * 30.0);
  vec3 fN = normalize(N + (hash33(gc + 4.0) - 0.5) * 0.8);
  col += step(0.9, gh) * pow(max(dot(fN, H), 0.0), 70.0) * beat * max(needles, white * 0.6) * fine * uLightColor * 2.2 * uSparkle * up;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
