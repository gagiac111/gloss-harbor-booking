/*
 * Takes the grain out of what the lens has blurred: calm(picture, camera, folder with sedan.bin) -> picture
 * The renderer sends single rays through the lens. A drop far from the focus mirrors the sun into few of them, so its soft disc comes out as a handful of bright dots. Nothing real can be finer there
 * than that disc, so the light is averaged over about a quarter of it, as light and not as picture values. Where the lens is sharp the picture stays as it is, point for point.
 */
import { bonnet } from "./lay.mjs"; import { sub, dot } from "./beads.mjs";
const LIGHT = new Float32Array(256).map((_, i) => { const y = Math.min(0.985, (i / 255) ** 2.2), a = 2.51 - 2.43 * y, b = 0.03 - 0.59 * y; return (-b + Math.sqrt(b * b + 0.56 * a * y)) / (2 * a); }), seen = (x) => 255 * Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2);
export function calm(img, cam, DIR, share = 0.23) {
  const { w, h, d } = img, B = bonnet(DIR, cam, w < 1000), S = 20, nx = Math.ceil(w / S) + 2, ny = Math.ceil(h / S) + 2, G = new Float32Array(nx * ny), far = h / 2 / Math.tan((cam.fov * Math.PI) / 360);
  // the radius of the lens's disc in picture points; above the bonnet everything is farther away than its edge, so that is taken for all of it
  for (let i = 0; i < nx; i++) { let last = 0; for (let j = ny - 1; j >= 0; j--) { const p = j * S <= h ? B.hit(i * S, j * S) : null; if (p) { const z = dot(sub(p, cam.eye), B.f); last = Math.max(last && j * S < h * 0.7 ? last : 0, (cam.aperture * Math.abs(z - cam.focus)) / (cam.focus * z) * far); } G[j * nx + i] = last; } }
  const sigma = (x, y) => { const a = x / S, b = y / S, i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * nx + i; return share * ((G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + nx] * (1 - u) + G[k + nx + 1] * u) * v); };
  let a = new Float32Array(w * h * 3), b = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) a[i * 3 + c] = LIGHT[d[i * 4 + c]];
  for (const [step, n, at] of [[3, w, (x) => x], [3 * w, h, (_, y) => y]]) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 3, s = sigma(x, y); if (s < 0.3) { b[o] = a[o]; b[o + 1] = a[o + 1]; b[o + 2] = a[o + 2]; continue; } const R = Math.ceil(s * 2.6), p = at(x, y); let q = 0, r0 = 0, r1 = 0, r2 = 0; for (let k = -R; k <= R; k++) { if (p + k < 0 || p + k >= n) continue; const g = Math.exp((-k * k) / (2 * s * s)), m = o + k * step; q += g; r0 += a[m] * g; r1 += a[m + 1] * g; r2 += a[m + 2] * g; } b[o] = r0 / q; b[o + 1] = r1 / q; b[o + 2] = r2 / q; } [a, b] = [b, a]; }
  const out = Buffer.from(d); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sigma(x, y) >= 0.3) { const i = y * w + x; for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(seen(a[i * 3 + c])); } return { w, h, d: out };
}
