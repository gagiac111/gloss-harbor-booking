/*
 * The public page after its first picture: the package picker, the cars, the moving scenes, the header and the ZIP check.
 * first.js fetches it once the first picture is on the screen and the rest of the style sheet is there.
 * The booking form and the dialogs (manage, gift, waitlist, club) are in booking-form.js. That comes when the form is near, or with the first touch of anything that needs it.
 *
 * Nothing here may hold the page up for more than a moment on a slow phone. Work that takes longer is cut up with GH.turn().
 */
(function () {
  const GH = window.GH, { el, safe: escapeHtml } = GH, root = document.documentElement;
  const show = (GH.show = (node, on = true) => { const n = typeof node === "string" ? el(node) : node; if (n && n.hidden === on) n.hidden = !on; });
  const write = (GH.write = (id, text) => { const n = typeof id === "string" ? el(id) : id; if (n && n.textContent !== text) n.textContent = text; }); // only what really changes is laid out again
  const calm = (GH.calm = window.matchMedia("(prefers-reduced-motion: reduce)")), phone = window.matchMedia("(max-width: 720px)");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const turn = (GH.turn = () => new Promise((r) => setTimeout(r))); // lets the page draw and answer before the next piece of work
  const calmMoment = (GH.calmMoment = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 300))));

  GH.PACKAGE_COPY = {
    exterior: { hours: "About 1.5 hours", done: "About 1.5 hours later", line: "Hand wash, wheels, tires and gloss wax" },
    interior: { hours: "About 2 hours", done: "About 2 hours later", line: "Vacuum, steam, mats, leather and glass" },
    full_harbor: { hours: "About 3 hours", done: "About 3 hours later", line: "Everything inside and out. Saves $29 over booking both" },
    harbor_signature: { hours: "About 4 hours", done: "About 4 hours later", line: "Full detail plus clay bar, stain removal and mirror sealant" },
  };
  const SIZE_WORDS = { sedan: "a coupe or sedan", suv: "a midsize SUV", truck: "a truck or 3-row SUV" };

  GH.visit = (performance.getEntriesByType("navigation")[0] || {}).type || "navigate"; // navigate, reload or back_forward
  const state = (GH.state = {
    config: null,
    weekends: [],
    showAllWeekends: false,
    step: 1,
    selectedDate: null,
    selectedDayObj: null,
    selectedSlot: null,
    vehicleSize: "suv",
    packageId: "full_harbor",
    addons: new Set(),
    photos: [],
    leadSource: "direct",
    promo: null,
  });

  GH.notice = (node, msg, kind) => {
    const box = typeof node === "string" ? el(node) : node;
    if (!box) return;
    box.hidden = !msg;
    box.className = `notice${box.classList.contains("full") ? " full" : ""}${kind ? ` notice-${kind}` : ""}`;
    box.textContent = msg || "";
  };
  const notice = GH.notice;

  function captureLeadSource() {
    const params = new URLSearchParams(window.location.search);
    const src = params.get("src") || params.get("utm_source") || params.get("ref");
    if (src) sessionStorage.setItem("gh_lead_source", src.slice(0, 60));
    state.leadSource = sessionStorage.getItem("gh_lead_source") || "direct";
    const urlPromo = params.get("promo") || params.get("code");
    if (urlPromo) sessionStorage.setItem("gh_pending_promo", urlPromo.trim().toUpperCase().slice(0, 24));
    const urlPkg = params.get("pkg");
    if (urlPkg && ["exterior", "interior", "full_harbor", "harbor_signature"].includes(urlPkg)) state.packageId = urlPkg;
    const urlSize = params.get("size");
    if (urlSize && ["sedan", "suv", "truck"].includes(urlSize)) state.vehicleSize = urlSize;
  }

  /* ---------- pricing ---------- */

  const includedAddons = () => new Set(state.config.packages[state.packageId].includes_addons || []);

  function calcEstimate() {
    const pkg = state.config.packages[state.packageId];
    const veh = state.config.vehicle_sizes[state.vehicleSize];
    const included = includedAddons();
    let subtotal = pkg.base_price + veh.surcharge;
    const addonLabels = [];
    included.forEach((aid) => { const a = state.config.addons[aid]; if (a) addonLabels.push(`${a.label} (included)`); });
    state.addons.forEach((aid) => {
      const a = state.config.addons[aid];
      if (!a || included.has(aid)) return;
      subtotal += a.price;
      addonLabels.push(`${a.label} (+$${a.price})`);
    });

    let secondSummary = "";
    const secondOn = el("addSecondVehicleCheck").checked;
    if (secondOn) {
      const sPkg = state.config.packages[el("secondPackageId").value];
      const sVeh = state.config.vehicle_sizes[el("secondVehicleSize").value];
      if (sPkg && sVeh) {
        const net = sPkg.base_price + sVeh.surcharge - 25;
        subtotal = Math.max(0, subtotal + net);
        secondSummary = `${sPkg.label} (+$${net}, $25 off)`;
      }
    }

    const discount = state.promo && state.promo.valid ? Math.min(subtotal, Number(state.promo.discount_amount || 0)) : 0;
    const total = Math.max(0, subtotal - discount);
    // The deposit is only collected online when Stripe is connected
    const depositOn = state.config.deposit_enabled && state.config.deposit_amount > 0;
    const dueToday = depositOn && state.config.stripe_live ? state.config.deposit_amount : 0;
    return { subtotal, discount, total, addonLabels, secondOn, secondSummary, depositOn, dueToday, balance: Math.max(0, total - dueToday) };
  }
  GH.calcEstimate = calcEstimate;

  /* ---------- files that come later ---------- */

  const script = GH.script;
  function whenNear(node, margin, fn) {
    if (!node) return;
    const obs = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { obs.disconnect(); fn(); } }, { rootMargin: margin });
    obs.observe(node);
  }

  // The booking form and the dialogs. A tap on a button that needs them waits until they are there and is then repeated, so nothing is lost
  const FORM = "#bookingTop button, #bookingTop input, #bookingTop select, .dock-slot, #openManageBtn, #footerManageBtn, [data-open-club], #openGiftCardBtn, #footerGiftBtn";
  let formUp = false, form = null, hurry; const hurried = new Promise((r) => (hurry = r));
  GH.still = () => script("pace").then(() => GlossStill(), () => {}); // the page has been still for a moment: see pace.js
  GH.breath = () => Promise.race([GH.still(), hurried.then(turn)]); // between two pieces of the form: it waits while the page moves, but not when somebody has tapped
  const fetchOnly = (name) => { const l = document.createElement("link"); l.rel = "preload"; l.as = "script"; l.href = GH.url(`${name}.js`); document.head.append(l); };
  GH.form = (now) => { if (now) hurry(); return (form = form || GH.data.then(() => { fetchOnly("booking-form"); return GH.breath(); }).then(() => script("booking-form")).then(() => GH.mountForm()).then(() => { formUp = true; }).catch((e) => { form = null; console.warn(e); throw e; })); };
  ["pointerover", "pointerdown", "focusin", "click"].forEach((type) => document.addEventListener(type, (e) => {
    if (formUp) return; const t = e.target.closest && e.target.closest(FORM); if (!t) return;
    if (type !== "click" || t.tagName !== "BUTTON") { GH.form(type !== "pointerover").catch(() => {}); return; }
    e.preventDefault(); e.stopPropagation(); GH.form(true).then(() => t.click(), () => { if (GH.failed) GH.failed(); });
  }, { capture: true, passive: type !== "click" }));

  /* ---------- the car ---------- */

  // The drawn scenes come last. Their files are fetched only when everything else is there and the page has gone
  // quiet; until then the saved pictures stand in. They are then built one at a time, whichever comes near first.
  // the next scene is not built while a hand is wiping in the opening: that would hold up its frames. As soon as the visitor scrolls on, or after some seconds, it goes ahead
  const openingRests = async () => { for (let i = 0, still = 0; i < 40 && still < 4 && window.GlossOpen && window.scrollY < 60; i++) { still = GlossOpen.moving ? 0 : still + 1; await wait(200); } }; // at rest means: for 0.8 s. The first touch of a hand is what brings the scenes, and it must not be held up by them
  let openGate, line = new Promise((r) => (openGate = r));
  // On a device that cannot carry moving scenes (GlossTier 0, see pace.js) none of their files are fetched: still() shows the saved picture, and that is all
  // <html data-tier="0"> is for the style sheet: where the processor draws everything, the page uses backgrounds that are cheaper to fill (booking.css)
  const tier = () => script("pace").then(() => GlossTier.ready).then(() => { if (!root.dataset.tier) GlossTier.on((n) => { root.dataset.tier = n; }); return (root.dataset.tier = GlossTier.now); });
  function scene(node, margin, names, build, still = () => {}, first = false) { // first: the opening itself, which has nothing to wait for
    whenNear(node, margin, () => {
      node.classList.add("near"); line = line.then(tier).then(async (n) => { if (!n) { await GlossStill(); return still(); } names.forEach(fetchOnly); await GlossStill(); await Promise.all(names.map(script)); if (!first) { await openingRests(); await calmMoment(); } await GlossFree(); await GlossStill(); return GlossTier.now ? GlossTier.busy(build()) : still(); }).catch((e) => console.warn(e));
    });
  }
  // the place the real cars stand in: "minimal" or "harbor". GlossScene(name) changes it on the open page; <html data-scene="harbor"> starts with it. Only the one that is shown is loaded
  let place = root.dataset.scene || "minimal";
  // how one car gives way to the next: "roll", "light", "cover", "morphpure" (the body changes its shape) or "morph" (the same with lines of light). GlossChange(name) changes it on the open page, from the next click on; <html data-change="light"> starts with it. Only the one that is chosen is loaded
  let change = root.dataset.change || "roll"; window.GlossChange = (name) => { change = name; return stageCar ? stageCar.change(name) : Promise.resolve(); };

  let stageCar = null, railNear = false, hoped = null; // hoped: the button the pointer was on before the stage was there
  const expectCar = (e) => { const b = e.target.closest && e.target.closest("[data-size]"); if (!b) return; hoped = b.dataset.size; if (stageCar) stageCar.expect(hoped); else if (still.now) still.fetch(hoped); };
  // everything else on the page is there: its own files, and the scenes that are being built
  const loaded = async () => { if (document.readyState !== "complete") await new Promise((r) => window.addEventListener("load", r, { once: true })); for (let l = null; l !== line; ) { l = line; await l; } };
  function mountCars() {
    let near = false; const now = () => ({ size: state.vehicleSize, pkg: state.packageId, place }), places = (root.dataset.scenes || "").split(/\s+/).filter(Boolean);
    // the picker's scripts come with the visitor's first movement (scroll, key, pointer), or when the page has been quiet for a while. Its saved picture is there all the time
    const awake = new Promise((r) => { ["scroll", "pointermove", "pointerdown", "touchstart", "keydown"].forEach((t) => window.addEventListener(t, r, { once: true, passive: true })); whenNear(el("stageCar"), "-40px", r); if (GH.fast) line.then(() => setTimeout(r, 2500)); }); // on a slow line its 86 KB are not fetched for somebody who only looks at the opening
    const mount_ = () => { const seen = still.now ? { size: still.now.split("-")[0] } : {}; stageCar = GlossStage.mount(el("stageCar"), { ...now(), ...seen, places, loaded, change }); if (hoped) stageCar.expect(hoped); const s = stageCar.start(); stageCar.set(now()); if (!stageCar.live) syncCars(); return s; }; GH.water.then((up) => up && GlossTier.brisk).then((quick) => { if (quick) { whenNear(el("stageCar"), "900px", () => { el("stageCar").classList.add("near"); tier().then(() => Promise.all(["car-place", "car-live", "car-stage"].map(script))).then(() => GlossTier.busy(mount_())).catch((e) => console.warn(e)); }); } else awake.then(() => scene(el("stageCar"), "900px", ["car-place", "car-live", "car-stage"], () => { stageCar = GlossStage.mount(el("stageCar"), { ...now(), places, loaded, change }); if (hoped) stageCar.expect(hoped); return near ? stageCar.start() : stageCar.warm.then(() => near && stageCar.start()); })); });
    ["pointerover", "pointerdown", "focusin"].forEach((t) => el("showcaseSizeSwitcher").addEventListener(t, expectCar, { passive: true }));
    // the picker begins right under the first screen, so this one waits for the first bit of scrolling before it fetches the car itself
    whenNear(document.querySelector(".foot"), "2600px", () => { footNear = true; footPic(); });
    whenNear(el("stageCar"), "-40px", () => { near = true; return stageCar && stageCar.start(); });
    whenNear(el("railCar"), "900px", () => { railNear = true; railPic(state.vehicleSize); });
  }
  // the evening at the foot of the page, in the same background as the rest. It is asked for before the foot comes into view, never when the page opens
  let footNear = false; phone.addEventListener("change", footPic);
  function footPic() {
    if (!footNear) return; const foot = document.querySelector(".foot"), name = place, i = new Image(), avif = CSS.supports("background-image", 'image-set(url("a") type("image/avif"))'), size = phone.matches ? "-m" : avif && innerWidth * devicePixelRatio <= 1600 ? "-s" : "";
    i.decoding = "async"; i.onload = () => { foot.style.setProperty(`--foot-${name}`, `url("${i.src}")`); foot.dataset.had = [...new Set([...(foot.dataset.had || "").split(" "), name])].join(" ").trim(); if (name === place) foot.dataset.pic = name; };
    i.src = `/static/brand/foot-${name}${size}.${avif ? "avif" : "webp"}?2`;
  }
  GH.carStill = (size, large) => `<img class="gc-still" data-car="${size}" src="/static/brand/small-${size}${large ? ".webp" : GH.avif ? "-s.avif" : "-s.webp"}?4" width="720" height="338" alt="" loading="lazy" decoding="async">`;
  // the side column shows the chosen vehicle with the same small picture; one fades into the next
  function railPic(size) { const box = el("railCar"); if (!box) return; if (!box.querySelector(`[data-car="${size}"]`)) box.insertAdjacentHTML("beforeend", GH.carStill(size, true)); const pic = box.querySelector(`[data-car="${size}"]`), on = () => { if (state.vehicleSize === size) box.querySelectorAll("img").forEach((n) => n.classList.toggle("on", n === pic)); }; pic.decode().then(on, on); }

  // the saved picture of the stage. As long as no live car stands there, another car or background comes up softly over the last one
  // There are several cuts of each picture (phone, tablet, laptop, large). Only the name of the car and of the place is changed in the address, so every screen stays with its own cut
  const still = {
    now: "", box: el("stageCar").querySelector(".stage-still"), named: (url, size, where) => url.replace(/real-[a-z]+-[a-z]+/, `real-${size}-${where}`), covered: () => !!(stageCar && stageCar.live && stageCar.covers !== false),
    fetch(size, where = place) { const i = new Image(), img = this.box.querySelector("img"); i.src = this.named(img.currentSrc || img.src, size, where); return i; },
    put(size, where) { this.box.querySelectorAll("source, img").forEach((n) => { const k = n.srcset ? "srcset" : "src", to = this.named(n[k], size, where); if (n[k] !== to) n[k] = to; }); },
    async set(size, where) {
      const name = `${size}-${where}`, seen = this.now, first = !seen; if (name === seen) return; this.now = name; const stage = this.box.closest(".stage"), live = () => stageCar && stageCar.live;
      if (first || live()) { if (!this.covered() && (first || where !== stage.dataset.place)) this.put(size, where); /* another car in the same evening: the stage brings it itself, softly */ if (!live()) stage.dataset.place = where; return; } // the live stage sets data-place itself, together with its picture, and looks after the saved one as long as it covers it
      if (!stageCar && window.GlossTier && GlossTier.brisk && where === stage.dataset.place) { this.now = seen; return; } /* the live car is a moment away and then changes by itself: two saved pictures sliding through each other would only look like a fault */ const i = this.fetch(size, where); await i.decode().catch(() => {}); if (this.now !== name) return; if (live()) { if (!this.covered()) this.put(size, where); return; }
      const over = document.createElement("div"), pic = this.box.querySelector("img").cloneNode(); over.className = "stage-still stage-next" + (where === stage.dataset.place && !calm.matches ? " sweep" : ""); /* another car in the same evening comes from the tail to the nose; nothing shows through anything */ pic.loading = "eager"; pic.src = i.src; pic.width = i.naturalWidth; pic.height = i.naturalHeight; over.append(pic); this.box.after(over);
      over.getBoundingClientRect(); over.classList.add("on"); stage.dataset.place = where; await wait(calm.matches ? 30 : 540); if (this.now === name) { this.put(size, where); await this.box.querySelector("img").decode().catch(() => {}); } await GH.frames(2); over.remove();
    },
  };
  function syncCars() {
    still.set(state.vehicleSize, place); if (stageCar) stageCar.set({ size: state.vehicleSize, pkg: state.packageId, place }); if (railNear) railPic(state.vehicleSize);
  }

  /* ---------- everything that follows the current choices ---------- */

  function sync() {
    if (!state.config) return;
    const pkg = state.config.packages[state.packageId];
    const veh = state.config.vehicle_sizes[state.vehicleSize];
    const est = calcEstimate();
    const included = includedAddons(), mark = (n, name, on) => { if (n.getAttribute(name) !== String(on)) n.setAttribute(name, on); };

    // package picker
    document.querySelectorAll("#showcaseSizeSwitcher [data-size]").forEach((b) => mark(b, "aria-pressed", b.dataset.size === state.vehicleSize));
    document.querySelectorAll("#showcasePkgGrid [data-pick-pkg]").forEach((b) => mark(b, "aria-pressed", b.dataset.pickPkg === state.packageId));
    document.querySelectorAll("[data-pkg-price]").forEach((n) => {
      const p = state.config.packages[n.dataset.pkgPrice];
      if (p) write(n, `$${p.base_price + veh.surcharge}`);
    });
    mark(el("specTable"), "data-sel", state.packageId);
    write("buildName", `${pkg.label} for ${SIZE_WORDS[state.vehicleSize] || veh.label}${est.discount ? `, with $${est.discount} off (${state.promo.code})` : ""}`);
    write("buildPrice", `$${est.total}`);

    // options that appear in both the picker and step 2
    document.querySelectorAll("[data-addon]").forEach((b) => {
      const inc = included.has(b.dataset.addon);
      mark(b, "aria-pressed", inc || state.addons.has(b.dataset.addon));
      mark(b, "aria-disabled", inc);
      write(b.querySelector("[data-addon-price]"), inc ? "Included" : `+$${state.config.addons[b.dataset.addon].price}`);
    });

    write("mobPkgName", pkg.label);
    write("mobPkgPrice", `$${est.total}`);
    if (GH.syncForm) GH.syncForm(est, pkg, veh);
    syncCars();
  }
  GH.sync = sync;

  const refreshPromo = () => { if (GH.refreshPromo) GH.refreshPromo(); };
  const setPackage = (GH.setPackage = (id) => { state.packageId = id; sync(); refreshPromo(); });
  const setSize = (GH.setSize = (id) => { state.vehicleSize = id; sync(); refreshPromo(); });
  const toggleAddon = (GH.toggleAddon = (id) => {
    if (includedAddons().has(id)) return;
    if (state.addons.has(id)) state.addons.delete(id); else state.addons.add(id);
    sync(); refreshPromo();
  });

  /* ---------- the picker ---------- */

  function buildPicker() {
    document.querySelectorAll("#showcaseSizeSwitcher [data-size]").forEach((b) => { b.querySelector(".size-glyph").innerHTML = GH.carStill(b.dataset.size); });
    el("showcaseAddonPills").innerHTML = Object.entries(state.config.addons).map(([key, a]) => `
      <button type="button" class="toggle" data-addon="${key}" aria-pressed="false"><span>${escapeHtml(a.label)}</span><span data-addon-price>+$${a.price}</span></button>`).join("");
  }
  // Start from the problem instead of the package name
  const GOALS = {
    full: { pkg: "full_harbor", addons: [] },
    salt: { pkg: "harbor_signature", addons: [] },
    cabin: { pkg: "interior", addons: ["pet_hair"] },
    gloss: { pkg: "exterior", addons: ["clay_bar"] },
  };
  const clearGoal = (GH.clearGoal = () => el("matcherGoalGrid").querySelectorAll("button").forEach((b) => b.removeAttribute("aria-pressed")));
  GH.manualSize = false; // somebody has chosen a size by hand: typing the vehicle does not change it any more
  function wirePicker() {
    const on = (id, what, fn) => el(id).addEventListener("click", (e) => { const b = e.target.closest(what); if (b && state.config) fn(b); });
    on("showcaseSizeSwitcher", "[data-size]", (b) => { GH.manualSize = true; setSize(b.dataset.size); });
    on("showcasePkgGrid", "[data-pick-pkg]", (b) => { clearGoal(); setPackage(b.dataset.pickPkg); });
    on("showcaseAddonPills", "[data-addon]", (b) => { clearGoal(); toggleAddon(b.dataset.addon); });
    on("matcherGoalGrid", "[data-goal]", (b) => { clearGoal(); b.setAttribute("aria-pressed", "true"); const goal = GOALS[b.dataset.goal]; state.addons = new Set(goal.addons); setPackage(goal.pkg); });
  }

  /* ---------- service area chart ---------- */

  let areaMap = null;
  function mountMap() {
    areaMap = GlossMap.mount(el("areaChart"), {
      towns: Object.fromEntries(Object.entries(state.config.town_map || {}).map(([zip, town]) => [zip, town.split(" / ")[0]])),
      onPick: (zip) => { el("quickZipInput").value = zip; runZipCheck(); },
    });
    if (el("quickZipInput").value.length === 5) runZipCheck();
  }
  const showZip = (zip) => { if (areaMap) areaMap.select(zip); };

  function runZipCheck() {
    if (!state.config) return;
    const raw = el("quickZipInput").value.replace(/\D+/g, "").slice(0, 5);
    el("quickZipInput").value = raw;
    const out = el("quickZipResult");
    if (raw.length !== 5) { notice(out, "Enter a 5-digit ZIP code.", "amber"); showZip(null); return; }
    const town = ((state.config.town_map || {})[raw] || "").split(" / ")[0];
    if ((state.config.service_zips || []).includes(raw)) {
      notice(out, `Yes. ${town || raw} is in our core area, so there's no travel fee. `, "green");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "text-link";
      b.textContent = "Book at this ZIP";
      b.addEventListener("click", () => {
        el("addressZip").value = raw;
        if (town) el("addressCity").value = town;
        el("addressZip").dispatchEvent(new Event("input"));
        GH.goTo("#bookingTop");
      });
      out.appendChild(b);
      showZip(raw);
    } else {
      notice(out, `${raw} is just outside our core area. You can still book, and we'll confirm availability.`, "amber");
      showZip(null);
    }
  }
  function wireArea() {
    el("quickZipBtn").addEventListener("click", runZipCheck);
    el("quickZipInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runZipCheck(); } });
  }

  /* ---------- before and after ---------- */

  function wireBeforeAfter() {
    const baRange = el("baRange");
    const updateBa = () => {
      const pct = Number(baRange.value);
      el("baAfterClip").style.clipPath = `inset(0 0 0 ${pct}%)`;
      el("baDivider").style.left = `${pct}%`;
      el("baHandle").style.left = `${pct}%`;
    };
    baRange.addEventListener("input", updateBa);
    updateBa();
  }

  /* ---------- header and mobile bar ---------- */

  function wireHeader() {
    const top = el("siteTop"), bar = el("mobileBookBar"), goal = el("bookingTop"), links = [...document.querySelectorAll(".top-nav a")].map((a) => [a, document.querySelector(a.getAttribute("href"))]), wide = window.matchMedia("(min-width: 1061px)"), had = {};
    const put = (key, value, fn) => { if (had[key] !== value) { had[key] = value; fn(value); } }; let asked = 0;
    const look = () => {
      asked = 0; const y = window.scrollY, h = window.innerHeight; put("solid", y > 24, (v) => top.classList.toggle("solid", v));
      if (wide.matches) { const at = links.find(([, sec]) => { const r = sec.getBoundingClientRect(); return r.top <= 160 && r.bottom > 160; }); put("at", at && at[0], (v) => links.forEach(([a]) => (a === v ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")))); }
      if (phone.matches) { let away = y < 420; if (!away) { const r = goal.getBoundingClientRect(); away = r.top < h * 0.7 && r.bottom > 100; } put("away", away, (v) => bar.classList.toggle("away", v)); }
    };
    const ask = () => { if (!asked) asked = requestAnimationFrame(look); }; // once for each picture, however many scroll events there are
    window.addEventListener("scroll", ask, { passive: true }); window.addEventListener("resize", ask, { passive: true }); ask();
  }

  /* ---------- links within the page ---------- */

  // Sections that are far away are not laid out yet (content-visibility), and fonts and data still arrive. So a link lands a little beside its
  // place at first. Whoever follows one, or comes in with one (ads link to #bookingTop), is put exactly there when everything has settled, unless they have started to move
  function holdAnchor() {
    const at = (hash) => (hash.length > 1 ? document.getElementById(hash.slice(1)) : null), off = () => parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    let target = at(location.hash), touched = false, timer = 0;
    ["wheel", "touchstart", "pointerdown", "keydown"].forEach((t) => window.addEventListener(t, () => (touched = true), { passive: true }));
    const align = () => { if (!target || touched) return; const d = target.getBoundingClientRect().top - off(), most = root.scrollHeight - window.innerHeight - window.scrollY; if (Math.abs(d) > 1.5 && !(d > 0 && most < 2)) target.scrollIntoView({ behavior: "instant", block: "start" }); };
    const settle = async () => { for (let i = 0; i < 6; i++) { align(); await new Promise((r) => (document.hidden ? setTimeout(r, 30) : requestAnimationFrame(r))); } };
    const follow = (hash) => { target = at(hash); touched = false; clearTimeout(timer); const end = () => { clearTimeout(timer); window.removeEventListener("scroll", later); window.removeEventListener("scrollend", end); settle(); }, later = () => { clearTimeout(timer); timer = setTimeout(end, 160); }; window.addEventListener("scroll", later, { passive: true }); window.addEventListener("scrollend", end, { once: true }); timer = setTimeout(end, 400); };
    document.addEventListener("click", (e) => { const a = e.target.closest('a[href^="#"]'); if (a) follow(a.hash); }, true);
    GH.goTo = (hash) => { const n = at(hash); if (!n) return; follow(hash); n.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "start" }); };
    window.addEventListener("load", settle);
    if (document.fonts) document.fonts.ready.then(settle);
    return settle;
  }

  /* ---------- start ---------- */

  // the real font, when everything that matters is there. Every part of the page gets it in a picture of its own
  async function font() {
    if (!(await GH.font()) || root.classList.contains("real")) return; // already there with the first words
    await calmMoment(); const give = (n) => n && n.classList.add("real"); await GH.still();
    // the text of the opening: if it had another number of lines in the real font, the buttons below it would jump. Then it waits until it is out of sight
    // Asked of a twin nobody sees, and in pieces: it is one of the longest pieces of work on a slow phone
    const first = document.querySelector(".hero-copy p"), twin = first.cloneNode(true), box = first.getBoundingClientRect(); Object.assign(twin.style, { position: "absolute", visibility: "hidden", margin: 0, width: box.width + "px" }); give(twin); first.after(twin); await GH.still();
    const same = Math.abs(twin.getBoundingClientRect().height - box.height) < 1; twin.remove(); await GH.still(); if (!same) { first.classList.add("wait"); const o = new IntersectionObserver(([e]) => { if (!e.isIntersecting) { first.classList.remove("wait"); o.disconnect(); } }); o.observe(first); } give(first); await GH.still();
    for (const q of [".top-row", ".hero-copy h1", ".hero-cta", ".dock-day", ".dock", ".mobile-bar"]) { give(document.querySelector(q)); await GH.still(); }
    const all = [...document.querySelectorAll(".cv")], near = new Set(all.filter((n) => { const r = n.getBoundingClientRect(); return r.bottom > -innerHeight * 1.7 && r.top < innerHeight * 2.7; }));
    for (const n of all) if (near.has(n)) for (const p of GH.parts(n).reverse()) { give(p); if (p.classList.contains("in")) await GH.still(); } // the smallest first, the whole last. What is not laid out yet costs nothing
    for (const n of all) { give(n); if (n.classList.contains("in") && !near.has(n)) await GH.still(); } for (const n of [...document.querySelectorAll(".far"), ...document.body.children]) { await GH.still(); give(n); } await GH.still(); give(document.body);
  }

  // Everything is laid out and has its font. From now on the browser keeps the whole page ready, so that scrolling only has to move it. One section in each quiet picture:
  // first what is inside is worked out (the font came while it was unseen), then it is drawn
  async function settled() {
    let t = 99; for (const part of document.querySelectorAll(".far .cv")) { if (t > 8) { await GH.still(); t = 0; } const a = performance.now(); (part.lastElementChild || part).getBoundingClientRect(); t += performance.now() - a; }
    for (const section of document.querySelectorAll(".far")) { await GH.still(); section.classList.add("ready"); } performance.mark("ready");
  }

  async function start() {
    const align = holdAnchor(), early = GH.up(); if (location.hash.length > 1) await align(); root.classList.remove("goes");
    captureLeadSource(); wireHeader(); wirePicker(); await turn();
    const params = new URLSearchParams(location.search);
    await GH.data.then(async ([config, weekends]) => {
      state.config = config; state.weekends = weekends;
      // Non-breaking hyphens, so "3-Row" and "F-150" never split across lines
      Object.values(config.vehicle_sizes).forEach((v) => { v.label = v.label.replace(/-/g, "\u2011"); v.desc = v.desc.replace(/-/g, "\u2011"); });
      write("footerBrand", config.business_name); write(el("headerPhone").querySelector("span"), config.owner_phone); el("headerPhone").href = "tel:+1" + config.owner_phone.replace(/\D+/g, "").slice(-10);
      buildPicker(); await turn(); sync(); align(); await turn(); // align: the packages have made the page above a link's target taller
      if (early) { if (early.hash && early.tagName === "A") GH.goTo(early.hash); else early.click(); }
      // the form: at once for whoever comes back from paying or brings a code, otherwise when it is near
      if (params.get("booking") || params.get("cancelled_booking") || sessionStorage.getItem("gh_pending_promo") || GH.visit !== "navigate") GH.form(true).then(align, () => {});
      else whenNear(el("bookingTop"), "1400px", () => GH.form().then(align, () => {}));
    }).catch((e) => { console.warn(e); GH.failed(); });
    wireArea(); wireBeforeAfter();
    whenNear(el("checklist"), "1400px", () => root.classList.remove("early")); whenNear(el("checklist"), "1400px", () => GH.still().then(() => script("points"))); whenNear(el("gallery"), "1000px", () => GH.still().then(() => script("reels")));
    await GH.pic; await calmMoment(); font().catch(() => {}).then(() => { align(); return GH.lay(99); }).then(() => GH.form()).catch(() => {}).then(settled).then(align); await calmMoment(); openGate();
  }
  GH.failed = () => { const box = el("globalAlert"); notice(box, "We couldn't load open weekends. Refresh the page, or call (248) 520-8838 to book.", "red"); box.scrollIntoView({ behavior: "auto", block: "center" }); };

  // the opening: two versions, "water" and "whole", each in both backgrounds. <html data-opening="whole"> picks the start and GlossOpening("whole") changes it on the open page; it follows GlossScene too.
  // Only the picture that is shown is loaded. Another one comes when somebody asks for it
  let opening = root.dataset.opening || "water"; const showOpening = () => script("pace").then(() => script("opening")).then(() => GlossOpen.show(`${opening}-${place}`));
  window.GlossOpening = (name) => { opening = name; return showOpening(); };
  window.GlossScene = (name) => { place = name; syncCars(); showOpening(); footPic(); };
  GH.water.then((up) => up || scene(document.querySelector(".hero"), "100px", ["opening"], () => GlossOpen.mount(), () => {}, true)); // a strong computer has started it already (first.js)
  mountCars();
  scene(el("areaChart"), "700px", ["area-geo", "area-map"], () => { if (state.config) { mountMap(); return areaMap.ready; } }, () => Promise.all(["area-geo", "area-map"].map(script)).then(() => { if (state.config) mountMap(); else el("areaChart").classList.add("no-gl"); }));
  scene(el("lamp"), "700px", ["inspect"], () => GlossInspect.mount(el("inspectPaint"))?.ready, () => el("lamp").classList.add("no-gl"));
  start();
})();
