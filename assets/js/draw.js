/* Pixel ink: draw on any page with the pen, erase with the eraser.
   - Ink is drawn at 1/3 resolution and scaled up with nearest-neighbour,
     so every stroke is made of chunky 3px pixels.
   - The page layer covers the whole document and scrolls with it. Its x is
     stored relative to the page centre so drawings hold up on resize.
   - Any element marked [data-ink-layer] (the studio page's sideways track)
     gets a layer of its own inside it, so ink drawn there moves with it.
   - One input canvas on top takes every stroke and routes it to the layer
     under the pointer. Strokes are saved per page and per layer.
   - The eraser removes the points it touches and splits strokes there.
   - "Pin to the doodle wall" fits everything drawn on the page onto the guestbook's
     100 × 66 grid, shows exactly that, and sends it like the About pad does. */
(function () {
  "use strict";
  const PX = 3;              // CSS px per ink pixel
  const PEN = 2;             // pen size in ink pixels
  const ERASE_R = 16;        // eraser radius in CSS px
  const STEP = 2;            // densify strokes to a point every 2px
  const MAX_POINTS = 40000;  // per layer, keeps storage well under quota
  const ink = function () { return document.documentElement.classList.contains("night") ? "#8aa2ff" : "#2f5bff"; };
  const PAGE = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";
  const BORN = Date.now();

  // ---------- layers ----------
  function makeLayer(opts) {
    const L = {
      key: "ct-ink:" + PAGE + (opts.id ? "#" + opts.id : ""),
      canvas: document.createElement("canvas"),
      strokes: [],
      W: 0, H: 0, cols: 0, rows: 0,
      host: opts.host || null,     // null = whole document
      centred: !opts.host,         // page layer stores x from the centre
      saveT: 0,
    };
    L.canvas.className = "ink ink-view";
    L.canvas.setAttribute("aria-hidden", "true");
    L.ctx = L.canvas.getContext("2d");
    try { L.strokes = JSON.parse(localStorage.getItem(L.key) || "[]") || []; } catch (e) { L.strokes = []; }
    return L;
  }

  function layerSize(L) {
    if (!L.host) {
      const d = document.documentElement;
      return [d.clientWidth, Math.max(d.scrollHeight, document.body.scrollHeight, window.innerHeight)];
    }
    return [Math.max(L.host.scrollWidth, L.host.offsetWidth), Math.max(L.host.scrollHeight, L.host.offsetHeight)];
  }
  function resizeLayer(L) {
    const prev = L.canvas.style.height, prevW = L.canvas.style.width;
    L.canvas.style.height = "0px"; L.canvas.style.width = "0px";   // measure without the canvas itself
    const s = layerSize(L);
    L.canvas.style.height = prev; L.canvas.style.width = prevW;
    if (s[0] === L.W && Math.abs(s[1] - L.H) < 2) return;
    L.W = s[0]; L.H = s[1];
    L.cols = Math.ceil(L.W / PX); L.rows = Math.ceil(L.H / PX);
    L.canvas.width = L.cols; L.canvas.height = L.rows;
    L.canvas.style.width = L.cols * PX + "px";
    L.canvas.style.height = L.rows * PX + "px";
    redraw(L);
  }

  // stored point -> ink grid cell
  function gx(L, x) { return Math.round((L.centred ? x + L.W / 2 : x) / PX); }
  function gy(L, y) { return Math.round(y / PX); }

  // pointer event -> stored point for a layer
  function toLayer(L, e) {
    const r = (L.host ? L.canvas : L.canvas).getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    return [L.centred ? x - L.W / 2 : x, y];
  }

  // ---------- rendering (Bresenham on the ink grid) ----------
  function dot(ctx, x, y) { ctx.fillRect(x - (PEN >> 1), y - (PEN >> 1), PEN, PEN); }
  function line(ctx, x0, y0, x1, y1) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      dot(ctx, x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function drawStroke(L, st, from) {
    const c = L.ctx;
    c.fillStyle = ink();
    if (st.length === 1) { dot(c, gx(L, st[0][0]), gy(L, st[0][1])); return; }
    for (let i = Math.max(1, from || 1); i < st.length; i++) {
      line(c, gx(L, st[i - 1][0]), gy(L, st[i - 1][1]), gx(L, st[i][0]), gy(L, st[i][1]));
    }
  }
  function redraw(L) {
    L.ctx.clearRect(0, 0, L.cols, L.rows);
    L.strokes.forEach(function (st) { drawStroke(L, st); });
  }

  // ---------- storage ----------
  function save(L) {
    clearTimeout(L.saveT);
    L.saveT = setTimeout(function () {
      let total = 0;
      for (let i = L.strokes.length - 1; i >= 0; i--) {   // drop the oldest if huge
        total += L.strokes[i].length;
        if (total > MAX_POINTS) { L.strokes = L.strokes.slice(i + 1); break; }
      }
      const slim = L.strokes.map(function (st) { return st.map(function (p) { return [Math.round(p[0]), Math.round(p[1])]; }); });
      try { slim.length ? localStorage.setItem(L.key, JSON.stringify(slim)) : localStorage.removeItem(L.key); } catch (e) {}
    }, 250);
  }

  function erase(L, p) {
    const r2 = ERASE_R * ERASE_R;
    let changed = false;
    const out = [];
    L.strokes.forEach(function (st) {
      let cur = [];
      st.forEach(function (q) {
        const dx = q[0] - p[0], dy = q[1] - p[1];
        if (dx * dx + dy * dy <= r2) { changed = true; if (cur.length) { out.push(cur); cur = []; } }
        else cur.push(q);
      });
      if (cur.length) out.push(cur);
    });
    if (changed) { L.strokes = out; redraw(L); }
    return changed;
  }

  // ---------- setup ----------
  const pageLayer = makeLayer({});
  const layers = [pageLayer];
  document.addEventListener("ct:night", function () { layers.forEach(function (L) { if (L.ctx) redraw(L); }); });
  const input = document.createElement("canvas");   // transparent, takes pointer input
  input.className = "ink ink-input";
  input.width = 1; input.height = 1;
  input.setAttribute("aria-hidden", "true");

  function sizeInput() {
    input.style.width = pageLayer.W + "px";
    input.style.height = pageLayer.H + "px";
  }
  function resizeAll() {
    input.style.height = "0px";
    layers.forEach(resizeLayer);
    sizeInput();
  }

  // which layer is under this point? Nested layers come later in document
  // order, so check from the end: the innermost layer under the pointer wins.
  function layerAt(e) {
    for (let i = layers.length - 1; i >= 1; i--) {
      const v = layers[i].viewport.getBoundingClientRect();
      if (e.clientX >= v.left && e.clientX <= v.right && e.clientY >= v.top && e.clientY <= v.bottom) return layers[i];
    }
    return pageLayer;
  }

  // Icons, links, buttons and whole project cards stay clickable while a
  // tool is active: anything interactive under the pointer wins over the ink.
  const CLICKABLE = 'a[href], button, [role="button"], input, select, textarea, label, summary, [data-cursor]';
  function clickableAt(x, y) {
    const els = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.classList && el.classList.contains("ink")) continue;
      const c = el.closest && el.closest(CLICKABLE);
      return c || null;
    }
    return null;
  }

  // mouse / stylus: when hovering something clickable, let the pointer fall
  // through the ink so the real element gets the hover and the click
  let passThrough = false;
  function setPass(on) {
    if (on === passThrough) return;
    passThrough = on;
    if (on) input.style.pointerEvents = "none"; else input.style.removeProperty("pointer-events");
  }
  window.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch" || active || erasing) return;
    if (!(window.CTTool && window.CTTool.get())) { setPass(false); return; }
    setPass(!!clickableAt(e.clientX, e.clientY));
  }, { passive: true, capture: true });
  document.addEventListener("ct-tool", function (e) { if (!e.detail) setPass(false); });

  // ---------- input ----------
  let active = null, layer = null, last = null, erasing = false, dirty = false;
  let tap = null;   // touch: a tap on something clickable is forwarded to it
  input.addEventListener("pointerdown", function (e) {
    const tool = window.CTTool && window.CTTool.get();
    if (!tool || (e.button !== undefined && e.button !== 0)) return;
    e.preventDefault();
    const c = clickableAt(e.clientX, e.clientY);
    if (c) { tap = { el: c, x: e.clientX, y: e.clientY }; return; }
    input.setPointerCapture(e.pointerId);
    resizeAll();
    layer = layerAt(e);
    const p = toLayer(layer, e);
    last = p;
    if (tool === "pen") {
      active = [p]; layer.strokes.push(active);
      drawStroke(layer, active);
    } else {
      erasing = true;
      dirty = erase(layer, p) || dirty;
    }
  });
  input.addEventListener("pointermove", function (e) {
    if (!active && !erasing) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (evs.length ? evs : [e]).forEach(function (ev) {
      const p = toLayer(layer, ev);
      const d = Math.hypot(p[0] - last[0], p[1] - last[1]);
      if (d < STEP) return;
      const n = Math.floor(d / STEP);         // densify so the eraser finds points
      for (let k = 1; k <= n; k++) {
        const q = [last[0] + (p[0] - last[0]) * k / n, last[1] + (p[1] - last[1]) * k / n];
        if (active) active.push(q);
        else dirty = erase(layer, q) || dirty;
      }
      if (active) drawStroke(layer, active, active.length - n);
      last = p;
    });
  });
  function end(e) {
    if (tap && e && e.type === "pointerup" && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) {
      const el = tap.el;
      tap = null;
      if (el.focus) el.focus({ preventScroll: true });
      el.click();
      return;
    }
    tap = null;
    if (layer && (active || dirty)) save(layer);
    active = null; erasing = false; dirty = false;
    syncSend();
  }
  input.addEventListener("pointerup", end);
  input.addEventListener("pointercancel", end);

  // ---------- toolbar ----------
  const bar = document.createElement("div");
  bar.className = "ink-bar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Drawing tools");
  bar.innerHTML =
    '<button type="button" data-cursor="pen" aria-pressed="false"><span data-px="pen" data-scale="1.4" data-ink="#2f5bff"></span><span class="lbl">Pen</span></button>' +
    '<button type="button" data-cursor="eraser" aria-pressed="false"><span data-px="eraser" data-scale="1.4" data-ink="#2f5bff"></span><span class="lbl">Eraser</span></button>' +
    '<span class="sep"></span>' +
    '<button type="button" data-send disabled><span data-px="mail" data-scale="1.4" data-ink="#2f5bff"></span><span class="lbl">Pin to the doodle wall</span></button>' +
    '<button type="button" class="danger" data-clear><span data-px="trash" data-scale="1.4"></span><span class="lbl" data-clear-lbl>Clear page</span></button>' +
    '<button type="button" class="done" data-done><span data-px="close" data-scale="1.3" data-ink="#fff"></span>Done</button>';

  function syncBar(tool) {
    bar.querySelectorAll("[data-cursor]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-cursor") === tool));
    });
  }
  function mountBar() {
    document.body.appendChild(bar);
    if (window.PX) window.PX.renderIcons(bar);
    bar.querySelectorAll("[data-cursor]").forEach(function (b) {
      b.addEventListener("click", function () { window.CTTool.set(b.getAttribute("data-cursor")); });
    });
    bar.querySelector("[data-done]").addEventListener("click", function () { window.CTTool.set(null); });
    const clr = bar.querySelector("[data-clear]");
    const lbl = bar.querySelector("[data-clear-lbl]");
    let armT = 0;
    function disarm() { clr.classList.remove("armed"); lbl.textContent = "Clear page"; clr.removeAttribute("aria-label"); }
    clr.addEventListener("click", function () {
      if (!clr.classList.contains("armed")) {
        clr.classList.add("armed"); lbl.textContent = "Sure?";
        clr.setAttribute("aria-label", "Click again to clear every drawing on this page");
        armT = setTimeout(disarm, 2500);
        return;
      }
      clearTimeout(armT); disarm();
      layers.forEach(function (L) { L.strokes = []; redraw(L); save(L); });
      syncSend();
    });
    bar.querySelector("[data-send]").addEventListener("click", openSend);
    syncBar(window.CTTool && window.CTTool.get());
    syncSend();
  }

  // ---------- pin it to the doodle wall (the guestbook) ----------
  const GW = 100, GH = 66, G_MAX = 1500, G_MIN = 12, G_STROKES = 80, G_PAD = 4;
  const inkCount = function () { return layers.reduce(function (a, L) { return a + L.strokes.reduce(function (b, st) { return b + st.length; }, 0); }, 0); };
  function syncSend() {
    const b = bar.querySelector("[data-send]");
    if (b) b.disabled = inkCount() === 0;
  }
  // every stroke on the page, in screen positions, fitted and centred on the grid
  function toGrid() {
    const all = [];
    layers.forEach(function (L) {
      const r = L.canvas.getBoundingClientRect();
      L.strokes.forEach(function (st) {
        if (st.length) all.push(st.map(function (p) { return [r.left + (L.centred ? p[0] + L.W / 2 : p[0]), r.top + p[1]]; }));
      });
    });
    if (!all.length) return [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    all.forEach(function (st) { st.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }); });
    // fit inside the margins; a tiny doodle isn't blown up more than 2px of page to a grid cell
    const k = Math.min((GW - 1 - 2 * G_PAD) / Math.max(1, x1 - x0), (GH - 1 - 2 * G_PAD) / Math.max(1, y1 - y0), 0.5);
    const ox = (GW - 1 - (x1 - x0) * k) / 2, oy = (GH - 1 - (y1 - y0) * k) / 2;
    const cell = function (v, max) { return Math.max(0, Math.min(max - 1, Math.round(v))); };
    let out = all.map(function (st) {
      const s = [];
      st.forEach(function (p) {
        const x = cell(ox + (p[0] - x0) * k, GW), y = cell(oy + (p[1] - y0) * k, GH);
        if (s.length && s[s.length - 2] === x && s[s.length - 1] === y) return;
        s.push(x, y);
      });
      return s;
    });
    // too many separate lines (the eraser splits them): keep the longest, in order
    if (out.length > G_STROKES) {
      const keep = out.map(function (s, i) { return [s.length, i]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, G_STROKES).map(function (x) { return x[1]; });
      out = out.filter(function (_s, i) { return keep.indexOf(i) >= 0; });
    }
    // too much ink: keep every nth point (and each line's ends) until it fits
    const total = function (list) { return list.reduce(function (a, s) { return a + s.length / 2; }, 0); };
    for (let n = 2; total(out) > G_MAX && n < 60; n++) {
      out = out.map(function (s) {
        const t = [];
        for (let i = 0; i < s.length; i += 2) if ((i / 2) % n === 0 || i === s.length - 2) t.push(s[i], s[i + 1]);
        return t;
      });
    }
    return out;
  }
  function paintGrid(c, strokes) {
    const g = c.getContext("2d");
    g.clearRect(0, 0, GW, GH); g.fillStyle = ink();
    const d = function (x, y) { g.fillRect(x - 1, y - 1, 2, 2); };
    strokes.forEach(function (s) {
      d(s[0], s[1]);
      for (let i = 2; i < s.length; i += 2) {
        let x = s[i - 2], y = s[i - 1];
        const X = s[i], Y = s[i + 1], dx = Math.abs(X - x), dy = -Math.abs(Y - y), sx = x < X ? 1 : -1, sy = y < Y ? 1 : -1;
        let err = dx + dy;
        for (;;) { d(x, y); if (x === X && y === Y) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x += sx; } if (e2 <= dx) { err += dx; y += sy; } }
      }
    });
  }

  let sheet = null, sendStrokes = [], lastFocus = null;
  function closeSend() {
    if (!sheet || sheet.hidden) return false;
    sheet.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    return true;
  }
  function openSend() {
    sendStrokes = toGrid();
    const n = sendStrokes.reduce(function (a, s) { return a + s.length / 2; }, 0);
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.className = "ink-send";
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-label", "Pin your drawing to the doodle wall");
      sheet.innerHTML =
        '<form class="ink-send-form" novalidate>' +
          '<p class="ink-send-title">Pin this to the doodle wall</p>' +
          '<div class="gb-paper inked"><canvas width="' + GW + '" height="' + GH + '" role="img" aria-label="Your drawing, as it will look on the doodle wall"></canvas></div>' +
          '<label class="cf-field"><span>Your name <em>optional</em></span><input name="name" maxlength="30" autocomplete="name"></label>' +
          '<label class="gb-place"><input type="checkbox" name="showPlace" checked><span>Show the city I\'m sending from</span></label>' +
          '<div class="cf-hp" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
          '<p class="ink-send-fine">Charles sees it first. Once he pins it up, it\'s in the Doodle wall folder on the <a class="link" href="/art">art page</a>.</p>' +
          '<div class="ink-send-acts"><button class="btn-touch" type="submit"><span data-px="pen" data-scale="1.2" data-ink="#fff"></span>send it</button><button class="gb-cancel" type="button">cancel</button></div>' +
          '<p class="cf-msg" role="status" aria-live="polite"></p>' +
        '</form>' +
        '<div class="ink-send-done" hidden tabindex="-1"><p>Sent, thank you! Once Charles has seen it, it goes up on the doodle wall on the <a class="link" href="/art">art page</a>.</p><button class="gb-cancel" type="button">close</button></div>';
      document.body.appendChild(sheet);
      if (window.PX) window.PX.renderIcons(sheet);
      sheet.querySelectorAll(".gb-cancel").forEach(function (b) { b.addEventListener("click", closeSend); });
      sheet.querySelector("form").addEventListener("submit", sendIt);
    }
    lastFocus = document.activeElement;
    const form = sheet.querySelector("form"), done = sheet.querySelector(".ink-send-done");
    form.hidden = false; done.hidden = true;
    paintGrid(sheet.querySelector("canvas"), sendStrokes);
    form.querySelector(".cf-msg").textContent = n < G_MIN ? "Draw a little more first: a doodle, a signature, a hello." : "";
    form.querySelector("[type=submit]").disabled = n < G_MIN;
    sheet.hidden = false;
    form.elements.name.focus({ preventScroll: true });
  }
  let sending = false;
  async function sendIt(e) {
    e.preventDefault();
    if (sending) return;
    const form = sheet.querySelector("form"), f = form.elements, msg = form.querySelector(".cf-msg");
    sending = true; form.classList.add("sending"); msg.textContent = "Sending…";
    try {
      const res = await fetch("/api/rpc", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "guest.sign", payload: {
          strokes: sendStrokes, name: f.name.value, showPlace: f.showPlace.checked, website: f.website.value, elapsed: Date.now() - BORN, on: PAGE,
        } }),
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || "That didn't send. Please try again.");
      f.name.value = ""; msg.textContent = "";
      form.hidden = true;
      const done = sheet.querySelector(".ink-send-done"); done.hidden = false; done.focus();
      document.dispatchEvent(new CustomEvent("ct:goal", { detail: { g: "guestbook" } }));
    } catch (err) {
      msg.textContent = err.message === "Failed to fetch" ? "Couldn't reach the server. Check your connection and try again." : err.message;
    }
    sending = false; form.classList.remove("sending");
  }
  document.addEventListener("ct-tool", function (e) {
    syncBar(e.detail);
    if (e.detail) resizeAll();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (closeSend()) return;
    if (window.CTTool && window.CTTool.get()) window.CTTool.set(null);
  });

  // ---------- boot ----------
  function boot() {
    document.body.appendChild(pageLayer.canvas);
    document.querySelectorAll("[data-ink-layer]").forEach(function (host, i) {
      const L = makeLayer({ host: host, id: host.getAttribute("data-ink-layer") || "layer" + i });
      L.viewport = host.closest("[data-ink-viewport]") || host;
      L.canvas.classList.add("ink-inner");
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      host.appendChild(L.canvas);
      layers.push(L);
    });
    document.body.appendChild(input);
    mountBar();
    resizeAll();
    window.addEventListener("resize", resizeAll);
    window.addEventListener("load", resizeAll);
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(function () { resizeAll(); });
      ro.observe(document.body);
      layers.forEach(function (L) { if (L.host) ro.observe(L.host); });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
