/*
 * How much can this device carry? GlossTier knows it before anything heavy is fetched:
 *   0  nothing live: saved pictures and soft fades. No graphics script and no data for one is fetched
 *   1  live but small
 *   2  everything
 *
 *   GlossTier.ready         a promise of the number. booking.js waits for it before it fetches a scene, so inside a scene .now is settled
 *   GlossTier.now           the number
 *   GlossTier.drop(why)     one step down, for as long as this page is open. drop(why, 0) goes to the bottom at once
 *   GlossTier.on(fn)        fn(now, before) after every step down. Returns a function that ends it
 *   GlossTier.busy(promise) something is being built: until it is done, late pictures are nobody's fault and do not count. Returns the promise
 *   GlossTier.facts         what it was decided on, for the console
 * It never goes up again. ?tier=0|1|2 in the address starts with that number and switches the measuring off (a scene can still call drop).
 *
 * GlossPace watches whether the scenes keep up, makes them draw fewer points first, and takes a step down when that is not enough.
 */
(() => {
  const nav = navigator, link = nav.connection, asked = /[?&]tier=([012])\b/.exec(location.search), keep = (k, v) => { try { return v === undefined ? sessionStorage.getItem(k) : v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { return null; } };
  // for a week, and only together with this version of the browser
  const kept = (name) => { try { const me = nav.userAgent.length + nav.userAgent.slice(-40); if (name) { localStorage.setItem("gh_card", JSON.stringify([Date.now(), me, name])); return name; } const [when, who, n] = JSON.parse(localStorage.getItem("gh_card") || "[0]"); return who === me && Date.now() - when < 6048e5 ? n : null; } catch { return null; } };
  const touch = nav.maxTouchPoints > 0, apple = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1); // an iPad calls itself a Mac
  const saving = !!(link && link.saveData) || matchMedia("(prefers-reduced-data: reduce)").matches, facts = { card: "", kind: "", rate: 0, memory: nav.deviceMemory || 0, cores: nav.hardwareConcurrency || 0, why: "" }, heard = new Set();
  let now = saving ? 0 : 1, settled = false, begun = 2, building = 0, quiet = 0, bad = 0, falls = [];

  /* ---- the graphics card, by name. Browsers say it openly, except Apple's: there every phone, tablet and Mac is called "Apple GPU" ---- */
  const KINDS = [
    ["none", /SwiftShader|llvmpipe|softpipe|lavapipe|Basic Render|\bWARP\b|Software|GDI Generic|SVGA3D|VirtualBox|VideoCore|Vivante/i],
    // too slow for a moving picture that is worth looking at
    ["old", /\bGMA\b|Intel(\(R\))? HD Graphics(?! \d*[4-9]\d{3}| 5[1-9]\d| 6\d\d| P)|HD Graphics (400|405|500|505)\b|UHD Graphics 60\d\b|Adreno(\s*\(TM\))? [345]0\d\b|Adreno(\s*\(TM\))? [34]\d\d\b|Mali-(4\d\d|T)|PowerVR (SGX|Rogue G[E6X])|Tegra/i],
    ["strong", /RTX|GTX (9|1\d)\d\d|Quadro|Radeon(\(TM\))? (RX|Pro)|Arc(\(TM\))? |Apple M\d|Adreno(\s*\(TM\))? (6[3-9]\d|7[2-9]\d|8\d\d|X\d)|Mali-(G7[6-9]|G61\d|G7[12]\d|G9\d\d)|Immortalis|Xclipse 9|Maleoon|PowerVR D/i],
    ["weak", /GeForce (GT |MX|\d{3}M?\b)/i],
    ["fair", /Iris|UHD Graphics 7\d\d|Radeon(\(TM\))? (Graphics|Vega|R9|\d{3}M)|GTX|NVIDIA|Apple/i],
    ["weak", /./],
  ];

  /* ---- how fast is the processor: turns of a small sum in five milliseconds, in thousands per millisecond. A fast desktop does 50, a laptop of 2018 about 20, a cheap phone 5.
     The browser needs a while before it runs such a sum at full speed, longest on a slow device. So a low number is asked again, in turns with a pause between them, and the second best of five counts ---- */
  async function rate() { const all = [turn()]; if (all[0] >= 28) return all[0]; while (all.length < 5) { await new Promise((r) => setTimeout(r, 8)); all.push(turn()); } return all.sort((a, b) => b - a)[1]; }
  function turn() {
    const t0 = performance.now(); let t = t0, n = 0, x = 1, s = 0;
    do { for (let i = 0; i < 1000; i++) { x = (x * 16807) % 2147483647; s += x & 7; } n++; t = performance.now(); } while (t - t0 < 5 && n < 2000);
    return s ? n / Math.max(1, t - t0) : 0;
  }

  /* ---- asking the card costs a weak computer 150 ms, so a worker does it, beside the page. Where that is not possible (Safari before 17) it is asked here ---- */
  const ask = (c) => {
    const g = c.getContext("webgl2", { failIfMajorPerformanceCaveat: true, powerPreference: "low-power", antialias: false, depth: false, stencil: false }); if (!g) return "";
    const e = g.getExtension("WEBGL_debug_renderer_info"), name = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) || "unknown"), l = g.getExtension("WEBGL_lose_context"); if (l) l.loseContext(); return name; // given back at once
  };
  const here = () => { try { return ask(document.createElement("canvas")); } catch { return ""; } };
  const card = () => new Promise((done) => {
    const was = keep("gh_card") ?? kept(); if (was !== null) return done(was); let w = null, url = "", slow = false; const end = (name) => { clearTimeout(late); if (w) { w.terminate(); w = null; } URL.revokeObjectURL(url); if (!slow) { keep("gh_card", name); kept(name); } done(name); }, late = setTimeout(() => { slow = true; end(""); }, 6000); // no answer in six seconds: nothing for moving pictures
    try { url = URL.createObjectURL(new Blob([`onmessage=()=>{let n=null;try{n=(${ask})(new OffscreenCanvas(1,1))}catch(e){}postMessage(n)}`], { type: "text/javascript" })); w = new Worker(url); w.onmessage = (e) => end(e.data === null || (!e.data && apple) ? here() : e.data); w.onerror = () => end(here()); w.postMessage(0); } catch { end(here()); }
  });

  /* ---- Apple's phones and tablets: the size of the screen tells the generation. Older ones have 2 to 4 GB, and Safari closes a page that takes too much of it ---- */
  function appleTier(r) {
    const a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height), phone = a < 600, roomy = phone ? a >= 390 && a !== 414 : b >= 1112 || (a >= 820 && b >= 1180); // from the iPhone 12, the iPad Air 4 and the iPad Pro 10.5 on
    return roomy && r >= 14 ? 2 : 1;
  }
  async function judge(name) {
    let kind = name ? KINDS.find(([, re]) => re.test(name))[0] : "none"; if (kind === "old" && /or similar/.test(name)) kind = "weak"; /* Firefox names only the family, and the oldest member of it */ facts.card = name; facts.kind = kind;
    if (kind === "none") return [0, name ? "software drawing" : "no WebGL"]; if (kind === "old") return [0, "old graphics card"]; if (facts.memory && facts.memory <= 1) return [0, "1 GB of memory"];
    const r = await rate(); facts.rate = Math.round(r);
    if (apple) return [appleTier(r), "Apple, by screen and speed"]; if (/^Apple GPU/.test(name) && r >= 28) return [2, "a Mac with Apple's own processor"];
    if (kind === "weak") return [r < 2.5 ? 0 : 1, "weak graphics card"]; if (r < 14) return [1, "slow processor"]; if (facts.memory && facts.memory <= 4) return [1, `${facts.memory} GB of memory`]; if (facts.cores && facts.cores <= 2) return [1, "two cores"];
    const d = Math.min(devicePixelRatio || 1, 2); if (kind === "fair" && innerWidth * innerHeight * d * d > 4.4e6) return [1, "many points for this card"];
    return [2, "strong enough"];
  }

  /* ---- a page that was closed by the system while something live was on screen starts lower the next time. On iPhones this is what breaks the circle "a problem repeatedly occurred" ---- */
  const guard = () => {
    if (!apple) return 2; let fell = 2; const KEY = "gh_live", put = (v) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch { /* private mode */ } };
    try { const [when, tier] = (localStorage.getItem(KEY) || "").split(" ").map(Number); if (when && Date.now() - when < 12e4) { fell = Math.max(0, tier - 1); keep("gh_fell", String(fell)); } } catch { /* private mode */ } const was = keep("gh_fell"); if (was !== null) fell = Math.min(fell, +was);
    const mark = () => put(!document.hidden && now > 0 ? `${Date.now()} ${now}` : ""); put(""); guard.on = () => { mark(); setInterval(mark, 20000); document.addEventListener("visibilitychange", mark); addEventListener("pagehide", () => put("")); addEventListener("pageshow", (e) => e.persisted && mark()); }; return fell;
  };

  async function decide() {
    if (asked) { now = begun = +asked[1]; facts.why = "asked for in the address"; return; } if (saving) { now = begun = 0; facts.why = "data saving is on"; return; }
    const most = guard(), name = await card(); await new Promise((r) => setTimeout(r)); const [n, why] = await judge(name), slow = keep("gh_slow"); now = begun = n; facts.why = why;
    if (most < now) { now = most; facts.why += ", and the system had to close this page before"; } if (slow !== null && +slow < now) { now = +slow; facts.why += ", and it was too slow a moment ago"; } if (guard.on) guard.on();
  }
  const ready = decide().catch((e) => { console.warn(e); now = 0; facts.why = "could not be found out"; }).then(() => { settled = true; return now; });

  /* ---- late pictures, reported by GlossPace ---- */
  // Waking up is not slow: after a hidden tab, a closed lid, a new window size or the way back through the history the first second does not count
  const wake = () => { quiet = performance.now() + 1000; };
  document.addEventListener("visibilitychange", wake); document.addEventListener("resume", wake); addEventListener("pageshow", wake); addEventListener("resize", wake, { passive: true });
  // A strong computer can be busy with something else for minutes. It needs two bad stretches, 5 to 60 seconds apart, and never falls below 1 because of them: still pictures are only for a lost card (drop)
  function late(why) {
    const t = performance.now(), able = /strong|fair/.test(facts.kind) && facts.rate >= 14; if (able && now < 2) return; if (facts.kind === "strong" && facts.rate >= 28) { falls = falls.filter((q) => t - q < 60000); if (falls.length && t - falls[falls.length - 1] < 5000) return; falls.push(t); if (falls.length < 5) return; } // a strong card with a fast processor does not turn weak: something else on the computer is busy. Five bad stretches in one minute, before that only GlossPace draws fewer points for a while
    if (begun === 2) { const since = t - bad; if (bad && since < 5000) return; const first = !bad || since > 60000; bad = t; if (first) return; }
    GlossTier.drop(why);
  }

  window.GlossTier = {
    ready, facts, touch, get now() { return now; }, get settled() { return settled; }, get begun() { return begun; }, /** so strong that nothing has to be put off for a quiet moment: what will be needed is made ready as soon as the page is there */ get brisk() { return now === 2 && facts.rate >= 28 && (facts.kind === "strong" || /^Apple/.test(facts.card)); }, measured: !asked, late, wake,
    // may this picture be judged? t: when it was begun, gap: how long the next one took. A gap of two seconds on a strong computer is a closed lid; on a weak one it may be the card, so there it takes 15
    fair(t, gap) { if (gap > (begun === 2 ? 2000 : 15000)) wake(); return !document.hidden && !building && t > quiet; },
    busy(promise) { building++; let open = true; const end = () => { if (!open) return; open = false; clearTimeout(most); setTimeout(() => building--, 200); }, most = setTimeout(end, 20000); Promise.resolve(promise).then(end, end); return promise; },
    drop(why = "", to = now - 1) {
      to = Math.max(0, to); if (to >= now) return now; const before = now; now = to; facts.why = why; if (begun < 2 && !asked) keep("gh_slow", String(now)); // only where the device looked weak from the start. A strong computer that was busy for a moment begins anew on the next visit
      for (const fn of [...heard]) { try { fn(now, before); } catch (e) { console.warn(e); } } return now;
    },
    on(fn) { heard.add(fn); return () => heard.delete(fn); },
  };
})();

