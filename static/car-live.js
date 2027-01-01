/*
 * The real SUV, drawn live. Built by tools/car-build, drawn here with WebGL2 and nothing else.
 *
 *   GlossLive.mount(host, { pkg })  ->  { set({ pkg }), settle, show, hide, ready, el }     ready resolves to true when the car is on the page
 *
 * The place (car-place.js, car-place-harbor.js) stays with the camera, so it is worked out once and kept. Every frame draws only the car:
 * once as its mirror image for the wet ground, once as itself. When it comes to rest the picture is refined for a moment, then nothing is drawn at all.
 */
window.GlossLive = (function () {
  /* the cars there are, each with the version of its files: <name>.car.gz, and <name>-m.car.gz for small screens, from tools/car-build/web.mjs */
  const CARS = { suv: 9, sedan: 3, truck: 1 }, RAD = Math.PI / 180;

  /* ================= the car's data, unpacked in a worker (the format is explained in tools/car-build/pack.mjs) ================= */
  function unpacker() {
    const uz = (v) => (v >>> 1) ^ -(v & 1);
    function unpack(buf, mats) {
      const u = new Uint8Array(buf), dv = new DataView(buf), size = [...Array(7)].map((_, i) => dv.getUint32(i * 4, true)), h = (i) => dv.getUint16(28 + i * 2, true), n = h(1); let o = 28 + (4 + n * 6) * 2;
      const [C, W, PL, PH, NN, NH, LL] = size.map((s) => { const v = u.subarray(o, o + s); o += s; return v; }); let c = 0, w = 0, p = 0, nn = 0, ll = 0, V0 = 0, total = 0, tris = 0;
      for (let i = 0; i < n; i++) { total += h(8 + i * 6) + h(9 + i * 6) * 65536; tris += h(6 + i * 6) + h(7 + i * 6) * 65536; }
      const vb = new ArrayBuffer(total * 16), P = new Int16Array(vb), B = new Uint8Array(vb), S = new Int8Array(vb), I = new Uint32Array(tris * 3), O = new Int16Array(total * 2), L = new Int8Array(total * 4), groups = new Map(); let at = 0;
      const Fa = new Int32Array(tris + 64), Fb = new Int32Array(tris + 64), Fc = new Int32Array(tris + 64);
      for (let i = 0; i < n; i++) {
        const mat = h(4 + i * 6), kind = h(5 + i * 6), T = h(6 + i * 6) + h(7 + i * 6) * 65536, first = at; let next = V0, last = -1, f = 0;
        const put = (x, y, z, ox, oy, l0, l1, l2, l3) => { const v = next++, a = v * 8, q = v * 4; P[a] = x + uz(PL[p] | (PH[p] << 8)); p++; P[a + 1] = y + uz(PL[p] | (PH[p] << 8)); p++; P[a + 2] = z + uz(PL[p] | (PH[p] << 8)); p++; O[v * 2] = ox + uz(NN[nn] | (NH[nn] << 8)); nn++; O[v * 2 + 1] = oy + uz(NN[nn] | (NH[nn] << 8)); nn++; L[q] = l0 + uz(LL[ll++]); L[q + 1] = l1 + uz(LL[ll++]); L[q + 2] = l2 + uz(LL[ll++]); L[q + 3] = l3 + uz(LL[ll++]); B[v * 16 + 6] = mat; return v; };
        const like = (v) => put(P[v * 8], P[v * 8 + 1], P[v * 8 + 2], O[v * 2], O[v * 2 + 1], L[v * 4], L[v * 4 + 1], L[v * 4 + 2], L[v * 4 + 3]), far = () => { const d = W[w] | (W[w + 1] << 8); w += 2; return next - 1 - d; }, push = (a, b, d) => { Fa[f] = a; Fb[f] = b; Fc[f] = d; f++; }, near = (a, b) => (Math.abs(a - b) < 800 ? (a + b) >> 1 : a);
        for (let t = 0; t < T; t++) {
          const k = C[c++];
          if (k === 127) { const v = [0, 0, 0]; let g = last; for (let j = 0; j < 3; j++) { v[j] = C[c++] ? far() : g < 0 ? put(0, 0, 0, 1024, 1024, 32, 0, 0, 0) : like(g); g = v[j]; } I[at++] = v[0]; I[at++] = v[1]; I[at++] = v[2]; push(v[0], v[1], v[2]); push(v[1], v[2], v[0]); push(v[2], v[0], v[1]); last = v[2]; continue; }
          const q = f - 1 - (k >> 1), a = Fa[q], b = Fb[q], d = Fc[q]; let x;
          if (k & 1) x = far(); else x = put(P[a * 8] + P[b * 8] - P[d * 8], P[a * 8 + 1] + P[b * 8 + 1] - P[d * 8 + 1], P[a * 8 + 2] + P[b * 8 + 2] - P[d * 8 + 2], near(O[a * 2], O[b * 2]), near(O[a * 2 + 1], O[b * 2 + 1]), (L[a * 4] + L[b * 4]) >> 1, (L[a * 4 + 1] + L[b * 4 + 1]) >> 1, (L[a * 4 + 2] + L[b * 4 + 2]) >> 1, (L[a * 4 + 3] + L[b * 4 + 3]) >> 1);
          I[at++] = b; I[at++] = a; I[at++] = x; for (let j = q; j < f - 1; j++) { Fa[j] = Fa[j + 1]; Fb[j] = Fb[j + 1]; Fc[j] = Fc[j + 1]; } f--; push(a, x, b); push(x, b, a); last = x;
        }
        V0 = next; const key = kind + (mats.glass.includes(mat) ? "g" : mats.inside.includes(mat) ? "i" : kind === 0 && mats.skin.includes(mat) ? "s" : ""); (groups.get(key) || groups.set(key, []).get(key)).push([first, at]);
      }
      const N = new Float32Array(total * 3); for (let v = 0; v < total; v++) { let x = (O[v * 2] / 2047) * 2 - 1, y = (O[v * 2 + 1] / 2047) * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = Math.hypot(x, y, z) || 1; N[v * 3] = x / l; N[v * 3 + 1] = y / l; N[v * 3 + 2] = z / l; }
      for (let v = 0; v < total; v++) for (let k = 0; k < 4; k++) S[v * 16 + 12 + k] = L[v * 4 + k];
      // normals need more than 8 bits: a horizon in the paint shows every step. They go into their own stream
      const NB = new Int16Array(total * 4); for (let v = 0; v < total; v++) for (let k = 0; k < 3; k++) NB[v * 4 + k] = Math.round(N[v * 3 + k] * 32767);
      // a simpler copy for the mirror image in the ground: points of a small cell that face the same way become one
      const rough = (cell) => { const to = new Uint32Array(total), seen = new Map(), k = cell / 2.4e-4; for (let v = 0; v < total; v++) { const a = v * 8, q = (((Math.round(P[a] / k) + 1024) * 2048 + Math.round(P[a + 1] / k) + 1024) * 2048 + Math.round(P[a + 2] / k) + 1024) * 4096 + (Math.round(N[v * 3] * 1.6) + 2) * 25 + (Math.round(N[v * 3 + 1] * 1.6) + 2) * 5 + Math.round(N[v * 3 + 2] * 1.6) + 2 + (B[v * 16 + 6] & 31) * 125, r = seen.get(q); if (r === undefined) { seen.set(q, v); to[v] = v; } else to[v] = r; } return to; };
      const idx = new Uint32Array(at * 2), draws = []; let e = 0; for (const to of [null, rough(mats.cell)]) { const draw = {}; groups.forEach((list, key) => { const start = e; if (!to && key === "0s") { // painted and black panels: sorted by the way they face, so that those that face away need not be drawn. Only between sill and windows: higher up and lower down one sees them from inside
          const bin = Array.from({ length: 17 }, () => []), card = JSON.parse(new TextDecoder().decode(u.subarray(u.length - h(3)))), top = (card.belt - 0.12) / 2.4e-4, foot = 0.45 / 2.4e-4, high = (i) => P[I[i] * 8 + 1] > top || P[I[i] * 8 + 1] < foot; for (const [a, b] of list) for (let i = a; i < b; i += 3) { const n = (k) => N[I[i] * 3 + k] + N[I[i + 1] * 3 + k] + N[I[i + 2] * 3 + k], x = n(0), y = n(1), z = n(2); bin[high(i) || high(i + 1) || high(i + 2) || Math.hypot(x, z) < 0.6 * Math.hypot(x, y, z) ? 16 : Math.floor((Math.atan2(z, x) / (2 * Math.PI)) * 16 + 16) % 16].push(i); }
          draw[key] = bin.map((l) => { const from = e; for (const i of l) { idx[e] = I[i]; idx[e + 1] = I[i + 1]; idx[e + 2] = I[i + 2]; e += 3; } return [from, e - from]; }); return; }
        for (const [a, b] of list) if (!to) { idx.set(I.subarray(a, b), e); e += b - a; } else for (let i = a; i < b; i += 3) { const x = to[I[i]], y = to[I[i + 1]], z = to[I[i + 2]]; if (x !== y && y !== z && x !== z) { idx[e] = x; idx[e + 1] = y; idx[e + 2] = z; e += 3; } } draw[key] = [start, e - start]; }); draws.push(draw); }
      const ib = idx.slice(0, e); const j = h(3); return { vb, nb: NB.buffer, ib: ib.buffer, draws, card: JSON.parse(new TextDecoder().decode(u.subarray(u.length - j))) };
    }
    onmessage = async (m) => {
      try {
        const r = await fetch(m.data.url, m.data.later ? { priority: "low" } : {}); if (!r.ok) throw new Error("no car: " + r.status);
        const raw = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(), o = unpack(raw, m.data.mats); postMessage(o, [o.vb, o.nb, o.ib]);
      } catch (e) { postMessage({ error: String(e) }); }
    };
  }

  /* ================= materials, in the order of tools/car-build/mats.mjs ================= */
  // color, roughness | metal, coat, clear, kind | second color (flake or light), flag.  kind: 0 solid, 1 thin glass, 7 lamp, 9 paint, 10 disc, 11 tyre, 12 dark trim, 13 alloy, 14 pillar
  const M = {
    paint: [0.0010, 0.0048, 0.0112, 0.04, 0, 1, 0, 9, 0.0012, 0.0076, 0.0168, 0], glass: [0.56, 0.605, 0.60, 0.70, 0, 0, 1, 1], gloss: [0.0055, 0.0055, 0.0060, 0.05, 0, 1, 0, 0], chrome: [0.72, 0.72, 0.73, 0.14, 1], alloy: [0.70, 0.705, 0.72, 0.22, 1, 0, 0, 13], rubber: [0.012, 0.012, 0.013, 0.60, 0, 0, 0, 5], plastic: [0.0044, 0.0045, 0.0048, 0.42, 0, 0, 0, 12],
    lens: [0.955, 0.965, 0.975, 0.42, 0, 0, 1, 1], red: [0.66, 0.022, 0.016, 0.7, 0, 0, 1, 1], seat: [0.088, 0.060, 0.041, 0.50, 0, 0, 0, 5], dash: [0.020, 0.020, 0.021, 0.6, 0, 0, 0, 5], lamp: [0.9, 0.95, 1, 0.2, 0, 0, 0, 7, 13.5, 16.5, 19.5, 1], liner: [0.010, 0.010, 0.010, 0.9, 0, 0, 0, 5], disc: [0.42, 0.42, 0.43, 0.26, 1, 0, 0, 10], caliper: [0.62, 0.17, 0.02, 0.35, 0, 1], ground: [0.05, 0.05, 0.05, 0.4],
    lampred: [1, 0.05, 0.03, 0.2, 0, 0, 0, 7, 5.6, 0.32, 0.16, 0], mirror: [0.9, 0.9, 0.9, 0.0, 1], trim: [0.16, 0.155, 0.148, 0.8, 0, 0, 0, 5], tyre: [0.0125, 0.0125, 0.0130, 0.56, 0, 0, 0, 11], tyretext: [0.030, 0.030, 0.031, 0.42, 0, 0, 0, 5], webbing: [0.030, 0.030, 0.032, 0.7, 0, 0, 0, 5], screen: [0.02, 0.02, 0.02, 0.1, 0, 0, 0, 7, 4.4, 5.6, 6.4, 0], satin: [0.052, 0.050, 0.048, 0.30, 1], gunmetal: [0.235, 0.240, 0.255, 0.30, 1], amber: [0.75, 0.30, 0.03, 0.2, 0, 1], redtrim: [0.35, 0.012, 0.010, 0.3], lampdim: [0.6, 0.65, 0.7, 0.2, 0, 0, 0, 7, 0.9, 1.1, 1.3, 0], glassdark: [0.140, 0.158, 0.165, 0.50, 0, 0, 1, 1], plate: [0.55, 0.56, 0.57, 0.4], pillar: [0.0040, 0.0041, 0.0046, 0.09, 0, 0, 0, 14],
  };
  const NAMES = Object.keys(M), num = (l) => l.map((n) => NAMES.indexOf(n)), KIND = { glass: num(["glass", "lens", "red", "glassdark"]), inside: num(["seat", "dash", "trim", "webbing", "screen"]), skin: num(["paint", "plastic"]) };
  KIND.cell = 0.034; // metres: how coarse the car may be in its blurred mirror image (small screens: 0.048)
  const TABLE = new Float32Array(NAMES.flatMap((n) => [...M[n], 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 12)));

  /* ================= shaders ================= */
  const HEAD = "#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n#define PI 3.14159265\n";
  const FULL = HEAD + "out vec2 uv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }";
  // the light all round, kept in a small picture: across the direction, up the height, finer towards the horizon
  const MAP = `vec2 toMap(vec3 d) { float e = asin(clamp(d.y, -0.99999, 0.99999)) / (PI * 0.5); return vec2(turned(d) / (2.0 * PI) + 0.5, 0.5 + 0.5 * sign(e) * sqrt(abs(e))); }
vec3 fromMap(vec2 q) { float s = q.y * 2.0 - 1.0, e = sign(s) * s * s * PI * 0.5, a = (q.x - 0.5) * 2.0 * PI; vec2 g = F * cos(a) + side() * sin(a); return vec3(g.x * cos(e), sin(e), g.y * cos(e)); }
`;
  const DICE = `uint dice; float rnd() { dice = dice * 747796405u + 2891336453u; uint w = ((dice >> ((dice >> 28u) + 4u)) ^ dice) * 277803737u; w = (w >> 22u) ^ w; return float(w >> 8u) / 16777216.0; }
mat3 basis(vec3 n) { float s = n.z >= 0.0 ? 1.0 : -1.0, a = -1.0 / (s + n.z), b = n.x * n.y * a; return mat3(vec3(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3(b, s + n.y * n.y * a, -n.y), n); }
vec3 ggx(vec3 n, float a) { float r = min(rnd(), 0.9999), p = 2.0 * PI * rnd(), c = min(1.0, sqrt((1.0 - r) / (1.0 + (a * a - 1.0) * r))), s = sqrt(max(0.0, 1.0 - c * c)); return basis(n) * vec3(s * cos(p), s * sin(p), c); }
vec3 cosine(vec3 n) { float r = sqrt(rnd()), p = 2.0 * PI * rnd(); return basis(n) * vec3(r * cos(p), r * sin(p), sqrt(max(0.0, 1.0 - r * r))); }
float schlick(float c, float f0) { float k = 1.0 - clamp(c, 0.0, 1.0), q = k * k; return f0 + (1.0 - f0) * q * q * k; }
float smith(float c, float a) { float a2 = a * a; return 2.0 * c / (c + sqrt(a2 + (1.0 - a2) * c * c)); }
`;
  // the low sun of a place, on a surface with color alb, mirror strength f0 and roughness a. l: towards the sun
  const LIT = `float lobe(vec3 n, vec3 v, vec3 l, float a) { vec3 h = normalize(v + l); float nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 0.02), a2 = a * a, k = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * k * k) * 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-6) * nl; }
vec3 sunLit(vec3 n, vec3 v, vec3 alb, vec3 f0, float a) { vec3 l = sunAt(); float nl = dot(n, l); if (SUN.r <= 0.0 || nl <= 0.0) return vec3(0); vec3 f = f0 + (1.0 - f0) * pow(1.0 - clamp(dot(normalize(l + v), v), 0.0, 1.0), 5.0); return min(SUN * (alb / PI * nl * (1.0 - f) + f * lobe(n, v, l, a)), vec3(12)); }
`;
  // the bare ground at one spot, seen from direction d: what it mirrors of the sky (rgb) with its mirror strength (a), and what it scatters (rgb) with its roughness (a)
  const GROUND = `void look(vec3 o, vec3 d, float px, int n, out vec4 A, out vec4 B) {
  A = B = vec4(0); vec3 end; if (beyond(o, d, px, n, end)) { A.rgb = end; return; } float far = -o.y / d.y; vec3 p = o + d * far; float foot = px * far / max(-d.y, 0.05) * 0.6, fog = haze(far); vec3 gn, alb; float rough, broken, f0; ground(p.xz, foot, gn, alb, rough, broken, f0);
  for (int i = 0; i < n; i++) { bool b = rnd() < broken; float a = b ? 0.16 : rough * rough; vec3 h = ggx(gn, a), l = reflect(d, h); if (l.y < 0.0) l.y = -l.y; l.y = max(l.y, 1e-4); float c = max(dot(h, -d), 0.0), nl = max(l.y, 1e-3), nh = max(dot(gn, h), 1e-3), nv = max(-d.y, 0.02);
    float f = schlick(c, f0) * min(smith(nl, a) * smith(nv, a) * c / (nv * nh) , 4.0); A += vec4(mirroredLow(l) * f, f); vec3 q = cosine(vec3(0, 1, 0)); B.rgb += alb * mirroredLow(q); }
  A /= float(n); B.rgb /= float(n); float k = 1.0 - fog; A *= k; B.rgb = B.rgb * k + alb * STRIP * 0.021 * k; A.rgb += hazeColor(d) * fog; B.a = rough; if (SUN.r > 0.0) A.rgb += mix(sunLit(gn, -d, vec3(0), vec3(f0), max(rough * rough, 0.008)), sunLit(gn, -d, vec3(0), vec3(f0), 0.16), broken);
}
`;
  // two pictures: what the ground mirrors, and what lights it. Written at once where that is cheap; browsers on Direct3D compile such a shader a second time when it is first drawn, which holds the whole page for a second, so there it writes one of them at a time (HALF)
  // the place as the camera sees it, or (uAll) as a map of all directions, for what paint and glass mirror: the same ground, so it is one shader and not two
  const PLATE = (at, half) => HEAD + (half ? "#define HALF\n" : "") + at.glsl + DICE + MAP + LIT + at.far + GROUND + `uniform bool uAll; uniform vec3 uEye, uR, uU, uD; uniform vec2 uPx; uniform float uShift, uAng, uBand; /* this strip begins at that row */ uniform int uN, uSeed;
#ifdef HALF
uniform int uPart; out vec4 o;
#else
layout(location = 0) out vec4 A; layout(location = 1) out vec4 B;
#endif
void main() { vec2 at = gl_FragCoord.xy + vec2(0, uBand); dice = uint(at.x) * 1973u + uint(at.y) * 9277u + uint(uSeed) * 26699u; rnd(); vec2 j = fract(vec2(0.7548777, 0.5698403) * float(uSeed + 1)), s = (at + mix(sqrt(2.0 * j) - 1.0, 1.0 - sqrt(2.0 - 2.0 * j), step(0.5, j))) * uPx * 2.0 - 1.0; /* where inside the dot: the same even row for all of them, or a bright edge looks dotted */ vec3 d = normalize(uD + s.x * uR + (s.y + uShift) * uU); bool up = d.y > -1e-4; if (uAll) { vec2 q = gl_FragCoord.xy / vec2(256, 128); d = fromMap(q); up = q.y > 0.5; if (!up) d.y = min(d.y, -0.004); }
#ifdef HALF
  vec4 A, B;
#endif
  if (up) { if (uAll) A = vec4(mirrored(d, 0.0), 0); else A = vec4(sky(d), 0); B = vec4(0); } else look(uEye, d, uAng, uN, A, B); if (uAll) { A = vec4(A.rgb + B.rgb, 1); B = A; }
#ifdef HALF
  o = uPart == 0 ? A : B;
#endif
}`;
  const SOFT = (at) => HEAD + at.glsl + DICE + MAP + `in vec2 uv; uniform sampler2D uBase; uniform float uA; uniform int uN; out vec4 o; vec3 at(vec3 d) { return min(d.y > 0.0 ? mirrored(d, 0.02) : textureLod(uBase, toMap(d), 0.0).rgb, vec3(6)); }
void main() { dice = uint(gl_FragCoord.x) * 1973u + uint(gl_FragCoord.y) * 9277u; rnd(); vec3 n = fromMap(uv), c = vec3(0); float w = 0.0; for (int i = 0; i < uN; i++) { if (uA < 0.0) { c += at(cosine(n)); w += 1.0; continue; } vec3 h = ggx(n, uA), l = reflect(-n, h); float k = dot(n, l); if (k > 0.0) { c += at(l) * k; w += k; } } o = vec4(c / max(w, 1e-4), 1); }`;

  const CARV = (def) => HEAD + def + `layout(location = 0) in vec3 aP; layout(location = 1) in vec2 aM; layout(location = 2) in vec4 aL; layout(location = 3) in vec3 aN;
uniform mat4 uVP; uniform vec4 uSeats[4]; /* axle x, turn, kind, side */ uniform float uSides[4]; uniform vec4 uWheel; /* front and rear axle, height of the hub, track */ uniform float uFlip; uniform vec2 uJit; uniform vec4 uLean_; /* the body on its springs: cos and sin of its dip, how far it sinks, how it leans over to a side */ uniform float uSteer;
centroid out vec3 vP, vN; centroid out vec4 vL; out vec3 vS; flat out int vM; flat out vec4 vSeat;
void main() { vec4 uSeat = uSeats[gl_InstanceID]; float uSide = uSides[gl_InstanceID]; vSeat = uSeat; vec3 p = aP * 7.8641; /* 32767 steps of 0.24 mm */ vec3 n = aN, b = aL.yzw * 127.0 / 15.0;
  if (uSeat.z > 0.5) { float k = uSeat.w, c = cos(uSeat.y), q = sin(uSeat.y), x = p.x * k * c - p.y * q, y = p.x * k * q + p.y * c + uWheel.z; n = vec3(n.x * k * c - n.y * q, n.x * k * q + n.y * c, n.z * k); if (uSeat.z > 1.5) p = vec3(uSeat.x + x, y, uWheel.w + p.z); else { float t = max(0.0, 1.0 - y / 0.085); p = vec3(uSeat.x + x * (1.0 + 0.030 * t * t), max(y, 0.0004), k * (uWheel.w + p.z * (1.0 + 0.075 * t * t))); } }
  p.z *= uSide; n.z *= uSide; b.z *= uSide;
  if (uSeat.z < 0.5) { if (uLean_.y != 0.0 || uLean_.z != 0.0 || uLean_.w != 0.0) { p.xy = vec2(p.x * uLean_.x - (p.y - 0.45) * uLean_.y, p.x * uLean_.y + (p.y - 0.45) * uLean_.x + 0.45 + uLean_.z + uLean_.w * p.z); n = normalize(vec3(n.x * uLean_.x - n.y * uLean_.y, n.x * uLean_.y + n.y * uLean_.x, n.z - uLean_.w * n.y)); } }
  else if (uSteer != 0.0 && uSeat.x > 0.0) { float c = cos(uSteer), q = sin(uSteer), z = p.z < 0.0 ? -uWheel.w : uWheel.w; vec2 h = p.xz - vec2(uSeat.x, z); p.xz = vec2(uSeat.x, z) + vec2(h.x * c - h.y * q, h.x * q + h.y * c); n.xz = vec2(n.x * c - n.z * q, n.x * q + n.z * c); }
  vP = p; vN = vS = n; vL = vec4(aL.x * 127.0 / 63.0, b); vM = int(aM.x + 0.5);
  vec4 q = uVP * vec4(p.x, p.y * uFlip, p.z, 1); q.xy += uJit * q.w; gl_Position = q; }`;
  const CARF = (def, at) => HEAD + def + at.glsl + LIT + MAP + `
centroid in vec3 vP, vN; centroid in vec4 vL; in vec3 vS; flat in int vM; layout(location = 0) out vec4 o;
flat in vec4 vSeat; uniform vec4 uLean_; uniform float uSteer; uniform vec2 uWake; // lamps: white and red ones, 1 at rest
vec3 AT; // the same point on the car at rest: what belongs to its surface is looked up here, light where the point is now (vP)
#define PLACED(trk) AT = vP; if (vSeat.z < 0.5) { if (uLean_.y != 0.0 || uLean_.z != 0.0 || uLean_.w != 0.0) { vec2 h = vec2(vP.x, vP.y - 0.45 - uLean_.z - uLean_.w * vP.z); AT.xy = vec2(h.x * uLean_.x + h.y * uLean_.y, h.y * uLean_.x - h.x * uLean_.y + 0.45); } } else if (uSteer != 0.0 && vSeat.x > 0.0) { float c = cos(uSteer), q = sin(uSteer), z = vP.z < 0.0 ? -trk : trk; vec2 h = vP.xz - vec2(vSeat.x, z); AT.xz = vec2(vSeat.x, z) + vec2(h.x * c + h.y * q, h.y * c - h.x * q); }
uniform vec4 uM[93]; uniform sampler2D uBase, uSoft, uAO; uniform vec3 uEye; uniform float uAng, uCabin, uClean, uSweep, uLamp; uniform vec2 uStrip; uniform vec4 uWheel, uPane, uSwell; uniform vec3 uCabinAt, uCorner; uniform float uTyre, uPaneZ, uTail, uHigh, uTread; /* the vehicle, from its card */ uniform vec4 uBlocks; /* TREAD: blocks round the tyre (0: none), turn of the front and the rear wheel, track */ uniform int uPass; // 0 solid, 1 glass: what it lets through, 2 glass: what it mirrors
#ifdef COARSE
#define HERE 1.0 // the mirror image notes where the car is
#else
#define HERE 0.0 // nothing of the place shines through
#endif
float schlick(float c, float f0) { return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
float level(float a) { return clamp(log2(max(a, 0.05) / 0.05) / 1.0704, 0.0, 4.0); }
vec4 open_; vec3 lean; float cone; // how much of the sky this point sees, and where the opening is
float sees(vec3 d) { return mix(smoothstep(cone - 0.30, cone + 0.20, dot(d, lean)) * min(1.0, open_.x * 6.0), 1.0, smoothstep(0.32, 0.58, open_.x)); }
uniform vec2 uGround; // length and half width of the ground whose shade is stored
float under(vec3 p) { vec2 q = vec2(p.x / uGround.x + 0.5, abs(p.z) / uGround.y); return textureLod(uAO, q, 0.0).r; }
/* the long soft light above each side of the car; w: how far the view of it is spread */
float strip(vec3 p, vec3 d, float w) { if (d.y < 0.05) return 0.0; float t = (4.6 - p.y) / d.y; vec2 q = p.xz + d.xz * t; float b = w * t; return sst(8.5 + b, 5.5 - b, abs(q.x)) * (uStrip.x * sst(0.62 + b, 0.16 - b * 0.55, abs(q.y - 2.25)) + uStrip.y * sst(0.62 + b, 0.16 - b * 0.55, abs(q.y + 2.25))) * (0.39 / (0.39 + 0.225 * b + 0.0)); }
float stripOn(vec3 p, vec3 n) { float s = 0.0; for (int i = 0; i < 2; i++) { vec2 to = vec2(4.6 - p.y, (i == 0 ? 2.25 : -2.25) - p.z); float r = length(to); vec3 u = vec3(0, to / r); s += (i == 0 ? uStrip.x : uStrip.y) * 1.22 * to.x / (r * r) * max(dot(n, u), 0.0) * sees(u); } return s; }
/* the hood lies in front of the windscreen and mirrors it: how much of direction r it hides from p */
float screen(vec3 p, vec3 r) { if (r.x > -0.02 || p.x < uPane.x - 0.07 || p.y < uPane.y - 0.28) return 0.0; vec2 a = uPane.xy, b = uPane.zw - a; float d = r.x * b.y - r.y * b.x, t = ((a.x - p.x) * b.y - (a.y - p.y) * b.x) / d, u = ((a.x - p.x) * r.y - (a.y - p.y) * r.x) / d; return smoothstep(1.04, 0.96, u) * smoothstep(uPaneZ + 0.06, uPaneZ - 0.06, abs(p.z + r.z * t)) * step(0.0, t); }
vec3 below(vec3 p, vec3 r) { vec3 c = textureLod(uBase, toMap(r), 0.0).rgb; float t = min(p.y / max(-r.y, 0.02), 6.0); return c * under(p + r * t); }
vec3 softly(vec3 p, vec3 r, float s) { vec3 q = textureLod(uSoft, toMap(r), level(s)).rgb; if (r.y < 0.0) q *= mix(under(p + r * min(p.y / max(-r.y, 0.05), 3.0)), 1.0, 0.25); return q; }
vec3 shut(vec3 c, vec3 p, vec3 r, float a, float w) { return min(mix((c + STRIP * strip(p, r, max(a * 1.5, w))) * sees(r), vec3(0.018, 0.022, 0.028), screen(p, r) * 0.99), 14.0); }
/* light from direction r, for a surface with roughness a, seen through a pixel that spreads by w. The compiler writes a function out wherever it is called, and this one is long: so it is called once for all materials, and what is always rough (from 0.055 on nothing sharp is left) takes the short one */
vec3 rough(vec3 p, vec3 r, float a, float w) { return shut(softly(p, r, max(a, w * 0.6)), p, r, a, w); }
vec3 light(vec3 p, vec3 r, float a, float w) {
  float s = max(a, w * 0.6), soft = smoothstep(0.012, 0.055, s); vec3 c = vec3(0);
#ifndef COARSE
  if (soft < 1.0) { float up = smoothstep(-w - 0.0008, w + 0.0008, r.y); if (up > 0.0) c += up * (mirrored(r, w) + spark(r, w)); if (up < 1.0) c += (1.0 - up) * below(p, r); }
#else
  soft = 1.0;
#endif
  if (soft > 0.0) c = mix(c, softly(p, r, s), soft);
  return shut(c, p, r, a, w);
}
vec3 calm(vec3 c) { return c * min(1.0, 2.2 / max(max(c.r, c.g), max(c.b, 1e-4))); } // brighter is white anyway, and would only fray the edges
vec3 shone(vec3 n) { vec3 d = normalize(n + lean * 0.6); return textureLod(uSoft, toMap(d), 5.0).rgb * open_.x + STRIP / PI * stripOn(vP, n); } // light on a matt surface, over pi
/* TREAD: only with CARD.blocks. Four zigzag grooves round the tyre, slots between the blocks and fine cuts in them, each averaged over the pixel, so it turns to an even grey with distance instead of flickering */
float ringCut(float d, float w, float f) { return (clamp(d + f, -w, w) - clamp(d - f, -w, w)) / (2.0 * f); }
float slotCut(float t, float w, float f) { vec2 x = vec2(t + w + f, t + w - f), i = floor(x) * 2.0 * w + min(fract(x), vec2(2.0 * w)); return (i.x - i.y) / (2.0 * f); }
float tread(float p, float z, vec2 f) {
  float a = min(abs(z), 0.112), q = p + (z > 0.0 ? 0.0 : 0.5), zig = (abs(fract(q) * 2.0 - 1.0) * 2.0 - 1.0) * 0.0050 * (1.0 - smoothstep(0.20, 0.50, f.x)), t = q - (a - 0.05) * 2.2, w = f.x + 2.2 * f.y, d;
  if (a > 0.0715 + zig) d = max(slotCut(t - 0.20, 0.108, w), 0.42 * slotCut(t - 0.70, 0.039, w));
  else if (a > 0.0245 + zig * 0.8) d = max(0.92 * slotCut(t - 0.62, 0.082, w), 0.42 * slotCut(t - 0.12, 0.037, w));
  else { w = f.x + 5.0 * f.y; d = max(0.85 * slotCut(p - z * 5.0 - 0.38, 0.073, w), 0.40 * slotCut(p - z * 5.0 + 0.12, 0.037, w)); }
  return max(d, max(ringCut(a - 0.0245 - zig * 0.8, 0.0042, f.y), ringCut(a - 0.0715 - zig, 0.0050, f.y))); }
vec3 lampLight(vec4 e) { vec3 c = e.rgb; if (e.w > 0.5 && AT.y > uHigh) { float s = uCorner.y + uCorner.z * atan(abs(AT.z) - uCorner.y, AT.x - uCorner.x); c *= mix(0.018, 1.0, sst(uSwell.x, uSwell.y, s)) * mix(0.030, 1.0, sst(uSwell.z, uSwell.w, s)); } return c * (e.r > 2.0 * e.b ? uWake.y : uWake.x); }
void look_() { PLACED(uWheel.w)
  vec4 m0 = uM[vM * 3], m1 = uM[vM * 3 + 1], m2 = uM[vM * 3 + 2]; int kind = int(m1.w + 0.5); vec3 v = uEye - vP; float dist = length(v); v /= dist; vec3 n = normalize(vN); float foot = uAng * dist, w = min(1.5, 2.0 * max(length(dFdx(vS)), length(dFdy(vS))));
  open_ = vL; float ll = length(vL.yzw); lean = ll > 1e-3 ? vL.yzw / ll : n; cone = sqrt(max(0.0, 1.0 - min(vL.x, 1.0)));
  if (kind == 1 || vM == 17) { open_.x = 1.0; cone = 0.0; } // glass and mirrors are not darkened by what lies close to them
#ifdef COARSE
  if (vM == 7 || vM == 8) discard; // the lamps shine through their lenses
#endif
  bool pane = kind == 1; float R_ = 0.0; if (pane) { // thin glass
    bool inner = dot(n, v) < 0.0; if (inner) n = -n; if (inner && uPass == 2) { o = vec4(0, 0, 0, HERE); return; } /* the far windows are only looked through */ float c = max(dot(n, v), 0.02), f = schlick(c, 0.043), R = 2.0 * f / (1.0 + f) * m0.w; vec3 T = pow(m0.rgb, vec3(1.0 / max(c, 0.35))) * (1.0 - R);
    if (uPass == 1) { o = vec4(T, dot(T, vec3(0.3, 0.6, 0.1))); return; }
    R_ = R; }
  if (kind == 7) { float k = 1.0;
#ifdef COARSE
    if (m2.r > 2.0 * m2.b) k = 0.12 * max(smoothstep(0.0, 0.2, -v.x) * step(AT.x, uTail), smoothstep(0.0, 0.3, v.z * sign(AT.z) - 0.3 * v.x) * step(0.7, abs(AT.z))); // the coarse copy has gaps: a tail lamp must not shine through the car
#endif
    vec3 e = lampLight(m2);
#ifndef COARSE
    if (e.b > e.r && (m2.w < 0.5 || AT.y > uHigh)) e = min(e, vec3(4.6)); // a headlamp shines through its cover glass: white, but without a wide halo
#endif
    o = vec4(e * uLamp * k, HERE); return; }
  if (kind == 9 && dot(n, v) < -0.12) { o = vec4(vec3(0.004, 0.0045, 0.005), HERE); return; } // a panel seen from inside the body
  if (!pane && dot(n, v) < 0.0) { if (vM == 17) n = -n; else if (dot(n, v) < -0.12) { n = -n; lean = n; cone = 1.0; open_.x *= 0.08; } else n = normalize(n - v * (dot(n, v) - 0.02)); } // the back of a part: dark, it lies inside the car
  float c = max(dot(n, v), 0.02), a = pane ? 0.0 : kind == 9 ? 0.00035 : max(m0.w * m0.w, 0.0006), f0 = 0.04; vec3 alb = m0.rgb, r = reflect(-v, n), col, lit_ = vec3(0); if (kind < 10 || kind > 13) lit_ = light(vP, r, a, w); // 10 to 13 are always rough
  if (pane) { o = vec4(calm(lit_ * R_), HERE); return; }
  float dirty = kind == 9 || kind == 12 || kind == 14 || kind == 13 || kind == 11 ? 1.0 - smoothstep(-0.30, 0.30, uClean - AT.x) : 0.0;
  if (kind == 9) { // paint: pigment and flake under clear coat
    float f = schlick(c, 0.055); vec3 coat = lit_, flake = rough(vP, r, 0.19, w);
#ifndef COARSE
    vec2 uv = abs(n.y) > max(abs(n.x), abs(n.z)) ? AT.xz : abs(n.z) > abs(n.x) ? AT.xy : AT.zy; float g = h2(floor(uv / 0.00075) + 3.0) * h2(floor(uv / 0.00075) + 71.0); flake *= mix(1.0, 0.72 + 3.6 * g * g * g * g, sst(0.0030, 0.0006, foot));
    float s = (AT.x - uSweep) * 1.6; coat += vec3(5.0, 5.4, 5.8) * exp(-s * s * 6.0) * smoothstep(0.1, 0.7, n.y + 0.35) * open_.x;
#endif
    col = coat * f * (1.0 - 0.55 * dirty) + (1.0 - f) * (m2.rgb * flake + alb * shone(n) + sunLit(n, v, alb, m2.rgb, 0.19) * sees(sunAt())); col.g = min(col.g, 0.5 * (col.r + col.b));
    if (dirty > 0.0) { float d = dirty * (0.45 + 0.75 * fbm(AT.xy * vec2(2.3, 5.0) + AT.zz * 3.0, 4)) * (0.55 + 0.75 * smoothstep(1.2, 0.3, AT.y)); col = mix(col, vec3(0.115, 0.098, 0.078) * shone(n) + col * 0.35, clamp(d * 0.62, 0.0, 0.85)); }
    o = vec4(calm(col), HERE); return; }
  if (kind == 13 || kind == 10) { // turned metal: light stretches across the grooves
    vec2 g = vec2(AT.x - (AT.x > 0.0 ? uWheel.x : uWheel.y), AT.y - uWheel.z); g /= max(length(g), 1e-3); float s = kind == 10 ? 0.15 : 0.045; col = vec3(0); for (int i = -2; i <= 2; i++) { vec3 m = normalize(n + vec3(g, 0) * float(i) * 0.75 * s); col += rough(vP, reflect(-v, m), a + s * 0.5, w) * (i == 0 ? 0.28 : abs(i) == 1 ? 0.24 : 0.12); }
    col *= alb + (1.0 - alb) * pow(1.0 - c, 5.0); if (dirty > 0.0) col = mix(col, vec3(0.05, 0.040, 0.030) * shone(n) + col * 0.25, dirty * 0.6); o = vec4(calm(col), HERE); return; }
  if (m1.x > 0.5) { o = vec4(calm(lit_ * (alb + (1.0 - alb) * pow(1.0 - c, 5.0)) + (a < 0.02 ? vec3(0) : sunLit(n, v, vec3(0), alb, a) * sees(sunAt()))), HERE); return; }
  if (kind == 11) { // tyre: ribs in a ring, cuts across the shoulder
    vec2 g = vec2(AT.x - (AT.x > 0.0 ? uWheel.x : uWheel.y), AT.y - uWheel.z); g /= uTyre; float R = length(g), ang = atan(g.y, g.x), z = abs(abs(AT.z) - uWheel.w), nr = dot(n.xy, g / R); a = 0.34;
#ifndef COARSE
    float patchy = fbm(vec2(ang * 5.0, R * 34.0), 3); a = pow(mix(0.44, 0.72, patchy), 2.0); alb = alb * (0.75 + 0.7 * patchy) + vec3(0.004, 0.0037, 0.0032) * sst(0.30, 0.37, R);
    if (uTread > 0.0 && R > 0.3485 && R < 0.3580) n = normalize(n + vec3(-g.y, g.x, 0) / R * 0.42 * sin(ang * 260.0) * sst(0.0035, 0.0008, foot));
#endif
    if (uBlocks.x > 0.0 && R * uTyre > 0.3895 && nr > 0.10) { // TREAD
      vec3 T = vec3(-g.y, g.x, 0) / R, Z = vec3(0, 0, sign(AT.z)); float zl = abs(AT.z) - uBlocks.w, per = uBlocks.x / (2.0 * PI), p = (ang - (AT.x > 0.0 ? uBlocks.y : uBlocks.z)) * per, nv = max(dot(n, v), 0.10), tv = dot(T, v) / nv, zv = dot(Z, v) / nv; per /= R * uTyre;
      open_.x = max(open_.x, 0.34 * smoothstep(-0.10, 0.25, AT.y) * (1.0 - smoothstep(0.42, 0.66, AT.y))); // the wheels share one set of light values: below the wheelhouse the running surface is not as dark as those say
      vec2 f = max(0.55 * foot * sqrt(1.0 + vec2(tv * tv, zv * zv)), vec2(0.0010)), e = vec2(max(f.x, 0.0015) * per, max(f.y, 0.0015)); f.x *= per; float k = tread(p, zl, f), deep = mix(1.0, 0.38, smoothstep(0.117, 0.128, abs(zl))) * step(abs(zl), 0.1295);
#ifndef COARSE
      vec3 m = 0.0105 * deep * ((tread(p + e.x, zl, f) - k) / e.x * per * T + (tread(p, zl + e.y, f) - k) / e.y * Z); float up_ = length(m); m *= min(1.0, 0.8 / max(up_, 1e-4)); n = normalize(n + m); r = reflect(-v, n); c = max(dot(n, v), 0.02); open_.x *= 1.0 - 0.45 * min(1.0, up_); /* the next block stands in the way */ f0 *= 1.0 - 0.5 * min(1.0, up_); // the edges of the blocks: one side catches the light, the other loses it
#endif
      k *= deep; alb *= 1.0 - 0.60 * k; f0 *= 1.0 - 0.85 * k; open_.x *= 1.0 - 0.55 * k; }
    if (uBlocks.x > 0.0) { float high = smoothstep(0.34, 0.62, AT.y) * smoothstep(0.080, 0.112, abs(abs(AT.z) - uBlocks.w)) * smoothstep(0.355, 0.385, R * uTyre); if (high > 0.0) { // ARCH: the outer blocks and the edge of the side wall under the wheel arch. It hides the sky above and the long light from them; what they mirror comes in from the side, through the opening
      r = normalize(vec3(r.x, mix(r.y, min(r.y, 0.40 * max(r.z * sign(AT.z), 0.05)), high), r.z)); n = normalize(vec3(n.x, n.y * (1.0 - high), n.z)); f0 *= mix(1.0, 0.55, high); open_.x = min(open_.x, mix(1.0, 0.38, high)); alb += 0.032 * high; } }
    if (uTread > 0.0 && R > 0.3665 && nr > 0.12) { float q = fract(ang * uTread / (2.0 * PI) + z * 4.2 * sign(AT.x)), k = sst(0.13, 0.09, abs(q - 0.5)) * sst(0.052, 0.060, z); alb *= 1.0 - 0.92 * k; f0 *= 1.0 - 0.95 * k; } alb += dirty * vec3(0.03, 0.025, 0.019); }
  if (kind == 14) f0 = 0.016;
  if (kind == 12) { float film = 0.32; // black trim: fine grain and a very light film, a little more near the ground
#ifndef COARSE
    film = sst(0.35, 0.75, fbm(AT.xy * vec2(5.0, 8.0) + AT.z, 3)) * mix(0.35, 1.0, sst(0.62, 0.28, AT.y));
#endif
    alb += vec3(0.0085, 0.0082, 0.0076) * film + dirty * vec3(0.035, 0.029, 0.022); a = pow(m0.w + 0.12 + 0.16 * film, 2.0); f0 = 0.021; }
  if (m0.w > 0.8) f0 = 0.008;
  float f = f0 + (max(1.0 - m0.w, f0) - f0) * pow(1.0 - c, 5.0); if (a < 0.02) f = schlick(c, f0);
  if (kind == 11 || kind == 12) lit_ = rough(vP, r, a, w); col = lit_ * f + (1.0 - f) * alb * shone(n); if (SUN.r > 0.0) col += sunLit(n, v, alb, vec3(a < 0.02 ? 0.0 : f0), max(a, 0.02)) * sees(sunAt());
  if (uCabin > 0.0 && abs(AT.z) < uCabinAt.z && AT.y > 0.40 && AT.x < uCabinAt.x && AT.x > uCabinAt.y && (vM == 9 || vM == 10 || vM == 18 || vM == 21)) col += alb * vec3(1.25, 0.80, 0.46) * uCabin * (0.30 + 0.70 * clamp(n.y * 0.6 + 0.5, 0.0, 1.0)) * (0.35 + 0.65 * smoothstep(0.35, 1.35, AT.y)); // the lamp in the roof
  o = vec4(calm(col), HERE);
}
void main() { look_(); }`;

  // everything together: place, mirror image in the wet ground, car, and what a lens and a sensor do
  const MIX = HEAD + `
in vec2 uv; layout(location = 0) out vec4 o; uniform sampler2D uCar, uA, uB, uMirror, uAO, uGlow, uHaze; uniform vec3 uEye, uR, uU, uD; uniform float uShift, uPlate, uSeed, uPxM, uAspect, uSoftest, uFall; uniform vec2 uSpread; uniform vec4 uBox; /* rear, front, half width of the car, and front axle */ uniform float uRear; uniform mat4 uVP; uniform int uTaps; uniform vec2 uShake; uniform float uMid, uRim, uTall, uLow; /* uLow: how much of the mirror image is used */ /* where the middle of the whole stage lies, and whether the picture ends above, because this is only its lower part */ uniform int uBand; uniform bool uEmpty, uMoving; // empty: the place alone, without the car
uniform vec2 uGround; // the shade under the car
float shade(sampler2D t, vec2 p, vec2 g) { p.y = abs(p.y); return abs(p.x) < g.x * 0.5 && p.y < g.y ? textureLod(t, vec2(p.x / g.x + 0.5, p.y / g.y), 0.0).r : 1.0; }
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec4 car = uEmpty ? vec4(0, 0, 0, 1) : texelFetch(uCar, ivec2(gl_FragCoord.xy), 0); vec2 at = uv - uShake; vec4 A, B; if (uEmpty) { ivec2 q = ivec2(gl_FragCoord.xy) - ivec2(0, uBand); A = texelFetch(uA, q, 0) / uPlate; B = texelFetch(uB, q, 0) / uPlate; } else { A = textureLod(uA, at, 0.0); B = textureLod(uB, at, 0.0); B.rgb *= B.rgb; } vec3 back = A.rgb + B.rgb; float touched = 1.0 - car.a;
  if (!uEmpty && car.a > 0.003 && A.a > 0.0) { // ground: does the car stand in what this spot mirrors?
    vec2 s = at * 2.0 - 1.0; vec3 d = normalize(uD + s.x * uR + (s.y + uShift) * uU), p = uEye - d * (uEye.y / d.y); vec2 q = d.xz / length(d.xz); float miss = abs(p.x * q.y - p.z * q.x), ao = shade(uAO, p.xz, uGround);
    float far_ = max(-uBox.x, uBox.y); if (miss < far_ + 0.77 && dot(-p.xz, q) > -far_ - 0.37) {
      float rough = B.a, share = 0.40 * smoothstep(0.50, 0.25, rough) * mix(0.4, 1.0, smoothstep(0.11, 0.18, rough)); vec4 sum = vec4(0); vec2 inv = 1.0 / (abs(q) + 1e-5); float turn, step_; if (uMoving) { ivec2 g = ivec2(gl_FragCoord.xy) % 3; float cell = float((g.x * 4 + g.y * 3 + g.x * g.y * 2) % 9); turn = fract(cell * 0.6180340 + uSeed * 0.7548777); step_ = fract((cell + 0.5) / 9.0 + uSeed * 0.5698403); } /* nine neighbours share the work: together they see everything, so nothing sparkles while it turns */ else { turn = fract(grain(gl_FragCoord.xy) + uSeed * 0.7548777); step_ = fract(grain(gl_FragCoord.yx + 137.0) + uSeed * 0.5698403); } turn *= 6.2831853;
      // the ray towards the car, and where it meets the box the car fits in
      vec2 lo = (vec2(uBox.x, -uBox.z) - p.xz) / q, hi = (uBox.yz - p.xz) / q; float in_ = max(min(lo.x, hi.x), min(lo.y, hi.y)); in_ = max(in_, 0.02) ; float out_ = min(max(lo.x, hi.x), max(lo.y, hi.y)); if (out_ < in_) { float least = 1e9; for (int i = 0; i < 4; i++) { vec2 k = vec2(i < 2 ? uBox.x : uBox.y, (i & 1) == 0 ? -uBox.z : uBox.z) - p.xz; float off = abs(k.x * q.y - k.y * q.x); if (off < least) { least = off; in_ = max(dot(k, q), 0.02); } } } /* a ray that passes by: as far as the corner it passes */ float ex = p.x + q.x * in_, ez = p.z + q.y * in_, tyre = smoothstep(0.62, 0.34, min(abs(ex - uBox.w), abs(ex - uRear))) * smoothstep(0.42, 0.18, abs(abs(ez) - uBox.z + 0.16)); // tyres touch the ground, the body between them does not
      for (int i = 0; i < uTaps; i++) { float u = (float(i) + step_) / float(uTaps), k = u < share ? 1.0 : 0.0, a = k > 0.5 ? 0.16 : rough * rough, z = k > 0.5 ? u / max(share, 1e-3) : (u - share) / (1.0 - share), ph = turn + float(i) * 2.3999632; z = min(z, 0.985);
        float cs = min(1.0, sqrt((1.0 - z) / (1.0 + (a * a - 1.0) * z))), sn = sqrt(max(0.0, 1.0 - cs * cs)); vec3 h = vec3(sn * cos(ph), cs, sn * sin(ph)), l = reflect(d, h); if (l.y < 0.002) l.y = 0.002 - l.y * 0.5; float t = max(in_ / max(length(l.xz), 0.05), min(0.17 / l.y, 2.0) * (1.0 - tyre)); vec3 x = p + l * t; vec4 c = uVP * vec4(x.x, -x.y, x.z, 1); vec2 m = c.xy / c.w * 0.5 + 0.5; m = clamp(m, vec2(0.002), vec2(0.998)) * vec2(1, uLow);
        float lod = log2(max(1.0, a * t * uPxM * 1.5 / sqrt(float(uTaps)) * 3.0)); vec4 g = textureLod(uMirror, m, lod); /* lamps are far brighter than the rest: taken from a softer copy, or they would sparkle */ vec3 hot = max(textureLod(uMirror, m, max(lod, uSoftest + 1.0)).rgb - 0.36, 0.0); sum += vec4(min(g.rgb, 0.36) + hot * 0.26 / (1.0 + 0.5 * max(hot.r, max(hot.g, hot.b))), g.a); /* and held down: a lamp is a glow on wet ground, never a white spot */ }
      sum *= smoothstep(far_ + 0.77, far_ + 0.45, miss) / float(uTaps); touched = max(touched, 0.02); float left = 1.0 - sum.a, most = max(A.r, max(A.g, A.b)), sun = smoothstep(1.1, 2.2, most) * smoothstep(0.0, 0.25, sum.a); vec3 warm = mix(A.rgb, min(A.rgb, vec3(1.0, 0.45, 0.13) * most), sun); back = warm * left * mix(smoothstep(0.35, 1.0, left), 1.0, min(1.0, 0.9 / max(most, 1e-3))) + A.a * sum.rgb + B.rgb * ao; } else back = A.rgb + B.rgb * ao; if (ao < 0.999) touched = max(touched, 0.02);
  }
  vec2 lit = uv * vec2(1, uTall); vec3 tight = textureLod(uGlow, lit, 0.0).rgb, c = back * car.a + car.rgb, halo = (tight * 0.085 + textureLod(uHaze, lit, 0.0).rgb * 0.045) * (uRim > 0.0 ? smoothstep(0.0, 0.05, 1.0 - uv.y) : 1.0); if (uEmpty) halo = vec3(0); else if (max(tight.r, tight.b) > 0.02) { ivec2 g = ivec2(gl_FragCoord.xy); for (int i = 0; i < (uSpread.y > 0.0 ? 8 : 4); i++) { int s = (i & 1) * 2 - 1, q = i < 4 ? s : 2 * s; vec3 t = texelFetch(uCar, g + ((i & 2) == 0 ? ivec2(q, 0) : ivec2(0, q)), 0).rgb; if (max(t.r, max(t.g, t.b)) > 2.45) c += t * (i < 4 ? uSpread.x : uSpread.y); } } /* light runs over the edge of a lamp by a dot or two */ c = c * 0.985 + halo; if (halo.g + halo.r > 0.0004) touched = max(touched, 0.02);
  vec2 q = uv * 2.0 - 1.0; q.y = q.y / uAspect + uMid; float r2 = dot(q, q) * uFall * uFall, fall = 1.0 + 0.1375 * r2 / (1.0 + 0.25 * r2); /* a lens darkens towards the sides: counted in metres, so that the saved picture and the live one agree at every width */ c *= 1.08 / (fall * fall); c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); if (!uEmpty && max(car.r, max(car.g, car.b)) > 2.45) c = max(c, min(car.rgb * 0.9, 6.0)); /* a lamp is many times brighter than white: it stays so in the sum of the frames, and only the finished picture ends at white. So a line of light thinner than a dot is white all the same, as on film */ o = vec4(c, touched); // how much of this spot is car; 0: nothing but the place
}`;
  // One frame of a turning car has few dots, and thin lines fall between them. So every frame looks at slightly shifted spots, and what is shown is the sum of the last frames, each point of the car taken from where it was before.
  // While it turns the frame may have fewer dots than the page (uRes); the sum still has them all. At rest it goes on until the picture is perfect, so stopping is a slow gain in sharpness and never a step.
  const SUM = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D uCur, uDeep, uDeepOld, uOld, uPlace; uniform vec2 uPartOld; uniform mat4 uBack; uniform vec2 uRes, uFull, uShift; uniform float uNew, uFast; uniform bool uMoves, uMelt;
float far(float z) { return 120.0 / (61.0 - (z * 2.0 - 1.0) * 59.0); } // metres from the camera
vec4 old(vec2 q) { // sharper than a plain linear read, which would blur a little more with every frame
  vec2 p = q * uFull, c = floor(p - 0.5) + 0.5, f = p - c, a = f * (-0.5 + f * (1.0 - 0.5 * f)), b = 1.0 + f * f * (-2.5 + 1.5 * f), d = f * (0.5 + f * (2.0 - 1.5 * f)), e = f * f * (-0.5 + 0.5 * f), m = b + d; vec2 A = (c - 1.0) / uFull, M = (c + d / m) / uFull, E = (c + 2.0) / uFull;
  vec4 s = textureLod(uOld, M, 0.0) * m.x * m.y + min(textureLod(uOld, vec2(A.x, M.y), 0.0), 1.1) * a.x * m.y + min(textureLod(uOld, vec2(E.x, M.y), 0.0), 1.1) * e.x * m.y + min(textureLod(uOld, vec2(M.x, A.y), 0.0), 1.1) * m.x * a.y + min(textureLod(uOld, vec2(M.x, E.y), 0.0), 1.1) * m.x * e.y; /* a lamp next door is not to pull a dark ring round itself */ return max(s / (m.x * m.y + (a.x + e.x) * m.y + m.x * (a.y + e.y)), 0.0); }
void main() { vec2 c = uv * uRes + uShift; ivec2 top = ivec2(uRes) - 1, i = clamp(ivec2(floor(c)), ivec2(0), top), here = ivec2(gl_FragCoord.xy); vec4 x = texelFetch(uCur, i, 0);
  if (!uMelt && x.a + texelFetch(uCur, min(i + 1, top), 0).a + texelFetch(uCur, max(i - 1, ivec2(0)), 0).a == 0.0) { o = vec4(texelFetch(uPlace, here, 0).rgb, 0); return; } // nothing of the car here: the place itself, always sharp
  vec4 was = texelFetch(uOld, here, 0); if (!uMoves) { o = mix(uMelt ? min(was, 1.0) : was, x, uNew); return; }
  vec4 lo = x, hi = x, s = vec4(0); float w = 0.0, z = 1.0, Z[9], soft = max(x.a, texelFetch(uOld, here, 0).a) < 0.05 ? 0.5 : 2.6; for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) { ivec2 q = clamp(i + ivec2(a, b), ivec2(0), top); vec4 t = texelFetch(uCur, q, 0); vec2 d = vec2(q) + 0.5 - c; float k = exp(-soft * dot(d, d)); s += (dot(d, d) > 0.5 ? min(t, 1.1) : t) * k; w += k; lo = min(lo, t); hi = max(hi, t); float g = texelFetch(uDeep, q, 0).r; Z[b * 3 + a + 4] = g; z = min(z, g); }
  s /= w; vec2 at = uv; bool known = false; if (z < 1.0) { float slope = 0.0; if (Z[4] < 1.0) { // the depth right here, not the one of the nearest dot: on a side seen at a flat angle that is far off
      float a = Z[5] - Z[4], b = Z[4] - Z[3], g = abs(a) < abs(b) ? a : b, e = Z[7] - Z[4], f = Z[4] - Z[1], k = abs(e) < abs(f) ? e : f; vec2 d = c - vec2(i) - 0.5; z = clamp(Z[4] + g * d.x + k * d.y, 0.0, 1.0); slope = (abs(far(Z[4] + g) - far(Z[4])) + abs(far(Z[4] + k) - far(Z[4]))) * uRes.x / uFull.x; }
    vec4 p = uBack * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); at = p.xy / p.w * 0.5 + 0.5; float e = far(p.z / p.w * 0.5 + 0.5); vec2 q = at * uPartOld, t = 1.2 / uFull; // was this very spot of the car in sight a frame ago?
    known = min(min(min(abs(far(textureLod(uDeepOld, q, 0.0).r) - e), abs(far(textureLod(uDeepOld, q + t, 0.0).r) - e)), min(abs(far(textureLod(uDeepOld, q - t, 0.0).r) - e), abs(far(textureLod(uDeepOld, q + vec2(t.x, -t.y), 0.0).r) - e))), abs(far(textureLod(uDeepOld, q + vec2(-t.x, t.y), 0.0).r) - e)) < 0.03 + 1.5 * slope && (x.a > 0.97 || x.a < 0.05); } // a clear pane is never taken as known: what moves behind it would leave a trail
  if (at != clamp(at, 0.0, 1.0)) { o = s; return; }
  vec4 h = z < 1.0 ? old(at) : was; if (!known && (h.a < lo.a - 0.4 || h.a > hi.a + 0.4)) { o = s; return; } // what has just come into view has no past
  float slack = known || soft < 1.0 ? 0.35 : 0.08; h = vec4(clamp(h.rgb, lo.rgb - slack, hi.rgb + (known && max(h.r, max(h.g, h.b)) > 1.05 ? 6.0 : slack)), known ? h.a : clamp(h.a, lo.a, hi.a)); // a line thinner than a dot is missing in some frames: that is no reason to forget it
  vec2 d = (vec2(i) + 0.5 - c) * uFull / uRes; bool clear_ = z < 1.0 && x.a > 0.05 && x.a < 0.97; o = mix(h, s, soft < 1.0 ? uNew * 0.6 : clear_ ? mix(uNew, 0.6, uFast) : uNew * mix(exp(-0.8 * dot(d, d)), 1.0, uFast)); /* the wet ground stands still and mirrors softly: it may take its time */ if (o.a < 0.004) o.a = 0.0; }`;
  // what is too bright for the sensor, eight times smaller, and then its two halos: a tight one and a wide faint one
  const BRIGHT = HEAD + `in vec2 uv; uniform sampler2D uT; uniform vec2 uPx, uPart; out vec4 o; void main() { vec3 c = vec3(0); for (int i = 0; i < 16; i++) { vec2 q = uv * uPart + (vec2(i & 3, i >> 2) - 1.5) * 2.0 * uPx; vec3 t = textureLod(uT, q, 0.0).rgb; float m = max(t.r, max(t.g, t.b)); c += max(min(t, 16.0) - 1.3, 0.0) * (m > 2.45 ? 1.0 : 1.0 + 9.0 * smoothstep(2.15, 2.5, m)); } o = vec4(c / 16.0, 1); }`;
  const HALO = HEAD + `in vec2 uv; uniform sampler2D uT; uniform vec2 uPx; uniform float uR; out vec4 o; void main() { vec3 c = vec3(0); float w = 0.0; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec2 q = vec2(x, y); float k = exp(-dot(q, q) / 5.0); c += textureLod(uT, uv + q * uPx * uR, 0.0).rgb * k; w += k; } o = vec4(c / w, 1); }`;
  // the evening changes: the old picture gives way to the new one, from the sun outwards, or towards it. What is car goes at once when the car no longer stands where it stood
  const DUSK = `uniform sampler2D uBefore; uniform vec3 uDusk; /* share of the time, 1: over; how far the car has left its old picture; which way */ uniform vec4 uShade[4]; /* how the picture darkens towards the top: three colors with their heights, and the color of the page with the height it reaches down to; all 0: not at all */ vec3 dusk(vec4 c) { if (uShade[2].w > 0.0) { float y = 1.0 - uv.y; c.rgb = min(c.rgb, 1.0) * mix(mix(uShade[0].rgb, uShade[1].rgb, min(y / uShade[1].w, 1.0)), uShade[2].rgb, clamp((y - uShade[1].w) / (uShade[2].w - uShade[1].w), 0.0, 1.0)); c.rgb = mix(c.rgb, uShade[3].rgb, max(0.0, 1.0 - y / uShade[3].w)); } if (uDusk.x >= 1.0) return c.rgb; vec4 w = texelFetch(uBefore, ivec2(gl_FragCoord.xy), 0); if (uDusk.z == 0.0) return mix(w.rgb, min(c.rgb, 1.0), max(smoothstep(0.0, 1.0, uDusk.x), uDusk.y * smoothstep(0.1, 0.5, max(c.a, w.a)))); /* the same evening, only finer or coarser */ float d = clamp(length((uv - vec2(0.25, 0.66)) * vec2(1.0, 0.7)) * 1.25, 0.0, 1.0); if (uDusk.z < 0.0) d = 1.0 - d; float k = smoothstep(0.0, 1.0, uDusk.x * 1.5 - d * 0.5); k = max(k, uDusk.y * smoothstep(0.1, 0.5, max(c.a, w.a))); vec3 was = min(w.rgb, 1.0), now = min(c.rgb, 1.0), sun = uDusk.z < 0.0 ? was : now; float m = uDusk.z < 0.0 ? 1.0 - k : k; sun *= mix(vec3(1.0), mix(vec3(1.0, 0.56, 0.2), vec3(1.0), smoothstep(0.3, 1.0, m)), smoothstep(0.35, 0.9, max(sun.r, max(sun.g, sun.b))) * (1.0 - max(c.a, w.a))); /* a sun that is fading turns orange, not gray */ return uDusk.z < 0.0 ? mix(sun, now, k) : mix(was, sun, k); }
