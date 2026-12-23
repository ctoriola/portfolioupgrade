/* Backstage desktop: app icons, windows, sticky notes, the bin, badges, sounds, keys.
   Apps that arrive in later builds open a window saying what's coming. */
(function () {
  "use strict";
  const B = window.Backstage, D = window.Desk, PX = window.PX;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const small = () => window.innerWidth < 760;
  const body = $("desk-body"), appsEl = $("apps"), notesEl = $("notes");
  let built = false, status = null, summary = {};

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
    if (s.state === "heads-down") return "Heads down";
    return "Open to work";
  }
  const LIGHT = { open: "g", booked: "a", "heads-down": "r" };
  const INSIDE = "#191919"; // icons are drawn as light outlines with dark insides on the dark desk
  function trafficSVG(state, scale) {
    const lit = LIGHT[state] || "g", pal = {};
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

  function openStatus() {
    const w = appWindow("status", "Status", "folderOpen",
      '<div class="bs-soon"><span class="bs-big-light">' + trafficSVG(status && status.state, 4) + "</span>" +
      "<h3>" + esc(statusText(status)) + "</h3><p>That's what the About page and the home page sign-off say right now" +
      (status && status.note ? ', with the note "' + esc(status.note) + '"' : "") + ".</p>" +
      '<p class="bs-next"><b>Coming in the next build.</b> Flip the light between Open, Booked until a date, and Heads down, ' +
      "with a short note. Booked switches itself back to Open when the date passes.</p></div>");
    return w;
  }
  async function openLogos() {
    const w = appWindow("logos", "Logo wall", "grid", '<div class="bs-soon"><p class="bs-loading">Loading logos…</p></div>');
    try {
      const list = await (await fetch("/data/clients.json", { cache: "no-store" })).json();
      const row = list.map(function (c) { return '<li><img src="' + esc(c.src) + '" alt="' + esc(c.name) + '"><span>' + esc(c.name) + "</span></li>"; }).join("");
      w.querySelector(".window-body").innerHTML = '<div class="bs-soon"><h3>' + list.length + " logos on the home page</h3>" +
        '<ul class="bs-logos">' + row + "</ul>" +
        '<p class="bs-next"><b>Coming in the next build.</b> Drop in a new logo (Backstage resizes it), drag to reorder, or take one down.</p></div>';
    } catch (e) { fail(e); }
  }
  function openKind() {
    appWindow("kind", "Kind words", "bubble", soon("bubble", 4, "No testimonials yet", summary.pending ? summary.pending + " waiting for you." : "",
      "Send a client a private link. They write a few words, you read them here, tidy them if needed, and approve the ones that go on the site."));
  }
  function openMail() {
    appWindow("mail", "Mailbox", "mail", soon("mail", 4, summary.unread ? summary.unread + " unread" : "Nothing here yet", "",
      "The contact form goes on your About page. Messages land here, and you get an email alert; hitting Reply answers the sender."));
  }
  function openPublish() {
    appWindow("publish", "Publish", "rocket", soon("rocket", 3, "Nothing waiting to go live", "",
      "Changes you make wait here in a tray. Press the rocket and they all go live in one go, and it watches the site until they show up."));
  }
  function openHelp() {
    const keys = [["N", "New sticky note"], ["S", "Status"], ["L", "Logo wall"], ["K", "Kind words"], ["M", "Mailbox"],
      ["P", "Publish"], ["B", "Bin"], ["O", "Tidy the icons"], ["Esc", "Close the top window"], ["?", "This list"]];
    appWindow("help", "Keyboard shortcuts", "folderOpen", '<dl class="bs-keys">' +
      keys.map(function (k) { return "<dt><kbd>" + k[0] + "</kbd></dt><dd>" + k[1] + "</dd>"; }).join("") +
      "</dl><p class=\"bs-fine\">Drag a note by its top edge, and drop it on the bin to throw it away.</p>");
  }

  async function openBin() {
    const w = appWindow("bin", "Bin", "trash", '<div class="bs-soon"><p class="bs-loading">Looking in the bin…</p></div>');
    const target = w.querySelector(".window-body");
    async function draw() {
      let list = [];
      try { list = (await B.rpc("notes.bin")).notes; } catch (e) { return fail(e); }
      target.innerHTML = "";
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
    { id: "publish", label: "Publish", key: "p", px: "rocket", scale: 2.6, open: openPublish, badge: "staged" },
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
    APPS.forEach(function (a) {
      if (!a.badge) return;
      const b = D.icons[a.id].querySelector(".bs-badge"), n = summary[a.badge] || 0;
      b.hidden = !n; b.textContent = n > 99 ? "99+" : String(n);
      D.icons[a.id].setAttribute("aria-label", "Open " + a.label + (n ? " (" + n + ")" : ""));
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
    $("sound").addEventListener("click", function () { B.setSound(!B.soundOn()); drawSound(); });
    let rt = 0;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () { tidy(); Object.keys(notes).forEach(function (id) { place(notes[id]); }); }, 120);
    });
    document.addEventListener("visibilitychange", function () { if (!document.hidden && !$("desk").hidden) refreshSummary(); });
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