/*
 * await GlossStill(): goes on when the page has been still for 0.2 seconds. Nothing was scrolled, no wheel, no key, no finger on the glass, and the
 * swing that a phone keeps after the finger has left is over. Everything that costs time is done after it: building, compiling, handing pictures to the card, unpacking large ones, new layout.
 * One small piece, then ask again. While nothing moves, the answer comes with the next picture, so the pieces spread out by themselves, and it waits as soon as somebody scrolls on.
 * GlossStill(ms) waits for another length of time. GlossStill.moving says at once whether something moves. In a tab that nobody sees it does not wait for a picture.
 */
(() => {
  let last = -1e9, finger = false; const WAIT = 200, HELD = 3000; // a finger that rests on the glass counts as movement for three seconds, no longer, in case its end is never reported
  const note = (e) => { last = performance.now(); if (/^touch/.test(e.type)) finger = e.touches.length > 0; };
  ["scroll", "wheel", "touchstart", "touchmove", "touchend", "touchcancel", "keydown"].forEach((t) => window.addEventListener(t, note, { passive: true, capture: true }));
  const left = (ms) => (finger ? Math.max(ms, HELD) : ms) - (performance.now() - last);
  // scrolling is reported just before a picture is drawn. After a long piece of work the clock alone could say "still" although the page has moved meanwhile, so it looks again in the next picture
  const picture = () => new Promise((r) => { if (document.hidden) return setTimeout(r); const t = setTimeout(r, 1000); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r); }); });
  window.GlossStill = async (ms = WAIT) => { for (;;) { const n = left(ms); if (n > 0) await new Promise((r) => setTimeout(r, Math.min(n, ms) + 4)); await picture(); if (left(ms) <= 0) return; } };
  Object.defineProperty(GlossStill, "moving", { get: () => left(WAIT) > 0 });
})();

