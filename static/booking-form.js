/*
 * The booking form and the dialogs of the public page: days and arrival windows, vehicle and package, address, confirmation;
 * move or cancel a booking, gift certificates, waitlist, Harbor Club. booking.js fetches it when the form is near or with the first
 * touch of anything that needs it, and then calls GH.mountForm(). What both share is in GH (first.js and booking.js).
 */
GH.mountForm = async function () {
  const { el, state, show, write, calm, notice, turn, sync, setPackage, setSize, toggleAddon, clearGoal, calcEstimate, carStill, PACKAGE_COPY, parseDay, longDay, shortDay, slotText, sunArc, safe: escapeHtml } = GH;
  const sheets = el("sheets"); if (sheets) { sheets.before(sheets.content); sheets.remove(); } // the dialogs

  /* ---------- helpers ---------- */

  function dayBefore(iso) {
    const d = parseDay(iso);
    if (!d) return "";
    d.setDate(d.getDate() - 1);
    return longDay(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
  }
  function row(label, value) {
    return `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
  }
  function showAlert(msg, kind = "red") {
    notice("globalAlert", msg, kind);
    if (msg) el("globalAlert").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "center" });
  }
  function clearFieldError(input) {
    input.removeAttribute("aria-invalid");
    const old = input.parentElement.querySelector(".field-error");
    if (old) old.remove();
  }
  function fieldError(id, msg) {
    const input = el(id);
    clearFieldError(input);
    const p = document.createElement("p");
    p.className = "field-error";
    p.id = `${id}Error`;
    p.textContent = msg;
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", p.id);
    input.parentElement.appendChild(p);
    input.focus();
    input.addEventListener("input", () => clearFieldError(input), { once: true });
    return false;
  }
  const goToBooking = () => GH.goTo("#bookingTop");
  async function postJson(url, body) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json() };
  }
  function copyText(btn, text, restore) {
    navigator.clipboard.writeText(text);
    btn.textContent = `Copied ${text}`;
    setTimeout(() => (btn.textContent = restore), 2400);
  }


  /* ---------- what follows the current choices (GH.sync calls it) ---------- */

  GH.syncForm = (est, pkg, veh) => {
    document.querySelectorAll("#sizeGrid [data-size]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.size === state.vehicleSize));
    document.querySelectorAll("#packageGrid [data-pkg]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.pkg === state.packageId));

    // booking summary
    const slot = state.selectedSlot ? slotText(state.selectedSlot.label) : "";
    write("railDate", state.selectedDate ? longDay(state.selectedDate) : "Pick a day");
    write("railSlot", slot || "Pick a window");
    write("railSize", veh.surcharge > 0 ? `${veh.label} (+$${veh.surcharge})` : veh.label);
    write("railPkg", `${pkg.label} ($${pkg.base_price})`);
    show("railAddonRow", est.addonLabels.length > 0);
    write("railAddons", est.addonLabels.join(", "));
    show("railSecondRow", est.secondOn);
    write("railSecondVal", est.secondSummary);
    show("railPromoRow", est.discount > 0);
    if (est.discount > 0) {
      write("railPromoLabel", `${state.promo.kind === "gift_card" ? "Gift card" : "Promo"} ${state.promo.code}`);
      write("railPromoVal", `-$${est.discount}`);
    }
    write("railTotal", `$${est.total}`);
    write("railDeposit", `$${est.dueToday}`);
    write("railBalance", `$${est.balance}`);
    write("mobWizSlot", state.selectedDate && slot ? `${shortDay(state.selectedDate)}, ${slot}` : pkg.label);
    write("mobWizTotal", `$${est.total}`);

    // what happens next
    if (state.selectedDate && slot) {
      write("tlReminder", dayBefore(state.selectedDate));
      write("tlArrive", `${longDay(state.selectedDate)}, ${slot}`);
    }
    write("tlDone", PACKAGE_COPY[state.packageId].done);
  };

  /* ---------- wizard steps ---------- */

  function setStep(num, scroll = true) {
    state.step = num;
    showAlert("");
    ["step1", "step2", "step3", "step4", "stepConfirmed"].forEach((id) => show(id, false));
    show(num === 5 ? "stepConfirmed" : `step${num}`, true);
    document.querySelectorAll("#stepperBar .step-pill").forEach((pill) => {
      const s = Number(pill.dataset.step);
      pill.classList.toggle("done", num === 5 || s < num);
      pill.classList.toggle("active", s === num);
      if (s === num) pill.setAttribute("aria-current", "step"); else pill.removeAttribute("aria-current");
      pill.disabled = num === 5 || s > Math.max(num, state.selectedSlot ? 2 : 1);
    });
    if (num === 4) renderSummary();
    sync();
    if (scroll) {
      const panel = document.querySelector(".booking-layout"), top = panel.getBoundingClientRect().top;
      if (top < 64 || top > window.innerHeight * 0.45) panel.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "start" });
      focusStep();
    }
  }
  // The button that was pressed is gone with its step. The focus goes to the heading of the new one: a screen reader says where one is, and the next Tab is its first field
  function focusStep() {
    const h = [...document.querySelectorAll("#stepConfirmed, .wizard-step")].find((n) => n.offsetParent)?.querySelector("h3"); if (!h) return;
    h.tabIndex = -1; h.focus({ preventScroll: true });
  }

  /* ---------- days and windows ---------- */

  function groupIntoWeekends(days) {
    const pairs = [];
    let current = null;
    days.forEach((d) => {
      if (d.day_name === "Saturday") { current = [d]; pairs.push(current); }
      else if (current && current.length === 1) { current.push(d); current = null; }
      else pairs.push([d]);
    });
    return pairs;
  }

  function weekendLabel(iso) {
    const today = new Date();
    const sat = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    sat.setDate(sat.getDate() + (sat.getDay() === 0 ? -1 : 6 - sat.getDay()));
    const weeks = Math.max(0, Math.floor(Math.round((parseDay(iso) - sat) / 864e5) / 7));
    return ["This weekend", "Next weekend", "In two weeks", "In three weeks"][weeks] || `In ${weeks} weeks`;
  }

  function renderWeekends() {
    const wrap = el("weekendPairs");
    const active = state.weekends.filter((d) => d.open_count > 0 || d.slots.some((s) => s.state === "booked"));
    const pairs = groupIntoWeekends(active.length ? active : state.weekends);
    const visible = state.showAllWeekends ? pairs : pairs.slice(0, 4);
    const more = el("toggleMoreWeekends");
    more.hidden = pairs.length <= 4;
    more.textContent = state.showAllWeekends ? "Show fewer weekends" : `Show ${pairs.length - 4} more weekend${pairs.length - 4 === 1 ? "" : "s"}`;

    wrap.innerHTML = "";
    let firstOpen = null;
    visible.forEach((pair) => {
      const box = document.createElement("div");
      box.className = "weekend";
      box.innerHTML = `<p class="weekend-label">${weekendLabel(pair[0].date)}</p><div class="weekend-days"></div>`;
      pair.forEach((day) => {
        const full = day.open_count === 0;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "day";
        b.disabled = full;
        b.dataset.date = day.date;
        b.setAttribute("aria-pressed", state.selectedDate === day.date);
        b.setAttribute("aria-label", `${longDay(day.date)}, ${full ? "full" : `${day.open_count} of ${day.total_slots} windows open`}`);
        const ticks = day.slots.map((s) => `<i class="${s.available ? "open" : ""}"></i>`).join("");
        b.innerHTML = `<span class="day-name">${shortDay(day.date).replace(/ \d+$/, "")}</span><span class="day-num">${parseDay(day.date).getDate()}</span><span class="day-open"><span class="ticks">${ticks}</span>${full ? "Full" : `${day.open_count} open`}</span>`;
        if (!full) {
          if (!firstOpen) firstOpen = day.date;
          b.addEventListener("click", () => selectDay(day.date));
        }
        box.querySelector(".weekend-days").appendChild(b);
      });
      wrap.appendChild(box);
    });
    if (!pairs.length) wrap.innerHTML = '<p class="quiet">No weekends are open for booking right now. Join the waitlist and we&rsquo;ll text you.</p>';
    if (!state.selectedDate && firstOpen) selectDay(firstOpen);
  }

  function pickSlot(slot) {
    state.selectedSlot = slot;
    el("slotsGrid").querySelectorAll(".slot").forEach((x) => x.setAttribute("aria-pressed", x.dataset.slot === slot.id));
    el("toStep2Btn").disabled = false;
    sync();
  }

  function selectDay(dateStr, slotId) {
    state.selectedDate = dateStr;
    state.selectedDayObj = state.weekends.find((d) => d.date === dateStr) || null;
    state.selectedSlot = null;
    el("toStep2Btn").disabled = true;
    document.querySelectorAll("#weekendPairs .day").forEach((c) => c.setAttribute("aria-pressed", c.dataset.date === dateStr));
    if (!state.selectedDayObj) return;
    show("slotPickerWrap");
    el("selectedDayLabel").textContent = longDay(dateStr);

    const grid = el("slotsGrid");
    grid.innerHTML = "";
    const slots = state.selectedDayObj.slots;
    slots.forEach((slot, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "slot";
      b.dataset.slot = slot.id;
      b.disabled = !slot.available;
      b.setAttribute("aria-pressed", "false");
      b.innerHTML = `${sunArc(i, slots.length)}<span class="slot-time">${escapeHtml(slotText(slot.label))}</span>${slot.available ? "" : `<span class="slot-state">${slot.state === "booked" ? "Booked" : "Unavailable"}</span>`}`;
      if (slot.available) b.addEventListener("click", () => pickSlot(slot));
      grid.appendChild(b);
    });
    // The earliest open window is chosen by default so one tap moves you on
    const open = slots.filter((s) => s.available);
    const pick = open.find((s) => s.id === slotId) || open[0];
    if (pick) pickSlot(pick); else sync();
  }

  // a window in the opening: that day and that window, straight on to the vehicle
  el("nextOpenSlots").addEventListener("click", (e) => { const b = e.target.closest("[data-slot]"); if (b) { selectDay(b.dataset.day, b.dataset.slot); setStep(2); } });

  /* ---------- step 2 options ---------- */

  function buildOptions() {
    el("sizeGrid").innerHTML = Object.entries(state.config.vehicle_sizes).map(([key, v]) => `
      <button type="button" class="opt opt-size" data-size="${key}" aria-pressed="false">
        ${carStill(key)}
        <span class="opt-name">${escapeHtml(v.label)}</span>
        <span class="opt-note">${escapeHtml(v.desc)}</span>
        <span class="opt-price">${v.surcharge ? `+$${v.surcharge}` : "Base price"}</span>
      </button>`).join("");
    el("packageGrid").innerHTML = Object.entries(state.config.packages).map(([key, p]) => {
      const copy = PACKAGE_COPY[key] || { hours: "", line: p.desc };
      return `
      <button type="button" class="opt opt-pkg" data-pkg="${key}" aria-pressed="false">
        <span class="opt-name">${escapeHtml(p.label)}</span>
        <span class="opt-note">${escapeHtml(copy.line)}. ${escapeHtml(copy.hours)}.</span>
        <span class="opt-price" data-pkg-price="${key}">$${p.base_price}</span>
      </button>`;
    }).join("");
    const addons = Object.entries(state.config.addons);
    el("addonGrid").innerHTML = addons.map(([key, a]) => `
      <button type="button" class="opt opt-add" data-addon="${key}" aria-pressed="false">
        <span class="opt-name">${escapeHtml(a.label)}</span>
        <span class="opt-note">${escapeHtml(a.desc)}</span>
        <span class="opt-price" data-addon-price>+$${a.price}</span>
      </button>`).join("");
  }

  function wireOptions() {
    el("sizeGrid").addEventListener("click", (e) => { const b = e.target.closest("[data-size]"); if (b) { GH.manualSize = true; setSize(b.dataset.size); } });
    el("packageGrid").addEventListener("click", (e) => { const b = e.target.closest("[data-pkg]"); if (b) { clearGoal(); setPackage(b.dataset.pkg); } });
    el("addonGrid").addEventListener("click", (e) => { const b = e.target.closest("[data-addon]"); if (b) { clearGoal(); toggleAddon(b.dataset.addon); } });

    // Typing the vehicle picks its size, unless you have already chosen one
    el("vehicleInfo").addEventListener("input", (e) => {
      if (GH.manualSize || !state.config) return;
      const v = e.target.value.toLowerCase();
      let detected = null;
      if (/\b(f-?150|f-?250|f-?350|sierra|silverado|ram|tundra|raptor|tahoe|suburban|yukon|escalade|expedition|sequoia|durango|traverse|telluride|palisade|pilot|atlas|truck)\b/.test(v)) detected = "truck";
      else if (/\b(rav4|cr-?v|crosstrek|escape|explorer|bronco|cherokee|wrangler|highlander|equinox|outback|forester|rogue|cx-?5|model y|q5|x3|x5|macan|cayenne|suv|jeep)\b/.test(v)) detected = "suv";
      else if (/\b(civic|camry|accord|corolla|mustang|charger|challenger|model 3|model s|bmw 3|audi a4|malibu|altima|sentra|mazda3|wrx|corvette|porsche 911|sedan|coupe)\b/.test(v)) detected = "sedan";
      if (detected && detected !== state.vehicleSize) setSize(detected);
    });
    el("vehicleInfo").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); el("toStep3Btn").click(); } });

    const second = () => { show("secondVehicleFields", el("addSecondVehicleCheck").checked); sync(); refreshPromo(); };
    el("addSecondVehicleCheck").addEventListener("change", second);
    el("secondVehicleSize").addEventListener("change", second);
    el("secondPackageId").addEventListener("change", second);
  }


  /* ---------- photos ---------- */

  async function resizeImageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, 1280 / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * k);
          canvas.height = Math.round(img.height * k);
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.onerror = () => reject(new Error("could not read that image"));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error("could not read that file"));
      reader.readAsDataURL(file);
    });
  }
  function renderPhotoPreviews() {
    const wrap = el("photoPreviews");
    wrap.innerHTML = "";
    state.photos.forEach((p, idx) => {
      const div = document.createElement("div");
      div.className = "thumb";
      div.innerHTML = `<img src="${escapeHtml(p.url)}" alt="Vehicle photo ${idx + 1}" />`;
      const rm = document.createElement("button");
      rm.type = "button";
      rm.setAttribute("aria-label", `Remove photo ${idx + 1}`);
      rm.addEventListener("click", () => { state.photos.splice(idx, 1); renderPhotoPreviews(); });
      div.appendChild(rm);
      wrap.appendChild(div);
    });
    el("uploadStatus").textContent = state.photos.length ? `${state.photos.length} of 5 attached` : "";
  }
  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
    const batch = files.slice(0, Math.max(0, 5 - state.photos.length));
    if (!batch.length) { if (files.length) el("uploadStatus").textContent = "Five photos is the limit."; return; }
    el("uploadStatus").textContent = `Uploading ${batch.length} photo${batch.length === 1 ? "" : "s"}...`;
    for (const file of batch) {
      try {
        const { ok, data } = await postJson("/api/upload-photo", { data_url: await resizeImageToDataUrl(file) });
        if (!ok) throw new Error(data.error || "upload failed");
        state.photos.push({ filename: data.filename, url: data.url });
      } catch (err) {
        showAlert(`That photo didn't upload: ${err.message}`);
      }
    }
    renderPhotoPreviews();
  }
  const dropzone = el("uploadDropzone");
  dropzone.addEventListener("click", () => el("photoInput").click());
  dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("over"); });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("over"));
  dropzone.addEventListener("drop", (e) => { e.preventDefault(); dropzone.classList.remove("over"); handleFiles(e.dataTransfer.files); });
  el("photoInput").addEventListener("change", (e) => { handleFiles(e.target.files); e.target.value = ""; });

  /* ---------- contact and address ---------- */

  el("customerPhone").addEventListener("input", (e) => {
    const d = e.target.value.replace(/\D+/g, "").slice(0, 10);
    if (d.length >= 7) e.target.value = `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
    else if (d.length >= 4) e.target.value = `(${d.slice(0, 3)}) ${d.slice(3)}`;
    else e.target.value = d;
  });

  el("addressZip").addEventListener("input", () => {
    const raw = el("addressZip").value.replace(/\D+/g, "").slice(0, 5);
    if (raw.length < 5 || !state.config) { notice("zipFeedback", ""); return; }
    const town = (state.config.town_map || {})[raw];
    if ((state.config.service_zips || []).includes(raw)) {
      if (!el("addressCity").value.trim() && town) { el("addressCity").value = town.split(" / ")[0]; clearFieldError(el("addressCity")); }
      notice("zipFeedback", `${town || "That ZIP"} is in our core area. No travel fee.`, "green");
    } else {
      notice("zipFeedback", `${raw} is just outside our core area. Go ahead and book, and we'll confirm whether a small travel fee applies.`, "amber");
    }
  });

  /* ---------- promo codes ---------- */

  async function applyPromoCode(rawCode, silent = false) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) { if (!silent) notice("promoFeedback", "Enter a code first.", "amber"); return; }
    try {
      const { ok, data } = await postJson("/api/promo/validate", { code, subtotal: calcEstimate().subtotal });
      if (!ok) {
        state.promo = null;
        show("removePromoBtn", false);
        if (!silent) notice("promoFeedback", data.error || "That code isn't valid.", "red");
      } else {
        state.promo = data;
        el("promoInput").value = data.code;
        show("removePromoBtn");
        notice("promoFeedback", `${data.code} applied. $${data.discount_amount} off.`, "green");
      }
      sync();
      if (state.step === 4) renderSummary();
    } catch (err) {
      if (!silent) notice("promoFeedback", "We couldn't check that code right now. Try again in a moment.", "red");
    }
  }
  // Codes can depend on the subtotal, so re-check when the order changes
  let promoTimer = 0;
  GH.refreshPromo = refreshPromo;
  function refreshPromo() {
    if (!state.promo) return;
    clearTimeout(promoTimer);
    promoTimer = setTimeout(() => state.promo && applyPromoCode(state.promo.code, true), 250);
  }
  el("applyPromoBtn").addEventListener("click", () => applyPromoCode(el("promoInput").value));
  el("promoInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyPromoCode(el("promoInput").value); } });
  el("removePromoBtn").addEventListener("click", () => {
    state.promo = null;
    sessionStorage.removeItem("gh_pending_promo");
    el("promoInput").value = "";
    show("removePromoBtn", false);
    notice("promoFeedback", "");
    sync();
    if (state.step === 4) renderSummary();
  });

  /* ---------- review and submit ---------- */

  function renderSummary() {
    const pkg = state.config.packages[state.packageId];
    const veh = state.config.vehicle_sizes[state.vehicleSize];
    const est = calcEstimate();
    const val = (id) => el(id).value.trim();
    const rows = [
      ["When", `${longDay(state.selectedDate)}, ${slotText(state.selectedSlot.label)}`],
      ["Vehicle", `${val("vehicleInfo")} (${veh.label})`],
      ["Package", pkg.label],
    ];
    if (est.addonLabels.length) rows.push(["Add-ons", est.addonLabels.join(", ")]);
    if (est.secondOn) rows.push(["Second vehicle", `${val("secondVehicleInfo")}, ${est.secondSummary}`]);
    rows.push(["Address", `${val("addressStreet")}, ${val("addressCity")}, MI ${val("addressZip")}`]);
    rows.push(["Contact", `${val("customerName")}, ${val("customerPhone")}`]);
    if (est.discount > 0) rows.push(["Subtotal", `$${est.subtotal}`], [`${state.promo.kind === "gift_card" ? "Gift card" : "Promo"} ${state.promo.code}`, `-$${est.discount}`]);
    rows.push(["Estimated total", `$${est.total}`]);
    el("bookingSummary").innerHTML = rows.map(([k, v]) => row(k, v)).join("");

    el("depositAmountBadge").textContent = `$${est.dueToday} due today`;
    el("depositExplain").textContent = est.dueToday
      ? `Your $${est.dueToday} deposit holds the window and comes off the total. The other $${est.balance} is due after you've looked the car over.`
      : `Nothing is charged online. You pay the $${est.total} after you've looked the car over.`;
    el("confirmBookingBtn").textContent = est.dueToday ? `Pay $${est.dueToday} and reserve` : "Reserve my window";
  }

  // Only promise what will really be sent: texts when they were asked for, and either one only when the server can send it
  function sends(b) {
    const text = state.config.sms_live && b.sms_opt_in, mail = state.config.email_live;
    return { by: mail && text ? "by email and text" : text ? "by text" : mail ? "by email" : "", how: text ? "text" : "email", what: mail && text ? "a text and an email" : text ? "a text" : "an email" };
  }

  let confirmed = null;
  function renderConfirmation(b, stay) {
    confirmed = b;
    const off = b.status === "cancelled", { by, how, what } = sends(b);
    el("confirmedTitle").textContent = off ? "This booking is cancelled" : "You\u2019re booked";
    el("confirmedLead").textContent = off ? "The window is open again."
      : by ? `A confirmation is on its way ${by}. We\u2019ll ${how} you before we arrive.`
      : `Keep your reference code. You need it to move or cancel this booking. Questions? Call ${state.config.owner_phone}.`;
    // "What happens after you book" now speaks about this booking
    el("tlSent").textContent = by ? `You get ${what} with your reference code.` : "Your reference code is in your confirmation above.";
    show("tlAhead", !!by);
    el("tlWay").textContent = by ? `We ${how} when we\u2019re on the way, then pull` : "We pull";
    show("downloadIcsBtn", !off); show("viewReceiptBtn", !off); show("confirmedManageBtn", !off);
    const paidNow = b.deposit_status === "paid" ? b.deposit_amount || 0 : 0;
    el("confirmedDetails").innerHTML = [
      ["Reference code", b.reference],
      ["When", `${longDay(b.job_date)}, ${slotText(b.slot_label)}`],
      ["Vehicle", `${b.vehicle_info}, ${b.package_label}`],
      ...(b.second_vehicle_info ? [["Second vehicle", b.second_vehicle_info]] : []),
      ["Address", `${b.address_street}, ${b.address_city}, MI ${b.address_zip}`],
      ["Paid today", `$${paidNow}`],
      ["Due after your detail", `$${Math.max(0, b.estimated_total - paidNow)}`],
    ].map(([k, v]) => row(k, v)).join("");
    el("downloadIcsBtn").href = `/api/bookings/${encodeURIComponent(b.reference)}/ics`;
    el("viewReceiptBtn").href = `/receipt/${encodeURIComponent(b.reference)}`;
    el("copyRefBtn").onclick = () => copyText(el("copyRefBtn"), b.reference, "Copy reference code");
    if (!stay) return setStep(5);
    // moved or cancelled from here: the summary beside it follows
    show("summaryRail", !off);
    if (off || !state.selectedSlot) return;
    state.selectedDate = b.job_date; state.selectedSlot = { ...state.selectedSlot, id: b.slot_id, label: b.slot_label };
    sync();
  }

  async function submitBooking() {
    const btn = el("confirmBookingBtn");
    btn.disabled = true;
    btn.textContent = "Reserving...";
    showAlert("");
    const val = (id) => el(id).value.trim();
    const second = el("addSecondVehicleCheck").checked;
    try {
      const { ok, data } = await postJson("/api/bookings", {
        job_date: state.selectedDate,
        slot_id: state.selectedSlot.id,
        customer_name: val("customerName"),
        customer_phone: val("customerPhone"),
        customer_email: val("customerEmail"),
        sms_opt_in: el("smsOptIn").checked,
        address_street: val("addressStreet"),
        address_city: val("addressCity"),
        address_zip: val("addressZip"),
        vehicle_size: state.vehicleSize,
        vehicle_info: val("vehicleInfo"),
        package_id: state.packageId,
        second_vehicle_info: second ? val("secondVehicleInfo") : "",
        second_vehicle_size: el("secondVehicleSize").value,
        second_package_id: el("secondPackageId").value,
        addons: Array.from(state.addons),
        condition_notes: val("conditionNotes"),
        access_notes: val("accessNotes"),
        photos: state.photos.map((p) => p.filename),
        promo_code: state.promo ? state.promo.code : "",
        lead_source: state.leadSource,
        demo_deposit_authorized: el("demoDepositCheck").checked,
      });
      if (!ok) throw new Error(data.error || "We couldn't complete the booking. Please try again or call (248) 520-8838.");
      if (data.requires_redirect && data.checkout_url) { window.location.href = data.checkout_url; return; }
      renderConfirmation(data.booking);
    } catch (err) {
      showAlert(err.message);
      btn.disabled = false;
      renderSummary();
    }
  }

  async function checkUrlReturnStatus() {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("booking"), sessionId = params.get("session_id");
    if (ref && sessionId) {
      try {
        const { ok, data } = await postJson("/api/bookings/verify-payment", { reference: ref, session_id: sessionId });
        if (ok && data.booking) { renderConfirmation(data.booking); return; }
        showAlert("We couldn't verify your payment yet. Please call (248) 520-8838 and we'll sort it out.");
      } catch (e) {
        showAlert("We couldn't verify your payment yet. Please call (248) 520-8838 and we'll sort it out.");
      }
    }
    if (params.get("cancelled_booking")) showAlert("Checkout was cancelled and your card wasn't charged. Pick a window to try again.", "amber");
  }

  el("stepperBar").addEventListener("click", (e) => {
    const pill = e.target.closest("[data-step]");
    if (!pill || state.step === 5) return;
    const target = Number(pill.dataset.step);
    if (target < state.step || (target === 2 && state.selectedSlot)) setStep(target);
  });
  el("toggleMoreWeekends").addEventListener("click", () => { state.showAllWeekends = !state.showAllWeekends; renderWeekends(); });
  el("toStep2Btn").addEventListener("click", () => {
    if (!state.selectedDate || !state.selectedSlot) { showAlert("Pick a day and an arrival window first."); return; }
    setStep(2);
  });
  el("backToStep1Btn").addEventListener("click", () => setStep(1));
  el("backToStep2Btn").addEventListener("click", () => setStep(2));
  el("backToStep3Btn").addEventListener("click", () => setStep(3));
  el("toStep3Btn").addEventListener("click", () => {
    if (!el("vehicleInfo").value.trim()) return fieldError("vehicleInfo", "Enter the year, make and model.");
    if (el("addSecondVehicleCheck").checked && !el("secondVehicleInfo").value.trim()) return fieldError("secondVehicleInfo", "Enter the second vehicle, or untick the box above.");
    setStep(3);
  });
  el("toStep4Btn").addEventListener("click", () => {
    const need = [
      ["customerName", "Enter your name."],
      ["customerPhone", "Enter a mobile number, so we can reach you."],
      ["customerEmail", "Enter an email for your confirmation."],
      ["addressStreet", "Enter the street address."],
      ["addressZip", "Enter the ZIP code."],
      ["addressCity", "Enter the city."],
    ];
    for (const [id, msg] of need) if (!el(id).value.trim()) return fieldError(id, msg);
    if (el("customerPhone").value.replace(/\D+/g, "").length < 10) return fieldError("customerPhone", "Enter all 10 digits.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el("customerEmail").value.trim())) return fieldError("customerEmail", "That email doesn't look right.");
    setStep(4);
  });
  el("confirmBookingBtn").addEventListener("click", submitBooking);
  el("bookAnotherBtn").addEventListener("click", () => window.location.replace("/"));

  /* ---------- dialogs ---------- */

  const open = (id) => { const d = el(id); if (d.showModal) d.showModal(); else d.setAttribute("open", ""); };
  const close = (id) => { const d = el(id); if (d.close) d.close(); else d.removeAttribute("open"); };
  // whoever cancels the booking just made comes back to a page on which the button that opened the dialog is gone
  el("manageModal").addEventListener("close", () => setTimeout(() => { if (document.activeElement === document.body && el("stepConfirmed").offsetParent) focusStep(); }));
  document.querySelectorAll("dialog").forEach((d) => {
    d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) close(d.id); });
  });

  // Manage, move or cancel a booking
  let found = null, foundContact = "", foundWeekends = [];
  const openManage = () => { notice("manageAlert", ""); open("manageModal"); };
  el("openManageBtn").addEventListener("click", openManage);
  el("footerManageBtn").addEventListener("click", openManage);
  el("bookManageBtn").addEventListener("click", openManage);
  // from the confirmation, the booking just made is looked up straight away
  el("confirmedManageBtn").addEventListener("click", () => {
    el("manageRefInput").value = confirmed.reference;
    el("manageContactInput").value = confirmed.customer_email || confirmed.customer_phone || "";
    openManage();
    if (el("manageContactInput").value) el("manageLookupForm").requestSubmit();
  });

  function renderManagedBooking(b, weekends) {
    found = b;
    foundWeekends = weekends || [];
    show("manageResultBox");
    const status = { confirmed: "Confirmed", en_route: "On the way", completed: "Completed", cancelled: "Cancelled" };
    el("manageSummaryRows").innerHTML = [
      ["Reference code", b.reference],
      ["Status", status[b.status] || b.status],
      ["When", `${longDay(b.job_date)}, ${slotText(b.slot_label)}`],
      ["Vehicle", `${b.vehicle_info}, ${b.package_label}`],
      ["Estimated total", `$${b.estimated_total}`],
    ].map(([k, v]) => row(k, v)).join("");
    el("manageIcsBtn").href = `/api/bookings/${encodeURIComponent(b.reference)}/ics`;
    const canModify = b.status === "confirmed";
    show("manageActionsArea", canModify);
    if (!canModify) return;
    const days = foundWeekends.filter((w) => w.open_count > 0);
    const dateSel = el("rescheduleDateSel"), slotSel = el("rescheduleSlotSel");
    dateSel.innerHTML = days.map((d) => `<option value="${d.date}">${shortDay(d.date)} (${d.open_count} open)</option>`).join("");
    const syncSlots = () => {
      const day = days.find((d) => d.date === dateSel.value);
      slotSel.innerHTML = (day ? day.slots.filter((s) => s.available) : []).map((s) => `<option value="${s.id}">${escapeHtml(slotText(s.label))}</option>`).join("");
    };
    dateSel.onchange = syncSlots;
    syncSlots();
  }
  async function refreshAvailability() {
    state.weekends = (await (await fetch("/api/availability")).json()).weekends || [];
    if (state.step !== 5) {
      const keep = state.selectedDate, slotId = state.selectedSlot && state.selectedSlot.id;
      const still = state.weekends.find((d) => d.date === keep && d.open_count > 0);
      state.selectedDate = null;
      renderWeekends();
      if (still) selectDay(keep, slotId);
    }
    GH.dock(state.weekends);
  }
  el("manageLookupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    notice("manageAlert", "");
    foundContact = el("manageContactInput").value.trim();
    const { ok, data } = await postJson("/api/bookings/lookup", { reference: el("manageRefInput").value.trim(), contact: foundContact });
    if (!ok) { show("manageResultBox", false); notice("manageAlert", data.error || "We couldn't find that booking.", "red"); return; }
    renderManagedBooking(data.booking, data.weekends);
  });
  el("confirmRescheduleBtn").addEventListener("click", async () => {
    if (!found) return;
    const { ok, data } = await postJson("/api/bookings/reschedule", { reference: found.reference, contact: foundContact, job_date: el("rescheduleDateSel").value, slot_id: el("rescheduleSlotSel").value });
    if (!ok) { notice("manageAlert", data.error || "We couldn't move that booking.", "red"); return; }
    await refreshAvailability();
    renderManagedBooking(data.booking, state.weekends);
    notice("manageAlert", `Moved to ${longDay(data.booking.job_date)}, ${slotText(data.booking.slot_label)}. ${sends(data.booking).by ? `An updated confirmation is on its way ${sends(data.booking).by}.` : ""}`, "green");
    if (confirmed && confirmed.reference === data.booking.reference) renderConfirmation(data.booking, true);
  });
  el("cancelMyBookingBtn").addEventListener("click", async () => {
    if (!found || !confirm("Cancel this booking and release the window?")) return;
    const { ok, data } = await postJson("/api/bookings/cancel", { reference: found.reference, contact: foundContact });
    if (!ok) { notice("manageAlert", data.error || "We couldn't cancel that booking.", "red"); return; }
    await refreshAvailability();
    renderManagedBooking(data.booking, state.weekends);
    notice("manageAlert", "Your booking is cancelled and the window is open again.", "amber");
    if (confirmed && confirmed.reference === data.booking.reference) renderConfirmation(data.booking, true);
  });


  // Gift certificates
  let giftCode = "";
  const openGift = () => { notice("giftError", ""); show("giftCardForm"); show("giftIssuedView", false); if (!el("giftCardModal").open) open("giftCardModal"); };
  const syncGiftAmount = () => el("giftAmountGrid").querySelectorAll("[data-amt]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.amt === el("gcAmount").value));
  el("openGiftCardBtn").addEventListener("click", openGift);
  el("footerGiftBtn").addEventListener("click", openGift);
  el("giftAmountGrid").addEventListener("click", (e) => { const b = e.target.closest("[data-amt]"); if (b) { el("gcAmount").value = b.dataset.amt; syncGiftAmount(); } });
  el("gcAmount").addEventListener("input", syncGiftAmount);
  el("giftCardForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    notice("giftError", "");
    const { ok, data } = await postJson("/api/gift-cards", {
      amount: Number(el("gcAmount").value || 249),
      recipient_name: el("gcRecipientName").value.trim(),
      buyer_name: el("gcBuyerName").value.trim(),
      buyer_email: el("gcBuyerEmail").value.trim(),
      recipient_email: el("gcRecipientEmail").value.trim(),
      message: el("gcMessage").value.trim(),
    });
    if (!ok) { notice("giftError", data.error || "We couldn't create that certificate.", "red"); return; }
    const gc = data.gift_card;
    giftCode = gc.code;
    el("gcCertAmount").textContent = `$${gc.initial_amount}`;
    el("gcCertToFrom").textContent = `For ${gc.recipient_name}, from ${gc.buyer_name}`;
    el("gcCertMsg").textContent = gc.message || "";
    el("gcCertCode").textContent = gc.code;
    show("giftCardForm", false);
    show("giftIssuedView");
  });
  el("copyGiftCodeBtn").addEventListener("click", () => giftCode && copyText(el("copyGiftCodeBtn"), giftCode, "Copy code"));
  el("applyGiftNowBtn").addEventListener("click", () => {
    close("giftCardModal");
    if (giftCode) { el("promoInput").value = giftCode; applyPromoCode(giftCode); }
    goToBooking();
  });
  el("createAnotherGiftBtn").addEventListener("click", () => { el("giftCardForm").reset(); syncGiftAmount(); openGift(); });

  // Waitlist
  el("openWaitlistBtn").addEventListener("click", () => { notice("waitlistNotice", ""); open("waitlistModal"); });
  el("waitlistForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { ok, data } = await postJson("/api/waitlist", {
      customer_name: el("wlName").value.trim(),
      customer_phone: el("wlPhone").value.trim(),
      preferred_weekend: el("wlWeekend").value.trim() || "Next Available Weekend",
      vehicle_info: el("wlVehicle").value.trim(),
      package_id: state.packageId,
    });
    if (!ok) { notice("waitlistNotice", data.error || "We couldn't add you to the waitlist.", "red"); return; }
    notice("waitlistNotice", "You're on the list. We'll text you first if a window opens up.", "green");
    el("waitlistForm").reset();
  });

  // Harbor Club and fleet
  document.querySelectorAll("[data-open-club]").forEach((btn) => btn.addEventListener("click", () => {
    notice("clubNotice", "");
    el("clPlan").value = btn.dataset.openClub;
    el("clCount").value = btn.dataset.openClub === "commercial_fleet" ? "3" : "1";
    open("clubModal");
  }));
  el("clubForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { ok, data } = await postJson("/api/club-inquiry", {
      plan_type: el("clPlan").value,
      customer_name: el("clName").value.trim(),
      customer_phone: el("clPhone").value.trim(),
      vehicle_count: Number(el("clCount").value || 1),
      city: el("clCity").value.trim() || "Milford",
      business_name: el("clBiz").value.trim(),
      notes: el("clNotes").value.trim(),
    });
    if (!ok) { notice("clubNotice", data.error || "We couldn't send that request.", "red"); return; }
    notice("clubNotice", "Got it. Hudson will text you to set it up.", "green");
    el("clubForm").reset();
  });

  /* ---------- start ---------- */

  show("secondVehicleFields", el("addSecondVehicleCheck").checked); // browsers restore ticked boxes on reload
  buildOptions(); await GH.breath();
  wireOptions();
  renderWeekends(); await GH.breath();
  setStep(1, false); el("bookingTop").classList.remove("unset");
  if (el("addressZip").value) el("addressZip").dispatchEvent(new Event("input")); // filled in by "Book at this ZIP" before the form was here
  const pending = sessionStorage.getItem("gh_pending_promo");
  if (pending) { el("promoInput").value = pending; applyPromoCode(pending, true); }
  checkUrlReturnStatus();
  // the days came with the page. Whoever comes back through the history, or has had the page open for long, gets the present ones
  if (GH.visit === "back_forward" || performance.now() > 6e5) refreshAvailability().catch(() => {});
};
