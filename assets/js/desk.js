/* Desk: draggable desktop icons and windows, shared by the Art page and Backstage.
   Desk.icon(container, opts) -> button     Desk.open(opts) -> window element
   Desk.close(win)    Desk.top()    Desk.raise(win)    Desk.beforeEscape.push(fn) */
(function () {
  "use strict";
  let z = 30;
  const icons = {};
  const small = () => window.innerWidth < 760;

  function raise(win) { win.style.zIndex = ++z; }

  function top() {
    const wins = Array.prototype.slice.call(document.querySelectorAll(".window"));
    return wins.sort(function (a, b) { return +b.style.zIndex - +a.style.zIndex; })[0] || null;
  }

  function close(win) {
    if (!win || !win.isConnected) return;
    const icon = icons[win.dataset.id];
    if (icon) icon.classList.remove("open");
    if (win._onClose) win._onClose(win);
    win.remove();
    if (icon && document.activeElement === document.body) icon.focus({ preventScroll: true });
  }

  function drag(win, handle) {
    handle.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button, input, textarea, a") || small()) return;
      const sx = e.clientX - win.offsetLeft, sy = e.clientY - win.offsetTop;
      handle.setPointerCapture(e.pointerId);
      function move(ev) { win.style.left = ev.clientX - sx + "px"; win.style.top = Math.max(0, ev.clientY - sy) + "px"; }
      function up() { handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); }
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
    });
  }

  // opts: id, title, px (icon name for the bar), count (text at the right of the bar),
  // body (HTML string or a Node), bodyClass, minTop, onClose(win), onOpen(win)
  function open(opts) {
    const icon = icons[opts.id];
    if (icon) icon.classList.add("open");
    const existing = document.querySelector('.window[data-id="' + opts.id + '"]');
    if (existing) { raise(existing); return existing; }
    const win = document.createElement("section");
    win.className = "window";
    win.dataset.id = opts.id;
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", opts.title);
    const bar = document.createElement("div");
    bar.className = "window-bar";
    bar.innerHTML = '<button class="close" type="button"></button><span data-px="' + (opts.px || "folderOpen") + '" data-scale="1"></span><span class="window-title"></span><span class="count"></span>';
    bar.querySelector(".close").setAttribute("aria-label", "Close " + opts.title);
    bar.querySelector(".window-title").textContent = opts.title;
    bar.querySelector(".count").textContent = opts.count || "";
    const body = document.createElement("div");
    body.className = "window-body" + (opts.bodyClass ? " " + opts.bodyClass : "");
    if (typeof opts.body === "string") body.innerHTML = opts.body; else if (opts.body) body.appendChild(opts.body);
    win.appendChild(bar); win.appendChild(body);
    (opts.parent || document.body).appendChild(win);
    if (window.PX) window.PX.renderIcons(win);
    const W = window.innerWidth, H = window.innerHeight;
    const n = document.querySelectorAll(".window").length - 1;
    win.style.left = Math.max(16, (W - win.offsetWidth) / 2 + n * 24) + "px";
    win.style.top = Math.max(opts.minTop || 70, (H - win.offsetHeight) / 2 - 30 + n * 24) + "px";
    raise(win);
    // content that arrives later can make a window taller: keep it on screen
    if (window.ResizeObserver) {
      const minTop = opts.minTop || 70;
      new ResizeObserver(function () {
        if (small()) return;
        const over = win.offsetTop + win.offsetHeight - (window.innerHeight - 16);
        if (over > 0) win.style.top = Math.max(minTop, win.offsetTop - over) + "px";
      }).observe(win);
    }
    win._onClose = opts.onClose;
    win.addEventListener("pointerdown", function () { raise(win); });
    bar.querySelector(".close").addEventListener("click", function () { close(win); });
    drag(win, bar);
    if (opts.onOpen) opts.onOpen(win, body);
    bar.querySelector(".close").focus({ preventScroll: true });
    return win;
  }

  // opts: id, label, html (icon markup), onOpen(), onMove(x, y) after a drag, bounds() -> {w, h}
  function icon(container, opts) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "desk-item";
    el.dataset.id = opts.id;
    el.setAttribute("role", "listitem");
    el.setAttribute("aria-label", "Open " + opts.label);
    el.innerHTML = '<span class="desk-icon">' + opts.html + '</span><span class="desk-label"></span>';
    el.querySelector(".desk-label").textContent = opts.label;
    container.appendChild(el);
    icons[opts.id] = el;
    if (window.PX) window.PX.renderIcons(el);

    let sx = 0, sy = 0, ox = 0, oy = 0, moved = false, down = false;
    const bounds = opts.bounds || function () { return { w: window.innerWidth, h: window.innerHeight }; };
    el.addEventListener("pointerdown", function (e) {
      down = true; moved = false;
      sx = e.clientX; sy = e.clientY; ox = el.offsetLeft; oy = el.offsetTop;
      el.setPointerCapture(e.pointerId);
      document.querySelectorAll(".desk-item.selected").forEach(function (d) { d.classList.remove("selected"); });
      el.classList.add("selected");
    });
    el.addEventListener("pointermove", function (e) {
      if (!down) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      el.classList.add("dragging");
      const b = bounds();
      el.style.left = Math.min(b.w - 100, Math.max(0, ox + dx)) + "px";
      el.style.top = Math.min(b.h - 160, Math.max(0, oy + dy)) + "px";
    });
    el.addEventListener("pointerup", function () {
      down = false;
      el.classList.remove("dragging");
      if (!moved) opts.onOpen();
      else if (opts.onMove) opts.onMove(el.offsetLeft, el.offsetTop);
    });
    el.addEventListener("pointercancel", function () { down = false; el.classList.remove("dragging"); });
    el.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); opts.onOpen(); } });
    // forwarded clicks (a tap while the pen or eraser is active) open it too;
    // opening an open window just raises it
    el.addEventListener("click", function () { if (!moved) opts.onOpen(); });
    return el;
  }

  const beforeEscape = [];
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    for (let i = 0; i < beforeEscape.length; i++) if (beforeEscape[i](e)) return;
    const w = top();
    if (w) close(w);
  });

  window.Desk = { icon: icon, open: open, close: close, top: top, raise: raise, icons: icons, beforeEscape: beforeEscape };
})();