// Works through a generator in short turns, so a long sum never holds up the page
window.GlossTurns = async function (work, ms = 7) {
  for (;;) {
    const t = performance.now(); let r; do r = work.next(); while (!r.done && performance.now() - t < ms);
    if (r.done) return r.value; await new Promise((next) => setTimeout(next));
  }
};

// Resolves when the graphics card has worked off what it was given. Opening the next scene before that would
// make the whole page stand in line. The scenes report their context with GlossFree.gl
window.GlossFree = async function () {
  const gl = GlossFree.gl, since = performance.now(); if (!gl) return;
  // free means that a mark comes back at once. Moving pictures keep the card a little busy, so do not insist for long
  for (let quick = false; !quick && !gl.isContextLost() && performance.now() - since < 700; ) {
    // one dot of work in front of the question: NVIDIA's driver does not send off an order that holds nothing else, and then takes 200 ms to answer instead of 5. Nor does it count a wipe that changes nothing, so the dot has another colour each time
    const was = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), cut = gl.isEnabled(gl.SCISSOR_TEST), dot = gl.createRenderbuffer(), to = gl.createFramebuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, dot); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, dot); gl.disable(gl.SCISSOR_TEST); gl.clearBufferfv(gl.COLOR, 0, [performance.now() % 1, 0, 0, 1]); if (cut) gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, was); gl.deleteFramebuffer(to); gl.deleteRenderbuffer(dot);
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); let turns = 0;
    do { await new Promise((next) => setTimeout(next, 24)); turns++; } while (turns < 30 && !gl.isContextLost() && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED);
    gl.deleteSync(mark); quick = turns < 3;
  }
};
// held loosely, so that a scene that has been taken down really leaves the memory
Object.defineProperty(GlossFree, "gl", { get() { const gl = this.ref && this.ref.deref(); return gl && !gl.isContextLost() ? gl : null; }, set(gl) { this.ref = gl && window.WeakRef ? new WeakRef(gl) : gl ? { deref: () => gl } : null; } });

