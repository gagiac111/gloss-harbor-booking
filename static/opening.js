/*
 * The first picture of the page, and what moves in it.
 *
 * The picture itself is finished: brand/opening-<version>-<place>.webp, "-m" for phones. The style sheet shows it, so it is there at once and
 * stays when nothing else can run. Over it lies a clear canvas that draws only what has changed since. Where nothing has moved the visitor
 * sees the picture itself, and when everything has come to rest nothing is drawn at all.
 *
 *   water   drops on the bonnet. The pointer is the blower that dries a car; on a phone the finger and the scrolling do it (opening-water.js)
 *   whole   a car under road dust with the water halfway down. It finishes a part by itself, the hand does the rest (opening-whole.js)
 *
 * booking.js calls GlossOpen.mount() once the open days are on screen, and GlossOpen.show("whole-harbor") for another version or background.
 */
window.GlossOpen = (() => {
  const root = document.documentElement, hero = document.querySelector(".hero"); // which file of a picture this screen gets is settled in the head of index.html (GH_SHOT)
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), phone = matchMedia("(max-width: 720px)"), spare = () => !!(navigator.connection && navigator.connection.saveData);
  const files = new Map(), script = window.GH && GH.script ? GH.script : (name) => { if (!files.has(name)) files.set(name, new Promise((ok, no) => { const s = document.createElement("script"); s.src = window.GH && GH.url ? GH.url(name + ".js") : `/static/${name}.js`; s.onload = ok; s.onerror = no; document.head.append(s); })); return files.get(name); };
  const bitmap = async (name, part) => { let why; for (const f of GH_SHOT(name, part)) try { const b = await (await fetch(f, { cache: "force-cache" })).blob(); await still(); return await createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" }); } catch (e) { why = e; } throw why; };
  // A strong computer builds the water in one go, with a short breath between two pieces; only when somebody scrolls it waits. Waiting for the next picture after each of the thirty pieces would leave the drops standing for half a second
  const door = new MessageChannel(), at_door = []; door.port1.onmessage = () => at_door.shift()(); const breath = () => new Promise((ok) => { at_door.push(ok); door.port2.postMessage(0); }), brisk = () => !!window.GlossTier && GlossTier.now === 2 && !document.hidden && !GlossStill.moving;
  const still = () => brisk() ? breath() : (window.GlossStill ? GlossStill() : new Promise((ok) => { const t = setTimeout(ok, 60); requestAnimationFrame(() => { clearTimeout(t); setTimeout(ok); }); })), moves = () => !!window.GlossStill && GlossStill.moving, LEFT = Symbol("left"); // pace.js. Every piece of work that is not the moving water itself is done after still(): while somebody scrolls nothing is built, unpacked, emptied or given back
  const put = (name) => { root.style.setProperty("--shot", GH_BACK(name)); root.dataset.pic = name; }, over_ = (name) => { const n = document.createElement("div"); n.className = "hero-pic"; n.dataset.pic = name; n.style.backgroundImage = GH_BACK(name); return n; };
  let live = null, turn = 0, ready = false, busy = null; const tier = window.GlossTier, building = (p) => (tier && tier.busy ? tier.busy(p) : p); // pace.js: how much this device can carry. What is being built does not count as slow

  /* ---- one live picture: canvas, place on the page, input, loop ---- */
  async function start(name, mine) {
    if (calm.matches || spare() || !window.createImageBitmap || (tier && !tier.now)) return null;
    const small = phone.matches, [version, place] = name.split("-"), canvas = document.createElement("canvas"), held = []; canvas.className = "hero-paint"; canvas.setAttribute("aria-hidden", "true");
    let making = true; const rest = async () => { await still(); if (making && (mine !== turn || !inView)) throw LEFT; }, hold = async (p) => { const b = await p; held.push(b); return b; }; // who has gone on before it is ready gets nothing built behind his back: at the next pause it is given up
    do { await rest(); if (!brisk()) await new Promise((ok) => setTimeout(ok, 30)); } while (moves()); // not right after a picture: the card would still be at it, and asking for a context waits for that
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) return null; gl.getExtension("OES_texture_float_linear");
    const give = () => { GlossGL.empty(gl); canvas.width = canvas.height = 1; const x = gl.getExtension("WEBGL_lose_context"); x && x.loseContext(); }; /* in this order: giving up the context alone frees nothing until the browser tidies up some time */ let scene; try { await rest(); await script("opening-" + version); await rest(); scene = await (version === "water" ? window.GlossOpenWater : window.GlossOpenWhole)({ gl, small, rest, lite: !!tier && tier.now === 1, place, picture: () => hold(bitmap(name)), under: () => hold(bitmap(name, "-under")), data: async () => { const r = await fetch(`/static/brand/opening-${version}${small ? "-m" : ""}.bin${version === "water" ? ".gz" : ""}?5`); return (version === "water" ? new Response(r.body.pipeThrough(new DecompressionStream("gzip"))) : r).arrayBuffer(); }, light: () => hold(bitmap(`${version}-light-${place}`, "")) }); await rest(); } catch (e) { held.forEach((b) => b.close()); give(); throw e; }
    making = false; window.GlossFree && (GlossFree.gl = gl); hero.prepend(canvas);
    const P = scene.plate, pace = window.GlossPace ? GlossPace() : () => 1; let fade = null, map = null, raf = 0, last = 0, tick = 0, beat = 17, touched = -1e9, seen = false, gone = false, share = 1, box = null;
    // where the picture lies in the opening (the same sum the browser does for background-size: cover), and the part of the canvas that is needed
    function fit() {
      const W = hero.clientWidth, H = hero.clientHeight, s = Math.max(W / P.w, H / P.h), [ox, oy] = getComputedStyle(hero).backgroundPosition.split(" ").map((v) => parseFloat(v) / 100), left = (W - P.w * s) * ox, top = (H - P.h * s) * oy, R = P.live, dpr = Math.min(devicePixelRatio || 1, 3);
      const x0 = Math.floor(Math.max(0, left + R[0] * s)), y0 = Math.floor(Math.max(0, top + R[1] * s)), x1 = Math.ceil(Math.min(W, left + (R[0] + R[2]) * s)), y1 = Math.ceil(Math.min(H, top + (R[1] + R[3]) * s)), k = Math.min(dpr, Math.max(1, 1.15 / s)) * share, w = Math.max(1, Math.round((x1 - x0) * k)), h = Math.max(1, Math.round((y1 - y0) * k));
      Object.assign(canvas.style, { left: x0 + "px", top: y0 + "px", width: x1 - x0 + "px", height: y1 - y0 + "px" }); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      map = { s, left, top, view: [(x0 - left) / s, (y0 - top) / s, (x1 - left) / s, (y1 - top) / s] }; box = null; scene.draw(map.view, w, h, s);
    }
    function frame(t) { raf = 0; if (gone || !seen || document.hidden) return; const gap = t - tick; tick = t; if (gap > 2 && gap < 40) beat += (gap - beat) * 0.1; /* beat: how often this screen shows a picture. About 140 a second are enough on any screen; where only slow water moves by itself (gentle) 60 to 85 are, so the computer stays cool. On a weak one also while the page scrolls: it needs the time for that */
      if (t >= last && t - last < (scene.gentle && t - touched > 2500 ? (Math.max(1, Math.floor(16.9 / beat)) - 0.5) * beat : weak() && moves() ? 12.5 : 6.6)) { raf = requestAnimationFrame(frame); return; } const dt = Math.min(0.034, Math.max(0.001, (t - last) / 1000)); last = t; const more = scene.step(dt, t / 1000) || !!fade, p = Math.max(0.6, pace(t, !more)); /* how fine it is drawn: coarser when the device is late, finer again later, always drawn anew in the same moment */ if (fade) mix(dt / 0.7); if (p < share - 0.01 || (p > share + 0.01 && !moves())) { share = p; fit(); } else scene.draw(map.view, canvas.width, canvas.height, map.s); if (more && !raf) raf = requestAnimationFrame(frame); }
    // another background for the same version: the page's picture and what is drawn over it change in step, so nothing that has been wiped or moved is lost
    const mix = (d) => { const f = fade; f.k = Math.min(1, f.k + d); const e = f.k * f.k * (3 - 2 * f.k); f.over.style.opacity = e; scene.blend(e); if (f.k >= 1) { fade = null; f.ok(); } };
    async function change(next, over) { if (fade) mix(1); const [v, where] = next.split("-"); await scene.change(await Promise.all([bitmap(next), bitmap(next, "-under"), ...(scene.extra ? [bitmap(`${v}-light-${where}`, "")] : [])]), where); if (gone) return; await new Promise((ok) => { fade = { k: 0, over, ok }; if (seen && !document.hidden) wake(); else { mix(1); map && scene.draw(map.view, canvas.width, canvas.height, map.s); } }); api.name = next; }
    const wake = () => { if (!raf && !gone && seen && !document.hidden) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } };
    let bell = 0; scene.ring = (ms) => { clearTimeout(bell); bell = setTimeout(wake, ms); }; // the scene asks to be woken later. Until then nothing is drawn
    /* the pointer, in points of the picture. Speeds in screen points per millisecond, so a flick means the same on every screen */
    const hands = new Map();
    function hand(id, X, Y, t) { box ||= hero.getBoundingClientRect(); const x = X - box.left, y = Y - box.top, h = hands.get(id), p = [(x - map.left) / map.s, (y - map.top) / map.s]; if (h) { const ms = Math.max(4, t - h.t); scene.move(id, h.p, p, (X - h.X) / ms, (Y - h.Y) / ms, 1 / map.s); } else scene.move(id, p, p, 0, 0, 1 / map.s); hands.set(id, { X, Y, t, p }); touched = performance.now(); wake(); }
    const on = [], add = (n, type, fn) => { n.addEventListener(type, fn, { passive: true }); on.push(() => n.removeEventListener(type, fn)); };
    add(hero, "pointermove", (e) => { if (e.pointerType !== "touch" && map) hand("p", e.clientX, e.clientY, e.timeStamp); }); add(hero, "pointerleave", () => hands.delete("p"));
    add(hero, "touchstart", (e) => { for (const f of e.changedTouches) { hands.delete(f.identifier); map && hand(f.identifier, f.clientX, f.clientY, e.timeStamp); } }); add(hero, "touchmove", (e) => { if (map) for (const f of e.changedTouches) if (weak() && performance.now() - rolled < 150) hands.delete(f.identifier); else hand(f.identifier, f.clientX, f.clientY, e.timeStamp); });
    for (const n of ["touchend", "touchcancel"]) add(hero, n, (e) => { for (const f of e.changedTouches) hands.delete(f.identifier); });
    // scrolling stirs the water on a phone. Not on a weak device: there it would take the time away from the scrolling itself; the finger that wipes across it still moves it, and what is running runs on
    const weak = () => !!tier && tier.now === 1; let was = null, rolled = -1e9; add(window, "scroll", () => { box = null; rolled = performance.now(); if (!seen || weak() || !small || !scene.scroll) { was = null; return; } /* asking where the page stands makes the browser lay it out at once: only while the opening is in view */ const y = scrollY, d = was === null ? 0 : y - was; was = y; scene.scroll(d); touched = performance.now(); wake(); });
    const size = new ResizeObserver(() => !gone && fit()); size.observe(hero);
    // in view means: below the fixed bar at the top. A strip of the opening that lies under the bar is not seen, so nothing is drawn or worked out for it
    const look = (now) => { if (now === seen) return; seen = now; if (seen) { scene.hello && scene.hello(); wake(); } else if (scene.away) still().then(() => { if (gone || seen || !map) return; scene.away(); scene.draw(map.view, canvas.width, canvas.height, map.s); }); /* the bonnet as it was, at the first pause. Who comes back before that finds it as he left it */ }; add(document, "visibilitychange", wake);
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (gone) return; stop(); tier && tier.drop("lost the graphics context", 0); });
    // the end: what moves fades away over the finished picture, then textures, targets, programs and the context itself are given back. Where nobody can see it, at once
    function stop(now = false) { if (gone) return; gone = true; clearTimeout(bell); cancelAnimationFrame(raf); size.disconnect(); on.forEach((f) => f()); const end = () => { canvas.remove(); try { scene.dispose(); } catch {} give(); }; if (now) { end(); return; } canvas.style.transition = "opacity 0.5s"; canvas.style.opacity = 0; setTimeout(() => still().then(end), 600); }
    const api = { dead: () => gone, stop, wake, scene, name, small, change, moving: () => raf !== 0 && !gone, look, get fading() { return !!fade; } }; fit(); look(inView); return api;
  }
  const begin = async (name) => { const mine = turn; asleep = !inView; if (asleep) return; try { live = await start(name, mine); } catch (e) { if (e !== LEFT) console.warn(e); else if (mine === turn) asleep = true; } };

  /* ---- only while it is looked at. In view means: below the fixed bar at the top; a strip of the opening under the bar is not seen. Out of view nothing is drawn, and after some seconds everything
     is given back: there the finished picture stands alone, and to the eye that is the same. Who comes back finds that picture, and a moment later, when the page no longer moves, the water on it. Giving back waits for a pause as well. Whoever goes up and down often waits longer each time
     before it is given back, so it is not built over and over ---- */
  const bar = document.querySelector("header"); let inView = false, asleep = false, nap = 0, round = 0, patience = 4000, rousing = false, showing = 0, told; const known = new Promise((ok) => { told = ok; }); // known: the browser has said for the first time whether the opening is in view
  const sleep = () => { if (!live || live.dead()) return; if (live.fading) return later(); live.stop(true); live = null; asleep = true; patience = Math.min(32000, patience * 2); }, stay = () => { clearTimeout(nap); round++; }, later = (ms = patience) => { stay(); const r = round; nap = setTimeout(() => still().then(() => r === round && sleep()), ms); };
  const rouse = async () => { if (!asleep || rousing) return; rousing = true; await still(); rousing = false; if (asleep && inView && !showing && !document.hidden) building(begin(root.dataset.pic)); };
  new IntersectionObserver((e) => { inView = e[e.length - 1].isIntersecting; told(); if (live) live.look(inView); if (inView) { stay(); rouse(); } else later(); }, { rootMargin: `-${(bar ? bar.offsetHeight : 0) + 24}px 0px 0px 0px`, threshold: 0.03 }).observe(hero);
  document.addEventListener("visibilitychange", () => { if (document.hidden) later(30000); else if (inView) { stay(); rouse(); } else later(); });

  // this device turned out too weak: what moves fades away over the finished picture, then everything of it is given back (stop)
  if (tier) tier.on((now) => { if (now) { still().then(() => live && live.scene.lighten && tier.now === 1 && live.scene.lighten()); return; } turn++; if (live) { live.stop(); live = null; } });

  /* ---- another version or background: the new picture comes up over the old one ---- */
  const show = async (name) => { showing++; try { return await change_(name); } finally { showing--; rouse(); } };
  async function change_(name) {
    if (root.dataset.pic === name && !hero.querySelector(".hero-pic")) return; const mine = ++turn;
    let there = false; for (const f of GH_SHOT(name)) { const img = new Image(); img.src = f; there = await img.decode().then(() => true, () => false); if (there) break; } if (!there) return; await busy; if (mine !== turn) return; // busy: one change of background is always finished before the next begins
    if (live && !live.dead() && live.small === phone.matches && live.name.split("-")[0] === name.split("-")[0]) { // only the background changes
      hero.querySelectorAll(".hero-pic").forEach((n) => n.remove()); const over = over_(name); over.style.transition = "none"; hero.prepend(over);
      busy = building(live.change(name, over)).catch((e) => { console.warn(e); over.style.opacity = 1; }).then(async () => { put(name); await new Promise((r) => (document.hidden ? r() : requestAnimationFrame(() => requestAnimationFrame(r)))); over.remove(); }); return busy; }
    if (live) { live.stop(); live = null; } // the old one stays alive until the new picture is really there
    hero.querySelectorAll(".hero-pic").forEach((n) => n.remove()); const over = over_(name); hero.prepend(over);
    if (!calm.matches) { over.getBoundingClientRect(); over.classList.add("on"); await new Promise((r) => setTimeout(r, 720)); if (mine !== turn) return; }
    put(name); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); over.remove(); if (ready && inView) await building(begin(name)); else asleep = ready;
  }
  phone.addEventListener("change", () => { if (!ready || (live && live.small === phone.matches)) return; turn++; if (live) { live.stop(); live = null; } begin(root.dataset.pic); });
  calm.addEventListener("change", () => { if (!ready) return; turn++; if (live) { live.stop(); live = null; } begin(root.dataset.pic); });
  return { show, async mount() { await Promise.race([known, new Promise((ok) => setTimeout(ok, 1000))]); ready = true; return begin(root.dataset.pic); }, get live() { return live; }, get moving() { return !!live && live.moving(); } }; // moving: something is being drawn right now. booking.js builds the next scene in a pause
})();

