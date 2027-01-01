/*
 * The places the car can stand in, as shader text. Replaceable parts: car-live.js knows only the names below. This file has the bare evening; car-place-harbor.js adds the harbor when somebody wants to see it.
 *
 *   vec3 sky(vec3 d)                      what the camera sees above the horizon
 *   vec3 mirrored(vec3 d, float w)        what paint and glass mirror above the horizon; w: how far a pixel spreads, so no edge flickers
 *   void ground(vec2 p, float foot, ...)  the surface it stands on
 *   vec3 mirroredLow(vec3 d)              what the wet ground mirrors
 *   vec3 STRIP                            the long soft light overhead
 *   float haze(float far)                 how much the distance swallows
 *   vec3 SUN, sunAt()                     a low sun as a light of its own: strength and direction; no sun: 0
 *   vec3 spark(vec3 d, float w)           the disc of that sun as a clear mirror shows it
 *   bool beyond(vec3 o, vec3 d, ...)      true where the ground has ended (far): with the color that is seen there
 *
 * pictures: { uniform name: file } for places that need some. far stands behind the dice of car-live.js and may use them.
 *
 * This one is a bare evening: navy to a warm glow low on the left, mist, wet ground. It stays with the camera, the car turns in it.
 * The same formulas draw the still pictures in tools/car-build/real.wgsl.
 */
