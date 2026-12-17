import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'corrugated-tin',
  name: 'Corrugated Tin',
  family: 'Island Outpost',
  tagline: 'Hut roofing seen from across the clearing: sun-faded red sheets lapped one over the next, peeling to bright zinc, rust running from every row of nails, long streaks of sun along the ribs',
  concepts: ['analytic corrugation normal with distance fade', 'anisotropic ridge highlights (Kajiya-Kay along the ribs)', 'layered paint / zinc / rust masks', 'per-sheet value blocks and lap shadows', 'derivative facet flattening', 'warm-key / teal-shade daylight'],
  perf: 'Light: one fbm and five value-noise per pixel.',
  background: '#cfe5ea',
  floor: { uPaint: '#8f5646', uPitch: 3.0, uDepth: 0.35, uPeel: 0.25, uRustAmt: 0.35, uRun: 0 },
  params: {
    uPaint: { type: 'color', value: '#8e4a3d', label: 'Paint' },
    uRust: { type: 'color', value: '#8c4519', label: 'Rust' },
    uRun: { type: 'float', value: 0, min: 0, max: 1, step: 1, label: 'Ribs run along (0 Y, 1 Z)' },
    uPitch: { type: 'float', value: 7.0, min: 2, max: 20, step: 0.1, label: 'Ribs per unit' },
    uDepth: { type: 'float', value: 0.6, min: 0, max: 1.2, step: 0.01, label: 'Rib depth' },
    uPeel: { type: 'float', value: 0.45, min: 0, max: 1, step: 0.01, label: 'Paint loss' },
    uRustAmt: { type: 'float', value: 0.65, min: 0, max: 1, step: 0.01, label: 'Rust bleed' },
    uFacet: { type: 'float', value: 0.7, min: 0, max: 1, step: 0.01, label: 'Facet flattening' },
    uOutlineColor: { type: 'color', value: '#3a2a24', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform mat4 modelMatrix;   // three.js fills this in; other hosts must supply it
uniform vec3 uPaint;
uniform vec3 uRust;
uniform float uRun;
uniform float uPitch;
uniform float uDepth;
uniform float uPeel;
uniform float uRustAmt;
uniform float uFacet;

// blend the shading normal toward the true face normal, so low-poly meshes read faceted
vec3 ioFlatN(vec3 N) {
  vec3 fn = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  float l2 = dot(fn, fn);
  if (l2 < 1e-24) return N;
  fn *= inversesqrt(l2);
  if (dot(fn, N) < 0.0) fn = -fn;
  return normalize(mix(N, fn, uFacet));
}

void main() {
  NPR s = nprSetup();
  mat3 M = mat3(modelMatrix);
  vec3 N0 = ioFlatN(s.N);

  // ribs run along aV; the sheet is corrugated across aU (whichever axis the face lies along)
  vec3 on = abs(normalize(vObjNormal));
  vec3 aV = uRun < 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec3 c2 = uRun < 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 aU = on.x < dot(on, c2) ? vec3(1.0, 0.0, 0.0) : c2;
  float ph = dot(vObjPos, aU) * uPitch;      // in ribs
  float v = dot(vObjPos, aV);                 // object units along the ribs

  float fw = fwidth(ph);
  float ribAA = 1.0 - smoothstep(0.25, 0.6, fw);
  float crest = cos(6.2832 * ph);
  float slope = -sin(6.2832 * ph);

  // sheets: 8 ribs wide, ~2.2 units long, each lapped over its neighbour
  float sc = ph / 8.0;
  float sid = floor(sc);
  float lu = fract(sc) * 8.0;                 // ribs from this sheet's lapped edge
  float vl = v / 2.2 + 0.37;
  float vid = floor(vl);
  float lv = fract(vl) * 2.2;                 // units up from the sheet's lower edge
  vec3 sh = hash33(vec3(sid, vid, 3.7));

  // paint: sun-faded per sheet, palest on the crests and upward faces
  vec3 paint = uPaint * mix(0.72, 1.15, sh.x);
  float fade = 0.25 + 0.35 * sh.y + 0.2 * crest * ribAA + 0.25 * max(N0.y, 0.0);
  paint = mix(paint, vec3(luma(paint)) * vec3(1.9, 1.55, 1.25), clamp(fade, 0.0, 1.0) * 0.3);

  // paint loss: big blotches, worse on crests and along the laps
  float pn = fbm(vObjPos * 1.9 + sh * 5.0);
  pn += 0.06 * crest * ribAA + 0.12 * (1.0 - smoothstep(0.0, 1.2, lu)) + 0.1 * (1.0 - smoothstep(0.0, 0.35, lv));
  float th = 0.72 - uPeel * 0.38;
  float paa = clamp(fwidth(pn), 0.004, 0.03);
  float bare = smoothstep(th - paa, th + paa, pn);
  float lip = smoothstep(th - 0.05, th - paa, pn) * (1.0 - bare);           // lifted flake edge
  float ring = (1.0 - smoothstep(th + paa, th + 0.05, pn)) * bare;                   // shadow under it

  vec3 zinc = vec3(0.27, 0.31, 0.33) * mix(0.8, 1.1, vnoise(vObjPos * 3.3 + 11.0));

  // rust: streaks from the nails, a bleed along each sheet's lower edge, blooms on old bare zinc
  float nu = ph * 0.5;
  float dxr = (nu - floor(nu + 0.5)) * 2.0 / uPitch;   // object units from the nailed crest
  float vr = v / 0.75 + 0.5;
  float row = floor(vr);
  float dvn = (fract(vr) - 0.5) * 0.75;                  // + above the nail
  vec3 nh = hash33(vec3(floor(nu + 0.5), row, sid + 9.1));
  float sdown = -dvn;
  float slen = 0.37 * (0.6 + 0.4 * nh.x) * step(0.45, nh.y) * smoothstep(0.0, 0.6, uRustAmt);
  float wid = (0.03 + sdown * 0.28) * (0.5 + 0.5 * uRustAmt);
  float streak = step(0.0, sdown) * (1.0 - smoothstep(slen * 0.4, slen, sdown));
  streak *= 1.0 - smoothstep(wid * 0.6, wid, abs(dxr + 0.01 * sin(sdown * 23.0 + nh.y * 6.0)));
  streak *= 0.8 + 0.2 * vnoise(vec3(dxr * 40.0, sdown * 7.0, nh.z * 20.0));
  float halo = (1.0 - smoothstep(0.02, 0.06, length(vec2(dxr, dvn)))) * uRustAmt;
  float edgeR = (1.0 - smoothstep(0.0, 0.3 + 0.35 * sh.z, lv + 0.15 * vnoise(vec3(ph * 0.7, 0.0, sid)))) * smoothstep(0.3, 0.55, vnoise(vec3(ph * 0.9, v * 4.0, sid)));
  float bloom = bare * smoothstep(0.3, 0.5, vnoise(vObjPos * 2.6 + 4.0) + 0.25 * sh.z) * 0.9;
  float rust = clamp(max(max(streak, halo), max(edgeR, bloom) * uRustAmt), 0.0, 1.0);
  rust *= 1.0 - 0.6 * smoothstep(0.3, 0.6, fw) * (1.0 - bloom);              // thin runs vanish far away
  vec3 rustC = mix(uRust * vec3(0.3, 0.27, 0.27), uRust * 0.8, vnoise(vObjPos * 5.0 + 2.0) * 0.7);
  rustC = mix(rustC, uRust * 1.3, bloom * (1.0 - streak) * 0.6);   // fresh orange on the open blooms

  float nail = 1.0 - smoothstep(0.009, 0.014, length(vec2(dxr, dvn)));
  nail *= 1.0 - smoothstep(0.25, 0.5, fw);

  vec3 alb = mix(paint, paint * 1.18 + 0.03, lip);
  alb = mix(alb, zinc * (1.0 - 0.45 * ring), bare);
  alb = mix(alb, rustC, rust);
  alb = mix(alb, vec3(0.16, 0.15, 0.14), nail);

  // lap shadows: under the overlapping sheet edge (across) and below each upper sheet (along)
  float lapU = 1.0 - smoothstep(0.0, 0.45, lu);
  float lapLine = 1.0 - smoothstep(0.0, max(fw, 0.02) * 1.5, lu);
  float lapV = 1.0 - smoothstep(0.0, 0.07, 2.2 - lv);
  float occ = (1.0 - 0.35 * lapU - 0.5 * lapLine) * (1.0 - 0.45 * lapV);
  occ *= mix(1.0, 0.78 + 0.22 * (0.5 + 0.5 * crest), ribAA);

  // corrugation as an analytic normal tilt, faded out before it can alias
  vec3 G = normalize(M * aU) * slope * uDepth * ribAA;
  G -= N0 * dot(N0, G);
  vec3 Nb = normalize(N0 - G);

  float ndl = dot(Nb, s.L);
  vec3 sun = uLightColor * vec3(1.0, 0.86, 0.68) * 1.3;
  float key = smoothstep(-0.02, 0.4, ndl) * 0.45 + max(ndl, 0.0) * 0.6;
  vec3 sky = mix(vec3(0.12, 0.22, 0.24), vec3(0.30, 0.44, 0.48), 0.5 + 0.5 * Nb.y);
  vec3 bounce = vec3(0.20, 0.15, 0.10) * (0.5 - 0.5 * Nb.y);
  vec3 col = alb * ((sky + bounce) * occ + sun * key * mix(1.0, occ, 0.5));

  // ribs pull the highlight into long streaks: Kajiya-Kay along the rib direction
  vec3 T = normalize(M * aV);
  T = normalize(T - Nb * dot(Nb, T) + 1e-5);
  float tH = dot(T, s.H);
  float aniso = pow(sqrt(max(1.0 - tH * tH, 0.0)), 70.0) * pow(max(dot(Nb, s.H), 0.0), 3.0);
  float specK = mix(mix(0.22, 1.1, bare), 0.0, rust) * (1.0 - nail * 0.5);
  col += sun * aniso * specK * smoothstep(0.0, 0.2, ndl) * occ;
  // zinc picks up the pale sky at grazing angles
  col += bare * (1.0 - rust) * pow(1.0 - s.ndv, 3.0) * vec3(0.30, 0.40, 0.42) * 0.6;
  // low warm sun wrapping the silhouette when it is behind
  float back = max(dot(-s.V, s.L), 0.0);
  col += alb * sun * pow(1.0 - s.ndv, 3.0) * back * 0.9;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