/* The few WebGL calls both versions need */
window.GlossGL = (gl, rest) => {
  const made = GlossGL.made.get(gl) || { programs: [], textures: [] }; GlossGL.made.set(gl, made);
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const HEAD = "#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n", par = gl.getExtension("KHR_parallel_shader_compile");
  rest ||= () => new Promise((ok) => { const t = setTimeout(ok, 60); requestAnimationFrame(() => { clearTimeout(t); setTimeout(ok); }); }); // between two pieces of work: until the next picture of the page is out, and as long as somebody scrolls
  return {
    // a program is only begun here. Asking for it before it is finished would hold the whole page up until it is, so its uniforms (u) are there only after ready()
    program(vs, fs) { const p = gl.createProgram(), u = {}; made.programs.push(p); let a, b; const q = { p, u, begin() { a = sh(gl.VERTEX_SHADER, HEAD + vs); b = sh(gl.FRAGMENT_SHADER, HEAD + fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); },
      done() { if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(a) + gl.getShaderInfoLog(b) + gl.getProgramInfoLog(p)); const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const w = gl.getActiveUniform(p, i).name.replace("[0]", ""); u[w] = gl.getUniformLocation(p, w); } for (const s of [a, b]) { gl.detachShader(p, s); gl.deleteShader(s); } /* a finished program does not need its text any more */ } }; if (par) q.begin(); return q; },
    // the browser builds them beside the page and says when one is finished; it is asked once per picture. A browser that cannot say so gets one at a time, with pauses in between
    async ready(all) { for (const q of all) { if (!par) { q.begin(); await rest(); } while (par && !gl.isContextLost() && !gl.getProgramParameter(q.p, par.COMPLETION_STATUS_KHR)) { await new Promise((ok) => setTimeout(ok, 4)); await rest(); } q.done(); await rest(); } }, rest,
    async turns(work, ms) { for (;;) { const t = performance.now(); let r; do r = work.next(); while (!r.done && performance.now() - t < ms); if (r.done) return r.value; await rest(); } }, // a long sum in short turns, one for each picture
    texture(source, { w, h, inner = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, mips = false } = {}) { const t = gl.createTexture(); made.textures.push(t); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); if (source && !ArrayBuffer.isView(source)) gl.texImage2D(gl.TEXTURE_2D, 0, inner, format, type, source); else gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, source || null); if (mips) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; },
    target(w, h, inner, format, type) { const tex = this.texture(null, { w, h, inner, format, type }), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { tex, fb, w, h }; },
    // can this card really draw into it? Asked only when everything begun so far is through: asked at once, the page would stand still until then
    async sure(t) { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); while (f && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED) await rest(); gl.deleteSync(f); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error("this card cannot draw the opening"); },
    bind(unit, tex, at) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(at, unit); },
  };
};
// everything that was made in this context, also by a scene that was given up half way
GlossGL.made = new WeakMap();
GlossGL.empty = (gl) => { const m = GlossGL.made.get(gl); if (!m) return; GlossGL.made.delete(gl); gl.useProgram(null); m.programs.forEach((p) => gl.deleteProgram(p)); m.textures.forEach((t) => gl.deleteTexture(t)); };