/*
 * const pace = GlossPace(), then in every frame scale = pace(t): 1 at first, less when this scene should draw fewer points.
 * It looks at how long the picture after this one takes to come, not at the time since the last call. So a scene may rest
 * between two pictures without being taken for slow, and the slowest devices are noticed too.
 *
 * On a device that began at 2 the scale comes back: something else may have used the card. After 8 seconds of drawing without one
 * slow picture it goes one step up, at the first picture after a rest or when the scene says that nothing moves, pace(t, true), so
 * nobody sees the sharpness change; if neither comes, after three times as long. If it gets slow again soon, it goes back and waits twice as long the next time.
 */
window.GlossPace = function () {
  const AGAIN = 8000, TRIAL = 10000; let scale = 1, n = 0, slow = 0, sum = 0, long = 0, asked = 0, since = 0, seen = 0, calm = 0, wait = AGAIN, upAt = -1e9, from = 1; const steps = [];
  const clear = () => { n = slow = sum = 0; };
  function fall(by) { // after a step up that was too much, back to where it was; otherwise one step down
    const ago = since - upAt; if (ago < 120000) wait = Math.min(wait * 2, 36e5); upAt = -1e9; if (ago < TRIAL) { steps.push(scale); scale = from; return true; } if (!by || scale <= 0.4) return false; steps.push(scale); scale *= by; return true;
  }
  function judge(gap) {
    if (gap <= 0) return; calm = gap > 42 ? 0 : calm + gap; if (calm > 300000 && !steps.length) wait = AGAIN; // five minutes at full size: forget the past
    if (gap > 250) { if (++long > 1) { long = 0; clear(); fall(0); GlossTier.late("two pictures in a row took longer than 250 ms"); } return; } // one alone is the page building something
    long = 0; n++; sum += gap; if (gap > 42) slow++; if (n < 24 && !(n >= 6 && sum > 900)) return;
    if (slow > n * 0.6 && !fall(sum / n > 84 ? 0.52 : 0.72)) GlossTier.late("fewer than 24 pictures a second, even at the smallest size"); clear();
  }
  const rise = (t) => { from = scale; scale = steps.pop(); upAt = t; calm = 0; clear(); };
  return (t, still = false) => {
    if (steps.length && GlossTier.begun === 2 && calm > wait && (still || t - seen > 300 || calm > wait * 3)) rise(t); seen = t;
    if (!asked && GlossTier.measured) { asked = 1; since = t; requestAnimationFrame((next) => { asked = 0; if (GlossTier.fair(since, next - since)) judge(next - since); else { long = 0; clear(); } }); }
    return scale;
  };
};
