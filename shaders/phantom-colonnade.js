import { NPR_HEAD, NOISE } from './common.js';

export default {
  id: 'phantom-colonnade',
  name: 'Phantom Colonnade',
  family: 'Impossible optics',
  tagline: 'Mirrors that reflect a ring of stone columns, a lintel and a hanging gold orb that are not in the scene, and the floor wears their shadows',
  concepts: ['reflection ray traced against analytic world-space phantoms (parallax-correct across every object)', 'phantoms lit by the real scene light', 'phantom shadows dropped on the real floor', 'footprint-scaled edge anti-aliasing through curved mirrors', 'fresnel chrome with the lamp mirrored as a glowing bulb', 'slowly turning colonnade'],
  perf: 'Medium: up to 16 ray-circle tests for the reflection and 16 more for the floor shadow.',
  background: '#2a2140',
  floor: { uMirror: 0.34 },
  params: {
    uTint: { type: 'color', value: '#e9e2ff', label: 'Mirror tint' },
    uStone: { type: 'color', value: '#f0d9b8', label: 'Phantom stone' },
    uSkyTop: { type: 'color', value: '#2b2a6e', label: 'Phantom sky top' },
    uSkyLow: { type: 'color', value: '#ff9d7a', label: 'Phantom sky horizon' },
    uColumns: { type: 'float', value: 12, min: 3, max: 16, step: 1, label: 'Columns' },
    uRing: { type: 'float', value: 5.2, min: 3, max: 8, step: 0.05, label: 'Ring radius' },
    uTurn: { type: 'float', value: 0.04, min: -0.3, max: 0.3, step: 0.005, label: 'Turn (rad/s)' },
    uMirror: { type: 'float', value: 0.92, min: 0, max: 1, step: 0.01, label: 'Mirror' },
    uOutlineColor: { type: 'color', value: '#1a1230', label: 'Outline' },
    uOutlineWidth: { type: 'float', value: 0, min: 0, max: 6, step: 0.1, label: 'Outline (px)' },
  },
  fragmentShader: NPR_HEAD + NOISE + /* glsl */ `
uniform vec3 uTint;
uniform vec3 uStone;
uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
uniform float uColumns;
uniform float uRing;
uniform float uTurn;
uniform float uMirror;

const float COL_R = 0.36;
const float COL_H = 3.6;
const float BEAM_H = 0.5;
const vec3 ORB_COL = vec3(1.0, 0.72, 0.25);

vec2 colCentre(int i) {
  float a = (float(i) + 0.5) * 6.28318 / uColumns + uTime * uTurn;
  return vec2(cos(a), sin(a)) * uRing;
}
vec3 orbCentre() { return vec3(0.0, COL_H + 1.5 + 0.15 * sin(uTime * 0.6), 0.0); }

float lampAtten(vec3 p) { vec3 l = uLightPos - p; return 1.0 / (1.0 + dot(l, l) * 0.02); }

// soft shadow of the phantom columns and beam, from p toward the lamp
float phShadow(vec3 p) {
  vec3 l = uLightPos - p;
  float l2 = dot(l.xz, l.xz) + 1e-4;
  float sh = 1.0;
  for (int i = 0; i < 16; i++) {
    if (float(i) >= uColumns) break;
    vec2 oc = colCentre(i) - p.xz;
    float tc = clamp(dot(oc, l.xz) / l2, 0.0, 1.0);
    float y = p.y + l.y * tc;
    float dp = length(oc - l.xz * tc);
    float k = smoothstep(COL_R - 0.05, COL_R + 0.05 + 0.25 * tc, dp);
    sh = min(sh, mix(1.0, k, step(y, COL_H + BEAM_H)));
  }
  return sh;
}

vec3 phSky(vec3 d) {
  vec3 c = mix(uSkyLow, uSkyTop, smoothstep(-0.02, 0.7, d.y));
  c += uSkyLow * 0.35 * exp(-abs(d.y) * 9.0);
  return c;
}

// the phantom ground: big chequered flags lit by the lamp, under the columns' shadows
vec3 phFloor(vec3 p) {
  vec2 q = p.xz * 0.5;
  vec2 fw = fwidth(q);
  float a = max(fw.x, fw.y) * 3.14159 + 1e-4;
  float s = sin(q.x * 3.14159) * sin(q.y * 3.14159);
  float chk = mix(smoothstep(-a, a, s), 0.5, smoothstep(0.4, 1.2, a));
  vec3 base = mix(uStone * 0.3, uStone * 0.8, chk);
  vec3 lv = normalize(uLightPos - p);
  float lit = max(lv.y, 0.0) * lampAtten(p) * phShadow(p);
  return base * (mix(uSkyTop, uSkyLow, 0.4) * 0.3 + uLightColor * lit * 1.9);
}

vec3 stoneLit(vec3 p, vec3 n, float ao) {
  vec3 lv = normalize(uLightPos - p);
  float d = dot(n, lv);
  float lit = (0.35 * smoothstep(-0.1, 0.25, d) + 0.65 * smoothstep(0.3, 0.75, d)) * lampAtten(p);
  vec3 amb = mix(uSkyLow, uSkyTop, n.y * 0.5 + 0.5) * 0.4;
  return uStone * (amb + uLightColor * lit * 1.5) * ao;
}

vec3 phTrace(vec3 ro, vec3 rd, float pix) {
  float ld2 = dot(rd.xz, rd.xz) + 1e-5;
  float ld = sqrt(ld2);

  // everything except the columns
  float tb = 1e5;
  vec3 col = phSky(rd);
  if (rd.y < -1e-3) {
    float tf = -ro.y / rd.y;
    if (tf > 0.0) { tb = tf; col = mix(phSky(vec3(rd.x, 0.0, rd.z)), phFloor(ro + rd * tf), exp(-tf * 0.035)); }
  }
  // hanging orb
  vec3 oc3 = orbCentre() - ro;
  float tco = dot(oc3, rd);
  float d2o = dot(oc3, oc3) - tco * tco;
  float wo = pix * max(tco, 0.0) + 0.004;
  if (tco > 0.0 && d2o < (0.9 + wo) * (0.9 + wo)) {
    float t = tco - sqrt(max(0.81 - d2o, 0.0));
    if (t > 0.0 && t < tb) {
      vec3 hp = ro + rd * t;
      vec3 n = normalize(hp - orbCentre());
      vec3 lv = normalize(uLightPos - hp);
      float d = dot(n, lv);
      vec3 oc = ORB_COL * (0.3 + 0.9 * smoothstep(-0.05, 0.05, d) * 0.5 + 0.6 * smoothstep(0.55, 0.6, d));
      oc += vec3(1.0, 0.95, 0.8) * smoothstep(0.93, 0.95, dot(reflect(rd, n), lv));
      col = mix(col, oc, 1.0 - smoothstep(0.9 - wo, 0.9 + wo, sqrt(max(d2o, 0.0))));
      tb = t;
    }
  }
  // ring beam on top of the columns: inner wall, outer wall, underside
  float bq = dot(ro.xz, rd.xz) / ld2;
  float cq = dot(ro.xz, ro.xz);
  for (int k = 0; k < 2; k++) {
    float rr = uRing + (k == 0 ? -COL_R : COL_R) * 1.15;
    float disc = bq * bq - (cq - rr * rr) / ld2;
    if (disc > 0.0) {
      float t = -bq + (k == 0 ? 1.0 : -1.0) * sqrt(disc);  // inner wall from inside, outer from outside
      float y = ro.y + rd.y * t;
      if (t > 0.0 && t < tb && y > COL_H && y < COL_H + BEAM_H) {
        vec3 hp = ro + rd * t;
        vec3 n = normalize(vec3(hp.x, 0.0, hp.z)) * (k == 0 ? -1.0 : 1.0);
        float dent = smoothstep(0.35, 0.4, abs(fract(atan(hp.z, hp.x) * uColumns * 2.0 / 6.28318 - uTime * uTurn * uColumns / 3.14159) - 0.5));
        col = stoneLit(hp, n, 0.8 + 0.2 * dent); tb = t;
      }
    }
  }
  if (rd.y > 1e-3) {
    float t = (COL_H - ro.y) / rd.y;
    vec3 hp = ro + rd * t;
    float r = length(hp.xz);
    if (t > 0.0 && t < tb && abs(r - uRing) < COL_R * 1.15) { col = stoneLit(hp, vec3(0.0, -1.0, 0.0), 0.7); tb = t; }
  }

  // columns
  float tc = tb, cov = 0.0;
  vec2 cc = vec2(0.0);
  for (int i = 0; i < 16; i++) {
    if (float(i) >= uColumns) break;
    vec2 c = colCentre(i);
    vec2 oc = c - ro.xz;
    float tca = dot(oc, rd.xz) / ld2;
    float dp2 = dot(oc, oc) - tca * tca * ld2;
    float w = pix * max(tca, 0.0) + 0.004;
    if (tca > 0.0 && dp2 < (COL_R + w) * (COL_R + w)) {
      float t = tca - sqrt(max(COL_R * COL_R - dp2, 0.0)) / ld;
      float y = ro.y + rd.y * t;
      if (t > 0.0 && t < tc && y > 0.0 && y < COL_H) {
        tc = t; cc = c;
        cov = 1.0 - smoothstep(COL_R - w, COL_R + w, sqrt(max(dp2, 0.0)));
      }
    }
  }
  if (cov > 0.0) {
    vec3 hp = ro + rd * tc;
    vec2 n2 = (hp.xz - cc) / COL_R;
    float ang = atan(n2.y, n2.x);
    vec3 n = normalize(vec3(n2.x, 0.0, n2.y) + vec3(-n2.y, 0.0, n2.x) * cos(ang * 14.0) * 0.45);
    float ends = smoothstep(0.0, 0.18, hp.y) * smoothstep(COL_H, COL_H - 0.22, hp.y);
    vec3 cs = stoneLit(hp, n, 0.7 + 0.3 * ends);
    col = mix(col, cs, cov);
    tb = mix(tb, tc, step(0.5, cov));
  }

  // the lamp itself, seen in the mirror as a glowing bulb
  vec3 lo = uLightPos - ro;
  float tl = dot(lo, rd);
  if (tl > 0.0 && tl < tb) {
    float dl2 = dot(lo, lo) - tl * tl;
    col += uLightColor * (1.4 * exp(-dl2 * 60.0) + 0.012 / (dl2 + 0.02));
  }
  return col;
}

void main() {
  NPR s = nprSetup();
  vec3 R = reflect(-s.V, s.N);
  float pix = clamp(length(fwidth(R)), 0.0005, 0.06);
  vec3 refl = phTrace(vWorldPos + s.N * 0.002, R, pix);

  float rim = pow(1.0 - s.ndv, 4.0);
  refl *= mix(uTint, vec3(1.0), rim);

  // matte part: plain lit plaster on objects, the phantom ground (with its shadows) on the floor
  float onGround = (1.0 - smoothstep(0.0, 0.03, abs(vWorldPos.y))) * step(0.9, s.N.y);
  vec3 body = uTint * (mix(uSkyLow, uSkyTop, s.N.y * 0.5 + 0.5) * 0.35
            + uLightColor * (0.3 * smoothstep(-0.1, 0.2, s.ndl) + 0.5 * smoothstep(0.35, 0.7, s.ndl)) * lampAtten(vWorldPos) * 1.6);
  if (onGround > 0.5) body = phFloor(vWorldPos);

  vec3 col = mix(body, refl, clamp(uMirror + rim * 0.3, 0.0, 1.0) * step(0.001, uMirror));
  col += uLightColor * pow(s.ndh, 600.0) * 1.2;
  col = col / (1.0 + 0.12 * col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
};
