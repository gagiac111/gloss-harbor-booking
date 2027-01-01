/*
 * The real harbor at dusk, the second place (the names are explained in car-place.js). Loaded only when it is shown.
 * Sky, shore and water come from one photograph, prepared by tools/car-build/harbor.mjs (source and licence: tools/car-build/SOURCES.txt). It is not Milford, and nothing may say it is.
 * The pier is drawn: the same wet concrete, ending in a low kerb 8.6 m behind the car.
 */
GlossPlaces.harbor = {
  // how the evening darkens towards the headline, and the color of the page above it: the same as .stage-view::before and ::after in booking.css, which do it for the saved picture
  shade: { wide: [0.4157, 0.3137, 0.2549, 0, 0.5451, 0.4275, 0.3529, 0.26, 1.0, 1.0, 1.0, 0.5, 0.0196, 0.0588, 0.102], tall: [0.4549, 0.3451, 0.2824, 0, 0.5882, 0.4667, 0.3922, 0.34, 1.0, 1.0, 1.0, 0.56, 0.0196, 0.0588, 0.102] },
  pictures: { uSky: "/static/brand/place-harbor-soft.png?2", uView: "/static/brand/place-harbor-view.webp?2", uRound: "/static/brand/place-harbor-round.webp?3" },
  glsl: GlossPlaces.base + `
const float NEAR = 0.0, ROUGH = 0.34, SKIN = 0.45; const vec3 STRIP = vec3(3.6, 4.19, 4.86), SUN = vec3(0.559, 0.236, 0.063);
uniform sampler2D uSky, uView, uRound; // how they lie on the sky: see harbor.mjs
vec3 sunAt() { float a = -0.20071, e = 0.17671; vec2 g = F * cos(a) + side() * sin(a); return vec3(g.x * cos(e), sin(e), g.y * cos(e)); }
vec3 round_(float a, float e, bool low) { float q = 1.0 - sqrt(clamp(e / (PI * 0.5), 0.0, 1.0)), y = low ? mix(160.5, 255.5, q) : mix(0.5, 159.5, q); return 16.0 * pow(textureLod(uRound, vec2(a / (2.0 * PI) + 0.5, y / 256.0), 0.0).rgb, vec3(2.5)); }
vec3 even(vec2 q) { // the bare sky, read with a soft curve
  vec2 n = vec2(64.0, 36.0), p = q * n - 0.5, i = floor(p), f = p - i, a = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, b = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0, c = (-3.0 * f * f * f + 3.0 * f * f + 3.0 * f + 1.0) / 6.0, e = f * f * f / 6.0, u = a + b, v = c + e, A = clamp((i - 0.5 + b / u) / n, 0.5 / n, 1.0 - 0.5 / n), B = clamp((i + 1.5 + e / v) / n, 0.5 / n, 1.0 - 0.5 / n);
  vec3 t = (textureLod(uSky, A, 0.0).rgb * u.x + textureLod(uSky, vec2(B.x, A.y), 0.0).rgb * v.x) * u.y + (textureLod(uSky, vec2(A.x, B.y), 0.0).rgb * u.x + textureLod(uSky, B, 0.0).rgb * v.x) * v.y; return 4.0 * t * t; }
vec3 seen(vec3 d) { // as the camera sees it: sharp ahead, coarse elsewhere
  float a = turned(d), e = asin(clamp(d.y, -1.0, 1.0)), g = degrees(e), near = sst(39.0, 36.0, abs(degrees(a))) * sst(35.5, 32.0, g); vec3 c = near < 1.0 ? round_(a, e, true) : vec3(0); if (near <= 0.0) return c;
  float q = g < 10.0 ? (g + 5.0) / 15.0 * 0.61111 : 0.61111 + (g - 10.0) / 26.0 * 0.38889; vec3 t = textureLod(uView, vec2(degrees(a) / 80.0 + 0.5, 1.0 - clamp(q, 0.001, 0.999)), 0.0).rgb; return mix(c, 8.0 * t * t * even(vec2(degrees(a) / 80.0 + 0.5, (36.0 - g) / 41.0)), near); }
float off(vec3 d) { vec3 q = d - sunAt(); return dot(q, q); } // squared angle to the sun
vec3 glow(float k, float w) { float s = 1.0 / (1.0 + 11000.0 * w * w); return vec3(4.2, 2.7, 1.3) * s * exp(-k * 11000.0 * s) + vec3(1.05, 0.56, 0.20) * exp(-sqrt(k) * 30.0); }
vec3 sky(vec3 d) { return seen(d) + glow(off(d), 0.0); }
vec3 mirrored(vec3 d, float w) { return round_(turned(d), asin(clamp(d.y, 0.0, 1.0)), false) + glow(off(d), w * 0.5); }
vec3 mirroredLow(vec3 d) { return seen(d) + glow(off(d), 0.0); }
vec3 spark(vec3 d, float w) { float s = 1.0 / (1.0 + 9070.0 * 0.25 * w * w); return vec3(90) * s * exp(-off(d) * 9070.0 * s); }
float haze(float far) { return 0.0; }
vec3 hazeColor(vec3 d) { return vec3(0); }
` + GlossPlaces.stone,
  far: `
const float EDGE = 8.6; const vec2 KERB = vec2(0.34, 0.19); // where the pier ends; width and height of the kerb
bool beyond(vec3 o, vec3 d, float px, int n, out vec3 c) {
  vec2 ax = normalize(F + side() * 0.085); float oe = dot(o.xz, ax), de = dot(d.xz, ax), far = -o.y / d.y; c = vec3(0); if (oe + de * far < EDGE - KERB.x) return false;
  vec2 lo = (vec2(EDGE - KERB.x, -2.0) - vec2(oe, o.y)) / vec2(de, d.y), hi = (vec2(EDGE, KERB.y) - vec2(oe, o.y)) / vec2(de, d.y), a = min(lo, hi), b = max(lo, hi); float t = max(a.x, a.y); if (t > min(b.x, b.y)) { c = sky(d); return true; }
  bool top = a.y > a.x; vec3 p = o + d * t, m = top ? vec3(0, 1, 0) : vec3(-ax.x, 0, -ax.y); float e = dot(p.xz, ax) - EDGE + KERB.x, l = dot(p.xz, vec2(-ax.y, ax.x)), worn = sst(0.030, 0.0, KERB.y - p.y) * sst(0.030, 0.0, e); vec2 q = vec2(l, p.y * 1.7 + e);
  vec3 gn = normalize(m + (vec3(0, 1, 0) - vec3(ax.x, 0, ax.y)) * worn * 0.9 + (vec3(vn(q * 24.0), vn(q * 24.0 + 9.0), vn(q * 24.0 + 21.0)) - 0.5) * 0.16), alb = vec3(0.155, 0.148, 0.137) * (0.45 + 0.75 * fbm(q * vec2(2.2, 9.0), 5)) * (0.72 + 0.42 * fbm(vec2(l * 5.0, 3.0), 3)) * (1.0 - 0.6 * sst(0.012, 0.004, abs(fract(l / 2.4) - 0.5) * 2.4));
  for (int i = 0; i < n; i++) { vec3 u = cosine(gn), h = ggx(gn, 0.14), r = reflect(d, h); u.y = abs(u.y); r.y = abs(r.y); float f = schlick(max(dot(h, -d), 0.0), 0.03); c += alb * (1.0 - f) * mirrored(u, 0.0) + f * mirrored(r, 0.0); }
  c = c / float(n) + sunLit(gn, -d, alb, vec3(0.03), 0.14); return true; }
`,
};
