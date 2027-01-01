/*
 * Reels in "Our work". Tapping a photo plays the best source that reel has:
 *   1. data-video="/static/reels/name.mp4"   our own file, in a player on this page
 *   2. data-embed                            Instagram's player, only for reels it lets other sites play
 *   3. neither                               the link opens Instagram, as it does without JavaScript
 * Nothing is requested from Instagram until someone opens a reel that uses it.
 */
(function () {
  const shots = [...document.querySelectorAll("a.shot[data-reel]")], box = document.getElementById("reelBox");
  if (!box || !box.showModal) return;
  const frame = box.querySelector(".reel-frame"), title = box.querySelector("#reelTitle"), out = box.querySelector(".reel-out");
  const shown = (a) => { const i = a.querySelector("img"); return i.currentSrc || i.src; }; // the file that is already here, not another size of it
  const source = (a) => (a.dataset.video ? "video" : "embed" in a.dataset ? "embed" : "");
  const INSTAGRAM = "https://www.instagram.com";
  // How long our own photo may stay over Instagram's player, in milliseconds
  const STAY = { settle: 500, slow: 5000, afterLoad: 8000, most: 16000 };
  let back = null, stop = () => {};

  shots.forEach((a) => {
    if (!source(a)) return;
    a.classList.add("plays-here"); a.querySelector(".play-word").textContent = "Play";
    a.addEventListener("click", (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); show(a); });
  });

  function show(a) {
    stop(); back = a; title.textContent = a.querySelector(".shot-cap strong").textContent; out.href = a.href;
    frame.style.backgroundImage = `url("${shown(a)}")`; frame.className = "reel-frame reel-wait";
    box.classList.toggle("reel-tall", source(a) === "video"); box.classList.toggle("reel-embed-box", source(a) === "embed");
    if (source(a) === "video") file(a); else embed(a);
    box.showModal();
  }

  function embed(a) {
    const id = a.pathname.split("/").filter(Boolean).pop(), f = document.createElement("iframe");
    f.src = `${INSTAGRAM}/reel/${encodeURIComponent(id)}/embed/`; f.title = `Instagram reel: ${title.textContent}`;
    f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; f.referrerPolicy = "strict-origin-when-cross-origin"; f.setAttribute("scrolling", "no");
    stop = cover(f, a);
    frame.className = "reel-frame reel-embed"; frame.prepend(f);
  }

  // Instagram's player is an empty white box until its own script has drawn something, long after the frame counts as
  // loaded. Until then our photo lies over it. Returns a function that ends the waiting.
  function cover(f, a) {
    const photo = document.createElement("div"), ring = document.createElement("i"), line = document.createElement("p"), clocks = [], off = new AbortController();
    photo.className = "reel-cover"; photo.style.backgroundImage = `url("${shown(a)}")`;
    line.setAttribute("role", "status"); line.textContent = "Loading from Instagram"; photo.append(ring, line);
    f.inert = true; frame.replaceChildren(photo);
    const after = (ms, fn) => clocks.push(setTimeout(fn, ms)), end = () => { off.abort(); clocks.forEach(clearTimeout); };
    const lift = () => { end(); f.inert = false; photo.classList.add("reel-seen"); setTimeout(() => photo.remove(), 600); };
    // The player reports MOUNTED when it is built and MEASURE again with the first frame it draws. Its pictures are there
    // with the load event. These three words are all that is taken from it, and only from this frame.
    let mounted = false, drawn = false, loaded = false;
    const look = () => { if (mounted && drawn && loaded) { off.abort(); after(STAY.settle, lift); } };
    window.addEventListener("message", (e) => {
      if (e.origin !== INSTAGRAM || e.source !== f.contentWindow) return;
      let type = ""; try { type = (typeof e.data === "string" ? JSON.parse(e.data) : e.data).type; } catch (err) { return; }
      if (type === "MOUNTED") mounted = true; else if (type === "MEASURE" && mounted) drawn = true; else return;
      look();
    }, { signal: off.signal });
    f.addEventListener("load", () => { loaded = true; after(STAY.afterLoad, lift); look(); }, { signal: off.signal });
    after(STAY.slow, () => { line.textContent = "Still loading. Instagram is taking its time."; });
    after(STAY.most, lift); // whatever happens, nobody stays behind the photo
    return end;
  }

  // Our own file: starts muted, which phones require, with sound one tap away
  function file(a) {
    const v = document.createElement("video"), bar = document.createElement("input"), sound = document.createElement("button"), tap = document.createElement("button");
    v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.preload = "auto"; v.src = a.dataset.video;
    tap.type = sound.type = "button"; tap.className = "reel-tap"; sound.className = "reel-sound"; bar.className = "reel-bar";
    Object.assign(bar, { type: "range", min: 0, max: 1000, value: 0 }); bar.setAttribute("aria-label", "Position in the video");
    const say = () => { tap.setAttribute("aria-label", v.paused ? "Play" : "Pause"); frame.classList.toggle("reel-paused", v.paused); sound.textContent = v.muted ? "Turn sound on" : "Turn sound off"; sound.classList.toggle("on", !v.muted); };
    const go = () => { const p = v.play(); if (p) p.catch(say); };
    let held = false;
    tap.addEventListener("click", () => (v.paused ? go() : v.pause()));
    sound.addEventListener("click", () => { v.muted = !v.muted; if (v.paused) go(); say(); });
    bar.addEventListener("input", () => { held = true; if (v.duration) v.currentTime = (bar.value / 1000) * v.duration; fill(); });
    bar.addEventListener("change", () => (held = false));
    const fill = () => bar.style.setProperty("--at", `${bar.value / 10}%`);
    v.addEventListener("timeupdate", () => { if (!held && v.duration) { bar.value = (v.currentTime / v.duration) * 1000; fill(); } });
    ["play", "pause", "volumechange"].forEach((n) => v.addEventListener(n, say));
    v.addEventListener("loadeddata", () => frame.classList.remove("reel-wait"));
    // a missing or broken file falls back to the next best source
    v.addEventListener("error", () => { if (!box.open || back !== a) return; if ("embed" in a.dataset) { box.classList.replace("reel-tall", "reel-embed-box"); frame.className = "reel-frame reel-wait"; embed(a); } else frame.classList.add("reel-failed"); });
    frame.replaceChildren(v, tap, bar, sound); say(); go();
  }

  function tidy() {
    if (box.open) return; // another reel was opened right after closing this one
    stop(); const v = frame.querySelector("video"), a = back; back = null;
    if (v) { v.pause(); v.removeAttribute("src"); v.load(); }
    frame.replaceChildren(); if (a) a.focus({ preventScroll: true });
  }
  box.addEventListener("click", (e) => { if (e.target === box || e.target.closest(".reel-close")) box.close(); });
  box.addEventListener("close", tidy); // the button, a click outside, or Escape
})();