`;
  // the finished place is kept small: what the ground mirrors as it is, what lights it as square roots in 8 bits with an even grain
  const KEEP = HEAD + `uniform sampler2D uA, uB; uniform int uBand, uPart; uniform float uPlate; out vec4 o; float g(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() { ivec2 q = ivec2(gl_FragCoord.xy) - ivec2(0, uBand); if (uPart == 0) o = texelFetch(uA, q, 0) / uPlate; else { vec4 b = texelFetch(uB, q, 0) / uPlate; o = vec4(sqrt(clamp(b.rgb, 0.0, 1.0)), b.a) + (vec4(g(gl_FragCoord.xy), g(gl_FragCoord.xy + 31.0), g(gl_FragCoord.xy + 57.0), g(gl_FragCoord.xy + 83.0)) - 0.5) / 255.0; } }`;
  // on the way to the page: around it the place, which stands still, and in the lower part the picture with the car. That one may have more dots than the page (uRoom: dots of the whole stage in its measure, its height, how many of them for one of the page); uPiece: a part of it that comes from another picture (what is smeared).
  // At the end a fine even grain, which also keeps the dark evening sky free of bands
  const SHOW = HEAD + `in vec2 uv; uniform sampler2D uT, uPiece, uOut; uniform vec4 uRoom; uniform ivec4 uWin; uniform float uK; out vec4 o; ` + DUSK + `float g(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 one(ivec2 q) { q = clamp(q, ivec2(0), ivec2(uRoom.xz) - 1); return min(q.x >= uWin.x && q.y >= uWin.y && q.x < uWin.z && q.y < uWin.w ? texelFetch(uPiece, q, 0) : texelFetch(uT, q, 0), 1.0); }
void main() { vec2 p = uv * uRoom.xy; vec4 c; if (uRoom.z < uRoom.y && p.y > uRoom.z - 1.0) c = vec4(texelFetch(uOut, ivec2(gl_FragCoord.xy), 0).rgb, 0); else if (uRoom.w == 1.0) c = one(ivec2(p)); else { p -= 0.5; ivec2 i = ivec2(floor(p)); vec2 f = fract(p); c = mix(mix(one(i), one(i + ivec2(1, 0)), f.x), mix(one(i + ivec2(0, 1)), one(i + 1), f.x), f.y); }
  float a = c.a; c.rgb = dusk(c); float n = g(gl_FragCoord.xy) + g(gl_FragCoord.xy + 71.0) - 1.0; o = vec4(c.rgb + n * uK, a); }`;

  /* ================= the renderer ================= */
  function create(canvas, opt) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false }); if (!gl || !gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;
    // everything that is made on the card is written down here, also what a change makes for itself: when the scene ends all of it is given back (free), whoever made it
    const alive = new Map(); for (const k of ["Buffer", "Texture", "VertexArray", "Program", "Framebuffer", "Renderbuffer", "TransformFeedback"]) { const s = new Set(), make = gl["create" + k], drop = gl["delete" + k]; alive.set(k, s); gl["create" + k] = () => { const o = make.call(gl); if (o) s.add(o); return o; }; gl["delete" + k] = (o) => { s.delete(o); drop.call(gl, o); }; }
    if (window.GlossFree) GlossFree.gl = gl; const par = gl.getExtension("KHR_parallel_shader_compile"), info = gl.getExtension("WEBGL_debug_renderer_info"), half = /Direct3D/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))), tick = () => new Promise((r) => setTimeout(r, 16));
    const compile = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); p[t] = o; } gl.linkProgram(p); return p; };
    const GONE = () => Object.assign(new Error("the cars were put away"), { gone: true }); /* nothing went wrong: the scene ended while something was still being built */ const finish = (p) => { if (gl.isContextLost()) throw GONE(); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(p[gl.VERTEX_SHADER]) + gl.getShaderInfoLog(p[gl.FRAGMENT_SHADER]) + gl.getProgramInfoLog(p)); for (const t of [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER]) { gl.detachShader(p, p[t]); gl.deleteShader(p[t]); p[t] = null; } const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace("[0]", "")] = gl.getUniformLocation(p, a.name); } return { p, u }; };
    /** kept when the card is through with everything it was given so far. Whoever hands over more than it can do in one picture makes all else on the page wait behind it, and the page itself does not notice */
    /** one dot of work. NVIDIA's driver does not send off an order that holds nothing but a question: the answer then takes 200 ms instead of 5. Nor does it count a wipe that changes nothing, so the dot has two colours in turns */
    let dot = null, hue = 0; const nudge = () => { const was = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), cut = gl.isEnabled(gl.SCISSOR_TEST); if (!dot) { const t = tex(1, 1, gl.RGBA8); dot = { t, f: gl.createFramebuffer() }; gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dot.f); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); } else gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dot.f); if (cut) gl.disable(gl.SCISSOR_TEST); gl.clearBufferfv(gl.COLOR, 0, [(hue ^= 1), 0, 0, 1]); if (cut) gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, was); };
    let unseen = false, sealer = 0; const through = async () => { unseen = true; clearTimeout(sealer); sealer = setTimeout(() => unseen && seal(), 450); /* one picture when all the chores are through, before the pause gets long (a second), and none in between: a hasty row of single pictures makes the driver just as slow */ nudge(); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; i < 900 && f && !gl.isContextLost(); i++) { await new Promise((r) => setTimeout(r, 1)); const s = gl.clientWaitSync(f, 0, 0); if (s !== gl.TIMEOUT_EXPIRED) break; } if (f) gl.deleteSync(f); };
    /** moving pictures: behind() says how many of them the card still has in front of it, sent() notes one more. A page may hand over sixty a second although the card does only fifty. Nobody notices at first; then the browser waits for all of them together, up to half a second */
    const line = [], behind = () => { while (line.length) { const s = gl.clientWaitSync(line[0], 0, 0); if (s === gl.TIMEOUT_EXPIRED) break; gl.deleteSync(line.shift()); } return line.length; }, sent = () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (f) line.push(f); };
    // some shaders are the same everywhere, some belong to one place. A place is made ready when it is first asked for
    const same = { mix: [FULL, MIX], bright: [FULL, BRIGHT], halo: [FULL, HALO], sum: [FULL, SUM], keep: [FULL, KEEP], show: [FULL, SHOW] }, own = (at) => ({ car: [CARV(""), CARF("", at)], coarse: [CARV(""), CARF("#define COARSE\n", at)] }), makes = (at) => ({ plate: [FULL, PLATE(at, half)], soft: [FULL, SOFT(at)] });
    /** Everything that costs time and that nobody waits for with a finger on a button goes in small pieces, each only when the page is still (opt.calm, see car-stage.js) and the card is through with the one before */
    let gone = false; /* this scene was put away: whoever waits in this line for something stops here, or he would go on building in a scene that is no longer there */ const calm = async () => { await (opt.calm ? opt.calm() : through()); if (gone || gl.isContextLost()) throw GONE(); };
    // shaders: a few at a time, or a weak computer has no hands left for the page. The longest first, everything waits for it in the end; but before the mirror image what makes the place, which can be made meanwhile
    let busy_ = 0; const queue = [], build1 = async (src, me = src[1].length) => { queue.push(me); await 0; while (busy_ >= (opt.lanes || 4) || me < Math.max(...queue)) await tick(); queue.splice(queue.indexOf(me), 1); busy_++; try { await calm(); const p = compile(...src); if (par) while (!gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) { if (gl.isContextLost()) throw GONE(); await tick(); } await calm(); return finish(p); } finally { busy_--; } };
    const RANK = { car: 9e4, plate: 8e4, soft: 7e4, coarse: 1 }, build = async (src, into = {}) => { await Promise.all(Object.keys(src).map(async (k) => { into[k] = await build1(src[k], RANK[k]); })); return into; };
    const picture = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error("no picture: " + r.status); return r.blob(); }).then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none" }));
    const places = {}; let place = null, prog = null; const common = {}, shared = build(same, common); shared.catch(() => {});
    // what a place is made with (three large shaders, the photograph of the harbor) is needed only until it is made. Then it is put away (tidy), and fetched again for another size
    /** The pictures of a place (its sky, the view, the round view that paint and glass mirror). Whoever makes the place needs them all; afterwards only those stay that a shader of the car or of a change reads (it.keep). Every shader says so itself as soon as it is built, whenever that is, and it is ready only when its pictures are there: one that was put away comes back then */
    const bring = (it, k) => (it.pics[k] = it.pics[k] || (async () => { const b = await picture(it.at.pictures[k]); const t = gl.createTexture(), ROWS = 192; await calm(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, b.width, b.height); for (let y = 0; y < b.height; y += ROWS) { if (y) await calm(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, b.width, Math.min(ROWS, b.height - y), gl.RGBA, gl.UNSIGNED_BYTE, b); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); } for (const [q, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, q, v); if (b.close) b.close(); it.tex[k] = t; return t; })().catch((e) => { delete it.pics[k]; throw e; }));
    const want = (p, it) => Promise.all((it ? [it] : Object.values(places)).flatMap((q) => Object.keys(q.at.pictures || {}).filter((k) => p.u[k]).map((k) => { q.keep.add(k); return bring(q, k); }))).then(() => p);
    const tools = (it) => (it.tools = it.tools || (async () => { const mine = build(makes(it.at), it.prog), pics = Object.keys(it.at.pictures || {}).map((k) => bring(it, k)); mine.catch(() => {}); pics.forEach((p) => p.catch(() => {})); await mine; await Promise.all(pics); it.can = true; })().catch((e) => { it.tools = null; throw e; }));
    const tidy = () => { for (const n in places) { const it = places[n]; if (!it.done || !it.can || !it.env || (it === place && S && (S.job || !S.made || S.band))) continue; for (const k in it.tex) if (!it.keep.has(k)) { gl.deleteTexture(it.tex[k]); delete it.tex[k]; delete it.pics[k]; } for (const k of ["plate", "soft"]) if (it.prog[k]) { gl.deleteProgram(it.prog[k].p); delete it.prog[k]; } it.can = false; it.tools = null; } };
    const makePlace = (name) => (places[name] = places[name] || (() => { const at = GlossPlaces[name], it = { at, env: null, tex: {}, pics: {}, keep: new Set(), prog: {} }, own_ = build(own(at), it.prog).then((p) => Promise.all(["car", "coarse"].map((k) => want(p[k], it)))), t = tools(it); own_.catch(() => {}); t.catch(() => {});
      it.makes = Promise.all([shared, t]).then(() => it); it.ready = Promise.all([it.makes, own_]).then(() => { it.done = true; return it; }); it.makes.catch(() => {}); it.ready.catch(() => { delete places[name]; }); return it; })());
    /** the tools for the place that is shown are here; if not, they are on their way then */
    const able = () => { if (!place || place.can) return true; tools(place).catch((e) => e.gone || console.warn(e)); return false; };
    /** makes a place ready without showing it; the first one is shown at once. part: only as far as the place itself can be made, the car may take longer */
    const programs = async (name = "minimal", part = false) => { const it = await makePlace(name)[part ? "makes" : "ready"]; await tools(it); if (!place) { place = it; prog = it.prog; } };
    /** shaders that come later, for example those of the road (change-roll.js) */
    const extra = {}, more = async (src) => { const p = await build(src); await Promise.all(Object.values(p).map((q) => want(q))); Object.assign(extra, p); };
    /** changes to a place that is ready. The picture dissolves into the new one when its plate is done */
    /** gets a place that is not shown ready for its first picture: its light all round, then each of its shaders drawn once into four dots, because graphics drivers finish a shader only then. A piece at every step */
    function* light(name, v, l) {
      const it = places[name], ok = () => it && it.done && it.can && it !== place && env && S && mesh, there = (f) => { const was = [place, prog, env]; place = it; prog = it.prog; if (it.env) env = it.env; try { return f(); } finally { [place, prog, env] = was; } };
      if (ok() && !it.env) for (const s = sky(); ok();) { if (there(() => s.next().done)) break; yield; }
      for (const step of [1, 2, 3]) { if (!ok()) return; there(() => tries(step === 1 && !half ? 2 : 1, (f) => { if (step === 1) { const u = use("plate"); gl.uniform1i(u.uN, 1); for (let i = 0; i < (half ? 2 : 1); i++) { if (half) gl.uniform1i(u.uPart, i); full(f, 4, 4); } } else { gl.viewport(0, 0, 4, 4); S.pw = 4; car(view(placed(v)), l, step === 3, [0, 0], step === 2); } })); yield; }
    }
    /** something is drawn into four dots that nobody sees */
    const tries = (n, f) => { const t = Array.from({ length: n }, () => tex(4, 4, gl.RGBA16F)), b = buffer(4, 4, gl.DEPTH24_STENCIL8), to = target(t); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, b); f(to); gl.deleteFramebuffer(to); gl.deleteRenderbuffer(b); t.forEach((q) => gl.deleteTexture(q)); };
    /** The last thing the card was given before a pause has to be a picture on the page. When it was something unseen (drawn or given back), Intel's driver lets the next one wait for an eighth of a second */
    const seal = () => { clearTimeout(sealer); if (!gl.isContextLost() && S && S.count && S.sums[S.turn]) deliver(null, S.sums[S.turn]); else gl.flush(); }; // through() sees to it by itself when nothing is drawn after it
    const go = (name, keep) => { const it = places[name]; if (!it || !it.done || !it.can || it === place) return false; place = it; prog = it.prog; if (it.env) env = it.env; else if (env) surroundings(); if (S) { S.made = 0; S.job = null; S.shown = -1; if (!keep) dusk(false); else if (S.count) { const t = tex(S.W, S.H, gl.RGBA8, 1, false), f = target([t]); deliver(null, S.sums[S.turn], null, null, f); gl.deleteFramebuffer(f); dusk(false); S.before = t; S.dusk = [0, 0, 1]; S.all.push(["Texture", t]); } /* as it is shown now, also in the middle of a change */ S.count = 0; S.was = []; S.each = null; } return true; };
    /** how far the evening has changed: l.dusk = [share of the time, how far the car has left its old picture, 1 from the sun outwards, -1 towards it]. false: over, the old picture is thrown away */
    const dusk = (l, u) => { if (l === false) { if (S && S.before) { gl.deleteTexture(S.before); S.all = S.all.filter((q) => q[1] !== S.before); S.before = null; } return; } const d = S.before && l.dusk; if (d) S.dusk = d; gl.uniform3f(u.uDusk, ...(d || [1, 0, 1])); S.shade = l.shade || null; gl.uniform4fv(u.uShade, S.shade || BARE); }, BARE = new Float32Array(16); // l.shade: see uShade
    /** the picture dissolves into what is drawn from now on: 14 frames, and two more over the whole surface, so that nothing of the old one stays outside the car's own area */
    const fade = () => { if (S) { S.melt = 14; S.whole = 16; } };

    const tex = (w, h, f, levels = 1, linear = true, wrap) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, f, w, h); const m = linear ? gl.LINEAR : gl.NEAREST; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, m); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : m); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    const target = (list, depth, deep) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); list.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t[0] || t, t[1] || 0)); if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); if (deep) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, deep, 0); if (!list.length) return gl.drawBuffers([gl.NONE]), f; if (list.length > 1) gl.drawBuffers(list.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); /* a surface that is not cleared completely before its first drawing takes twice its memory on Direct3D */ return f; };
    const buffer = (w, h, f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, f, w, h); return r; };
    const none = gl.createVertexArray(); let P = null, told = false; const use = (k) => { P = prog[k] || common[k] || extra[k]; gl.useProgram(P.p); let i = 15; for (const t in place.at.pictures) { if (P.u[t]) { if (!place.tex[t] && !told) { told = true; console.warn(`a picture is missing: ${t} for ${k}`); } gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, place.tex[t] || null); gl.uniform1i(P.u[t], i); } i--; } /* their places are fixed and count from above: the changes have tables of their own at 6, 7 and 8 */ return P.u; }, bind = (list) => { let i = 0; for (const k in list) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, list[k]); if (P.u[k]) gl.uniform1i(P.u[k], i); i++; } }, full = (f, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); };

    const cars = {}; let mesh = null, env = null, S = null;
    /** a car's data goes to the graphics card, piece by piece (v, l: then it is also drawn once into four dots, which is when the driver really takes it). geometry(): all at once, and it becomes the one that is drawn; show(name) brings one back that is there already */
    function* carry(name, d, v, l) {
      const held = [], vao = gl.createVertexArray(), BITE = opt.raw ? 8e6 : 393216; let plan; const up = function* (t, a) { const b = gl.createBuffer(); held.push(b); const on = () => { gl.bindVertexArray(vao); gl.bindBuffer(t, b); }; on(); gl.bufferData(t, a.byteLength, gl.STATIC_DRAW); for (let i = 0; i < a.byteLength; i += BITE) { if (i) { gl.bindVertexArray(null); yield; on(); } gl.bufferSubData(t, i, new Uint8Array(a, i, Math.min(BITE, a.byteLength - i))); } };
      yield* up(gl.ARRAY_BUFFER, d.vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, true, 16, 0); /* four where three are used: Direct3D has no form for three short ones, and the browser would rewrite the whole buffer at the first draw and keep both */ gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, 16, 6); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.BYTE, true, 16, 12); gl.bindVertexArray(null); yield;
      yield* up(gl.ARRAY_BUFFER, d.nb); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.SHORT, true, 8, 0); gl.bindVertexArray(null); yield; yield* up(gl.ELEMENT_ARRAY_BUFFER, d.ib); gl.bindVertexArray(null); yield; plan = outline(new Int16Array(d.vb)); yield;
      const t = Uint8Array.from(atob(d.card.shadow), (c) => c.charCodeAt(0)), ground = d.card.ground || [7.2, 2.4], gw = Math.round(ground[0] / 0.15), gh = Math.round(ground[1] / 0.15), ao = tex(gw, gh, gl.R8); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gw, gh, gl.RED, gl.UNSIGNED_BYTE, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); const it = { held, bytes: [d.vb, d.nb, d.ib].map((b) => b.byteLength), vao, draws: d.draws, card: d.card, ao, ground, plan, list: held[2], raw: opt.raw && /^morph/.test(opt.kind ? opt.kind() : "") ? [d.vb, d.nb, d.ib] : null };
      if (v && S && env) for (const coarse of [true, false]) { yield; const keep = mesh, pw = S.pw; mesh = it; S.pw = 4; tries(1, () => { gl.viewport(0, 0, 4, 4); car(view(placed(v)), l, coarse, [0, 0], !coarse); }); S.pw = pw; mesh = keep; }
      if (cars[name]) { held.forEach((b) => gl.deleteBuffer(b)); gl.deleteTexture(ao); gl.deleteVertexArray(vao); } else cars[name] = it; // somebody was faster
    }
    const geometry = (name, d) => { for (const s = carry(name, d); !s.next().done;); mesh = cars[name]; };
    const show = (name, soft) => { if (!cars[name]) return false; mesh = cars[name]; if (S && !soft) { S.shown = -1; S.count = 0; } return true; };
    const F0 = [0, 1];
    /** the light all round. Directions are counted from the camera, so it is right for every angle of the car */
    function* sky() {
      const base = tex(256, 128, gl.RGBA16F, 1, true, gl.REPEAT), soft = tex(512, 256, gl.RGBA16F, 6, true, gl.REPEAT), once = (t, w, h) => { const f = target([t]); full(f, w, h); gl.deleteFramebuffer(f); }; let u = use("plate"); gl.uniform2fv(u.F, F0); gl.uniform3f(u.uEye, 0, 0.7, 0); gl.uniform1f(u.uAng, 0.02); gl.uniform1i(u.uN, 40); gl.uniform1i(u.uSeed, 0); gl.uniform1f(u.uBand, 0); gl.uniform1i(u.uPart, 0); gl.uniform1i(u.uAll, 1); once(base, 256, 128); gl.uniform1i(u.uAll, 0);
      for (const [i, a] of [0.05, 0.105, 0.22, 0.46, 0.95, -1].entries()) { yield; u = use("soft"); gl.uniform2fv(u.F, F0); bind({ uBase: base }); gl.uniform1f(u.uA, a); gl.uniform1i(u.uN, opt.small ? 48 : i < 2 ? 64 : 200); once([soft, i], 512 >> i, 256 >> i); } env = place.env = { base, soft };
    }
    const surroundings = () => { for (const s = sky(); !s.next().done;); };
    /** Everything that depends on the size of the picture. W, H: dots of the page. dense: how many dots of the picture with the car come on one of them. room: which part of the height, from below, that picture takes; above it nothing ever changes.
     *  A single frame (car, depth, cur) has fewer dots than the sum of the frames (S.w): each one is shifted a little, so the sum finds all of them (opt.most) */
    function size(W, H, dense = 1, room = 1, keep = false) { // keep: what is shown now stays, and dissolves into the new one (dusk)
      const shown = () => { const t = tex(S.W, S.H, gl.RGBA8, 1, false), f = target([t]); deliver(null, S.sums[S.turn], null, null, f); gl.deleteFramebuffer(f); return t; }, IW = Math.round(W * dense), IH = Math.round(H * dense), w = IW, rows = Math.max(1, IH >> 3), h = Math.min(IH, Math.ceil(IH * room)), cells = Math.ceil((h * rows) / IH) /* the glow of the lamps is counted in cells of eight dots: they lie as in the whole stage, or a thin light would glow differently. So the last one may reach past the top of this picture (tall) */, key = [W, H, w, h, opt.most].join(); if (S && S.key === key) return false; const old = keep && S && S.count && S.sums[S.turn] && S.W === W && S.H === H ? shown() : null; if (S) { doze(); S.all.forEach(([k, o]) => gl["delete" + k](o)); S.sums.forEach((t, i) => t && (gl.deleteFramebuffer(S.sumF[i]), gl.deleteTexture(t), gl.deleteTexture(S.deeps[i]))); } const all = [], T = (...a) => { const t = tex(...a); all.push(["Texture", t]); return t; } , FB = (...a) => { const f = target(...a); all.push(["Framebuffer", f]); return f; };
      const most = opt.most || 1, cw = Math.ceil(w * most), ch = Math.ceil(h * most), part = opt.small ? 3 : 2, mw = Math.max(2, Math.round(w / part)), whole_ = Math.round(IH / part), rough = whole_ >> 5, mh = opt.small ? Math.max(2, whole_) : room < 1 && rough ? Math.ceil((h * rough) / IH) * 32 : Math.max(2, Math.round(h / part)), mv = opt.small ? Math.max(2, Math.round((whole_ * h) / IH)) : room < 1 && rough ? Math.round((h * rough * 32) / IH) : mh /* the image in the ground is drawn into its lower mv rows. Its smallest copy, from which lamps glow, has rows as high as if it were made for the whole stage; a small one keeps all the rows of the whole stage, or the card would average a thin lamp differently on the way down */, qw = Math.max(2, w >> 3), qh = Math.max(2, cells), F = gl.RGBA16F;
      const out = T(W, H, gl.RGB10_A2, 1, false), pa = T(w, h, F), pb = T(w, h, gl.RGBA8), place = T(w, h, gl.RGB10_A2);
      S = { key, W, H, IW, IH, w, h, cw, ch, most, mw, mh, mv, qw, qh, cut: h / IH, tall: (h * rows) / (IH * cells), out, pa, pb, place, deeps: [null, null], sums: [null, null], outF: FB([out]), keepF: [FB([pa]), FB([pb])], placeF: FB([place]), carF: [null, null], sumF: [null, null], turn: 0, tick: 0, count: 0, full: 2, k: 0, was: [], bodies: [], melt: 0, vp: null, all, loose: [], made: 0, job: null, band: null, awake: false };
      if (old) { S.before = old; S.dusk = [0, 0, 0]; all.push(["Texture", old]); } return true;
    }
    /** What only a moving picture needs: made when something starts to move, n surfaces at a time (true: all are here), and given back by doze() when it has come to rest. The last sum and its depth stay, so it goes on from the very same picture */
    const wakes = []; function rouse(n = 99) { // wakes: what the change that is chosen needs besides
      if (!S || S.awake) return true; const L = S.loose, F = gl.RGBA16F, T = (...a) => { const t = tex(...a); L.push(["Texture", t]); return t; }, FB = (...a) => { const f = target(...a); L.push(["Framebuffer", f]); return f; }, deep = (i) => { S.deeps[i] = tex(S.cw, S.ch, gl.DEPTH24_STENCIL8, 1, false); const f = target([], null, S.deeps[i]); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.deleteFramebuffer(f); }, sum = (i) => { S.sums[i] = tex(S.w, S.h, F); S.sumF[i] = target([S.sums[i]]); };
      const steps = [() => S.sums[0] || (sum(0), 1), () => S.sums[1] || (sum(1), 1), () => S.deeps[0] || (deep(0), 1), () => S.deeps[1] || (deep(1), 1), () => S.car || (S.car = T(S.cw, S.ch, F)), () => S.curF || (S.cur = T(S.cw, S.ch, F, 1, false), S.curF = FB([S.cur])),
        () => { if (S.mirF) return; S.mirror = T(S.mw, S.mh, F, 6); const b = buffer(S.mw, S.mh, gl.DEPTH_COMPONENT24); L.push(["Renderbuffer", b]); S.mirF = FB([S.mirror], b); S.g0 = T(S.qw, S.qh, F); S.g1 = T(S.qw, S.qh, F); S.g2 = T(S.qw, S.qh, F); S.g0F = FB([S.g0]); S.haloF = [FB([S.g1]), FB([S.g2])]; }, ...wakes];
      for (const s of steps) { const had = S.stage_ || 0; if (steps.indexOf(s) < had) continue; if (n-- <= 0) return false; s(); S.stage_ = had + 1; }
      S.carF = S.deeps.map((d) => FB([S.car], null, d)); S.awake = S.woke = true; S.stage_ = 0; return true;
    }
    function doze() {
      if (!S || (!S.awake && !S.stage_)) return; if (S.layers) { S.layers.drop(); S.layers = null; } for (const [k, o] of S.loose) gl["delete" + k](o); S.loose = []; const o = 1 - S.turn; if (S.sums[o]) { gl.deleteFramebuffer(S.sumF[o]); gl.deleteTexture(S.sums[o]); gl.deleteTexture(S.deeps[o]); S.sums[o] = S.sumF[o] = S.deeps[o] = null; }
      S.car = S.cur = S.curF = S.mirror = S.mirF = S.g0 = S.g1 = S.g2 = S.g0F = S.haloF = S.moveT = S.moveF = S.fastT = S.fastF = null; S.carF = [null, null]; S.awake = false; S.stage_ = 0; S.bodies = []; S.was = []; S.each = S.rows = S.skin = null; /* the new ones are empty: once everything is drawn, not only where the car moves. After this comes seal() */
    }
    /** how much of the height a car can take on this stage, from whatever side it is seen: the corners of the longest and highest one all the way round */
    const reach = (v) => { let top = 0; for (let a = 0; a < 6.28; a += 0.1) { const c = view({ ...v, yaw: a, side: 0, back: 0, whole: true }); for (const x of [-3.1, 2.85]) for (const z of [-1.03, 1.03]) { const m = c.m, y = 2.04, w = m[3] * x + m[7] * y + m[11] * z + m[15]; top = Math.max(top, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w); } } return Math.min(1, top * 0.5 + 0.5); };

    /** the car seen from above, in 18 points: enough to know how wide it stands in the picture */
    const outline = (P) => { const best = Array.from({ length: 9 }, () => [-9, 0, 0]), dir = best.map((_, k) => [Math.cos(k * Math.PI / 8), Math.sin(k * Math.PI / 8)]); for (let i = 0; i < P.length; i += 24) { const x = P[i] * 2.4e-4, z = Math.abs(P[i + 2]) * 2.4e-4; for (let k = 0; k < 9; k++) { const d = x * dir[k][0] + z * dir[k][1]; if (d > best[k][0]) best[k] = [d, x, z]; } } return best.flatMap(([, x, z]) => [[x, z], [x, -z]]); };
    /** On a narrow screen the near end of a car takes more room than the far one, so it seems to stand off the middle, and a long one would be cut off when seen from the side. There (v.tall, 0 to 1) it moves within its place, over the ground: to the side until both margins are the same, and back only where it would not fit. The few angles around count too, so it glides */
    function stand(m, v) {
      if (!v.tall) return [0, 0]; const tx = v.across / 2 / v.dist, room = 0.925; let side = 0, back = 0; // room: the share of the width a car may fill
      for (let i = -3; i <= 3; i++) { const yaw = v.yaw + i * 0.0465, s = Math.sin(yaw), c = Math.cos(yaw), k = (4 - Math.abs(i)) / 16; let to = 0, far = 0; for (let j = 0; j < 3; j++) { let a = 9, b = -9; for (const [x, z] of m.plan) { const q = (x * c - z * s + to) / (v.dist + far - x * s - z * c); if (q < a) a = q; if (q > b) b = q; } if (!j) far = Math.max(0, ((b - a) / (2 * tx * room) - 1) * (v.dist - 0.5)); else to -= (a + b) / 2 * (v.dist + far); } side += k * to; back += k * far; }
      return [side * v.tall, back];
    }
    const placed = (v) => { const a = stand(mesh, v); return { ...v, side: a[0], back: a[1] }; };

    /** where the camera stands: v = { yaw, pitch, dist, aim, across, asp, shift }, and how far the car has moved within its place: side, back */
    function view(v) {
      const cut = v.whole || !S ? 1 : S.cut, lift = cut - 1, shift = (v.shift + lift) / cut; /* only the lower part of the stage: the same camera, looking through a smaller window */ const cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), away = v.dist * cp + (v.back || 0), to = v.side || 0, eye = [away * sy - to * cy, v.aim + v.dist * sp, away * cy + to * sy], f = [-cp * sy, -sp, -cp * cy], rl = Math.hypot(f[0], f[2]), r = [-f[2] / rl, 0, f[0] / rl], up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], tx = v.across / 2 / v.dist, ty = tx / v.asp * cut, near = 1, far = 60, D = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
      const X = [...r, D(r)].map((q) => q / tx), Z = [...f, D(f)], Y = [...up, D(up)].map((q, i) => q / ty - shift * Z[i]), a = (far + near) / (far - near), b = (-2 * far * near) / (far - near), W = Z.map((q, i) => q * a + (i === 3 ? b : 0)), m = new Float32Array(16); for (let i = 0; i < 4; i++) { m[i * 4] = X[i]; m[i * 4 + 1] = Y[i]; m[i * 4 + 2] = W[i]; m[i * 4 + 3] = Z[i]; }
      return { eye, f, r: r.map((q) => q * tx), u: up.map((q) => q * ty), m, F: [f[0] / rl, f[2] / rl], shift, asp: v.asp / cut, tx, ang: S ? (2 * tx) / S.w : 0, dist: v.dist, fall: v.fall || 1, mid: lift / v.asp, rim: cut < 1 ? 1 : 0 };
    }
    const STILL = { spin: 0, steer: 0, lean: [0, 0, 0], white: 1, red: 1 };
    function lit(u, c, l, coarse, jit) { // everything a shader has to know about camera, light and the car that stands there
      const o = l.pose || STILL, W = coarse ? S.mw : S.pw; gl.uniformMatrix4fv(u.uVP, false, c.m); gl.uniform2fv(u.F, c.F); gl.uniform4fv(u.uM, TABLE); gl.uniform3f(u.uEye, c.eye[0], coarse ? -c.eye[1] : c.eye[1], c.eye[2]); gl.uniform1f(u.uAng, (2 * c.tx) / W); gl.uniform1f(u.uFlip, coarse ? -1 : 1); gl.uniform2f(u.uJit, jit[0], jit[1]);
      gl.uniform1f(u.uLamp, coarse ? 13 : 1); gl.uniform1f(u.uCabin, l.cabin); gl.uniform1f(u.uClean, l.clean); gl.uniform1f(u.uSweep, l.sweep); const k = Math.min(1, Math.max(0, (c.F[1] + 0.13) / 0.26)), t = k * k * (3 - 2 * k); gl.uniform2f(u.uStrip, 1 - t, t); bind({ uBase: env.base, uSoft: env.soft, uAO: mesh.ao }); gl.uniform2f(u.uGround, ...mesh.ground);
      const k_ = mesh.card; gl.uniform4f(u.uWheel, k_.axles[0][0], k_.axles[1][0], k_.hub, k_.track); gl.uniform1f(u.uTyre, k_.r / 0.388); gl.uniform4f(u.uPane, ...k_.screen.slice(0, 4)); gl.uniform1f(u.uPaneZ, k_.screen[4]); gl.uniform3f(u.uCabinAt, ...k_.cabin); gl.uniform3f(u.uCorner, k_.lamp[0], k_.lamp[1], k_.lamp[2]); gl.uniform4f(u.uSwell, ...k_.lamp.slice(3)); gl.uniform1f(u.uTail, k_.tail); gl.uniform1f(u.uHigh, k_.high ?? 0.7); gl.uniform4f(u.uBlocks, k_.blocks || 0, k_.axles[0][1] + o.spin, k_.axles[1][1] + o.spin, k_.track); gl.uniform4f(u.uLean_, Math.cos(o.lean[0]), Math.sin(o.lean[0]), o.lean[1], o.lean[2]); gl.uniform1f(u.uSteer, o.steer); gl.uniform2f(u.uWake, o.white, o.red); /* TREAD */ gl.uniform1f(u.uTread, k_.tread ?? 78);
    }
    /** l.cut: other shaders for the car, by the beginning of their names; l.more(u): their own values. l.only: "body" or "wheels" */
    function car(c, l, coarse, jit, moves) {
      const u = use((l.cut || "") + (coarse ? "coarse" : "car")), o = l.pose || STILL, draw = mesh.draws[coarse ? 1 : 0]; gl.bindVertexArray(mesh.vao); if (mesh.list) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.list); /* said again at every picture, costs nothing: whatever happened in between, a car is never without its triangles */ lit(u, c, l, coarse, jit); if (l.more) l.more(u);
      const run = (d, n) => gl.drawElementsInstanced(gl.TRIANGLES, d[1], gl.UNSIGNED_INT, d[0] * 4, n || 1), BODY = [0, 0, 0, 1, 0, 0, 0, 1], go = (key, sides, seats) => { const d = draw[key]; if (!d) return; gl.uniform1fv(u.uSides, sides); gl.uniform4fv(u.uSeats, seats || BODY); run(d, sides.length); };
      const near = c.eye[2] >= 0 ? 1 : -1, layer = (e) => { go("0" + e, [near, -near]); go("1" + e, [1]); }, wheels = () => { const A = l.axles || mesh.card.axles, four = [...A.map(() => near), ...A.map(() => -near)], seat = (f) => A.flatMap(f), all = (f) => [...seat(f), ...seat(f)]; go("2", four, all(([x, turn]) => [x, turn + o.spin, 1, 1])); go("3", four, all(([x]) => [x, 0, 2, 1])); go("4", coarse ? four : A.map(() => near), all(([x, , ca]) => [x, ca, 2, 1])); if (!coarse && !l.fast) go("5", A.map(() => 1), seat(([x, turn]) => [x, turn + o.spin, 1, near])); }; // caliper and lettering of the far wheels are out of sight; their discs and shields are not: from behind one would look right through the wheel
      const box_ = mesh.card.box, skin = (side) => { // only the panels that can face the camera from anywhere on the car
        if (coarse) return side === near && go("0s", [near, -near]); const l = draw["0s"]; if (!l) return; gl.uniform1fv(u.uSides, [side]); gl.uniform4fv(u.uSeats, BODY); let from = -1, n = 0; const flush = () => { if (n) run([from, n]); n = 0; };
        l.forEach((d, k) => { let best = k > 15 ? 1 : -9; if (k < 16) for (const a of [k, k + 0.5, k + 1]) { const w = (a / 8) * Math.PI, X = Math.cos(w), Z = Math.sin(w); best = Math.max(best, X * c.eye[0] + Z * c.eye[2] * side + Math.max(-X * box_[0], -X * box_[1]) + Math.abs(Z) * box_[3]); } if (best < -1.7) return flush(); if (!n) from = d[0]; n += d[1]; }); flush(); };
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(l.equal ? gl.LEQUAL : gl.LESS); gl.disable(gl.BLEND); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.uniform1i(u.uPass, 0); if (l.only !== "wheels") { skin(near); skin(-near); layer(""); } if (l.only !== "body") wheels(); if (!coarse && l.only !== "wheels") layer("i"); gl.disable(gl.STENCIL_TEST); if (l.only === "wheels") return gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false); gl.enable(gl.BLEND); if (!coarse) { gl.uniform1i(u.uPass, 1); gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.SRC_ALPHA); layer("g"); } gl.uniform1i(u.uPass, 2); if (coarse) { gl.depthMask(true); gl.disable(gl.BLEND); } else gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); layer("g");
      if (moves && !l.fast) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.depthMask(true); gl.colorMask(false, false, false, false); go("0g", Math.abs(c.eye[2]) < 0.45 * c.dist ? [near, -near] : [near]); go("1g", [1]); gl.colorMask(true, true, true, true); gl.disable(gl.STENCIL_TEST); } // where one looks right through the car, the panes leave their depth: what they mirror moves with them. What stands behind a pane (seats, the far pillar) keeps its own
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
    }
    /** The place, without the car: the lower part as fine as the picture with the car (S.place, and what its ground mirrors and is lit by, S.pa and S.pb), the whole stage in dots of the page (S.out). It is made strip by strip, each with all its passes in one small surface, so there are never large ones for it.
     *  First everything quickly with four passes, so that it can be shown, then once more with all of them; whole: at once with all of them. bits: how many small pieces this call does (seven are about one pass over everything). True when it is done */
    function plate(v, passes, n, whole, bits = 7) { if (S.made >= passes) return true; if (!able()) return false; S.job = S.job || work(v, passes, n, whole); while (bits-- > 0) if (S.job.next().done) { S.job = null; break; } return S.made >= passes; }
    function* work(v, passes, n, whole) {
      const quick = Math.min(4, passes), rows = Math.ceil(Math.max(S.h, S.H) / passes) + 1, wide = Math.max(S.w, S.W); if (!S.band || S.band.rows < rows) { const a = tex(wide, rows, gl.RGBA16F, 1, false), b = tex(wide, rows, gl.RGBA16F, 1, false); S.band = { rows, a, b, f: half ? [target([a]), target([b])] : [target([a, b])] }; S.all.push(["Texture", a], ["Texture", b], ...S.band.f.map((f) => ["Framebuffer", f])); }
      for (const p of whole || quick === passes ? [passes] : [quick, passes]) { for (let i = 0; i < passes; i++) for (const inner of [true, false]) yield* strip(v, i / passes, (i + 1) / passes, p, n, inner); S.made = p; if (p < passes) yield; }
      S.band.f.forEach((f) => gl.deleteFramebuffer(f)); gl.deleteTexture(S.band.a); gl.deleteTexture(S.band.b); S.all = S.all.filter((q) => q[1] !== S.band.a && q[1] !== S.band.b && !S.band.f.includes(q[1])); S.band = null;
    }
    function* strip(v, from, to, passes, n, inner) {
      const W = inner ? S.w : S.W, H = inner ? S.h : S.H, y = Math.floor(H * from), rows = Math.floor(H * to) - y; if (rows < 1 || (!inner && (y + rows) * S.IH / S.H < S.h - 2)) return; /* there it lies under the picture with the car */
      const c = view({ ...v, yaw: 0, whole: !inner }), BIT = 4; let u;
      for (let at = 0; at < passes; at += BIT) { u = use("plate"); gl.uniform2fv(u.F, c.F); gl.uniform3fv(u.uEye, c.eye); gl.uniform3fv(u.uD, c.f); gl.uniform3fv(u.uR, c.r); gl.uniform3fv(u.uU, c.u); gl.uniform1f(u.uShift, c.shift); gl.uniform2f(u.uPx, 1 / W, 1 / H); gl.uniform1f(u.uAng, (2 * c.tx) / W); gl.uniform1i(u.uN, n); gl.uniform1f(u.uBand, y);
        gl.disable(gl.SCISSOR_TEST); if (!at) { gl.clearColor(0, 0, 0, 0); for (const f of S.band.f) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clear(gl.COLOR_BUFFER_BIT); } } gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); S.band.f.forEach((f, i) => { if (half) gl.uniform1i(u.uPart, i); for (let k = at; k < Math.min(passes, at + BIT); k++) { gl.uniform1i(u.uSeed, k); full(f, W, rows); } }); gl.disable(gl.BLEND); if (at + BIT < passes) yield; }
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, W, rows); if (inner) { u = use("keep"); bind({ uA: S.band.a, uB: S.band.b }); gl.uniform1i(u.uBand, y); gl.uniform1f(u.uPlate, passes); S.keepF.forEach((f, i) => { gl.uniform1i(u.uPart, i); full(f, W, H); }); }
      u = use("mix"); bind({ uCar: S.pb, uA: S.band.a, uB: S.band.b, uMirror: S.pb, uAO: S.pb, uGlow: S.pb, uHaze: S.pb }); gl.uniform1i(u.uEmpty, 1); gl.uniform1i(u.uBand, y); gl.uniform1f(u.uPlate, passes); gl.uniform2f(u.uShake, 0, 0); gl.uniform1f(u.uAspect, c.asp); lens(u, c); full(inner ? S.placeF : S.outF, W, H); gl.uniform1i(u.uEmpty, 0); gl.disable(gl.SCISSOR_TEST); yield;
    }
    /** a lens darkens towards the sides, counted from the middle of the whole stage */
    const lens = (u, c) => { gl.uniform1f(u.uFall, c.fall); gl.uniform1f(u.uMid, c.mid); gl.uniform1f(u.uRim, c.rim); gl.uniform1f(u.uTall, S.tall); gl.uniform1f(u.uLow, S.mv / S.mh); };
    /** the last step: the picture t of the lower part, a piece of it from another one (win = [x, y, w, h] in its dots), and the place around it go to the page, or into f. l: null, as it was shown last */
    function deliver(l, t, piece, win, f = null) {
      if (!f) unseen = false; const u = use("show"); bind({ uT: t, uPiece: piece || t, uOut: S.out, uBefore: S.before || S.out }); if (l) dusk(l, u); else { gl.uniform3f(u.uDusk, ...(S.before ? S.dusk : [1, 0, 1])); gl.uniform4fv(u.uShade, S.shade || BARE); }
      gl.uniform4f(u.uRoom, S.IW, S.IH, S.h, S.IW / S.W); if (piece) gl.uniform4i(u.uWin, win[0], win[1], win[0] + win[2], win[1] + win[3]); else gl.uniform4i(u.uWin, 0, 0, 0, 0); gl.uniform1f(u.uK, f ? 0 : (S.IW > S.W ? 1.13 : 1.7) / 255); /* drawn finer and brought down the grain would be as fine as this */ gl.disable(gl.SCISSOR_TEST); full(f, S.W, S.H);
    }
    /** the part of the picture that changes when the car turns: [x, y, w, h] in pixels, from its box, its mirror image and its shadow */
    const box = (c, l, pad) => { let x0 = 1, y0 = 1, x1 = -1, y1 = -1; for (const [X, Y0, Y1, Z] of l) for (const x of [-X, X]) for (const y of [Y0, Y1]) for (const z of [-Z, Z]) { const m = c.m, w = m[3] * x + m[7] * y + m[11] * z + m[15], a = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, b = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
      const q = (v, n) => Math.min(n, Math.max(0, v)), a = q(Math.floor((x0 * 0.5 + 0.5) * S.w - pad), S.w), b = q(Math.floor((y0 * 0.5 + 0.5) * S.h - pad), S.h); return [a, b, q(Math.ceil((x1 * 0.5 + 0.5) * S.w + pad), S.w) - a, q(Math.ceil((y1 * 0.5 + 0.5) * S.h + pad), S.h) - b]; };
    const both = (a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };
    const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    const times = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let q = 0; for (let k = 0; k < 4; k++) q += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = q; } return o; };
    const inverse = (m) => { const a = [0, 1, 2, 3].map((r) => [...[0, 1, 2, 3].map((c) => m[c * 4 + r]), ...[0, 1, 2, 3].map((c) => +(c === r))]); for (let i = 0; i < 4; i++) { let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r; [a[i], a[p]] = [a[p], a[i]]; const d = a[i][i]; a[i] = a[i].map((x) => x / d); for (let r = 0; r < 4; r++) if (r !== i) { const f = a[r][i]; a[r] = a[r].map((x, k) => x - f * a[i][k]); } } const o = new Float32Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c]; return o; };
    /** l = { clean, cabin, sweep }. rest: 0 while moving, then 1, 2, 3 ... as the picture is refined */
    function draw(v, l, rest) {
      rouse(); S.each = null;
      const c = view(placed(v)), all = [0, 0, S.w, S.h]; if (S.shown !== S.made) { S.shown = S.made; S.full = 2; }
      const step = S.vp ? Math.hypot(c.eye[0] - S.eye[0], c.eye[2] - S.eye[2]) / c.dist : 9, past = step < 0.12 && S.count > 0, fresh = S.full > 0, melt = S.melt > 0 && S.count > 0, whole = S.whole > 0; if (S.whole) S.whole--; if (S.full) S.full--; if (S.melt) S.melt--;
      const k = Math.min(S.most, rest || fresh || melt ? 1 : opt.ease || 1), W = Math.round(S.w * k), Hh = Math.round(S.h * k), n = rest || (++S.tick % 8) + 1, jx = halton(n, 2) - 0.5, jy = halton(n, 3) - 0.5, jit = [jx * 2 / W, jy * 2 / Hh], small = ([a, b, w, h]) => { const x = Math.floor(a * k), y = Math.floor(b * k); return [x, y, Math.ceil((a + w) * k) - x, Math.ceil((b + h) * k) - y]; }; S.pw = W;
      const [xr, xf, high, wide] = mesh.card.box, X = Math.max(-xr, xf) + 0.13, Z = wide + 0.13, body = box(c, [[X, 0, high + 0.04, Z]], 6), now = box(c, [[X, 0, high + 0.04, Z], [X - 0.06, -high, 0, Z - 0.1], [mesh.ground[0] / 2, 0, 0, mesh.ground[1]]], Math.round(S.w * 0.035)), area = fresh || melt || whole || S.was.length < 2 ? all : S.was.reduce(both, now); S.was = [now, ...S.was].slice(0, 2);
      if (rest || fresh || !past || S.woke || !opt.small || S.tick & 1) { S.woke = false; // on a phone the image in the wet ground follows with every second frame
      gl.bindFramebuffer(gl.FRAMEBUFFER, S.mirF); gl.viewport(0, 0, S.mw, S.mv); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); car(c, l, true, jit); gl.bindTexture(gl.TEXTURE_2D, S.mirror); gl.generateMipmap(gl.TEXTURE_2D); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, S.carF[1 - S.turn]); gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 1); gl.enable(gl.SCISSOR_TEST); gl.scissor(...(S.k === k && S.bodies.length > 1 && !fresh ? small(S.bodies.reduce(both, body)) : all)); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.scissor(...small(body)); const partOld = S.ko || k; S.bodies = S.k === k ? [body, ...S.bodies].slice(0, 2) : [body]; S.ko = k; S.k = k; car(c, l, false, jit, rest < 2); gl.disable(gl.SCISSOR_TEST);
      let u = use("bright"); bind({ uT: S.car }); gl.uniform2f(u.uPx, 1 / S.cw, 1 / S.ch); gl.uniform2f(u.uPart, W / S.cw, Hh / S.ch / S.tall); full(S.g0F, S.qw, S.qh); u = use("halo"); gl.uniform2f(u.uPx, 1 / S.qw, 1 / S.qh); const cell = S.w / (2 * c.tx * c.dist) / 8 / 1.58; [[S.g0, (opt.small ? 0.046 : 0.056) * cell], [S.g1, (opt.small ? 0.14 : 0.24) * cell]].forEach(([t, r], i) => { bind({ uT: t }); gl.uniform1f(u.uR, Math.max(0.4, r)); full(S.haloF[i], S.qw, S.qh); }); /* as wide as in the path-traced picture, in metres at the car; the second is made from the first, so it has no grain */
      u = use("mix"); bind({ uCar: S.car, uA: S.pa, uB: S.pb, uMirror: S.mirror, uAO: mesh.ao, uGlow: S.g1, uHaze: S.g2 }); gl.uniform2f(u.uGround, ...mesh.ground); gl.uniform3fv(u.uEye, c.eye); gl.uniform3fv(u.uD, c.f); gl.uniform3fv(u.uR, c.r); gl.uniform3fv(u.uU, c.u); gl.uniform1f(u.uShift, c.shift); gl.uniform1f(u.uSeed, n % 64); gl.uniform1f(u.uPxM, S.mw / (2 * c.tx * c.dist)); gl.uniform1f(u.uAspect, c.asp); lens(u, c); gl.uniform4f(u.uBox, xr, xf, wide, mesh.card.axles[0][0]); gl.uniform1f(u.uRear, mesh.card.axles[1][0]); gl.uniformMatrix4fv(u.uVP, false, c.m); gl.uniform1i(u.uTaps, rest ? (opt.small ? 8 : 16) : opt.small ? 5 : 6); gl.uniform1f(u.uSoftest, Math.min(5, Math.max(opt.small ? 4 : 4.5, Math.log2(S.mw / 40)))); gl.uniform2f(u.uShake, 0, 0); gl.uniform1i(u.uMoving, rest ? 0 : 1); const thin = Math.max(0, (k - 0.6) / 0.4) ** 2; gl.uniform2f(u.uSpread, 0.095 * thin, 0.045 * Math.min(1, Math.max(0, S.w / (2 * c.tx * c.dist) / 80 - 1.65)) * thin);
      gl.uniform1i(u.uEmpty, 0); gl.uniform2f(u.uShake, jx / W, jy / Hh);
      const [ax, ay, aw, ah] = small(area); gl.enable(gl.SCISSOR_TEST); gl.scissor(ax - 2, ay - 2, aw + 4, ah + 4); full(S.curF, W, Hh); // two dots more than are shown, because the sum looks at its neighbours
      // into the sum: how much of the new frame it takes
      const from = S.turn, to = 1 - from; let part; if (melt) part = S.melt > 4 ? 0.2 : 0.5 - 0.06 * S.melt; /* quicker towards the end: 1 percent is left for the last two */ else if (!past || (fresh && !rest)) { part = 1; S.count = 1; } else if (!rest) { part = 0.09 + 0.20 * Math.min(1, step / 0.03); S.count = 3; } else { S.count++; part = Math.min(1.7 / (rest + 2.2), 0.12 + 0.02 * rest); } S.turn = to;
      u = use("sum"); bind({ uCur: S.cur, uDeep: S.deeps[to], uDeepOld: S.deeps[from], uOld: S.sums[from], uPlace: S.place }); gl.uniform2f(u.uPartOld, Math.round(S.w * partOld) / S.cw, Math.round(S.h * partOld) / S.ch); gl.uniform2f(u.uRes, W, Hh); gl.uniform2f(u.uFull, S.w, S.h); gl.uniform2f(u.uShift, jx, jy); gl.uniform1f(u.uNew, part); gl.uniform1f(u.uFast, rest ? 0 : Math.min(1, step / 0.015)); gl.uniform1i(u.uMoves, past && !fresh && !melt && rest < 2 ? 1 : 0); gl.uniform1i(u.uMelt, melt ? 1 : 0); gl.uniformMatrix4fv(u.uBack, false, S.vp ? times(S.vp, inverse(c.m)) : c.m); gl.scissor(...area); full(S.sumF[to], S.w, S.h); gl.disable(gl.SCISSOR_TEST); S.vp = c.m; S.eye = c.eye;
      deliver(l, S.sums[to]);
    }
    const kit = { rouse, seal, calm, through, wakes, opt, cars, HEAD, FULL, DUSK, dusk, lens, deliver, MIX, SUM, CARV, CARF, lit, tex, target, get at() { return place && place.at; }, get env() { return env; }, more, use, bind, full, view, stand, car, box, both, halton, times, inverse, get S() { return S; }, get mesh() { return mesh; }, set mesh(m) { mesh = m; } }; // what the road needs to draw more than one car
    /** Everything goes, at once. To give up the context alone is not enough: the browser would keep its memory until it tidies up */
    const free = () => { gone = true; clearTimeout(sealer); if (dot) { gl.deleteFramebuffer(dot.f); gl.deleteTexture(dot.t); dot = null; } if (S) { doze(); S.all.forEach(([k, o]) => gl["delete" + k](o)); S.sums.forEach((t, i) => t && (gl.deleteFramebuffer(S.sumF[i]), gl.deleteTexture(t), gl.deleteTexture(S.deeps[i]))); S = null; } for (const n in cars) { cars[n].held.forEach((b) => gl.deleteBuffer(b)); gl.deleteTexture(cars[n].ao); gl.deleteVertexArray(cars[n].vao); delete cars[n]; } mesh = null; for (const n in places) { const it = places[n]; for (const t in it.tex) gl.deleteTexture(it.tex[t]); if (it.env) { gl.deleteTexture(it.env.base); gl.deleteTexture(it.env.soft); } for (const p in it.prog) gl.deleteProgram(it.prog[p].p); delete places[n]; } for (const p in common) { gl.deleteProgram(common[p].p); delete common[p]; } for (const p in extra) { gl.deleteProgram(extra[p].p); delete extra[p]; } place = prog = env = null; alive.forEach((s, k) => s.forEach((o) => gl["delete" + k](o))); canvas.width = canvas.height = 1; gl.flush(); const x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); };
    const again = () => { if (S) { S.made = 0; S.job = null; S.shown = -1; S.count = 0; } };
    return { gl, programs, go, light, dusk, placed: (name) => !!(places[name] && places[name].done && places[name].can), able, tidy, seal, fade, geometry, carry, sky, show, card: (name) => cars[name] && cars[name].card, stand: (name, v) => stand(cars[name], v), kit, at: (v) => view({ ...v, whole: true }).m, reach, has: (name) => !!cars[name], surroundings, size, rouse, doze, through, behind, sent, free, get awake() { return !!S && S.awake; }, tune: (o) => Object.assign(opt, o), again, plate, draw, get ok() { return !!mesh && !!env; }, get made() { return S ? S.made : 0; } };
  }

  /* ================= fetching: once, and only when the picker comes near ================= */
  const asked = {};
  const data = (name, small, later) => { if (!asked[name]) (asked[name] = new Promise((done, fail) => { // later: nobody waits for it yet, so everything else on the page goes first
    if (!CARS[name]) return fail(new Error("no such car: " + name)); if (!window.DecompressionStream || !window.Worker) return fail(new Error("too old for the live car"));
    const w = new Worker(URL.createObjectURL(new Blob([`(${unpacker})()`], { type: "text/javascript" }))); w.onmessage = (m) => { w.terminate(); if (m.data.error) fail(new Error(m.data.error)); else done(m.data); }; w.onerror = (e) => fail(new Error(e.message)); w.postMessage({ url: new URL(`/static/brand/${name}${small ? "-m" : ""}.car.gz?${CARS[name]}`, location.href).href, mats: small ? { ...KIND, cell: 0.048 } : KIND, later });
  })).catch(() => { delete asked[name]; }); return asked[name]; }; // what failed may be asked for again

  /** the unpacked numbers are gone from here once a card has them; for a new one they are asked for again (from the browser's own store) */
  const forget = () => { for (const k in asked) delete asked[k]; };
  return { create, data, forget, cars: Object.keys(CARS), RAD };
})();
