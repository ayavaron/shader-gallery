import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'sd-gibberish-mural',
  name: 'Gibberish Mural',
  family: 'Early diffusion',
  tagline: 'A cobalt painted wall wrapped in bands of blocky lettering that never spells anything',
  concepts: ['procedural pseudo-glyphs (random stroke sets)', 'latitude bands with per-glyph reshuffle', 'paint drips', 'cloud blotches with sharpen halo', 'sun-bleached wall paint and speckle'],
  perf: 'Light: seven segment distances for the glyph, two fbm, a few noises.',
  background: '#e9e4d8',
  floor: { uLettering: 0, uClouds: 0.25, uSpeckle: 0.3 },
  params: {
    uSky: { type: 'color', value: '#1f5fd0', label: 'Wall blue' },
    uInk: { type: 'color', value: '#0f0e10', label: 'Black paint' },
    uPaint: { type: 'color', value: '#f3efe6', label: 'White paint' },
    uBands: { type: 'float', value: 3.6, min: 1, max: 8, step: 0.1, label: 'Bands per unit' },
    uLettering: { type: 'float', value: 0.68, min: 0, max: 1, step: 0.01, label: 'Lettered bands' },
    uGlyphs: { type: 'float', value: 16, min: 6, max: 60, step: 1, label: 'Glyphs per turn' },
    uShuffle: { type: 'float', value: 0.6, min: 0, max: 4, step: 0.05, label: 'Reshuffle speed' },
    uDrips: { type: 'float', value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Drips' },
    uClouds: { type: 'float', value: 0.55, min: 0, max: 1, step: 0.01, label: 'Cloud blotches' },
    uSpeckle: { type: 'float', value: 0.35, min: 0, max: 1, step: 0.01, label: 'Speckle' },
    uOutlineColor: { type: 'color', value: '#0f0e10', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 2.5, min: 0, max: 8, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uSky;
uniform vec3 uInk;
uniform vec3 uPaint;
uniform float uBands;
uniform float uLettering;
uniform float uGlyphs;
uniform float uShuffle;
uniform float uDrips;
uniform float uClouds;
uniform float uSpeckle;

float segD(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

// A glyph is a random handful of strokes on a 2 x 3 frame: letter-like, never a letter you can trust.
float glyphD(vec2 uv, vec3 seed) {
  vec3 h = hash33(seed), k = hash33(seed + 3.7);
  float lo = 0.16, hi = 0.84 - 0.25 * step(0.82, k.x), mid = 0.5 + 0.3 * (k.y - 0.5);
  uv.x += (uv.y - 0.5) * (h.z - 0.5) * 0.35;                 // each one leans its own way
  float d = 1.0;
  if (h.x > 0.3)  d = min(d, segD(uv, vec2(0.24, lo), vec2(0.24, hi)));
  if (h.y > 0.45) d = min(d, segD(uv, vec2(0.76, lo + 0.34 * step(0.8, h.y)), vec2(0.76, hi)));
  if (h.z > 0.5)  d = min(d, segD(uv, vec2(0.24, hi), vec2(0.76, hi)));
  if (k.x > 0.5)  d = min(d, segD(uv, vec2(0.24, mid), vec2(0.76, 1.0 - mid)));
  if (k.y > 0.55) d = min(d, segD(uv, vec2(0.24, lo), vec2(0.76, lo)));
  if (k.z > 0.62) d = min(d, segD(uv, vec2(0.24, hi), vec2(0.76, lo)));
  if (k.z < 0.25) d = min(d, segD(uv, vec2(0.5, lo + 0.3 * step(0.5, h.x)), vec2(0.5, hi)));
  if (h.y < 0.3)  d = min(d, length(uv - vec2(0.5, 0.5 + 0.4 * (k.x - 0.5))) - 0.05);   // stray dot
  return d;
}

void main() {
  NPR s = nprSetup();
  vec3 p = vObjPos;
  float wrap = clamp(s.ndl * 0.5 + 0.5, 0.0, 1.0);

  float wob = fbm(p * 2.3);
  float y = p.y * uBands + (wob - 0.47) * 0.3;
  float band = floor(y), fy = fract(y);
  float hb = hash13(vec3(band, 3.1, 7.7));
  float hbUp = hash13(vec3(band + 1.0, 3.1, 7.7));
  float ang = atan(p.z, p.x) / 6.2832 + 0.5;

  // ---- wall: cobalt, white cloud blotches, chips and specks
  float cl = fbm(p * 1.5 + vec3(0.0, uTime * 0.015, 4.0)) + 0.12 * vnoise(p * 9.0);
  float cth = mix(0.82, 0.46, uClouds);
  float cloud = smoothstep(cth, cth + 0.05, cl);
  float chalo = smoothstep(cth - 0.09, cth, cl) * (1.0 - cloud);       // over-sharpened dark fringe
  vec3 wall = uSky * (0.82 + 0.4 * vnoise(p * 7.0 + 2.0));
  wall *= 1.0 - 0.3 * chalo;
  wall = mix(wall, uPaint * (0.8 + 0.25 * vnoise(p * 13.0)), cloud);
  float sp = smoothstep(0.76, 0.84, vnoise(p * 52.0));
  float sp2 = smoothstep(0.8, 0.87, vnoise(p * 37.0 + 6.0));
  wall = mix(wall, uPaint, sp * uSpeckle * 0.7 * (1.0 - cloud));
  wall = mix(wall, uInk, sp2 * uSpeckle * 0.5);

  // ---- lettering bands
  vec3 col = wall;
  float lettered = step(hb, uLettering) * step(abs(normalize(vObjNormal).y), 0.9);
  if (lettered > 0.5) {
    float nG = floor(uGlyphs * (0.55 + 0.9 * hash13(vec3(band, 1.0, 2.0))));
    float u = ang * nG + (vnoise(p * 3.1 + 5.0) - 0.5) * 0.25;
    float ci = mod(floor(u), nG), fu = fract(u);
    float hc = hash13(vec3(ci, band, 9.0));
    float tick = floor(uTime * uShuffle * (0.25 + hc) + hc * 10.0);     // each glyph re-rolls on its own clock
    vec3 seed = vec3(ci, band * 1.3, tick);
    vec3 hk = hash33(seed + 11.0);

    float inv = step(0.5, hash13(vec3(band, 5.0, 5.0)));
    float ragged = (vnoise(vec3(ang * 90.0, band, 2.0)) - 0.5) * 0.07;
    float m = 0.1 + ragged;
    float inBand = smoothstep(m, m + 0.02, fy) * (1.0 - smoothstep(1.0 - m - 0.02, 1.0 - m, fy));

    vec2 uv = vec2(fu, (fy - 0.1) / 0.8);
    uv.y = mix(uv.y, uv.y * 1.7 - 0.1, step(0.85, hk.x));               // a few squat ones
    float d = glyphD(uv, seed);
    float th = 0.11 + 0.06 * hk.y + 0.03 * (vnoise(p * 21.0) - 0.5);
    float aa = min(fwidth(uv.x) + fwidth(uv.y), 0.12) * 0.7 + 1e-4;
    float stroke = 1.0 - smoothstep(th - aa, th + aa, d);
    stroke = max(stroke, step(0.93, hk.z) * step(0.15, fu) * step(fu, 0.85) * step(0.12, uv.y) * step(uv.y, 0.88)); // fused block
    stroke *= step(0.1, hk.z);                                          // word gaps

    vec3 ground = mix(uPaint, uInk, inv);
    vec3 letter = mix(uInk, uPaint, inv);
    ground *= 0.85 + 0.25 * vnoise(p * 11.0 + 1.0);
    vec3 bandCol = mix(ground, letter, stroke);
    bandCol = mix(bandCol, wall, sp2 * uSpeckle * 0.6);                 // chipped back to the wall
    col = mix(col, bandCol, inBand);
  } else if (hbUp <= uLettering) {
    // drips run down from the lettered band above
    float dn = vnoise(vec3(ang * 150.0, band, 1.0));
    float len = uDrips * max(dn - 0.52, 0.0) * 2.2;
    float aa = fwidth(fy) + 1e-4;
    float drip = smoothstep(1.0 - len - aa, 1.0 - len + aa, fy) * step(0.001, len);
    float invUp = step(0.5, hash13(vec3(band + 1.0, 5.0, 5.0)));
    col = mix(col, mix(uPaint, uInk, invUp), drip * 0.92);
  }

  // flat poster light, bleached where the light hits hardest
  float lit = smoothstep(0.15, 0.85, wrap);
  col *= (0.5 + 0.62 * lit) * mix(vec3(1.0), uLightColor, 0.5);
  col = mix(col, vec3(1.0), pow(wrap, 4.0) * 0.14);
  col *= 0.9 + 0.2 * vnoise(p * 4.0 + 8.0);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