window.GlossPlaces = (function () {
  const camera = { dist: 10.5, eye: 1.24, aim: 0.8 };
  const base = `
uniform vec2 F; // where the camera looks, along the ground
vec2 side() { return vec2(-F.y, F.x); }
float turned(vec3 d) { return atan(dot(d.xz, side()), dot(d.xz, F)); }
float h2(vec2 p) { ivec2 q = ivec2(floor(p)); uint x = (uint(q.x) * 73856093u) ^ (uint(q.y) * 19349663u); x = (x ^ (x >> 13u)) * 1274126177u; x ^= x >> 16u; x *= 2654435769u; return float((x >> 8u) & 0xffffffu) / 16777216.0; }
float vn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p, int n) { float a = 0.5, s = 0.0, w = 0.0; for (int i = 0; i < n; i++) { s += a * vn(p); w += a; p = mat2(1.62, 1.18, -1.18, 1.62) * p + 7.13; a *= 0.5; } return s / w; }
float sst(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }

`;
  // wet concrete: large slabs, puddles, a thin skin of water nearly everywhere near the car. NEAR, ROUGH, SKIN: how much wetter it is round the car, how rough its damp parts are, how much of the stone's relief shows through
  const stone = `
float relief(vec2 g, float foot) { return 0.0038 * vn(g * 7.0) * sst(0.25, 0.04, foot) + 0.0015 * vn(g * 27.0) * sst(0.07, 0.012, foot) + 0.00055 * vn(g * 96.0) * sst(0.02, 0.003, foot); }
void ground(vec2 p, float foot, out vec3 n, out vec3 alb, out float rough, out float broken, out float f0) {
  vec2 g = vec2(dot(p, side()), dot(p, F)) * mat2(0.9945, -0.1045, 0.1045, 0.9945), sl = vec2(3.9, 2.9);
  float row = floor(g.y / sl.y); vec2 q = vec2(g.x / sl.x + 0.5 * (row - 2.0 * floor(row / 2.0)), g.y / sl.y), id = floor(q), jd = (0.5 - abs(fract(q) - 0.5)) * sl; float j = min(jd.x, jd.y), joint = sst(0.0065, 0.0025, j), lip = sst(0.05, 0.0, j);
  vec2 lie = (vec2(h2(id + 3.0), h2(id + 17.0)) - 0.5) * 0.007; float big = fbm(g * 0.36 + vec2(2.2, 6.4), 5), mid = fbm(g * 1.9 + 11.0, 4), low = big + NEAR * exp(-dot(p, p) * 0.085) + 0.16 * (mid - 0.5) + 0.05 * (h2(id + 41.0) - 0.5) + 0.035 * lip;
  float wet = sst(0.36, 0.56, low), pool = sst(0.594, 0.622, low), dry = sst(0.40, 0.30, low), rim = sst(0.020, 0.0, abs(low - 0.585)) * (1.0 - pool);
  float e = max(0.0025, foot * 0.5), h0 = relief(g, foot); vec2 slope = vec2(relief(g + vec2(e, 0), foot) - h0, relief(g + vec2(0, e), foot) - h0) / e * mix(1.0, SKIN, wet) * (1.0 - 0.985 * pool) + lie + pool * (vec2(vn(g * 5.0 + 3.0), vn(g * 5.0 + 19.0)) - 0.5) * 0.006;
  vec3 gn = normalize(vec3(-slope.x, 1.0, -slope.y)); vec2 w = side() * gn.x + F * gn.z; n = normalize(vec3(w.x, gn.y, w.y));
  float fine = mix(0.5, vn(g * 190.0), sst(0.012, 0.002, foot)), stone = mix(0.5, vn(g * 61.0), sst(0.03, 0.006, foot)), stain = fbm(g * vec2(0.9, 0.5) + 31.0, 4);
  alb = vec3(0.205, 0.197, 0.184) * (0.62 + 0.42 * mid + 0.30 * stain) * (0.82 + 0.22 * fine + 0.14 * stone) * mix(1.0, 0.40, wet) * mix(1.0, 0.62, pool) * (1.0 + 0.22 * rim + 0.18 * dry) * (1.0 - 0.80 * joint);
  rough = mix(mix(0.62, ROUGH, wet), 0.105, pool) + 0.07 * (mid - 0.5) * (1.0 - pool); broken = 0.40 * wet * (1.0 - 0.6 * pool); f0 = mix(0.030, 0.021, wet);
}
`;
  const evening = `
const float NEAR = 0.085, ROUGH = 0.185, SKIN = 0.15; const vec3 SUN = vec3(0); vec3 sunAt() { return vec3(0, 1, 0); } vec3 spark(vec3 d, float w) { return vec3(0); }
const vec3 STRIP = vec3(9.6, 11.16, 12.96);
float warmth(float a) { float l = 0.10 + 0.36 * sst(-3.10, -2.25, a) + 0.14 * sst(-1.90, -1.55, a) - 0.30 * sst(-1.62, -1.15, a) + 0.61 * sst(-0.60, -0.05, a); return a > 1.6 ? 0.10 * sst(2.35, 2.95, a) : l * sst(1.35, 0.35, a); }
float ridge(float a) { vec2 d = vec2(cos(a), sin(a)); return 0.010 + 0.011 * vn(d * 2.6 + 23.0) + 0.0016 * vn(d * 7.0 + 61.0); }
vec3 evening(float a, float e, float mist) {
  float b = a + 0.25; vec3 c = mix(vec3(0.0100, 0.0300, 0.0470), vec3(0.0020, 0.0068, 0.0165), sst(0.0, 0.30, e));
  c += vec3(1.15, 0.42, 0.120) * exp(-b * b * 11.0) * exp(-e * 27.0) + vec3(0.150, 0.056, 0.030) * exp(-b * b * 5.0) * exp(-e * 11.0) + vec3(0.008, 0.010, 0.017) * exp(-b * b * 1.2) * exp(-e * 4.0);
  return mix(c, c * 0.70 + vec3(0.016, 0.024, 0.030), exp(-e * 26.0) * mist * 0.7);
}
vec3 sky(vec3 d) { float a = turned(d), e = max(d.y, 0.0); return evening(a, e, sst(0.30, 0.75, fbm(vec2(a * 3.1 + 4.0, e * 17.0), 4))); }
/* what stands round the car but not in the picture: a low warm sky that begins at the sunset and thins out behind the viewer, cool dusk above it and on the right */
vec3 around(float a, float e, float w0) {
  float w = warmth(a), ahead = sst(-0.75, -0.05, a) * sst(2.2, 1.2, a), low = exp(-e * 21.0), mid = exp(-e * 9.0);
  vec3 c = vec3(6.2, 2.35, 0.70) * low * w * mix(1.0, 0.62, ahead) + vec3(1.05, 0.50, 0.30) * mid * w * mix(1.0, 1.70, ahead);
  c += (vec3(0.50, 1.02, 1.45) * mid * (1.0 - w) + vec3(0.20, 0.45, 0.74) * sst(0.02, 0.30, e) * mix(1.0, 0.15, ahead)) * sst(1.05, 0.50, e);
  float g = ridge(a); return mix(vec3(0.34, 0.165, 0.095) * w + vec3(0.030, 0.058, 0.082), c, sst(g - 0.007 - w0, g + 0.009 + w0, e));
}
vec3 mirrored(vec3 d, float w) { float a = turned(d), e = max(d.y, 0.0); return evening(a, e, 0.45) + around(a, e, w); }
/* the wet ground lies low, so it catches only a trace of what stands around */
vec3 mirroredLow(vec3 d) { float a = turned(d), e = max(d.y, 0.0); return evening(a, e, 0.45) + 0.10 * around(a, e, 0.0); }

float haze(float far) { float q = max(0.0, far - 12.0) / 13.0; return 1.0 - exp(-q * q); }
vec3 hazeColor(vec3 d) { return sky(normalize(vec3(d.x, 0.0001, d.z))); }

`;
  return { base, stone, camera, minimal: { glsl: base + evening + stone, far: `bool beyond(vec3 o, vec3 d, float px, int n, out vec3 c) { c = vec3(0); return false; }
` } };
})();
