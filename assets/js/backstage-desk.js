/* Backstage desktop: app icons, windows, sticky notes, the bin, badges, sounds, keys.
   Apps that arrive in later builds open a window saying what's coming. */
(function () {
  "use strict";
  const B = window.Backstage, D = window.Desk, PX = window.PX;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const small = () => window.innerWidth < 760;
  const body = $("desk-body"), appsEl = $("apps"), notesEl = $("notes");
  let built = false, status = null, summary = {}, lastUnread = null;

  // ---------- helpers ----------
  let toastTimer = 0;
  function toast(text, action) {
    const t = $("toast");
    t.innerHTML = "<span></span>";
    t.firstChild.textContent = text;
    if (action) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "bs-link"; b.textContent = action.label;
      b.addEventListener("click", function () { t.hidden = true; action.run(); });
      t.appendChild(b);
    }
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, action ? 6000 : 3200);
  }
  function fail(e) { B.sound("error"); toast(e.message || "Something went wrong."); }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  // ---------- status (read from the published data; the switch arrives in the next build) ----------
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function statusText(s) {
    if (!s) return "Status unknown";
    if (s.state === "booked" && s.until) { const d = s.until.split("-"); return "Booked until " + (+d[2]) + " " + MONTHS[+d[1] - 1]; }
    if (s.state === "break" && s.until) { const d = s.until.split("-"); return "On a break until " + (+d[2]) + " " + MONTHS[+d[1] - 1]; }
    if (s.state === "heads-down") return "Heads down";
    return "Open to work";
  }
  const LIGHT = { open: "g", booked: "a", "heads-down": "r", break: "" }; // on a break: the lights are off
  const INSIDE = "#191919"; // icons are drawn as light outlines with dark insides on the dark desk
  function trafficSVG(state, scale) {
    const lit = state in LIGHT ? LIGHT[state] : "g", pal = {};
    ["r", "a", "g"].forEach(function (c) { if (c !== lit) pal[c] = "#3a3a3a"; });
    pal.o = INSIDE;
    return PX.pixelSVG(PX.ICONS.trafficLight, scale, { palette: pal });
  }
  async function loadStatus() {
    try { status = await (await fetch("/data/status.json", { cache: "no-store" })).json(); } catch (e) { status = null; }
    const pill = $("bar-status");
    pill.className = "bs-pill is-" + (status ? status.state : "unknown");
    pill.querySelector("span").textContent = statusText(status);
    const icon = D.icons.status;
    if (icon) icon.querySelector(".desk-icon").innerHTML = '<span class="px">' + trafficSVG(status && status.state, 2.6) + "</span>";
  }

  // ---------- app windows ----------
  function soon(px, scale, headline, now, next) {
    return '<div class="bs-soon"><span data-px="' + px + '" data-scale="' + scale + '" data-fill="#1a1a1a"></span><h3>' + headline + "</h3>" +
      (now ? "<p>" + now + "</p>" : "") + '<p class="bs-next"><b>Coming in the next build.</b> ' + next + "</p></div>";
  }
  function appWindow(id, title, px, html, onOpen) {
    B.sound("open");
    return D.open({ id: id, title: title, px: px, body: html, bodyClass: "bs-app", minTop: 64,
      onOpen: onOpen, onClose: function () { B.sound("close"); } });
  }

  // ---------- the Status app ----------
  // Wording mirrors api/_lib/render.js (the server's copy is what gets published)
  const nice = (iso) => { const d = String(iso || "").split("-"); return d.length === 3 ? (+d[2]) + " " + MONTHS[+d[1] - 1] : ""; };
  const trimDot = (t) => String(t || "").replace(/[.\s]+$/, "");
  function aboutLine(s) {
    const lead = s.state === "booked" && s.until ? "Booked until " + nice(s.until) : s.state === "break" && s.until ? "On a break until " + nice(s.until) : s.state === "heads-down" ? "Heads down on current work" : "Open to contract and freelance work";
    return lead + (s.note ? " · " + trimDot(s.note) : "") + " · " + new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date()) + " in Abuja (WAT, GMT+1)";
  }
  function homeLine(s) {
    if (s.state === "booked" && s.until) return "Booked until " + nice(s.until) + " and planning what comes next, from Abuja (WAT, GMT+1). Email is the fastest way to reach me.";
    if (s.state === "break" && s.until) return "On a break until " + nice(s.until) + ", from Abuja (WAT, GMT+1). Email still reaches me, and I'll reply when I'm back.";
    if (s.state === "heads-down") return "Heads down on current work right now, from Abuja (WAT, GMT+1). Email still reaches me, just a little slower.";
    return "Open to contract and freelance work, from Abuja (WAT, GMT+1). Email is the fastest way to reach me.";
  }
  const sameStatus = (a, b) => !!a && !!b && a.state === b.state && (a.until || null) === (b.until || null) && (a.note || "") === (b.note || "");
  const plusDays = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const CHOICES = [["open", "Open to work", "Taking on new projects"], ["booked", "Booked until…", "Busy until a date, then back to Open by itself"], ["heads-down", "Heads down", "Busy, no end date, replies may be slower"], ["break", "On a break", "Away until a date, then back to Open by itself"]];
  const DATED = ["booked", "break"];
  let publishing = false;

  async function openStatus() {
    const w = appWindow("status", "Status", "folderOpen", '<div class="bs-soon"><p class="bs-loading">Checking what the site says…</p></div>');
    if (w._built) return w;
    w._built = true;
    const target = w.querySelector(".window-body");
    let info;
    try { info = await B.rpc("status.get"); } catch (e) { target.innerHTML = '<div class="bs-soon"><p>' + esc(e.message) + "</p></div>"; return w; }
    const live = info.status;
    const form = { state: live.state, until: live.until || plusDays(info.today, 14), note: live.note || "" };

    target.innerHTML =
      '<div class="bs-status-app">' +
      '<div class="bs-light" aria-hidden="true"><span class="bs-light-svg"></span>' +
      '<button type="button" tabindex="-1" class="bs-lamp" data-state="heads-down"></button>' +
      '<button type="button" tabindex="-1" class="bs-lamp" data-state="booked"></button>' +
      '<button type="button" tabindex="-1" class="bs-lamp" data-state="open"></button></div>' +
      '<div class="bs-status-form">' +
      '<div class="bs-choices" role="radiogroup" aria-label="Status">' + CHOICES.map(function (c) {
        return '<button type="button" role="radio" class="bs-choice is-' + c[0] + '" data-state="' + c[0] + '"><i></i><b>' + c[1] + "</b><span>" + c[2] + "</span></button>";
      }).join("") + "</div>" +
      '<label class="bs-field" data-for="until"><span class="st-until-label">Booked until</span><input type="date" class="st-until" required></label>' +
      '<label class="bs-field"><span>Note <em class="st-count"></em></span><input type="text" class="st-note" maxlength="' + info.noteMax + '" placeholder="Optional, e.g. One slot left for February" autocomplete="off"></label>' +
      '<div class="bs-preview"><p class="bs-preview-label">About page</p><p class="bs-preview-about"><i></i><span></span></p>' +
      '<p class="bs-preview-label">Home page</p><p class="bs-preview-home"></p></div>' +
      '<div class="bs-go-row"><button type="button" class="bs-btn st-go">Make it live</button><span class="st-same"></span></div>' +
      STEPS +
      '</div><div class="bs-history"><h4>Recent changes</h4><ul></ul></div></div>';

    const q = (sel) => target.querySelector(sel);
    const until = q(".st-until"), note = q(".st-note"), go = q(".st-go");
    until.min = info.today; until.max = plusDays(info.today, 730);
    until.value = form.until; note.value = form.note;

    function draw() {
      const dated = DATED.indexOf(form.state) >= 0;
      const s = { state: form.state, until: dated ? until.value : null, note: note.value.replace(/\s+/g, " ").trim() };
      q(".bs-light-svg").innerHTML = trafficSVG(s.state, 6);
      target.querySelectorAll(".bs-choice").forEach(function (b) { b.setAttribute("aria-checked", String(b.dataset.state === s.state)); b.tabIndex = b.dataset.state === s.state ? 0 : -1; });
      q('[data-for="until"]').hidden = !dated;
      q(".st-until-label").textContent = s.state === "break" ? "On a break until (your last day off)" : "Booked until";
      q(".st-count").textContent = note.value.length + "/" + info.noteMax;
      const p = q(".bs-preview-about"); p.className = "bs-preview-about is-" + s.state;
      p.querySelector("span").textContent = aboutLine(s);
      q(".bs-preview-home").textContent = homeLine(s);
      const unchanged = sameStatus(s, live), badDate = dated && (!s.until || s.until < info.today);
      go.disabled = publishing || unchanged || badDate;
      q(".st-same").textContent = publishing ? "" : unchanged ? "That's what the site says now." : badDate ? "Pick a date from today on." : "";
      return s;
    }
    function choose(state) { form.state = state; B.sound("pop"); draw(); if (DATED.indexOf(state) >= 0) until.focus(); }
    target.querySelectorAll(".bs-choice, .bs-lamp").forEach(function (b) { b.addEventListener("click", function () { choose(b.dataset.state); }); });
    q(".bs-choices").addEventListener("keydown", function (e) {
      const order = CHOICES.map(function (c) { return c[0]; }), i = order.indexOf(form.state);
      const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      e.preventDefault(); choose(order[(i + step + order.length) % order.length]);
      q('.bs-choice[data-state="' + form.state + '"]').focus();
    });
    until.addEventListener("input", draw); note.addEventListener("input", draw);

    function drawHistory(list) {
      const ul = q(".bs-history ul");
      ul.innerHTML = "";
      if (!list.length) { ul.appendChild(el("li", "bs-fine", "Nothing yet. Your changes will be listed here.")); return; }
      list.forEach(function (h) {
        const li = el("li");
        const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(h.at));
        li.appendChild(el("time", "", when));
        li.appendChild(el("span", "", h.summary + (h.by && h.by !== "Backstage" ? " (automatic)" : "")));
        if (h.url) { const a = el("a", "bs-link", "commit"); a.href = h.url; a.target = "_blank"; a.rel = "noopener"; li.appendChild(a); }
        ul.appendChild(li);
      });
    }
    drawHistory(info.history);
    draw();

    go.addEventListener("click", async function () {
      const s = draw();
      if (go.disabled) return;
      publishing = true; draw();
      const out = await goLive(target, {
        send: function () { return B.rpc("status.set", s); },
        url: "/data/status.json", check: function (j) { return sameStatus(j, s); }, see: "/about",
        saved: function (o) { live.state = s.state; live.until = s.until; live.note = s.note; if (o.history) drawHistory(o.history); },
      });
      publishing = false; draw();
      if (out && out.live) {
        q(".bs-light").classList.remove("flash"); void q(".bs-light").offsetWidth; q(".bs-light").classList.add("flash");
        loadStatus();
        toast("Live: " + statusText(s) + ".");
      }
    });
    return w;
  }

  // ---------- going live: shared by every app that publishes ----------
  const STEPS = '<ol class="bs-steps" hidden><li data-step="save">Saving to GitHub</li><li data-step="build">Vercel builds the site</li><li data-step="live">Live on charlestoriola.com</li></ol>';
  // o: send() -> server reply, url + check(json, reply) to spot the live copy, see (link), saved(reply)
  async function goLive(root, o) {
    const ol = root.querySelector(".bs-steps");
    function step(name, state, extra) {
      const li = ol.querySelector('[data-step="' + name + '"]');
      li.className = state;
      const old = li.querySelector(".bs-step-extra"); if (old) old.remove();
      if (extra) { extra.classList.add("bs-step-extra"); li.appendChild(extra); }
    }
    const link = function (text, href) { const a = el("a", "bs-link", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
    ol.hidden = false;
    ol.querySelectorAll("li").forEach(function (li) { li.className = ""; const x = li.querySelector(".bs-step-extra"); if (x) x.remove(); });
    step("save", "doing");
    let out;
    try { out = await o.send(); } catch (e) { step("save", "failed", el("span", "", e.message)); B.sound("error"); return null; }
    if (out.unchanged) { ol.hidden = true; toast("Nothing to change: the site already says that."); return out; }
    step("save", "done", out.url ? link("commit", out.url) : null);
    if (o.saved) o.saved(out);
    step("build", "doing", el("span", "", "usually under a minute"));
    const ok = await waitFor(o.url, function (j) { return o.check(j, out); });
    if (!ok) { step("build", "slow", el("span", "", "taking longer than usual; it'll show up shortly")); return out; }
    step("build", "done");
    step("live", "done", link("see it", o.see));
    B.sound("unlock");
    out.live = true;
    return out;
  }
  // Poll a published file until it matches (Vercel takes ~30-60 s to rebuild)
  async function waitFor(url, test) {
    const deadline = Date.now() + 5 * 60e3;
    while (Date.now() < deadline) {
      try { if (test(await (await fetch(url + "?t=" + Date.now(), { cache: "no-store" })).json())) return true; } catch (e) {}
      await new Promise(function (r) { setTimeout(r, 4000); });
    }
    return false;
  }

  // ---------- the Logo wall app ----------
  // New logos are trimmed and shrunk here, in the browser, before they're sent
  function trimBox(ctx, W, H) {
    const d = ctx.getImageData(0, 0, W, H).data;
    const at = function (x, y) { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
    const corner = at(0, 0), clear = corner[3] < 10;
    const isContent = clear
      ? function (i) { return d[i + 3] >= 10; }
      : function (i) { return d[i + 3] < 250 || Math.abs(d[i] - corner[0]) > 24 || Math.abs(d[i + 1] - corner[1]) > 24 || Math.abs(d[i + 2] - corner[2]) > 24; };
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (isContent((y * W + x) * 4)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return { x: 0, y: 0, w: W, h: H };
    const pad = 2;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  const toBlob = (c, type, q) => new Promise(function (r) { c.toBlob(r, type, q); });
  const toBase64 = (blob) => new Promise(function (r, j) { const f = new FileReader(); f.onload = function () { r(String(f.result).split(",")[1]); }; f.onerror = j; f.readAsDataURL(blob); });
  async function shrinkLogo(file) {
    if (!/^image\/(png|jpeg|webp|svg\+xml|gif|avif)$/.test(file.type)) throw new Error(file.name + " isn't a PNG, JPG, WebP or SVG.");
    if (file.size > 15e6) throw new Error(file.name + " is over 15 MB.");
    const src = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = src;
      try { await img.decode(); } catch (e) { throw new Error("Couldn't open " + file.name + "."); }
      const w = img.naturalWidth || 600, h = img.naturalHeight || 240;
      const k = file.type === "image/svg+xml" ? 1200 / Math.max(w, h) : Math.min(1, 1600 / Math.max(w, h));
      const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      const work = document.createElement("canvas"); work.width = W; work.height = H;
      const wc = work.getContext("2d", { willReadFrequently: true }); wc.drawImage(img, 0, 0, W, H);
      const box = trimBox(wc, W, H);
      const s = Math.min(1, 120 / box.h, 600 / box.w);
      const out = document.createElement("canvas"); out.width = Math.max(8, Math.round(box.w * s)); out.height = Math.max(8, Math.round(box.h * s));
      const oc = out.getContext("2d"); oc.imageSmoothingQuality = "high";
      oc.drawImage(work, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
      let blob = await toBlob(out, "image/webp", 0.9);
      if (!blob || blob.type !== "image/webp") blob = await toBlob(out, "image/png"); // Safari can't make WebP
      return { blob: blob, width: out.width, height: out.height, url: URL.createObjectURL(blob), base64: await toBase64(blob) };
    } finally { URL.revokeObjectURL(src); }
  }
  const niceName = (filename) => filename.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").replace(/\b(logo|final|copy|v\d+)\b/gi, "").replace(/\s+/g, " ").trim()
    .replace(/\b\w/g, function (c) { return c.toUpperCase(); }) || "New logo";
  // wide logos sit smaller, square ones bigger (fitted to the current five)
  const startSize = (w, h) => Math.round(Math.min(64, Math.max(28, 58 / Math.pow(w / h, 0.35))));

  async function openLogos() {
    const w = appWindow("logos", "Logo wall", "grid", '<div class="bs-soon"><p class="bs-loading">Loading logos…</p></div>');
    if (w._built) return w;
    w._built = true;
    const target = w.querySelector(".window-body");
    let info;
    try { info = await B.rpc("logos.get"); } catch (e) { target.innerHTML = '<div class="bs-soon"><p>' + esc(e.message) + "</p></div>"; return w; }
    const L = info.limits;
    let live = [], wall = [], down = [], keySeq = 0, busy = false;
    function load(data) {
      live = data.clients.map(function (c) { return { name: c.name, h: c.h, src: c.src }; });
      wall = data.clients.map(function (c) { return { key: ++keySeq, name: c.name, h: c.h, src: c.src, url: c.src, width: c.width, height: c.height }; });
      down = (data.bin || []).map(function (c) { return { key: ++keySeq, name: c.name, h: c.h, src: c.src, url: c.src, width: c.width, height: c.height, binned: true }; });
    }
    load(info);

    target.innerHTML =
      '<div class="bs-logo-app">' +
      '<div class="bs-logo-preview"><p>Brands I\'ve designed, built and filmed for</p><ul></ul><span>Home page preview</span></div>' +
      '<ul class="bs-logo-cards" aria-label="Logos, in order"></ul>' +
      '<label class="bs-drop"><input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple class="sr-only">' +
      '<b>+ Add a logo</b><span>PNG, JPG, WebP or SVG. Drop files here or click. Backstage trims and shrinks them.</span></label>' +
      '<div class="bs-taken" hidden><h4>Taken down</h4><ul></ul></div>' +
      '<div class="bs-go-row"><button type="button" class="bs-btn st-go">Make it live</button><span class="st-same"></span></div>' +
      STEPS +
      '<div class="bs-history"><h4>Recent changes</h4><ul></ul></div></div>';
    const q = (sel) => target.querySelector(sel);
    const cards = q(".bs-logo-cards"), go = q(".st-go");

    function payload() { return wall.map(function (c) { return c.upload ? { name: c.name.trim(), h: c.h, upload: { base64: c.upload } } : { name: c.name.trim(), h: c.h, src: c.src }; }); }
    function changed() {
      if (wall.some(function (c) { return c.upload; })) return true;
      return JSON.stringify(payload()) !== JSON.stringify(live);
    }
    function drawPreview() {
      const ul = q(".bs-logo-preview ul"); ul.innerHTML = "";
      wall.forEach(function (c) {
        const li = el("li"), img = el("img"); img.src = c.url; img.alt = c.name; img.style.setProperty("--h", c.h + "px");
        li.appendChild(img); ul.appendChild(li);
      });
    }
    function drawState() {
      const empty = wall.some(function (c) { return !c.name.trim(); });
      go.disabled = busy || !changed() || !wall.length || empty;
      q(".st-same").textContent = busy ? "" : !wall.length ? "Keep at least one logo." : empty ? "Every logo needs a name." : !changed() ? "That's what the home page shows now." : wall.length + " logos";
    }
    function move(i, to) {
      if (to < 0 || to >= wall.length || to === i) return;
      const item = wall.splice(i, 1)[0]; wall.splice(to, 0, item); draw();
      const g = cards.querySelector('[data-key="' + item.key + '"] .bs-grip'); if (g) g.focus();
    }
    function card(c, i) {
      const li = el("li", "bs-logo-card" + (c.upload ? " is-new" : "")); li.dataset.key = c.key;
      const grip = el("button", "bs-grip"); grip.type = "button"; grip.setAttribute("aria-label", "Move " + c.name + ". Use the up and down arrow keys.");
      grip.innerHTML = "<i></i><i></i><i></i>";
      const thumb = el("span", "bs-logo-thumb"); const img = el("img"); img.src = c.url; img.alt = ""; thumb.appendChild(img);
      const name = el("input", "bs-logo-name"); name.type = "text"; name.value = c.name; name.maxLength = 60; name.setAttribute("aria-label", "Name"); name.placeholder = "Name";
      const size = el("label", "bs-logo-size"); const r = el("input"); r.type = "range"; r.min = L.hMin; r.max = L.hMax; r.value = c.h; r.setAttribute("aria-label", "Size of " + c.name);
      const out = el("output", "", c.h + "px"); size.appendChild(r); size.appendChild(out);
      const del = el("button", "bs-logo-del"); del.type = "button"; del.setAttribute("aria-label", "Take " + c.name + " down");
      del.innerHTML = '<span data-px="close" data-scale="1"></span>';
      [grip, thumb, name, size, del].forEach(function (n) { li.appendChild(n); });
      if (c.upload) li.appendChild(el("em", "bs-new", "new"));
      name.addEventListener("input", function () { c.name = name.value; drawPreview(); drawState(); });
      r.addEventListener("input", function () { c.h = +r.value; out.textContent = c.h + "px"; drawPreview(); drawState(); });
      del.addEventListener("click", function () {
        wall.splice(wall.indexOf(c), 1);
        if (!c.upload) down.unshift(c); // new uploads just go
        B.sound("bin"); draw();
      });
      grip.addEventListener("keydown", function (e) {
        const at = wall.indexOf(c);
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); move(at, at - 1); }
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); move(at, at + 1); }
      });
      // drag by the grip to reorder
      grip.addEventListener("pointerdown", function (e) {
        e.preventDefault(); grip.setPointerCapture(e.pointerId); li.classList.add("dragging");
        const onMove = function (ev) {
          const others = Array.prototype.slice.call(cards.children).filter(function (x) { return x !== li; });
          let to = others.length;
          for (let k = 0; k < others.length; k++) { const b = others[k].getBoundingClientRect(); if (ev.clientY < b.top + b.height / 2) { to = k; break; } }
          const from = wall.indexOf(c);
          if (to !== from) { wall.splice(from, 1); wall.splice(to, 0, c); cards.insertBefore(li, others[to] || null); drawPreview(); drawState(); }
        };
        const onUp = function () { grip.removeEventListener("pointermove", onMove); grip.removeEventListener("pointerup", onUp); li.classList.remove("dragging"); B.sound("pop"); };
        grip.addEventListener("pointermove", onMove); grip.addEventListener("pointerup", onUp);
      });
      return li;
    }
    function drawDown() {
      const box = q(".bs-taken"), ul = box.querySelector("ul"); ul.innerHTML = "";
      box.hidden = !down.length;
      down.forEach(function (c) {
        const li = el("li"); const img = el("img"); img.src = c.url; img.alt = "";
        li.appendChild(img); li.appendChild(el("span", "", c.name + (c.binned ? "" : " (until you make it live)")));
        const b = el("button", "bs-link", "Put back"); b.type = "button";
        b.addEventListener("click", function () { down.splice(down.indexOf(c), 1); wall.push(c); B.sound("pop"); draw(); });
        li.appendChild(b); ul.appendChild(li);
      });
    }
    function drawHistory(list) {
      const ul = q(".bs-history ul"); ul.innerHTML = "";
      if (!list.length) { ul.appendChild(el("li", "bs-fine", "Nothing yet. Your changes will be listed here.")); return; }
      list.forEach(function (h) {
        const li = el("li");
        li.appendChild(el("time", "", new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(h.at))));
        li.appendChild(el("span", "", h.summary));
        if (h.url) { const a = el("a", "bs-link", "commit"); a.href = h.url; a.target = "_blank"; a.rel = "noopener"; li.appendChild(a); }
        ul.appendChild(li);
      });
    }
    function draw() {
      cards.innerHTML = ""; wall.forEach(function (c, i) { cards.appendChild(card(c, i)); });
      PX.renderIcons(cards); drawPreview(); drawDown(); drawState();
    }

    async function add(files) {
      const room = L.uploads - wall.filter(function (c) { return c.upload; }).length;
      const list = Array.prototype.slice.call(files).slice(0, Math.max(0, room));
      if (files.length > list.length) toast("Up to " + L.uploads + " new logos at a time.");
      for (const f of list) {
        if (wall.length >= L.logos) { toast("That's " + L.logos + " logos, the most the wall takes."); break; }
        try {
          const s = await shrinkLogo(f);
          wall.push({ key: ++keySeq, name: niceName(f.name), h: startSize(s.width, s.height), url: s.url, upload: s.base64, width: s.width, height: s.height });
          B.sound("pop"); draw();
          const n = cards.lastChild.querySelector(".bs-logo-name"); n.focus(); n.select();
        } catch (e) { fail(e); }
      }
    }
    const input = q(".bs-drop input");
    input.addEventListener("change", function () { add(input.files); input.value = ""; });
    const drop = q(".bs-drop");
    ["dragenter", "dragover"].forEach(function (t) { w.addEventListener(t, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); drop.classList.add("hot"); } }); });
    ["dragleave", "drop"].forEach(function (t) { w.addEventListener(t, function () { drop.classList.remove("hot"); }); });
    w.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); add(e.dataTransfer.files); } });

    go.addEventListener("click", async function () {
      if (go.disabled) return;
      busy = true; drawState();
      const out = await goLive(target, {
        send: function () { return B.rpc("logos.save", { items: payload() }); },
        url: "/data/clients.json", see: "/#work",
        check: function (j, o) { return JSON.stringify(j) === JSON.stringify(o.clients); },
        saved: function () {},
      });
      busy = false;
      if (out && !out.unchanged) {
        try { const fresh = await B.rpc("logos.get"); load(fresh); drawHistory(fresh.history); } catch (e) {}
        draw(); refreshSummary();
        if (out.live) toast("Live: the logo wall is updated.");
      } else drawState();
    });
    // from the Bin: move a taken-down logo back onto the wall (not live until Make it live)
    w._putBack = function (src) {
      const c = down.find(function (x) { return x.src === src; });
      if (!c) return;
      down.splice(down.indexOf(c), 1); wall.push(c); B.sound("pop"); draw();
      toast(c.name + " is back on the wall. Make it live when you're ready.");
    };
    drawHistory(info.history);
    draw();
    return w;
  }

  // ---------- the Kind words app ----------
  const fmtDay = (ms) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date(ms));
  const whoLine = (w) => [w.role, w.company].filter(Boolean).join(", ");
  function inviteMessage(name, company, link) {
    const first = String(name || "").trim().split(" ")[0];
    return "Hi " + (first || "there") + ", I hope you're well. I'm adding a few words from clients to my website, and I'd love a line or two from you about " +
      (company ? "the work we did together for " + company : "working together") + ".\n\nIt takes about two minutes: " + link + "\n\nOne to three sentences is plenty, and the link works once. Thank you!\n\nCharles";
  }
  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); toast(what + " copied."); B.sound("pop"); }
    catch (e) { toast("Couldn't copy. Select it and copy by hand."); }
  }

  // a burst of pixel cursors the first time something is approved each session
  let celebrated = false;
  function swarm(at) {
    if (celebrated || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    celebrated = true;
    const c = el("canvas", "bs-swarm"); document.body.appendChild(c);
    const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    c.width = W * dpr; c.height = H * dpr; const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingEnabled = false;
    const rows = PX.ICONS.arrowCursor, S = 2, inks = ["#ffffff", "#ffe26b", "#bff0a8", "#b3c8ff", "#ffb8cb"];
    const sprites = inks.map(function (ink) {
      const sp = document.createElement("canvas"); sp.width = rows[0].length * S; sp.height = rows.length * S;
      const x = sp.getContext("2d");
      rows.forEach(function (r, y) { for (let i = 0; i < r.length; i++) if (r[i] !== ".") { x.fillStyle = r[i] === "#" ? "#111" : ink; x.fillRect(i * S, y * S, S, S); } });
      return sp;
    });
    const N = small() ? 50 : 90, birds = [];
    for (let i = 0; i < N; i++) {
      const edge = Math.random() * 4 | 0, sx = edge === 0 ? -20 : edge === 1 ? W + 20 : Math.random() * W, sy = edge === 2 ? -30 : edge === 3 ? H + 30 : Math.random() * H;
      const ang = Math.random() * Math.PI * 2, out = 120 + Math.random() * 220;
      birds.push({ sx: sx, sy: sy, ex: at.x + Math.cos(ang) * out, ey: at.y + Math.sin(ang) * out, d: Math.random() * 350, sp: sprites[i % sprites.length] });
    }
    const t0 = performance.now(), T = 1700;
    (function frame(now) {
      const t = now - t0; g.clearRect(0, 0, W, H);
      birds.forEach(function (b) {
        const k = Math.min(1, Math.max(0, (t - b.d) / (T - 450)));
        // fly in to the card, then spill outwards and fade
        const inK = Math.min(1, k * 1.8), e1 = 1 - Math.pow(1 - inK, 3);
        let x = b.sx + (at.x - b.sx) * e1, y = b.sy + (at.y - b.sy) * e1;
        if (k > 0.55) { const o = (k - 0.55) / 0.45, e2 = 1 - Math.pow(1 - o, 2); x = at.x + (b.ex - at.x) * e2; y = at.y + (b.ey - at.y) * e2; g.globalAlpha = 1 - o; } else g.globalAlpha = 1;
        if (k > 0) g.drawImage(b.sp, x | 0, y | 0);
      });
      if (t < T + 400) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }

  async function openKind() {
    const w = appWindow("kind", "Kind words", "bubble", '<div class="bs-soon"><p class="bs-loading">Gathering kind words…</p></div>');
    if (w._built) return w;
    w._built = true;
    const target = w.querySelector(".window-body");
    let data, tab = "pending", busy = false, editing = null;
    async function load() { data = await B.rpc("kind.list"); }
    try { await load(); } catch (e) { target.innerHTML = '<div class="bs-soon"><p>' + esc(e.message) + "</p></div>"; return w; }
    const L = data.limits;
    if (!data.words.some(function (x) { return x.status === "pending"; }) && data.words.some(function (x) { return x.status === "live"; })) tab = "live";

    target.innerHTML =
      '<div class="bs-kind">' +
      '<div class="bs-kind-top"><div class="bs-tabs" role="tablist" aria-label="Kind words"></div><span class="bs-grow"></span>' +
      '<button type="button" class="bs-btn bs-btn-quiet k-invite">+ Invite a client</button><button type="button" class="bs-link k-add">Add one yourself</button></div>' +
      '<div class="bs-kind-panel" hidden></div>' + STEPS +
      '<div class="bs-kind-grid"></div>' +
      '<div class="bs-kind-links"><h4>Invite links</h4><ul></ul></div></div>';
    const q = (sel) => target.querySelector(sel);
    const panel = q(".bs-kind-panel"), grid = q(".bs-kind-grid");
    const TABS = [["pending", "New"], ["live", "On the site"], ["hidden", "Hidden"]];

    function drawTabs() {
      const box = q(".bs-tabs"); box.innerHTML = "";
      TABS.forEach(function (t) {
        const n = data.words.filter(function (x) { return x.status === t[0]; }).length;
        const b = el("button", "bs-tab" + (t[0] === "pending" && n ? " has-new" : ""));
        b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(tab === t[0])); b.tabIndex = tab === t[0] ? 0 : -1;
        b.appendChild(document.createTextNode(t[1] + " ")); b.appendChild(el("span", "", String(n)));
        b.addEventListener("click", function () { tab = t[0]; editing = null; draw(); });
        b.addEventListener("keydown", function (e) {
          const i = TABS.findIndex(function (x) { return x[0] === tab; }), d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!d) return; e.preventDefault(); tab = TABS[(i + d + 3) % 3][0]; editing = null; draw(); q('.bs-tab[aria-selected="true"]').focus();
        });
        box.appendChild(b);
      });
    }

    function button(text, cls, run) { const b = el("button", cls || "bs-link", text); b.type = "button"; b.addEventListener("click", run); return b; }
    function wordsFields(w, onSave, onCancel, saveLabel) {
      const f = el("form", "bs-kedit"); f.noValidate = true;
      f.innerHTML = '<label class="bs-field"><span>Words <em class="k-count"></em></span><textarea class="k-quote" rows="5"></textarea></label>' +
        '<div class="bs-kedit-row"><label class="bs-field"><span>Name</span><input class="k-name"></label><label class="bs-field"><span>Role</span><input class="k-role"></label></div>' +
        '<label class="bs-field"><span>Company</span><input class="k-company"></label>' +
        '<label class="bs-kcheck"><input type="checkbox" class="k-show"> Show their name' + (w.photo ? " and photo" : "") + "</label>" +
        '<div class="bs-kedit-go"></div>';
      const qq = (s2) => f.querySelector(s2);
      qq(".k-quote").value = w.quote || ""; qq(".k-name").value = w.name || ""; qq(".k-role").value = w.role || ""; qq(".k-company").value = w.company || "";
      qq(".k-show").checked = w.showName !== false;
      ["k-name", "k-role", "k-company"].forEach(function (k) { qq("." + k).maxLength = L.field; });
      const count = function () { qq(".k-count").textContent = qq(".k-quote").value.length + "/" + L.quote; qq(".k-count").classList.toggle("over", qq(".k-quote").value.length > L.quote); };
      qq(".k-quote").addEventListener("input", count); count();
      const go = qq(".bs-kedit-go");
      go.appendChild(button(saveLabel || "Save", "bs-btn", function () { f.requestSubmit(); }));
      go.appendChild(button("Cancel", "bs-link", onCancel));
      if (w.original && w.edited !== undefined) {
        const orig = el("details", "bs-korig"); orig.appendChild(el("summary", "", "Their original words"));
        orig.appendChild(el("p", "", w.original.quote));
        orig.appendChild(el("p", "bs-fine", [w.original.name, w.original.role, w.original.company].filter(Boolean).join(" · ")));
        orig.appendChild(button("Put their wording back", "bs-link", function () { qq(".k-quote").value = w.original.quote; qq(".k-name").value = w.original.name; qq(".k-role").value = w.original.role; qq(".k-company").value = w.original.company; count(); }));
        f.appendChild(orig);
      }
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        onSave({ quote: qq(".k-quote").value, name: qq(".k-name").value, role: qq(".k-role").value, company: qq(".k-company").value, showName: qq(".k-show").checked });
      });
      return f;
    }

    // run a change that may publish; follow it to the live site when it does
    async function act(action, payload, check, okText, card) {
      if (busy) return; busy = true; draw();
      const out = await goLive(target, {
        send: function () { return B.rpc(action, payload); },
        url: "/data/testimonials.json", see: "/", check: check, saved: function () {},
      });
      busy = false;
      if (out) {
        try { await load(); } catch (e) {}
        editing = null; draw(); refreshSummary();
        if (out.unchanged === true && !out.sha) { q(".bs-steps").hidden = true; toast(okText.replace(/^Live: /, "")); }
        else if (out.live) toast(okText);
      } else draw();
      return out;
    }

    function card(w) {
      const art = el("article", "bs-kcard is-" + w.status);
      if (editing === w.id) {
        art.classList.add("editing");
        art.appendChild(wordsFields(w, function (v) {
          act("kind.edit", Object.assign({ id: w.id }, v), function (j) { return j.some(function (x) { return x.id === w.id && x.quote === v.quote.trim(); }); },
            w.status === "live" ? "Live: the edit is on the site." : "Saved.");
        }, function () { editing = null; draw(); }, w.status === "live" ? "Save and make it live" : "Save"));
        return art;
      }
      const bq = el("blockquote"); w.quote.split(/\n\s*\n/).forEach(function (p) { bq.appendChild(el("p", "", p)); }); art.appendChild(bq);
      const who = el("p", "bs-kwho");
      if (w.photo) { const img = el("img"); img.src = w.photo.src || w.photo.data; img.alt = ""; who.appendChild(img); }
      const nm = el("span"); nm.appendChild(el("b", "", w.name)); if (whoLine(w)) nm.appendChild(el("small", "", whoLine(w))); who.appendChild(nm);
      art.appendChild(who);
      const meta = [];
      meta.push(w.source === "manual" ? "Added by you" : "From their link");
      meta.push(fmtDay(w.status === "live" && w.approvedAt ? w.approvedAt : w.createdAt));
      if (w.showName === false) meta.push("name hidden");
      if (w.edited) meta.push("edited");
      if (w.featured) meta.push("★ featured");
      art.appendChild(el("p", "bs-kmeta", meta.join(" · ")));
      const acts = el("div", "bs-kacts");
      const approve = function () {
        const r = art.getBoundingClientRect();
        act("kind.approve", { id: w.id }, function (j) { return j.some(function (x) { return x.id === w.id; }); }, "Live: kind words from " + w.name + " are on the site.")
          .then(function (out) {
            if (!out || !out.sha) return;
            swarm({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
            if (!data.words.some(function (x) { return x.status === tab; })) { tab = "live"; draw(); }
          });
      };
      if (w.status !== "live") acts.appendChild(button("Approve and make it live", "bs-btn", approve));
      acts.appendChild(button("Edit", "bs-link", function () { editing = w.id; draw(); }));
      if (w.status === "live") {
        // featured: floats behind you in the home page hero (4 at most)
        const nFeat = data.words.filter(function (x) { return x.featured; }).length;
        const fb = button(w.featured ? "Featured in the hero · unfeature" : "Feature in the hero", "bs-btn bs-btn-quiet bs-kfeat" + (w.featured ? " is-on" : ""), function () {
          if (!w.featured && nFeat >= 4) { toast("Four is the most that fit around you. Unfeature one first."); return; }
          const on = !w.featured;
          act("kind.feature", { id: w.id, on: on }, function (j) { return j.some(function (x) { return x.id === w.id && !!x.featured === on; }); },
            on ? "Live: a cursor now carries it out of your phone." : "Live: it's no longer in the hero (still in the list below).");
        });
        fb.title = w.featured ? "Stop floating it behind you on the home page" : nFeat >= 4 ? "Four are featured already" : "Float it behind you on the home page (" + nFeat + " of 4 featured)";
        acts.insertBefore(fb, acts.firstChild);
      }
      if (w.status === "live") acts.appendChild(button("Take it off the site", "bs-link", function () {
        act("kind.hide", { id: w.id }, function (j) { return !j.some(function (x) { return x.id === w.id; }); }, "Live: it's off the site, and kept under Hidden.");
      }));
      if (w.status === "pending") acts.appendChild(button("Hide", "bs-link", function () { act("kind.hide", { id: w.id }, null, "Moved to Hidden."); }));
      acts.appendChild(button("Bin", "bs-link bs-danger", function () {
        const wasLive = w.status === "live";
        act("kind.remove", { id: w.id }, function (j) { return !j.some(function (x) { return x.id === w.id; }); }, wasLive ? "Live: it's off the site and in the Bin." : "In the Bin for 30 days.").then(function () { B.sound("bin"); });
      }));
      art.appendChild(acts);
      acts.querySelectorAll("button").forEach(function (b) { b.disabled = busy; });
      return art;
    }

    function drawGrid() {
      grid.innerHTML = "";
      const list = data.words.filter(function (x) { return x.status === tab; });
      if (!list.length) {
        const msg = tab === "pending"
          ? (data.invites.some(function (i) { return i.state === "open"; }) ? "Nothing new yet. Your invite links are out; their words will land here." : "Nothing new. Invite a client and their words will land here.")
          : tab === "live" ? "Nothing on the site yet. Approve something from New." : "Nothing hidden.";
        grid.appendChild(el("p", "bs-kempty", msg)); return;
      }
      list.forEach(function (x) { grid.appendChild(card(x)); });
    }
    function drawLinks() {
      const ul = q(".bs-kind-links ul"); ul.innerHTML = "";
      q(".bs-kind-links").hidden = !data.invites.length;
      data.invites.slice(0, 12).forEach(function (i) {
        const li = el("li", "is-" + i.state);
        li.appendChild(el("i"));
        li.appendChild(el("span", "", i.name + (i.company ? " · " + i.company : "")));
        li.appendChild(el("small", "", i.state === "open" ? "Waiting · works until " + fmtDay(i.expiresAt) : i.state === "used" ? "Used " + fmtDay(i.usedAt) : "Expired " + fmtDay(i.expiresAt)));
        if (i.state === "open") li.appendChild(button("Cancel link", "bs-link", async function () {
          if (!window.confirm("Cancel the link for " + i.name + "? It will stop working.")) return;
          try { await B.rpc("kind.revoke", { id: i.id }); await load(); draw(); toast("Link cancelled."); } catch (e) { fail(e); }
        }));
        ul.appendChild(li);
      });
    }
    function draw() { drawTabs(); drawGrid(); drawLinks(); }

    // + Invite a client: name and company -> a private link and a message to send with it
    function openInvite() {
      panel.hidden = false; panel.innerHTML = "";
      const f = el("form", "bs-kinvite"); f.noValidate = true;
      f.innerHTML = '<h4>Invite a client</h4><div class="bs-kedit-row"><label class="bs-field"><span>Their name</span><input class="k-iname" placeholder="e.g. Ada Obi" autocomplete="off"></label>' +
        '<label class="bs-field"><span>Company <em>optional</em></span><input class="k-icompany" placeholder="e.g. FIPCO" autocomplete="off"></label></div>' +
        '<div class="bs-kedit-go"></div>';
      const go = f.querySelector(".bs-kedit-go");
      go.appendChild(button("Make the link", "bs-btn", function () { f.requestSubmit(); }));
      go.appendChild(button("Cancel", "bs-link", function () { panel.hidden = true; }));
      f.addEventListener("submit", async function (e) {
        e.preventDefault();
        const name = f.querySelector(".k-iname").value, company = f.querySelector(".k-icompany").value;
        let out;
        try { out = await B.rpc("kind.invite", { name: name, company: company }); } catch (err) { return fail(err); }
        data.invites.unshift(out.invite); drawLinks();
        panel.innerHTML = "";
        const box = el("div", "bs-kinvite");
        box.appendChild(el("h4", "", "Link for " + out.invite.name));
        const row = el("div", "bs-klink"); const inp = el("input"); inp.readOnly = true; inp.value = out.link; row.appendChild(inp);
        row.appendChild(button("Copy link", "bs-btn", function () { copy(out.link, "Link"); })); box.appendChild(row);
        box.appendChild(el("p", "bs-fine", "It works once and expires in " + L.inviteDays + " days. Only you see it, right now: Backstage keeps no copy, so copy it before you close this."));
        const lab = el("label", "bs-field"); lab.appendChild(el("span", "", "A message to send with it (edit away)"));
        const ta = el("textarea", "k-msg"); ta.rows = 7; ta.value = inviteMessage(out.invite.name, out.invite.company, out.link); lab.appendChild(ta); box.appendChild(lab);
        const go2 = el("div", "bs-kedit-go");
        go2.appendChild(button("Copy message", "bs-btn", function () { copy(ta.value, "Message"); }));
        go2.appendChild(button("Done", "bs-link", function () { panel.hidden = true; }));
        box.appendChild(go2); panel.appendChild(box);
        inp.focus(); inp.select(); B.sound("unlock");
      });
      panel.appendChild(f);
      f.querySelector(".k-iname").focus();
    }
    // Add one yourself: words a client sent another way
    function openAdd() {
      panel.hidden = false; panel.innerHTML = "";
      panel.appendChild(el("h4", "", "Add kind words yourself"));
      panel.appendChild(el("p", "bs-fine", "For words a client sent you by WhatsApp or email. Check they're happy to be quoted. It lands in New, ready to approve."));
      panel.appendChild(wordsFields({ quote: "", name: "", role: "", company: "", showName: true }, async function (v) {
        try { await B.rpc("kind.add", v); await load(); tab = "pending"; panel.hidden = true; draw(); refreshSummary(); toast("Added to New."); B.sound("pop"); } catch (e) { fail(e); }
      }, function () { panel.hidden = true; }, "Add to New"));
      panel.querySelector(".k-quote").focus();
    }
    q(".k-invite").addEventListener("click", openInvite);
    q(".k-add").addEventListener("click", openAdd);
    w._reload = async function () { try { await load(); draw(); } catch (e) {} };
    draw();
    return w;
  }

  // ---------- the Mailbox app ----------
  const FOLDERS = [["inbox", "Inbox"], ["starred", "Starred"], ["archived", "Archived"], ["spam", "Spam"]];
  const inFolder = (m, f) => f === "inbox" ? !m.archived && !m.spam : f === "starred" ? m.starred && !m.spam : f === "archived" ? m.archived && !m.spam : m.spam;
  function when(ms) {
    const d = new Date(ms), now = new Date();
    const opts = Math.abs(now - d) < 864e5 && d.getDate() === now.getDate() ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" };
    return new Intl.DateTimeFormat("en-GB", Object.assign({ timeZone: "Africa/Lagos" }, opts)).format(d);
  }
  function replyLink(m) {
    const quoted = m.message.split("\n").map(function (l) { return "> " + l; }).join("\n");
    const sent = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(m.createdAt));
    return "mailto:" + encodeURIComponent(m.email) + "?subject=" + encodeURIComponent("Re: your message about " + m.topicLabel.toLowerCase()) +
      "&body=" + encodeURIComponent("Hi " + m.name.split(" ")[0] + ",\n\n\n\nCharles\n\nOn " + sent + ", you wrote:\n" + quoted);
  }

  async function openMail() {
    const w = appWindow("mail", "Mailbox", "mail", '<div class="bs-soon"><p class="bs-loading">Opening the mailbox…</p></div>');
    if (w._built) return w;
    w._built = true;
    const target = w.querySelector(".window-body");
    let list = [], folder = "inbox", openId = null, search = "";
    async function load() { list = (await B.rpc("mail.list")).messages; }
    try { await load(); } catch (e) { target.innerHTML = '<div class="bs-soon"><p>' + esc(e.message) + "</p></div>"; return w; }

    target.innerHTML =
      '<div class="bs-mail">' +
      '<div class="bs-mail-top"><div class="bs-tabs" role="tablist" aria-label="Folders"></div>' +
      '<label class="bs-mail-search"><span class="sr-only">Search messages</span><input type="search" placeholder="Search" autocomplete="off"></label></div>' +
      '<div class="bs-mail-main"><ul class="bs-mail-list" aria-label="Messages"></ul><div class="bs-mail-read" aria-live="polite"></div></div></div>';
    const q = (sel) => target.querySelector(sel);
    const ul = q(".bs-mail-list"), pane = q(".bs-mail-read");
    q(".bs-mail-search input").addEventListener("input", function (e) { search = e.target.value.trim().toLowerCase(); drawList(); });

    function visible() {
      return list.filter(function (m) {
        if (!inFolder(m, folder)) return false;
        return !search || (m.name + " " + m.email + " " + m.message + " " + m.topicLabel).toLowerCase().indexOf(search) >= 0;
      }).sort(function (a, b) { return (a.read - b.read) || (b.createdAt - a.createdAt); }); // unread first
    }
    function drawTabs() {
      const box = q(".bs-tabs"); box.innerHTML = "";
      FOLDERS.forEach(function (f) {
        const unread = list.filter(function (m) { return inFolder(m, f[0]) && !m.read; }).length;
        const b = el("button", "bs-tab" + (unread && f[0] !== "spam" ? " has-new" : ""));
        b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(folder === f[0])); b.tabIndex = folder === f[0] ? 0 : -1;
        b.appendChild(document.createTextNode(f[1] + (unread ? " " : ""))); if (unread) b.appendChild(el("span", "", String(unread)));
        b.addEventListener("click", function () { folder = f[0]; openId = null; draw(); });
        b.addEventListener("keydown", function (e) {
          const i = FOLDERS.findIndex(function (x) { return x[0] === folder; }), d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!d) return; e.preventDefault(); folder = FOLDERS[(i + d + 4) % 4][0]; openId = null; draw(); q('.bs-tab[aria-selected="true"]').focus();
        });
        box.appendChild(b);
      });
    }
    function drawList() {
      ul.innerHTML = "";
      const rows = visible();
      if (!rows.length) {
        ul.appendChild(el("li", "bs-mail-empty", search ? "Nothing matches that." : folder === "inbox" ? (list.length ? "All caught up." : "No messages yet. They'll arrive here from the form on your About page.") : folder === "spam" ? "No spam. Messages full of links land here, with no email alert." : "Nothing here."));
        return;
      }
      rows.forEach(function (m) {
        const li = el("li"); const b = el("button", "bs-mail-row" + (m.read ? "" : " unread") + (m.id === openId ? " open" : "")); b.type = "button";
        const top = el("span", "bs-mail-row-top"); top.appendChild(el("b", "", m.name)); if (m.starred) top.appendChild(el("i", "bs-star-on", "★")); top.appendChild(el("time", "", when(m.createdAt)));
        b.appendChild(top);
        const sub = el("span", "bs-mail-row-sub"); sub.appendChild(el("em", "", m.topicLabel)); sub.appendChild(document.createTextNode(" " + m.message.replace(/\s+/g, " ").slice(0, 90)));
        b.appendChild(sub);
        b.addEventListener("click", function () { openMessage(m.id); });
        li.appendChild(b); ul.appendChild(li);
      });
    }
    async function setFlags(m, flags, okText) {
      Object.assign(m, flags); draw();
      try { const r = await B.rpc("mail.flag", Object.assign({ id: m.id }, flags)); Object.assign(m, r.message); refreshSummary(); if (okText) toast(okText); }
      catch (e) { fail(e); try { await load(); } catch (x) {} draw(); }
    }
    function drawPane() {
      pane.innerHTML = "";
      const m = list.find(function (x) { return x.id === openId; });
      target.querySelector(".bs-mail").classList.toggle("reading", !!m);
      if (!m) { pane.appendChild(el("p", "bs-mail-hint", list.length ? "Pick a message to read it." : "")); return; }
      const back = el("button", "bs-link bs-mail-back", "← Back"); back.type = "button"; back.addEventListener("click", function () { openId = null; draw(); });
      pane.appendChild(back);
      const head = el("div", "bs-mail-head");
      head.appendChild(el("h3", "", m.name));
      const from = el("p", "bs-fine"); const a = el("a", "bs-link", m.email); a.href = "mailto:" + m.email; from.appendChild(a);
      from.appendChild(document.createTextNode(" · " + m.topicLabel + " · " + new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(m.createdAt))));
      head.appendChild(from); pane.appendChild(head);
      if (m.spam) pane.appendChild(el("p", "bs-mail-spam", "Marked as spam: it had lots of links. No email alert was sent."));
      pane.appendChild(el("div", "bs-mail-body", m.message));
      const acts = el("div", "bs-mail-acts");
      const reply = el("a", "bs-btn", "Reply"); reply.href = replyLink(m); acts.appendChild(reply);
      const btn = function (text, run) { const b = el("button", "bs-link", text); b.type = "button"; b.addEventListener("click", run); acts.appendChild(b); };
      btn(m.starred ? "Unstar" : "Star", function () { setFlags(m, { starred: !m.starred }); });
      if (!m.spam) btn(m.archived ? "Back to Inbox" : "Archive", function () { setFlags(m, { archived: !m.archived }, m.archived ? "Back in the Inbox." : "Archived."); if (!m.archived) { openId = null; draw(); } });
      btn(m.spam ? "Not spam" : "Spam", function () { setFlags(m, { spam: !m.spam }, m.spam ? "Moved to the Inbox." : "Moved to Spam."); openId = null; draw(); });
      btn("Mark unread", function () { setFlags(m, { read: false }); openId = null; draw(); });
      const del = el("button", "bs-link bs-danger", "Bin"); del.type = "button";
      del.addEventListener("click", async function () {
        try { await B.rpc("mail.remove", { id: m.id }); list = list.filter(function (x) { return x.id !== m.id; }); openId = null; draw(); refreshSummary(); B.sound("bin"); toast("In the Bin for 30 days."); } catch (e) { fail(e); }
      });
      acts.appendChild(del);
      pane.appendChild(acts);
    }
    function openMessage(id) {
      openId = id;
      const m = list.find(function (x) { return x.id === id; });
      if (m && !m.read) setFlags(m, { read: true }); else draw();
      const first = pane.querySelector(".bs-mail-back"); if (first && small()) first.focus();
    }
    function draw() { drawTabs(); drawList(); drawPane(); }
    w._reload = async function () { try { await load(); draw(); } catch (e) {} };
    draw();
    return w;
  }

  // ---------- Launchpad: put what you're building in the Spotlight ----------
  const VERDICT = { building: "Building", paused: "Paused", finished: "Looks finished", quiet: "Quiet" };
  const SITE_V = (document.querySelector('link[href*="/assets/css/backstage.css"]') || { href: "" }).href.split("v=")[1] || "";
  function sinceText(iso) {
    const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
    return !(d >= 0) ? "" : d === 0 ? "today" : d === 1 ? "yesterday" : d < 30 ? d + " days ago" : Math.round(d / 30) + (Math.round(d / 30) === 1 ? " month ago" : " months ago");
  }
  function sparkline(weeks) {
    const box = el("span", "bs-spark"); box.setAttribute("aria-hidden", "true");
    const max = Math.max.apply(null, [1].concat(weeks || []));
    (weeks || []).forEach(function (n) { box.appendChild(el("i", "l" + (n ? Math.max(1, Math.ceil((n / max) * 6)) : 0))); });
    return box;
  }

  async function openLaunchpad() {
    const w = appWindow("launchpad", "Launchpad", "rocket", '<div class="bs-soon"><p class="bs-loading">Fuelling up…</p></div>');
    if (w._built) return w;
    w._built = true;
    const target = w.querySelector(".window-body");
    let info;
    try { info = await B.rpc("launchpad.get"); } catch (e) { target.innerHTML = '<div class="bs-soon"><p>' + esc(e.message) + "</p></div>"; w._built = false; return w; }
    const L = info.limits;
    let scan = info.scan, showAll = false, busy = false;

    target.innerHTML =
      '<div class="bs-lp">' +
      '<div class="bs-lp-top">' +
        '<div class="bs-pad" aria-hidden="true"><div class="bs-sky"><i></i><i></i><i></i><i></i><i></i></div><div class="bs-beam"></div>' +
        '<div class="bs-ship"><span data-px="rocket" data-scale="4"></span><b class="bs-flame"><i></i><i></i><i></i></b></div>' +
        '<div class="bs-smoke"><i></i><i></i><i></i><i></i></div><div class="bs-ground"></div></div>' +
        '<div class="bs-lp-now"></div>' +
      "</div>" +
      STEPS +
      '<div class="bs-lp-edit" hidden></div>' +
      '<div class="bs-lp-repos"><div class="bs-lp-head"><h4>Your repos</h4><span class="bs-fine bs-lp-when"></span><button type="button" class="bs-link bs-lp-rescan">Rescan</button></div>' +
        '<ul class="bs-lp-list" aria-label="Repos, most likely in progress first"></ul><button type="button" class="bs-link bs-lp-more" hidden></button></div>' +
      '<div class="bs-history"><h4>Recent launches</h4><ul></ul></div></div>';
    PX.renderIcons(target);
    const q = (sel) => target.querySelector(sel);
    const pad = q(".bs-pad"), edit = q(".bs-lp-edit");
    const phase = function (name) { pad.className = "bs-pad " + name + (info.spotlight && info.spotlight.repo && !name ? " lit" : ""); };

    function drawNow() {
      const box = q(".bs-lp-now"), sp = info.spotlight || {};
      box.innerHTML = "";
      phase("");
      if (!sp.repo) {
        box.appendChild(el("p", "bs-lp-label", "In the Spotlight"));
        box.appendChild(el("h3", "", "Nothing yet"));
        box.appendChild(el("p", "bs-fine", "Pick what you're building from your repos below. It goes on your home page, between the intro and your builds, with its latest commits."));
        return;
      }
      box.appendChild(el("p", "bs-lp-label", "In the Spotlight since " + fmtDay(Date.parse(sp.since + "T12:00:00Z"))));
      box.appendChild(el("h3", "", sp.title));
      box.appendChild(el("p", "bs-fine", sp.pitch));
      const acts = el("div", "bs-lp-acts");
      const ed = el("button", "bs-btn bs-btn-quiet", "Edit"); ed.type = "button";
      ed.addEventListener("click", async function () {
        let r = scan && scan.repos.find(function (x) { return x.name === sp.repo && !x.light; });
        if (!r) { try { r = (await B.rpc("launchpad.repo", { name: sp.repo })).repo; } catch (e) { return fail(e); } }
        openEditor(r, sp);
      });
      const see = el("a", "bs-link", "see it"); see.href = "/#now"; see.target = "_blank"; see.rel = "noopener";
      const down = el("button", "bs-link bs-danger", "Take it down"); down.type = "button";
      down.addEventListener("click", function () {
        if (!window.confirm("Take " + sp.title + " out of the Spotlight? The section disappears from your home page.")) return;
        go(function () { return B.rpc("launchpad.clear"); }, function (j) { return !j.repo; }, "/", "The Spotlight is off.");
      });
      [ed, see, down].forEach(function (n) { acts.appendChild(n); });
      box.appendChild(acts);
    }

    function row(r) {
      const li = el("li", "bs-lp-repo is-" + r.verdict + (info.spotlight && info.spotlight.repo === r.name ? " is-lit" : ""));
      const top = el("div", "bs-lp-repo-top");
      top.appendChild(el("b", "", r.name));
      top.appendChild(el("span", "bs-pill is-" + r.verdict, VERDICT[r.verdict] || r.verdict));
      if (r.private) top.appendChild(el("span", "bs-pill", "private"));
      if (info.spotlight && info.spotlight.repo === r.name) top.appendChild(el("span", "bs-pill is-lit", "in the Spotlight"));
      if (r.weeks) top.appendChild(sparkline(r.weeks));
      li.appendChild(top);
      if (r.light) li.appendChild(el("p", "bs-fine", (r.description ? r.description + " · " : "") + "last push " + sinceText(r.pushedAt)));
      else {
        if (r.description || (r.suggest && r.suggest.pitch)) li.appendChild(el("p", "bs-lp-desc", r.description || r.suggest.pitch));
        li.appendChild(el("p", "bs-fine", r.reasons.join(" · ")));
      }
      const lit = info.spotlight && info.spotlight.repo === r.name;
      const b = el("button", r.light ? "bs-link" : "bs-btn bs-btn-quiet", r.light ? "Take a closer look" : lit ? "Edit" : "Put it in the Spotlight"); b.type = "button";
      b.addEventListener("click", async function () {
        if (!r.light) return openEditor(r, info.spotlight && info.spotlight.repo === r.name ? info.spotlight : null);
        b.disabled = true; b.textContent = "Looking…";
        try { const full = (await B.rpc("launchpad.repo", { name: r.name })).repo; Object.assign(r, full, { light: false }); drawList(); }
        catch (e) { fail(e); b.disabled = false; b.textContent = "Take a closer look"; }
      });
      li.appendChild(b);
      return li;
    }
    function drawList() {
      const ul = q(".bs-lp-list"), more = q(".bs-lp-more");
      ul.innerHTML = "";
      if (!scan) { ul.appendChild(el("li", "bs-fine", "Looking through your repos…")); more.hidden = true; return; }
      q(".bs-lp-when").textContent = "scanned " + (Date.now() - scan.at < 90e3 ? "just now" : sinceText(new Date(scan.at).toISOString()).replace("today", "earlier today"));
      const looked = scan.repos.filter(function (r) { return !r.light; }), rest = scan.repos.filter(function (r) { return r.light; });
      const shown = showAll ? scan.repos : looked.filter(function (r) { return r.verdict !== "finished"; });
      if (!shown.length) ul.appendChild(el("li", "bs-fine", "Nothing looks in progress. Show everything to pick one anyway."));
      shown.forEach(function (r) { ul.appendChild(row(r)); });
      const hidden = scan.repos.length - shown.length;
      more.hidden = !hidden && !showAll;
      more.textContent = showAll ? "Show only what looks in progress" : "Show everything (" + hidden + " more" + (rest.length ? ", including quiet ones" : "") + ")";
    }
    async function runScan(fresh) {
      const btn = q(".bs-lp-rescan"); btn.disabled = true;
      if (fresh || !scan) { scan = null; drawList(); }
      try { scan = await B.rpc("launchpad.scan", { fresh: !!fresh }); } catch (e) { fail(e); q(".bs-lp-list").innerHTML = ""; q(".bs-lp-list").appendChild(el("li", "bs-fine", e.message)); }
      btn.disabled = false; drawList();
    }
    q(".bs-lp-rescan").addEventListener("click", function () { runScan(true); });
    q(".bs-lp-more").addEventListener("click", function () { showAll = !showAll; drawList(); });

    function drawHistory() {
      const ul = q(".bs-history ul"); ul.innerHTML = "";
      if (!info.history.length) { ul.appendChild(el("li", "bs-fine", "Nothing yet. Your launches will be listed here.")); return; }
      info.history.forEach(function (h) {
        const li = el("li");
        li.appendChild(el("time", "", new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(h.at))));
        li.appendChild(el("span", "", h.summary));
        if (h.url) { const a = el("a", "bs-link", "commit"); a.href = h.url; a.target = "_blank"; a.rel = "noopener"; li.appendChild(a); }
        ul.appendChild(li);
      });
    }

    // launch (or take down), with the rocket
    async function go(send, check, see, okText) {
      if (busy) return; busy = true;
      phase("ignite"); B.sound("launch");
      const t0 = Date.now();
      const out = await goLive(target, {
        send: async function () { const o = await send(); await new Promise(function (r) { setTimeout(r, Math.max(0, 900 - (Date.now() - t0))); }); return o; },
        url: "/data/spotlight.json", see: see, check: check,
        saved: function (o) { phase("up"); D.icons.launchpad && D.icons.launchpad.classList.add("flying"); info.spotlight = o.spotlight; if (o.history) info.history = o.history; drawHistory(); setTimeout(function () { if (pad.classList.contains("up")) phase("away"); }, 1400); },
      });
      busy = false;
      if (D.icons.launchpad) D.icons.launchpad.classList.remove("flying");
      if (!out) { phase("fizzle"); setTimeout(function () { phase(""); }, 900); return null; }
      if (out.unchanged) { phase(""); return out; }
      edit.hidden = true; q(".bs-lp-repos").hidden = false;
      if (out.live) {
        phase("land"); B.sound("land"); toast(okText);
        setTimeout(function () { drawNow(); drawList(); }, 1300);
      } else { drawNow(); drawList(); }
      return out;
    }

    // ---- the editor, with a live preview of the section
    function openEditor(r, existing) {
      const sg = r.suggest || {}, ex = existing && existing.repo === r.name ? existing : null;
      const v = {
        title: ex ? ex.title : sg.title || r.name, pitch: ex ? ex.pitch : sg.pitch || "", now: ex ? ex.now : "",
        progress: ex ? ex.progress : sg.progress, next: (ex ? ex.next : sg.next || []).map(function (n) { return { text: n.text, done: !!n.done }; }),
        stack: (ex ? ex.stack : r.stack || []).join(", "), live: ex ? ex.live || "" : r.homepage || "",
        showCode: ex ? !!ex.code || ex.showCode !== false && !r.private : !r.private, showCommits: ex ? ex.showCommits !== false : !r.private,
        started: ex ? ex.started || "" : sg.started || "",
      };
      if (v.progress == null) v.progress = null;
      q(".bs-lp-repos").hidden = true; edit.hidden = false; edit.innerHTML = "";
      const f = el("form", "bs-lp-form"); f.noValidate = true;
      f.innerHTML =
        '<div class="bs-lp-fields">' +
        '<h4>' + esc(r.name) + (r.private ? ' <span class="bs-pill">private</span>' : "") + "</h4>" +
        '<label class="bs-field"><span>Title <em class="c-title"></em></span><input class="f-title" autocomplete="off"></label>' +
        '<label class="bs-field"><span>What it is <em class="c-pitch"></em></span><textarea class="f-pitch" rows="3"></textarea></label>' +
        '<label class="bs-field"><span>Right now <em class="c-now"></em></span><input class="f-now" placeholder="e.g. Wiring up payments, so contributions land on their own" autocomplete="off"></label>' +
        '<div class="bs-lp-chips"></div>' +
        '<div class="bs-field"><span>Progress</span><div class="bs-lp-prog"><label class="bs-kcheck"><input type="checkbox" class="f-showprog"> Show it</label><input type="range" class="f-prog" min="0" max="100" step="5"><output class="o-prog"></output></div></div>' +
        '<div class="bs-field"><span>Next up <em>up to ' + L.next + ', tick what\'s done</em></span><ul class="bs-lp-next"></ul><button type="button" class="bs-link f-addnext">+ Add one</button></div>' +
        '<div class="bs-kedit-row"><label class="bs-field"><span>Stack</span><input class="f-stack" placeholder="TypeScript, Next.js" autocomplete="off"></label>' +
        '<label class="bs-field"><span>Started</span><input type="date" class="f-started"></label></div>' +
        '<label class="bs-field"><span>Preview link <em>optional</em></span><input class="f-live" placeholder="https://" autocomplete="off" inputmode="url"></label>' +
        '<label class="bs-kcheck"><input type="checkbox" class="f-commits"> Show my latest commit messages</label>' +
        '<label class="bs-kcheck"><input type="checkbox" class="f-code"> Link to the code' + (r.private ? " (it's a private repo)" : "") + "</label>" +
        '<div class="bs-kedit-go"><button type="submit" class="bs-btn">Launch to the Spotlight</button><button type="button" class="bs-link f-cancel">Cancel</button></div>' +
        "</div>" +
        '<div class="bs-lp-preview"><div class="bs-lp-ptabs" role="tablist" aria-label="Preview size"><button type="button" role="tab" aria-selected="true" data-w="1200">Laptop</button><button type="button" role="tab" aria-selected="false" data-w="390">Phone</button></div>' +
        '<div class="bs-lp-frame"><iframe title="Preview of the Spotlight on your home page" tabindex="-1"></iframe></div><p class="bs-fine bs-lp-perr"></p></div>';
      edit.appendChild(f);
      const qq = (sel) => f.querySelector(sel);
      qq(".f-title").value = v.title; qq(".f-pitch").value = v.pitch; qq(".f-now").value = v.now;
      qq(".f-title").maxLength = L.title; qq(".f-pitch").maxLength = L.pitch; qq(".f-now").maxLength = L.now;
      qq(".f-showprog").checked = v.progress !== null; qq(".f-prog").value = v.progress === null ? 50 : v.progress;
      qq(".f-stack").value = v.stack; qq(".f-started").value = v.started; qq(".f-live").value = v.live;
      qq(".f-commits").checked = v.showCommits; qq(".f-code").checked = v.showCode && !r.private; qq(".f-code").disabled = !!r.private;
      // "Right now" ideas from the latest commits
      const chips = qq(".bs-lp-chips");
      (r.commits || []).slice(0, 3).forEach(function (c) {
        const b = el("button", "bs-lp-chip", c.msg); b.type = "button"; b.title = "Use this";
        b.addEventListener("click", function () { qq(".f-now").value = c.msg.replace(/\.$/, "").slice(0, L.now); changed(); });
        chips.appendChild(b);
      });
      if (chips.children.length) chips.insertBefore(el("span", "bs-fine", "From your commits:"), chips.firstChild);

      function drawNext() {
        const ul = qq(".bs-lp-next"); ul.innerHTML = "";
        v.next.forEach(function (n, i) {
          const li = el("li"); const cb = el("input"); cb.type = "checkbox"; cb.checked = n.done; cb.setAttribute("aria-label", "Done");
          const t = el("input"); t.value = n.text; t.maxLength = L.nextText; t.setAttribute("aria-label", "Next up " + (i + 1));
          const x = el("button", "bs-link", "Remove"); x.type = "button";
          cb.addEventListener("change", function () { n.done = cb.checked; changed(); });
          t.addEventListener("input", function () { n.text = t.value; changed(); });
          x.addEventListener("click", function () { v.next.splice(i, 1); drawNext(); changed(); });
          [cb, t, x].forEach(function (z) { li.appendChild(z); }); ul.appendChild(li);
        });
        qq(".f-addnext").hidden = v.next.length >= L.next;
      }
      qq(".f-addnext").addEventListener("click", function () { v.next.push({ text: "", done: false }); drawNext(); qq(".bs-lp-next li:last-child input:not([type])").focus(); });
      drawNext();

      function entry() {
        return {
          title: qq(".f-title").value, pitch: qq(".f-pitch").value, now: qq(".f-now").value,
          progress: qq(".f-showprog").checked ? +qq(".f-prog").value : null,
          next: v.next.filter(function (n) { return n.text.trim(); }), stack: qq(".f-stack").value, started: qq(".f-started").value,
          live: qq(".f-live").value, showCommits: qq(".f-commits").checked, showCode: qq(".f-code").checked,
        };
      }
      function counts() {
        qq(".c-title").textContent = qq(".f-title").value.length + "/" + L.title;
        qq(".c-pitch").textContent = qq(".f-pitch").value.length + "/" + L.pitch;
        qq(".c-now").textContent = qq(".f-now").value.length + "/" + L.now;
        qq(".o-prog").textContent = qq(".f-showprog").checked ? qq(".f-prog").value + "%" : "hidden";
        qq(".f-prog").disabled = !qq(".f-showprog").checked;
      }
      // the preview: the server renders the section exactly as it will be, shown in a frame with the site's own styles
      const frame = qq("iframe"), wrap = qq(".bs-lp-frame");
      let width = 1200, timer = 0, seq = 0;
      function fit() {
        const doc = frame.contentDocument; if (!doc || !doc.body) return;
        const k = Math.min(1, wrap.clientWidth / width);
        frame.width = width; frame.height = Math.max(200, doc.documentElement.scrollHeight);
        frame.style.transform = "scale(" + k + ")";
        wrap.style.height = Math.ceil(frame.height * k) + "px";
      }
      async function render() {
        const my = ++seq;
        let out;
        try { out = await B.rpc("launchpad.preview", { entry: entry(), repo: { name: r.name, private: r.private, url: r.url, commits: r.commits, weeks: r.weeks, pushedAt: r.pushedAt } }); qq(".bs-lp-perr").textContent = ""; }
        catch (e) { qq(".bs-lp-perr").textContent = e.message; return; }
        if (my !== seq) return;
        frame.onload = function () { fit(); setTimeout(fit, 400); };
        frame.srcdoc = '<!doctype html><html lang="en" class="js"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
          '<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Silkscreen&family=Young+Serif&display=swap" rel="stylesheet">' +
          '<link rel="stylesheet" href="/assets/css/style.css?v=' + SITE_V + '"></head><body class="spot-preview">' + out.html +
          '<script src="/assets/js/common.js?v=' + SITE_V + '"><\/script><script src="/assets/js/spotlight.js?v=' + SITE_V + '"><\/script></body></html>';
      }
      function changed() { counts(); clearTimeout(timer); timer = setTimeout(render, 350); }
      f.addEventListener("input", changed); f.addEventListener("change", changed);
      qq(".bs-lp-ptabs").addEventListener("click", function (e) {
        const b = e.target.closest("button"); if (!b) return;
        f.querySelectorAll(".bs-lp-ptabs button").forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); });
        width = +b.dataset.w; wrap.classList.toggle("phone", width < 600); fit(); setTimeout(fit, 300);
      });
      if (window.ResizeObserver) new ResizeObserver(fit).observe(wrap);
      qq(".f-cancel").addEventListener("click", function () { edit.hidden = true; q(".bs-lp-repos").hidden = false; });
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        const en = entry();
        go(function () { return B.rpc("launchpad.launch", { name: r.name, entry: en }); },
          function (j) { return j.repo === r.name && j.title === en.title.replace(/\s+/g, " ").trim(); }, "/#now", "Live: " + en.title.trim() + " is in the Spotlight.");
      });
      counts(); render();
      qq(".f-title").focus();
    }

    drawNow(); drawHistory(); drawList();
    runScan(false);
    return w;
  }

  // ---------- Visitors: who's on the site, from where, on what, for how long ----------
  const RANGES = [["today", "Today"], ["7d", "7 days"], ["30d", "30 days"]];
  const lagos = (opts) => new Intl.DateTimeFormat("en-GB", Object.assign({ timeZone: "Africa/Lagos" }, opts));
  const hhmm = lagos({ hour: "2-digit", minute: "2-digit" }), dayShort = lagos({ weekday: "short", day: "numeric", month: "short" });
  let regionNames = null;
  try { regionNames = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) { /* old browser */ }
  const countryName = (c) => { if (!c || c === "Unknown") return "Somewhere"; try { return (regionNames && regionNames.of(c)) || c; } catch (e) { return c; } };
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    if (sec < 60) return sec + "s";
    if (sec < 3600) return Math.floor(sec / 60) + "m " + String(sec % 60).padStart(2, "0") + "s";
    return Math.floor(sec / 3600) + "h " + Math.floor((sec % 3600) / 60) + "m";
  }
  const vzPlace = (v) => v.city ? v.city + ", " + countryName(v.country) : countryName(v.country);
  const deviceLine = (v) => v.model + " · " + v.browser + (v.os && v.os !== "Other" && !/iPhone|iPad|Mac|Windows|Chromebook|Linux/.test(v.model) ? " on " + v.os : "");
  const vzWhen = (t) => (dayShort.format(new Date(t)) === dayShort.format(new Date()) ? "" : dayShort.format(new Date(t)) + ", ") + hhmm.format(new Date(t));

  const GOAL_SAY = { message: ["Sent a message", "sent a message"], brief: ["Built a project brief", "built a project brief"], email: ["Clicked your email", "clicked your email"],
    project: ["Opened a live project", "opened a live project"], code: ["Opened the code", "opened the code"], social: ["Opened a social profile", "opened a social profile"],
    guestbook: ["Drew on the doodle wall", "drew on the doodle wall"] };
  function openVisitors() {
    const w = appWindow("visitors", "Visitors", "eye", '<div class="bs-soon"><p class="bs-loading">Looking around…</p></div>');
    if (w._built) return w;
    w._built = true;
    const target = w.querySelector(".window-body");
    let range = B.store.get("bs-vz-range") || "today", data = null, liveRows = [], tick = 0, pollLive = 0, pollAll = 0;
    target.innerHTML =
      '<div class="bs-vz">' +
      '<div class="bs-vz-top"><p class="bs-vz-live" aria-live="polite"><b class="bs-vz-dot"></b><span class="bs-vz-n">0</span><span class="bs-vz-nl">on the site right now</span></p>' +
        '<div class="bs-vz-range" role="tablist" aria-label="Time range"></div></div>' +
      '<ul class="bs-vz-now" aria-label="On the site right now"></ul>' +
      '<div class="bs-vz-tiles"></div>' +
      '<div class="bs-vz-chart"><div class="bs-vz-bars" role="list"></div><div class="bs-vz-axis"></div><p class="bs-vz-read bs-fine"></p></div>' +
      '<section class="bs-vz-goals"><h4>Goals</h4><ul class="bs-vz-gl"></ul><div class="bs-vz-lists bs-vz-glists"></div></section>' +
      '<div class="bs-vz-lists bs-vz-main"></div>' +
      '<div class="bs-vz-recent"><h4>Visits</h4><ul></ul></div>' +
      '<p class="bs-fine bs-vz-foot"><span>No cookies, and IP addresses are never stored: each visitor gets an anonymous ID that changes every day. Visits are forgotten after 90 days.</span> <span class="bs-vz-me"></span></p>' +
      '<p class="bs-fine bs-vz-digest"></p>' +
      "</div>";
    const q = (sel) => target.querySelector(sel);
    RANGES.forEach(function (r) {
      const b = el("button", "", r[1]); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.r = r[0];
      b.addEventListener("click", function () { range = r[0]; B.store.set("bs-vz-range", range); load(false); });
      q(".bs-vz-range").appendChild(b);
    });

    // this device: counted or not
    function drawMe() {
      const box = q(".bs-vz-me"); box.innerHTML = "";
      let off = true; try { off = localStorage.getItem("ct-me") === "1"; } catch (e) { /* blocked */ }
      box.appendChild(document.createTextNode(off ? "Your visits on this device aren't counted. " : "Your visits on this device are counted. "));
      const b = el("button", "bs-link", off ? "Count them" : "Stop counting them"); b.type = "button";
      b.addEventListener("click", function () { try { localStorage.setItem("ct-me", off ? "0" : "1"); } catch (e) { /* blocked */ } drawMe(); });
      box.appendChild(b);
    }
    drawMe();

    // the weekly email (Mondays): on or off, and a test one now
    async function drawDigest(note) {
      const box = q(".bs-vz-digest");
      let d = null;
      try { d = await B.rpc("digest.get"); } catch (e) { box.textContent = ""; return; }
      box.innerHTML = "";
      box.appendChild(document.createTextNode(d.on ? "Weekly email: on. Every Monday you get a summary of the week before. " : "Weekly email: off. "));
      const t = el("button", "bs-link", d.on ? "Turn it off" : "Turn it on"); t.type = "button";
      t.addEventListener("click", async function () { t.disabled = true; try { await B.rpc("digest.set", { on: !d.on }); } catch (e) { /* shown below */ } drawDigest(); });
      box.appendChild(t);
      box.appendChild(document.createTextNode(" · "));
      const now = el("button", "bs-link", "Send me one now"); now.type = "button";
      now.addEventListener("click", async function () {
        now.disabled = true; now.textContent = "Sending…";
        try { const r = await B.rpc("digest.send"); drawDigest("Sent: \u201c" + r.subject + "\u201d"); }
        catch (e) { drawDigest(e.message); }
      });
      box.appendChild(now);
      if (note) box.appendChild(el("span", "bs-vz-dnote", " " + note));
    }
    drawDigest();

    function drawLive() {
      const n = liveRows.length;
      q(".bs-vz-n").textContent = n;
      q(".bs-vz-nl").textContent = n === 1 ? "person on the site right now" : "people on the site right now";
      q(".bs-vz-live").classList.toggle("on", n > 0);
      const ul = q(".bs-vz-now"); ul.innerHTML = ""; ul.hidden = !n;
      liveRows.forEach(function (v) {
        const li = el("li");
        li.appendChild(el("b", "bs-vz-dot"));
        const who = el("span", "bs-vz-who"); who.appendChild(el("strong", "", vzPlace(v))); who.appendChild(el("span", "bs-fine", deviceLine(v) + (v.src !== "Direct" ? " · via " + v.src : "")));
        li.appendChild(who);
        const on = el("span", "bs-vz-on"); on.appendChild(el("span", "bs-fine", "reading")); on.appendChild(el("code", "", v.page)); li.appendChild(on);
        const t = el("time", "bs-vz-for"); t.dataset.start = v.start; li.appendChild(t);
        ul.appendChild(li);
      });
      tickLive();
    }
    function tickLive() { target.querySelectorAll(".bs-vz-for").forEach(function (t) { t.textContent = fmtDur((Date.now() - +t.dataset.start) / 1000); }); }

    function tiles(t) {
      const box = q(".bs-vz-tiles"); box.innerHTML = "";
      [["Visitors", String(t.visitors), range === "today" ? "different people today" : "different people each day, added up"],
        ["Page views", String(t.views), t.pagesPer + " pages a visit"],
        ["Time on site", fmtDur(t.avg), "average visit, while the page was in view"],
        ["Left after one page", t.bounce + "%", t.visits + (t.visits === 1 ? " visit" : " visits")],
        ["Took action", (t.conv || 0) + "%", (t.converted || 0) + (t.converted === 1 ? " visit" : " visits") + " got in touch or opened something"]].forEach(function (x) {
        const d = el("div", "bs-vz-tile"); d.appendChild(el("p", "bs-lp-label", x[0])); d.appendChild(el("b", "", x[1])); d.appendChild(el("p", "bs-fine", x[2])); box.appendChild(d);
      });
    }
    function chart(series) {
      const bars = q(".bs-vz-bars"), axis = q(".bs-vz-axis"), read = q(".bs-vz-read");
      bars.innerHTML = ""; axis.innerHTML = "";
      bars.classList.toggle("is-hours", range === "today");
      const max = Math.max.apply(null, [1].concat(series.map(function (x) { return x.visits; })));
      const nowKey = range === "today" ? +lagos({ hour: "2-digit", hourCycle: "h23" }).format(new Date()) : series.length ? series[series.length - 1].key : null;
      const say = function (x) {
        const label = range === "today" ? x.label + " to " + String((x.key + 1) % 24).padStart(2, "0") + ":00" : dayShort.format(new Date(x.key + "T12:00:00Z"));
        return label + ": " + x.visits + (x.visits === 1 ? " visit" : " visits") + (x.views != null ? ", " + x.views + " page views" : "");
      };
      const idle = range === "today" ? "Visits by the hour they started, Lagos time. Point at a bar for its numbers." : "Visits each day. Point at a bar for its numbers.";
      read.textContent = idle;
      series.forEach(function (x, i) {
        const b = el("button", "bs-vz-bar" + (x.key === nowKey ? " is-now" : "") + (range === "today" && x.key > nowKey ? " is-later" : "")); b.type = "button";
        b.setAttribute("role", "listitem"); b.setAttribute("aria-label", say(x));
        const fill = el("i"); fill.style.height = (x.visits ? Math.max(4, (x.visits / max) * 100) : 0) + "%"; b.appendChild(fill);
        b.addEventListener("pointerenter", function () { read.textContent = say(x); });
        b.addEventListener("focus", function () { read.textContent = say(x); });
        b.addEventListener("pointerleave", function () { read.textContent = idle; });
        b.addEventListener("blur", function () { read.textContent = idle; });
        bars.appendChild(b);
        const every = range === "today" ? 6 : range === "7d" ? 1 : 5;
        const lab = el("span", "", (i % every === 0 || i === series.length - 1) ? (range === "today" ? x.label : range === "7d" ? lagos({ weekday: "short" }).format(new Date(x.key + "T12:00:00Z")) : dayShort.format(new Date(x.key + "T12:00:00Z")).replace(/^\w+ /, "")) : "");
        axis.appendChild(lab);
      });
    }
    function lists(d) {
      const box = q(".bs-vz-main"); box.innerHTML = "";
      [["Pages", d.pages, function (n) { return n; }, true], ["Where they came from", d.sources, function (n) { return n; }],
        ["Countries", d.countries, countryName], ["Cities", d.cities, function (n) { const p = n.split(", "); return p[1] ? p[0] + ", " + countryName(p[1]) : n; }],
        ["Devices", d.devices, function (n) { return n; }], ["Browsers", d.browsers, function (n) { return n; }]].forEach(function (L) {
        const sec = el("section", "bs-vz-list"); sec.appendChild(el("h4", "", L[0]));
        const ul = el("ul"); const max = Math.max.apply(null, [1].concat(L[1].map(function (x) { return x.count; })));
        if (!L[1].length) ul.appendChild(el("li", "bs-fine", "Nothing yet"));
        L[1].forEach(function (x) {
          const li = el("li", x.other ? "is-other" : "");
          const bar = el("i"); bar.style.width = Math.max(2, (x.count / max) * 100) + "%"; li.appendChild(bar);
          li.appendChild(el(L[3] ? "code" : "span", "", x.other ? "Other" : L[2](x.name)));
          li.appendChild(el("b", "", String(x.count)));
          ul.appendChild(li);
        });
        sec.appendChild(ul); box.appendChild(sec);
      });
    }
    function goals(d) {
      const ul = q(".bs-vz-gl"); ul.innerHTML = "";
      const visits = d.totals.visits || 0;
      (d.goals || []).forEach(function (g) {
        const li = el("li", g.count ? "" : "is-none");
        li.appendChild(el("span", "", GOAL_SAY[g.name][0]));
        li.appendChild(el("b", "", String(g.count)));
        li.appendChild(el("span", "bs-fine", visits ? Math.round((g.count / visits) * 1000) / 10 + "% of visits" : "–"));
        ul.appendChild(li);
      });
      const box = q(".bs-vz-glists"); box.innerHTML = "";
      [["Sources that lead somewhere", d.conversions || [], function (x) { return x.name; }, function (x) { return x.conv + " of " + x.count + " · " + x.rate + "%"; }, function (x) { return x.rate; }, 100],
        ["What they opened", d.opened || [], function (x) { return x.other ? "Other" : x.name; }, function (x) { return String(x.count); }, function (x) { return x.count; }],
        ["Pages they acted on", d.goalPages || [], function (x) { return x.other ? "Other" : x.name; }, function (x) { return String(x.count); }, function (x) { return x.count; }, 0, true]].forEach(function (L) {
        const sec = el("section", "bs-vz-list"); sec.appendChild(el("h4", "", L[0]));
        const list = el("ul"), max = L[5] || Math.max.apply(null, [1].concat(L[1].map(L[4])));
        if (!L[1].length) list.appendChild(el("li", "bs-fine", "Nothing yet"));
        L[1].forEach(function (x) {
          const li = el("li", x.other ? "is-other" : "");
          const bar = el("i"); bar.style.width = Math.max(2, (L[4](x) / max) * 100) + "%"; li.appendChild(bar);
          li.appendChild(el(L[6] ? "code" : "span", "", L[2](x)));
          li.appendChild(el("b", "", L[3](x)));
          list.appendChild(li);
        });
        sec.appendChild(list); box.appendChild(sec);
      });
    }
    function recent(rows) {
      const ul = q(".bs-vz-recent ul"); ul.innerHTML = "";
      if (!rows.length) { ul.appendChild(el("li", "bs-fine", range === "today" ? "No visits yet today." : "No visits in this range yet.")); return; }
      rows.forEach(function (v) {
        const li = el("li", v.live ? "is-live" : ""), det = el("details"), sum = el("summary");
        sum.appendChild(el("time", "", vzWhen(v.start)));
        const gs = v.goals || [];
        const who = el("span", "bs-vz-who"); who.appendChild(el("strong", "", vzPlace(v))); who.appendChild(el("span", "bs-fine", deviceLine(v))); sum.appendChild(who);
        if (gs.length) {
          li.classList.add("did");
          const kinds = gs.map(function (x) { return x.g; }).filter(function (g, i, a) { return a.indexOf(g) === i; });
          who.appendChild(el("span", "bs-vz-did", "★ " + kinds.map(function (g) { return GOAL_SAY[g][1]; }).join(", ")));
        }
        sum.appendChild(el("span", "bs-vz-src", v.src === "Direct" ? "Direct" : "via " + v.src));
        sum.appendChild(el("span", "bs-vz-pg", v.n + (v.n === 1 ? " page" : " pages")));
        sum.appendChild(el("b", "", v.live ? "here now" : fmtDur(v.dur)));
        det.appendChild(sum);
        const trail = el("ol", "bs-vz-trail");
        v.pages.forEach(function (pg) {
          const r = el("li"); r.appendChild(el("span", "bs-fine", "+" + fmtDur(pg.t))); r.appendChild(el("code", "", pg.p)); r.appendChild(el("span", "bs-fine", pg.d ? fmtDur(pg.d) + " in view" : "")); trail.appendChild(r);
        });
        gs.forEach(function (x) {
          const r = el("li", "is-goal"); r.appendChild(el("span", "bs-fine", "+" + fmtDur(x.t))); r.appendChild(el("span", "", "★ " + GOAL_SAY[x.g][0] + (x.to ? ": " + x.to : "") + " (on " + x.p + ")")); r.appendChild(el("span")); trail.appendChild(r);
        });
        det.appendChild(trail);
        const facts = [v.region && v.city ? v.city + ", " + v.region : "", v.screen ? "screen " + v.screen : "", v.lang ? "language " + v.lang : "", v.ref ? "from " + v.ref : "", v.os].filter(Boolean);
        det.appendChild(el("p", "bs-fine", facts.join(" · ")));
        li.appendChild(det); ul.appendChild(li);
      });
    }
    function draw() {
      target.querySelectorAll(".bs-vz-range button").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.r === range)); });
      if (!data) return;
      liveRows = data.live; drawLive(); tiles(data.totals); chart(data.series); goals(data); lists(data); recent(data.recent);
    }
    async function load(fresh) {
      target.querySelectorAll(".bs-vz-range button").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.r === range)); });
      try { data = await B.rpc("visits.stats", { range: range, fresh: !!fresh }); draw(); }
      catch (e) { fail(e); }
    }
    async function refreshLive() {
      try { const r = await B.rpc("visits.live"); liveRows = r.live; drawLive(); } catch (e) { /* try again next time */ }
    }
    const alive = function () { return document.body.contains(w); };
    tick = setInterval(function () { if (!alive()) return stop(); tickLive(); }, 1000);
    pollLive = setInterval(function () { if (!alive()) return stop(); if (!document.hidden) refreshLive(); }, 15000);
    pollAll = setInterval(function () { if (!alive()) return stop(); if (!document.hidden) load(false); }, 120000);
    function stop() { clearInterval(tick); clearInterval(pollLive); clearInterval(pollAll); }
    load(false);
    return w;
  }

  // ---------- the Doodle wall (the guestbook): pen drawings from visitors ----------
  function doodle(strokes) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 100 66"); svg.setAttribute("shape-rendering", "crispEdges"); svg.setAttribute("aria-hidden", "true");
    strokes.forEach(function (s) {
      let d = "M" + s[0] + " " + s[1];
      if (s.length === 2) d += "h0";
      for (let i = 2; i < s.length; i += 2) d += "l" + (s[i] - s[i - 2]) + " " + (s[i + 1] - s[i - 1]);
      const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); svg.appendChild(p);
    });
    return svg;
  }
  async function openGuestbook() {
    const w = appWindow("guestbook", "Doodle wall", "pen", '<div class="bs-soon"><p class="bs-loading">Opening the doodle wall…</p></div>');
    if (w._built) return w;
    w._built = true;
    const target = w.querySelector(".window-body");
    const TABS = [["pending", "Waiting"], ["live", "On the site"], ["hidden", "Hidden"]];
    let list = [], tab = "pending", busy = false;
    async function load() { list = (await B.rpc("guest.list")).guests; }
    try { await load(); } catch (e) { target.innerHTML = '<div class="bs-soon"><p>' + esc(e.message) + "</p></div>"; w._built = false; return w; }
    if (!list.some(function (g) { return g.status === "pending"; }) && list.some(function (g) { return g.status === "live"; })) tab = "live";
    target.innerHTML = '<div class="bs-gb"><div class="bs-kind-top"><div class="bs-tabs" role="tablist" aria-label="Doodle wall"></div></div>' + STEPS +
      '<div class="bs-gb-grid"></div><p class="bs-fine">Drawn on the About pad, or on any page with the pen and sent. Nothing shows until you put it up; then it\'s in the Doodle wall folder on the art page (the newest 18).</p></div>';
    const q = function (sel) { return target.querySelector(sel); };
    async function act(action, g, okText) {
      if (busy) return; busy = true; draw();
      const out = await goLive(target, {
        send: function () { return B.rpc(action, { id: g.id }); },
        url: "/data/guestbook.json", see: "/art",
        check: function (j) { const there = j.some(function (x) { return x.id === g.id; }); return action === "guest.approve" ? there : !there; },
      });
      busy = false;
      if (out) {
        try { await load(); } catch (e) {}
        refreshSummary();
        if (out.unchanged === true && !out.sha) { q(".bs-steps").hidden = true; toast(okText); }
        else if (out.live) toast(okText);
      }
      draw();
    }
    async function quiet(action, g, okText) {
      if (busy) return; busy = true;
      try { await B.rpc(action, { id: g.id }); await load(); refreshSummary(); toast(okText); } catch (e) { fail(e); }
      busy = false; draw();
    }
    function draw() {
      const tabs = q(".bs-tabs"); tabs.innerHTML = "";
      TABS.forEach(function (t) {
        const n = list.filter(function (g) { return g.status === t[0]; }).length;
        const b = el("button", "bs-tab" + (t[0] === "pending" && n ? " has-new" : "")); b.type = "button";
        b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(tab === t[0]));
        b.appendChild(document.createTextNode(t[1] + " ")); b.appendChild(el("span", "", String(n)));
        b.addEventListener("click", function () { tab = t[0]; draw(); });
        tabs.appendChild(b);
      });
      const grid = q(".bs-gb-grid"); grid.innerHTML = "";
      const rows = list.filter(function (g) { return g.status === tab; });
      if (!rows.length) grid.appendChild(el("p", "bs-fine bs-gb-empty", tab === "pending" ? "Nothing waiting. New doodles show up here." : tab === "live" ? "Nothing on the wall yet." : "Nothing hidden."));
      rows.forEach(function (g) {
        const card = el("article", "bs-gb-card");
        card.appendChild(doodle(g.strokes));
        const meta = el("p", "bs-gb-meta");
        meta.appendChild(el("b", "", g.name || "No name"));
        meta.appendChild(document.createTextNode((g.where ? " · " + g.where : "") + (g.on ? " · drawn on " + g.on : " · on the pad") + " · " + vzWhen(g.createdAt)));
        card.appendChild(meta);
        const acts = el("div", "bs-gb-acts");
        const btn = function (label, cls, fn) { const b = el("button", cls, label); b.type = "button"; b.disabled = busy; b.addEventListener("click", fn); acts.appendChild(b); };
        if (g.status !== "live") btn("Put it up", "bs-btn", function () { act("guest.approve", g, "It's on the wall."); });
        if (g.status === "live") btn("Take it down", "bs-btn bs-btn-quiet", function () { act("guest.hide", g, "Taken down. It's under Hidden."); });
        if (g.status === "pending") btn("Hide", "bs-btn bs-btn-quiet", function () { quiet("guest.hide", g, "Hidden."); });
        btn("Bin", "bs-btn bs-btn-quiet", function () {
          if (!window.confirm("Bin this drawing for good?" + (g.status === "live" ? " It comes off the site too." : ""))) return;
          if (g.status === "live") act("guest.bin", g, "Gone."); else quiet("guest.bin", g, "Gone.");
        });
        card.appendChild(acts);
        grid.appendChild(card);
      });
    }
    draw();
    return w;
  }

  // ---------- the Vision board (assets/js/vision.js) ----------
  function openVision() {
    const w = window.VisionBoard.open({ B: B, D: D, el: el, toast: toast, fail: fail, appWindow: appWindow, typing: typing });
    if (!w._flushHooked) {
      w._flushHooked = true;
      const prev = w._onClose;
      w._onClose = function (x) { if (w._flush) w._flush(); if (prev) prev(x); };
    }
    return w;
  }

  // ---------- the padlock: recent sign-ins, sign out other devices ----------
  async function openSecurity() {
    const w = appWindow("security", "Security", "lock", '<div class="bs-soon"><p class="bs-loading">Checking…</p></div>');
    if (w._built) return w;
    w._built = true;
    const target = w.querySelector(".window-body");
    let info;
    try { info = await B.rpc("security.get"); } catch (e) { target.innerHTML = '<div class="bs-soon"><p>' + esc(e.message) + "</p></div>"; w._built = false; return w; }
    target.innerHTML = '<div class="bs-sec"><h4>Recent sign-ins</h4><ul class="bs-sec-list"></ul>' +
      '<div class="bs-sec-out"><button type="button" class="bs-btn bs-btn-quiet">Sign out other devices</button><p class="bs-fine">Signs out every phone and computer except this one. Use it if you lose a device or see a sign-in you don\'t recognise.</p></div>' +
      '<ul class="bs-sec-facts"><li>Sign-in codes go only to your email, work once and expire after 10 minutes.</li><li>After 5 wrong codes in a day you get an email; after 15, sign-in locks until midnight (Abuja time).</li><li>You get an email for every new sign-in. Each sign-in lasts 7 days on that device.</li></ul></div>';
    const ul = target.querySelector(".bs-sec-list");
    let names = null; try { names = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) { /* old browser */ }
    if (!info.signins.length) ul.appendChild(el("li", "bs-fine", "None recorded yet. Sign-ins from now on are listed here."));
    info.signins.forEach(function (s) {
      const li = el("li", s.at === info.issued ? "is-this" : "");
      const who = el("span", "bs-vz-who");
      who.appendChild(el("strong", "", s.model + " · " + s.browser));
      const where = s.country ? (s.city ? s.city + ", " : "") + ((names && names.of(s.country)) || s.country) : "Place unknown";
      who.appendChild(el("span", "bs-fine", where + (s.at === info.issued ? " · this device" : "") + (s.at < info.notBefore ? " · signed out" : "")));
      li.appendChild(who);
      li.appendChild(el("time", "", new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(s.at))));
      ul.appendChild(li);
    });
    target.querySelector(".bs-sec-out button").addEventListener("click", async function () {
      if (!window.confirm("Sign out every other phone and computer? This one stays signed in.")) return;
      const b = this; b.disabled = true;
      try { await B.rpc("security.signOutOthers"); B.sound("pop"); toast("Every other device is signed out."); w._built = false; D.close(w); openSecurity(); }
      catch (e) { fail(e); b.disabled = false; }
    });
    return w;
  }

  function openHelp() {
    const keys = [["N", "New sticky note"], ["S", "Status"], ["L", "Logo wall"], ["K", "Kind words"], ["M", "Mailbox"],
      ["P", "Launchpad"], ["V", "Visitors"], ["D", "Doodle wall"], ["G", "Vision board"], ["B", "Bin"], ["O", "Tidy the icons"], ["Esc", "Close the top window"], ["?", "This list"]];
    appWindow("help", "Keyboard shortcuts", "folderOpen", '<dl class="bs-keys">' +
      keys.map(function (k) { return "<dt><kbd>" + k[0] + "</kbd></dt><dd>" + k[1] + "</dd>"; }).join("") +
      "</dl><p class=\"bs-fine\">Drag a note by its top edge, and drop it on the bin to throw it away.</p>");
  }

  async function openBin() {
    const w = appWindow("bin", "Bin", "trash", '<div class="bs-soon"><p class="bs-loading">Looking in the bin…</p></div>');
    const target = w.querySelector(".window-body");
    async function draw() {
      let list = [], logos = [], words = [], mails = [];
      try {
        const got = await Promise.all([B.rpc("notes.bin"), B.rpc("logos.get"), B.rpc("kind.bin"), B.rpc("mail.bin")]);
        list = got[0].notes; logos = got[1].bin; words = got[2].words; mails = got[3].messages;
      } catch (e) { return fail(e); }
      target.innerHTML = "";
      if (mails.length) {
        target.appendChild(el("h3", "bs-bin-title", mails.length + (mails.length === 1 ? " message" : " messages") + " in the bin"));
        const mu = el("ul", "bs-binlist");
        mails.forEach(function (m) {
          const li = el("li", "is-blue");
          li.appendChild(el("p", "", m.name + ": " + m.message.replace(/\s+/g, " ").slice(0, 110) + (m.message.length > 110 ? "…" : "")));
          const b = el("button", "bs-link", "Put back"); b.type = "button";
          b.addEventListener("click", async function () {
            try { await B.rpc("mail.restore", { id: m.id }); B.sound("pop"); draw(); refreshSummary(); const mw = document.querySelector('.window[data-id="mail"]'); if (mw && mw._reload) mw._reload(); toast("Back in the Mailbox."); } catch (e) { fail(e); }
          });
          li.appendChild(b); mu.appendChild(li);
        });
        target.appendChild(mu);
      }
      if (words.length) {
        target.appendChild(el("h3", "bs-bin-title", words.length + (words.length === 1 ? " testimonial" : " testimonials") + " in the bin"));
        const ku = el("ul", "bs-binlist");
        words.forEach(function (k) {
          const li = el("li", "is-green");
          li.appendChild(el("p", "", "\u201C" + k.quote.slice(0, 120) + (k.quote.length > 120 ? "…" : "") + "\u201D, " + k.name));
          const b = el("button", "bs-link", "Put back"); b.type = "button";
          b.addEventListener("click", async function () {
            try { await B.rpc("kind.restore", { id: k.id }); B.sound("pop"); draw(); refreshSummary(); const kw = document.querySelector('.window[data-id="kind"]'); if (kw && kw._reload) kw._reload(); toast("Back under Hidden in Kind words."); } catch (e) { fail(e); }
          });
          li.appendChild(b); ku.appendChild(li);
        });
        target.appendChild(ku);
      }
      if (logos.length) {
        target.appendChild(el("h3", "bs-bin-title", logos.length + (logos.length === 1 ? " logo" : " logos") + " taken down"));
        const lu = el("ul", "bs-taken-bin");
        logos.forEach(function (c) {
          const li = el("li"); const img = el("img"); img.src = c.src; img.alt = "";
          li.appendChild(img); li.appendChild(el("span", "", c.name));
          const b = el("button", "bs-link", "Back on the wall"); b.type = "button";
          b.addEventListener("click", async function () { const lw = await openLogos(); if (lw._putBack) lw._putBack(c.src); });
          li.appendChild(b); lu.appendChild(li);
        });
        target.appendChild(lu);
        target.appendChild(el("p", "bs-fine", "Taken-down logos wait here for 30 days. Putting one back takes you to the Logo wall to make it live."));
        if (!list.length) return;
      }
      if (!list.length && (words.length || mails.length)) return;
      if (!list.length) {
        target.innerHTML = soon("trash", 4, "The bin is empty", "Binned notes wait here for 30 days, then go for good.", "Unpublished logos and hidden testimonials will rest here too.").replace(/<p class="bs-next">.*<\/p>/, "");
        PX.renderIcons(target); return;
      }
      const ul = el("ul", "bs-binlist");
      list.forEach(function (n) {
        const li = el("li", "is-" + n.color);
        li.appendChild(el("p", "", n.text.trim() ? n.text.trim().slice(0, 140) : "(empty note)"));
        const b = el("button", "bs-link", "Put back");
        b.type = "button";
        b.addEventListener("click", async function () {
          try { const r = await B.rpc("notes.restore", { id: n.id }); addNote(r.note); B.sound("pop"); draw(); refreshSummary(); } catch (e) { fail(e); }
        });
        li.appendChild(b); ul.appendChild(li);
      });
      const empty = el("button", "bs-btn bs-btn-quiet", "Empty the bin");
      empty.type = "button";
      empty.addEventListener("click", async function () {
        if (!window.confirm("Throw away " + list.length + (list.length === 1 ? " note" : " notes") + " for good?")) return;
        try { await B.rpc("notes.emptyBin"); B.sound("bin"); draw(); refreshSummary(); } catch (e) { fail(e); }
      });
      target.appendChild(el("h3", "bs-bin-title", list.length + (list.length === 1 ? " note" : " notes") + " in the bin"));
      target.appendChild(ul); target.appendChild(empty);
    }
    draw();
  }

  // ---------- desktop icons ----------
  const APPS = [
    { id: "status", label: "Status", key: "s", html: '<span class="px">' + trafficSVG(null, 2.6) + "</span>", open: openStatus },
    { id: "logos", label: "Logo wall", key: "l", px: "grid", scale: 5, open: openLogos },
    { id: "kind", label: "Kind words", key: "k", px: "bubble", scale: 3.4, open: openKind, badge: "pending" },
    { id: "mail", label: "Mailbox", key: "m", px: "mail", scale: 3, open: openMail, badge: "unread" },
    { id: "launchpad", label: "Launchpad", key: "p", px: "rocket", scale: 2.6, open: openLaunchpad },
    { id: "visitors", label: "Visitors", key: "v", px: "eye", scale: 3, open: openVisitors, badge: "live" },
    { id: "guestbook", label: "Doodle wall", key: "d", px: "pen", scale: 3, open: openGuestbook, badge: "guests" },
    { id: "vision", label: "Vision board", key: "g", px: "board", scale: 3.2, open: openVision },
    { id: "note", label: "New note", key: "n", px: "note", scale: 3.6, open: function () { newNote(); } },
    { id: "bin", label: "Bin", key: "b", px: "trash", scale: 4.4, open: openBin, badge: "bin" },
  ];
  const ICON_W = 104, ICON_H = 108;
  function deskSize() { return { w: body.clientWidth, h: body.clientHeight }; }
  function savedSpots() { try { return JSON.parse(B.store.get("bs-icons") || "{}"); } catch (e) { return {}; } }
  function tidy(forget) {
    if (forget) B.store.set("bs-icons", "{}");
    if (small()) return; // phones lay the icons out in a grid with CSS
    const size = deskSize(), spots = savedSpots();
    const perCol = Math.max(1, Math.floor((size.h - 24) / ICON_H));
    APPS.forEach(function (a, i) {
      const icon = D.icons[a.id];
      const col = Math.floor(i / perCol), row = i % perCol;
      let x = size.w - 24 - ICON_W - col * (ICON_W + 8), y = 18 + row * ICON_H;
      if (spots[a.id]) { x = Math.min(size.w - ICON_W, Math.max(0, spots[a.id][0])); y = Math.min(size.h - ICON_H, Math.max(0, spots[a.id][1])); }
      icon.style.left = x + "px"; icon.style.top = y + "px";
    });
  }
  function buildIcons() {
    APPS.forEach(function (a) {
      const icon = D.icon(appsEl, {
        id: a.id, label: a.label,
        html: a.px ? '<span data-px="' + a.px + '" data-scale="' + a.scale + '" data-fill="' + INSIDE + '"></span>' : a.html,
        bounds: deskSize, onOpen: a.open,
        onMove: function (x, y) { const s = savedSpots(); s[a.id] = [x, y]; B.store.set("bs-icons", JSON.stringify(s)); },
      });
      if (a.badge) { const b = el("span", "bs-badge"); b.hidden = true; icon.appendChild(b); }
    });
    tidy();
  }
  async function refreshSummary() {
    try { summary = await B.rpc("desk.summary"); } catch (e) { return; }
    document.title = (summary.unread ? "(" + summary.unread + ") " : "") + "Backstage — Charles Toriola";
    const mw = document.querySelector('.window[data-id="mail"]');
    if (mw && mw._reload && summary.unread !== lastUnread) mw._reload();
    lastUnread = summary.unread;
    APPS.forEach(function (a) {
      if (!a.badge) return;
      const b = D.icons[a.id].querySelector(".bs-badge"), n = summary[a.badge] || 0;
      b.hidden = !n; b.textContent = n > 99 ? "99+" : String(n);
      b.classList.toggle("is-live", a.badge === "live");
      D.icons[a.id].setAttribute("aria-label", "Open " + a.label + (n ? " (" + n + (a.badge === "live" ? " on the site now" : "") + ")" : ""));
    });
  }

  // ---------- sticky notes ----------
  const COLORS = ["yellow", "pink", "blue", "green"];
  const notes = {}; // id -> { data, el, timer }
  function tilt(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return ((Math.abs(h) % 50) - 25) / 10; }
  function place(n) {
    if (small()) { n.el.style.left = ""; n.el.style.top = ""; return; }
    const size = deskSize(), w = n.el.offsetWidth || 200, h = n.el.offsetHeight || 180;
    n.el.style.left = Math.round(n.data.x * Math.max(0, size.w - w)) + "px";
    n.el.style.top = Math.round(n.data.y * Math.max(0, size.h - h)) + "px";
  }
  function save(n, now) {
    clearTimeout(n.timer);
    const run = async function () {
      try { const r = await B.rpc("notes.save", n.data); n.data.updatedAt = r.note.updatedAt; n.el.classList.remove("unsaved"); }
      catch (e) { n.el.classList.add("unsaved"); fail(e); }
    };
    n.el.classList.add("unsaved");
    if (now) run(); else n.timer = setTimeout(run, 700);
  }
  function overBin(x, y) {
    const r = D.icons.bin.getBoundingClientRect();
    return x > r.left - 20 && x < r.right + 20 && y > r.top - 20 && y < r.bottom + 20;
  }
  async function binNote(n) {
    clearTimeout(n.timer);
    n.el.classList.add("binned");
    B.sound("bin");
    const bin = D.icons.bin; bin.classList.add("gulp"); setTimeout(function () { bin.classList.remove("gulp"); }, 500);
    setTimeout(function () { n.el.remove(); }, 260);
    delete notes[n.data.id];
    try {
      await B.rpc("notes.remove", { id: n.data.id });
      refreshSummary();
      toast("Note moved to the bin.", { label: "Undo", run: async function () {
        try { const r = await B.rpc("notes.restore", { id: n.data.id }); addNote(r.note); B.sound("pop"); refreshSummary(); } catch (e) { fail(e); }
      } });
    } catch (e) { fail(e); }
  }
  function addNote(data) {
    if (notes[data.id]) return notes[data.id];
    const node = el("div", "bs-note is-" + data.color);
    node.dataset.id = data.id;
    node.style.setProperty("--tilt", tilt(data.id) + "deg");
    node.innerHTML = '<div class="bs-note-bar"><button type="button" class="bs-note-color" aria-label="Change colour"></button>' +
      '<button type="button" class="bs-note-del" aria-label="Move note to the bin"><span data-px="close" data-scale="1"></span></button></div>' +
      '<textarea maxlength="2000" aria-label="Sticky note" placeholder="Write something…"></textarea>';
    PX.renderIcons(node);
    const ta = node.querySelector("textarea");
    ta.value = data.text;
    notesEl.appendChild(node);
    const n = { data: data, el: node, timer: 0 };
    notes[data.id] = n;
    place(n);
    ta.addEventListener("input", function () { n.data.text = ta.value; save(n); });
    node.addEventListener("pointerdown", function () { node.style.zIndex = String(++zNote); });
    node.querySelector(".bs-note-color").addEventListener("click", function () {
      node.classList.remove("is-" + n.data.color);
      n.data.color = COLORS[(COLORS.indexOf(n.data.color) + 1) % COLORS.length];
      node.classList.add("is-" + n.data.color); B.sound("pop"); save(n, true);
    });
    node.querySelector(".bs-note-del").addEventListener("click", function () { binNote(n); });
    dragNote(n, node.querySelector(".bs-note-bar"));
    return n;
  }
  let zNote = 10;
  function dragNote(n, handle) {
    handle.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button") || small()) return;
      e.preventDefault();
      const node = n.el, sx = e.clientX - node.offsetLeft, sy = e.clientY - node.offsetTop;
      handle.setPointerCapture(e.pointerId);
      node.classList.add("lifted");
      function move(ev) {
        const size = deskSize();
        node.style.left = Math.min(size.w - node.offsetWidth, Math.max(0, ev.clientX - sx)) + "px";
        node.style.top = Math.min(size.h - node.offsetHeight, Math.max(0, ev.clientY - sy)) + "px";
        const hot = overBin(ev.clientX, ev.clientY);
        D.icons.bin.classList.toggle("hot", hot); node.classList.toggle("over-bin", hot);
      }
      function up(ev) {
        handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up);
        node.classList.remove("lifted", "over-bin"); D.icons.bin.classList.remove("hot");
        if (overBin(ev.clientX, ev.clientY)) return binNote(n);
        const size = deskSize();
        n.data.x = node.offsetLeft / Math.max(1, size.w - node.offsetWidth);
        n.data.y = node.offsetTop / Math.max(1, size.h - node.offsetHeight);
        save(n, true);
      }
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
    });
  }
  async function newNote(text) {
    try {
      const r = await B.rpc("notes.save", { text: text || "", color: COLORS[Object.keys(notes).length % COLORS.length],
        x: 0.06 + Math.random() * 0.4, y: 0.08 + Math.random() * 0.5 });
      const n = addNote(r.note); B.sound("pop");
      n.el.classList.add("fresh");
      if (!text) n.el.querySelector("textarea").focus();
    } catch (e) { fail(e); }
  }
  async function loadNotes() {
    let list = [];
    try { list = (await B.rpc("notes.list")).notes; } catch (e) { return fail(e); }
    Object.keys(notes).forEach(function (id) { notes[id].el.remove(); delete notes[id]; });
    list.forEach(addNote);
    if (!list.length && B.store.get("bs-welcomed") !== "1") {
      B.store.set("bs-welcomed", "1");
      newNote("Welcome to Backstage.\n\nDrag me by my top edge. Drop me on the bin to throw me away, or press N for a new note.");
    }
  }

  // ---------- top bar ----------
  function greet() {
    if (window.matchMedia("(hover: none)").matches) document.querySelector(".bs-hello span").textContent = "Tap an app to open it.";
    const h = +new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(new Date());
    $("hello").textContent = (h < 5 ? "Up late, Charles." : h < 12 ? "Good morning, Charles." : h < 17 ? "Good afternoon, Charles." : "Good evening, Charles.");
  }
  function drawSound() {
    const on = B.soundOn(), btn = $("sound");
    btn.setAttribute("aria-pressed", String(on));
    btn.setAttribute("aria-label", "Sound effects: " + (on ? "on" : "off"));
    btn.innerHTML = '<span data-px="' + (on ? "speaker" : "speakerOff") + '" data-scale="1.6"></span>';
    PX.renderIcons(btn);
  }

  // ---------- keyboard ----------
  function typing(t) { return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable); }
  document.addEventListener("keydown", function (e) {
    if ($("desk").hidden || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    if (e.key === "?") { e.preventDefault(); openHelp(); return; }
    if (e.key.toLowerCase() === "o") { tidy(true); toast("Icons tidied."); return; }
    const app = APPS.find(function (a) { return a.key === e.key.toLowerCase(); });
    if (app) { e.preventDefault(); app.open(); }
  });
  // Escape inside a note just leaves the note
  D.beforeEscape.push(function (e) { if (typing(e.target) && e.target.closest(".bs-note")) { e.target.blur(); return true; } return false; });

  // ---------- open and close ----------
  function build() {
    built = true;
    buildIcons();
    $("bar-status").addEventListener("click", openStatus);
    $("help").addEventListener("click", openHelp);
    $("security").addEventListener("click", openSecurity);
    $("sound").addEventListener("click", function () { B.setSound(!B.soundOn()); drawSound(); });
    let rt = 0;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () { tidy(); Object.keys(notes).forEach(function (id) { place(notes[id]); }); }, 120);
    });
    document.addEventListener("visibilitychange", function () { if (!document.hidden && !$("desk").hidden) refreshSummary(); });
    // new messages and kind words show up while Backstage is open
    setInterval(function () { if (!document.hidden && !$("desk").hidden) refreshSummary(); }, 60e3);
  }
  document.addEventListener("backstage:open", function () {
    if (!built) build();
    greet(); drawSound(); tidy();
    loadStatus(); loadNotes(); refreshSummary();
  });
  document.addEventListener("backstage:close", function () {
    document.querySelectorAll(".window").forEach(function (w) { w.remove(); });
    Object.keys(D.icons).forEach(function (id) { D.icons[id].classList.remove("open"); });
    $("toast").hidden = true;
  });
})();
