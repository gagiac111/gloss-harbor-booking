/*
 * The first second of the public page. app.py puts this file into the page itself (delivery.py), together with first.css and the open days,
 * so the first picture needs nothing that has to be fetched. Everything else comes after that picture and out of its way: the rest of the
 * style sheet, then booking.js. Keep this file small.
 *
 *   GH.data      a promise of [config, weekends]: written into the page by the server, otherwise asked for
 *   GH.painted   a promise: the first screen is there
 *   GH.styled    a promise: booking.css is here, the page below the first screen exists
 *   GH.rolled    a promise: and its first parts are laid out
 *   GH.pic       a promise: the real opening picture is there
 *   GH.url(name) the address of a file in /static with the version the server knows, so that the browser may keep it for a year
 */
(() => {
  const root = document.documentElement, set = root.dataset, GH = (window.GH = {}), el = (id) => document.getElementById(id), phone = matchMedia("(max-width: 720px)"); let versions = {};
  GH.el = el; GH.url = (name) => `/static/${name}${versions[name] ? `?v=${versions[name]}` : ""}`;

  /* ---- days ---- */
  const ask = (GH.ask = (name) => fetch("/api/" + name).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))), fetched = () => Promise.all([ask("config"), ask("availability").then((a) => a.weekends || [])]);
  let found; GH.data = new Promise((r) => (found = r)); GH.data.catch(() => {});
  const days = () => { let now = null; try { now = JSON.parse(el("now").textContent); } catch { /* not written in: ask for them */ } if (now) versions = now.versions; found(now ? [now.config, now.weekends] : fetched().catch(fetched)); };
  // the same words as toLocaleDateString("en-US"), which costs a slow phone a hundred milliseconds the first time
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  GH.parseDay = (iso) => { const [y, m, d] = String(iso || "").split("-").map(Number); return y && m && d ? new Date(y, m - 1, d) : null; };
  GH.longDay = (iso) => { const d = GH.parseDay(iso); return d ? `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}` : iso; };
  GH.shortDay = (iso) => { const d = GH.parseDay(iso); return d ? `${DAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}` : iso; };
  GH.safe = (text) => String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // "8:00 AM - 11:00 AM" -> "8 to 11 AM", kept on one line
  GH.slotText = (label) => {
    const m = String(label || "").match(/^(\d+:\d+)\s*([AP]M)\s*-\s*(\d+:\d+)\s*([AP]M)$/i); if (!m) return label;
    const from = m[1].replace(":00", ""), to = m[3].replace(":00", ""); return (m[2] === m[4] ? `${from} to ${to} ${m[4]}` : `${from} ${m[2]} to ${to} ${m[4]}`).replace(/ /g, "\u00a0");
  };
  // where the sun stands in an arrival window: low, high, low
  GH.sunArc = (i, n) => { const a = Math.PI * (0.84 - 0.68 * (n > 1 ? i / (n - 1) : 0.5)); return `<svg class="arc" viewBox="0 0 64 34" aria-hidden="true"><path d="M6 30A26 26 0 0 1 58 30"/><path d="M2 30H62"/><circle cx="${(32 + 26 * Math.cos(a)).toFixed(1)}" cy="${(30 - 26 * Math.sin(a)).toFixed(1)}" r="5"/></svg>`; };
  // the next open day in the opening. A tap on a window goes to booking.js, which knows the day and the window from data-day and data-slot
  GH.dock = (weekends) => {
    const day = weekends.find((d) => d.open_count > 0), box = el("nextOpen"); box.hidden = !day; if (!day) return; const name = GH.longDay(day.date); el("nextOpenDay").textContent = name;
    el("nextOpenSlots").innerHTML = day.slots.map((s, i) => { const t = GH.safe(GH.slotText(s.label)); return `<button type="button" class="dock-slot" data-day="${day.date}" data-slot="${GH.safe(s.id)}"${s.available ? "" : " disabled"} aria-label="Book ${name}, ${t}${s.available ? "" : ", taken"}">${GH.sunArc(i, day.slots.length)}<span>${t.replace(/\u00a0/g, " ")}</span></button>`; }).join("");
  };

  /* ---- the opening picture. Which one: <html data-opening="water | whole" data-scene="minimal | harbor">. Until it is there a very small copy of it lies behind the words, out of focus (data-soft, see tools/soft.mjs) ---- */
  const pic = `${set.opening || "water"}-${set.scene || "minimal"}`, mid = matchMedia("(max-width: 1680px) and (max-resolution: 1.25dppx)"), avif = (GH.avif = !!window.CSS && CSS.supports("background-image", 'image-set(url("a") type("image/avif"))')); let seen = false;
  // the files of one picture, the best first: "-m" for phones, "-s" for screens up to 1680 points (only of the picture itself, not of what opening.js names a part for), the full one for the rest. opening.js asks here too, so nothing is loaded twice
  window.GH_SHOT = (n, part) => { const f = `/static/brand/opening-${n}${part || ""}`, m = phone.matches ? "-m" : ""; return avif ? [`${f}${m || (mid.matches && part === undefined ? "-s" : "")}.avif?3`, `${f}${m}.webp?2`] : [`${f}${m}.webp?2`]; };
  window.GH_BACK = (n) => { const f = GH_SHOT(n); return f[1] ? `image-set(url("${f[0]}") type("image/avif"), url("${f[1]}") type("image/webp"))` : `url("${f[0]}")`; };
  const shot = () => root.style.setProperty("--shot", GH_BACK(set.pic)), img = new Image(); set.pic = set.soft = pic; shot(); [phone, mid].forEach((q) => q.addEventListener && q.addEventListener("change", shot)); img.fetchPriority = "high"; img.src = GH_SHOT(pic)[0];
  const sharp = () => { delete set.soft; }, frames = (GH.frames = (n) => new Promise((r) => { const late = setTimeout(r, document.hidden ? 30 : 1500), f = () => (n-- > 0 ? requestAnimationFrame(f) : (clearTimeout(late), setTimeout(r))); f(); })); // after n pictures. A tab in the background draws none
  GH.pic = img.decode().then(async () => {
    if (!seen || set.pic !== pic || matchMedia("(prefers-reduced-motion: reduce)").matches) return sharp(); const hero = document.querySelector(".hero"), over = document.createElement("div"); over.className = "hero-pic first"; over.dataset.pic = pic; over.style.backgroundImage = GH_BACK(pic); hero.prepend(over);
    await frames(1); over.classList.add("on"); await new Promise((r) => setTimeout(r, 420)); sharp(); await frames(2); over.remove();
  }, sharp);

  /* ---- after the first picture ---- */
  const goes = location.hash.length > 1; root.classList.add("bare", "rolling", "early", "s1", "s2", "s3", "s4", "s5", "s6"); if (goes) root.classList.add("goes"); // bare: the page below the first screen has no style yet and is left out. goes: a link into the page, so the opening is not shown first
  const load = (tag, more) => new Promise((ok) => { const n = Object.assign(document.createElement(tag), more); n.onload = n.onerror = () => ok(n); document.head.append(n); });
  // booking.css is asked for as soon as the first picture is out, but only used when the first screen is complete
  let painted, shown; GH.painted = new Promise((r) => (painted = r)); const began = new Promise((r) => (shown = r));
  GH.styled = began.then(() => load("link", { rel: "stylesheet", href: GH.url("booking.css"), media: goes ? "all" : "not all" })).then(async (sheet) => { if (!goes) await GH.painted; sheet.media = "all"; root.classList.remove("bare"); await frames(1); });
  // The page is laid out in parts (.cv), always the nearest first. A part is worked out unseen, piece by piece (itself, its children, then every child of a [data-parts] in it), at most ten milliseconds in one picture, and shown when it is complete.
  // Until then its place stands there, empty and as tall as it will be. While the page moves only what is in view or about to come is done, everything else while it is still (GlossStill in pace.js)
  GH.parts = (n) => [n, ...n.querySelectorAll(":scope > *, [data-parts] > *")];
  const quiet = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 120 }) : setTimeout(r, 60))); // on a device that is always busy no quiet moment ever comes, so it does not wait for one for long
  let reach = 2.7, laying = null, open = false, lastY = 0, down = true, group = 1; // reach: how many screens far. A little more than the browser lays out by itself (content-visibility: auto). group: how many pieces at once. It grows while they are quick, and a slow one sets it back to one
  const lay = async () => {
    for (;;) {
      if (scrollY !== lastY) { down = scrollY > lastY; lastY = scrollY; } const H = innerHeight;
      // how far away is each part? Asking a part in a section that is not laid out yet would make the browser lay out the whole section, so for those the section itself is asked
      const gapOf = (n) => { const r = n.getBoundingClientRect(), above = r.bottom < 0, gap = above ? -r.bottom : Math.max(0, r.top - H); return above === down ? gap * 3 : gap; }, edge = H * (reach - 1), off = new Map(); // what lies behind the visitor counts as three times as far
      const todo = [...document.querySelectorAll(".cv:not(.done)")].map((n) => { const s = n.closest(".far"); if (s && !off.has(s)) off.set(s, gapOf(s)); const g = s ? off.get(s) : 0; return [g > Math.min(edge, H) ? g : gapOf(n), n]; }).sort((a, b) => a[0] - b[0]);
      if (!todo.length) { open = false; root.classList.remove("rolling"); return; } if (todo[0][0] > H * (reach - 1)) return;
      const moving = window.GlossStill && GlossStill.moving, far = moving ? H * 0.6 : H * (reach - 1), t = performance.now();
      work: for (const [gap, n] of todo) {
        if (gap > far) break; const rest = GH.parts(n).filter((p) => !p.classList.contains("in"));
        while (rest.length) { const a = performance.now(); if (a - t > 10) break work; const some = rest.splice(0, group), last = some[some.length - 1]; some.forEach((p) => p.classList.add("in")); (last === n ? n.firstElementChild || n : last).getBoundingClientRect(); const ms = performance.now() - a; group = ms < 3 ? Math.min(group * 2, 32) : ms > 6 ? 1 : group; }
        n.classList.add("done");
      }
      await (todo[0][0] > H && !moving ? quiet() : frames(1)); // in the next picture it looks again what is nearest now
    }
  };
  GH.lay = (screens = 0) => { reach = Math.max(reach, screens); return open ? (laying = laying || lay().finally(() => { laying = null; })) : Promise.resolve(); };
  GH.rolled = GH.styled.then(() => { open = true; addEventListener("scroll", () => GH.lay(), { passive: true }); addEventListener("keydown", () => root.classList.remove("rolling"), { once: true, passive: true }); return GH.lay(); }); // keys: the whole page has to be there for the tab key and for searching
  GH.painted.then(() => GH.rolled).then(() => load("script", { src: GH.url("booking.js"), async: true }));
  // The real font, 44 KB from our own server (tools/font/cut.py). On a fast line it is asked for at once: then it often comes before the first words are drawn, or so soon after them that nobody sees the change.
  // On a slow one it would only be in the way of what matters more, so booking.js asks for it. Until it is there, first.css has stand-ins of the same width. Letters with accents are in a second file that first.css names
  const net = navigator.connection; GH.fast = !(net && (net.saveData || /2g|3g/.test(net.effectiveType))) && (innerWidth > 1060 || !!net && net.downlink >= 5); let font = null, easy = true; const soon = GH.fast || !net; // iPhones do not say how fast their line is: they get the font at once too
  // (fetched as plain data: while a FontFace loads by its address, Chrome holds the first picture back for up to 100 ms)
  const HOME = "/static/fonts/harbor-sans.woff2", face = (src) => new FontFace("Harbor Sans", src, { weight: "400 700", stretch: "100% 120%", unicodeRange: "U+20-007E,U+A0,U+A9,U+AE,U+B0,U+B7,U+D7,U+2010-2011,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+20AC,U+2122,U+2190-2193,U+2212" }), bytes = () => fetch(HOME).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)));
  // A font that joins a page full of words makes the browser lay out every one of them again at once (90 ms on a slow phone), even if none uses it yet. On a slow line it would, so there it joins now, before the first word, and is loaded later
  const later = soon ? null : face(`url("${HOME}") format("woff2")`); if (later) document.fonts.add(later);
  GH.font = () => (font = font || (later ? later.load() : bytes().then((data) => face(data).load())).catch(() => new Promise((r) => setTimeout(r, 2000)).then(bytes).then((data) => face(data).load())) // a line that broke off gets a second try, then the stand-ins stay
    .then((f) => { document.fonts.add(f); if (root.classList.contains("s1") || (easy && root.classList.contains("bare"))) root.classList.add("real"); return true; }));
  if (soon) GH.font().catch(() => {});

  // one register of scripts for the whole page: whatever is asked for early is there when booking.js or opening.js wants it
  const files = new Map(); GH.script = (name) => { if (!files.has(name)) files.set(name, new Promise((ok, no) => { const s = document.createElement("script"); s.src = GH.url(name + ".js"); s.async = false; s.onload = ok; s.onerror = no; document.head.append(s); })); return files.get(name); };
  // The water moves as soon as the page stands there, or the first hand that reaches for it finds a photograph. On a fast line everything for it is fetched side by side with the rest, and a computer that can carry it (GlossTier 2) starts it at once, before booking.js and without waiting for a quiet moment. Resolves with true when it did
  const still_ = matchMedia("(prefers-reduced-motion: reduce)").matches;
  GH.water = !GH.fast || still_ || goes ? Promise.resolve(false) : began.then(async () => {
    const name = pic, version = name.split("-")[0], place = name.slice(version.length + 1), ahead = (u) => fetch(u, { cache: "force-cache" }).catch(() => {}), card = GH.script("pace").then(() => GlossTier.ready); GH.script("opening"); GH.script("opening-" + version);
    for (const f of [GH_SHOT(name)[0], GH_SHOT(name, "-under")[0], GH_SHOT(`${version}-light-${place}`, "")[0], `/static/brand/opening-${version}${phone.matches ? "-m" : ""}.bin${version === "water" ? ".gz" : ""}?5`]) ahead(f);
    if ((await card) !== 2) return false; if (GlossTier.brisk) for (const n of ["car-place", "car-live", "car-stage"]) GH.script(n); /* the cars right behind it */ await Promise.all([GH.script("opening"), GH.script("opening-" + version)]); if (set.pic !== name) return false; await GlossTier.busy(GlossOpen.mount()); return true;
  }).catch((e) => { console.warn(e); return false; });

  // called in the page right after the opening: the steps of the first screen (first.css). Here too, short ones go together
  GH.start = async () => {
    days(); await frames(1); seen = true; shown(); let t = 0;
    if (soon) await Promise.race([GH.font().catch(() => {}), new Promise((r) => setTimeout(r, 160))]); // the evening is there. The words wait a moment for their letters, no longer
    const step = async (...all) => { for (const s of all) { const a = performance.now(); root.classList.remove(s); root.getBoundingClientRect(); const ms = performance.now() - a; t += ms; if (ms > 14) easy = false; if (t > 10) { t = 0; await frames(1); } } };
    const slots = async () => { await GH.data.then(([, weekends]) => GH.dock(weekends), () => {}); await step("s5", "s6"); }, room = innerHeight >= 720; // in a lower window the time slots stand right below the words and would be pushed down by them
    await step("s1"); if (room) await slots(); await step("s2", "s4", "s3"); if (!room) await slots(); await frames(1); painted();
  };

  // a tap that comes before booking.js is not lost: it does it again as soon as it can
  const early = (e) => { const t = e.target.closest && e.target.closest('a[href^="#"], button, [data-reel]'); if (!t || t.matches("[data-reel]")) return; GH.early = t; if (t.tagName === "A" && root.classList.contains("bare")) e.preventDefault(); };
  document.addEventListener("click", early, true); GH.up = () => { document.removeEventListener("click", early, true); const t = GH.early; GH.early = null; return t; };
})();
