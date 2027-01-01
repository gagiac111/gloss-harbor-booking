/*
 * The paint check: one car, split down its centre line, with the same inspection lamp over the same
 * spot on each side. The left half carries the hairline scratches tunnel brushes leave, the right half does not.
 *
 * The camera never moves, so the car is a finished picture. Next to it lies a map that says, for every point, which way
 * the sheet metal faces and how far away it is (made by tools/point-clips/film: `film.mjs plate`, `lamp-pack.mjs`).
 * With both, the mirror image of the lamp, its glow and every scratch are worked out exactly, on a single rectangle.
 * The camera stands on the centre line and the car is the same on both sides, so the map only holds the left half.
 * The lamps follow the pointer and wander by themselves when nobody is steering. At rest nothing is drawn. Some way out of view
 * the whole graphics context is given back and the saved picture under the canvas stands in; it is built again on the way back.
 */
window.GlossInspect = (function () {
  const VERSION = "4", calm = window.matchMedia("(prefers-reduced-motion: reduce)"), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const HALF = [0.172, 0.058], REACH = 0.62, SKY = 0.42; // half the size of the lamp's panel, and how far it is held over the paint, in metres

  const VS = `#version 300 es
uniform vec4 fit; out vec2 v; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0, 1); v = vec2(p.x, -p.y) * fit.xy * 0.5 + 0.5 + fit.zw; }`;
  const FS = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
in vec2 v; out vec4 o; uniform sampler2D pic, made; uniform usampler2D map; uniform vec3 eye, right_, up_, ahead, lampC, lampA, lampB, lampN; uniform vec4 lens; uniform float on, sky, blur;
const float PI = 3.14159265;
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
vec3 facing(uvec4 t) { vec2 e = vec2(t.xy) / 4095.0 * 2.0 - 1.0; vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float k = max(-n.z, 0.0); n.x += n.x >= 0.0 ? -k : k; n.y += n.y >= 0.0 ? -k : k; return n; }
// the film's own curve, both ways: the picture goes back to light, the lamp is added, and it is developed again
vec3 light(vec3 c) { vec3 y = min(pow(c, vec3(2.2)), vec3(0.985)); vec3 a = 2.51 - 2.43 * y, b = 0.03 - 0.59 * y; return (-b + sqrt(b * b + 4.0 * a * 0.14 * y)) / (2.0 * a); }
vec3 film(vec3 x) { return pow(clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0), vec3(1.0 / 2.2)); }
// the lamp as the paint mirrors it: two rows of eight LEDs in a soft glow; its housing stays in the dark. q in metres from its middle, s how soft
float panel(vec2 q, float s) {
  vec2 b = vec2(${HALF[0].toFixed(3)}, ${HALF[1].toFixed(3)}), e = abs(q) - b + 0.012; float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.012, near = smoothstep(0.075, -0.060, d); if (near <= 0.0) return 0.0;
  vec2 cell = 2.0 * b * vec2(0.94, 0.86) / vec2(8.0, 2.0), g = q / cell + vec2(4.0, 1.0), f = (fract(g) - 0.5) * cell; float r = length(f), on_ = step(abs(g.x - 4.0), 4.0) * step(abs(g.y - 1.0), 1.0), R = 0.0066, w = max(s, 0.0009), k = R * R / (R * R + w * w * 0.9);
  return 1.5 * near * near + on_ * (190.0 * k * smoothstep(R + w, R - w, r) + 9.0 * exp(-r * r / (0.00010 + w * w))); }
// hairline scratches: each one is a tiny mirror along its length, so only those that lie across the way to the lamp light up. That is why they look like rings
float web(vec2 q, vec2 t, float foot, float flat_) {
  float r = length(t), phi = atan(t.y, t.x), K = 24.0, st = PI / K, k0 = floor(phi / st + 0.5), sum = 0.0; if (r > 0.62) return 0.0;
  for (int j = -2; j <= 2; j++) { float k = k0 + float(j), kk = mod(k, K), a = k * st; vec2 ac = vec2(cos(a), sin(a)), al = vec2(-ac.y, ac.x); float off = r * sin(phi - a), lit = exp(-off * off / 0.00075); if (lit < 0.03) continue;
    vec2 w = q + 0.011 * vec2(vn(q * 6.0 + kk * 3.7) - 0.5, vn(q * 6.0 + kk * 5.1 + 50.0) - 0.5);
    for (int m = 0; m < 2; m++) { float f = (m == 0 ? 150.0 : 310.0) + 13.0 * h2(vec2(kk, 77.0)), x = dot(w, ac) * f, id = floor(x), s = dot(w, al), one = h2(vec2(id, kk + 9.0 * float(m))), here = smoothstep(0.48, 0.64, vn(vec2(id * 7.31 + kk * 91.0, s * (7.0 + 15.0 * one)))), wd = max(0.050, foot * f * 0.62); sum += lit * here * smoothstep(wd, wd * 0.15, abs(x - id - 0.35 - 0.3 * one)) * (0.050 / wd) * (0.20 + 0.80 * one * one * one) * (m == 0 ? 1.0 : 0.8); } }
  return sum; }
void main() {
  vec3 seen = texture(pic, v).rgb; float m = texture(made, v).r, paint = smoothstep(0.78, 0.94, m), other = smoothstep(0.44, 0.60, m) * (1.0 - paint), car = smoothstep(0.08, 0.28, m); vec3 c = light(seen);
  // a gap between two panels is painted inside as well, but no lamp shines into it: it is much darker than what lies round it
  float round_ = dot(light(textureLod(pic, v, blur).rgb), vec3(0.3, 0.6, 0.1)), open_ = smoothstep(0.22, 0.62, dot(c, vec3(0.3, 0.6, 0.1)) / max(round_, 1e-4)); paint *= open_; other *= open_;
  if (on > 0.0 && m > 0.40) {
    ivec2 S = textureSize(map, 0); vec2 at = clamp(vec2(1.0 - abs(v.x * 2.0 - 1.0), v.y) * vec2(S) - 0.5, vec2(0), vec2(S) - 1.001); ivec2 i = ivec2(at); vec2 f = at - vec2(i); uvec4 a = texelFetch(map, i, 0), b = texelFetch(map, i + ivec2(1, 0), 0), d = texelFetch(map, i + ivec2(0, 1), 0), e = texelFetch(map, i + ivec2(1, 1), 0);
    vec3 na = normalize(facing(a)), nb = normalize(facing(b)), nd = normalize(facing(d)), ne = normalize(facing(e)), n = mix(mix(na, nb, f.x), mix(nd, ne, f.x), f.y); float even_ = smoothstep(0.9925, 0.9985, min(min(dot(na, nb), dot(na, nd)), min(dot(na, ne), dot(nb, nd)))); n = normalize(n); float far = lens.z + lens.w * mix(mix(float(a.z), float(b.z), f.x), mix(float(d.z), float(e.z), f.x), f.y);
    vec2 s = v * 2.0 - 1.0; vec3 V = -normalize(ahead + (s.x + lens.x) * right_ + (-s.y + lens.y) * up_), p = eye - V * far; float side = p.z > 0.0 ? 1.0 : 0.0, k = p.z < 0.0 ? -1.0 : 1.0; p.z *= k; V.z *= k; // both halves are worked out as the left one, and the map shows that one
    vec2 peel = vec2(vn(p.xz * 130.0 + p.y * 90.0), vn(p.xz * 130.0 + p.y * 90.0 + 31.0)) - 0.5; vec3 nn = normalize(n + vec3(peel.x, 0.0, peel.y) * 0.0016);
    vec3 R = reflect(-V, nn), L = lampC - p; float D = length(L); L /= D; vec3 H = normalize(L + V), T = H - n * dot(H, n); float c1 = clamp(dot(V, n), 0.0, 1.0), fr = 0.042 + 0.958 * pow(1.0 - c1, 5.0), nl = max(dot(n, L), 0.0), E = nl * 0.42 / (D * D) * max(dot(-L, lampN), 0.0);
    float go = dot(R, lampN), t = dot(-L * D, lampN) / min(go, -1e-3) * -1.0; vec3 q3 = p - R * t - lampC; t = dot(lampC - p, lampN) / (abs(go) < 1e-3 ? -1e-3 : go); q3 = p + R * t - lampC; vec2 q = vec2(dot(q3, lampA), dot(q3, lampB)); float ok = step(0.0, t) * step(go, 0.0), foot = length(vec2(dFdx(v.x) * 2.0 * length(right_) * far, 0.0)), soft = clamp(max(fwidth(q.x), fwidth(q.y)) * 0.75, 0.0008, 0.02);
    float r2 = dot(T, T), scr = side * paint, mirror = ok * mix(panel(q, soft), 0.11 * panel(q, soft + 0.0110), scr);
    float up = smoothstep(0.42, 0.98, R.y), over = up * (0.35 + 0.65 * exp(-R.z * R.z / 0.20)) + 0.22 * smoothstep(0.35, 0.80, R.z) * smoothstep(0.05, 0.5, R.y); c += (paint + 0.5 * other) * fr * over * vec3(0.95, 1.22, 1.62) * sky;
    // both sides: what falls into the lens round something so bright. Scratched side: the veil that takes the depth out of the paint
    mirror += 1.6 * exp(-dot(q, q) / 0.012) * ok + scr * (21.0 * exp(-r2 / 0.0052) + 5.0 * exp(-r2 / 0.030));
    vec2 q2 = vec2(p.x - 0.8 * p.y, p.z), t2 = vec2(T.x - 0.8 * T.y, T.z); float rings = scr > 0.01 ? web(q2, t2, foot / max(c1, 0.25), c1) * (150.0 * exp(-r2 / 0.012) + 58.0 * exp(-r2 / 0.055)) : 0.0;
    vec3 white = vec3(1.0, 0.965, 0.90); c += even_ * (white * fr * (paint + mix(0.24, 0.05, side) * other) * mirror + white * vec3(1.0, 0.98, 0.94) * rings * scr * 0.050);
    // the light in the paint itself: blue pigment and the flakes under the clear coat
    float lobe = pow(max(dot(n, H), 0.0), 34.0), wide_ = pow(max(dot(n, H), 0.0), 7.0); c += paint * E * (vec3(0.006, 0.026, 0.050) * 0.30 + vec3(0.010, 0.050, 0.105) * wide_ * 0.24 + vec3(0.060, 0.150, 0.260) * lobe * 1.0) + (1.0 - paint) * open_ * c * E * 0.8;
  }
  // the thin line that parts the two halves, only where there is car
  c += vec3(0.42, 0.50, 0.62) * 0.22 * car * smoothstep(1.1, 0.35, abs(v.x - 0.5) / max(fwidth(v.x), 1e-5));
  // beside the car the ground fades into the page: a shadow close to it, then nothing
  vec2 g = abs(v - vec2(0.5, 0.52)) * 2.0; float a = max(car, 0.72 * smoothstep(1.0, 0.45, g.x)); o = vec4((film(c) + (h2(gl_FragCoord.xy + 0.5) - 0.5) / 255.0) * a, a);
}`;

  // nothing is built, unpacked or put on the graphics card while the page is moving (GlossStill, pace.js)
  const quiet = () => (window.GlossStill ? GlossStill() : Promise.resolve()), moving = () => !!window.GlossStill && GlossStill.moving;

  /* ---- the map: whole numbers, stored as differences to a guess. The way the surface faces in steps of 1/2048, the distance in half as many points ---- */
  function* plane(u, p, at, w, h, k) { const hi = at + w * h; for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { const i = y * w + x, L = x ? p[(i - 1) * k] : 0, U = y ? p[(i - w) * k] : L, C = x && y ? p[(i - w - 1) * k] : U, z = u[at + i] | (u[hi + i] << 8), g = !x ? U : C >= Math.max(L, U) ? Math.min(L, U) : C <= Math.min(L, U) ? Math.max(L, U) : L + U - C; p[i * k] = g + ((z >>> 1) ^ -(z & 1)); } if (y % 16 === 15) yield; } }
  function* unpack(raw) {
    const dv = new DataView(raw), w = dv.getUint16(0, true), h = dv.getUint16(2, true), f = [...Array(16)].map((_, i) => dv.getFloat32(4 + i * 4, true)), u = new Uint8Array(raw, 68), N = w * h, T = new Uint16Array(N * 4), qw = w >> 1, qh = h >> 1, far = new Uint16Array(qw * qh);
    yield* plane(u, T, 0, w, h, 4); yield* plane(u, T.subarray(1), 2 * N, w, h, 4); yield* plane(u, far, 4 * N, qw, qh, 1);
    for (let y = 0; y < h; y++) { const Y = Math.min(qh - 1.001, Math.max(0, y / 2 - 0.25)), b = Y | 0, t = Y - b; for (let x = 0; x < w; x++) { const X = Math.min(qw - 1.001, Math.max(0, x / 2 - 0.25)), a = X | 0, s = X - a, j = b * qw + a, i = (y * w + x) * 4; T[i] *= 2; T[i + 1] *= 2; T[i + 2] = Math.round((far[j] * (1 - s) + far[j + 1] * s) * (1 - t) + (far[j + qw] * (1 - s) + far[j + qw + 1] * s) * t); } if (y % 16 === 15) yield; }
    return { w, h, T, eye: f.slice(0, 3), right: f.slice(3, 6), up: f.slice(6, 9), ahead: f.slice(9, 12), lens: f.slice(12, 16) };
  }
  const fetchMap = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error("no map"); return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); };
  // the sums are done beside the page, in a worker; where there is none, in short turns on the page
  function load(name) {
    const url = new URL(`/static/brand/lamp-${name}.half.gz?${VERSION}`, location.href).href, here = async () => { const raw = await fetchMap(url); await quiet(); return GlossTurns(unpack(raw)); };
    return new Promise((done, no) => {
      let w, src; const end = (M) => { if (w) w.terminate(); if (src) URL.revokeObjectURL(src); if (M) done(M); else here().then(done, no); };
      try { src = URL.createObjectURL(new Blob([`${plane}${unpack}const get=${fetchMap};onmessage=async(e)=>{try{const g=unpack(await get(e.data));let r;do r=g.next();while(!r.done);postMessage(r.value,[r.value.T.buffer])}catch{postMessage(0)}}`], { type: "text/javascript" })); w = new Worker(src); w.onmessage = (e) => end(e.data); w.onerror = () => end(0); w.postMessage(url); } catch { end(0); }
    });
  }
  // a picture, opened beside the page and not by it. AVIF, and WebP in full size for browsers that do not know it
  const picture = async (name, tail, part = "") => { const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error("no picture"); return createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }); }; try { return await get(`/static/brand/lamp-${name}${tail}${part}.avif?${VERSION}`); } catch { return get(`/static/brand/lamp-${name}${part}.webp?2`); } };

  function mount(canvas) {
    const host = canvas.parentElement, tiers = window.GlossTier, weak = () => !!tiers && tiers.now < 2; let gl = null, lose = null, over = false, parked = false, lost = null;
    // for good: the saved picture comes up, and everything that lies on the graphics card goes
    const fail = () => { if (over) return; over = true; live = visible = false; clearTimeout(bye); host.classList.remove("live"); host.classList.add("no-gl"); if (gl && !gl.isContextLost() && lose) lose.loseContext(); };
    let raf = 0, visible = false, live = false; 
    const begin = () => { gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" }); if (!gl) fail(); else lose = gl.getExtension("WEBGL_lose_context"); };
    /* The life of the drawing. It is built when it is in reach (700 points) and the page stands still, and never for someone who has passed by already.
       Out of reach for a while it gives its context back: only that returns its memory (measured: 69 MB on Intel graphics, deleting everything in it returns 4). */
    let near = false, coming = false, gone = null, bye = 0;
    const leave = () => { clearTimeout(bye); bye = setTimeout(async () => { bye = 0; await quiet(); if (near || !live || !lose || document.activeElement === canvas) return; live = false; parked = true; host.classList.remove("live"); delete canvas.dataset.ready; gone = new Promise((ok) => (lost = ok)); lose.loseContext(); canvas.width = canvas.height = 1; }, 2500); };
    const again = () => new Promise((ok, no) => { canvas.addEventListener("webglcontextrestored", ok, { once: true }); lose.restoreContext(); setTimeout(no, 4000, new Error("the context did not come back")); });
    async function come() {
      clearTimeout(bye); bye = 0; if (over || coming || live) return; coming = true;
      try {
        await gone; do { await quiet(); await new Promise((r) => setTimeout(r, 40)); } while (moving()); // a context asked for right after a picture waits for the graphics card (100 ms and more)
        if (!near || over) return; const job = (async () => { if (parked) { await again(); parked = false; } else if (!gl) begin(); if (!over) await make(); })(); if (tiers) tiers.busy(job); await job;
      } catch (e) { if (!gl || !gl.isContextLost()) console.warn(e); fail(); }
      finally { coming = false; if (!near && live && !bye) leave(); }
    }
    if (!window.DecompressionStream || (tiers && !tiers.now)) { fail(); return null; }
    canvas.addEventListener("webglcontextlost", (e) => { if (over) return; if (parked) { e.preventDefault(); lost(); return; } fail(); if (tiers) tiers.drop("lost the graphics context", 0); }); if (tiers) tiers.on((now) => { if (!now) fail(); else if (live && resize()) paint(); });
    const small = Math.min(window.innerWidth, window.innerHeight) < 700, pace = GlossPace(), torch = [1, 2, 0.3];
    let name = "", M = null, U = null, pts = null, scale = 1, last = 0, steer = -1e9, t0 = 0, W = 0, H = 0, fit = [1, 1, 0, 0]; const want = { x: 0.34, y: 0.52 }, now = { x: 0.34, y: 0.52 };

    const dense = (w) => Math.min(window.devicePixelRatio || 1, small ? (weak() ? 2 : 2.5) : weak() ? 1 : 2, 2240 / w);
    function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || parked || over) return false; const d = dense(w) * scale, cw = Math.round(w * d), ch = Math.round(h * d); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; } if (M && (W !== w || H !== h)) { W = w; H = h; const a = w / h, b = (2 * M.w) / M.h; fit = a > b ? [1, b / a, 0, 0] : [a / b, 1, 0, 0]; } return true; }
    // points of the painted front, in the picture and in the world, so the lamp can find the skin under the pointer
    function chart(made) {
      const N = 8, w = Math.floor(M.w / N), h = Math.floor(M.h / N), c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(made, 0, 0, made.width / 2, made.height, 0, 0, w, h); const on = g.getImageData(0, 0, w, h).data, out = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (on[(y * w + x) * 4] < 235) continue; const X = x * N + N / 2, Y = y * N + N / 2, i = (Y * M.w + X) * 4; let a = (M.T[i] / 4095) * 2 - 1, b = (M.T[i + 1] / 4095) * 2 - 1; const c_ = 1 - Math.abs(a) - Math.abs(b), k = Math.max(-c_, 0); a += a >= 0 ? -k : k; b += b >= 0 ? -k : k; const n = unit([a, b, c_]), sx = X / M.w - 1 + M.lens[0], sy = 1 - (Y / M.h) * 2 + M.lens[1], d = unit([0, 1, 2].map((j) => M.ahead[j] + sx * M.right[j] + sy * M.up[j])), far = M.lens[2] + M.lens[3] * M.T[i + 2], p = [0, 1, 2].map((j) => M.eye[j] + d[j] * far); if (p[0] < 0.75 || p[1] < 0.5) continue; out.push(X / (2 * M.w), Y / M.h, p[0], p[1], p[2], n[0], n[1], n[2]); }
      pts = new Float32Array(out);
    }
    function aim() {
      const X0 = (now.x - 0.5) * fit[0] + 0.5, Y = (now.y - 0.5) * fit[1] + 0.5, X = 0.5 - Math.abs(X0 - 0.5), as = (2 * M.w) / M.h, s2 = 0.0011, a = [0, 0, 0, 0, 0, 0]; let G = 0, bd = 1e9, bi = 0;
      for (let i = 0; i < pts.length; i += 8) { const d = (pts[i] - X) ** 2 + ((pts[i + 1] - Y) / as) ** 2; if (d < bd) { bd = d; bi = i; } if (d < s2 * 7) { const g = Math.exp(-d / s2); G += g; for (let c = 0; c < 6; c++) a[c] += g * pts[i + 2 + c]; } }
      if (G < 0.5) { G = 1; for (let c = 0; c < 6; c++) a[c] = pts[bi + 2 + c]; } for (let c = 0; c < 6; c++) a[c] /= G;
      const n = unit(a.slice(3)), v = unit([M.eye[0] - a[0], M.eye[1] - a[1], M.eye[2] - a[2]]), k = 2 * dot(v, n), r = [k * n[0] - v[0], k * n[1] - v[1], k * n[2] - v[2]]; for (let c = 0; c < 3; c++) torch[c] = a[c] + r[c] * REACH;
      const N = unit([a[0] - torch[0], a[1] - torch[1], a[2] - torch[2]]), A = unit(cross([1, 0, 0], N)), A2 = unit([A[0] * 0.95 + cross(N, A)[0] * 0.3, A[1] * 0.95 + cross(N, A)[1] * 0.3, A[2] * 0.95 + cross(N, A)[2] * 0.3]); return { N, A: A2, B: cross(N, A2) };
    }
    function paint() {
      if (!live || gl.isContextLost()) return; const L = aim(); gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform4fv(U.fit, fit); gl.uniform3fv(U.lampC, torch); gl.uniform3fv(U.lampA, L.A); gl.uniform3fv(U.lampB, L.B); gl.uniform3fv(U.lampN, L.N); gl.uniform1f(U.on, 1); gl.uniform1f(U.sky, SKY); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function frame(t) {
      raf = 0; if (!live) return; const alone = t - steer > 2200; if (alone && (t - last < 13 || (weak() && moving()))) { /* on weaker devices the lamp rests while the page moves */ raf = requestAnimationFrame(frame); return; } const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t; const p = pace(t); if (p !== scale) { scale = p; resize(); }
      if (alone) { t0 += dt; const wide = name === "wide"; want.x = 0.5 - (wide ? 0.125 + 0.055 * Math.sin(t0 * 0.62) : 0.215 + 0.07 * Math.sin(t0 * 0.62)); want.y = 0.47 + 0.10 * Math.sin(t0 * 1.07); }
      const k = 1 - Math.exp(-dt * (alone ? 2.2 : 16)); now.x += (want.x - now.x) * k; now.y += (want.y - now.y) * k; paint(); if (visible && !calm.matches) raf = requestAnimationFrame(frame);
    }
    const wake = () => { if (!raf && visible && live) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const steerTo = (e) => { const b = canvas.getBoundingClientRect(); want.x = clamp((e.clientX - b.left) / b.width, 0, 1); want.y = clamp((e.clientY - b.top) / b.height, 0, 1); steer = performance.now(); if (calm.matches) { now.x = want.x; now.y = want.y; paint(); } else wake(); };
    // with the keyboard: the arrows move the lamp, and as long as it has the focus it stays where it was put
    const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }; canvas.addEventListener("keydown", (e) => { const d = KEYS[e.key]; if (!d || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); const k = e.shiftKey ? 0.08 : 0.03, w = (canvas.clientHeight / canvas.clientWidth) * 1.0; want.x = clamp(want.x + d[0] * k * Math.max(w, 0.5), 0.02, 0.98); want.y = clamp(want.y + d[1] * k, 0.05, 0.95); steer = Infinity; if (calm.matches) { now.x = want.x; now.y = want.y; paint(); } else wake(); });
    canvas.addEventListener("focus", () => { if (canvas.matches(":focus-visible")) { want.x = now.x; want.y = now.y; steer = Infinity; } }); canvas.addEventListener("blur", () => { steer = performance.now(); if (!near) leave(); });
    host.addEventListener("pointermove", steerTo, { passive: true }); host.addEventListener("pointerdown", steerTo, { passive: true });

    // everything the lamp needs on the graphics card. The first time, and again each time it comes back into reach
    async function make() {
      await quiet(); if (gl.isContextLost()) return;
      const par = gl.getExtension("KHR_parallel_shader_compile"), prog = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); await quiet(); if (gl.isContextLost()) return; } gl.linkProgram(prog);
      name = name || (canvas.clientWidth > canvas.clientHeight * 1.3 ? "wide" : "tall"); const tail = name === "wide" && canvas.clientWidth * dense(canvas.clientWidth) <= 1600 ? "-s" : "", [map, pic, made] = await Promise.all([load(name), picture(name, tail), picture(name, tail, "-made")]); M = map; while (par && !gl.isContextLost() && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 16)); if (gl.isContextLost()) return;
      await quiet(); if (gl.isContextLost()) return; if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error([...gl.getAttachedShaders(prog)].map((s) => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(prog));
      gl.useProgram(prog); U = {}; for (const n of ["fit", "eye", "right_", "up_", "ahead", "lens", "lampC", "lampA", "lampB", "lampN", "on", "sky", "blur", "pic", "made", "map"]) U[n] = gl.getUniformLocation(prog, n);
      const tex = (unit_, f) => { gl.activeTexture(gl.TEXTURE0 + unit_); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); f(); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }, flat = (i, kept, form) => () => { gl.texImage2D(gl.TEXTURE_2D, 0, kept, form, gl.UNSIGNED_BYTE, i); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); };
      tex(0, flat(pic, gl.RGB8, gl.RGB)); await quiet(); if (gl.isContextLost()) return; tex(1, flat(made, gl.R8, gl.RED)); await quiet(); if (gl.isContextLost()) return; tex(2, () => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, M.w, M.h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, M.T); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); });
      gl.uniform1i(U.pic, 0); gl.uniform1i(U.made, 1); gl.uniform1i(U.map, 2); gl.uniform1f(U.blur, 4 + Math.log2(pic.width / (name === "wide" ? 2240 : 960))); gl.uniform3fv(U.eye, M.eye); gl.uniform3fv(U.right_, M.right); gl.uniform3fv(U.up_, M.up); gl.uniform3fv(U.ahead, M.ahead); gl.uniform4fv(U.lens, M.lens); if (!pts) { await quiet(); if (gl.isContextLost()) return; chart(made); } M.T = null; pic.close(); made.close(); await quiet(); if (gl.isContextLost()) return;
      if (window.GlossFree) GlossFree.gl = gl; live = true; W = 0; if (resize()) paint(); canvas.dataset.ready = ""; setTimeout(() => { if (live) host.classList.add("live"); }, 700); if (canvas.tabIndex < 0) { canvas.tabIndex = 0; canvas.setAttribute("role", "application"); canvas.setAttribute("aria-label", "Lamp over the paint. The arrow keys move it."); canvas.removeAttribute("aria-hidden"); } if (!calm.matches) wake();
    }
    new ResizeObserver(() => { if (live && resize()) paint(); }).observe(canvas);
    new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (visible && !calm.matches) wake(); }, { rootMargin: "60px" }).observe(canvas);
    // ready: built for the first time, or out of reach already, so nobody waits for it
    const ready = new Promise((told) => new IntersectionObserver((e) => { near = e[e.length - 1].isIntersecting; if (near) come().then(told); else { told(); leave(); } }, { rootMargin: "700px 0px" }).observe(canvas));
    return { ready, paint, get state() { return { live, parked, over, size: [canvas.width, canvas.height] }; }, at(x, y) { now.x = want.x = x; now.y = want.y = y; steer = performance.now() + 1e7; paint(); } };
  }
  return { mount };
})();
