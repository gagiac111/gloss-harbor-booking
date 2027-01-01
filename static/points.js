/*
 * All 18 points. Each one is a short clip in /static/points, with a before and an after still. There are three sizes, NN for
 * dense screens, NN-s for ordinary ones and NN-m for phones, each as NN.av1.mp4 (small, newer devices) and NN.mp4 (H.264, all others).
 * Near the screen only the picture a clip opens on is loaded. The clip itself follows when someone stays, and starts with its first
 * pieces; the next one only once this one has been watched for a while. Out of sight the decoder and its pictures are given back.
 * Devices without live graphics (GlossTier 0) and visitors who save data see the picture; a clip plays when they ask for it.
 * Console: GlossPoints.show(6) plays a point, GlossPoints.show(6, 0.5) holds it halfway.
 */
window.GlossPoints = (() => {
  const box = document.getElementById("points"); if (!box) return null;
  const view = box.querySelector(".points-stage"), play = box.querySelector(".points-play"), seek = box.querySelector(".points-seek"), next = box.querySelector(".points-next"), now = box.querySelector(".points-now"), rows = [...box.querySelectorAll("[data-point]")];
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), phone = matchMedia("(max-width: 720px)"), FLY = 0.5, HOLD = 2600, STAY = 380, REST = 3000; // STAY: how long the page must stand still before a clip is loaded; REST: how long after they left its memory is given back
  // browsers keep clips and stills for a week; a new recording gets a new version. It stands in the page, at the opening picture of point 1, which is there without this script
  const first = view.querySelector("picture"), MADE = (first && new URL(first.querySelector("img").src).searchParams.get("v")) || "my0101a";
  // spray, a carpet with a grain like sand, and fast dirty water behind glass: AV1 wipes parts of them flat at any sensible size, H.264 does not (compared at full size). So everybody gets H.264 there
  const GRAINY = [1, 10, 18];
  let size = "", av1 = false, tier = 2, pace = 0; // what this device gets, and how many seconds of a clip arrive in a second
  const file = (n, tail) => `/static/points/${n}${size}${tail}?v=${MADE}`, two = (n) => String(n).padStart(2, "0"), clip = (n) => file(two(n), av1 && !GRAINY.includes(n) ? ".av1.mp4" : ".mp4"), kept = new Map(), node = (t, more) => Object.assign(document.createElement(t), more);
  let cur = 0, ticket = 0, tour = !phone.matches, asked = false, still = false, near = false, built = false, held = false, wait = 0, stays = 0, away = 0, strain = 0, last = 0, raf = 0, v = null, cover = null, loading = null, canvas = null, aim = 0;
  let due = false, coming = false, place = null; // due: starts by itself as soon as someone stays. coming: on its way. place: put away out of sight, and where it stood

  // nothing starts by itself, is loaded ahead or given back while the page is moving (GlossStill, pace.js). What someone asks for with a tap never waits
  const quiet = (ms) => (window.GlossStill ? GlossStill(ms || undefined) : new Promise((r) => setTimeout(r, ms || 0)));
  // a still: AVIF, and WebP (without the middle size) for browsers that do not know it
  const photo = (here) => {
    const box = here || node("picture"), to = node("source", { type: "image/avif" }), img = here ? here.querySelector("img") : node("img", { alt: "", decoding: "async" }); if (!here) { img.style.cssText = "display:block;width:100%;height:100%;object-fit:cover"; box.append(to, img); }
    return { box, img, set(n, e) { if (here && n + e === "01-a") return; const src = `/static/points/${n}${size === "-m" ? "-m" : ""}${e}.webp?v=${MADE}`; if (here) { here = null; box.querySelectorAll("source").forEach((s) => s.remove()); box.prepend(to); } else if (img.getAttribute("src") === src) return; to.srcset = file(n, e + ".avif"); img.src = src; } }; };

  // which size and which kind: AV1 where the device has a decoder for it, or is strong enough to do without
  const AV1 = 'video/mp4; codecs="av01.0.08M.10"', H264 = 'video/mp4; codecs="avc1.640029"', plays = (t) => !!node("video").canPlayType(t);
  function measure() { size = phone.matches ? "-m" : view.clientWidth * (window.devicePixelRatio || 1) > 1000 && tier > 1 ? "" : "-s"; }
  const SPAN = { "": [1280, 1000], "-s": [960, 750], "-m": [720, 680] }, able = async (contentType) => { const [width, height] = SPAN[size]; try { return await navigator.mediaCapabilities.decodingInfo({ type: "file", video: { contentType, width, height, bitrate: 1e6, framerate: 60 } }); } catch { return { supported: plays(contentType), smooth: true, powerEfficient: tier > 0 }; } };
  async function choice() {
    for (let i = 0; i < 40 && !window.GlossTier; i++) await new Promise((r) => setTimeout(r, 100));
    if (!window.GlossTier) tier = 1; else if (!built) { await GlossTier.ready; tier = GlossTier.now; GlossTier.on((now) => { tier = now; if (!now) { tour = false; if (due) { due = false; held = true; face(); } } if (now < 2 && size === "") measure(); }); }
    measure(); av1 = false; if (plays(AV1)) { const i = await able(AV1); av1 = i.supported && (i.powerEfficient || (i.smooth && tier > 1)); }
    // no live graphics and no decoder in hardware either: a clip would stutter and hold up the page (measured), so before and after stand side by side
    if (!tier && !av1 && !(await able(H264)).powerEfficient) still = true;
  }

  // the length of the flight in from the whole car, before the work itself starts
  const fly = (n) => (n === 1 ? 0 : FLY);
  // the picture a clip opens on, shown while it loads: the whole car (the SUV unless the step is shown on another one), or the first moment of points 1 and 3
  const CAR = { 3: "foam", 4: "truck", 6: "sedan", 8: "truck", 9: "sedan" }, opening = (n) => cover.set(fly(n) ? CAR[n] || "car" : two(n), "-a");
  const at = (n, p) => { const d = v.duration || 0, f = fly(n); return Math.min(f + Math.max(0, Math.min(1, p)) * (d - f), d - 0.02); };

  // before and after, side by side: for reduced motion, for browsers without the video format, and for a clip that will not load
  const pics = node("div", { className: "points-pair" }), figs = ["Before", "After"].map((t) => { const f = node("figure"), p = photo(), im = p.img; f.still = p; im.onerror = () => { f.hidden = true; pics.classList.toggle("none", figs.every((q) => q.hidden)); }; im.onload = () => { f.hidden = false; pics.classList.remove("none"); }; f.append(p.box, node("figcaption", { textContent: t })); return f; });
  const lost = node("p", { className: "points-lost", textContent: "This step did not load. " }), retry = node("button", { type: "button", textContent: "Try again" }); retry.addEventListener("click", () => go(cur)); lost.append(retry); pics.append(...figs, lost);
  function build() {
    view.append(pics); if (still || calm.matches || !(av1 || plays(H264))) { still = true; box.classList.add("still"); if (first) setTimeout(() => first.remove(), 3000); return; }
    cover = photo(first); cover.list = cover.box.classList; cover.img.onerror = () => cover.list.remove("on"); canvas = node("canvas"); canvas.style.zIndex = 2; cover.box.style.zIndex = 1;
    v = node("video", { muted: true, playsInline: true, preload: "auto", disablePictureInPicture: true, tabIndex: -1 }); v.style.cssText = "opacity:1;z-index:0;transition:none"; v.setAttribute("aria-hidden", "true"); v.addEventListener("ended", ended); ["play", "pause"].forEach((e) => v.addEventListener(e, face));
    if (!first) view.append(cover.box); view.append(v, canvas);
  }
  function pair(n) {
    const label = rows[n - 1].querySelector("span").textContent; box.classList.add("paired"); view.removeAttribute("role"); view.removeAttribute("aria-label");
    figs.forEach((f, i) => { f.hidden = false; pics.classList.remove("none"); f.still.set(two(n), i ? "-b" : "-a"); f.still.img.alt = (i ? "After: " : "Before: ") + label; });
  }
  function face() {
    if (!v) return; const done = place ? place.ended : v.ended || (v.duration && v.currentTime >= v.duration - 0.03), to = coming || due || (place && !done) ? (held ? "play" : "pause") : !v.paused && !done ? "pause" : done ? "again" : "play";
    play.dataset.do = to; play.setAttribute("aria-label", { pause: "Pause", play: "Play", again: "Watch again" }[to]); box.classList.toggle("ended", to === "again");
  }
  function mark(f) { seek.value = Math.round(f * 1000); seek.style.setProperty("--at", f * 100 + "%"); seek.setAttribute("aria-valuetext", Math.round(f * 100) + " percent"); }
  // the line under the picture follows at most 60 times a second, on weaker devices 30 times
  function tick(t) { if (v.duration && t - last > (tier > 1 ? 15 : 30)) { last = t; if (document.activeElement !== seek) mark(v.currentTime / v.duration); if (v.currentTime > v.duration * 0.6) fetchNext(after()); } raf = !v.paused ? requestAnimationFrame(tick) : 0; }
  const after = () => (cur % 18) + 1, halt = () => { clearTimeout(wait); box.classList.remove("count"); };
  function ended() { face(); mark(1); halt(); if (tour && near && !held) { void next.offsetWidth; box.classList.add("count"); wait = setTimeout(async () => { const mine = ticket; await quiet(); if (mine === ticket && tour && near && !held) go(after()); }, HOLD); } }

  // without live graphics, and for visitors who save data, nothing plays by itself
  const auto = () => tier > 0 && !(navigator.connection || {}).saveData;
  // give the clip, the decoder and its pictures back
  const empty = () => { if (v.getAttribute("src")) { v.onerror = null; v.removeAttribute("src"); v.load(); } };
  // There is one player, and over it lie two pictures: the one a clip opens on, and a still of the last moment. They come at once and go softly, so one clip gives way to the next without a second decoder
  const over = (el) => { el.style.transition = "none"; el.classList.add("on"); void el.offsetWidth; el.style.transition = ""; };
  const settle = () => { canvas.classList.remove("on"); cover.list.remove("on"); setTimeout(() => { if (!canvas.classList.contains("on")) canvas.width = canvas.height = 1; }, 260); };
  function freeze() { // the moment that is on the screen, in the size it is shown
    if (v.readyState < 2 || canvas.classList.contains("on")) return; const w = Math.min(v.videoWidth, Math.round(view.clientWidth * (window.devicePixelRatio || 1))); canvas.width = w; canvas.height = Math.round((w * v.videoHeight) / v.videoWidth); canvas.getContext("2d", { alpha: false }).drawImage(v, 0, 0, canvas.width, canvas.height); over(canvas);
  }
  // nothing but the picture a clip opens on
  function rest() { place = null; coming = false; opening(cur); cover.list.add("on"); canvas.classList.remove("on"); empty(); mark(0); face(); }

  // start a clip once it can play to its end at the speed it arrives with, so that it never stops half way; the opening picture stands until then
  const enough = (since) => { const b = v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0; pace = b / Math.max(0.05, (performance.now() - since) / 1000); return (v.readyState > 3 && b >= v.duration - 0.1) || (b > 0.4 && (v.duration - b) / pace < v.duration * 0.8); };
  const ready = (all, wanted) => new Promise((done) => {
    const since = performance.now(); let can = 0; const end = (ok) => { clearInterval(timer); if (wanted()) v.onerror = null; /* otherwise the player already waits for a newer choice */ done(ok); };
    v.onerror = () => end(false); // networkState 1: some browsers (iPhones) load no further, or nothing at all, before it plays
    const timer = setInterval(() => { if (!wanted()) return end(false); const t = performance.now(); if (v.readyState > 2) can = can || t; if (can ? !all || enough(since) || v.networkState === 1 || t - can > 8000 : v.networkState === 1 && t - since > 1500) end(true); }, 50);
  });
  const jump = (t) => new Promise((done) => { v.addEventListener("seeked", done, { once: true }); v.currentTime = t; });
  const drawn = () => new Promise((done) => { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(done); setTimeout(done, v.requestVideoFrameCallback ? 150 : 60); }); // its picture is really on the screen

  // the next clip: only once this one has been watched for a while, on a strong device and a quick line; on a phone only after someone asked for a step. Two at most are kept, the browser's own store has the rest
  function fetchNext(n) {
    const url = clip(n), net = navigator.connection || {}; if ((window.GlossStill && GlossStill.moving) || loading || kept.has(url) || tier < 2 || !auto() || pace < 3 || (phone.matches && !asked) || /2g|3g/.test(net.effectiveType || "")) return; const stop = (loading = new AbortController());
    fetch(url, { signal: stop.signal }).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (!b) return; for (const [u, o] of kept) if (v.src !== o) { URL.revokeObjectURL(o); kept.delete(u); } kept.set(url, URL.createObjectURL(b)); }).catch(() => {}).finally(() => { if (loading === stop) loading = null; });
  }
  const noNext = () => { if (loading) { loading.abort(); loading = null; } };

  function choose(n) {
    cur = n; rows.forEach((b) => (+b.dataset.point === n ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"))); const row = rows[n - 1]; now.replaceChildren(node("i", { textContent: n }), node("span", { innerHTML: row.querySelector("span").innerHTML }));
    halt(); box.classList.remove("ended", "paired"); next.setAttribute("aria-label", "Next step: " + rows[after() - 1].querySelector("span").textContent); if (still) { pair(n); return null; } view.setAttribute("role", "img"); view.setAttribute("aria-label", row.querySelector("span").textContent); return row;
  }
  // play a point, or hold it: at a share of its work, or where the slider stands ("seek"). A newer choice always wins, whatever is still loading
  async function go(n, hold) {
    if (!built) { const first = ++ticket; asked = true; choose(n); await open(); if (first !== ticket) return; } // somebody was quicker than the player
    const mine = ++ticket, wanted = () => mine === ticket; due = false; stays++; if (!choose(n)) return; const url = clip(n), before = place || v.getAttribute("src"); if (!kept.has(url)) noNext();
    if (before && !place && !coming) freeze(); place = null; coming = true; v.pause(); face(); if (hold !== "seek") mark(0);
    const slow = setTimeout(() => { if (!wanted()) return; opening(n); cover.img.decode().then(() => { if (wanted() && coming) { over(cover.box); canvas.classList.remove("on"); } }, () => {}); }, before ? 350 : 0);
    v.src = kept.get(url) || url; v.load(); const ok = await ready(hold === undefined && !kept.has(url), wanted); if (!wanted()) return; clearTimeout(slow);
    if (!ok) { empty(); coming = false; if (av1) { av1 = false; return go(n, hold); } settle(); pair(n); face(); return; } // the other kind of clip first, then before and after
    if (hold !== undefined) { await jump(hold === "seek" ? Math.min(aim * v.duration, v.duration - 0.02) : at(n, hold)); if (!wanted()) return; if (hold !== "seek") mark(v.currentTime / v.duration); }
    await show(wanted, hold === undefined);
  }
  // the clip is there, moving already if it is to play: what lies over it goes
  async function show(wanted, plays) {
    if (plays && near && !held) await v.play().catch(() => {}); if (!wanted()) return; await drawn(); if (!wanted()) return; coming = false; settle();
    if (!v.paused) { if (near && !held) run(); else v.pause(); } face();
  }
  function run() { v.play().then(() => { if (!raf) raf = requestAnimationFrame(tick); keepUp(); }, () => face()); }
  // a device that loses pictures all the time gets the other kind of clip, and if that is no better, before and after
  function keepUp() {
    const q = v.getVideoPlaybackQuality && v.getVideoPlaybackQuality(); if (!q) return; const mine = ticket;
    setTimeout(() => { if (mine !== ticket || v.paused || !near) return; const z = v.getVideoPlaybackQuality(), all = z.totalVideoFrames - q.totalVideoFrames; if (all < 40 || z.droppedVideoFrames - q.droppedVideoFrames < all * 0.4) return; if (++strain === 1 && av1) { av1 = false; return; } if (tier < 2) { ticket++; tour = false; empty(); settle(); pair(cur); face(); } }, 1600);
  }

  // out of sight for a while: one picture of where it stands stays, the clip, the decoder and its pictures go
  function park() {
    if (place || due || still || !v.getAttribute("src")) return; if (v.readyState < 2) return rest();
    freeze(); place = { t: v.currentTime, ended: v.ended }; empty(); face();
  }
  async function wake() {
    const mine = ++ticket, wanted = () => mine === ticket, url = clip(cur), t = place.t; v.src = kept.get(url) || url; v.load();
    if (!(await ready(false, wanted))) { if (wanted()) { held = true; rest(); } return; } await jump(t); if (!wanted()) return; place = null; await show(wanted, true);
  }

  rows.forEach((b, i) => {
    b.addEventListener("click", () => { tour = false; held = false; asked = true; go(i + 1); });
    b.addEventListener("keydown", (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const to = rows[(i + d + 18) % 18]; to.focus(); to.click(); });
  });
  next.addEventListener("click", () => { asked = true; held = false; go(after()); });
  play.addEventListener("click", () => {
    if (!built) { held = false; go(cur || 1); return; } if (!v || !cur) return; halt(); asked = true; const again = play.dataset.do === "again";
    if (coming) { held = !held; face(); return; } if (due) { held = !held; if (held) face(); else go(cur); return; }
    if (play.dataset.do === "pause") { held = true; v.pause(); face(); return; }
    held = false; if (again) tour = false; if (place ? again : !v.getAttribute("src")) go(cur); else if (place) wake(); else { if (again) v.currentTime = 0; run(); }
  });
  seek.addEventListener("input", () => {
    if (!built) { held = true; tour = false; aim = seek.value / 1000; go(cur || 1, "seek"); return; } if (!v || !cur) return; halt(); held = true; tour = false; aim = seek.value / 1000; mark(aim); if (coming === "seek") return; if (!v.duration) { const p = go(cur, "seek"); coming = "seek"; face(); return p; }
    v.pause(); v.currentTime = Math.min(aim * v.duration, v.duration - 0.02); face();
  });
  // with the keyboard, one press is about an eighth of a second
  seek.addEventListener("keydown", (e) => { const d = { ArrowRight: 22, ArrowUp: 22, ArrowLeft: -22, ArrowDown: -22 }[e.key]; if (!d) return; e.preventDefault(); seek.value = +seek.value + d; seek.dispatchEvent(new Event("input")); });

  // the player is built just before it comes into view, as soon as the page stands still, and not earlier: asking the browser which kind of clip it can play already starts its video decoder, about 25 MB that do not come back. In sight, and someone stays: the clip. Out of sight or in a background tab nothing plays or loads
  let building = null; const open = () => (building = building || choice().then(() => { built = true; build(); }));
  const reach = (margin) => new Promise((done) => new IntersectionObserver((e, me) => { if (e[0].isIntersecting) { me.disconnect(); done(); } }, { rootMargin: `${margin}px 0px` }).observe(box));
  reach(300).then(() => quiet()).then(open).then(() => { if (cur) return; choose(1); if (still) return; if (auto()) due = true; else { tour = false; held = true; } rest(); look(); });
  let inView = false; const when = async (ms, then) => { const mine = ++stays; await quiet(ms); if (mine === stays && near && !held) then(); }; // whoever scrolls past starts nothing
  const look = () => {
    near = inView && !document.hidden; if (!built || !cur || still) return; clearTimeout(away); stays++;
    if (!near) { halt(); noNext(); v.pause(); if (coming) { ticket++; due = true; rest(); } else if (v.getAttribute("src")) away = setTimeout(async () => { const mine = stays; await quiet(); if (mine === stays && !near) park(); }, REST); return; }
    if (due) { when(STAY, () => { if (due) go(cur); }); return; }
    if (place) { if (place.ended) ended(); else when(0, () => { if (place) wake(); }); return; } if (coming || held || !v.getAttribute("src")) return; if (v.ended) ended(); else when(0, () => { if (v.paused && !coming && v.getAttribute("src")) run(); });
  };
  new IntersectionObserver((e) => { inView = e[e.length - 1].intersectionRatio >= 0.4; look(); }, { threshold: [0, 0.4, 0.8] }).observe(view);
  document.addEventListener("visibilitychange", look);
  phone.addEventListener("change", async () => { if (!built) return; if (phone.matches) tour = false; await choice(); if (!cur || still) return; if (due || !v.getAttribute("src")) rest(); else go(cur); });
  calm.addEventListener("change", () => { if (calm.matches && built && !still) { still = true; due = false; ticket++; box.classList.add("still"); halt(); empty(); settle(); choose(cur || 1); } });

  return { show: async (n, p) => { await open(); tour = false; held = p !== undefined; return go(n, p); }, get state() { return { point: cur, time: v ? v.currentTime : 0, playing: !!v && !v.paused, tour, still, kept: kept.size, size, av1, tier, due, coming: !!coming, parked: !!place, clip: v ? (v.currentSrc || "").replace(/^.*\/points\//, "") : "" }; } };
})();
