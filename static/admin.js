(function () {
  let dashboardData = null;
  let currentFilter = "active";
  let searchQuery = "";
  const el = (id) => document.getElementById(id);

  function localTodayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatNiceDate(iso) {
    const parts = String(iso || "").split("-");
    if (parts.length !== 3) return iso;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showBanner(msg, isError = false) {
    const b = el("adminBanner");
    b.textContent = msg;
    b.className = "notice " + (isError ? "notice-red" : "notice-green");
    b.classList.remove("hidden");
    setTimeout(() => b.classList.add("hidden"), 4200);
  }

  async function safeCopy(text, successMsg) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        showBanner(successMsg);
        return;
      }
    } catch (_) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, 99999);
      document.execCommand("copy");
      document.body.removeChild(ta);
      showBanner(successMsg);
    } catch (_) {
      showBanner("Copy failed — select and copy manually.", true);
    }
  }

  async function checkAuth() {
    const res = await fetch("/api/admin/me");
    const data = await res.json();
    if (data.authenticated) {
      el("loginSection").classList.add("hidden");
      el("dashboardSection").classList.remove("hidden");
      el("logoutBtn").classList.remove("hidden");
      await loadDashboard();
    } else {
      el("loginSection").classList.remove("hidden");
      el("dashboardSection").classList.add("hidden");
      el("logoutBtn").classList.add("hidden");
    }
  }

  el("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    el("loginError").classList.add("hidden");
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: el("pinInput").value.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      el("loginError").textContent = data.error || "Login failed";
      el("loginError").classList.remove("hidden");
      return;
    }
    el("pinInput").value = "";
    await checkAuth();
  });

  el("logoutBtn").addEventListener("click", async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    await checkAuth();
  });

  async function loadDashboard() {
    const res = await fetch("/api/admin/dashboard");
    if (res.status === 401) { await checkAuth(); return; }
    dashboardData = await res.json();
    renderAll();
  }

  function renderAll() {
    const d = dashboardData;
    el("adminBrandTitle").textContent = `${d.settings.business_name} — Owner Panel`;
    el("statUpcoming").textContent = d.stats.upcoming_jobs;
    el("statDeposits").textContent = `$${d.stats.deposits_collected}`;
    el("statRevenue").textContent = `$${d.stats.completed_revenue}`;
    const topSrc = d.stats.lead_sources && d.stats.lead_sources.length
      ? `${d.stats.lead_sources[0].source} (${d.stats.lead_sources[0].count})`
      : "No bookings yet";
    el("statTopSource").textContent = topSrc;

    const integ = d.integrations;
    el("integrationBadges").innerHTML = `
      <span class="badge ${integ.stripe_live ? "badge-green" : "badge-amber"}">Stripe: ${integ.stripe_live ? "Live" : "Test Mode"}</span>
      <span class="badge ${integ.sms_live ? "badge-green" : "badge-amber"}">SMS (Twilio): ${integ.sms_live ? "Live" : "Simulated"}</span>
      <span class="badge ${integ.email_live ? "badge-green" : "badge-amber"}">Email: ${integ.email_live ? "Live" : "Simulated"}</span>
    `;

    el("calendarFeedInput").value = d.calendar_feed_url;
    el("downloadAllIcs").href = d.calendar_feed_url;

    // Update Weekend Revenue Goal Progress Bar ($1,000 target)
    const today = localTodayIso();
    const pipeline = (d.bookings || [])
      .filter((b) => b.job_date >= today && b.status !== "cancelled")
      .reduce((acc, b) => acc + (b.final_price != null ? b.final_price : (b.estimated_total || 0)), 0);
    const pct = Math.min(100, Math.round((pipeline / 1000) * 100));
    if (el("goalLabel")) el("goalLabel").textContent = `$${pipeline} / $1,000 (${pct}%)`;
    if (el("goalFill")) el("goalFill").style.width = `${pct}%`;

    renderSchedule();
    renderSlotManager();
    renderCustomersAndAnalytics();
    renderClubLeads();
    renderWaitlist();
    renderNotifications();
    renderSettings();
    renderPromos();
    renderGiftCards();
    renderAdLinks();
  }

  function statusBadge(s) {
    if (s === "confirmed") return `<span class="badge badge-amber">Confirmed</span>`;
    if (s === "en_route") return `<span class="badge badge-blue">En Route</span>`;
    if (s === "completed") return `<span class="badge badge-green">Completed</span>`;
    return `<span class="badge badge-slate">Cancelled</span>`;
  }

  function depositBadge(b) {
    if (b.deposit_amount === 0 || b.deposit_status === "waived") return `<span class="badge badge-slate">No Deposit</span>`;
    if (b.deposit_status === "paid") return `<span class="badge badge-green">$${b.deposit_amount} Paid (Stripe)</span>`;
    if (b.deposit_status === "demo_paid") return `<span class="badge badge-green">$${b.deposit_amount} Paid (Test)</span>`;
    return `<span class="badge badge-red">$${b.deposit_amount} ${escapeHtml(b.deposit_status)}</span>`;
  }

  function renderSchedule() {
    const list = el("scheduleList");
    const today = localTodayIso();
    let rows = dashboardData.bookings || [];
    if (currentFilter === "active") rows = rows.filter((b) => b.job_date >= today && (b.status === "confirmed" || b.status === "en_route"));
    else if (currentFilter === "completed") rows = rows.filter((b) => b.status === "completed");
    else if (currentFilter === "cancelled") rows = rows.filter((b) => b.status === "cancelled");

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      rows = rows.filter((b) =>
        `${b.customer_name} ${b.vehicle_info} ${b.reference} ${b.address_city} ${b.package_label}`.toLowerCase().includes(q)
      );
    }

    if (!rows.length) {
      list.innerHTML = `
        <div class="card" style="text-align:center; padding:38px;">
          <strong style="color:var(--ice); font-size:16px;">No weekend details match this view.</strong>
          <p style="color:var(--muted); font-size:13.5px; margin:8px 0 0;">
            Grab your tracked links under <strong>Settings &amp; Ad Links</strong> or place a test booking on the customer page.
          </p>
        </div>`;
      return;
    }

    const groups = {};
    rows.forEach((b) => {
      const k = `${b.job_date}|${b.day_name}`;
      if (!groups[k]) groups[k] = [];
      groups[k].push(b);
    });

    list.innerHTML = "";
    Object.entries(groups).forEach(([key, items]) => {
      const [jobDate, dayName] = key.split("|");
      const h = document.createElement("h3");
      h.style.margin = "20px 0 10px";
      h.style.color = "var(--ice)";
      h.style.fontSize = "16px";
      h.innerHTML = `${escapeHtml(dayName)}, ${escapeHtml(formatNiceDate(jobDate))} <span class="badge badge-blue" style="margin-left:8px;">${items.length} detail(s)</span>`;
      list.appendChild(h);

      items.forEach((b) => {
        const card = document.createElement("div");
        card.className = `job-card status-${b.status}`;
        const fullAddr = `${b.address_street}, ${b.address_city}, MI ${b.address_zip}`;
        const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddr)}`;
        const cleanPhone = (b.customer_phone || "").replace(/\D+/g, "");
        const addonsTxt = (b.addon_labels || []).length ? b.addon_labels.join(", ") : "None";
        const photosHtml = (b.photos || []).length
          ? `<div class="photo-previews" style="margin:0 0 12px;">${b.photos
              .map((p) => `<div class="photo-thumb" style="cursor:zoom-in;" data-photo="/uploads/${escapeHtml(p)}"><img src="/uploads/${escapeHtml(p)}" alt="Vehicle photo" /></div>`)
              .join("")}</div>`
          : "";

        card.innerHTML = `
          <div class="job-header">
            <div>
              <div style="font-size:16.5px; font-weight:800; color:#fff;">
                ${escapeHtml(b.slot_label)} &mdash; ${escapeHtml(b.customer_name)}
              </div>
              <div style="font-size:12.5px; color:var(--muted); margin-top:3px;">
                Ref: <strong style="color:var(--ice);">${escapeHtml(b.reference)}</strong> &bull;
                Source: <span class="badge badge-blue">${escapeHtml(b.lead_source)}</span>
                ${b.reminder_sent_at ? `<span class="badge badge-green" style="margin-left:4px;">Reminder Sent</span>` : ""}
              </div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${statusBadge(b.status)}
              ${depositBadge(b)}
            </div>
          </div>

          <div class="job-meta">
            <div>
              <strong style="color:var(--ice);">Vehicle &amp; Package</strong><br/>
              ${escapeHtml(b.vehicle_info)} (${escapeHtml(b.vehicle_size_label)})<br/>
              <strong>${escapeHtml(b.package_label)}</strong> &bull; Est: <strong style="color:var(--ice);">$${b.estimated_total}</strong>
              ${b.second_vehicle_info ? `<br/><span class="badge badge-green" style="margin-top:4px;">+ 2nd Car: ${escapeHtml(b.second_vehicle_info)} (${escapeHtml(b.second_package_label)})</span>` : ""}
              ${b.promo_code ? `<br/><span class="badge badge-blue" style="margin-top:4px;">Promo ${escapeHtml(b.promo_code)} (-$${b.discount_amount})</span>` : ""}
              ${b.gift_card_code ? `<br/><span class="badge badge-green" style="margin-top:4px;">Gift Card ${escapeHtml(b.gift_card_code)} (-$${b.gift_card_applied})</span>` : ""}
              ${b.final_price != null ? `<br/><span class="badge badge-green" style="margin-top:4px;">Final Paid: $${b.final_price}${b.tip_amount > 0 ? ` + $${b.tip_amount} tip` : ""}${b.payment_method ? ` (${escapeHtml(b.payment_method)})` : ""}</span>` : ""}
            </div>
            <div>
              <strong style="color:var(--ice);">Driveway Address</strong><br/>
              ${escapeHtml(fullAddr)}<br/>
              <a href="${mapsUrl}" target="_blank" rel="noopener" style="color:var(--harbor); font-weight:700;">Open in Google Maps &nearr;</a>
            </div>
            <div>
              <strong style="color:var(--ice);">Customer Contact</strong><br/>
              <a href="tel:${cleanPhone}" style="font-weight:700;">${escapeHtml(b.customer_phone)}</a> &bull;
              <a href="sms:${cleanPhone}" style="color:var(--ice); font-weight:700;">Text</a><br/>
              <span style="font-size:12px; color:var(--muted);">${escapeHtml(b.customer_email)}</span>
            </div>
          </div>

          <div style="font-size:13px; margin-bottom:10px; color:var(--text-soft);">
            <strong>Add-Ons:</strong> ${escapeHtml(addonsTxt)}
            ${b.condition_notes ? `<div style="margin-top:4px;"><strong>Condition Notes:</strong> ${escapeHtml(b.condition_notes)}</div>` : ""}
            ${b.access_notes ? `<div style="margin-top:4px; color:var(--muted);"><strong>Driveway Notes:</strong> ${escapeHtml(b.access_notes)}</div>` : ""}
          </div>

          ${photosHtml}

          <div class="owner-note-row">
            <input type="text" data-note-input="${b.id}" value="${escapeHtml(b.owner_notes || "")}" placeholder="Private crew notes (e.g., bring pet hair extractor, 50ft hose)..." style="padding:7px 11px; font-size:12.5px;" />
            <button type="button" class="btn btn-secondary btn-sm" data-action="save_note" data-id="${b.id}">Save Note</button>
          </div>

          <div class="job-actions">
            <a href="/receipt/${encodeURIComponent(b.reference)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Receipt / PDF</a>
            ${b.status === "confirmed" ? `
              <button type="button" class="btn btn-primary btn-sm" data-action="en_route" data-id="${b.id}">On My Way (Text Customer)</button>
              <button type="button" class="btn btn-secondary btn-sm" data-action="reschedule" data-id="${b.id}">Reschedule</button>
              <button type="button" class="btn btn-secondary btn-sm" data-action="copy_sms" data-id="${b.id}">Copy SMS Text</button>
              <button type="button" class="btn btn-secondary btn-sm" data-action="remind" data-id="${b.id}">Send Reminder</button>` : ""}
            ${b.status === "confirmed" || b.status === "en_route" ? `
              <button type="button" class="btn btn-green btn-sm" data-action="complete" data-id="${b.id}">Mark Completed ($)</button>
              <button type="button" class="btn btn-danger btn-sm" data-action="cancel" data-id="${b.id}">Cancel &amp; Free Slot</button>` : ""}
          </div>
        `;
        list.appendChild(card);
      });
    });
  }

  el("scheduleList").addEventListener("click", async (e) => {
    const photoEl = e.target.closest("[data-photo]");
    if (photoEl) { el("modalImg").src = photoEl.dataset.photo; el("photoModal").classList.add("open"); return; }

    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.action;

    if (action === "save_note") {
      const inp = document.querySelector(`[data-note-input="${id}"]`);
      const res = await fetch(`/api/admin/bookings/${id}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner_notes: inp ? inp.value.trim() : "" }),
      });
      if (res.ok) { showBanner("Crew note saved."); await loadDashboard(); }
    } else if (action === "copy_sms") {
      const job = (dashboardData.bookings || []).find((x) => String(x.id) === String(id));
      if (job) {
        const msg = `Hey ${job.customer_name.split(" ")[0]}, this is Gloss Harbor Detail Co. confirming we're set for ${job.day_name}, ${formatNiceDate(job.job_date)} (${job.slot_label}) at ${job.address_street} for your ${job.vehicle_info} (${job.package_label}). See you then!`;
        safeCopy(msg, "Copied ready-to-paste customer SMS to clipboard.");
      }
    } else if (action === "en_route") {
      const res = await fetch(`/api/admin/bookings/${id}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "en_route" }),
      });
      if (res.ok) { showBanner('Marked En Route — "On My Way" SMS & Email triggered.'); await loadDashboard(); }
    } else if (action === "remind") {
      const res = await fetch(`/api/admin/bookings/${id}/remind`, { method: "POST" });
      if (res.ok) { showBanner("24h reminder sent."); await loadDashboard(); }
    } else if (action === "reschedule") {
      const job = (dashboardData.bookings || []).find((x) => String(x.id) === String(id));
      if (job) openOwnerRescheduleModal(job);
    } else if (action === "complete") {
      const job = (dashboardData.bookings || []).find((x) => String(x.id) === String(id));
      if (job) openCompleteModal(job);
    } else if (action === "cancel") {
      if (!confirm("Cancel this detail and reopen the weekend slot immediately?")) return;
      const res = await fetch(`/api/admin/bookings/${id}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "cancelled" }),
      });
      if (res.ok) { showBanner("Booking cancelled — slot reopened."); await loadDashboard(); }
    }
  });

  el("photoModal").addEventListener("click", () => el("photoModal").classList.remove("open"));

  function renderSlotManager() {
    const wrap = el("slotManagerGrid");
    const today = localTodayIso();
    const upcoming = (dashboardData.weekends || []).filter((w) => w.date >= today);
    wrap.innerHTML = "";
    upcoming.forEach((day) => {
      const row = document.createElement("div");
      row.style.border = "1px solid var(--border)";
      row.style.borderRadius = "14px";
      row.style.padding = "14px";
      row.style.marginBottom = "12px";
      row.innerHTML = `
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
          <strong style="color:var(--ice);">${escapeHtml(day.day_name)}, ${escapeHtml(day.display_date)}</strong>
          <button type="button" class="btn btn-sm ${day.day_blocked ? "btn-green" : "btn-secondary"}"
            data-block-date="${day.date}" data-block-slot="ALL" data-block-action="${day.day_blocked ? "unblock" : "block"}">
            ${day.day_blocked ? "Unblock Whole Day" : "Block Whole Day"}
          </button>
        </div>
        <div class="slots-grid" style="margin-top:0;">
          ${day.slots.map((s) => {
            if (s.state === "booked") {
              return `<div class="slot-btn" style="background:var(--harbor-soft); border-color:var(--harbor); cursor:default;">
                <span>${escapeHtml(s.label)}</span>
                <span class="badge badge-blue">Booked</span>
              </div>`;
            }
            if (s.state === "past") {
              return `<div class="slot-btn" style="opacity:0.42; cursor:default;">
                <span>${escapeHtml(s.label)}</span>
                <span class="badge badge-slate">Past</span>
              </div>`;
            }
            const isBlocked = s.state === "blocked";
            return `<button type="button" class="slot-btn"
              data-block-date="${day.date}" data-block-slot="${s.id}" data-block-action="${isBlocked ? "unblock" : "block"}">
              <span>${escapeHtml(s.label)}</span>
              <span class="badge ${isBlocked ? "badge-red" : "badge-green"}">${isBlocked ? "Blocked" : "Open"}</span>
            </button>`;
          }).join("")}
        </div>
      `;
      wrap.appendChild(row);
    });
  }

  el("slotManagerGrid").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-block-date]");
    if (!btn) return;
    const res = await fetch("/api/admin/block-slot", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        job_date: btn.dataset.blockDate,
        slot_id: btn.dataset.blockSlot,
        block: btn.dataset.blockAction === "block",
      }),
    });
    if (res.ok) { showBanner("Weekend slot availability updated."); await loadDashboard(); }
  });

  function renderNotifications() {
    const wrap = el("notificationsList");
    const items = dashboardData.notifications || [];
    if (!items.length) {
      wrap.innerHTML = `<p style="color:var(--muted);">No notifications triggered yet. Book a test detail to verify confirmations and alerts.</p>`;
      return;
    }
    wrap.innerHTML = items.map((n) => `
      <div style="border:1px solid var(--border); border-radius:12px; padding:12px; margin-bottom:10px; font-size:13px;">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:6px; margin-bottom:6px;">
          <div>
            <span class="badge ${n.channel === "sms" ? "badge-blue" : "badge-slate"}">${escapeHtml(n.channel.toUpperCase())}</span>
            <span class="badge badge-slate">${escapeHtml(n.recipient_role)} &bull; ${escapeHtml(n.event_type)}</span>
            <strong style="margin-left:6px;">To: ${escapeHtml(n.recipient)}</strong>
          </div>
          <div>
            <span class="badge ${n.delivery_status === "sent" ? "badge-green" : n.delivery_status === "simulated" ? "badge-amber" : "badge-red"}">
              ${escapeHtml(n.provider)} / ${escapeHtml(n.delivery_status)}
            </span>
            <span style="color:var(--muted); margin-left:6px;">${escapeHtml(n.created_at)}</span>
          </div>
        </div>
        ${n.subject ? `<div style="font-weight:700; color:var(--ice); margin-bottom:4px;">${escapeHtml(n.subject)}</div>` : ""}
        <div style="white-space:pre-wrap; color:var(--text-soft); background:rgba(7,21,35,0.68); padding:8px 10px; border-radius:8px;">${escapeHtml(n.body)}</div>
      </div>`).join("");
  }

  function renderSettings() {
    const s = dashboardData.settings;
    el("setBizName").value = s.business_name;
    el("setPhone").value = s.owner_phone;
    el("setEmail").value = s.owner_email;
    el("setDepositAmount").value = s.deposit_amount;
    el("setDepositEnabled").value = s.deposit_enabled ? "true" : "false";
    el("setZips").value = String(s.service_zips || "").split(",").map((z) => z.trim()).filter(Boolean).join(", ");
    if (el("setReviewUrl")) el("setReviewUrl").value = s.google_review_url || "";
    el("setNewPin").value = "";
  }

  function renderPromos() {
    const wrap = el("promosList");
    if (!wrap) return;
    const list = dashboardData.promos || [];
    wrap.innerHTML = list.map((p) => {
      const amt = p.discount_type === "percent" ? `${p.value}% off` : `$${p.value} off`;
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 12px; border:1px solid var(--border); border-radius:11px; background:rgba(6,17,28,0.55);">
          <div>
            <strong style="color:var(--ice); letter-spacing:0.05em;">${escapeHtml(p.code)}</strong>
            <span class="badge ${p.active ? "badge-green" : "badge-slate"}" style="margin-left:6px;">${p.active ? "Active" : "Paused"}</span>
            <span style="font-size:12px; color:var(--muted); margin-left:6px;">${amt} &bull; ${p.uses_count} use(s)</span>
            <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">${escapeHtml(p.description)}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-toggle-promo="${escapeHtml(p.code)}" data-next-active="${p.active ? "0" : "1"}">${p.active ? "Pause" : "Enable"}</button>
        </div>`;
    }).join("");
  }

  function renderGiftCards() {
    const wrap = el("giftCardsList");
    if (!wrap) return;
    const cards = dashboardData.gift_cards || [];
    if (!cards.length) {
      wrap.innerHTML = `<p style="color:var(--muted); font-size:12.5px; margin:0;">No digital gift certificates issued yet.</p>`;
      return;
    }
    wrap.innerHTML = cards.map((g) => `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 12px; border:1px solid var(--border); border-radius:11px; background:rgba(6,17,28,0.55);">
        <div>
          <strong style="color:var(--green); letter-spacing:0.06em;">${escapeHtml(g.code)}</strong>
          <span class="badge ${g.remaining_amount > 0 ? "badge-green" : "badge-slate"}" style="margin-left:6px;">$${g.remaining_amount} / $${g.initial_amount} left</span>
          <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">For ${escapeHtml(g.recipient_name)} &bull; From ${escapeHtml(g.buyer_name)}</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-copy-gc="${escapeHtml(g.code)}">Copy</button>
      </div>`).join("");
  }

  function renderClubLeads() {
    const wrap = el("clubLeadsList");
    const badge = el("clubCountBadge");
    if (!wrap) return;
    const list = dashboardData.club_inquiries || [];
    const openCnt = list.filter((x) => x.status === "new").length;
    if (badge) badge.textContent = `${openCnt} New / ${list.length} Total`;
    if (!list.length) {
      wrap.innerHTML = `<p style="color:var(--muted); font-size:13px; margin:0;">No Harbor Club or Commercial Fleet requests yet. Clients can request recurring maintenance directly from your main website.</p>`;
      return;
    }
    wrap.innerHTML = list.map((c) => `
      <div class="crm-card">
        <div>
          <div style="font-size:15px; font-weight:800; color:#fff;">
            ${escapeHtml(c.customer_name)}${c.business_name ? ` &mdash; ${escapeHtml(c.business_name)}` : ""}
            <span class="badge ${c.status === "new" ? "badge-amber" : c.status === "active_member" ? "badge-green" : "badge-slate"}" style="margin-left:6px;">${escapeHtml(c.status.replace("_", " "))}</span>
          </div>
          <div style="font-size:12.5px; color:var(--ice); margin-top:3px;">
            ${escapeHtml(c.plan_label)} &bull; ${c.vehicle_count} vehicle(s) &bull; ${escapeHtml(c.city)}
          </div>
          ${c.notes ? `<div style="font-size:12px; color:var(--muted); margin-top:2px;">${escapeHtml(c.notes)}</div>` : ""}
          <div style="font-size:12.5px; margin-top:4px;">
            <a href="tel:${escapeHtml((c.customer_phone || "").replace(/\D+/g, ""))}" style="color:var(--ice); font-weight:700;">${escapeHtml(c.customer_phone)}</a>
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${c.status === "new" ? `<button type="button" class="btn btn-primary btn-sm" data-club-status="contacted" data-club-id="${c.id}">Mark Contacted</button>` : ""}
          ${c.status !== "active_member" ? `<button type="button" class="btn btn-green btn-sm" data-club-status="active_member" data-club-id="${c.id}">Activate Member</button>` : ""}
        </div>
      </div>`).join("");
  }

  function renderWaitlist() {
    const wrap = el("waitlistList");
    const badge = el("waitlistCountBadge");
    if (!wrap) return;
    const list = dashboardData.waitlist || [];
    const waitingCount = list.filter((x) => x.status === "waiting").length;
    if (badge) badge.textContent = `${waitingCount} Waiting`;
    if (!list.length) {
      wrap.innerHTML = `<p style="color:var(--muted); font-size:13px; margin:0;">No drivers on the waitlist yet. When a weekend fills up, customers can join from Step 1.</p>`;
      return;
    }
    wrap.innerHTML = list.map((w) => `
      <div class="crm-card">
        <div>
          <div style="font-size:15px; font-weight:800; color:#fff;">
            ${escapeHtml(w.customer_name)}
            <span class="badge ${w.status === "waiting" ? "badge-amber" : w.status === "booked" ? "badge-green" : "badge-slate"}" style="margin-left:6px;">${escapeHtml(w.status)}</span>
          </div>
          <div style="font-size:12.5px; color:var(--muted); margin-top:3px;">
            Wants: <strong style="color:var(--ice);">${escapeHtml(w.preferred_weekend)}</strong> &bull; ${escapeHtml(w.vehicle_info || "Vehicle TBD")} (${escapeHtml(w.package_label)})
          </div>
          <div style="font-size:12.5px; margin-top:3px;">
            <a href="tel:${escapeHtml((w.customer_phone || "").replace(/\D+/g, ""))}" style="color:var(--ice); font-weight:700;">${escapeHtml(w.customer_phone)}</a>
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" data-wl-sms="${w.id}">Copy Opening Text</button>
          ${w.status === "waiting" ? `<button type="button" class="btn btn-primary btn-sm" data-wl-status="contacted" data-wl-id="${w.id}">Mark Contacted</button>` : ""}
          ${w.status !== "booked" ? `<button type="button" class="btn btn-green btn-sm" data-wl-status="booked" data-wl-id="${w.id}">Booked</button>` : ""}
        </div>
      </div>`).join("");
  }

  function renderCustomersAndAnalytics() {
    const stats = dashboardData.stats || {};
    const srcWrap = el("analyticsSources");
    const pkgWrap = el("analyticsPackages");
    const sumRow = el("analyticsSummaryRow");
    const custWrap = el("customersList");
    if (!srcWrap || !pkgWrap || !custWrap) return;

    const sources = stats.lead_sources || [];
    const maxSrc = Math.max(1, ...sources.map((s) => s.count));
    srcWrap.innerHTML = sources.length
      ? sources.map((s) => `
          <div class="bar-row">
            <div class="bar-row-head"><strong>${escapeHtml(s.source)}</strong><span>${s.count} booking(s)</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((s.count / maxSrc) * 100)}%;"></div></div>
          </div>`).join("")
      : `<p style="color:var(--muted); font-size:13px;">Bookings will automatically break down by Instagram, Wix, Ads, and DM here.</p>`;

    const pkgs = stats.package_breakdown || [];
    const maxPkg = Math.max(1, ...pkgs.map((p) => p.count));
    pkgWrap.innerHTML = pkgs.length
      ? pkgs.map((p) => `
          <div class="bar-row">
            <div class="bar-row-head"><strong>${escapeHtml(p.package)}</strong><span>${p.count} job(s)</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((p.count / maxPkg) * 100)}%;"></div></div>
          </div>`).join("")
      : `<p style="color:var(--muted); font-size:13px;">Package distribution appears once bookings arrive.</p>`;

    if (sumRow) {
      sumRow.innerHTML = `
        <span>Avg Ticket: <strong style="color:var(--ice);">$${stats.avg_ticket || 0}</strong></span>
        <span>Total Tips: <strong style="color:var(--green);">$${stats.total_tips || 0}</strong></span>
        <span>Promo Uses: <strong style="color:var(--ice);">${stats.promo_redemptions || 0}</strong></span>
      `;
    }

    const customers = dashboardData.customers || [];
    if (!customers.length) {
      custWrap.innerHTML = `<p style="color:var(--muted); font-size:13px;">No clients in directory yet.</p>`;
      return;
    }
    custWrap.innerHTML = customers.map((c, idx) => `
      <div class="crm-card">
        <div>
          <div style="font-size:15.5px; font-weight:800; color:#fff;">${escapeHtml(c.name)} <span class="badge badge-blue" style="margin-left:6px;">${c.total_bookings} visit(s)</span></div>
          <div style="font-size:12.5px; color:var(--muted); margin-top:3px;">
            ${escapeHtml(c.vehicles.join(" · "))} &bull; ${escapeHtml(c.city)} &bull; Last: ${escapeHtml(formatNiceDate(c.last_visit_date))}
          </div>
          <div style="font-size:12.5px; margin-top:4px;">
            <a href="tel:${escapeHtml((c.phone || "").replace(/\D+/g, ""))}" style="color:var(--ice); font-weight:700;">${escapeHtml(c.phone)}</a> &bull;
            <span style="color:var(--muted);">${escapeHtml(c.email)}</span>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <div style="text-align:right; margin-right:6px;">
            <div style="font-size:11px; color:var(--muted); text-transform:uppercase;">Completed Spend</div>
            <strong style="font-size:17px; color:var(--green);">$${c.lifetime_spend}</strong>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-maint-sms="${idx}">Copy 60-Day Text</button>
        </div>
      </div>`).join("");
  }

  function renderAdLinks() {
    const origin = window.location.origin;
    const channels = [
      { label: "Instagram Bio Link (@glossharborco)", query: "src=ig_bio" },
      { label: "Instagram / Facebook Paid Ads", query: "src=ig_ad" },
      { label: "Instagram Story Promo ($15 Off Auto-Applied)", query: "src=ig_story&promo=IG15" },
      { label: "Milford Door Hanger / QR Code ($15 Off)", query: "src=door_hanger&promo=WELCOME15" },
      { label: "Wix Website (glossharborco.com Buttons)", query: "src=wix_site" },
      { label: "Google Business Profile", query: "src=google" },
    ];
    el("adLinksList").innerHTML = channels.map((c) => {
      const url = `${origin}/?${c.query}`;
      return `
        <div style="display:flex; gap:8px; align-items:center;">
          <div style="flex:1; min-width:0;">
            <div style="font-size:12px; font-weight:700; color:var(--ice);">${c.label}</div>
            <input type="text" value="${escapeHtml(url)}" readonly style="font-size:12px; padding:7px 9px;" />
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-copy="${escapeHtml(url)}">Copy</button>
        </div>`;
    }).join("");
  }

  el("adLinksList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-copy]");
    if (!btn) return;
    safeCopy(btn.dataset.copy, "Copied tracking link: " + btn.dataset.copy);
  });

  el("copyCalUrlBtn").addEventListener("click", () => {
    safeCopy(el("calendarFeedInput").value, "Calendar feed URL copied.");
  });

  el("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      business_name: el("setBizName").value.trim(),
      owner_phone: el("setPhone").value.trim(),
      owner_email: el("setEmail").value.trim(),
      deposit_amount: el("setDepositAmount").value,
      deposit_enabled: el("setDepositEnabled").value,
      service_zips: el("setZips").value.trim(),
      google_review_url: el("setReviewUrl") ? el("setReviewUrl").value.trim() : "",
    };
    const newPin = el("setNewPin").value.trim();
    if (newPin.length >= 4) payload.admin_pin = newPin;
    const res = await fetch("/api/admin/settings", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    if (res.ok) { showBanner("Settings saved."); await loadDashboard(); }
  });

  el("runRemindersBtn").addEventListener("click", async () => {
    const res = await fetch("/api/admin/run-reminders", { method: "POST" });
    const data = await res.json();
    showBanner(`Reminder sweep complete: ${data.reminders_sent} reminder(s) sent.`);
    await loadDashboard();
  });

  el("printRunSheetBtn").addEventListener("click", () => window.print());
  el("refreshBtn").addEventListener("click", loadDashboard);

  // Quick-Add DM / Phone Booking Modal
  function populateManualSlots() {
    const today = localTodayIso();
    const openDays = (dashboardData?.weekends || []).filter((w) => w.date >= today && w.open_count > 0);
    const dateSel = el("mDate");
    const slotSel = el("mSlot");
    dateSel.innerHTML = openDays
      .map((d) => `<option value="${d.date}">${d.day_name}, ${d.display_date} (${d.open_count} open)</option>`)
      .join("");
    const updateSlots = () => {
      const day = openDays.find((d) => d.date === dateSel.value);
      slotSel.innerHTML = (day ? day.slots.filter((s) => s.available) : [])
        .map((s) => `<option value="${s.id}">${s.label}</option>`)
        .join("");
    };
    dateSel.onchange = updateSlots;
    updateSlots();
  }

  el("openManualBtn").addEventListener("click", () => {
    el("manualError").classList.add("hidden");
    populateManualSlots();
    el("manualModal").classList.add("open");
  });
  el("closeManualBtn").addEventListener("click", () => el("manualModal").classList.remove("open"));
  el("manualModal").addEventListener("click", () => el("manualModal").classList.remove("open"));

  el("manualBookingForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    el("manualError").classList.add("hidden");
    const payload = {
      job_date: el("mDate").value,
      slot_id: el("mSlot").value,
      customer_name: el("mName").value.trim(),
      customer_phone: el("mPhone").value.trim(),
      customer_email: el("mEmail").value.trim(),
      lead_source: el("mSource").value,
      vehicle_info: el("mVehicle").value.trim(),
      vehicle_size: el("mSize").value,
      package_id: el("mPkg").value,
      address_street: el("mStreet").value.trim(),
      address_city: el("mCity").value.trim(),
      address_zip: el("mZip").value.trim(),
      demo_deposit_authorized: true,
    };
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      el("manualError").textContent = data.error || "Could not create booking";
      el("manualError").classList.remove("hidden");
      return;
    }
    el("manualModal").classList.remove("open");
    el("manualBookingForm").reset();
    showBanner(`Booked & locked ${data.booking.day_name} ${data.booking.slot_label} for ${data.booking.customer_name}!`);
    await loadDashboard();
  });
  el("searchInput").addEventListener("input", (e) => {
    searchQuery = e.target.value.trim();
    renderSchedule();
  });

  // Promo Code Actions
  if (el("promosList")) {
    el("promosList").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-toggle-promo]");
      if (!btn) return;
      const res = await fetch("/api/admin/promos/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: btn.dataset.togglePromo, active: btn.dataset.nextActive === "1" }),
      });
      if (res.ok) { showBanner(`Updated promo ${btn.dataset.togglePromo}.`); await loadDashboard(); }
    });
  }
  if (el("newPromoForm")) {
    el("newPromoForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const res = await fetch("/api/admin/promos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: el("pCode").value.trim().toUpperCase(),
          discount_type: el("pType").value,
          value: Number(el("pVal").value || 15),
          min_total: Number(el("pMin").value || 100),
          description: el("pDesc").value.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) { showBanner(data.error || "Could not save promo", true); return; }
      el("newPromoForm").reset();
      showBanner(`Promo code ${data.promo.code} is now live!`);
      await loadDashboard();
    });
  }

  // Harbor Club & Fleet Leads Actions
  if (el("clubLeadsList")) {
    el("clubLeadsList").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-club-status]");
      if (!btn) return;
      const res = await fetch("/api/admin/club/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: Number(btn.dataset.clubId), status: btn.dataset.clubStatus }),
      });
      if (res.ok) { showBanner("Updated Harbor Club / Fleet lead status."); await loadDashboard(); }
    });
  }

  // Waitlist & Gift Card Admin Actions
  if (el("waitlistList")) {
    el("waitlistList").addEventListener("click", async (e) => {
      const smsBtn = e.target.closest("[data-wl-sms]");
      if (smsBtn) {
        const w = (dashboardData.waitlist || []).find((x) => String(x.id) === smsBtn.dataset.wlSms);
        if (w) {
          const first = (w.customer_name || "there").split(" ")[0];
          const txt = `Hey ${first}! A weekend mobile detailing slot just opened up with Gloss Harbor Detail Co. — wanted to give you first dibs from our waitlist! Grab it here before it fills: ${window.location.origin}/?src=waitlist`;
          safeCopy(txt, `Copied priority opening text for ${w.customer_name}!`);
        }
        return;
      }
      const stBtn = e.target.closest("[data-wl-status]");
      if (stBtn) {
        const res = await fetch("/api/admin/waitlist/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: Number(stBtn.dataset.wlId), status: stBtn.dataset.wlStatus }),
        });
        if (res.ok) { showBanner("Waitlist status updated."); await loadDashboard(); }
      }
    });
  }
  if (el("giftCardsList")) {
    el("giftCardsList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-copy-gc]");
      if (!btn) return;
      safeCopy(btn.dataset.copyGc, `Copied gift card code ${btn.dataset.copyGc}`);
    });
  }
  if (el("adminGiftForm")) {
    el("adminGiftForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const res = await fetch("/api/gift-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(el("agAmount").value || 249),
          recipient_name: el("agRecipient").value.trim(),
          buyer_name: el("agBuyer").value.trim(),
          buyer_email: el("agEmail").value.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) { showBanner(data.error || "Could not issue gift card", true); return; }
      el("adminGiftForm").reset();
      el("agAmount").value = "249";
      showBanner(`Issued Gift Card ${data.gift_card.code} ($${data.gift_card.initial_amount})!`);
      await loadDashboard();
    });
  }

  // CRM 60-Day Maintenance Text Copy
  if (el("customersList")) {
    el("customersList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-maint-sms]");
      if (!btn) return;
      const c = (dashboardData.customers || [])[Number(btn.dataset.maintSms)];
      if (!c) return;
      const first = (c.name || "there").split(" ")[0];
      const veh = (c.vehicles && c.vehicles[0]) || "your vehicle";
      const txt = `Hey ${first}! Hudson from Gloss Harbor Detail Co. checking in — want to get ${veh} booked for a quick weekend refresh in your driveway soon? Use code NEIGHBOR20 for $20 off at ${window.location.origin}/?src=repeat&promo=NEIGHBOR20`;
      safeCopy(txt, `Copied 60-day follow-up text for ${c.name}!`);
    });
  }

  // Live phone formatting on Quick-Add DM/Phone modal
  if (el("mPhone")) {
    el("mPhone").addEventListener("input", (e) => {
      const d = e.target.value.replace(/\D+/g, "").slice(0, 10);
      if (d.length >= 7) e.target.value = `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
      else if (d.length >= 4) e.target.value = `(${d.slice(0, 3)}) ${d.slice(3)}`;
      else e.target.value = d;
    });
  }

  // Complete Detail Modal
  function openCompleteModal(job) {
    el("cBookingId").value = job.id;
    el("completeJobMeta").textContent = `${job.customer_name} · ${job.vehicle_info} (${job.package_label})`;
    el("cFinalPrice").value = job.final_price != null ? job.final_price : job.estimated_total;
    el("cTip").value = job.tip_amount || 0;
    el("cMethod").value = job.payment_method || "Cash";
    el("cSendReview").checked = !job.review_sent_at;
    el("completeModal").classList.add("open");
  }
  if (el("closeCompleteBtn")) el("closeCompleteBtn").addEventListener("click", () => el("completeModal").classList.remove("open"));
  if (el("completeModal")) el("completeModal").addEventListener("click", () => el("completeModal").classList.remove("open"));
  if (el("completeForm")) {
    el("completeForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = el("cBookingId").value;
      const res = await fetch(`/api/admin/bookings/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "completed",
          final_price: Number(el("cFinalPrice").value || 0),
          tip_amount: Number(el("cTip").value || 0),
          payment_method: el("cMethod").value,
          send_review_request: el("cSendReview").checked,
        }),
      });
      if (res.ok) {
        el("completeModal").classList.remove("open");
        showBanner(el("cSendReview").checked ? "Detail completed & Thank-You/Review request triggered!" : "Detail marked Completed and added to revenue.");
        await loadDashboard();
      }
    });
  }

  // Owner Reschedule Modal
  function openOwnerRescheduleModal(job) {
    el("rBookingId").value = job.id;
    el("ownerResErr").classList.add("hidden");
    el("ownerResMeta").textContent = `Moving ${job.customer_name} (${job.vehicle_info}) from ${job.day_name}, ${formatNiceDate(job.job_date)} (${job.slot_label})`;
    const today = localTodayIso();
    const openDays = (dashboardData?.weekends || []).filter((w) => w.date >= today && w.open_count > 0);
    const dSel = el("rDate");
    const sSel = el("rSlot");
    dSel.innerHTML = openDays
      .map((d) => `<option value="${d.date}">${d.day_name}, ${d.display_date} (${d.open_count} open)</option>`)
      .join("");
    const sync = () => {
      const day = openDays.find((d) => d.date === dSel.value);
      sSel.innerHTML = (day ? day.slots.filter((s) => s.available) : [])
        .map((s) => `<option value="${s.id}">${s.label}</option>`)
        .join("");
    };
    dSel.onchange = sync;
    sync();
    el("ownerRescheduleModal").classList.add("open");
  }
  if (el("closeOwnerResBtn")) el("closeOwnerResBtn").addEventListener("click", () => el("ownerRescheduleModal").classList.remove("open"));
  if (el("ownerRescheduleModal")) el("ownerRescheduleModal").addEventListener("click", () => el("ownerRescheduleModal").classList.remove("open"));
  if (el("ownerResForm")) {
    el("ownerResForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      el("ownerResErr").classList.add("hidden");
      const id = el("rBookingId").value;
      const res = await fetch(`/api/admin/bookings/${id}/reschedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_date: el("rDate").value, slot_id: el("rSlot").value }),
      });
      const data = await res.json();
      if (!res.ok) {
        el("ownerResErr").textContent = data.error || "Could not reschedule";
        el("ownerResErr").classList.remove("hidden");
        return;
      }
      el("ownerRescheduleModal").classList.remove("open");
      showBanner(`Rescheduled to ${data.booking.day_name} (${data.booking.slot_label}) & notified customer!`);
      await loadDashboard();
    });
  }

  el("adminTabs").addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;
    document.querySelectorAll("#adminTabs .tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const target = btn.dataset.tab;
    ["schedule", "slots", "customers", "notifications", "settings"].forEach((t) => el(`tab-${t}`).classList.toggle("hidden", t !== target));
  });

  el("statusFilterRow").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    currentFilter = btn.dataset.filter;
    document.querySelectorAll("#statusFilterRow .chip").forEach((c) => c.classList.remove("selected"));
    btn.classList.add("selected");
    renderSchedule();
  });

  checkAuth();
})();
