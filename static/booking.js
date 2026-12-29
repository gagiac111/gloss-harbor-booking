(function () {
  const PACKAGE_BULLETS = {
    exterior: ["Thick snow-foam wash & hand dry", "Wheel, barrel & satin tire dressing", "Hand-applied harbor gloss wax"],
    interior: ["Deep vacuum & compressed-air blowout", "Steam clean mats, vents & console", "Matte UV leather & trim conditioning"],
    full_harbor: ["Complete Exterior Detail + Interior Refresh", "Door jambs, streak-free glass & trim", "Our #1 choice for trucks & daily drivers"],
    harbor_signature: ["Everything in Full Harbor Detail", "Clay Bar & Heavy Stain Removal included", "Long-lasting mirror paint sealant"],
  };

  const state = {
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
    matcherGoal: "full",
  };

  const el = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatNiceDate(iso) {
    const parts = String(iso || "").split("-");
    if (parts.length !== 3) return iso;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
  }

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

  function showAlert(msg, kind = "red") {
    const box = el("globalAlert");
    if (!msg) {
      box.className = "notice notice-red hidden";
      box.textContent = "";
      return;
    }
    box.className = `notice notice-${kind}`;
    box.textContent = msg;
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function calcEstimate() {
    const pkg = state.config.packages[state.packageId];
    const veh = state.config.vehicle_sizes[state.vehicleSize];
    const included = new Set(pkg.includes_addons || []);
    let subtotal = pkg.base_price + veh.surcharge;
    const addonLabels = [];

    state.addons.forEach((aid) => {
      const a = state.config.addons[aid];
      if (!a) return;
      if (included.has(aid)) {
        addonLabels.push(`${a.label} (Incl.)`);
      } else {
        subtotal += a.price;
        addonLabels.push(`${a.label} (+$${a.price})`);
      }
    });

    let secondPrice = 0;
    let bundleDiscount = 0;
    let secondSummary = "";
    const secondOn = el("addSecondVehicleCheck") && el("addSecondVehicleCheck").checked;
    if (secondOn) {
      const sSize = el("secondVehicleSize") ? el("secondVehicleSize").value : "suv";
      const sPkgId = el("secondPackageId") ? el("secondPackageId").value : "full_harbor";
      const sPkg = state.config.packages[sPkgId];
      const sVeh = state.config.vehicle_sizes[sSize];
      if (sPkg && sVeh) {
        secondPrice = sPkg.base_price + sVeh.surcharge;
        bundleDiscount = 25;
        subtotal = Math.max(0, subtotal + secondPrice - bundleDiscount);
        secondSummary = `${sPkg.label} (+$${secondPrice - bundleDiscount} net)`;
      }
    }

    let discount = 0;
    if (state.promo && state.promo.valid) {
      discount = Math.min(subtotal, Number(state.promo.discount_amount || 0));
    }
    const total = Math.max(0, subtotal - discount);
    return { subtotal, discount, total, addonLabels, secondOn, secondPrice, bundleDiscount, secondSummary };
  }

  function updateSidebar() {
    if (!state.config) return;
    const pkg = state.config.packages[state.packageId];
    const veh = state.config.vehicle_sizes[state.vehicleSize];
    const est = calcEstimate();
    const depEnabled = state.config.deposit_enabled && state.config.deposit_amount > 0;
    const depAmt = depEnabled ? state.config.deposit_amount : 0;
    const balance = Math.max(0, est.total - depAmt);

    el("railDate").textContent = state.selectedDayObj
      ? `${state.selectedDayObj.day_name}, ${state.selectedDayObj.short_date}`
      : "Select a date";
    el("railSlot").textContent = state.selectedSlot ? state.selectedSlot.label : "Choose window";
    el("railSize").textContent = veh.surcharge > 0 ? `${veh.label} (+$${veh.surcharge})` : veh.label;
    el("railPkg").textContent = `${pkg.label} ($${pkg.base_price})`;
    el("railAddons").textContent = est.addonLabels.length ? est.addonLabels.join(", ") : "None";
    if (el("railSecondRow")) {
      el("railSecondRow").classList.toggle("hidden", !est.secondOn);
      if (est.secondOn) el("railSecondVal").textContent = est.secondSummary;
    }
    el("railTotal").textContent = `$${est.total}`;

    const promoRow = el("railPromoRow");
    if (promoRow) {
      const hasPromo = est.discount > 0 && state.promo;
      promoRow.classList.toggle("hidden", !hasPromo);
      if (hasPromo) {
        const lbl = state.promo.kind === "gift_card" ? "Gift Card" : "Promo";
        el("railPromoLabel").textContent = `${lbl} (${state.promo.code})`;
        el("railPromoVal").textContent = `-$${est.discount}`;
      }
    }

    el("railDepositRow").classList.toggle("hidden", depAmt === 0);
    el("railBalanceRow").classList.toggle("hidden", depAmt === 0);
    el("railDeposit").textContent = `-$${depAmt}`;
    el("railBalance").textContent = `$${balance}`;
    if (el("mobWizSlot") && el("mobWizTotal")) {
      el("mobWizSlot").textContent = state.selectedDayObj && state.selectedSlot
        ? `${state.selectedDayObj.day_name.slice(0, 3)}, ${state.selectedDayObj.short_date} · ${state.selectedSlot.label}`
        : `${pkg.label}`;
      el("mobWizTotal").textContent = `$${est.total}`;
    }
    syncShowcasePricing();
    updateMatcherPreview();
  }

  function syncShowcasePricing() {
    if (!state.config) return;
    const veh = state.config.vehicle_sizes[state.vehicleSize];
    const pkgObj = state.config.packages[state.packageId];
    const est = calcEstimate();

    document.querySelectorAll("#showcaseSizeSwitcher .size-switch-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.size === state.vehicleSize);
    });
    document.querySelectorAll("[data-pkg-price]").forEach((node) => {
      const pid = node.dataset.pkgPrice;
      const pkg = state.config.packages[pid];
      if (!pkg) return;
      const total = pkg.base_price + veh.surcharge;
      node.textContent = `$${total}`;
    });

    // Render interactive showcase add-on pills synced with Step 2
    const pillWrap = el("showcaseAddonPills");
    if (pillWrap) {
      const included = new Set(pkgObj.includes_addons || []);
      pillWrap.innerHTML = "";
      Object.entries(state.config.addons).forEach(([aid, a]) => {
        const isInc = included.has(aid);
        const isSel = isInc || state.addons.has(aid);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "addon-pill-btn" + (isSel ? " active" : "");
        b.innerHTML = `<span>${escapeHtml(a.label)}</span><span class="addon-pill-price">${isInc ? "Included" : `+$${a.price}`}</span>`;
        b.addEventListener("click", () => {
          if (isInc) return;
          if (state.addons.has(aid)) state.addons.delete(aid);
          else state.addons.add(aid);
          renderOptions();
        });
        pillWrap.appendChild(b);
      });
    }

    // Update mobile quick-book bar
    const mName = el("mobPkgName");
    const mPrice = el("mobPkgPrice");
    if (mName && mPrice) {
      mName.textContent = pkgObj.label;
      mPrice.textContent = `Est. $${est.total} • ${veh.label}`;
    }
  }

  function setStep(num) {
    state.step = num;
    showAlert("");
    ["step1", "step2", "step3", "step4", "stepConfirmed"].forEach((id) => el(id).classList.add("hidden"));
    el(num === 5 ? "stepConfirmed" : `step${num}`).classList.remove("hidden");

    document.querySelectorAll("#stepperBar .step-pill").forEach((pill) => {
      const s = Number(pill.dataset.step);
      pill.classList.remove("active", "done");
      if (num === 5 || s < num) pill.classList.add("done");
      else if (s === num) pill.classList.add("active");
    });

    if (num === 4) renderSummary();
    updateSidebar();
    el("bookingTop").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadInitialData() {
    const [cfgRes, availRes] = await Promise.all([fetch("/api/config"), fetch("/api/availability")]);
    state.config = await cfgRes.json();
    const availData = await availRes.json();
    state.weekends = availData.weekends || [];

    el("brandName").textContent = state.config.business_name;
    el("footerBrand").textContent = state.config.business_name;
    const phoneSpan = el("headerPhone").querySelector("span");
    if (phoneSpan) phoneSpan.textContent = state.config.owner_phone;
    el("headerPhone").href = "tel:+1" + state.config.owner_phone.replace(/\D+/g, "").slice(-10);

    renderWeekends();
    updateLiveSlotBanner();
    renderOptions();
    updateSidebar();
    const pendingPromo = sessionStorage.getItem("gh_pending_promo");
    if (pendingPromo) {
      el("promoInput").value = pendingPromo;
      applyPromoCode(pendingPromo, true);
    }
    checkUrlReturnStatus();
  }

  function updateLiveSlotBanner() {
    const banner = el("liveSlotBanner");
    const txt = el("liveSlotText");
    if (!banner || !txt) return;
    const nextOpen = (state.weekends || []).find((d) => d.open_count > 0);
    if (!nextOpen) {
      banner.classList.add("hidden");
      return;
    }
    const spotsWord = nextOpen.open_count === 1 ? "Only 1 Window Left" : `${nextOpen.open_count} of ${nextOpen.total_slots} Windows Open`;
    txt.textContent = `Next Open Slot: ${nextOpen.day_name}, ${nextOpen.short_date} · ${spotsWord}`;
    banner.classList.remove("hidden");
  }

  const MATCHER_RULES = {
    full: {
      pkg: "full_harbor",
      addons: [],
      note: "Complete inside-and-out transformation — our #1 choice for Milford daily drivers.",
    },
    salt: {
      pkg: "harbor_signature",
      addons: [],
      note: "Includes Clay Bar + Heavy Winter Salt & Stain Extraction free (saves $95) plus mirror sealant.",
    },
    cabin: {
      pkg: "interior",
      addons: ["pet_hair"],
      note: "Deep vacuum, steam sanitation, matte UV leather care + pet hair extraction.",
    },
    gloss: {
      pkg: "exterior",
      addons: ["clay_bar"],
      note: "Thick snow-foam wash, wheel & tire deep clean, clay bar decon & harbor gloss wax.",
    },
  };

  function updateMatcherPreview() {
    if (!state.config || !el("matcherRecTitle")) return;
    const rule = MATCHER_RULES[state.matcherGoal] || MATCHER_RULES.full;
    const pkg = state.config.packages[rule.pkg];
    const veh = state.config.vehicle_sizes[state.vehicleSize];
    let est = pkg.base_price + veh.surcharge;
    const addonNames = [];
    rule.addons.forEach((aid) => {
      const a = state.config.addons[aid];
      if (a) { est += a.price; addonNames.push(a.label); }
    });
    const extraTxt = addonNames.length ? ` + ${addonNames.join(", ")}` : "";
    el("matcherRecTitle").textContent = `${pkg.label}${extraTxt} — $${est} est. (${veh.label})`;
    el("matcherRecNote").textContent = rule.note;
  }

  async function applyPromoCode(rawCode, silent = false) {
    const code = String(rawCode || "").trim().toUpperCase();
    const fb = el("promoFeedback");
    if (!code) {
      if (!silent && fb) {
        fb.className = "notice notice-amber";
        fb.textContent = "Enter a promo or referral code (for example, WELCOME15 or IG15).";
      }
      return;
    }
    const est = calcEstimate();
    try {
      const res = await fetch("/api/promo/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, subtotal: est.subtotal }),
      });
      const data = await res.json();
      if (!res.ok) {
        state.promo = null;
        if (el("removePromoBtn")) el("removePromoBtn").classList.add("hidden");
        if (!silent && fb) {
          fb.className = "notice notice-red";
          fb.textContent = data.error || "Invalid promo code.";
        }
        updateSidebar();
        if (state.step === 4) renderSummary();
        return;
      }
      state.promo = data;
      if (el("promoInput")) el("promoInput").value = data.code;
      if (el("removePromoBtn")) el("removePromoBtn").classList.remove("hidden");
      if (fb) {
        fb.className = "notice notice-green";
        fb.textContent = `Applied ${data.code}: -$${data.discount_amount} (${data.description})`;
      }
      updateSidebar();
      if (state.step === 4) renderSummary();
    } catch (err) {
      if (!silent && fb) {
        fb.className = "notice notice-red";
        fb.textContent = "Could not verify promo code right now.";
      }
    }
  }

  function groupIntoWeekendPairs(days) {
    const pairs = [];
    let current = null;
    days.forEach((d) => {
      // Pair consecutive Saturday + Sunday together
      if (d.day_name === "Saturday") {
        current = { label: "", days: [d] };
        pairs.push(current);
      } else if (current && current.days.length === 1 && current.days[0].day_name === "Saturday") {
        current.days.push(d);
        current = null;
      } else {
        pairs.push({ label: "", days: [d] });
      }
    });
    pairs.forEach((p, idx) => {
      const first = p.days[0].short_date;
      const last = p.days[p.days.length - 1].short_date;
      p.label = idx === 0
        ? `Next Weekend · ${first}${p.days.length > 1 ? " – " + last : ""}`
        : `${first}${p.days.length > 1 ? " – " + last : ""}`;
    });
    return pairs;
  }

  function renderWeekends() {
    const wrap = el("weekendPairs");
    wrap.innerHTML = "";
    const activeDays = state.weekends.filter((d) => d.open_count > 0 || d.slots.some((s) => s.state === "booked"));
    const sourceDays = activeDays.length ? activeDays : state.weekends;
    const pairs = groupIntoWeekendPairs(sourceDays);

    const visiblePairs = state.showAllWeekends ? pairs : pairs.slice(0, 4);
    const toggleBtn = el("toggleMoreWeekends");
    if (pairs.length > 4) {
      toggleBtn.classList.remove("hidden");
      toggleBtn.textContent = state.showAllWeekends ? "Show Fewer Weekends" : `Show ${pairs.length - 4} More Weekends`;
    } else {
      toggleBtn.classList.add("hidden");
    }

    let firstOpen = null;
    visiblePairs.forEach((pair) => {
      const box = document.createElement("div");
      box.className = "weekend-pair-box";
      box.innerHTML = `<div class="pair-label">${escapeHtml(pair.label)}</div><div class="pair-days"></div>`;
      const row = box.querySelector(".pair-days");

      pair.days.forEach((day) => {
        const btn = document.createElement("button");
        btn.type = "button";
        const disabled = day.open_count === 0;
        btn.className = "day-card" + (disabled ? " disabled" : "") + (state.selectedDate === day.date ? " selected" : "");
        btn.disabled = disabled;
        btn.dataset.date = day.date;
        btn.innerHTML = `
          <div class="day-name">${escapeHtml(day.day_name.slice(0, 3))}</div>
          <div class="day-date">${escapeHtml(day.short_date)}</div>
          <div class="day-open">${disabled ? "Full" : `${day.open_count} open`}</div>
        `;
        if (!disabled) {
          if (!firstOpen) firstOpen = day.date;
          btn.addEventListener("click", () => selectDay(day.date));
        }
        row.appendChild(btn);
      });
      wrap.appendChild(box);
    });

    if (!state.selectedDate && firstOpen) selectDay(firstOpen);
  }

  function selectDay(dateStr) {
    state.selectedDate = dateStr;
    state.selectedDayObj = state.weekends.find((d) => d.date === dateStr) || null;
    state.selectedSlot = null;
    el("toStep2Btn").disabled = true;

    document.querySelectorAll("#weekendPairs .day-card").forEach((c) => {
      c.classList.toggle("selected", c.dataset.date === dateStr);
    });

    if (!state.selectedDayObj) return;
    el("slotPickerWrap").classList.remove("hidden");
    el("selectedDayLabel").textContent = `${state.selectedDayObj.day_name}, ${state.selectedDayObj.display_date}`;

    const slotsGrid = el("slotsGrid");
    slotsGrid.innerHTML = "";
    let firstAvailBtn = null;
    let firstAvailSlot = null;
    state.selectedDayObj.slots.forEach((slot) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "slot-btn";
      b.disabled = !slot.available;
      const statusHtml = slot.available
        ? `<span class="status-dot">Available</span>`
        : `<span class="status-dot booked">${slot.state === "booked" ? "Booked" : "Unavailable"}</span>`;
      b.innerHTML = `
        <span class="slot-time-wrap">
          <span>${escapeHtml(slot.label)}</span>
          <span class="slot-sub">3-Hr Window</span>
        </span>
        ${statusHtml}
      `;
      if (slot.available) {
        if (!firstAvailSlot) {
          firstAvailSlot = slot;
          firstAvailBtn = b;
        }
        b.addEventListener("click", () => {
          const alreadySelected = state.selectedSlot && state.selectedSlot.id === slot.id;
          state.selectedSlot = slot;
          slotsGrid.querySelectorAll(".slot-btn").forEach((x) => x.classList.remove("selected"));
          b.classList.add("selected");
          el("toStep2Btn").disabled = false;
          el("toStep2Btn").textContent = `Continue (${state.selectedDayObj.day_name.slice(0, 3)} · ${slot.label}) →`;
          updateSidebar();
          if (alreadySelected) setStep(2);
        });
      }
      slotsGrid.appendChild(b);
    });
    // Auto-select earliest open arrival window for effortless 1-click booking
    if (firstAvailSlot && firstAvailBtn) {
      state.selectedSlot = firstAvailSlot;
      firstAvailBtn.classList.add("selected");
      el("toStep2Btn").disabled = false;
      el("toStep2Btn").textContent = `Continue (${state.selectedDayObj.day_name.slice(0, 3)} · ${firstAvailSlot.label}) →`;
    }
    updateSidebar();
  }

  function checkSvg(active) {
    return active
      ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#b8ddeb" stroke-width="2.6"><circle cx="12" cy="12" r="10" fill="rgba(58,143,183,0.38)"/><path d="M8 12.5l2.5 2.5L16 9.5"/></svg>`
      : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(184,221,235,0.24)" stroke-width="1.8"><circle cx="12" cy="12" r="10"/></svg>`;
  }

  function renderOptions() {
    const sizeGrid = el("sizeGrid");
    sizeGrid.innerHTML = "";
    Object.entries(state.config.vehicle_sizes).forEach(([key, v]) => {
      const active = state.vehicleSize === key;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "option-card" + (active ? " selected" : "");
      card.innerHTML = `
        <div class="option-head">
          <div class="option-title">${escapeHtml(v.label)}</div>
          ${checkSvg(active)}
        </div>
        <div class="option-price">${v.surcharge === 0 ? "Standard Rate" : `+$${v.surcharge}`}</div>
        <div class="option-desc">${escapeHtml(v.desc)}</div>
      `;
      card.addEventListener("click", () => { state.vehicleSize = key; renderOptions(); });
      sizeGrid.appendChild(card);
    });

    const pkgGrid = el("packageGrid");
    pkgGrid.innerHTML = "";
    const curVeh = state.config.vehicle_sizes[state.vehicleSize] || { surcharge: 0, label: "" };
    Object.entries(state.config.packages).forEach(([key, p]) => {
      const active = state.packageId === key;
      const ribbon = key === "full_harbor"
        ? `<span class="tag-ribbon">Most Popular &bull; Save $29</span>`
        : key === "harbor_signature"
        ? `<span class="tag-ribbon signature">Flagship &bull; $95 Add-Ons Incl.</span>`
        : "";
      const bullets = (PACKAGE_BULLETS[key] || []).map((b) => `<li>${escapeHtml(b)}</li>`).join("");
      const adjPrice = p.base_price + curVeh.surcharge;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "option-card" + (active ? " selected" : "");
      card.innerHTML = `
        ${ribbon}
        <div class="option-head">
          <div class="option-title">${escapeHtml(p.label)}</div>
          ${checkSvg(active)}
        </div>
        <div class="option-price">$${adjPrice} <span style="font-size:12px; font-weight:500; color:var(--muted);">for ${escapeHtml(curVeh.label)}</span></div>
        <ul class="pkg-bullets">${bullets}</ul>
      `;
      card.addEventListener("click", () => { state.packageId = key; renderOptions(); });
      pkgGrid.appendChild(card);
    });

    const included = new Set(state.config.packages[state.packageId].includes_addons || []);
    const addonGrid = el("addonGrid");
    addonGrid.innerHTML = "";
    Object.entries(state.config.addons).forEach(([key, a]) => {
      const isIncluded = included.has(key);
      const isSelected = isIncluded || state.addons.has(key);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "option-card" + (isSelected ? " selected" : "");
      card.innerHTML = `
        <div class="option-head">
          <div class="option-title">${escapeHtml(a.label)}</div>
          ${checkSvg(isSelected)}
        </div>
        <div class="option-price">${isIncluded ? '<span style="color:#34d399;">Included Free</span>' : `+$${a.price}`}</div>
        <div class="option-desc">${escapeHtml(a.desc)}</div>
      `;
      card.addEventListener("click", () => {
        if (isIncluded) return;
        if (state.addons.has(key)) state.addons.delete(key);
        else state.addons.add(key);
        renderOptions();
      });
      addonGrid.appendChild(card);
    });

    updateSidebar();
  }

  async function resizeImageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1280;
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.onerror = () => reject(new Error("Could not read image"));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error("File read failed"));
      reader.readAsDataURL(file);
    });
  }

  function renderPhotoPreviews() {
    const wrap = el("photoPreviews");
    wrap.innerHTML = "";
    state.photos.forEach((p, idx) => {
      const div = document.createElement("div");
      div.className = "photo-thumb";
      div.innerHTML = `<img src="${escapeHtml(p.url)}" alt="Vehicle photo" />`;
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "photo-remove";
      rm.textContent = "×";
      rm.addEventListener("click", () => { state.photos.splice(idx, 1); renderPhotoPreviews(); });
      div.appendChild(rm);
      wrap.appendChild(div);
    });
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
    const remaining = 5 - state.photos.length;
    if (remaining <= 0) { el("uploadStatus").textContent = "Maximum 5 photos attached."; return; }
    const batch = files.slice(0, remaining);
    if (!batch.length) return;
    el("uploadStatus").textContent = `Optimizing & uploading ${batch.length} photo(s)...`;
    for (const file of batch) {
      try {
        const dataUrl = await resizeImageToDataUrl(file);
        const res = await fetch("/api/upload-photo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data_url: dataUrl }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Upload failed");
        state.photos.push({ filename: data.filename, url: data.url });
      } catch (err) {
        showAlert("Photo upload error: " + err.message);
      }
    }
    el("uploadStatus").textContent = `${state.photos.length} of 5 photo(s) attached.`;
    renderPhotoPreviews();
  }

  const dropzone = el("uploadDropzone");
  dropzone.addEventListener("click", () => el("photoInput").click());
  dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("drag-over"); });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("drag-over");
    handleFiles(e.dataTransfer.files);
  });
  el("photoInput").addEventListener("change", (e) => { handleFiles(e.target.files); e.target.value = ""; });

  el("customerPhone").addEventListener("input", (e) => {
    const d = e.target.value.replace(/\D+/g, "").slice(0, 10);
    if (d.length >= 7) e.target.value = `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
    else if (d.length >= 4) e.target.value = `(${d.slice(0, 3)}) ${d.slice(3)}`;
    else e.target.value = d;
  });

  el("addressZip").addEventListener("input", () => {
    const raw = el("addressZip").value.replace(/\D+/g, "").slice(0, 5);
    const fb = el("zipFeedback");
    if (raw.length < 5) { fb.classList.add("hidden"); return; }
    const zips = state.config.service_zips || [];
    const townMap = state.config.town_map || {};
    fb.classList.remove("hidden", "notice-green", "notice-amber");
    if (zips.includes(raw)) {
      const town = townMap[raw] || "our Milford service area";
      if (!el("addressCity").value.trim() && townMap[raw]) el("addressCity").value = townMap[raw].split(" / ")[0];
      fb.classList.add("notice-green");
      fb.textContent = `Confirmed: ${town} (${raw}) is inside our core mobile detailing zone — $0 travel fee.`;
    } else {
      fb.classList.add("notice-amber");
      fb.textContent = `ZIP ${raw} is just outside our core Milford service zone — go ahead and book, and we will confirm if a small travel fee applies.`;
    }
  });

  function renderSummary() {
    const pkg = state.config.packages[state.packageId];
    const veh = state.config.vehicle_sizes[state.vehicleSize];
    const est = calcEstimate();
    const depEnabled = state.config.deposit_enabled && state.config.deposit_amount > 0;
    const depAmt = depEnabled ? state.config.deposit_amount : 0;
    const remaining = Math.max(0, est.total - depAmt);

    el("bookingSummary").innerHTML = `
      <div class="summary-row"><span>Weekend Date</span><strong>${escapeHtml(state.selectedDayObj.day_name)}, ${escapeHtml(state.selectedDayObj.display_date)}</strong></div>
      <div class="summary-row"><span>Arrival Window</span><strong>${escapeHtml(state.selectedSlot.label)}</strong></div>
      <div class="summary-row"><span>Vehicle</span><strong>${escapeHtml(el("vehicleInfo").value.trim())} (${escapeHtml(veh.label)})</strong></div>
      <div class="summary-row"><span>Package</span><strong>${escapeHtml(pkg.label)}</strong></div>
      <div class="summary-row"><span>Add-Ons</span><strong>${escapeHtml(est.addonLabels.length ? est.addonLabels.join(", ") : "None")}</strong></div>
      ${est.secondOn ? `
        <div class="summary-row"><span>2nd Driveway Vehicle</span><strong>${escapeHtml(el("secondVehicleInfo").value.trim())} &mdash; ${escapeHtml(state.config.packages[el("secondPackageId").value].label)}</strong></div>
        <div class="summary-row"><span>2-Vehicle Driveway Bundle</span><strong style="color:var(--green);">-$25</strong></div>
      ` : ""}
      <div class="summary-row"><span>Driveway Address</span><strong>${escapeHtml(el("addressStreet").value.trim())}, ${escapeHtml(el("addressCity").value.trim())}, MI ${escapeHtml(el("addressZip").value.trim())}</strong></div>
      <div class="summary-row"><span>Customer</span><strong>${escapeHtml(el("customerName").value.trim())} &bull; ${escapeHtml(el("customerPhone").value.trim())}</strong></div>
      ${est.discount > 0 && state.promo ? `
        <div class="summary-row"><span>Subtotal</span><strong>$${est.subtotal}</strong></div>
        <div class="summary-row"><span>Promo Credit (${escapeHtml(state.promo.code)})</span><strong style="color:var(--green);">-$${est.discount}</strong></div>
      ` : ""}
      <div class="summary-row"><span>Estimated Total</span><strong>$${est.total}</strong></div>
      ${depAmt > 0 ? `
        <div class="summary-row"><span>Slot Deposit Credited Today</span><strong style="color:var(--green);">-$${depAmt}</strong></div>
        <div class="summary-row"><span>Est. Balance Due Upon Completion</span><strong style="color:var(--ice); font-size:17px;">$${remaining}</strong></div>
      ` : ""}
    `;

    if (!depEnabled) {
      el("depositBox").classList.add("hidden");
      el("confirmBookingBtn").textContent = "Confirm Weekend Detail ($0 Due Now) →";
    } else {
      el("depositBox").classList.remove("hidden");
      el("depositAmountBadge").textContent = state.config.stripe_live ? `$${depAmt} Due Today` : "$0 Due Online";
      el("depositExplain").innerHTML = state.config.stripe_live
        ? `Your <strong>$${depAmt} deposit</strong> locks your exclusive weekend window and is <strong>100% credited toward your $${est.total} total</strong> (leaving ~$${remaining} due only after walk-around inspection).`
        : `Reserve your exclusive weekend arrival window right now with <strong>$0 charged online</strong>. Pay your <strong>$${est.total}</strong> total only after inspecting your finished vehicle.`;
      if (state.config.stripe_live) {
        el("demoDepositWrap").classList.add("hidden");
        el("confirmBookingBtn").textContent = `Pay $${depAmt} Deposit & Reserve Slot →`;
      } else {
        el("demoDepositWrap").classList.remove("hidden");
        el("confirmBookingBtn").textContent = `Reserve My Weekend Slot ($0 Charged Online) →`;
      }
    }
  }

  function renderConfirmation(b) {
    const depText = b.deposit_amount > 0 && b.deposit_status === "paid"
      ? `$${b.deposit_amount} (Paid via Stripe)`
      : "$0 Charged Online (Pay on completion)";
    const paidNow = b.deposit_status === "paid" ? (b.deposit_amount || 0) : 0;
    const rem = Math.max(0, b.estimated_total - paidNow);

    el("confirmedDetails").innerHTML = `
      <div class="summary-row"><span>Booking Reference</span><strong style="color:var(--ice);">${escapeHtml(b.reference)}</strong></div>
      <div class="summary-row"><span>Weekend Day</span><strong>${escapeHtml(b.day_name)}, ${escapeHtml(formatNiceDate(b.job_date))}</strong></div>
      <div class="summary-row"><span>Arrival Window</span><strong>${escapeHtml(b.slot_label)}</strong></div>
      <div class="summary-row"><span>Vehicle &amp; Package</span><strong>${escapeHtml(b.vehicle_info)} &mdash; ${escapeHtml(b.package_label)}</strong></div>
      <div class="summary-row"><span>Driveway Address</span><strong>${escapeHtml(b.address_street)}, ${escapeHtml(b.address_city)}, MI ${escapeHtml(b.address_zip)}</strong></div>
      <div class="summary-row"><span>Deposit Paid</span><strong>${escapeHtml(depText)}</strong></div>
      <div class="summary-row"><span>Est. Balance Due On Completion</span><strong style="color:var(--ice); font-size:16px;">$${rem}</strong></div>
    `;
    el("downloadIcsBtn").href = `/api/bookings/${encodeURIComponent(b.reference)}/ics`;
    if (el("viewReceiptBtn")) el("viewReceiptBtn").href = `/receipt/${encodeURIComponent(b.reference)}`;
    const copyBtn = el("copyRefBtn");
    if (copyBtn) {
      copyBtn.onclick = () => {
        navigator.clipboard.writeText(b.reference);
        copyBtn.textContent = `Copied ${b.reference}`;
        setTimeout(() => (copyBtn.textContent = "Copy Reference Code"), 2500);
      };
    }
    setStep(5);
  }

  async function submitBooking() {
    const depEnabled = state.config.deposit_enabled && state.config.deposit_amount > 0;
    if (depEnabled && !state.config.stripe_live && !el("demoDepositCheck").checked) {
      showAlert("Please check the deposit authorization box to reserve your slot.");
      return;
    }

    const btn = el("confirmBookingBtn");
    btn.disabled = true;
    btn.textContent = "Reserving your weekend slot...";
    showAlert("");

    const payload = {
      job_date: state.selectedDate,
      slot_id: state.selectedSlot.id,
      customer_name: el("customerName").value.trim(),
      customer_phone: el("customerPhone").value.trim(),
      customer_email: el("customerEmail").value.trim(),
      sms_opt_in: el("smsOptIn").checked,
      address_street: el("addressStreet").value.trim(),
      address_city: el("addressCity").value.trim(),
      address_zip: el("addressZip").value.trim(),
      vehicle_size: state.vehicleSize,
      vehicle_info: el("vehicleInfo").value.trim(),
      package_id: state.packageId,
      second_vehicle_info: el("addSecondVehicleCheck") && el("addSecondVehicleCheck").checked ? el("secondVehicleInfo").value.trim() : "",
      second_vehicle_size: el("secondVehicleSize") ? el("secondVehicleSize").value : "",
      second_package_id: el("secondPackageId") ? el("secondPackageId").value : "",
      addons: Array.from(state.addons),
      condition_notes: el("conditionNotes").value.trim(),
      access_notes: el("accessNotes").value.trim(),
      photos: state.photos.map((p) => p.filename),
      promo_code: state.promo ? state.promo.code : "",
      lead_source: state.leadSource,
      demo_deposit_authorized: el("demoDepositCheck").checked,
    };

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not complete booking");
      if (data.requires_redirect && data.checkout_url) {
        window.location.href = data.checkout_url;
        return;
      }
      renderConfirmation(data.booking);
    } catch (err) {
      showAlert(err.message);
      btn.disabled = false;
      renderSummary();
    }
  }

  async function checkUrlReturnStatus() {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("booking");
    const sessionId = params.get("session_id");
    if (ref && sessionId) {
      try {
        const res = await fetch("/api/bookings/verify-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reference: ref, session_id: sessionId }),
        });
        const data = await res.json();
        if (res.ok && data.booking) { renderConfirmation(data.booking); return; }
      } catch (e) {
        showAlert("Could not verify Stripe payment. Please call (248) 520-8838.");
      }
    }
    if (params.get("cancelled_booking")) {
      showAlert("Deposit checkout was cancelled. Your card was not charged — pick a slot below to try again.");
    }
  }

  el("toggleMoreWeekends").addEventListener("click", () => {
    state.showAllWeekends = !state.showAllWeekends;
    renderWeekends();
  });

  // Clickable stepper bar to jump smoothly between completed/earlier steps
  if (el("stepperBar")) {
    el("stepperBar").addEventListener("click", (e) => {
      const pill = e.target.closest("[data-step]");
      if (!pill || state.step === 5) return;
      const target = Number(pill.dataset.step);
      if (target < state.step) {
        setStep(target);
      } else if (target === 2 && state.selectedDate && state.selectedSlot) {
        setStep(2);
      }
    });
  }

  // Allow showcase package cards to pre-select package & jump straight to booking
  const showcaseGrid = el("showcasePkgGrid");
  if (showcaseGrid) {
    showcaseGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pick-pkg]");
      if (!btn || !state.config) return;
      state.packageId = btn.dataset.pickPkg;
      btn.blur();
      renderOptions();
      const pkgName = state.config.packages[state.packageId]?.label || "Package";
      showAlert(`${pkgName} selected! Your earliest open slot is ready below — pick a different time or click Continue.`, "green");
      el("bookingTop").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // Auto-detect vehicle size from typed Year/Make/Model + Enter advances smoothly
  if (el("vehicleInfo")) {
    let manualSizePicked = false;
    el("sizeGrid").addEventListener("click", () => { manualSizePicked = true; });
    el("vehicleInfo").addEventListener("input", (e) => {
      if (manualSizePicked || !state.config) return;
      const v = e.target.value.toLowerCase();
      let detected = null;
      if (/\b(f-?150|f-?250|f-?350|sierra|silverado|ram|tundra|raptor|tahoe|suburban|yukon|escalade|expedition|sequoia|durango|traverse|telluride|palisade|pilot|atlas|truck)\b/.test(v)) detected = "truck";
      else if (/\b(rav4|cr-?v|crosstrek|escape|explorer|bronco|cherokee|wrangler|highlander|equinox|outback|forester|rogue|cx-?5|model y|q5|x3|x5|macan|cayenne|suv|jeep)\b/.test(v)) detected = "suv";
      else if (/\b(civic|camry|accord|corolla|mustang|charger|challenger|model 3|model s|bmw 3|audi a4|malibu|altima|sentra|mazda3|wrx|corvette|porsche 911|sedan|coupe)\b/.test(v)) detected = "sedan";
      if (detected && detected !== state.vehicleSize) {
        state.vehicleSize = detected;
        renderOptions();
      }
    });
    el("vehicleInfo").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); el("toStep3Btn").click(); }
    });
  }

  el("toStep2Btn").addEventListener("click", () => {
    if (!state.selectedDate || !state.selectedSlot) {
      showAlert("Please select a Saturday or Sunday and an arrival window first.");
      return;
    }
    setStep(2);
  });
  el("backToStep1Btn").addEventListener("click", () => setStep(1));
  el("toStep3Btn").addEventListener("click", () => {
    if (!el("vehicleInfo").value.trim()) {
      showAlert("Please enter your vehicle year, make, and model (e.g., 2024 GMC Sierra 1500).");
      el("vehicleInfo").focus();
      return;
    }
    if (el("addSecondVehicleCheck") && el("addSecondVehicleCheck").checked && !el("secondVehicleInfo").value.trim()) {
      showAlert("Please enter your 2nd vehicle year, make, and model (or uncheck the 2nd vehicle bundle).");
      el("secondVehicleInfo").focus();
      return;
    }
    setStep(3);
  });
  el("backToStep2Btn").addEventListener("click", () => setStep(2));
  el("toStep4Btn").addEventListener("click", () => {
    const req = [
      ["customerName", "your full name"],
      ["customerPhone", "your mobile phone number"],
      ["customerEmail", "your email address"],
      ["addressStreet", "your street address"],
      ["addressZip", "your ZIP code"],
      ["addressCity", "your city"],
    ];
    for (const [id, label] of req) {
      if (!el(id).value.trim()) { showAlert(`Please enter ${label}.`); el(id).focus(); return; }
    }
    const phoneDigits = el("customerPhone").value.replace(/\D+/g, "");
    if (phoneDigits.length < 10) {
      showAlert("Please enter a valid 10-digit mobile phone number for arrival texts.");
      el("customerPhone").focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el("customerEmail").value.trim())) {
      showAlert("Please enter a valid email address for your confirmation receipt.");
      el("customerEmail").focus();
      return;
    }
    setStep(4);
  });
  el("backToStep3Btn").addEventListener("click", () => setStep(3));
  el("confirmBookingBtn").addEventListener("click", submitBooking);
  el("bookAnotherBtn").addEventListener("click", () => window.location.replace("/"));

  // Interactive Package Matcher Quiz
  if (el("toggleMatcherBtn") && el("matcherPanel")) {
    el("toggleMatcherBtn").addEventListener("click", () => {
      const hidden = el("matcherPanel").classList.toggle("hidden");
      el("toggleMatcherBtn").innerHTML = hidden ? "Not Sure? Match My Package &darr;" : "Hide Package Matcher &uarr;";
      if (!hidden) updateMatcherPreview();
    });
  }
  if (el("matcherGoalGrid")) {
    el("matcherGoalGrid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-goal]");
      if (!btn) return;
      state.matcherGoal = btn.dataset.goal;
      el("matcherGoalGrid").querySelectorAll(".matcher-choice").forEach((c) => c.classList.toggle("active", c === btn));
      updateMatcherPreview();
    });
  }
  if (el("applyMatcherBtn")) {
    el("applyMatcherBtn").addEventListener("click", () => {
      const rule = MATCHER_RULES[state.matcherGoal] || MATCHER_RULES.full;
      state.packageId = rule.pkg;
      state.addons.clear();
      rule.addons.forEach((aid) => state.addons.add(aid));
      renderOptions();
      el("bookingTop").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // Promo Code Controls
  if (el("applyPromoBtn")) {
    el("applyPromoBtn").addEventListener("click", () => applyPromoCode(el("promoInput").value, false));
  }
  if (el("promoInput")) {
    el("promoInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); applyPromoCode(el("promoInput").value, false); }
    });
  }
  if (el("removePromoBtn")) {
    el("removePromoBtn").addEventListener("click", () => {
      state.promo = null;
      sessionStorage.removeItem("gh_pending_promo");
      el("promoInput").value = "";
      el("removePromoBtn").classList.add("hidden");
      el("promoFeedback").classList.add("hidden");
      updateSidebar();
      if (state.step === 4) renderSummary();
    });
  }

  // Interactive Coverage ZIP Checker
  function runQuickZipCheck() {
    if (!state.config) return;
    const raw = (el("quickZipInput").value || "").replace(/\D+/g, "").slice(0, 5);
    el("quickZipInput").value = raw;
    const out = el("quickZipResult");
    if (raw.length !== 5) {
      out.className = "notice notice-amber";
      out.textContent = "Please enter a 5-digit Michigan ZIP code (e.g., 48381).";
      return;
    }
    const zips = state.config.service_zips || [];
    const townMap = state.config.town_map || {};
    if (zips.includes(raw)) {
      const town = (townMap[raw] || "Milford Area").split(" / ")[0];
      out.className = "notice notice-green";
      out.innerHTML = `<strong>Yes! ${escapeHtml(town)} (${raw}) is in our core driveway zone &mdash; $0 mobile travel fee.</strong> <button type="button" class="btn btn-primary btn-sm" id="prefillZipBookBtn" style="margin-left:8px; padding:5px 12px;">Book My Driveway &rarr;</button>`;
      const preBtn = el("prefillZipBookBtn");
      if (preBtn) {
        preBtn.addEventListener("click", () => {
          el("addressZip").value = raw;
          el("addressCity").value = town;
          el("addressZip").dispatchEvent(new Event("input"));
          el("bookingTop").scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    } else {
      out.className = "notice notice-amber";
      out.textContent = `ZIP ${raw} is just outside our primary Milford radius — go ahead and reserve a weekend slot and we will confirm availability!`;
    }
  }
  if (el("quickZipBtn")) el("quickZipBtn").addEventListener("click", runQuickZipCheck);
  if (el("quickZipInput")) {
    el("quickZipInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runQuickZipCheck(); } });
  }

  // Self-Service Manage / Reschedule / Cancel Booking Modal
  let lookedUpBooking = null;
  let lookedUpContact = "";
  let lookedUpWeekends = [];

  function openManageModal() {
    el("manageAlert").classList.add("hidden");
    el("manageModal").classList.add("open");
  }
  if (el("openManageBtn")) el("openManageBtn").addEventListener("click", openManageModal);
  if (el("footerManageBtn")) el("footerManageBtn").addEventListener("click", openManageModal);
  if (el("closeManageBtn")) el("closeManageBtn").addEventListener("click", () => el("manageModal").classList.remove("open"));
  if (el("manageModal")) el("manageModal").addEventListener("click", () => el("manageModal").classList.remove("open"));

  function showManageAlert(msg, kind = "red") {
    const box = el("manageAlert");
    if (!msg) { box.classList.add("hidden"); return; }
    box.className = `notice notice-${kind}`;
    box.textContent = msg;
  }

  function renderManagedBooking(b, weekends) {
    lookedUpBooking = b;
    lookedUpWeekends = weekends || [];
    el("manageResultBox").classList.remove("hidden");
    const statusMap = { confirmed: "Confirmed", en_route: "Crew En Route", completed: "Completed", cancelled: "Cancelled" };
    el("manageSummaryRows").innerHTML = `
      <div class="summary-row"><span>Reference</span><strong style="color:var(--ice);">${escapeHtml(b.reference)}</strong></div>
      <div class="summary-row"><span>Status</span><strong>${escapeHtml(statusMap[b.status] || b.status)}</strong></div>
      <div class="summary-row"><span>Weekend Date</span><strong>${escapeHtml(b.day_name)}, ${escapeHtml(formatNiceDate(b.job_date))}</strong></div>
      <div class="summary-row"><span>Arrival Window</span><strong>${escapeHtml(b.slot_label)}</strong></div>
      <div class="summary-row"><span>Vehicle &amp; Package</span><strong>${escapeHtml(b.vehicle_info)} &mdash; ${escapeHtml(b.package_label)}</strong></div>
      <div class="summary-row"><span>Estimated Total</span><strong>$${b.estimated_total}</strong></div>
    `;
    el("manageIcsBtn").href = `/api/bookings/${encodeURIComponent(b.reference)}/ics`;
    const canModify = b.status === "confirmed";
    el("manageActionsArea").classList.toggle("hidden", !canModify);
    if (canModify) {
      const openDays = lookedUpWeekends.filter((w) => w.open_count > 0);
      const dateSel = el("rescheduleDateSel");
      const slotSel = el("rescheduleSlotSel");
      dateSel.innerHTML = openDays
        .map((d) => `<option value="${d.date}">${d.day_name}, ${d.display_date} (${d.open_count} open)</option>`)
        .join("");
      const syncSlots = () => {
        const day = openDays.find((d) => d.date === dateSel.value);
        slotSel.innerHTML = (day ? day.slots.filter((s) => s.available) : [])
          .map((s) => `<option value="${s.id}">${s.label}</option>`)
          .join("");
      };
      dateSel.onchange = syncSlots;
      syncSlots();
    }
  }

  if (el("manageLookupForm")) {
    el("manageLookupForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      showManageAlert("");
      const reference = el("manageRefInput").value.trim();
      const contact = el("manageContactInput").value.trim();
      lookedUpContact = contact;
      const res = await fetch("/api/bookings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, contact }),
      });
      const data = await res.json();
      if (!res.ok) {
        el("manageResultBox").classList.add("hidden");
        showManageAlert(data.error || "Could not find booking", "red");
        return;
      }
      renderManagedBooking(data.booking, data.weekends);
    });
  }

  if (el("confirmRescheduleBtn")) {
    el("confirmRescheduleBtn").addEventListener("click", async () => {
      if (!lookedUpBooking) return;
      showManageAlert("");
      const res = await fetch("/api/bookings/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: lookedUpBooking.reference,
          contact: lookedUpContact,
          job_date: el("rescheduleDateSel").value,
          slot_id: el("rescheduleSlotSel").value,
        }),
      });
      const data = await res.json();
      if (!res.ok) { showManageAlert(data.error || "Could not reschedule", "red"); return; }
      const avRes = await fetch("/api/availability");
      const avData = await avRes.json();
      state.weekends = avData.weekends || [];
      renderWeekends();
      updateLiveSlotBanner();
      renderManagedBooking(data.booking, state.weekends);
      showManageAlert(`Moved to ${data.booking.day_name}, ${formatNiceDate(data.booking.job_date)} (${data.booking.slot_label})! Updated confirmation sent.`, "green");
    });
  }

  if (el("cancelMyBookingBtn")) {
    el("cancelMyBookingBtn").addEventListener("click", async () => {
      if (!lookedUpBooking) return;
      if (!confirm("Cancel this weekend appointment and release your slot?")) return;
      const res = await fetch("/api/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: lookedUpBooking.reference, contact: lookedUpContact }),
      });
      const data = await res.json();
      if (!res.ok) { showManageAlert(data.error || "Could not cancel", "red"); return; }
      const avRes = await fetch("/api/availability");
      const avData = await avRes.json();
      state.weekends = avData.weekends || [];
      renderWeekends();
      updateLiveSlotBanner();
      renderManagedBooking(data.booking, state.weekends);
      showManageAlert("Your appointment has been cancelled and the weekend slot has been released.", "amber");
    });
  }

  // 2-Vehicle Driveway Bundle Toggle
  if (el("addSecondVehicleCheck")) {
    const syncSecond = () => {
      el("secondVehicleFields").classList.toggle("hidden", !el("addSecondVehicleCheck").checked);
      updateSidebar();
    };
    el("addSecondVehicleCheck").addEventListener("change", syncSecond);
    if (el("secondVehicleSize")) el("secondVehicleSize").addEventListener("change", updateSidebar);
    if (el("secondPackageId")) el("secondPackageId").addEventListener("change", updateSidebar);
  }

  // 18-Point Checklist Modal
  if (el("openChecklistBtn")) el("openChecklistBtn").addEventListener("click", () => el("checklistModal").classList.add("open"));
  if (el("closeChecklistBtn")) el("closeChecklistBtn").addEventListener("click", () => el("checklistModal").classList.remove("open"));
  if (el("checklistModal")) el("checklistModal").addEventListener("click", () => el("checklistModal").classList.remove("open"));
  if (el("checklistBookBtn")) {
    el("checklistBookBtn").addEventListener("click", () => {
      el("checklistModal").classList.remove("open");
      el("bookingTop").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // Digital Gift Certificate Modal
  let lastIssuedGiftCode = "";
  function openGiftModal() {
    el("giftError").classList.add("hidden");
    el("giftCardForm").classList.remove("hidden");
    el("giftIssuedView").classList.add("hidden");
    el("giftCardModal").classList.add("open");
  }
  if (el("openGiftCardBtn")) el("openGiftCardBtn").addEventListener("click", openGiftModal);
  if (el("footerGiftBtn")) el("footerGiftBtn").addEventListener("click", openGiftModal);
  if (el("closeGiftBtn")) el("closeGiftBtn").addEventListener("click", () => el("giftCardModal").classList.remove("open"));
  if (el("giftCardModal")) el("giftCardModal").addEventListener("click", () => el("giftCardModal").classList.remove("open"));
  if (el("giftAmountGrid")) {
    el("giftAmountGrid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-amt]");
      if (!btn) return;
      el("gcAmount").value = btn.dataset.amt;
      el("giftAmountGrid").querySelectorAll(".gift-amt-btn").forEach((b) => b.classList.toggle("active", b === btn));
    });
  }
  if (el("giftCardForm")) {
    el("giftCardForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      el("giftError").classList.add("hidden");
      const res = await fetch("/api/gift-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(el("gcAmount").value || 249),
          recipient_name: el("gcRecipientName").value.trim(),
          buyer_name: el("gcBuyerName").value.trim(),
          buyer_email: el("gcBuyerEmail").value.trim(),
          recipient_email: el("gcRecipientEmail").value.trim(),
          message: el("gcMessage").value.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        el("giftError").textContent = data.error || "Could not create gift certificate";
        el("giftError").classList.remove("hidden");
        return;
      }
      const gc = data.gift_card;
      lastIssuedGiftCode = gc.code;
      el("gcCertAmount").textContent = `$${gc.initial_amount}`;
      el("gcCertToFrom").textContent = `For ${gc.recipient_name} · From ${gc.buyer_name}`;
      el("gcCertMsg").textContent = gc.message ? `"${gc.message}"` : "Redeemable for any weekend mobile detail in Milford & Oakland County.";
      el("gcCertCode").textContent = gc.code;
      el("giftCardForm").classList.add("hidden");
      el("giftIssuedView").classList.remove("hidden");
    });
  }
  if (el("copyGiftCodeBtn")) {
    el("copyGiftCodeBtn").addEventListener("click", () => {
      if (!lastIssuedGiftCode) return;
      navigator.clipboard.writeText(lastIssuedGiftCode);
      el("copyGiftCodeBtn").textContent = `Copied ${lastIssuedGiftCode}`;
      setTimeout(() => (el("copyGiftCodeBtn").textContent = "Copy Gift Code"), 2200);
    });
  }
  if (el("applyGiftNowBtn")) {
    el("applyGiftNowBtn").addEventListener("click", () => {
      el("giftCardModal").classList.remove("open");
      if (lastIssuedGiftCode) {
        el("promoInput").value = lastIssuedGiftCode;
        applyPromoCode(lastIssuedGiftCode, false);
      }
      el("bookingTop").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  if (el("createAnotherGiftBtn")) {
    el("createAnotherGiftBtn").addEventListener("click", () => {
      el("giftCardForm").reset();
      el("gcAmount").value = "249";
      openGiftModal();
    });
  }

  // Priority Weekend Waitlist Modal
  if (el("openWaitlistBtn")) {
    el("openWaitlistBtn").addEventListener("click", () => {
      el("waitlistNotice").classList.add("hidden");
      el("waitlistModal").classList.add("open");
    });
  }
  if (el("closeWaitlistBtn")) el("closeWaitlistBtn").addEventListener("click", () => el("waitlistModal").classList.remove("open"));
  if (el("waitlistModal")) el("waitlistModal").addEventListener("click", () => el("waitlistModal").classList.remove("open"));
  if (el("waitlistForm")) {
    el("waitlistForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const notice = el("waitlistNotice");
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: el("wlName").value.trim(),
          customer_phone: el("wlPhone").value.trim(),
          preferred_weekend: el("wlWeekend").value.trim() || "Next Available Weekend",
          vehicle_info: el("wlVehicle").value.trim(),
          package_id: state.packageId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notice.className = "notice notice-red";
        notice.textContent = data.error || "Could not join waitlist";
        return;
      }
      notice.className = "notice notice-green";
      notice.textContent = "You're on the Priority Waitlist! We will text you first if a Saturday or Sunday window opens up.";
      el("waitlistForm").reset();
    });
  }

  // Harbor Club & Fleet Modal
  document.querySelectorAll("[data-open-club]").forEach((btn) => {
    btn.addEventListener("click", () => {
      el("clubNotice").classList.add("hidden");
      el("clPlan").value = btn.dataset.openClub || "monthly_club";
      el("clCount").value = btn.dataset.openClub === "commercial_fleet" ? "3" : "1";
      el("clubModal").classList.add("open");
    });
  });
  if (el("closeClubBtn")) el("closeClubBtn").addEventListener("click", () => el("clubModal").classList.remove("open"));
  if (el("clubModal")) el("clubModal").addEventListener("click", () => el("clubModal").classList.remove("open"));
  if (el("clubForm")) {
    el("clubForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const notice = el("clubNotice");
      const res = await fetch("/api/club-inquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_type: el("clPlan").value,
          customer_name: el("clName").value.trim(),
          customer_phone: el("clPhone").value.trim(),
          vehicle_count: Number(el("clCount").value || 1),
          city: el("clCity").value.trim() || "Milford",
          business_name: el("clBiz").value.trim(),
          notes: el("clNotes").value.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notice.className = "notice notice-red";
        notice.textContent = data.error || "Could not submit request";
        return;
      }
      notice.className = "notice notice-green";
      notice.textContent = "Request received! Hudson will text you shortly to lock in your recurring VIP or fleet rate.";
      el("clubForm").reset();
    });
  }

  // Interactive Vehicle Size Toggle on Showcase Section
  const sizeSwitcher = el("showcaseSizeSwitcher");
  if (sizeSwitcher) {
    sizeSwitcher.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-size]");
      if (!btn || !state.config) return;
      state.vehicleSize = btn.dataset.size;
      renderOptions();
    });
  }

  // Interactive Draggable Before / After Slider (100% Real @glossharborco Subaru Crosstrek)
  const baRange = el("baRange");
  if (baRange) {
    const updateBa = () => {
      const pct = Number(baRange.value);
      el("baAfterClip").style.clipPath = `inset(0 0 0 ${pct}%)`;
      el("baDivider").style.left = `${pct}%`;
      el("baHandle").style.left = `${pct}%`;
    };
    baRange.addEventListener("input", updateBa);
    updateBa();
  }

  // Scroll-Spy Active Header Nav & Mobile Sticky Bar Visibility
  const navLinks = Array.from(document.querySelectorAll('.nav-center a[href^="#"]'));
  const mobileBar = el("mobileBookBar");
  const bookingSection = el("bookingTop");
  if (navLinks.length || mobileBar) {
    const onScroll = () => {
      const y = window.scrollY + 140;
      let activeHref = "";
      navLinks.forEach((a) => {
        const sec = document.querySelector(a.getAttribute("href"));
        if (sec && sec.offsetTop <= y) activeHref = a.getAttribute("href");
      });
      navLinks.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === activeHref));
      if (mobileBar && bookingSection) {
        const rect = bookingSection.getBoundingClientRect();
        const inBooking = rect.top < window.innerHeight * 0.7 && rect.bottom > 100;
        mobileBar.classList.toggle("hide-bar", inBooking);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // Subtle Scroll Reveal
  if ("IntersectionObserver" in window) {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    document.querySelectorAll(".reveal").forEach((node) => obs.observe(node));
  } else {
    document.querySelectorAll(".reveal").forEach((node) => node.classList.add("visible"));
  }

  // Escape key closes any open modal cleanly
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    ["manageModal", "checklistModal", "giftCardModal", "waitlistModal", "clubModal"].forEach((id) => {
      if (el(id)) el(id).classList.remove("open");
    });
  });

  captureLeadSource();
  loadInitialData().catch((err) => showAlert("Failed to load weekend schedule: " + err.message));
})();
