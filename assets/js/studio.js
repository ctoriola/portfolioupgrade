/* Moved out of studio.html so the site's security policy can refuse inline scripts. */
/* Vertical scroll drives the horizontal track on wide screens. */
(function () {
  const fun = document.getElementById("fun");
  const track = document.getElementById("track");
  const bar = document.getElementById("progress");
  const rail = track.parentElement;
  const mq = window.matchMedia("(max-width: 760px)");
  let dist = 0;
  function measure() {
    if (mq.matches) { fun.style.removeProperty("--fun-h"); track.style.transform = ""; return; }
    const rail = track.parentElement.getBoundingClientRect();
    dist = Math.max(0, track.scrollWidth - rail.width + 60);
    fun.style.setProperty("--fun-h", (window.innerHeight + dist) + "px");
    update();
  }
  function update() {
    if (mq.matches) return;
    const y = Math.min(Math.max(window.scrollY - fun.offsetTop, 0), dist);
    track.style.transform = "translate3d(" + (-y) + "px,0,0)";
    bar.style.width = (dist ? (y / dist) * 100 : 0) + "%";
    rail.style.setProperty("--fl", Math.min(48, y * 0.5).toFixed(1) + "px");
  }
  window.addEventListener("scroll", update, { passive: true });

  // Sideways input moves through the shelves too: a trackpad swipe left or
  // right, shift + mouse wheel, a tilt wheel, or the left / right arrow keys.
  // It all becomes page scroll, so the progress bar and position stay in sync.
  document.documentElement.style.overscrollBehaviorX = "none";   // no back-swipe
  let goal = null, raf = 0;
  function glide() {
    const y = window.scrollY, d = goal - y;
    if (Math.abs(d) < 0.5) { window.scrollTo(0, goal); goal = null; raf = 0; return; }
    window.scrollTo(0, y + d * 0.2);
    raf = requestAnimationFrame(glide);
  }
  function nudge(px, smooth) {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (!smooth) { goal = null; cancelAnimationFrame(raf); raf = 0; window.scrollBy(0, px); return; }
    goal = Math.min(max, Math.max(0, (goal === null ? window.scrollY : goal) + px));
    if (!raf) raf = requestAnimationFrame(glide);
  }
  window.addEventListener("wheel", function (e) {
    if (mq.matches || e.ctrlKey) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerWidth : 1;
    let dx = e.deltaX * unit;
    if (e.shiftKey && !dx) dx = e.deltaY * unit;          // shift + wheel
    if (!dx || Math.abs(dx) <= Math.abs(e.deltaY * unit) && !e.shiftKey) return;   // mostly vertical: native
    e.preventDefault();
    nudge(dx, Math.abs(dx) >= 40);                        // trackpads track 1:1, notchy wheels glide
  }, { passive: false });
  window.addEventListener("keydown", function (e) {
    if (mq.matches || e.altKey || e.metaKey || e.ctrlKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === "ArrowRight") { e.preventDefault(); nudge(160, true); }
    if (e.key === "ArrowLeft") { e.preventDefault(); nudge(-160, true); }
  });

  window.addEventListener("resize", measure);
  window.addEventListener("load", measure);
  document.addEventListener("DOMContentLoaded", measure);
})();
/* Event film loops: play only while on screen; stills for reduced motion or data saver. */
(function () {
  const vids = document.querySelectorAll(".reel video");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || (navigator.connection && navigator.connection.saveData);
  if (still || !vids.length || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { e.isIntersecting ? e.target.play().catch(function () {}) : e.target.pause(); });
  }, { threshold: 0.25 });
  vids.forEach(function (v) { io.observe(v); });
})();
