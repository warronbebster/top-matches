(function () {
  "use strict";

  const MAX_PICKS = 10;
  const STORAGE_KEY = "top-matches-2026";
  const ORDER_KEY = "top-matches-2026-order";
  const CONFIG = window.TOP_MATCHES_CONFIG || {};
  const VOTING_OPEN = CONFIG.votingOpen !== false;

  const $ = (id) => document.getElementById(id);
  const els = {
    pickList: $("pick-list"),
    pickCount: $("pick-count"),
    picksEmpty: $("picks-empty"),
    matchList: $("match-list"),
    toast: $("toast"),
    tabCount: $("tab-count"),
    submitForm: $("submit-form"),
    submitEmail: $("submit-email"),
    submitBtn: $("submit-btn"),
  };

  // ---------- state ----------

  let state = loadLocal();
  let shared = readShareHash(); // non-null while viewing someone's shared list
  let toastTimer;

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          // Drops any old hand-added matches, which the page no longer has.
          picks: (parsed.picks || []).filter((id) => byId(id)),
          email: parsed.email || "",
          submitted: parsed.submitted || null,
        };
      }
    } catch (e) {
      /* storage unavailable or corrupt: start fresh */
    }
    return { picks: [], email: "", submitted: null };
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* ignore */
    }
  }

  function byId(id) {
    return window.SEED_MATCHES.find((m) => m.id === id);
  }

  // Each browser gets its own shuffled order, kept between visits, so the
  // list's order doesn't nudge everyone toward the same matches.
  const catalogOrder = loadOrder();

  function loadOrder() {
    let order = [];
    try {
      order = JSON.parse(localStorage.getItem(ORDER_KEY)) || [];
    } catch (e) {
      /* start a new order */
    }
    order = order.filter((id) => byId(id));
    // Matches added since this order was saved go in at random spots.
    window.SEED_MATCHES.forEach((m) => {
      if (!order.includes(m.id)) order.splice(Math.floor(Math.random() * (order.length + 1)), 0, m.id);
    });
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(order));
    } catch (e) {
      /* ignore */
    }
    return order.map(byId);
  }

  // ---------- share links ----------

  function encodeShare() {
    const json = JSON.stringify({ p: state.picks });
    const b64 = btoa(unescape(encodeURIComponent(json)));
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function readShareHash() {
    const m = location.hash.match(/^#list=(.+)$/);
    if (!m) return null;
    try {
      const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
      const json = decodeURIComponent(escape(atob(b64)));
      const data = JSON.parse(json);
      const picks = (Array.isArray(data.p) ? data.p : []).filter((id) => byId(id)).slice(0, MAX_PICKS);
      return { picks };
    } catch (e) {
      return null;
    }
  }

  // ---------- rendering ----------

  function render() {
    renderBanner();
    renderPicks();
    renderCatalog();
  }

  function renderBanner() {
    let banner = $("shared-banner");
    if (!shared) {
      if (banner) banner.remove();
      return;
    }
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "shared-banner";
      banner.className = "banner";
      banner.innerHTML =
        '<span>You’re looking at a shared list.</span>' +
        '<button type="button" class="btn btn-primary" data-act="mine">Make my picks</button>';
      // Back to your own list, starting on the match list.
      banner.addEventListener("click", (e) => {
        if (e.target.dataset.act !== "mine") return;
        leaveShared();
        showTab("catalog");
      });
      document.querySelector(".layout").before(banner);
    }
  }

  function leaveShared() {
    shared = null;
    history.replaceState(null, "", location.pathname + location.search);
    render();
  }

  function view() {
    return shared || state;
  }

  function matchTitle(m) {
    return `${m.winner} d. ${m.loser}`;
  }

  // Surnames keep a top-10 row to one line: "Alcaraz d. Zverev".
  function surname(name) {
    return name.trim().split(/\s+/).pop();
  }

  // The body font (obviously-narrow) only covers Latin-1, so letters like
  // ą, ń and Ś would fall back to another font. Build them from the base
  // letter plus a Latin-1 accent drawn on top instead.
  const MARKS = { "\u0301": ["´", "acute"], "\u0328": ["¸", "ogonek"] };

  function escapeHtml(text) {
    return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  }

  function nameHtml(name) {
    return Array.from(name)
      .map((ch) => {
        if (ch.charCodeAt(0) < 256) return escapeHtml(ch);
        const [base, mark, extra] = Array.from(ch.normalize("NFD"));
        const m = MARKS[mark];
        if (!m || extra) return escapeHtml(ch);
        const cap = base !== base.toLowerCase() ? " cap" : "";
        return `<span class="dia ${m[1]}${cap}" data-mark="${m[0]}">${escapeHtml(base)}</span>`;
      })
      .join("");
  }

  function titleHtml(winner, loser) {
    return `${nameHtml(winner)} d. ${nameHtml(loser)}`;
  }

  // Score, then a link to the match highlights when there is one.
  function setScore(el, m) {
    el.textContent = "";
    const score = document.createElement("span");
    score.className = "score-text";
    score.textContent = m.score || "";
    el.append(score);
    if (!m.highlights) return;
    const a = document.createElement("a");
    a.className = "highlights";
    a.href = m.highlights;
    a.target = "_blank";
    a.rel = "noopener";
    // YouTube's logo shape, with the play triangle cut out so the card shows through.
    a.innerHTML =
      '<svg viewBox="0 0 28.57 20" aria-hidden="true"><path fill-rule="evenodd" d="M27.97 3.12A3.58 3.58 0 0 0 25.45.6C23.22 0 14.29 0 14.29 0S5.35 0 3.12.6A3.58 3.58 0 0 0 .6 3.12C0 5.35 0 10 0 10s0 4.65.6 6.88a3.58 3.58 0 0 0 2.52 2.52c2.23.6 11.17.6 11.17.6s8.93 0 11.16-.6a3.58 3.58 0 0 0 2.52-2.52c.6-2.23.6-6.88.6-6.88s0-4.65-.6-6.88zM11.43 14.29L18.85 10l-7.42-4.29z"/></svg>Highlights';
    el.append(a);
  }

  // Short round labels for display; the full name still goes to the sheet.
  const ROUND_SHORT = {
    "First round": "1R",
    "Second round": "2R",
    "Third round": "3R",
    "Fourth round": "4R",
    Quarterfinal: "QF",
    Semifinal: "SF",
    Final: "F",
    Exhibition: "Exh.",
  };

  function matchMeta(m) {
    return [m.event, ROUND_SHORT[m.round] || m.round].filter(Boolean).join(" ");
  }

  const GRIP =
    '<span class="grip" aria-hidden="true"><svg viewBox="0 0 10 16" width="10" height="16">' +
    '<circle cx="2" cy="3" r="1.5"/><circle cx="8" cy="3" r="1.5"/><circle cx="2" cy="8" r="1.5"/>' +
    '<circle cx="8" cy="8" r="1.5"/><circle cx="2" cy="13" r="1.5"/><circle cx="8" cy="13" r="1.5"/></svg></span>';

  function renderPicks() {
    const v = view();
    const readOnly = !!shared;
    els.pickList.innerHTML = "";
    els.pickCount.textContent = `${v.picks.length} / ${MAX_PICKS}`;
    els.tabCount.textContent = v.picks.length;
    $("clear-btn").hidden = readOnly || !v.picks.length;
    els.picksEmpty.hidden = v.picks.length > 0;
    $("share-btn").hidden = readOnly;
    els.submitForm.hidden = readOnly || !VOTING_OPEN;
    els.submitBtn.disabled = !v.picks.length;
    els.submitBtn.textContent = state.submitted ? "Resubmit" : "Submit";

    v.picks.forEach((id, i) => {
      const m = byId(id);
      if (!m) return;
      const li = document.createElement("li");
      li.className = "pick";
      li.dataset.id = id;
      li.innerHTML = `
        ${readOnly ? "" : GRIP}
        <span class="rank">${i + 1}</span>
        <div class="pick-body">
          <div class="row-top"><span class="title"></span><span class="meta"></span></div>
          <div class="score"></div>
        </div>
        ${
          readOnly
            ? ""
            : `<div class="pick-controls">
            <button type="button" class="icon-btn" data-act="up" aria-label="Move up" ${i === 0 ? "disabled" : ""}>↑</button>
            <button type="button" class="icon-btn" data-act="down" aria-label="Move down" ${i === v.picks.length - 1 ? "disabled" : ""}>↓</button>
            <button type="button" class="icon-btn" data-act="remove" aria-label="Remove">✕</button>
          </div>`
        }`;
      li.querySelector(".title").innerHTML = titleHtml(surname(m.winner), surname(m.loser));
      li.querySelector(".title").title = matchTitle(m);
      li.querySelector(".meta").textContent = matchMeta(m);
      li.querySelector(".score").textContent = m.score || "";
      els.pickList.appendChild(li);
    });
  }

  function renderCatalog() {
    const v = view();
    const full = state.picks.length >= MAX_PICKS;
    els.matchList.innerHTML = "";

    catalogOrder.forEach((m) => {
      const picked = v.picks.includes(m.id);
      const li = document.createElement("li");
      li.className = "match" + (picked ? " picked" : "");
      li.innerHTML = `
        <div class="match-body">
          <div class="row-top">
            <span class="title"></span>
            <span class="meta"></span>
          </div>
          <div class="score"></div>
          <p class="note"></p>
        </div>
        <button type="button" class="btn btn-outline add" data-id="${m.id}"></button>`;
      li.querySelector(".title").innerHTML = titleHtml(m.winner, m.loser);
      li.querySelector(".meta").textContent = matchMeta(m);
      setScore(li.querySelector(".score"), m);
      li.querySelector(".note").textContent = m.note || "";
      const btn = li.querySelector(".add");
      if (shared) {
        btn.remove();
      } else if (picked) {
        btn.textContent = "#" + (state.picks.indexOf(m.id) + 1);
        btn.classList.add("ranked");
        btn.setAttribute("aria-label", "Remove from top 10");
        btn.dataset.act = "remove";
      } else {
        btn.textContent = "Pick";
        btn.disabled = full;
        btn.title = full ? "Your top 10 is full" : "";
        btn.dataset.act = "add";
      }
      els.matchList.appendChild(li);
    });
  }

  // ---------- actions ----------

  // ---------- motion (FLIP with the Web Animations API, no library) ----------

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Where each pick sits on screen right now, keyed by match id.
  function snapshot() {
    const rects = new Map();
    els.pickList.querySelectorAll(".pick").forEach((li) => rects.set(li.dataset.id, li.getBoundingClientRect()));
    return rects;
  }

  // After a re-render, slide each pick from its old spot to its new one.
  // `liftedId` gets a shadow and rides above the others while it moves.
  function playFlip(before, liftedId) {
    if (reduceMotion.matches) return;
    els.pickList.querySelectorAll(".pick").forEach((li) => {
      const prev = before.get(li.dataset.id);
      if (!prev) {
        li.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], {
          duration: 220,
          easing: "ease-out",
        });
        return;
      }
      const now = li.getBoundingClientRect();
      const dx = prev.left - now.left;
      const dy = prev.top - now.top;
      if (!dx && !dy) return;
      const lifted = li.dataset.id === liftedId;
      const from = { transform: `translate(${dx}px, ${dy}px)` };
      const to = { transform: "none" };
      if (lifted) {
        from.boxShadow = to.boxShadow = "0 10px 24px rgba(0, 0, 0, 0.16)";
        li.style.zIndex = "2";
      }
      const anim = li.animate([from, to], { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      if (lifted) anim.onfinish = anim.oncancel = () => (li.style.zIndex = "");
    });
  }

  function commit(before, liftedId) {
    const rects = before || snapshot();
    saveLocal();
    render();
    playFlip(rects, liftedId);
  }

  function addPick(id) {
    if (state.picks.includes(id) || state.picks.length >= MAX_PICKS) return;
    state.picks.push(id);
    commit();
  }

  function removePick(id) {
    state.picks = state.picks.filter((p) => p !== id);
    commit();
  }

  function movePick(from, to, before) {
    if (to < 0 || to >= state.picks.length) return;
    const [id] = state.picks.splice(from, 1);
    state.picks.splice(to, 0, id);
    commit(before, id);
  }

  function showToast(msg, opts) {
    const o = opts || {};
    els.toast.textContent = msg;
    els.toast.classList.toggle("error", !!o.error);
    clearTimeout(toastTimer);
    if (!o.sticky) toastTimer = setTimeout(() => (els.toast.textContent = ""), 3000);
  }

  async function copy(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(okMsg);
    } catch (e) {
      window.prompt("Copy this:", text);
    }
  }

  // ---------- events ----------

  els.matchList.addEventListener("click", (e) => {
    const btn = e.target.closest("button.add");
    if (!btn) return;
    if (btn.dataset.act === "add") addPick(btn.dataset.id);
    else removePick(btn.dataset.id);
  });

  els.pickList.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const id = btn.closest(".pick").dataset.id;
    const i = state.picks.indexOf(id);
    if (btn.dataset.act === "up") movePick(i, i - 1);
    else if (btn.dataset.act === "down") movePick(i, i + 1);
    else if (btn.dataset.act === "remove") removePick(id);
  });

  // Drag to reorder. Pointer events rather than native drag-and-drop, so the
  // dragged card can be styled and it works with touch. Mouse drags from
  // anywhere on a row; touch drags from the grip so the page still scrolls.
  let drag = null;

  els.pickList.addEventListener("pointerdown", (e) => {
    if (shared || e.button !== 0 || e.target.closest("button, a")) return;
    const li = e.target.closest(".pick");
    if (!li) return;
    const onGrip = !!e.target.closest(".grip");
    if (e.pointerType !== "mouse" && !onGrip) return;
    e.preventDefault(); // no text selection while dragging
    drag = { li, id: li.dataset.id, pointerId: e.pointerId, x: e.clientX, y: e.clientY, active: false };
  });

  function startDrag(e) {
    const li = drag.li;
    const r = li.getBoundingClientRect();
    drag.items = Array.from(els.pickList.querySelectorAll(".pick"));
    drag.from = drag.items.indexOf(li);
    // Row midpoints in page coordinates, measured once so the opening gap
    // doesn't move the targets out from under the pointer.
    drag.mids = drag.items.map((n) => {
      const b = n.getBoundingClientRect();
      return b.top + window.scrollY + b.height / 2;
    });
    drag.offsetY = e.clientY - r.top;
    drag.slot = null;

    const clone = li.cloneNode(true);
    clone.classList.add("drag-clone");
    clone.style.width = r.width + "px";
    clone.style.left = r.left + "px";
    clone.style.top = r.top + "px";
    document.body.appendChild(clone);
    drag.clone = clone;

    li.classList.add("drag-source");
    document.body.classList.add("is-dragging");
    drag.active = true;
    placeLine();
  }

  // Keep the drop line centred in the opening gap (it moves while the gap
  // animates open, so track it every frame).
  function placeLine() {
    if (!drag || !drag.active) return;
    if (drag.slot === null) {
      if (drag.line) drag.line = (drag.line.remove(), null);
    } else {
      if (!drag.line) {
        drag.line = document.createElement("div");
        drag.line.className = "drop-line";
        document.body.appendChild(drag.line);
      }
      const n = drag.items.length;
      const listRect = els.pickList.getBoundingClientRect();
      const y =
        drag.slot < n
          ? drag.items[drag.slot].getBoundingClientRect().top - 8
          : drag.items[n - 1].getBoundingClientRect().bottom + 8;
      drag.line.style.top = y + "px";
      drag.line.style.left = listRect.left + 8 + "px";
      drag.line.style.width = listRect.width - 16 + "px";
    }
    requestAnimationFrame(placeLine);
  }

  function setSlot(slot) {
    // Dropping right where it started is a no-op, so show no gap there.
    if (slot === drag.from || slot === drag.from + 1) slot = null;
    if (slot === drag.slot) return;
    drag.slot = slot;
    drag.items.forEach((n) => n.classList.remove("gap-before", "gap-after"));
    // The floating copy shows the rank it would land at.
    const to = slot === null ? drag.from : slot > drag.from ? slot - 1 : slot;
    drag.clone.querySelector(".rank").textContent = to + 1;
    if (slot === null) return;
    if (slot < drag.items.length) drag.items[slot].classList.add("gap-before");
    else drag.items[drag.items.length - 1].classList.add("gap-after");
  }

  window.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      startDrag(e);
    }
    drag.clone.style.top = e.clientY - drag.offsetY + "px";
    const y = e.clientY + window.scrollY;
    setSlot(drag.mids.filter((m) => m < y).length);
    if (e.clientY < 60) window.scrollBy(0, -12);
    else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 12);
  });

  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    drag = null;
    if (!d.active) return;
    // The dropped card animates from wherever the floating copy was let go.
    const before = snapshot();
    before.set(d.id, d.clone.getBoundingClientRect());
    d.clone.remove();
    if (d.line) d.line.remove();
    document.body.classList.remove("is-dragging");
    const to = cancelled || d.slot === null ? d.from : d.slot > d.from ? d.slot - 1 : d.slot;
    movePick(d.from, to, before);
  }

  window.addEventListener("pointerup", (e) => endDrag(e, false));
  window.addEventListener("pointercancel", (e) => endDrag(e, true));

  // Phone layout: the match list and the top 10 sit behind two tabs.
  function showTab(tab) {
    document.body.dataset.tab = tab;
    document.querySelectorAll(".view-tabs [data-tab]").forEach((b) =>
      b.setAttribute("aria-selected", String(b.dataset.tab === tab))
    );
  }

  document.querySelector(".view-tabs").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-tab]");
    if (btn) showTab(btn.dataset.tab);
  });

  $("share-btn").addEventListener("click", () => {
    if (!state.picks.length) return showToast("Pick some matches first.");
    const url = location.origin + location.pathname + "#list=" + encodeShare();
    copy(url, "Share link copied.");
  });

  $("clear-btn").addEventListener("click", () => {
    if (!state.picks.length) return;
    if (!confirm("Clear your top 10?")) return;
    state.picks = [];
    commit();
  });

  // ---------- submit ----------

  // Returns the email in one canonical form, or null if it doesn't look real.
  // Plus tags (name+anything@) are dropped everywhere, and Gmail ignores dots,
  // so variants of one inbox all count as the same voter.
  function canonicalEmail(raw) {
    const email = raw.trim().toLowerCase();
    const m = /^([a-z0-9!#$%&'*+/=?^_`{|}~.-]+)@((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+([a-z]{2,63}))$/.exec(email);
    if (!m || !window.EMAIL_TLDS.has(m[3])) return null;
    let local = m[1].split("+")[0];
    let domain = m[2];
    if (domain === "gmail.com" || domain === "googlemail.com") {
      local = local.replace(/\./g, "");
      domain = "gmail.com";
    }
    if (!local || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
    return local + "@" + domain;
  }

  els.submitEmail.value = state.email;
  els.submitEmail.addEventListener("input", () => {
    state.email = els.submitEmail.value;
    els.submitEmail.setCustomValidity("");
    saveLocal();
  });

  els.submitForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!VOTING_OPEN) return showToast("Voting has closed.", { error: true });
    if (!state.picks.length) return showToast("Pick some matches first.", { error: true });
    if (!CONFIG.submitUrl) {
      return showToast("Submissions aren\u2019t switched on yet.", { error: true, sticky: true });
    }

    const email = canonicalEmail(els.submitEmail.value);
    if (!email) {
      els.submitEmail.setCustomValidity("Enter a real email address.");
      els.submitEmail.reportValidity();
      return showToast("That email doesn\u2019t look right. Check it and try again.", { error: true });
    }

    const payload = {
      email,
      picks: state.picks.map((id, i) => {
        const m = byId(id);
        return {
          rank: i + 1,
          id: m.id,
          tour: m.tour,
          event: m.event,
          round: m.round,
          winner: m.winner,
          loser: m.loser,
          score: m.score,
        };
      }),
    };

    els.submitBtn.disabled = true;
    els.submitBtn.textContent = "Sending\u2026";
    try {
      // text/plain keeps this a "simple" request, so Apps Script needs no CORS preflight.
      const res = await fetch(CONFIG.submitUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || "HTTP " + res.status);
      state.submitted = new Date().toISOString();
      saveLocal();
      showToast(
        data.updated ? "Updated your submitted list." : "Submitted! You can resubmit any time to update it.",
        { sticky: true }
      );
    } catch (err) {
      showToast("Couldn\u2019t submit right now. Please try again.", { error: true, sticky: true });
    } finally {
      render();
    }
  });

  window.addEventListener("hashchange", () => {
    shared = readShareHash();
    if (shared) showTab("picks");
    render();
  });

  // Voting closed at the start of Dec 2. The note stays under My top 10 so
  // visitors know why there's no Submit button.
  function renderCountdown() {
    const el = $("countdown");
    el.textContent = "Voting has closed";
    el.hidden = VOTING_OPEN;
  }

  renderCountdown();
  showTab(shared ? "picks" : "catalog");
  render();
})();
