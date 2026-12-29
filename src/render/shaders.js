// The shaders. The world is a flat map with heights; things are boxes from
// an eye over the middle; everything lands on one grid of pixels, a voxel to each.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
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

/** The camera, the light, and what is seen; shared by all that is lit. */
const COMMON = `
uniform vec2 uCam;
uniform vec2 uHalf;
uniform ivec2 uOrigin;
uniform vec2 uMid;
uniform float uHigh;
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
/* Whether the player sees a place: yes or no, with a hard edge. */
bool seen(vec2 p, float slack) {
  if (uSeeAll > 0.5) return true;
  vec2 d = p - uEye;
  float r = length(d), a = atan(d.y, d.x);
  int i = int(mod(floor((a / 6.2831853 + 1.0) * VIEWS), VIEWS));
  if (texelFetch(uView, ivec2(i, 0), 0).r + slack < r) return false;
  float off = abs(mod(a - uSight.x + 9.42477796, 6.2831853) - 3.14159265);
  return r < uSight.z || (off < uSight.y && r < uSight.w);
}
vec3 lamps(vec2 p) {
  vec3 l = texture(uLight, (p - uCam) / uHalf * 0.5 + 0.5).rgb;
  l = l * l * 2.6;
  return l / (1.0 + 0.45 * max(l.r, max(l.g, l.b)));
}
/* Light in a few steps, woven where two meet. */
vec3 steps(vec3 l, ivec2 p) {
  float m = max(l.r, max(l.g, l.b));
  if (m < 0.02) return vec3(0.0);
  float q = floor(m * 7.0 + 0.5 + (weave(p) - 0.5) * 0.4) / 7.0;
  return l * (q / m);
}
vec3 shown(vec3 c, vec3 light, vec2 at, ivec2 p, bool s) {
  vec3 o = c * light;
  if (!s) o = mix(vec3(dot(o, vec3(0.3, 0.55, 0.15))), o, 0.35) * vec3(0.36, 0.4, 0.47);
  float f = 1.0 - exp(-(length(at - uEye) + 2.2) * uFog.w);
  f = floor(f * 6.0 + weave(p)) / 6.0;
  return mix(o, uFog.rgb * (s ? 1.0 : 0.42), f);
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
  vec3 c = (n + a * q.x + cross(n, a) * q.y) * max(aHalf.xyz, vec3(0.017));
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
  bool s = alone > -0.5 || seen(vWorld.xy, 0.3);
  if (!s && vColour.a > 0.5) discard;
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
    side = vec2(c, s) * q.x * aMore.z + vec2(-s, c) * q.y * max(aAt.w, 0.017);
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
  if (!seen(vWorld.xy, 0.4)) discard;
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
out vec4 oColour;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mask(ivec2 p) { return texelFetch(uPicture, clamp(p, ivec2(0), textureSize(uPicture, 0) - 1), 0).a; }
void main() {
  // Whole pixels, slid by the part of one the camera stands off the grid.
  ivec2 p = ivec2(floor((gl_FragCoord.xy + uPlace.xy) / uPlace.z));
  vec4 t = texelFetch(uPicture, p, 0);
  vec3 c = t.rgb;
  // A dark line round people and things sets them off from the ground.
  if (t.a < 0.4 && max(max(mask(p + ivec2(1, 0)), mask(p - ivec2(1, 0))), max(mask(p + ivec2(0, 1)), mask(p - ivec2(0, 1)))) > 0.4) c *= 0.28;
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
  oColour = vec4(c, 1.0);
}`;
