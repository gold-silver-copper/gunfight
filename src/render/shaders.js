// The shaders. The world is a flat map with heights; things are boxes from
// an eye over the middle; everything lands on one grid of pixels, a voxel to each.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
precision highp isampler3D;
precision highp usampler3D;
precision highp sampler2D;
`;

export const FULL = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** The camera, the light, and what is seen; shared by all that is lit. */
const COMMON = `
uniform vec2 uCam;
uniform vec2 uHalf;
uniform ivec2 uOrigin;
uniform vec2 uMid;
uniform float uHigh;
uniform float uArt;
uniform float uSoft;
uniform sampler2D uLight;
uniform sampler2D uView;
uniform usampler2D uRoof;
uniform vec2 uEye;
uniform vec4 uSight;
uniform float uSeeAll;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uIndoor;
uniform vec4 uFog;
const float VIEWS = 1024.0;
float hash(ivec2 p) {
  uint h = uint(p.x) * 73856093u ^ uint(p.y) * 19349663u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float((h ^ (h >> 16u)) & 65535u) / 65535.0;
}
/* The four by four pattern shades are broken with, fixed to the ground. */
float weave(ivec2 p) {
  const int B[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(B[(p.x & 3) + 4 * (p.y & 3)]) + 0.5) / 16.0;
}
float depthOf(float z) { return clamp((4.0 - z) / 6.0, 0.0, 1.0); }
bool roofed(vec2 p) {
  return texelFetch(uRoof, clamp(ivec2(p * 8.0), ivec2(0), textureSize(uRoof, 0) - 1), 0).r > 0u;
}
/* How well the player sees a place: yes or no, unless the light is soft. */
float seen(vec2 p, float slack) {
  if (uSeeAll > 0.5) return 1.0;
  vec2 d = p - uEye;
  float r = length(d), a = atan(d.y, d.x), at = floor((a / 6.2831853 + 1.0) * VIEWS);
  float off = abs(mod(a - uSight.x + 9.42477796, 6.2831853) - 3.14159265);
  if (uSoft < 0.5) {
    if (texelFetch(uView, ivec2(int(mod(at, VIEWS)), 0), 0).r + slack < r) return 0.0;
    return r < uSight.z || (off < uSight.y && r < uSight.w) ? 1.0 : 0.0;
  }
  float s = 0.0;
  for (int k = -1; k <= 1; k++) s += smoothstep(0.0, 0.12, texelFetch(uView, ivec2(int(mod(at + float(k), VIEWS)), 0), 0).r + slack - r);
  float cone = (1.0 - smoothstep(uSight.y - 0.06, uSight.y + 0.06, off)) * (1.0 - smoothstep(uSight.w * 0.82, uSight.w, r));
  return s / 3.0 * max(1.0 - smoothstep(uSight.z - 0.4, uSight.z + 1.0, r), cone);
}
vec3 lamps(vec2 p) {
  vec3 l = texture(uLight, (p - uCam) / uHalf * 0.5 + 0.5).rgb;
  l = l * l * 2.6;
  return l / (1.0 + 0.45 * max(l.r, max(l.g, l.b)));
}
/* Light in a few steps, woven where two meet. */
vec3 steps(vec3 l, ivec2 p) {
  float m = max(l.r, max(l.g, l.b));
  if (uSoft > 0.5) return l;
  if (m < 0.02) return vec3(0.0);
  float q = floor(m * 7.0 + 0.5 + (weave(p) - 0.5) * 0.4) / 7.0;
  return l * (q / m);
}
vec3 shown(vec3 c, vec3 light, vec2 at, ivec2 p, float s) {
  vec3 o = c * light;
  o = mix(mix(vec3(dot(o, vec3(0.3, 0.55, 0.15))), o, 0.35) * vec3(0.36, 0.4, 0.47), o, s);
  float f = 1.0 - exp(-(length(at - uEye) + 2.2) * uFog.w);
  if (uSoft < 0.5) f = floor(f * 6.0 + weave(p)) / 6.0;
  return mix(o, uFog.rgb * mix(0.42, 1.0, s), f);
}`;

export const WORLD = `${HEAD}
uniform sampler2D uMap;
uniform sampler2D uMarks;
uniform vec2 uExtent;
uniform float uBase;
uniform float uTop;
uniform vec3 uShade;
uniform float uWet;
uniform float uSnow;
uniform float uTime;
out vec4 oColour;
${COMMON}
float high(ivec2 p) { return texelFetch(uMap, clamp(p, ivec2(0), textureSize(uMap, 0) - 1), 0).a * 255.0 - uBase; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) + uOrigin;
  vec2 at = (vec2(p) + 0.5) / 32.0;
  oColour = vec4(0.035, 0.042, 0.047, 0.0);
  gl_FragDepth = 1.0;
  // Down the line of sight from the tallest thing's height to the ground. The
  // eye hangs over the middle, so what is tall leans away from there.
  vec2 g = vec2(p) + 0.5, mid = uMid * 32.0, out1 = g - mid;
  float tall = uHigh * 32.0, n1 = ceil(max(abs(out1.x), abs(out1.y)) * uTop / tall) + 1.0;
  float h = 0.0, above = 1e6, side = 0.0;
  ivec2 was = p;
  for (float i = 0.0; i <= n1; i++) {
    float z = uTop * (1.0 - i / n1);
    ivec2 q = ivec2(floor(mid + out1 * (1.0 - z / tall)));
    float top = high(q);
    if (z > 0.5 && top >= z) {
      // Met below its top: its side, darker, and by which way that faces.
      h = top;
      if (top >= above) {
        // Just how high: where the line crosses into this pixel's column.
        bool across = was.x != q.x;
        side = across ? 0.7 : 0.54;
        float cross1 = across ? (float(max(was.x, q.x)) - mid.x) / out1.x : (float(max(was.y, q.y)) - mid.y) / out1.y;
        h = clamp(tall * (1.0 - cross1), 0.6, top);
      }
      p = q;
      break;
    }
    above = z;
    was = q;
  }
  if (any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, textureSize(uMap, 0)))) return;
  at = (vec2(p) + 0.5) / 32.0;
  if (h == 0.0) h = high(p);
  vec3 c = texelFetch(uMap, p, 0).rgb;
  bool under = roofed(at);
  if (h < 9.0 && side == 0.0) {
    vec4 k = texture(uMarks, at / uExtent);
    if (k.b > 0.2 + hash(p >> 1) * 0.7) c = mix(vec3(0.66, 0.63, 0.57), vec3(0.48, 0.35, 0.28), k.a) * (hash(p) > 0.5 ? 1.0 : 0.8);
    if (k.g > 0.25 + weave(p) * 0.4) c *= 0.4;
    if (k.r > 0.22) c = k.r > 0.62 ? vec3(0.36, 0.045, 0.05) : vec3(0.52, 0.08, 0.07);
  }
  if (!under && side == 0.0) {
    if (uWet > 0.0) {
      c *= 1.0 - 0.18 * uWet;
      ivec2 q = p / 12, turn = q * 31 + int(uTime * 3.0 + hash(q) * 9.0);
      if (h < 9.0 && hash(turn) < uWet * 0.3) {
        vec2 o = vec2(q * 12) + 3.0 + 6.0 * vec2(hash(turn + 3), hash(turn + 7));
        if (abs(length(vec2(p) - floor(o)) - floor(fract(uTime * 3.0 + hash(q) * 9.0) * 3.0)) < 0.5) c += 0.09;
      }
    }
    if (uSnow > 0.0 && hash(p >> 2) * 0.6 + hash(p >> 1) * 0.4 < uSnow * 1.15) c = hash(p >> 1) > 0.8 ? vec3(0.78, 0.83, 0.9) : vec3(0.85, 0.89, 0.95);
  }
  // A tall thing has a dark rim; what lies at its foot is shaded a little.
  float n = high(p + ivec2(0, 1)), s = high(p - ivec2(0, 1)), e = high(p + ivec2(1, 0)), w = high(p - ivec2(1, 0));
  float least = min(min(n, s), min(e, w)), most = max(max(n, s), max(e, w));
  if (side > 0.0) c *= side * (mod(floor(h), 6.0) < 1.0 ? 0.86 : 1.0);
  else if (h - least > 7.0) c *= 0.88;
  else if (most - h > 7.0) c *= 0.8;
  vec3 light = under ? uIndoor : uSky;
  if (!under && uShade.z > 0.0) {
    // Shadows with an edge: is anything that way taller than the light's line?
    float lit = 1.0;
    for (int k = 1; k <= 18; k++) {
      float far = float(k) * 2.5;
      if (high(p + ivec2(round(uShade.xy * far))) > max(h, 0.0) + far * uShade.z + 1.0) { lit = 0.0; break; }
    }
    light += uSun * lit;
  }
  light += steps(lamps(at), p);
  oColour = vec4(shown(c, light, at, p, seen(at, h > 30.0 ? 0.36 : side > 0.0 ? 0.24 : 0.1)), 0.0);
  gl_FragDepth = depthOf(h / 32.0);
}`;

/* The way a ray goes through the matter, and what that needs. */
const WALK = `
uniform isampler3D uIndex;
uniform usampler3D uBricks;
uniform sampler2D uPalette;
uniform ivec3 uSize;
uniform int uBase;
const float RES = 32.0;
/* Walks the bricks from o (voxels) along d until something solid. */
bool walk(vec3 o, vec3 d, float t, float most, int steps, bool clearToo, out ivec3 cell, out int raw, out float at, out int axis) {
  vec3 inv = 1.0 / d;
  ivec3 up = ivec3(step(0.0, d));
  axis = 2;
  ivec3 v = ivec3(floor(o + d * t));
  for (int i = 0; i < steps; i++) {
    if (t > most || any(lessThan(v, ivec3(0))) || any(greaterThanEqual(v, uSize))) return false;
    int s = texelFetch(uIndex, v >> 3, 0).r;
    ivec3 lo = v, hi = v;
    if (s == 0) { lo = (v >> 3) << 3; hi = lo + 7; }
    else {
      int m = s < 0 ? -s : int(texelFetch(uBricks, ivec3(s & 63, (s >> 6) & 31, s >> 11) * 8 + (v & 7), 0).r);
      if (m != 0 && (clearToo || texelFetch(uPalette, ivec2(m & 127, 3), 0).b < 0.5)) {
        cell = v; raw = m; at = t;
        return true;
      }
    }
    // On to the next cell by whole numbers: only the crossed axis moves on, so
    // rounding can neither stall a ray nor name the wrong face.
    vec3 e = (vec3(lo + up * (hi - lo + 1)) - o) * inv;
    t = max(t, min(e.x, min(e.y, e.z)));
    axis = e.x <= t ? 0 : e.y <= t ? 1 : 2;
    v = clamp(ivec3(floor(o + d * t)), lo, hi);
    v[axis] = up[axis] == 1 ? hi[axis] + 1 : lo[axis] - 1;
  }
  return false;
}`;

/** The matter itself, a ray to a pixel, met as it stands. */
export const VOXELS = `${HEAD}
uniform usampler2D uFloor;
uniform sampler2D uMarks;
uniform vec2 uExtent;
uniform vec3 uSunDir;
uniform float uCut;
uniform float uWet;
uniform float uSnow;
uniform float uTime;
out vec4 oColour;
${COMMON}
${WALK}
float hash3(ivec3 p) {
  uint h = uint(p.x) * 73856093u ^ uint(p.y) * 19349663u ^ uint(p.z) * 83492791u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float((h ^ (h >> 16u)) & 65535u) / 65535.0;
}
vec3 tone(int row, int m) { return texelFetch(uPalette, ivec2(m, row), 0).rgb; }
/* A material's look on one voxel, by its pattern. */
vec3 look(int m, int pattern, ivec3 v, int axis) {
  vec3 a = tone(0, m), b = tone(1, m), c = tone(2, m);
  float n = hash3(v);
  int u = axis == 0 ? v.y : v.x, w = axis == 2 ? v.y : v.z;
  if (pattern == 0) return mix(a, n > 0.5 ? c : b, 0.10);
  if (pattern == 1) return n > 0.82 ? c : n < 0.2 ? b : a;
  if (pattern == 2) {
    int course = w / 3;
    int along = u + ((course & 1) == 1 ? 4 : 0);
    if (w % 3 == 2 || along % 8 == 7) return mix(c, vec3(0.62, 0.62, 0.58), 0.55) * 0.85;
    float k = hash3(ivec3(along / 8, course, m));
    return k > 0.7 ? c : k < 0.3 ? b : a;
  }
  if (pattern == 3) {
    int strip = axis == 2 ? v.y : u;
    if (strip % 5 == 4) return b * 0.8;
    float k = hash3(ivec3(strip / 5, (axis == 2 ? v.x : v.z) / 11, m));
    return mix(k > 0.6 ? c : a, b, step(0.86, n));
  }
  if (pattern == 4) { int k = u % 4; return k == 0 ? b : k == 2 ? c : a; }
  if (pattern == 5) return (u % 10 == 0 || w % 10 == 0) ? b : a;
  if (pattern == 6) return n > 0.62 ? c : n < 0.4 ? b : a;
  if (pattern == 7) {
    int course = w / 4;
    int along = u + ((course & 1) == 1 ? 8 : 0);
    if (w % 4 == 3 || along % 16 > 14) return b * 0.8;
    return hash3(ivec3(along / 16, course, 3)) > 0.5 ? a : c;
  }
  if (pattern == 8) { float k = hash3(v / 3); return k > 0.66 ? c : k < 0.33 ? b : a; }
  return ((u + w) & 1) == 0 ? a : mix(a, b, 0.5);
}
/* The ground's surface: turf, asphalt, boards, tiles. */
vec3 groundLook(int g, ivec3 v) {
  vec3 a = texelFetch(uPalette, ivec2(g, 4), 0).rgb, b = texelFetch(uPalette, ivec2(g, 5), 0).rgb, c = texelFetch(uPalette, ivec2(g, 6), 0).rgb;
  float n = hash3(v), wide = hash3(ivec3(v.xy / 24, 7));
  float soft = hash3(ivec3(v.xy / 6, 3));
  if (g == 0) { vec3 k = mix(a, b, soft * 0.7); return n > 0.88 ? c : n < 0.2 ? mix(k, b, 0.6) : mix(k, c, wide * 0.25); }
  if (g == 1 || g == 3) return mix(n > 0.7 ? c : n < 0.35 ? b : a, a, g == 3 ? 0.6 : 0.25) * (0.93 + 0.14 * soft);
  if (g == 2) return mix(a, n > 0.8 ? c : b, 0.35) * (0.94 + 0.1 * wide);
  if (g == 4) return (v.x % 96 == 0 || v.y % 96 == 0) ? b : mix(a, n > 0.6 ? c : b, 0.16);
  if (g == 5) { bool e = v.x % 16 == 0 || v.y % 16 == 0; vec3 k = mix(a, c, hash3(ivec3(v.xy / 16, 1)) * 0.4); return e ? mix(k, b, 0.5) : k; }
  if (g == 6) { int s = v.y / 4; float k = hash3(ivec3((v.x + s * 17) / 28, s, 2)); return v.y % 4 == 0 || (v.x + s * 17) % 28 == 0 ? b : mix(a, c, k * 0.7); }
  if (g == 7) return mix(a, n > 0.5 ? c : b, 0.22);
  if (g == 8) return ((v.x / 16 + v.y / 16) & 1) == 0 ? mix(a, c, 0.25) : mix(a, b, 0.25);
  if (g == 9) return v.y % 7 == 0 ? b * 0.7 : mix(a, c, n * 0.4);
  float ripple = sin(float(v.x) * 0.22 + uTime * 1.3) * sin(float(v.y) * 0.31 - uTime * 0.9);
  return mix(a, c, clamp(ripple * 0.5 + 0.2, 0.0, 1.0));
}
float smoothNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  ivec2 q = ivec2(i);
  return mix(mix(hash3(ivec3(q, 21)), hash3(ivec3(q + ivec2(1, 0), 21)), f.x), mix(hash3(ivec3(q + ivec2(0, 1), 21)), hash3(ivec3(q + ivec2(1, 1), 21)), f.x), f.y);
}
bool solid(ivec3 v) {
  if (any(lessThan(v, ivec3(0))) || any(greaterThanEqual(v, uSize))) return false;
  int s = texelFetch(uIndex, v >> 3, 0).r;
  if (s <= 0) return s < 0;
  return texelFetch(uBricks, ivec3(s & 63, (s >> 6) & 31, s >> 11) * 8 + (v & 7), 0).r != 0u;
}
/* The same materials in few flat tones, drawn large. */
int bold(int pattern, ivec3 v, int axis) {
  int u = axis == 0 ? v.y : v.x, w = axis == 2 ? v.y : v.z;
  float n = hash3(v >> 1);
  if (pattern == 2) return axis != 2 && (w % 5 == 0 || (u + ((w / 5) & 1) * 5) % 10 == 0) ? 1 : 0;
  if (pattern == 3) return axis == 2 ? (v.y % 6 == 0 ? 1 : 0) : (u % 7 == 0 ? 1 : 0);
  if (pattern == 4) return u % 4 == 0 ? 1 : 0;
  if (pattern == 6) return n < 0.3 ? 1 : n > 0.75 ? 2 : 0;
  if (pattern == 7) return u % 16 == 0 || w % 6 == 0 ? 1 : 0;
  if (pattern == 8) return n > 0.93 ? 1 : n < 0.05 ? 2 : 0;
  return 0;
}
int boldGround(int g, ivec2 v) {
  float n = hash3(ivec3(v >> 1, 0));
  if (g == 0) return hash3(ivec3(v.x >> 1, v.y >> 2, 0)) > 0.96 ? 2 : smoothNoise(vec2(v) / 40.0) + n * 0.1 > 0.7 ? 1 : 0;
  if (g == 1 || g == 3) return n > 0.97 ? 2 : n < 0.04 ? 1 : 0;
  if (g == 2) return n > 0.97 ? 2 : 0;
  if (g == 4) return v.x % 96 == 0 || v.y % 96 == 0 ? 1 : 0;
  if (g == 5 || g == 8) return ((v.x >> 4) + (v.y >> 4)) & 1;
  if (g == 6) { int s = v.y / 6; return v.y % 6 == 0 || (v.x + s * 17) % 36 == 0 ? 1 : hash3(ivec3((v.x + s * 17) / 36, s, 1)) > 0.75 ? 2 : 0; }
  if (g == 9) return v.y % 8 == 0 ? 1 : 0;
  if (g == 10) return (v.x + (v.y >> 2) * 7 + int(uTime * 4.0)) % 24 < 5 && v.y % 8 == 0 ? 2 : 0;
  return 0;
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy) + uOrigin;
  vec2 g = (vec2(px) + 0.5) / uArt;
  vec3 o = vec3(uMid * RES, uHigh * RES + float(uBase));
  vec3 d = vec3((g - uMid) * RES, -uHigh * RES);
  d += vec3(equal(d, vec3(0.0))) * 1e-4;
  d = normalize(d);
  float start = min(uCut * RES + float(uBase), float(uSize.z)) - 0.01;
  float t = (start - o.z) / d.z;
  oColour = vec4(0.035, 0.042, 0.047, 0.0);
  gl_FragDepth = 1.0;
  ivec3 v; int raw; float at; int axis;
  if (!walk(o, d, t, 1e6, 260, false, v, raw, at, axis)) return;
  vec3 p = o + d * at, w = vec3(p.xy / RES, (p.z - float(uBase)) / RES);
  float pane = 0.0;
  { ivec3 gv; int gr; float ga; int gx; if (walk(o, d, t, at - 0.01, 70, true, gv, gr, ga, gx)) pane = 1.0; }
  int m = raw & 127;
  vec4 info = texelFetch(uPalette, ivec2(m, 3), 0);
  int pattern = int(info.a * 255.0 + 0.5);
  vec3 n = axis == 0 ? vec3(-sign(d.x), 0.0, 0.0) : axis == 1 ? vec3(0.0, -sign(d.y), 0.0) : vec3(0.0, 0.0, 1.0);
  bool under = roofed(w.xy + n.xy * 0.06), up = axis == 2;
  int floor1 = int(texelFetch(uFloor, clamp(ivec2(w.xy * 8.0), ivec2(0), textureSize(uFloor, 0) - 1), 0).r);
  bool ground = m == 1 && up && (v.z == uBase - 1 || (floor1 == 10 && v.z < uBase - 1));
  bool soft = uSoft > 0.5;
  vec3 c;
  if (ground) {
    c = soft ? groundLook(floor1, v) : texelFetch(uPalette, ivec2(floor1, 4 + boldGround(floor1, v.xy)), 0).rgb;
  } else c = soft ? look(m, pattern, v, axis) : tone(bold(pattern, v, axis), m);
  if (up && w.z < 0.3) {
    vec4 k = texture(uMarks, w.xy / uExtent);
    float edge = soft ? hash3(v) * 0.3 : 0.0;
    if (k.b > 0.2 + hash3(v / 2) * 0.7) c = mix(vec3(0.66, 0.63, 0.57), vec3(0.48, 0.35, 0.28), k.a) * (hash3(v) > 0.5 ? 1.0 : 0.8);
    if (k.g > 0.25 + (soft ? edge : weave(px) * 0.4)) c *= 0.4;
    if (k.r > 0.22 + edge * 0.6) c = k.r > 0.62 ? vec3(0.36, 0.045, 0.05) : vec3(0.52, 0.08, 0.07);
  }
  if (!ground && (raw & 128) != 0) c *= hash3(v + 3) > 0.5 ? 0.66 : 0.88;
  if (!under && up) {
    if (ground) c *= 1.0 - 0.2 * uWet;
    if (uSnow > 0.0 && hash3(ivec3(v.xy >> 2, 0)) * 0.6 + hash3(ivec3(v.xy >> 1, 1)) * 0.4 < uSnow * 1.15) c = vec3(0.84, 0.88, 0.94);
  }
  // Where a face ends at open air: a lit upper edge, a dark ring round a hole.
  bool capped = up && !ground && solid(v + ivec3(0, 0, 1));
  if (!soft && !ground && v.z >= uBase + 3) {
    if (up) {
      if (!capped && (!solid(v + ivec3(1, 0, 0)) || !solid(v - ivec3(1, 0, 0)) || !solid(v + ivec3(0, 1, 0)) || !solid(v - ivec3(0, 1, 0)))) c *= 1.14;
    } else {
      ivec3 a = axis == 0 ? ivec3(0, 1, 0) : ivec3(1, 0, 0);
      if (!solid(v + ivec3(0, 0, 1))) c *= 1.2;
      else if (!solid(v + a) || !solid(v - a) || !solid(v - ivec3(0, 0, 1))) c *= 0.55;
    }
  }
  if (capped) c *= 0.55;
  vec3 light = (under ? uIndoor : uSky) * (up ? 1.0 : axis == 0 ? 0.8 : 0.66);
  if (soft) {
    // How much of the sky each face sees, by eight short walks.
    vec3 a = up ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0), b = cross(n, a);
    float open = 0.0;
    for (int k = 0; k < 8; k++) {
      float turn = (float(k) + 0.5) * 0.7853982, low = (k & 1) == 0 ? 0.55 : 1.25;
      ivec3 av; int ar; float aa; int ax;
      open += walk(p + n * 0.4, normalize(n + (a * cos(turn) + b * sin(turn)) * low), 0.0, 22.0, 22, false, av, ar, aa, ax) ? aa / 22.0 * 0.75 : 1.0;
    }
    light *= 0.34 + 0.66 * open / 8.0;
  }
  float face = dot(n, uSunDir);
  if (uSun.r > 0.01 && face > 0.02) {
    float free = 1.0;
    ivec3 sv; int sr; float sa; int sx;
    if (walk(p + n * 0.6 + uSunDir * 0.3, uSunDir, 0.0, 420.0, 100, false, sv, sr, sa, sx)) free = 0.0;
    else {
      // Out over the walls: is there a roof where the ray leaves?
      vec2 q = w.xy + n.xy * 0.03 + uSunDir.xy * max(0.0, 2.75 - w.z) / max(0.05, uSunDir.z);
      if (roofed(q)) free = 0.0;
    }
    light += uSun * free * (soft ? min(1.0, face * 1.3) : up ? 1.0 : 0.8);
  }
  light += steps(lamps(w.xy + n.xy * 0.12), px) * (up ? 1.0 : 0.85);
  c = c * light + tone(0, m) * (ground ? 0.0 : info.g * 1.4);
  if (pane > 0.5) c = c * vec3(0.84, 0.94, 0.96) + vec3(0.06, 0.08, 0.085);
  float s = seen(w.xy + n.xy * 0.03, up && !ground ? 0.36 : 0.15);
  oColour = vec4(shown(c, vec3(1.0), w.xy, px, s), 0.0);
  gl_FragDepth = depthOf(w.z);
}`;

export const BOX_V = `${HEAD}
layout(location=0) in vec4 aAt;
layout(location=1) in vec4 aHalf;
layout(location=2) in vec4 aX;
layout(location=3) in vec4 aZ;
layout(location=4) in vec4 aColour;
uniform vec2 uCam;
uniform vec2 uHalf;
uniform vec2 uMid;
uniform float uHigh;
uniform float uArt;
out vec3 vWorld;
out vec2 vLocal;
flat out float vUp;
flat out vec4 vColour;
flat out vec4 vMore;
const vec3 N[6] = vec3[6](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1));
const vec2 Q[6] = vec2[6](vec2(-1,-1), vec2(1,-1), vec2(1,1), vec2(-1,-1), vec2(1,1), vec2(-1,1));
void main() {
  vec3 n = N[gl_VertexID / 6];
  vec2 q = Q[gl_VertexID % 6];
  vec3 a = n.x != 0.0 ? vec3(0,1,0) : vec3(1,0,0);
  vec3 c = (n + a * q.x + cross(n, a) * q.y) * max(aHalf.xyz, vec3(0.54 / uArt));
  vec3 y = cross(aZ.xyz, aX.xyz);
  vec3 w = aAt.xyz + aX.xyz * c.x + y * c.y + aZ.xyz * c.z;
  vUp = aX.z * n.x + y.z * n.y + aZ.z * n.z;
  vWorld = w;
  vLocal = c.xy;
  vColour = aColour;
  vMore = vec4(aAt.w, aHalf.w, aX.w, aZ.w);
  float k = 1.0 - w.z / uHigh;
  gl_Position = vec4(((uMid - uCam) * k + w.xy - uMid) / uHalf, (clamp((4.0 - w.z) / 6.0, 0.0, 1.0) * 2.0 - 1.0) * k, k);
}`;

export const BOX_F = `${HEAD}
in vec3 vWorld;
in vec2 vLocal;
flat in float vUp;
flat in vec4 vColour;
flat in vec4 vMore;
out vec4 oColour;
${COMMON}
void main() {
  float glow = vMore.x, alone = vMore.y, pattern = vMore.z, fade = vMore.w;
  ivec2 p = ivec2(gl_FragCoord.xy) + uOrigin;
  if (fade < 0.99 && weave(p) > fade) discard;
  float s = alone > -0.5 ? 1.0 : seen(vWorld.xy, 0.3);
  if (s < 0.05 && vColour.a > 0.5) discard;
  vec3 c = vColour.rgb;
  ivec2 v = ivec2(floor(vLocal * 32.0 + 64.0));
  if (pattern > 0.5 && pattern < 1.5) { float k = hash(v / 3); c *= k > 0.7 ? 1.14 : k > 0.42 ? 0.82 : 1.0; }
  else if (pattern > 1.5 && pattern < 2.5) c *= ((v.x / 2 + v.y / 2) & 1) == 0 ? 0.75 : 1.1;
  else if (pattern > 2.5 && (v.y / 2) % 4 == 1) c = vec3(0.9, 0.92, 0.84);
  // People and things stand a shade brighter than the ground they are on.
  c *= (vUp > 0.6 ? 1.0 : 0.74) * (vColour.a > 0.5 ? 1.22 : 1.0);
  vec3 light = (roofed(vWorld.xy) ? uIndoor : uSky + uSun) + steps(lamps(vWorld.xy), p);
  oColour = vec4(max(shown(c, light, vWorld.xy, p, s), c * min(glow, 1.0)), vColour.a);
}`;

export const PUFF_V = `${HEAD}
layout(location=0) in vec4 aAt;
layout(location=1) in vec4 aColour;
layout(location=2) in vec4 aMore;
uniform vec2 uCam;
uniform vec2 uHalf;
uniform vec2 uMid;
uniform float uHigh;
uniform float uArt;
out vec2 vQ;
out vec3 vWorld;
flat out vec4 vColour;
flat out vec4 vMore;
const vec2 Q[6] = vec2[6](vec2(-1,-1), vec2(1,-1), vec2(1,1), vec2(-1,-1), vec2(1,1), vec2(-1,1));
void main() {
  vec2 q = Q[gl_VertexID];
  vQ = q;
  vec2 side = q * aAt.w;
  if (aMore.z > 0.0) {
    float c = cos(aMore.y), s = sin(aMore.y);
    side = vec2(c, s) * q.x * aMore.z + vec2(-s, c) * q.y * max(aAt.w, 0.54 / uArt);
  }
  vWorld = vec3(aAt.xy + side, aAt.z);
  vColour = aColour; vMore = aMore;
  float k = 1.0 - aAt.z / uHigh;
  gl_Position = vec4(((uMid - uCam) * k + vWorld.xy - uMid) / uHalf, (clamp((4.0 - aAt.z) / 6.0, 0.0, 1.0) * 2.0 - 1.0) * k, k);
}`;

export const PUFF_F = `${HEAD}
in vec2 vQ;
in vec3 vWorld;
flat in vec4 vColour;
flat in vec4 vMore;
out vec4 oColour;
${COMMON}
void main() {
  if (seen(vWorld.xy, 0.4) < 0.05) discard;
  ivec2 p = ivec2(gl_FragCoord.xy) + uOrigin;
  float a = vColour.a;
  if (vMore.z <= 0.0) {
    float r = length(vQ);
    a *= r > 1.0 ? 0.0 : r > 0.72 ? 0.6 : 1.0;
  }
  // Thin smoke is fewer pixels, not paler ones.
  if (weave(p) >= a) discard;
  vec3 light = (roofed(vWorld.xy) ? uIndoor : uSky + uSun) + steps(lamps(vWorld.xy), p);
  oColour = vec4(vColour.rgb * mix(light, vec3(1.0), vMore.x), 0.0);
}`;

export const LIGHT_V = `${HEAD}
layout(location=0) in vec4 aAt;
layout(location=1) in vec4 aColour;
layout(location=2) in vec4 aCone;
uniform vec2 uCam;
uniform vec2 uHalf;
out vec2 vD;
flat out vec4 vAt;
flat out vec4 vColour;
flat out vec4 vCone;
const vec2 Q[6] = vec2[6](vec2(-1,-1), vec2(1,-1), vec2(1,1), vec2(-1,-1), vec2(1,1), vec2(-1,1));
void main() {
  vD = Q[gl_VertexID] * aAt.z;
  vAt = aAt; vColour = aColour; vCone = aCone;
  gl_Position = vec4((aAt.xy + vD - uCam) / uHalf, 0.0, 1.0);
}`;

export const LIGHT_F = `${HEAD}
in vec2 vD;
flat in vec4 vAt;
flat in vec4 vColour;
flat in vec4 vCone;
uniform sampler2D uRows;
out vec4 oColour;
const float RAYS = 256.0;
void main() {
  float r = length(vD);
  if (r > vAt.z) discard;
  float a = atan(vD.y, vD.x);
  int q = int(mod(floor((a / 6.2831853 + 1.0) * RAYS), RAYS));
  float k = texelFetch(uRows, ivec2(q, int(vAt.w)), 0).r + 0.16 > r ? 1.0 : 0.0;
  float f = 1.0 - r / vAt.z;
  k *= f * f * (1.0 + 1.4 / (1.0 + r * r));
  if (vCone.y < 3.0) {
    float off = abs(mod(a - vCone.x + 9.42477796, 6.2831853) - 3.14159265);
    k *= max(1.0 - smoothstep(vCone.y * 0.7, vCone.y, off), 0.35 * (1.0 - smoothstep(0.0, 1.4, r)));
  }
  oColour = vec4(sqrt(vColour.rgb * k / 2.6), 1.0);
}`;

export const FINAL = `${HEAD}
uniform sampler2D uPicture;
uniform vec4 uGrade;
uniform vec4 uHurt;
uniform vec4 uAir;
uniform float uTime;
uniform vec3 uPlace;
uniform vec2 uPixels;
uniform ivec2 uOrigin;
uniform float uLine;
uniform float uLevels;
out vec4 oColour;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mask(ivec2 p) { return texelFetch(uPicture, clamp(p, ivec2(0), textureSize(uPicture, 0) - 1), 0).a; }
void main() {
  // Whole pixels, slid by the part of one the camera stands off the grid.
  ivec2 p = ivec2(floor((gl_FragCoord.xy + uPlace.xy) / uPlace.z));
  vec4 t = texelFetch(uPicture, p, 0);
  vec3 c = t.rgb;
  // A dark line round people and things sets them off from the ground.
  if (uLine > 0.5 && t.a < 0.4 && max(max(mask(p + ivec2(1, 0)), mask(p - ivec2(1, 0))), max(mask(p + ivec2(0, 1)), mask(p - ivec2(0, 1)))) > 0.4) c *= 0.28;
  c *= uGrade.x * vec3(1.0 + 0.09 * uGrade.y, 1.0 + 0.03 * uGrade.z, 1.0 - 0.10 * uGrade.y);
  vec2 q = floor(gl_FragCoord.xy / uPlace.z);
  if (uAir.x > 0.01) {
    float col = q.x + floor(q.y * 0.25), k = h2(vec2(col, 3.0));
    if (k < uAir.x * 0.09 && fract(q.y / 90.0 + uTime * (3.0 + k * 9.0) + k * 77.0) > 0.93) c += 0.13;
  }
  if (uAir.y > 0.01) {
    vec2 f = q + vec2(floor(uTime * 9.0), floor(uTime * 22.0)), i = floor(f / 11.0);
    if (h2(i) < uAir.y * 0.3 && all(lessThan(abs(f - i * 11.0 - floor(vec2(h2(i + 3.0), h2(i + 9.0)) * 10.0)), vec2(0.6)))) c = vec3(0.93, 0.95, 1.0);
  }
  // Shock closes the edges in, a step at a time, with the pulse.
  float rim = length((gl_FragCoord.xy / uPixels - 0.5) * vec2(1.0, 0.92));
  rim = floor(smoothstep(0.3, 0.72, rim) * (0.86 + 0.14 * sin(uTime * uHurt.y)) * 5.0) / 5.0;
  c *= 1.0 - rim * uHurt.x * 0.8;
  c = mix(c, vec3(dot(c, vec3(0.33))), uHurt.x * 0.4);
  c = (c - 0.5) * uHurt.z + 0.5 + uHurt.w;
  if (uLevels > 0.5) {
    const int B[4] = int[4](0, 2, 3, 1);
    ivec2 b = (p + uOrigin) & 1;
    c = floor(c * uLevels + (float(B[b.x + 2 * b.y]) + 0.5) / 4.0) / uLevels;
  }
  oColour = vec4(c, 1.0);
}`;
