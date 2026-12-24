// Page transitions: the browser keeps the old page on screen until the new one
// is ready (cross-document View Transitions, switched on in style.css), then
// the new page slides in, dragged by a few cursors gripping its leading edge.
// Loaded in <head> so it's listening before the new page is first shown.
// Browsers without View Transitions, or with reduced motion, just load the page.
// Night mode: after dark in Abuja (7pm to 6am) the site dims. Set here, before
// the first paint, so a page never flashes light first. A visitor's own choice
// (the moon / sun on the dock) holds until the next switch: sunset or sunrise.
(function () {
  try {
    const NIGHT_FROM = 19, NIGHT_TO = 6;
    const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Lagos" }).format(new Date()));
    const auto = hour >= NIGHT_FROM || hour < NIGHT_TO;
    let pick = null;
    try { pick = JSON.parse(localStorage.getItem("ct-night") || "null"); } catch (e) {}
    const on = pick && pick.until > Date.now() ? pick.on : auto;
    const html = document.documentElement;
    html.classList.toggle("night", on);
    window.CTNight = { auto: auto, from: NIGHT_FROM, to: NIGHT_TO, hour: hour };
  } catch (e) {}
})();

(function () {
  if (!("onpagereveal" in window)) return;
  // the dock's order sets the direction: going right slides left, and back again
  const order = function (u) {
    let p = "/";
    try { p = new URL(u, location.href).pathname.replace(/\/$/, "") || "/"; } catch (e) {}
    if (p === "/") return 0;
    if (p.indexOf("/work/") === 0) return 0.5;
    const o = { "/studio": 1, "/art": 2, "/about": 3 }[p];
    return o == null ? 4 : o;
  };
  const CURSOR = ["#...........", "##..........", "#o#.........", "#oo#........", "#ooo#.......", "#oooo#......", "#ooooo#.....", "#oooooo#....",
    "#ooooooo#...", "#oooooooo#..", "#ooooo#####.", "#oo#oo#.....", "#o#.#oo#....", "##..#oo#....", "#....#oo#...", ".....#oo#...", "......##...."];
  function svg() {
    let r = "";
    CURSOR.forEach(function (row, y) {
      for (let x = 0; x < row.length; x++) if (row[x] !== ".") r += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + (row[x] === "#" ? "#111" : "#fff") + '"/>';
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 17" width="24" height="34" aria-hidden="true">' + r + "</svg>";
  }

  window.addEventListener("pagereveal", function (e) {
    const vt = e.viewTransition;
    if (!vt) return;
    let from = "";
    try { from = (navigation.activation && navigation.activation.from && navigation.activation.from.url) || ""; } catch (err) {}
    from = from || document.referrer;
    const back = !!from && order(from) > order(location.href);
    const root = document.documentElement;
    root.classList.add("vt", back ? "vt-back" : "vt-fwd");
    window.CTArrival = vt.finished.catch(function () {});

    // the cursors: a layer of its own, above both pages, moving with the new one
    const layer = document.createElement("div");
    layer.className = "vt-cursors" + (back ? " is-back" : ""); layer.setAttribute("aria-hidden", "true");
    const rail = document.createElement("div");
    rail.className = "vt-rail";
    const n = window.innerWidth < 760 ? 4 : 7;
    for (let i = 0; i < n; i++) {
      const c = document.createElement("span");
      c.className = "vt-c";
      c.style.top = (14 + (i + 0.5) * (72 / n) + (Math.random() - 0.5) * 8).toFixed(1) + "%";
      c.style.setProperty("--d", (i * 37) % 60 + "ms");
      c.innerHTML = svg();
      rail.appendChild(c);
    }
    layer.appendChild(rail);
    (document.body || root).appendChild(layer);
    vt.ready.then(function () { rail.classList.add("go"); }, function () { layer.remove(); });
    vt.finished.then(function () {
      root.classList.remove("vt", "vt-back", "vt-fwd");
      layer.classList.add("let-go");
      setTimeout(function () { layer.remove(); }, 700);
    }, function () { layer.remove(); });
  });
})();
