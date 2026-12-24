/* Home: cursor-swarm intro, stacked project sheets, weighted scroll.
   The card animations live in scenes.js. */
(function () {
  "use strict";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // =========================================================
  // Intro: a flock of pixel cursors streams in and dives into
  // the phone in Charles's hands.
  // =========================================================
  function intro() {
    const body = document.body;
    const canvas = document.getElementById("swarm");
    const skip = document.getElementById("skip");
    const figure = document.getElementById("figure");
    let done = false;
    let raf = 0;

    function finish() {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      body.classList.remove("intro-running");
      body.classList.add("intro-done");
      const wrap = document.getElementById("intro");
      wrap.style.transition = "opacity .6s ease";
      wrap.style.opacity = "0";
      setTimeout(function () { wrap.remove(); skip.remove(); }, 700);
      try { sessionStorage.setItem("ct-intro", "1"); } catch (e) {}
      document.dispatchEvent(new Event("intro:done"));
    }

    let seen = false;
    try { seen = sessionStorage.getItem("ct-intro") === "1"; } catch (e) {}
    // automated and headless browsers (crawlers, AI agents, screenshot tools)
    // get the page straight away, without the intro
    if (reduce || seen || navigator.webdriver || !canvas.getContext) { finish(); return; }

    skip.addEventListener("click", finish);
    window.addEventListener("keydown", function (e) { if (e.key === "Escape") finish(); }, { once: true });

    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 0, H = 0;
    function size() {
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    }
    size();
    window.addEventListener("resize", size);

    // sprite from the shared pixel icon
    const rows = window.PX.ICONS.arrowCursor;
    const S = 2;
    const sprite = document.createElement("canvas");
    sprite.width = rows[0].length * S; sprite.height = rows.length * S;
    const sctx = sprite.getContext("2d");
    rows.forEach(function (r, y) {
      for (let x = 0; x < r.length; x++) {
        const c = r[x];
        if (c === ".") continue;
        sctx.fillStyle = c === "#" ? "#111" : "#fff";
        sctx.fillRect(x * S, y * S, S, S);
      }
    });

    function target() {
      const r = figure.getBoundingClientRect();
      return { x: r.left + r.width * 0.075, y: r.top + r.height * 0.625 };
    }

    const mobile = W < 760;
    const N = mobile ? 70 : 120;
    const birds = [];
    for (let i = 0; i < N; i++) {
      const vx0 = (mobile ? 2.6 : 4.2) + Math.random() * 2.2;
      birds.push({
        v0: vx0,
        x: -Math.random() * W * 0.9 - 30,
        y: H * (0.08 + Math.random() * (mobile ? 0.45 : 0.42)),
        vx: vx0,
        vy: (Math.random() - 0.5) * 0.6,
        ph: Math.random() * Math.PI * 2,
        delay: 0.9 + Math.random() * 1.3,
        s: 0.85 + Math.random() * 0.35,
        dead: false,
      });
    }

    // The real cursor is a rock in the stream: pointers part around it and
    // close up again behind it. On touch screens the rock sits wherever the
    // visitor taps (and follows a dragging finger), staying put after lift.
    const mouse = { x: -9999, y: -9999, on: false };
    const R = W < 760 ? 140 : 180;                      // radius of influence
    function onMove(e) {
      if (e.pointerType === "touch" && e.buttons === 0 && e.type === "pointermove") return;
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true;
    }
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", function () { mouse.on = false; });
    function avoid(b, dt) {
      if (!mouse.on) return;
      const cx = b.x + 8 * b.s, cy = b.y + 10 * b.s;    // sprite centre
      const dx = cx - mouse.x, dy = cy - mouse.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > R * R) return;
      const d = Math.sqrt(d2) || 1;
      const f = 1 - d / R, f2 = f * f;
      // shoved straight out from the rock...
      b.x += (dx / d) * (f2 * 34 + f * 6) * dt;
      b.y += (dy / d) * (f2 * 34 + f * 6) * dt;
      // ...and swept hard around it, on whichever side it is already on
      const v = Math.hypot(b.vx, b.vy) || 1;
      const nx = -b.vy / v, ny = b.vx / v;
      const side = (dx * nx + dy * ny) >= 0 ? 1 : -1;
      b.vx += nx * side * f * 2.6 * dt;
      b.vy += ny * side * f * 2.6 * dt;
    }

    const t0 = performance.now();
    let last = t0;
    function frame(now) {
      const t = (now - t0) / 1000;
      const dt = Math.min(2.5, (now - last) / 16.67);
      last = now;
      ctx.clearRect(0, 0, W, H);
      const T = target();
      let alive = 0;
      for (let i = 0; i < N; i++) {
        const b = birds[i];
        if (b.dead) continue;
        alive++;
        if (t < b.delay) {
          // cruise right in a loose, wavy flock
          b.vy += Math.sin(t * 2.2 + b.ph) * 0.03 * dt;
          avoid(b, dt);
          b.vy *= Math.pow(0.97, dt);                   // settle back into the flow
          b.vx += (b.v0 - b.vx) * 0.05 * dt;
          b.x += b.vx * dt; b.y += b.vy * dt;
        } else {
          // home in on the phone screen
          const dx = T.x - b.x, dy = T.y - b.y;
          const d = Math.hypot(dx, dy) || 1;
          const speed = Math.min(14, 5 + (t - b.delay) * 9);
          b.vx += ((dx / d) * speed - b.vx) * 0.09 * dt;
          b.vy += ((dy / d) * speed - b.vy) * 0.09 * dt;
          if (d > 70) avoid(b, dt);                     // never block the last dive in
          b.x += b.vx * dt; b.y += b.vy * dt;
          if (d < 50) b.s *= Math.pow(0.86, dt);
          if (d < 10 || b.s < 0.12) { b.dead = true; continue; }
        }
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.scale(b.s, b.s);
        ctx.drawImage(sprite, 0, 0);
        ctx.restore();
      }
      if ((alive === 0 && t > 1.5) || t > 5.2) {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerdown", onMove);
        finish(); return;
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  }

  // =========================================================
  // Featured kind words: once the flock has dived into the phone,
  // one cursor per testimonial comes back out, flies off the
  // screen and drags its card in to float behind Charles.
  // =========================================================
  function words() {
    const figure = document.getElementById("figure");
    const cards = Array.prototype.filter.call(document.querySelectorAll(".hw"), function (c) { return c.offsetParent !== null; });
    if (!cards.length) return;
    const land = function (c) { c.classList.remove("flying"); c.classList.add("landed"); };
    // a tap glides down to the full version and points it out
    cards.forEach(function (c) {
      c.addEventListener("click", function (e) {
        const full = document.getElementById(c.getAttribute("href").slice(1));
        if (!full) return;
        e.preventDefault();
        full.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        full.classList.remove("is-picked"); void full.offsetWidth; full.classList.add("is-picked");
      });
    });
    const still = reduce || navigator.webdriver || !window.Pull || !CSS.supports("translate", "1px");
    if (still) { cards.forEach(land); return; }

    function go() {
      // scrolled away already: they're just there
      if (figure.getBoundingClientRect().bottom < 0) { cards.forEach(land); return; }
      const phone = function () { const r = figure.getBoundingClientRect(); return { x: r.left + r.width * 0.075, y: r.top + r.height * 0.625 }; };
      const W = document.documentElement.clientWidth, H = window.innerHeight;
      cards.forEach(function (c, i) {
        const r = c.getBoundingClientRect(), p = phone();
        // off the screen, out along the line from the phone through its spot
        let dx = r.left + r.width / 2 - p.x, dy = r.top + r.height / 2 - p.y;
        const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
        let t = 40;
        while (t < 4000 && !(r.right + dx * t < 0 || r.left + dx * t > W || r.bottom + dy * t < 0 || r.top + dy * t > H)) t += 30;
        t += 40;
        const right = dx > 0;
        window.Pull.wait(i * 170).then(function () {
          return window.Pull.carry(c, {
            off: { x: dx * t, y: dy * t },
            grab: { x: right ? r.width - 34 : 26, y: 16 },
            rot0: right ? 9 : -9, origin: p, back: phone, grow: true, shrink: true, side: right ? 1 : -1,
            tIn: 640, tDrag: 1150, tOut: 620, bend: right ? -0.22 : 0.22,
            onStart: function () { c.classList.add("flying"); },
            onLand: function () { land(c); },
          });
        });
      });
    }
    // arriving from another page: wait until the page has slid in
    const start = function (ms) { Promise.resolve(window.CTArrival).then(function () { setTimeout(go, window.CTArrival ? 150 : ms); }); };
    if (document.body.classList.contains("intro-done")) start(500);
    else document.addEventListener("intro:done", function () { start(350); }, { once: true });
  }

  // =========================================================
  // Stacked work sheets: each sticky sheet slides over the last;
  // covered sheets shrink and dim a little.
  // =========================================================
  function stack() {
    const sheets = Array.prototype.slice.call(document.querySelectorAll("#stack .project"));
    sheets.forEach(function (el, i) {
      el.style.setProperty("--i", i);
      const sh = document.createElement("span");
      sh.className = "shade";
      el.appendChild(sh);
    });
    if (reduce) return;
    let ticking = false;
    // only sheets near the screen are looked at, and every position is read before
    // anything is written, so the browser lays the page out once per frame, not once
    // per sheet (that was most of the cost of scrolling here on a phone)
    const last = [];
    function update() {
      ticking = false;
      const vh = window.innerHeight;
      const tops = sheets.map(function (el) { return el.getBoundingClientRect().top; });
      const hs = sheets.map(function (el) { return el.offsetHeight; });
      for (let i = 0; i < sheets.length - 1; i++) {
        if (tops[i] > vh || tops[i + 1] > vh + hs[i]) { if (last[i]) { sheets[i].style.transform = ""; sheets[i].lastChild.style.opacity = ""; last[i] = 0; } continue; }
        const gap = tops[i + 1] - tops[i];                       // shrinks as next slides up
        const p = Math.min(1, Math.max(0, 1 - gap / hs[i]));
        const covered = sheets.length - 1 - i;                  // deeper sheets shrink a touch more
        const key = Math.round(p * 1000);
        if (key === last[i]) continue;                          // nothing changed: write nothing
        last[i] = key;
        sheets[i].style.transform = key ? "scale(" + (1 - p * Math.min(0.06, 0.025 * covered)).toFixed(4) + ")" : "";
        sheets[i].lastChild.style.opacity = (p * 0.12).toFixed(3);
      }
    }
    function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
  }

  // =========================================================
  // Weighted scrolling. Wheel input moves a target; the page eases
  // toward it (inertia). Scroll velocity then drives a damped spring
  // that lets the hero and the work heading lag and settle, so the
  // move from hero to work feels like it has mass.
  // =========================================================
  function physics() {
    if (reduce) return;
    const hero = document.querySelector(".hero");
    const copy = document.querySelector(".hero-copy");
    const figImg = document.querySelector(".hero-figure img");
    const head = document.querySelector(".work-head");
    const maxY = function () { return document.documentElement.scrollHeight - window.innerHeight; };

    let target = window.scrollY, current = window.scrollY, lastY = window.scrollY;
    let wheeling = false;
    // spring state (offset in px and its velocity)
    let off = 0, offV = 0;

    let ease = 0.075;                                   // lower = heavier
    const busy = function () { return document.body.classList.contains("intro-running"); };
    const clampY = function (v) { return Math.min(maxY(), Math.max(0, v)); };

    // mouse wheel / trackpad
    window.addEventListener("wheel", function (e) {
      if (e.ctrlKey || busy() || e.defaultPrevented) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;   // sideways (trackpad): native, e.g. the brand row
      e.preventDefault();
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
      if (!wheeling) { target = current = window.scrollY; }
      target = clampY(target + d);
      ease = 0.075;
      wheeling = true;
    }, { passive: false });

    // Touch scrolls natively. (It used to be driven from here, finger and flick,
    // which on phones meant every frame of scrolling waited on JavaScript: it felt
    // laggy on a Pixel 7.) The hero and heading still lag and settle, from the
    // scroll speed, below.

    // keyboard, scrollbar or anchor jumps: hand control back to native scroll
    ["keydown", "mousedown"].forEach(function (ev) {
      window.addEventListener(ev, function () { wheeling = false; }, { passive: true });
    });

    // the loop runs only while something moves, and sleeps once it settles
    let raf = 0, still = 0;
    const wake = function () { still = 0; if (!raf) raf = requestAnimationFrame(tick); };
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("wheel", wake, { passive: true });

    function tick() {
      raf = 0;
      if (wheeling) {
        current += (target - current) * ease;
        if (Math.abs(target - current) < 0.4) { current = target; wheeling = false; }
        window.scrollTo(0, current);
      }
      const y = window.scrollY;
      const vel = y - lastY;                            // px per frame
      lastY = y;

      // damped spring: pushed by scroll velocity, pulled back to 0
      const k = 0.07, damp = 0.88;
      offV = (offV + (vel * 1.6 - off) * k) * damp;
      off += offV;
      const o = Math.max(-90, Math.min(90, off));

      // hero: content drifts slower than the page and sinks back
      const h = hero.offsetHeight;
      if (y < h * 1.2) {
        const p = Math.min(1, y / h);
        copy.style.transform = "translate3d(0," + (y * 0.32 + o * 0.35).toFixed(1) + "px,0)";
        copy.style.opacity = (1 - p * 1.1).toFixed(3);
        figImg.style.transform = "translate3d(0," + (y * 0.12 + o * 0.2).toFixed(1) + "px,0) scale(" + (1 - p * 0.06).toFixed(4) + ")";
      }
      // work heading: rises in with a lag, overshoots slightly, settles
      head.style.transform = Math.abs(o) < 0.05 ? "" : "translate3d(0," + (o * 0.9).toFixed(1) + "px,0)";
      // settled: no wheel glide, no spring, page not moving for a few frames
      if (!wheeling && Math.abs(off) < 0.05 && Math.abs(offV) < 0.05 && vel === 0) { if (++still > 3) { off = offV = 0; return; } } else still = 0;
      raf = requestAnimationFrame(tick);
    }
    wake();
  }

  // =========================================================
  // The brand row scrolls sideways: swipe on touch; on a laptop the
  // wheel over it moves it sideways (then the page carries on once it
  // reaches an end), trackpads swipe it, and the mouse can drag it.
  // The edges fade where there are more logos to see.
  // =========================================================
  function brandRow() {
    const row = document.querySelector(".clients-row");
    if (!row) return;
    const max = function () { return row.scrollWidth - row.clientWidth; };
    function ends() {
      const m = max();
      row.classList.toggle("can-scroll", m > 2);
      row.classList.toggle("at-start", row.scrollLeft < 2);
      row.classList.toggle("at-end", row.scrollLeft > m - 2);
    }
    row.addEventListener("scroll", ends, { passive: true });
    window.addEventListener("resize", ends);
    window.addEventListener("load", ends);
    if ("ResizeObserver" in window) new ResizeObserver(ends).observe(row);
    // wheel: sideways until an end, then the page scrolls as usual
    let goal = null, raf = 0;
    function glide() {
      raf = 0;
      if (goal === null) return;                            // grabbed meanwhile
      const before = row.scrollLeft, d = goal - before;
      if (Math.abs(d) < 0.5) { row.scrollLeft = goal; goal = null; return; }
      row.scrollLeft = before + d * 0.22;
      if (Math.abs(row.scrollLeft - before) < 0.1) { goal = null; return; }   // can't go further (an end)
      raf = requestAnimationFrame(glide);
    }
    row.addEventListener("wheel", function (e) {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;   // sideways already: native
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, from = goal === null ? row.scrollLeft : goal;
      if ((d < 0 && row.scrollLeft <= 1 && from <= 1) || (d > 0 && row.scrollLeft >= max() - 1 && from >= max() - 1)) return;   // at an end: the page takes it
      e.preventDefault();
      goal = Math.max(0, Math.min(max(), from + d));
      if (!raf) raf = requestAnimationFrame(glide);
    }, { passive: false });
    // mouse: grab and drag
    let drag = null;
    row.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse" || e.button !== 0 || max() <= 2) return;
      drag = { x: e.clientX, left: row.scrollLeft, id: e.pointerId };
      goal = null;
    });
    row.addEventListener("pointermove", function (e) {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!row.classList.contains("dragging") && Math.abs(dx) > 4) { row.classList.add("dragging"); row.setPointerCapture(drag.id); }
      if (row.classList.contains("dragging")) row.scrollLeft = drag.left - dx;
    });
    const stop = function () { drag = null; row.classList.remove("dragging"); };
    row.addEventListener("pointerup", stop);
    row.addEventListener("pointercancel", stop);
    row.addEventListener("dragstart", function (e) { e.preventDefault(); });   // the logos themselves don't drag off
    ends();
  }

  document.addEventListener("DOMContentLoaded", function () {
    brandRow();
    words();
    intro();
    stack();
    physics();
  });
})();
