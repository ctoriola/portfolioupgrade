/* Backstage: the Vision board. A corkboard for the year ahead: photos, goals on
   index cards (some keep score by themselves), dream clients that get stamped
   SIGNED when their logo goes up on the Logo wall, a clipping, the word of the
   year, red string between things, the pen, a time capsule the server keeps
   sealed until its date, and a done corner where finished things land.
   Private: it lives in Backstage only. Opened from backstage-desk.js. */
(function () {
  "use strict";
  const W = 1400, H = 860;
  const TRAY = { x: 1036, y: 516, w: 344, h: 326 };
  const INK = { b: "#2f5bff", r: "#d7263d", k: "#151515", w: "#ffffff" };
  const NS = "http://www.w3.org/2000/svg";
  const PINS = ["r", "b", "y"];
  const SIZES = { photo: [200, 214], goal: [252, 150], dream: [158, 160], clip: [262, 110] };

  function hash(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h); }
  function uid() { return Math.random().toString(36).slice(2, 11); }
  const yearAhead = function () {
    const d = new Date(Date.now() + 3600e3);
    return d.getUTCMonth() === 11 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  };
  const fmtDay = function (t) { return new Date(t + 3600e3).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }); };
  const fmtDate = function (iso) { const d = new Date(iso + "T12:00:00Z"); return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); };

  function open(api) {
    const B = api.B, el = api.el, toast = api.toast, fail = api.fail;
    const w = api.appWindow("vision", "Vision board", "board", '<div class="bs-soon"><p class="bs-loading">Opening the board…</p></div>');
    if (w._built) return w;
    w._built = true;
    const host = w.querySelector(".window-body");
    host.classList.add("bs-vision");

    let board = null, sources = {}, capsuleNote = null;
    let mode = "move", ink = "b", sel = null, stringFrom = null;
    const photos = {}; // id -> data URL
    let seen = Number(B.store.get("vb-seen") || 0);

    // ---------- the frame ----------
    host.innerHTML =
      '<div class="vb">' +
      '<div class="vb-tools">' +
      '<button type="button" class="bs-btn vb-add" data-add="goal">+ Goal</button>' +
      '<button type="button" class="bs-btn bs-btn-quiet vb-add" data-add="photo">+ Photo</button>' +
      '<button type="button" class="bs-btn bs-btn-quiet vb-add" data-add="dream">+ Dream client</button>' +
      '<button type="button" class="bs-btn bs-btn-quiet vb-add" data-add="clip">+ Clipping</button>' +
      '<span class="vb-sep"></span>' +
      '<span class="vb-modes" role="radiogroup" aria-label="What the pointer does">' +
      '<button type="button" data-mode="move" aria-pressed="true">Move</button>' +
      '<button type="button" data-mode="pen" aria-pressed="false">Pen</button>' +
      '<button type="button" data-mode="eraser" aria-pressed="false">Eraser</button>' +
      '<button type="button" data-mode="string" aria-pressed="false">Red string</button>' +
      "</span>" +
      '<span class="vb-inks" aria-label="Ink" hidden></span>' +
      '<span class="vb-status" aria-live="polite"></span>' +
      '<input type="file" accept="image/*" class="vb-file" hidden>' +
      "</div>" +
      '<div class="vb-scroll"><div class="vb-fit"><div class="vb-board">' +
      '<div class="vb-tray"><span>done ✓</span></div>' +
      '<p class="vb-empty" hidden>Your board for the year.<br>Start with <b>+ Goal</b>, a photo, or a dream client.</p>' +
      '<div class="vb-items"></div>' +
      "</div></div></div>" +
      '<div class="vb-pop" hidden></div>' +
      "</div>";
    const q = function (s) { return host.querySelector(s); };
    const boardEl = q(".vb-board"), itemsEl = q(".vb-items"), fitEl = q(".vb-fit"), scrollEl = q(".vb-scroll"), pop = q(".vb-pop"), statusEl = q(".vb-status");
    const strSvg = document.createElementNS(NS, "svg"); strSvg.setAttribute("class", "vb-strings"); strSvg.setAttribute("viewBox", "0 0 " + W + " " + H);
    const inkSvg = document.createElementNS(NS, "svg"); inkSvg.setAttribute("class", "vb-ink"); inkSvg.setAttribute("viewBox", "0 0 " + W + " " + H);
    boardEl.insertBefore(strSvg, itemsEl.nextSibling);
    boardEl.appendChild(inkSvg);
    Object.keys(INK).forEach(function (c) {
      const b = el("button", "vb-swatch vb-swatch-" + c); b.type = "button"; b.dataset.ink = c;
      b.setAttribute("aria-label", { b: "Blue", r: "Red", k: "Black", w: "White" }[c] + " ink"); b.setAttribute("aria-pressed", String(c === ink));
      b.addEventListener("click", function () { ink = c; q(".vb-inks").querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x.dataset.ink === c)); }); });
      q(".vb-inks").appendChild(b);
    });

    // ---------- scale to the window ----------
    let scale = 1;
    function fit() {
      // the whole board in view on a laptop; on a phone, readable and scrolls sideways
      const avail = scrollEl.clientWidth - 24;
      let k = avail / W;
      if (window.innerWidth >= 760) {
        const above = scrollEl.getBoundingClientRect().top - w.getBoundingClientRect().top;
        k = Math.min(k, (window.innerHeight - 80 - above - 26) / H);
      }
      scale = Math.max(0.42, Math.min(1, k));
      fitEl.style.width = W * scale + "px"; fitEl.style.height = H * scale + "px";
      boardEl.style.transform = "scale(" + scale + ")";
    }
    if (window.ResizeObserver) new ResizeObserver(fit).observe(scrollEl);
    const toBoard = function (e) { const r = boardEl.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };

    // ---------- saving ----------
    let saveTimer = 0, saving = false, again = false;
    function payload() { return { word: board.word, capsule: board.capsule, items: board.items, strings: board.strings, ink: board.ink }; }
    function say(t) { statusEl.textContent = t; }
    function save(now) {
      clearTimeout(saveTimer);
      say("saving…");
      saveTimer = setTimeout(flush, now ? 0 : 700);
    }
    async function flush() {
      if (saving) { again = true; return; }
      saving = true;
      try {
        const out = await B.rpc("vision.save", payload());
        take(out, true);
        say("saved");
      } catch (e) { say("couldn't save"); fail(e); }
      saving = false;
      if (again) { again = false; flush(); }
    }
    w._flush = function () { if (saveTimer) { clearTimeout(saveTimer); flush(); } };

    // what only the server knows: progress, when a goal was reached, a signed client's logo
    function take(out, merge) {
      sources = out.sources || sources; capsuleNote = out.capsuleNote;
      if (!merge || !board) { board = { word: out.word, capsule: out.capsule, items: out.items, strings: out.strings || [], ink: out.ink || [] }; }
      else {
        const byId = Object.fromEntries(out.items.map(function (x) { return [x.id, x]; }));
        board.items.forEach(function (it) {
          const s = byId[it.id]; if (!s) return;
          ["have", "since", "base", "signed", "logo"].forEach(function (k) { it[k] = s[k]; });
          if (it.kind === "goal" && it.track) it.done = s.done;
        });
      }
      render();
      land();
    }

    // newly finished things fly to the done corner, with a stamp
    function land() {
      const fresh = board.items.filter(function (it) { const t = it.kind === "dream" ? it.signed : it.done; return t && t > seen && !it.tray; });
      seen = Date.now(); B.store.set("vb-seen", String(seen));
      if (!fresh.length) return;
      fresh.forEach(function (it, k) {
        const n = board.items.filter(function (x) { return x.tray; }).length + k;
        const node = itemsEl.querySelector('[data-id="' + it.id + '"]');
        it.tray = true;
        it.x = TRAY.x + 14 + (n % 3) * 104; it.y = TRAY.y + 46 + Math.floor(n / 3) % 3 * 82; it.r = ((hash(it.id) % 13) - 6);
        if (node) {
          node.classList.add("is-flying");
          requestAnimationFrame(function () { place(node, it); node.classList.add("is-tray"); });
          setTimeout(function () { node.classList.remove("is-flying"); node.classList.add("is-stamping"); B.sound("pop"); }, 700);
        }
      });
      toast(fresh.length === 1 ? (fresh[0].kind === "dream" ? fresh[0].name + " signed. Into the done corner." : "Done: " + fresh[0].title + ".") : fresh.length + " things done. Into the done corner.");
      setTimeout(drawStrings, 760);
      save();
    }

    // ---------- drawing the board ----------
    function place(node, it) {
      node.style.left = it.x + "px"; node.style.top = it.y + "px";
      node.style.transform = "rotate(" + (it.r || 0) + "deg)" + (it.tray ? " scale(.66)" : "");
    }
    function pin(id) { const p = el("span", "vb-pin vb-pin-" + PINS[hash(id) % 3]); return p; }
    function stamp(word, when) { const s = el("span", "vb-stamp", word); if (when) s.appendChild(el("small", "", fmtDay(when))); return s; }
    function controls(node, it, opts) {
      const c = el("span", "vb-ctl");
      const ed = el("button", "", "Edit"); ed.type = "button"; ed.addEventListener("click", function (e) { e.stopPropagation(); edit(it); });
      c.appendChild(ed);
      if (!opts || !opts.fixed) {
        const rm = el("button", "", "Take down"); rm.type = "button"; rm.addEventListener("click", function (e) { e.stopPropagation(); remove(it); });
        c.appendChild(rm);
      }
      node.appendChild(c);
    }
    function itemNode(it) {
      const node = el("div", "vb-it vb-" + it.kind);
      node.dataset.id = it.id; node.tabIndex = 0;
      node.appendChild(pin(it.id));
      if (it.kind === "photo") {
        const img = document.createElement("img"); img.alt = it.cap || "Photo"; img.draggable = false;
        if (photos[it.photo]) img.src = photos[it.photo]; else loadPhoto(it.photo, img);
        node.appendChild(img); node.appendChild(el("span", "vb-cap", it.cap || ""));
      } else if (it.kind === "goal") {
        node.appendChild(el("h4", "", it.title));
        if (it.track) {
          const have = it.have || 0, pct = Math.min(1, have / it.target);
          const m = el("div", "vb-meter"); const fill = el("i"); fill.style.width = Math.round(pct * 100) + "%"; m.appendChild(fill); node.appendChild(m);
          const meta = el("div", "vb-meta"); meta.appendChild(el("span", "", have.toLocaleString("en-GB") + " of " + it.target.toLocaleString("en-GB"))); meta.appendChild(el("span", "", Math.round(pct * 100) + "%")); node.appendChild(meta);
          node.appendChild(el("span", "vb-auto", "tracks itself · " + (sources[it.track] || it.track)));
        } else {
          const tick = el("button", "vb-tick" + (it.done ? " is-on" : "")); tick.type = "button";
          tick.setAttribute("aria-pressed", String(!!it.done));
          tick.appendChild(el("span")); tick.appendChild(document.createTextNode(it.done ? "done" : "tick it off"));
          tick.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
          tick.addEventListener("click", function (e) {
            e.stopPropagation();
            it.done = it.done ? null : Date.now();
            if (!it.done && it.tray) { it.tray = false; it.x = Math.min(it.x, TRAY.x - 270); it.y = Math.max(40, Math.min(it.y, H - 170)); }
            render(); if (it.done) land(); else save();
          });
          node.appendChild(tick);
        }
        if (it.done) node.appendChild(stamp("DONE", it.done));
      } else if (it.kind === "dream") {
        const ph = el("div", "vb-ph");
        if (it.signed && it.logo) { const img = document.createElement("img"); img.src = it.logo.src; img.alt = it.logo.name; ph.appendChild(img); ph.classList.add("is-logo"); }
        else ph.textContent = "?";
        node.appendChild(ph); node.appendChild(el("span", "vb-cap", it.name));
        if (it.signed) node.appendChild(stamp("SIGNED", it.signed));
      } else if (it.kind === "clip") {
        node.appendChild(el("span", "vb-tape"));
        node.appendChild(el("p", "", it.text ? "“" + it.text + "”" : "…"));
      }
      if (it.tray) node.classList.add("is-tray");
      controls(node, it);
      place(node, it);
      return node;
    }
    function wordNode() {
      const it = board.word;
      const node = el("div", "vb-it vb-word" + (it.text ? "" : " is-blank")); node.dataset.id = "word"; node.tabIndex = 0;
      node.appendChild(el("span", "vb-tape vb-tape-l")); node.appendChild(el("span", "vb-tape vb-tape-r"));
      node.appendChild(el("small", "", "word of " + yearAhead()));
      node.appendChild(el("b", "", it.text || "Your word."));
      controls(node, it, { fixed: true });
      place(node, it);
      return node;
    }
    function capsuleNode() {
      const it = board.capsule, c = capsuleNote;
      const node = el("div", "vb-it vb-env" + (c && c.open ? " is-open" : "")); node.dataset.id = "capsule"; node.tabIndex = 0;
      node.appendChild(pin("capsule"));
      node.appendChild(el("span", "vb-flap"));
      const seal = el("span", "vb-seal", c && c.sealed ? String(c.openOn).slice(2, 4) : c && c.open ? "✓" : "+");
      node.appendChild(seal);
      node.appendChild(el("span", "vb-env-t", c && c.sealed ? "TIME CAPSULE · OPENS " + c.openOn.split("-").reverse().join(".") : c && c.open ? "TIME CAPSULE · OPEN IT" : "TIME CAPSULE · WRITE TO FUTURE YOU"));
      place(node, it);
      return node;
    }
    function render() {
      itemsEl.innerHTML = "";
      itemsEl.appendChild(wordNode());
      itemsEl.appendChild(capsuleNode());
      board.items.forEach(function (it) { itemsEl.appendChild(itemNode(it)); });
      q(".vb-empty").hidden = board.items.length > 0;
      if (sel) { const n = itemsEl.querySelector('[data-id="' + sel + '"]'); if (n) n.classList.add("is-sel"); else sel = null; }
      drawStrings(); drawInk();
      const goals = board.items.filter(function (x) { return x.kind === "goal" || x.kind === "dream"; });
      const done = goals.filter(function (x) { return x.kind === "dream" ? x.signed : x.done; }).length;
      w.querySelector(".window-bar .count").textContent = goals.length ? done + " of " + goals.length + " done" : "";
    }

    // ---------- photos ----------
    const loading = {};
    function loadPhoto(id, img) {
      (loading[id] = loading[id] || B.rpc("vision.photoGet", { id: id }).then(function (r) { photos[id] = r.data; return r.data; }))
        .then(function (d) { img.src = d; }, function () { img.alt = "This photo is gone."; });
    }
    function shrink(file) {
      return new Promise(function (resolve, reject) {
        const url = URL.createObjectURL(file), img = new Image();
        img.onload = function () {
          URL.revokeObjectURL(url);
          let max = 760, out = "";
          for (let tries = 0; tries < 5; tries++) {
            const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
            const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
            c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
            out = c.toDataURL("image/webp", 0.82);
            if (out.indexOf("data:image/webp") !== 0) out = c.toDataURL("image/jpeg", 0.82);   // Safari can't write WebP
            if (out.length < 400e3) return resolve(out);
            max = Math.round(max * 0.75);
          }
          reject(new Error("That picture is too big."));
        };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That isn't a picture.")); };
        img.src = url;
      });
    }
    q(".vb-file").addEventListener("change", async function () {
      const f = this.files && this.files[0]; this.value = "";
      if (!f) return;
      try {
        say("pinning…");
        const data = await shrink(f);
        const r = await B.rpc("vision.photo", { data: data });
        photos[r.id] = data;
        const it = fresh("photo"); it.photo = r.id; it.cap = "";
        board.items.push(it); render(); save(); edit(it, true);
      } catch (e) { say(""); fail(e); }
    });

    // ---------- adding, editing, taking down ----------
    // a new thing goes in the first clear patch of cork, nearest the middle of what's in view
    function boxes() {
      const out = [{ x: TRAY.x - 10, y: TRAY.y - 10, w: TRAY.w + 20, h: TRAY.h + 20 }];
      itemsEl.querySelectorAll(".vb-it").forEach(function (n) {
        const it = find(n.dataset.id); if (!it) return;
        const s = it.tray ? 0.66 : 1;
        out.push({ x: it.x + n.offsetWidth * (1 - s) / 2, y: it.y + n.offsetHeight * (1 - s) / 2, w: n.offsetWidth * s, h: n.offsetHeight * s });
      });
      return out;
    }
    function fresh(kind) {
      const sz = SIZES[kind], taken = boxes(), m = 16;
      const view = { x: scrollEl.scrollLeft / scale, w: scrollEl.clientWidth / scale };
      const mid = { x: view.x + view.w / 2, y: H / 2 };
      const spots = [];
      for (let y = 34; y + sz[1] <= H - 24; y += 24) for (let x = 30; x + sz[0] <= W - 24; x += 24) spots.push({ x: x, y: y, d: Math.hypot(x + sz[0] / 2 - mid.x, (y + sz[1] / 2 - mid.y) * 1.3) });
      spots.sort(function (a, b) { return a.d - b.d; });
      const free = spots.find(function (s) {
        return !taken.some(function (t) { return s.x < t.x + t.w + m && s.x + sz[0] + m > t.x && s.y < t.y + t.h + m && s.y + sz[1] + m > t.y; });
      });
      const at = free || { x: Math.round(mid.x - sz[0] / 2 + (Math.random() - 0.5) * 200), y: Math.round(mid.y - sz[1] / 2 + (Math.random() - 0.5) * 160) };
      return { id: uid(), kind: kind, x: Math.round(at.x), y: Math.round(at.y), r: Math.round((Math.random() * 8 - 4) * 10) / 10 };
    }
    host.querySelectorAll(".vb-add").forEach(function (b) {
      b.addEventListener("click", function () {
        const kind = b.dataset.add;
        if (kind === "photo") { q(".vb-file").click(); return; }
        const it = fresh(kind);
        if (kind === "goal") { it.title = ""; it.track = null; }
        if (kind === "dream") it.name = "";
        if (kind === "clip") it.text = "";
        edit(it, true);
      });
    });
    function remove(it) {
      const at = board.items.indexOf(it); if (at < 0) return;
      const strings = board.strings.filter(function (s) { return s.a === it.id || s.b === it.id; });
      board.items.splice(at, 1);
      board.strings = board.strings.filter(function (s) { return strings.indexOf(s) < 0; });
      sel = null; render(); save();
      B.sound("close");
      toast("Taken down.", { label: "Undo", run: function () { board.items.splice(at, 0, it); board.strings = board.strings.concat(strings); render(); save(); } });
    }
    function field(label, input) { const l = el("label", "bs-field vb-field"); l.appendChild(el("span", "", label)); l.appendChild(input); return l; }
    function inputEl(value, max, ph) { const i = document.createElement("input"); i.type = "text"; i.maxLength = max; i.value = value || ""; if (ph) i.placeholder = ph; i.className = "bs-input"; return i; }
    function closePop() { pop.hidden = true; pop.innerHTML = ""; }
    function popWith(title, nodes, onSave, isNew, extra) {
      pop.innerHTML = ""; pop.hidden = false;
      const f = document.createElement("form"); f.className = "vb-form";
      f.appendChild(el("h3", "", title));
      nodes.forEach(function (n) { f.appendChild(n); });
      const row = el("div", "vb-form-row");
      const ok = el("button", "bs-btn", isNew ? "Pin it" : "Save"); ok.type = "submit";
      const no = el("button", "bs-btn bs-btn-quiet", "Cancel"); no.type = "button"; no.addEventListener("click", closePop);
      row.appendChild(ok); row.appendChild(no);
      if (extra) row.appendChild(extra);
      f.appendChild(row);
      f.addEventListener("submit", function (e) { e.preventDefault(); if (onSave() !== false) closePop(); });
      pop.appendChild(f);
      const first = f.querySelector("input, textarea, select"); if (first) first.focus();
    }
    function edit(it, isNew) {
      if (it === board.word) {
        const i = inputEl(it.text, 24, "One word, or two");
        popWith("Word of " + yearAhead(), [i], function () { it.text = i.value.trim(); render(); save(); });
        return;
      }
      if (it.kind === "goal") {
        const t = inputEl(it.title, 70, "e.g. 10 new logo clients");
        const how = document.createElement("select"); how.className = "bs-input";
        how.appendChild(new Option("I'll tick it off myself", ""));
        Object.keys(sources).forEach(function (k) { how.appendChild(new Option("Count it: " + sources[k], k)); });
        how.value = it.track || "";
        const n = document.createElement("input"); n.type = "number"; n.min = "1"; n.max = "1000000"; n.className = "bs-input"; n.value = it.target || 10;
        const nl = field("Target", n);
        const note = el("p", "bs-fine vb-howto");
        const sync = function () {
          nl.hidden = !how.value;
          note.textContent = !how.value ? "" : how.value === "visitors" ? "Counts the visitors in the current month. Done the first month you reach it."
            : how.value === "doodles" || how.value === "kind" ? "Counts everything on the site now, not just from today."
              : "Counts from the moment you pin it.";
        };
        how.addEventListener("change", sync); sync();
        popWith(isNew ? "New goal" : "Goal", [field("Goal", t), field("How it's counted", how), nl, note], function () {
          if (!t.value.trim()) { t.focus(); return false; }
          it.title = t.value.trim(); it.track = how.value || null; it.target = it.track ? Math.max(1, Math.min(1e6, parseInt(n.value, 10) || 1)) : null;
          if (it.track) it.done = it.done && it.track === it._track ? it.done : null;
          if (isNew) board.items.push(it);
          render(); save(true);
        }, isNew);
        it._track = it.track;
        return;
      }
      if (it.kind === "dream") {
        const t = inputEl(it.name, 40, "A brand you'd love to work with");
        popWith(isNew ? "Dream client" : "Dream client", [field("Who", t), el("p", "bs-fine", "When a logo with this name goes up on your Logo wall, it's stamped SIGNED and lands in the done corner.")], function () {
          if (!t.value.trim()) { t.focus(); return false; }
          it.name = t.value.trim(); if (isNew) board.items.push(it);
          render(); save(true);
        }, isNew);
        return;
      }
      if (it.kind === "clip") {
        const t = document.createElement("textarea"); t.maxLength = 220; t.rows = 3; t.className = "bs-input"; t.value = it.text || ""; t.placeholder = "A line to live by this year";
        popWith("Clipping", [field("Words", t)], function () {
          if (!t.value.trim()) { t.focus(); return false; }
          it.text = t.value.trim(); if (isNew) board.items.push(it);
          render(); save();
        }, isNew);
        return;
      }
      if (it.kind === "photo") {
        const t = inputEl(it.cap, 40, "A caption (optional)");
        popWith("Photo", [field("Caption", t)], function () { it.cap = t.value.trim(); render(); save(); }, false);
      }
    }

    // ---------- the time capsule ----------
    function openCapsule() {
      const c = capsuleNote;
      if (c && c.sealed) {
        popWith("Time capsule", [el("p", "vb-letter-note", "Sealed on " + new Date(c.sealedAt + 3600e3).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) + ". It opens on " + fmtDate(c.openOn) + ", " + c.days + " day" + (c.days === 1 ? "" : "s") + " from now. Not even Backstage can read it before then.")], function () {}, false);
        pop.querySelector('button[type="submit"]').textContent = "OK";
        pop.querySelector(".bs-btn-quiet").hidden = true;
        return;
      }
      if (c && c.open) {
        const letter = el("div", "vb-letter"); letter.textContent = c.text;
        const next = el("button", "bs-btn bs-btn-quiet", "Write the next one"); next.type = "button";
        next.addEventListener("click", function () { writeCapsule(); });
        popWith("From you, " + new Date(c.sealedAt + 3600e3).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), [letter], function () {}, false, next);
        pop.querySelector('button[type="submit"]').textContent = "Close";
        pop.querySelector(".bs-btn-quiet").hidden = true;
        return;
      }
      writeCapsule();
    }
    function writeCapsule() {
      const t = document.createElement("textarea"); t.rows = 7; t.maxLength = 6000; t.className = "bs-input"; t.placeholder = "Dear me, a year from now…";
      const d = document.createElement("input"); d.type = "date"; d.className = "bs-input"; d.value = yearAhead() + "-12-31";
      popWith("Write to future you", [field("Letter", t), field("Opens on", d), el("p", "bs-fine", "Once it's sealed, you can't read it or change it until that day. Not even here.")], function () {
        if (!t.value.trim()) { t.focus(); return false; }
        B.rpc("vision.seal", { text: t.value, openOn: d.value }).then(function (r) {
          capsuleNote = r.capsule; render(); B.sound("pop"); toast("Sealed. See you on " + fmtDate(r.capsule.openOn) + ".");
        }, fail);
      }, false);
      pop.querySelector('button[type="submit"]').textContent = "Seal it";
    }

    // ---------- red string ----------
    // the pin (top centre) after the item's tilt and, in the done corner, its smaller size
    function pinAt(id) {
      const n = itemsEl.querySelector('[data-id="' + id + '"]');
      const it = find(id);
      if (!n || !it) return null;
      const s = it.tray ? 0.66 : 1, a = (it.r || 0) * Math.PI / 180;
      const cx = it.x + n.offsetWidth / 2, cy = it.y + n.offsetHeight / 2, oy = (-n.offsetHeight / 2 + 2) * s;
      return { x: cx - oy * Math.sin(a), y: cy + oy * Math.cos(a) };
    }
    function drawStrings() {
      strSvg.innerHTML = "";
      board.strings.forEach(function (s, i) {
        const a = pinAt(s.a), b = pinAt(s.b); if (!a || !b) return;
        const dist = Math.hypot(b.x - a.x, b.y - a.y), sag = Math.min(70, dist * 0.14);
        const d = "M" + a.x + " " + a.y + " C" + (a.x + (b.x - a.x) * 0.3) + " " + (a.y + (b.y - a.y) * 0.3 + sag) + " " + (a.x + (b.x - a.x) * 0.7) + " " + (a.y + (b.y - a.y) * 0.7 + sag) + " " + b.x + " " + b.y;
        const hit = document.createElementNS(NS, "path"); hit.setAttribute("d", d); hit.setAttribute("class", "vb-str-hit"); hit.dataset.i = i;
        const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("class", "vb-str");
        strSvg.appendChild(p); strSvg.appendChild(hit);
      });
    }
    strSvg.addEventListener("click", function (e) {
      if (mode !== "string" || !e.target.dataset || e.target.dataset.i == null) return;
      const s = board.strings[+e.target.dataset.i]; board.strings.splice(+e.target.dataset.i, 1); drawStrings(); save();
      toast("String cut.", { label: "Undo", run: function () { board.strings.push(s); drawStrings(); save(); } });
    });

    // ---------- the pen ----------
    function strokePath(s) {
      const n = s.p.split(",").map(Number);
      let d = "M" + n[0] + " " + n[1];
      if (n.length === 2) return d + "l0.1 0";
      for (let i = 2; i < n.length - 2; i += 2) d += " Q" + n[i] + " " + n[i + 1] + " " + (n[i] + n[i + 2]) / 2 + " " + (n[i + 1] + n[i + 3]) / 2;
      return d + " L" + n[n.length - 2] + " " + n[n.length - 1];
    }
    function drawInk() {
      inkSvg.innerHTML = "";
      board.ink.forEach(function (s, i) {
        const p = document.createElementNS(NS, "path"); p.setAttribute("d", strokePath(s));
        p.setAttribute("stroke", INK[s.c] || INK.b); p.setAttribute("stroke-width", s.w); p.dataset.i = i;
        inkSvg.appendChild(p);
      });
    }
    let drawing = null;
    inkSvg.addEventListener("pointerdown", function (e) {
      if (mode !== "pen" && mode !== "eraser") return;
      e.preventDefault(); inkSvg.setPointerCapture(e.pointerId);
      const pt = toBoard(e);
      if (mode === "pen") {
        drawing = { c: ink, w: 4, pts: [Math.round(pt.x), Math.round(pt.y)], el: document.createElementNS(NS, "path") };
        drawing.el.setAttribute("stroke", INK[ink]); drawing.el.setAttribute("stroke-width", 4);
        inkSvg.appendChild(drawing.el);
        drawing.el.setAttribute("d", strokePath({ p: drawing.pts.join(",") }));
      } else { drawing = { erase: true, gone: 0 }; rub(pt); }
    });
    inkSvg.addEventListener("pointermove", function (e) {
      if (!drawing) return;
      const pt = toBoard(e);
      if (drawing.erase) { rub(pt); return; }
      const n = drawing.pts, lx = n[n.length - 2], ly = n[n.length - 1];
      if (Math.hypot(pt.x - lx, pt.y - ly) < 2.5) return;
      n.push(Math.round(pt.x), Math.round(pt.y));
      drawing.el.setAttribute("d", strokePath({ p: n.join(",") }));
    });
    function rub(pt) {
      for (let i = board.ink.length - 1; i >= 0; i--) {
        const n = board.ink[i].p.split(",").map(Number);
        for (let k = 0; k < n.length; k += 2) if (Math.hypot(n[k] - pt.x, n[k + 1] - pt.y) < 12) { board.ink.splice(i, 1); drawing.gone++; break; }
      }
      drawInk();
    }
    function endStroke() {
      if (!drawing) return;
      if (drawing.erase) { if (drawing.gone) save(); }
      else { board.ink.push({ c: drawing.c, w: drawing.w, p: drawing.pts.join(",") }); drawInk(); save(); }
      drawing = null;
    }
    inkSvg.addEventListener("pointerup", endStroke);
    inkSvg.addEventListener("pointercancel", endStroke);

    // ---------- modes ----------
    function setMode(m) {
      mode = m; stringFrom = null;
      host.querySelectorAll(".vb-modes button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.mode === m)); });
      boardEl.dataset.mode = m;
      q(".vb-inks").hidden = m !== "pen";
      itemsEl.querySelectorAll(".is-from").forEach(function (n) { n.classList.remove("is-from"); });
      if (m === "string") say("click one thing, then another · click a string to cut it");
      else if (statusEl.textContent.indexOf("click") === 0) say("");
    }
    host.querySelectorAll(".vb-modes button").forEach(function (b) { b.addEventListener("click", function () { setMode(b.dataset.mode); }); });

    // ---------- moving things ----------
    function find(id) { return id === "word" ? board.word : id === "capsule" ? board.capsule : board.items.find(function (x) { return x.id === id; }); }
    itemsEl.addEventListener("pointerdown", function (e) {
      const node = e.target.closest(".vb-it"); if (!node || e.target.closest(".vb-ctl")) return;
      const id = node.dataset.id, it = find(id); if (!it) return;
      if (mode === "string") {
        e.preventDefault();
        if (id === "word") return;
        if (!stringFrom) { stringFrom = id; node.classList.add("is-from"); return; }
        if (stringFrom !== id && !board.strings.some(function (s) { return (s.a === stringFrom && s.b === id) || (s.a === id && s.b === stringFrom); })) {
          board.strings.push({ a: stringFrom, b: id }); drawStrings(); save(); B.sound("pop");
        }
        itemsEl.querySelectorAll(".is-from").forEach(function (n) { n.classList.remove("is-from"); });
        stringFrom = null; return;
      }
      if (mode !== "move") return;
      e.preventDefault();
      node.setPointerCapture(e.pointerId);
      const start = toBoard(e), ox = it.x, oy = it.y; let moved = false;
      // to the front
      if (it.kind) { const at = board.items.indexOf(it); board.items.splice(at, 1); board.items.push(it); itemsEl.appendChild(node); }
      node.classList.add("is-drag");
      function move(ev) {
        const p = toBoard(ev);
        if (!moved && Math.hypot(p.x - start.x, p.y - start.y) < 3) return;
        moved = true;
        it.x = Math.round(Math.max(-40, Math.min(W - 60, ox + p.x - start.x)));
        it.y = Math.round(Math.max(-20, Math.min(H - 50, oy + p.y - start.y)));
        place(node, it); drawStrings();
      }
      function up() {
        node.removeEventListener("pointermove", move); node.removeEventListener("pointerup", up); node.removeEventListener("pointercancel", up);
        node.classList.remove("is-drag");
        if (moved) {
          if (it.kind) {
            const w2 = node.offsetWidth * (it.tray ? 0.66 : 1), cx = it.x + node.offsetWidth / 2, cy = it.y + node.offsetHeight / 2;
            const inTray = cx > TRAY.x && cx < TRAY.x + TRAY.w && cy > TRAY.y && cy < TRAY.y + TRAY.h;
            if (inTray !== !!it.tray) { it.tray = inTray; place(node, it); node.classList.toggle("is-tray", inTray); drawStrings(); }
            void w2;
          }
          save();
        } else {
          sel = id;
          itemsEl.querySelectorAll(".is-sel").forEach(function (n) { n.classList.remove("is-sel"); });
          node.classList.add("is-sel");
          if (id === "capsule") openCapsule();
        }
      }
      node.addEventListener("pointermove", move); node.addEventListener("pointerup", up); node.addEventListener("pointercancel", up);
    });
    itemsEl.addEventListener("dblclick", function (e) {
      const node = e.target.closest(".vb-it"); if (!node || mode !== "move") return;
      const it = find(node.dataset.id); if (it && node.dataset.id !== "capsule") edit(it);
    });
    boardEl.addEventListener("pointerdown", function (e) {
      if (!e.target.closest(".vb-it") && sel) { sel = null; itemsEl.querySelectorAll(".is-sel").forEach(function (n) { n.classList.remove("is-sel"); }); }
    });
    host.addEventListener("keydown", function (e) {
      if (api.typing(e.target) || !pop.hidden) return;
      const focus = e.target.closest && e.target.closest(".vb-it");
      const id = (focus && focus.dataset.id) || sel; if (!id) return;
      const it = find(id); if (!it) return;
      if ((e.key === "Delete" || e.key === "Backspace") && it.kind) { e.preventDefault(); remove(it); }
      else if (e.key === "Enter") { e.preventDefault(); if (id === "capsule") openCapsule(); else edit(it); }
      else if (/^Arrow/.test(e.key)) {
        e.preventDefault(); const step = e.shiftKey ? 20 : 4;
        if (e.key === "ArrowLeft") it.x -= step; if (e.key === "ArrowRight") it.x += step; if (e.key === "ArrowUp") it.y -= step; if (e.key === "ArrowDown") it.y += step;
        const node = itemsEl.querySelector('[data-id="' + id + '"]'); if (node) place(node, it); drawStrings(); save();
      }
    });
    // Escape closes the form first, then puts the pen down, then the window
    api.D.beforeEscape.push(function () {
      if (!document.body.contains(w) || api.D.top() !== w) return false;
      if (!pop.hidden) { closePop(); return true; }
      if (mode !== "move") { setMode("move"); return true; }
      return false;
    });

    // ---------- open ----------
    fit();
    B.rpc("vision.get").then(function (out) { take(out, false); fit(); say(""); }, function (e) {
      host.innerHTML = '<div class="bs-soon"><p></p></div>'; host.querySelector("p").textContent = e.message; w._built = false;
    });
    return w;
  }

  window.VisionBoard = { open: open, W: W, H: H, TRAY: TRAY };
})();
