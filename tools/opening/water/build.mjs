/*
 * static/opening-water.js from the four files beside this one, in this order: node build.mjs [--full: with every comment]
 *   bonnet.js     what the page loads and what a millimetre of the paint is in the picture
 *   programs.js   the shaders: the shape of a drop, how several become one surface, what the water shows
 *   life.js       how water behaves: grip, wind, weight, joining, the drizzle, the runs by themselves
 *   draw.js       the order of drawing, and what the page can call
 * They are pieces of one function, so they do not run by themselves. The page gets them without comments; change the pieces, never the result.
 * With ESBUILD=<folder of an esbuild that is on this computer> names become short as well, which saves a tenth. Without it everything works the same.
 */
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { fileURLToPath } from "node:url"; const HERE = path.dirname(fileURLToPath(import.meta.url)), all = ["bonnet", "programs", "life", "draw"].map((n) => fs.readFileSync(path.join(HERE, n + ".js"), "utf8").replace(/\r\n/g, "\n")).join("");
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/ .*$/gm, "$1").replace(/^\s+/gm, "").replace(/[ \t]+$/gm, ""), tight = (s) => s.replace(/`(?:[^`\\]|\\.)*`/g, (t) => (/gl_Position|void main|uniform |float |vec2 /.test(t) ? t.split(/(\$\{[^}]*\})/).map((p) => (p.startsWith("${") ? p : p.replace(/ ?([=+*/<>(){},;:?&|]) ?/g, "$1"))).join("") : t)); // spaces in the shaders; never around a minus, where a - -b would become a--b
let out = process.argv.includes("--full") ? all : bare(all); if (process.env.ESBUILD && !process.argv.includes("--full")) { const { transformSync } = createRequire(path.join(process.env.ESBUILD, "package.json"))("esbuild"); out = tight(transformSync(out, { minify: true, target: "es2020" }).code); }
fs.writeFileSync(path.join(HERE, "../../../static/opening-water.js"), process.argv.includes("--full") ? out : "/* The opening, version \"water\": drops on a waxed bonnet in the evening. Put together by tools/opening/water/build.mjs from the four commented files there; change those, not this one. */\n" + out); console.log("written", out.length);
