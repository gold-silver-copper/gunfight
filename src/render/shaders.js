// The shaders. A pixel's ray walks the same bricks a round does; light comes
// from the sun by a second walk and from lamps through a small light buffer.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp isampler3D;
precision highp usampler3D;
precision highp usampler2D;
precision highp sampler2D;
`;

export const FULL = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** What every lit thing shares: the camera, the light and what is seen. */
const COMMON = `
uniform vec2 uCam;
uniform float uHigh;
uniform vec2 uHalf;
uniform sampler2D uLight;
uniform sampler2D uView;
uniform vec3 uEye;
uniform vec4 uSight;
uniform float uSeeAll;
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uIndoor;
uniform vec4 uFog;
const float VIEWS = 1024.0;
float hash(ivec3 p) {
  uint h = uint(p.x) * 73856093u ^ uint(p.y) * 19349663u ^ uint(p.z) * 83492791u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float((h ^ (h >> 16u)) & 65535u) / 65535.0;
}
float depthOf(float z) { return clamp((4.0 - z) / 6.0, 0.0, 1.0); }
/* How well the player sees a place: 0 not at all, 1 plainly. */
float seen(vec2 p, float slack) {
  if (uSeeAll > 0.5) return 1.0;
  vec2 d = p - uEye.xy;
  float r = length(d);
  float a = atan(d.y, d.x);
  float turns = a / 6.2831853 + 1.0;
  float at = turns * VIEWS;
  float base = floor(at);
  float s = 0.0;
  for (int k = -1; k <= 1; k++) {
    int i = int(mod(base + float(k), VIEWS));
    s += smoothstep(0.0, 0.12, texelFetch(uView, ivec2(i, 0), 0).r + slack - r);
  }
  s /= 3.0;
  float off = abs(mod(a - uSight.x + 9.42477796, 6.2831853) - 3.14159265);
  float cone = 1.0 - smoothstep(uSight.y - 0.06, uSight.y + 0.06, off);
  float round1 = 1.0 - smoothstep(uSight.z - 0.4, uSight.z + 1.0, r);
  float reach = 1.0 - smoothstep(uSight.w * 0.82, uSight.w, r);
  return s * max(round1, cone * reach);
}
vec3 lampLight(vec2 p) {
  vec2 uv = (p - uCam) / uHalf * 0.5 + 0.5;
  vec3 l = texture(uLight, uv).rgb;
  l = l * l * 2.6;
  // Lamps that overlap roll off instead of burning out.
  return l / (1.0 + 0.45 * max(l.r, max(l.g, l.b)));
}
/* What the eye makes of a lit colour at a place. */
vec3 finish(vec3 c, vec2 p, float s, float known) {
  // Bright things ease toward white's edge together, so none loses its colour.
  float top = max(c.r, max(c.g, c.b));
  if (top > 0.55) c *= (0.55 + 0.45 * (1.0 - exp((0.55 - top) / 0.8))) / top;
  float g = dot(c, vec3(0.3, 0.55, 0.15));
  vec3 dim = mix(vec3(g), c, 0.35) * known * vec3(0.86, 0.94, 1.08);
  vec3 o = mix(dim, c, s);
  // Some of the haze hangs between the eye and even the nearest thing.
  float f = 1.0 - exp(-(length(p - uEye.xy) + 2.2) * uFog.w);
  return mix(o, uFog.rgb * mix(0.42, 1.0, s), f);
}`;

/** The way a ray goes through the matter, and what that needs. */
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

export const WORLD = `${HEAD}
uniform usampler2D uGround;
uniform sampler2D uMarks;
uniform sampler2D uNear;
uniform int uQuality;
uniform float uTime;
uniform float uWet;
uniform float uSnow;
uniform vec2 uExtent;
in vec2 vUv;
out vec4 oColour;
${COMMON}
${WALK}
vec3 tone(int row, int m) { return texelFetch(uPalette, ivec2(m, row), 0).rgb; }
/* A material's look on one voxel, by its pattern. */
vec3 look(int m, int pattern, ivec3 v, int axis) {
  vec3 a = tone(0, m), b = tone(1, m), c = tone(2, m);
  float n = hash(v);
  int u = axis == 0 ? v.y : v.x, w = axis == 2 ? v.y : v.z;
  if (pattern == 0) return mix(a, n > 0.5 ? c : b, 0.10);
  if (pattern == 1) return n > 0.82 ? c : n < 0.2 ? b : a;
  if (pattern == 2) {
    int course = w / 3;
    int along = u + ((course & 1) == 1 ? 4 : 0);
    if (w % 3 == 2 || along % 8 == 7) return mix(c, vec3(0.62, 0.62, 0.58), 0.55) * 0.85;
    float k = hash(ivec3(along / 8, course, m));
    return k > 0.7 ? c : k < 0.3 ? b : a;
  }
  if (pattern == 3) {
    int strip = axis == 2 ? v.y : u;
    if (strip % 5 == 4) return b * 0.8;
    float k = hash(ivec3(strip / 5, (axis == 2 ? v.x : v.z) / 11, m));
    return mix(k > 0.6 ? c : a, b, step(0.86, n));
  }
  if (pattern == 4) { int k = u % 4; return k == 0 ? b : k == 2 ? c : a; }
  if (pattern == 5) return (u % 10 == 0 || w % 10 == 0) ? b : a;
  if (pattern == 6) return n > 0.62 ? c : n < 0.4 ? b : a;
  if (pattern == 7) {
    int course = w / 4;
    int along = u + ((course & 1) == 1 ? 8 : 0);
    if (w % 4 == 3 || along % 16 > 14) return b * 0.8;
    return hash(ivec3(along / 16, course, 3)) > 0.5 ? a : c;
  }
  if (pattern == 8) { float k = hash(v / 3); return k > 0.66 ? c : k < 0.33 ? b : a; }
  return ((u + w) & 1) == 0 ? a : mix(a, b, 0.5);
}
/* The ground's surface: turf, asphalt, boards, tiles. */
vec3 groundLook(int g, ivec3 v) {
  vec3 a = texelFetch(uPalette, ivec2(g, 4), 0).rgb, b = texelFetch(uPalette, ivec2(g, 5), 0).rgb, c = texelFetch(uPalette, ivec2(g, 6), 0).rgb;
  float n = hash(v), wide = hash(ivec3(v.xy / 24, 7));
  float soft = hash(ivec3(v.xy / 6, 3));
  if (g == 0) { vec3 k = mix(a, b, soft * 0.7); return n > 0.88 ? c : n < 0.2 ? mix(k, b, 0.6) : mix(k, c, wide * 0.25); }
  if (g == 1 || g == 3) return mix(n > 0.7 ? c : n < 0.35 ? b : a, a, g == 3 ? 0.6 : 0.25) * (0.93 + 0.14 * soft);
  if (g == 2) return mix(a, n > 0.8 ? c : b, 0.35) * (0.94 + 0.1 * wide);
  if (g == 4) return (v.x % 96 == 0 || v.y % 96 == 0) ? b : mix(a, n > 0.6 ? c : b, 0.16);
  if (g == 5) { bool e = v.x % 16 == 0 || v.y % 16 == 0; vec3 k = mix(a, c, hash(ivec3(v.xy / 16, 1)) * 0.4); return e ? mix(k, b, 0.5) : k; }
  if (g == 6) { int s = v.y / 4; float k = hash(ivec3((v.x + s * 17) / 28, s, 2)); return v.y % 4 == 0 || (v.x + s * 17) % 28 == 0 ? b : mix(a, c, k * 0.7); }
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
  return mix(mix(hash(ivec3(q, 21)), hash(ivec3(q + ivec2(1, 0), 21)), f.x), mix(hash(ivec3(q + ivec2(0, 1), 21)), hash(ivec3(q + ivec2(1, 1), 21)), f.x), f.y);
}
void main() {
  vec2 g = uCam + (vUv * 2.0 - 1.0) * uHalf;
  vec3 o = vec3(uCam * RES, uHigh * RES + float(uBase));
  vec3 d = vec3((g - uCam) * RES, -uHigh * RES);
  float len = length(d);
  d = d / len;
  d += vec3(equal(d, vec3(0.0))) * 1e-6;
  float t = max(0.0, (float(uSize.z) - 0.01 - o.z) / d.z);
  ivec3 v; int raw; float at; int axis;
  oColour = vec4(0.02, 0.025, 0.03, 1.0);
  gl_FragDepth = 1.0;
  bool found = walk(o, d, t, 1e6, 220, false, v, raw, at, axis);
  if (!found) {
    // Past the edge of the ground: more of the same, out of sight.
    ivec3 far = ivec3(floor(g * RES), 0);
    float edge = min(min(g.x, g.y), min(uExtent.x - g.x, uExtent.y - g.y));
    vec3 c = groundLook(0, far + ivec3(8192, 8192, 0)) * uSky;
    oColour = vec4(finish(c, g, 0.0, 0.3 * exp(edge * 0.09)), 1.0);
    return;
  }
  vec3 p = o + d * at;
  vec3 w = vec3(p.xy / RES, (p.z - float(uBase)) / RES);
  // Glass on the way tints what is behind it.
  float pane = 0.0;
  { ivec3 gv; int gr; float ga; int gx;
    if (walk(o, d, t, at - 0.01, 90, true, gv, gr, ga, gx)) pane = 1.0; }
  int m = raw & 127;
  vec4 info = texelFetch(uPalette, ivec2(m, 3), 0);
  vec3 n = axis == 0 ? vec3(-sign(d.x), 0.0, 0.0) : axis == 1 ? vec3(0.0, -sign(d.y), 0.0) : vec3(0.0, 0.0, 1.0);
  ivec2 gp = clamp(ivec2(w.xy * 8.0), ivec2(0), textureSize(uGround, 0) - 1);
  uvec2 gr = texelFetch(uGround, gp, 0).rg;
  bool roofed = gr.g > 0u;
  vec3 c;
  float shine = info.r, glow = info.g;
  bool isGround = m == 1 && axis == 2 && (v.z == uBase - 1 || (gr.r == 10u && v.z < uBase - 1));
  if (isGround) {
    c = groundLook(int(gr.r), v);
    if (gr.r == 10u) shine = 0.5;
    if (!roofed) shine = max(shine, uWet * 0.4);
    vec4 k = texture(uMarks, w.xy / uExtent);
    float edge = hash(v) * 0.3;
    if (k.r > 0.12 + edge * 0.6) { c = mix(c, mix(vec3(0.33, 0.05, 0.04), vec3(0.2, 0.02, 0.02), k.r), clamp(k.r * 1.5, 0.0, 0.93)); shine = max(shine, 0.25 * k.r); }
    c = mix(c, vec3(0.06, 0.055, 0.05), clamp(k.g - edge, 0.0, 0.85));
    if (k.b > 0.15 + hash(v + 5) * 0.75) c = mix(vec3(0.62, 0.6, 0.55), vec3(0.42, 0.33, 0.28), k.a) * (0.7 + 0.5 * hash(v + 9));
  } else {
    c = look(m, int(info.a * 255.0 + 0.5), v, axis);
    if ((raw & 128) != 0) c *= hash(v + 3) > 0.45 ? 0.62 : 0.86;
    if (axis == 2 && v.z == uBase + 95) c *= 0.8;
  }
  // The weather lies on what is out of doors and faces up.
  float splash = 0.0;
  if (!roofed && axis == 2) {
    if (uWet > 0.0 && isGround) {
      c *= 1.0 - 0.3 * uWet;
      float deep = smoothstep(0.56, 0.68, smoothNoise(w.xy * 0.55) * 0.7 + smoothNoise(w.xy * 1.9) * 0.3) * uWet;
      c = mix(c, uSky * 0.62, deep * 0.62);
      // Each quarter metre has its own drops, each a ring that opens and goes.
      ivec2 q = ivec2(floor(w.xy * 4.0));
      float beat = uTime * 2.6 + hash(ivec3(q, 5)) * 7.0;
      ivec3 turn = ivec3(q, int(beat));
      if (hash(turn) < uWet * 0.42) {
        vec2 at = (vec2(q) + 0.2 + 0.6 * vec2(hash(turn + 3), hash(turn + 7))) / 4.0;
        float age = fract(beat), ring = abs(length(w.xy - at) - age * 0.10);
        splash = (1.0 - smoothstep(0.012, 0.03, ring)) * (1.0 - age) * (0.35 + deep * 0.5);
      }
    }
    if (uSnow > 0.0) {
      float lies = smoothNoise(w.xy * 0.8) * 0.5 + smoothNoise(w.xy * 3.1) * 0.3 + hash(v) * 0.2;
      float cover = smoothstep(0.62 - uSnow * 0.62, 0.86 - uSnow * 0.62, lies) * (isGround ? 0.92 : 0.96);
      c = mix(c, vec3(0.80, 0.85, 0.92) * (0.94 + 0.08 * hash(v + 2)), cover);
    }
  }
  float s = seen(w.xy - n.xy * 0.02 + n.xy * 0.05, axis == 2 && !isGround ? 0.34 : 0.14);
  // Light: the sky, the sun by its own walk, and the lamps.
  vec3 lit = (roofed ? uIndoor : uSky) * (axis == 2 ? 1.0 : 0.72 + 0.12 * n.y - 0.06 * n.x);
  if (uQuality > 2) {
    // How much of the sky each face sees, by eight short walks.
    vec3 a = axis == 2 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0), b = cross(n, a);
    float open = 0.0;
    for (int k = 0; k < 8; k++) {
      float turn = (float(k) + 0.5) * 0.7853982, low = (k & 1) == 0 ? 0.55 : 1.25;
      vec3 r = normalize(n + (a * cos(turn) + b * sin(turn)) * low);
      ivec3 av; int ar; float aa; int ax;
      open += walk(p + n * 0.4, r, 0.0, 22.0, 22, false, av, ar, aa, ax) ? aa / 22.0 * 0.75 : 1.0;
    }
    open /= 8.0;
    lit *= 0.30 + 0.70 * open;
  } else {
    float near = texture(uNear, w.xy / uExtent).r;
    if (isGround || w.z < 0.6) lit *= mix(1.0, 0.62, near * (isGround ? 1.0 : 0.5));
  }
  float face = dot(n, uSunDir);
  if (uSun.r + uSun.g + uSun.b > 0.02 && face > 0.02) {
    float free = 1.0;
    // Without walls' shadows a roof's would float: then only what is under one is shaded.
    if (uQuality == 0) free = roofed ? 0.0 : 1.0;
    else {
      ivec3 sv; int sr; float sa; int sx;
      vec3 so = p + n * 0.6 + uSunDir * 0.3;
      if (walk(so, uSunDir, 0.0, 420.0, uQuality > 1 ? 110 : 56, false, sv, sr, sa, sx)) free = 0.0;
    }
    if (free > 0.0 && uQuality > 0) {
      // Out over the walls' tops: is there a roof where the ray leaves?
      float up = (2.75 - w.z) / max(0.05, uSunDir.z);
      if (up > 0.0) {
        ivec2 q = clamp(ivec2((w.xy + uSunDir.xy * up) * 8.0), ivec2(0), textureSize(uGround, 0) - 1);
        if (texelFetch(uGround, q, 0).g > 0u) free = 0.0;
      }
    }
    lit += uSun * face * free;
  }
  lit += lampLight(w.xy + n.xy * 0.12) * (axis == 2 ? 1.0 : 0.85);
  c *= lit;
  if (shine > 0.05) c += lit * shine * 0.10 * (0.4 + hash(v / 2));
  c += splash * lit * 0.5;
  c += tone(0, m) * glow * (isGround ? 0.0 : 1.4);
  if (pane > 0.5) c = c * vec3(0.86, 0.94, 0.95) + vec3(0.05, 0.07, 0.075) * lit;
  oColour = vec4(finish(c, w.xy, s, axis == 2 && !isGround ? 0.54 : 0.42), 1.0);
  gl_FragDepth = depthOf(w.z);
}`;

export const BOX_V = `${HEAD}
layout(location=0) in vec4 aAt;
layout(location=1) in vec4 aHalf;
layout(location=2) in vec4 aX;
layout(location=3) in vec4 aZ;
layout(location=4) in vec4 aColour;
uniform vec2 uCam;
uniform float uHigh;
uniform vec2 uHalf;
out vec3 vWorld;
out vec3 vLocal;
flat out vec3 vN;
flat out vec4 vColour;
flat out vec4 vMore;
const vec3 N[6] = vec3[6](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1));
const vec2 Q[6] = vec2[6](vec2(-1,-1), vec2(1,-1), vec2(1,1), vec2(-1,-1), vec2(1,1), vec2(-1,1));
void main() {
  vec3 n = N[gl_VertexID / 6];
  vec2 q = Q[gl_VertexID % 6];
  vec3 a = n.x != 0.0 ? vec3(0,1,0) : vec3(1,0,0);
  vec3 b = cross(n, a);
  vec3 c = (n + a * q.x + b * q.y) * aHalf.xyz;
  vec3 y = cross(aZ.xyz, aX.xyz);
  vec3 w = aAt.xyz + aX.xyz * c.x + y * c.y + aZ.xyz * c.z;
  vN = normalize(aX.xyz * n.x + y * n.y + aZ.xyz * n.z);
  vWorld = w;
  vLocal = c;
  vColour = aColour;
  vMore = vec4(aAt.w, aHalf.w, aX.w, aZ.w);
  float k = uHigh - w.z;
  gl_Position = vec4((w.xy - uCam) * uHigh / uHalf, (clamp((4.0 - w.z) / 6.0, 0.0, 1.0) * 2.0 - 1.0) * k, k);
}`;

export const BOX_F = `${HEAD}
in vec3 vWorld;
in vec3 vLocal;
flat in vec3 vN;
flat in vec4 vColour;
flat in vec4 vMore;
uniform usampler2D uGround;
out vec4 oColour;
${COMMON}
void main() {
  float glow = vMore.x, alone = vMore.y, pattern = vMore.z, fade = vMore.w;
  ivec3 v = ivec3(floor(vLocal * 32.0 + 64.0));
  float s = alone > 0.5 ? 1.0 : seen(vWorld.xy, 0.4);
  if (fade < 0.99 && hash(ivec3(gl_FragCoord.xy, 1)) > fade) discard;
  if (alone < 0.5 && s < 0.03 && alone > -0.5) discard;
  vec3 c = vColour.rgb;
  float n = hash(v);
  if (pattern > 0.5 && pattern < 1.5) { float k = hash(v / 3 + 11); c *= k > 0.66 ? 1.28 : k > 0.4 ? 0.62 : 1.0; }
  else if (pattern > 1.5 && pattern < 2.5) c *= ((v.x / 3 + v.z / 3) & 1) == 0 ? 0.7 : 1.15;
  else if (pattern > 2.5) { if ((v.z / 3) % 3 == 1) c = vec3(0.86, 0.88, 0.82); }
  c *= 0.93 + 0.14 * n;
  ivec2 gp = clamp(ivec2(vWorld.xy * 8.0), ivec2(0), textureSize(uGround, 0) - 1);
  bool roofed = texelFetch(uGround, gp, 0).g > 0u;
  float up = 0.62 + 0.38 * max(0.0, vN.z) + 0.1 * vN.y;
  vec3 lit = (roofed ? uIndoor : uSky + uSun * max(0.15, dot(vN, uSunDir)) * 0.75) * up + lampLight(vWorld.xy) * (0.7 + 0.3 * vN.z);
  c = c * lit + vColour.rgb * glow;
  oColour = vec4(finish(c, vWorld.xy, alone < -0.5 ? s : 1.0, 0.36), 1.0);
  gl_FragDepth = depthOf(vWorld.z);
}`;

/* What stands in the sun darkens the ground behind it. */
export const SHADE_V = `${HEAD}
layout(location=0) in vec4 aAt;
layout(location=1) in vec4 aHalf;
layout(location=2) in vec4 aX;
layout(location=3) in vec4 aZ;
uniform vec2 uCam;
uniform float uHigh;
uniform vec2 uHalf;
uniform vec3 uSunDir;
out vec2 vGround;
const vec3 N[6] = vec3[6](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1));
const vec2 Q[6] = vec2[6](vec2(-1,-1), vec2(1,-1), vec2(1,1), vec2(-1,-1), vec2(1,1), vec2(-1,1));
void main() {
  vec3 n = N[gl_VertexID / 6];
  vec2 q = Q[gl_VertexID % 6];
  vec3 a = n.x != 0.0 ? vec3(0,1,0) : vec3(1,0,0);
  vec3 c = (n + a * q.x + cross(n, a) * q.y) * aHalf.xyz;
  vec3 w = aAt.xyz + aX.xyz * c.x + cross(aZ.xyz, aX.xyz) * c.y + aZ.xyz * c.z;
  w.xy -= uSunDir.xy / max(0.2, uSunDir.z) * max(0.0, w.z);
  w.z = 0.02;
  vGround = w.xy;
  float k = uHigh - w.z;
  gl_Position = vec4((w.xy - uCam) * uHigh / uHalf, (clamp((4.0 - w.z) / 6.0, 0.0, 1.0) * 2.0 - 1.0) * k, k);
}`;

export const SHADE_F = `${HEAD}
in vec2 vGround;
uniform usampler2D uGround;
uniform vec3 uSunDir;
uniform float uDeep;
out vec4 oColour;
${WALK}
void main() {
  ivec2 q = clamp(ivec2(vGround * 8.0), ivec2(0), textureSize(uGround, 0) - 1);
  if (texelFetch(uGround, q, 0).g > 0u) discard;
  // Where the sun does not reach anyway there is nothing to take away.
  ivec3 v; int r; float t; int x;
  if (walk(vec3(vGround * RES, float(uBase) + 0.5), uSunDir, 0.0, 420.0, 90, false, v, r, t, x)) discard;
  oColour = vec4(0.0, 0.0, 0.01, uDeep);
}`;

/* The brightest of the picture, gathered and spread. */
export const BLOOM = `${HEAD}
in vec2 vUv;
uniform sampler2D uPicture;
uniform vec2 uStep;
uniform float uFirst;
out vec4 oColour;
void main() {
  vec3 s = vec3(0.0);
  const float W[5] = float[5](0.227, 0.195, 0.122, 0.054, 0.016);
  for (int k = -4; k <= 4; k++) {
    vec3 c = texture(uPicture, vUv + uStep * float(k)).rgb;
    if (uFirst > 0.5) c *= smoothstep(0.93, 1.0, max(c.r, max(c.g, c.b)));
    s += c * W[abs(k)];
  }
  oColour = vec4(s, 1.0);
}`;

export const PUFF_V = `${HEAD}
layout(location=0) in vec4 aAt;
layout(location=1) in vec4 aColour;
layout(location=2) in vec4 aMore;
uniform vec2 uCam;
uniform float uHigh;
uniform vec2 uHalf;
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
    side = vec2(c, s) * q.x * aMore.z + vec2(-s, c) * q.y * aAt.w;
  }
  vec3 w = vec3(aAt.xy + side, aAt.z);
  vWorld = w; vColour = aColour; vMore = aMore;
  float k = uHigh - w.z;
  gl_Position = vec4((w.xy - uCam) * uHigh / uHalf, (clamp((4.0 - w.z) / 6.0, 0.0, 1.0) * 2.0 - 1.0) * k, k);
}`;

export const PUFF_F = `${HEAD}
in vec2 vQ;
in vec3 vWorld;
flat in vec4 vColour;
flat in vec4 vMore;
out vec4 oColour;
${COMMON}
void main() {
  float s = seen(vWorld.xy, 0.6);
  if (s < 0.02) discard;
  float a;
  if (vMore.z > 0.0) a = (1.0 - vQ.y * vQ.y) * smoothstep(1.0, 0.2, abs(vQ.x));
  else {
    float r = length(vQ);
    ivec2 cell = ivec2(floor(vWorld.xy * 10.0));
    float n = hash(ivec3(cell, int(vMore.y * 97.0)));
    a = smoothstep(1.0, 0.35 + 0.35 * n, r);
  }
  vec3 c = vColour.rgb * mix(uSky + uSun * 0.5 + lampLight(vWorld.xy), vec3(1.0), vMore.x);
  oColour = vec4(c, vColour.a * a * s);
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
  float at = (a / 6.2831853 + 1.0) * RAYS;
  float k = 0.0;
  for (int i = -1; i <= 1; i++) {
    int q = int(mod(floor(at) + float(i), RAYS));
    k += smoothstep(-0.05, 0.12, texelFetch(uRows, ivec2(q, int(vAt.w)), 0).r + 0.14 - r);
  }
  k /= 3.0;
  float f = 1.0 - r / vAt.z;
  k *= f * f * (1.0 + 1.4 / (1.0 + r * r));
  if (vCone.y < 3.0) {
    float off = abs(mod(a - vCone.x + 9.42477796, 6.2831853) - 3.14159265);
    k *= max(1.0 - smoothstep(vCone.y * 0.55, vCone.y, off), 0.35 * (1.0 - smoothstep(0.0, 1.4, r)));
  }
  oColour = vec4(sqrt(vColour.rgb * k / 2.6), 1.0);
}`;

export const FINAL = `${HEAD}
in vec2 vUv;
uniform sampler2D uPicture;
uniform sampler2D uBloom;
uniform float uGlow;
uniform vec4 uGrade;
uniform vec4 uHurt;
uniform vec4 uAir;
uniform float uTime;
uniform vec2 uPixels;
out vec4 oColour;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 c = texture(uPicture, vUv).rgb + texture(uBloom, vUv).rgb * uGlow;
  // Exposure, warmth and green, contrast.
  c *= uGrade.x;
  c *= vec3(1.0 + 0.10 * uGrade.y, 1.0 + 0.04 * uGrade.z, 1.0 - 0.12 * uGrade.y);
  float g = dot(c, vec3(0.3, 0.55, 0.15));
  c = mix(vec3(g), c, uGrade.w);
  c = c / (1.0 + 0.22 * c) * 1.12;
  // Rain and snow, out of doors only by how the caller sets them.
  if (uAir.x > 0.01) {
    // Seen from above, drops fall away toward the middle of the picture.
    vec2 q = (vUv - 0.5) * uPixels;
    float ray = floor(atan(q.y, q.x) * 95.0), far = length(q);
    float drop = fract(far / 520.0 + uTime * (1.5 + h2(vec2(ray, 1.0))) + h2(vec2(ray, 7.0)));
    if (h2(vec2(ray, 3.0)) < uAir.x * 0.5) c += vec3(0.13, 0.15, 0.17) * smoothstep(0.955, 1.0, drop) * smoothstep(40.0, 420.0, far);
  }
  if (uAir.y > 0.01) {
    for (int k = 0; k < 4; k++) {
      float size = 7.0 + 4.0 * float(k);
      vec2 q = vUv * uPixels / size;
      q += vec2(sin(uTime * 0.6 + float(k) * 2.0) * 1.1 + uTime * 0.5, uTime * (0.5 + float(k) * 0.35));
      vec2 i = floor(q), at = 0.3 + 0.4 * vec2(h2(i + 3.1), h2(i + 8.7));
      if (h2(i + float(k) * 9.0) < uAir.y * 0.035) c += 0.42 * (1.0 - smoothstep(0.08, 0.17, length(fract(q) - at)));
    }
  }
  vec2 e = (vUv - 0.5) * vec2(1.0, 0.92);
  float rim = smoothstep(0.32, 0.74, length(e));
  // Shock closes the edges in with the pulse; a flash lifts everything.
  float beat = 0.5 + 0.5 * sin(uTime * uHurt.y);
  c *= 1.0 - rim * (0.16 + uHurt.x * (0.62 + 0.2 * beat));
  c = mix(c, vec3(dot(c, vec3(0.33))), uHurt.x * 0.45);
  c += uHurt.w;
  c = pow(max(c, 0.0), vec3(0.4545 * 1.9 * uHurt.z));
  oColour = vec4(c, 1.0);
}`;
