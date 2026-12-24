/* The guestbook.
   - The pad (About page) is a 100 × 66 grid of chunky ink pixels, the same blue pen
     as the dock's. Strokes are kept as grid points and sent as plain numbers.
   - The wall (the Guestbook folder on the art page, through CTGuestbook.wall) redraws
     each drawing in ink pixels, stroke by stroke, when it comes into view. */
(function () {
  "use strict";
  const W = 100, H = 66, MAX = 1500, MIN = 12, INK = "#2f5bff";

  // ---------- the wall ----------
  // Each drawing is redrawn as chunky ink pixels, stroke by stroke, once it's in view.
  // (Without JavaScript the plain SVG lines show instead.)
  const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function cellsOf(svg) {
    const cells = [];
    svg.querySelectorAll("path").forEach(function (p) {
      let x = 0, y = 0, prev = null;
      (p.getAttribute("d") || "").replace(/([Mlh])(-?\d+)?(?: (-?\d+))?/g, function (_m, c, a, b) {
        a = +a || 0; b = +b || 0;
        if (c === "M") { x = a; y = b; } else if (c === "l") { x += a; y += b; }
        if (prev) walk(prev[0], prev[1], x, y, function (cx, cy) { cells.push(cx, cy); });
        else cells.push(x, y);
        prev = [x, y];
      });
    });
    return cells;
  }
  function walk(x0, y0, x1, y1, fn) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      fn(x0, y0);
      if (x0 === x1 && y0 === y1) return;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function play(w, delay) {
    const n = w.cells.length / 2;
    if (still) { for (let i = 0; i < n; i++) w.g.fillRect(w.cells[2 * i] - 1, w.cells[2 * i + 1] - 1, 2, 2); return; }
    const ms = Math.max(700, Math.min(2600, 500 + n * 6));
    let t0 = 0, done = 0;
    setTimeout(function () {
      requestAnimationFrame(function frame(t) {
        if (!t0) t0 = t;
        const upto = Math.min(n, Math.ceil(((t - t0) / ms) * n));
        for (; done < upto; done++) w.g.fillRect(w.cells[2 * done] - 1, w.cells[2 * done + 1] - 1, 2, 2);
        if (done < n) requestAnimationFrame(frame);
      });
    }, delay);
  }
  // swap each drawing's SVG for a pixel canvas, and play it once it's in view
  function wall(root) {
    const walls = [];
    root.querySelectorAll(".gb-card svg").forEach(function (svg) {
      const c = document.createElement("canvas");
      c.width = W; c.height = H; c.className = "gb-px";
      c.setAttribute("role", "img"); c.setAttribute("aria-label", svg.getAttribute("aria-label") || "A drawing");
      const cells = cellsOf(svg);
      svg.replaceWith(c);
      const g = c.getContext("2d"); g.fillStyle = INK;
      walls.push({ card: c.closest(".gb-card"), g: g, cells: cells });
    });
    if (!("IntersectionObserver" in window)) { walls.forEach(function (w) { play(w, 0); }); return; }
    const io = new IntersectionObserver(function (list) {
      let k = 0;
      list.forEach(function (e) {
        if (!e.isIntersecting) return;
        const w = walls.find(function (x) { return x.card === e.target; });
        io.unobserve(e.target); play(w, k++ * 220);
      });
    }, { threshold: 0.45 });
    walls.forEach(function (w) { io.observe(w.card); });
  }
  window.CTGuestbook = { wall: wall };

  // the home page's doodle of the week: shown for a week after it went up
  const week = document.querySelector(".doodle-week");
  if (week) {
    if (Date.now() < Number(week.getAttribute("data-until") || 0)) { week.hidden = false; wall(week); }
    else week.remove();
  }

  const box = document.querySelector(".guestbook");
  if (!box) return;

  // ---------- the pad ----------
  const open = box.querySelector(".gb-open"), form = box.querySelector(".gb-pad"), thanks = box.querySelector(".gb-thanks");
  const paper = form.querySelector(".gb-paper"), canvas = form.querySelector("canvas"), ctx = canvas.getContext("2d");
  const inkLeft = form.querySelector(".gb-ink"), msg = form.querySelector(".cf-msg");
  let strokes = [], cur = null, started = 0, sending = false;
  open.hidden = false;

  const count = function () { return strokes.reduce(function (a, s) { return a + s.length / 2; }, 0); };
  const dot = function (x, y) { ctx.fillRect(x - 1, y - 1, 2, 2); };
  // every grid cell between two points, so fast strokes stay joined
  function line(x0, y0, x1, y1) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      dot(x0, y0);
      if (x0 === x1 && y0 === y1) return;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function redraw() {
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = INK;
    strokes.forEach(function (s) {
      dot(s[0], s[1]);
      for (let i = 2; i < s.length; i += 2) line(s[i - 2], s[i - 1], s[i], s[i + 1]);
    });
    const n = count();
    paper.classList.toggle("inked", n > 0);
    inkLeft.textContent = n ? (n >= MAX ? "that's all the ink" : Math.round((n / MAX) * 100) + "% of the ink") : "";
  }
  const at = function (e) {
    const r = canvas.getBoundingClientRect();
    return [Math.max(0, Math.min(W - 1, Math.floor(((e.clientX - r.left) / r.width) * W))), Math.max(0, Math.min(H - 1, Math.floor(((e.clientY - r.top) / r.height) * H)))];
  };
  canvas.addEventListener("pointerdown", function (e) {
    if (count() >= MAX) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    if (!started) started = Date.now();
    const p = at(e);
    cur = [p[0], p[1]]; strokes.push(cur);
    ctx.fillStyle = INK; dot(p[0], p[1]); paper.classList.add("inked");
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!cur) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    (evs.length ? evs : [e]).forEach(function (ev) {
      const p = at(ev), lx = cur[cur.length - 2], ly = cur[cur.length - 1];
      if (p[0] === lx && p[1] === ly) return;
      if (count() >= MAX) return;
      cur.push(p[0], p[1]); ctx.fillStyle = INK; line(lx, ly, p[0], p[1]);
    });
  });
  const end = function () { if (cur) { cur = null; redraw(); } };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  form.querySelector(".gb-undo").addEventListener("click", function () { strokes.pop(); redraw(); });
  form.querySelector(".gb-clear").addEventListener("click", function () { strokes = []; redraw(); });
  open.addEventListener("click", function () {
    open.hidden = true; form.hidden = false; thanks.hidden = true; msg.textContent = "";
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  form.querySelector(".gb-cancel").addEventListener("click", function () { form.hidden = true; open.hidden = false; });

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (sending) return;
    if (count() < MIN) { msg.textContent = "Draw a little more first: a doodle, a signature, a hello."; return; }
    sending = true; form.classList.add("sending"); msg.textContent = "Sending…";
    const f = form.elements;
    try {
      const res = await fetch("/api/rpc", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "guest.sign", payload: {
          strokes: strokes, name: f.name.value, showPlace: f.showPlace.checked, website: f.website.value, elapsed: started ? Date.now() - started : 0,
        } }),
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || "That didn't send. Please try again.");
      strokes = []; redraw(); f.name.value = ""; started = 0;
      form.hidden = true; thanks.hidden = false; thanks.focus();
      document.dispatchEvent(new CustomEvent("ct:goal", { detail: { g: "guestbook" } }));
    } catch (err) {
      msg.textContent = err.message === "Failed to fetch" ? "Couldn't reach the server. Check your connection and try again." : err.message;
    }
    sending = false; form.classList.remove("sending");
  });
  redraw();
})();
