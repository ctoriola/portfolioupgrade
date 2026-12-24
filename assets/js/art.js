/* Art: a desktop of draggable folders that open into windows. */
(function () {
  "use strict";
  const FOLDERS = [
    { id: "posters", name: "Posters", pos: [0.06, 0.05], items: [
      ["/assets/img/posters/poster-1.webp", "Limitless", "Typographic poster"],
      ["/assets/img/posters/poster-2.webp", "Eid al-Maulud", "PrimeTEK Group"],
      ["/assets/img/posters/poster-3.webp", "Independence Day", "El-Panthomath Park"],
      ["/assets/img/posters/poster-4.webp", "Eid Mubarak", "Campaign poster"],
      ["/assets/img/posters/poster-5.webp", "Speak Up", "Granny Murray Schools"],
      ["/assets/img/posters/poster-waec.webp", "Best Wishes", "WAEC 2026 · Granny Murray Schools"],
      ["/assets/img/posters/poster-world-book-day.webp", "World Book Day", "Granny Murray Schools"],
      ["/assets/img/posters/poster-world-book-day-2.webp", "World Book Day", "Library edition · Granny Murray Schools"],
      ["/assets/img/posters/poster-press-freedom.webp", "Press Freedom Day", "Granny Murray Schools"],
      ["/assets/img/posters/poster-back-to-school.webp", "2 Days Left", "Resumption countdown · Granny Murray Schools"],
    ] },
    { id: "portraits", name: "Portraits", pos: [0.14, 0.05], items: [
      ["/assets/img/photos/charles-studio.webp", "Studio", "Portrait"],
      ["/assets/img/photos/charles-park.webp", "Abuja", "Portrait"],
      ["/assets/img/photos/charles-palms.webp", "Palms", "Portrait"],
    ] },
    { id: "rejected", name: "Rejected logos", pos: [0.22, 0.05], square: true, strip: true, note:
      "Logos that didn't make the cut. Every brand goes through a few before the one that ships.", items: [
      ["/assets/img/rejected/primetek-ssc-target.webp", "PrimeTEK Safety & Security", "Target mark"],
      ["/assets/img/rejected/primetek-ssc-horse.webp", "PrimeTEK Safety & Security", "Knight mark"],
      ["/assets/img/rejected/chrome-monogram.webp", "Chrome monogram", "Mirrored letters"],
      ["/assets/img/rejected/dml.webp", "Dynamic Manufacturers", "Wordmark"],
      ["/assets/img/rejected/idml.webp", "IDML", "Gear wordmark"],
      ["/assets/img/rejected/evonix-blue.webp", "EVoNix Autos", "Blue and lime"],
      ["/assets/img/rejected/evonix-teal.webp", "EVoNix Autos", "Teal"],
      ["/assets/img/rejected/primecornerstone.webp", "Primecornerstone", "Open corner"],
      ["/assets/img/rejected/flame-mark.webp", "Flame mark", "Gradient flames"],
      ["/assets/img/rejected/le-consulting-serif.webp", "LE Consulting", "Serif monogram"],
      ["/assets/img/rejected/le-consulting-diamond.webp", "LE Consulting", "Diamond monogram"],
      ["/assets/img/rejected/zero.webp", "Zero", "Peak mark"],
      ["/assets/img/rejected/khavohd-ateliers.webp", "Khavohd Ateliers", "Pixel steps"],
      ["/assets/img/rejected/elpanthomath.webp", "El-Panthomath", "Four quarters"],
    ] },
    { id: "more", name: "More work", pos: [0.30, 0.05], note:
      'There\'s more where this came from: event films, livestream clips, decks and the rest. Email me at <a href="mailto:toriola333@gmail.com">toriola333@gmail.com</a> and I\'ll share what fits what you\'re building.' },
  ];

  // the Doodle wall folder: drawings visitors left on the About page, published into
  // #guestbook-wall by Backstage
  const gbSource = document.getElementById("guestbook-wall");
  const gbCount = gbSource ? +(gbSource.querySelector(".gb-wall") || { dataset: {} }).dataset.count || 0 : 0;
  if (gbSource) FOLDERS.push({ id: "guestbook", name: "Doodle wall", pos: [0.38, 0.05], guestbook: true, full: gbCount > 0 });

  const desk = document.getElementById("desktop");
  const els = {};

  function placeScattered() {
    const W = window.innerWidth, H = window.innerHeight;
    const mobile = W < 760;
    FOLDERS.forEach(function (f, i) {
      const el = els[f.id];
      if (mobile) {
        el.style.left = (16 + (i % 3) * 100) + "px";
        el.style.top = (80 + Math.floor(i / 3) * 110) + "px";
      } else {
        el.style.left = Math.round(f.pos[0] * W) + "px";
        el.style.top = Math.round(f.pos[1] * H + 40) + "px";
      }
    });
  }
  function organize() {
    const W = window.innerWidth;
    const step = W < 760 ? 100 : 118;
    FOLDERS.forEach(function (f, i) {
      els[f.id].style.left = (W < 760 ? 16 : 60) + i * step + "px";
      els[f.id].style.top = (W < 760 ? 80 : 46) + "px";
      if (W < 760 && i >= 3) { els[f.id].style.left = 16 + (i - 3) * step + "px"; els[f.id].style.top = "190px"; }
    });
    document.getElementById("hint").classList.add("gone");
  }

  // ---------- windows (dragging, stacking and closing come from desk.js) ----------
  const esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  function openGuestbook(f) {
    const body = document.createElement("div");
    body.innerHTML = '<p class="note">' + (gbCount ? "Drawn by visitors, in the same pen as the dock's. " : "No drawings yet. ") +
      '<a href="/about#doodle-wall">Draw one</a> on the About page, or on any page with the dock\'s pen, and I\'ll pin it up here.</p>' + gbSource.innerHTML;
    window.Desk.open({
      id: f.id, title: f.name, count: gbCount ? gbCount + (gbCount === 1 ? " drawing" : " drawings") : "", body: body, bodyClass: "gb-win",
      onOpen: function (win) { if (window.CTGuestbook) window.CTGuestbook.wall(win); },
    });
  }
  function openWindow(f) {
    if (f.guestbook) return openGuestbook(f);
    let body = "";
    if (f.note) body += '<p class="note">' + f.note + "</p>";
    (f.items || []).forEach(function (it, i) {
      body += '<figure><button type="button" data-i="' + i + '" aria-label="View ' + esc(it[1]) + '"><img src="' + it[0] + '" alt="' + esc(it[1]) + '" loading="lazy"></button>' +
        "<figcaption>" + (it[3] ? '<a class="link" href="' + it[3] + '" target="_blank" rel="noopener">' + it[1] + "</a>" : it[1]) + "<span>" + it[2] +
        (it[4] ? ' · <a href="' + it[4] + '">case study</a>' : "") + "</span></figcaption></figure>";
    });
    window.Desk.open({
      id: f.id, title: f.name, count: f.items ? f.items.length + " items" : "", body: body, bodyClass: (f.wide ? "wide" : f.square ? "square" : "") + (f.strip ? " strip" : ""),
      onOpen: function (win, body) {
        if (f.strip) sideways(body);
        win.querySelectorAll("figure button").forEach(function (b) {
          b.addEventListener("click", function () { lightbox(f.items[+b.dataset.i]); });
        });
      },
    });
  }

  // a strip of thumbnails that scrolls sideways: swipe on touch; on a laptop the wheel
  // or trackpad moves it sideways, and the arrow keys step a card at a time
  function sideways(body) {
    body.tabIndex = 0;
    body.setAttribute("aria-label", "Logos, scroll sideways");
    const ends = function () {
      body.classList.toggle("at-start", body.scrollLeft < 4);
      body.classList.toggle("at-end", body.scrollLeft > body.scrollWidth - body.clientWidth - 4);
    };
    body.addEventListener("scroll", ends, { passive: true });
    body.addEventListener("wheel", function (e) {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;   // sideways already: native
      const max = body.scrollWidth - body.clientWidth;
      if ((e.deltaY < 0 && body.scrollLeft <= 0) || (e.deltaY > 0 && body.scrollLeft >= max)) return;
      e.preventDefault();
      body.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    }, { passive: false });
    body.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const card = body.querySelector("figure");
      body.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * (card ? card.offsetWidth + 14 : 200), behavior: "smooth" });
    });
    ends();
  }

  function lightbox(it) {
    const lb = document.createElement("div");
    lb.className = "lightbox";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-label", it[1]);
    lb.innerHTML = '<div><img src="' + it[0] + '" alt="' + esc(it[1]) + '"><p>' + it[1] + " · " + it[2] + " — click anywhere to close</p></div>";
    lb.addEventListener("click", function () { lb.remove(); });
    document.body.appendChild(lb);
  }
  // Escape closes the lightbox before any window
  window.Desk.beforeEscape.push(function () {
    const lb = document.querySelector(".lightbox");
    if (lb) { lb.remove(); return true; }
    return false;
  });

  // ---------- desktop icons ----------
  FOLDERS.forEach(function (f) {
    els[f.id] = window.Desk.icon(desk, {
      id: f.id, label: f.name,
      html: '<span class="f-closed" data-px="' + (f.full ? "folderFull" : "folder") + '" data-scale="2"></span><span class="f-open" data-px="folderOpen" data-scale="2"></span>',
      onOpen: function () { openWindow(f); },
    });
  });

  document.getElementById("organize").addEventListener("click", organize);
  document.addEventListener("DOMContentLoaded", placeScattered);
  if (document.readyState !== "loading") placeScattered();
})();
