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
    { id: "rejected", name: "Rejected logos", pos: [0.22, 0.05], square: true, note:
      "Logos that didn't make the cut. Every brand goes through a few before the one that ships; tap one marked vs. what shipped to see them side by side.", items: [
      ["/assets/img/rejected/primetek-ssc-target.webp", "PrimeTEK Safety & Security", "Target mark", null, null, "/assets/img/clients/primetek-ssc.webp"],
      ["/assets/img/rejected/primetek-ssc-horse.webp", "PrimeTEK Safety & Security", "Knight mark", null, null, "/assets/img/clients/primetek-ssc.webp"],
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
      ["/assets/img/rejected/elpanthomath.webp", "El-Panthomath", "Four quarters", null, null, "/assets/img/clients/el-pantomath-park-84nwxa.png"],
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
      body += '<figure' + (it[5] ? ' class="has-final"' : "") + '><button type="button" data-i="' + i + '" aria-label="View ' + esc(it[1]) + (it[5] ? ", and the logo that shipped" : "") + '"><img src="' + it[0] + '" alt="' + esc(it[1]) + '" loading="lazy">' + (it[5] ? '<span class="final-tag">vs. what shipped</span>' : "") + "</button>" +
        "<figcaption>" + (it[3] ? '<a class="link" href="' + it[3] + '" target="_blank" rel="noopener">' + it[1] + "</a>" : it[1]) + "<span>" + it[2] +
        (it[4] ? ' · <a href="' + it[4] + '">case study</a>' : "") + "</span></figcaption></figure>";
    });
    window.Desk.open({
      id: f.id, title: f.name, count: f.items ? f.items.length + " items" : "", body: body, bodyClass: f.wide ? "wide" : f.square ? "square" : "",
      onOpen: function (win) {
        win.querySelectorAll("figure button").forEach(function (b) {
          b.addEventListener("click", function () { lightbox(f.items[+b.dataset.i]); });
        });
      },
    });
  }

  function lightbox(it) {
    const lb = document.createElement("div");
    lb.className = "lightbox";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-label", it[1]);
    if (it[5]) {
      lb.classList.add("pair");
      lb.innerHTML = '<div><div class="lb-pair">' +
        '<figure><img src="' + it[0] + '" alt="' + esc(it[1]) + ", " + esc(it[2]) + ' (rejected)"><figcaption><s>' + esc(it[2]) + "</s> didn't make the cut</figcaption></figure>" +
        '<span class="lb-vs" aria-hidden="true">vs.</span>' +
        '<figure class="lb-final"><span><img src="' + it[5] + '" alt="' + esc(it[1]) + ', the logo that shipped"></span><figcaption>What shipped</figcaption></figure>' +
        "</div><p>" + it[1] + " — click anywhere to close</p></div>";
    } else lb.innerHTML = '<div><img src="' + it[0] + '" alt="' + esc(it[1]) + '"><p>' + it[1] + " · " + it[2] + " — click anywhere to close</p></div>";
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

  // /art#doodle-wall opens the Doodle wall folder straight away
  if (location.hash === "#doodle-wall") {
    const gb = FOLDERS.find(function (f) { return f.guestbook; });
    if (gb) setTimeout(function () { openWindow(gb); }, 250);
  }

  document.getElementById("organize").addEventListener("click", organize);
  document.addEventListener("DOMContentLoaded", placeScattered);
  if (document.readyState !== "loading") placeScattered();
})();
