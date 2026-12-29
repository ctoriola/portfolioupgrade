/* Shared: pixel icons, bottom dock, custom cursors, small helpers. */
(function () {
  "use strict";

  // ---------- pixel art ----------
  // '#' = ink, 'o' = paper, 'b' = blue, 'w' = white, '.' = transparent
  const ICONS = {
    folder: [
      ".######...............",
      "#oooooo#..............",
      "#ooooooo##############",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      ".####################.",
    ],
    folderFull: [
      "........###########...",
      "........#ooooooooo#...",
      "........#oo###########",
      ".######.#oo#ooooooooo#",
      "#oooooo##oo#ooooooooo#",
      "######################",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      "#oooooooooooooooooooo#",
      ".####################.",
    ],
    folderOpen: [
      ".######...............",
      "#oooooo#..............",
      "#ooooooo###########...",
      "#ooooooooooooooooo#...",
      "#oooo###################",
      "#ooo#oooooooooooooooooo#",
      "#ooo#ooooooooooooooooo#.",
      "#oo#oooooooooooooooooo#.",
      "#oo#ooooooooooooooooo#..",
      "#o#oooooooooooooooooo#..",
      "#o#ooooooooooooooooo#...",
      "##oooooooooooooooooo#...",
      "#oooooooooooooooooo#....",
      ".##################.....",
    ],
    arrowCursor: [
      "#...........",
      "##..........",
      "#o#.........",
      "#oo#........",
      "#ooo#.......",
      "#oooo#......",
      "#ooooo#.....",
      "#oooooo#....",
      "#ooooooo#...",
      "#oooooooo#..",
      "#ooooo#####.",
      "#oo#oo#.....",
      "#o#.#oo#....",
      "##..#oo#....",
      "#....#oo#...",
      ".....#oo#...",
      "......##....",
    ],
    hand: [
      ".....##.........",
      "....#ww#........",
      "....#ww#........",
      "....#ww#........",
      "....#ww###......",
      "....#ww#ww###...",
      "....#ww#ww#ww##.",
      ".##.#ww#ww#ww#w#",
      "#ww##wwwwwwwwww#",
      "#www#wwwwwwwwww#",
      ".#wwwwwwwwwwwww#",
      "..#wwwwwwwwwwww#",
      "..#wwwwwwwwwww#.",
      "...#wwwwwwwwww#.",
      "...#wwwwwwwww#..",
      "....#wwwwwwww#..",
      "....##########..",
    ],
    moon: [
      "....####....",
      "..##..#.....",
      ".#...#......",
      ".#..#.......",
      "#...#.......",
      "#...#.......",
      "#...#.......",
      "#....#......",
      ".#....##..#.",
      ".#......##..",
      "..##......#.",
      "....######..",
    ],
    sun: [
      ".....##.....",
      ".#........#.",
      "..#.####.#..",
      "...#....#...",
      "..#......#..",
      "##.#....#.##",
      "##.#....#.##",
      "..#......#..",
      "...#....#...",
      "..#.####.#..",
      ".#........#.",
      ".....##.....",
    ],
    pen: [
      "............##..",
      "...........#ww#.",
      "..........#www#.",
      ".........#www#..",
      "........#www#...",
      ".......#www#....",
      "......#www#.....",
      ".....#www#......",
      "....#www#.......",
      "...#www#........",
      "..#www#.........",
      "..#ww#..........",
      ".#w##...........",
      ".##.............",
    ],
    eraser: [
      ".......######...",
      "......#bbbbbb#..",
      ".....#bbbbbbbb#.",
      "....#bbbbbbbb#..",
      "...#wwwwbbbb#...",
      "..#wwwwwwbb#....",
      ".#wwwwwwww#.....",
      "#wwwwwwww#......",
      "#wwwwwww#.......",
      ".#wwwww#........",
      "..#####.........",
    ],
    trash: [
      "....####....",
      "############",
      ".#oooooooo#.",
      ".#o#oo#o#o#.",
      ".#o#oo#o#o#.",
      ".#o#oo#o#o#.",
      ".#o#oo#o#o#.",
      ".#oooooooo#.",
      "..########..",
    ],
    close: [
      "##.....##",
      ".##...##.",
      "..##.##..",
      "...###...",
      "..##.##..",
      ".##...##.",
      "##.....##",
    ],
    mail: [
      "##################",
      "#oooooooooooooooo#",
      "##oooooooooooooo##",
      "#o#oooooooooooo#o#",
      "#oo##oooooooo##oo#",
      "#oooo##oooo##oooo#",
      "#oooooo####oooooo#",
      "#oooooooooooooooo#",
      "#oooooooooooooooo#",
      "#oooooooooooooooo#",
      "##################",
    ],
    github: [
      ".##..........##.",
      ".#o#........#o#.",
      ".#oo########oo#.",
      ".#oooooooooooo#.",
      "#oooooooooooooo#",
      "#ooo##oooo##ooo#",
      "#ooo##oooo##ooo#",
      "#oooooooooooooo#",
      "#oooooo##oooooo#",
      ".#oooooooooooo#.",
      "..############..",
      "...#o#....#o#...",
      "...###....###...",
    ],
    linkedin: [
      "##############",
      "#oooooooooooo#",
      "#o##ooooooooo#",
      "#o##ooooooooo#",
      "#oooooooooooo#",
      "#o##o##o###oo#",
      "#o##o###oo##o#",
      "#o##o##oooo#o#",
      "#o##o##oooo#o#",
      "#o##o##oooo#o#",
      "#oooooooooooo#",
      "##############",
    ],
    ext: [
      "..#####",
      ".....##",
      "....#.#",
      "...#..#",
      "..#....",
      ".#.....",
      "#......",
    ],
    arrowRight: [
      "......#....",
      ".......#...",
      "........#..",
      "#.#.#####.#",
      "........#..",
      ".......#...",
      "......#....",
    ],
    windowOut: [
      "....##########..",
      "...#oooooooooo#.",
      "..#oooooooooooo#",
      "##################",
      "#oooooooooooooooo#",
      "#oooooooooooooooo#",
      "#oooooo#####ooooo#",
      "#oooooooo###ooooo#",
      "#ooooooo#o##ooooo#",
      "#oooooo#oo#oooooo#",
      "#ooooo#ooooooooo#.",
      "#oooooooooooooooo#",
      "##################",
    ],
    peace: [
      "..##..##....",
      ".#oo##oo#...",
      ".#oo##oo#...",
      ".#oo##oo#...",
      ".#oo##oo#...",
      ".#oo##oo###.",
      "##ooooooooo#",
      "#oooooooooo#",
      "#oooooooooo#",
      ".#ooooooooo#",
      "..#ooooooo#.",
      "...#######..",
    ],
    film: [
      "################",
      "#o#oooooooooo#o#",
      "###oooooooooo###",
      "#o#oooooooooo#o#",
      "###oooooooooo###",
      "#o#oooooooooo#o#",
      "###oooooooooo###",
      "#o#oooooooooo#o#",
      "################",
    ],
    camera: [
      "....######......",
      "...#oooooo#.....",
      "################",
      "#oooooo##ooooo##",
      "#ooooo#oo#oooo##",
      "#oooo#oooo#oooo#",
      "#oooo#oooo#oooo#",
      "#ooooo#oo#ooooo#",
      "#oooooo##oooooo#",
      "################",
    ],
    brush: [
      "..........####",
      ".........#oo#.",
      "........#oo#..",
      ".......#oo#...",
      "......#oo#....",
      "....####......",
      "...#bbb#......",
      "..#bbbb#......",
      ".#bbbb#.......",
      "#bbb##........",
    ],
    grid: [
      "###...###",
      "#o#...#o#",
      "###...###",
      ".........",
      ".........",
      "###...###",
      "#o#...#o#",
      "###...###",
    ],
    // Backstage lock screen: closed, and with the shackle lifted
    lock: [
      "..............",
      "....######....",
      "...#oooooo#...",
      "..#oo####oo#..",
      "..#o#....#o#..",
      "..#o#....#o#..",
      "..#o#....#o#..",
      "##############",
      "#oooooooooooo#",
      "#oooooooooooo#",
      "#ooooo##ooooo#",
      "#ooooo##ooooo#",
      "#oooooo#ooooo#",
      "#oooooooooooo#",
      "##############",
    ],
    lockOpen: [
      "....######....",
      "...#oooooo#...",
      "..#oo####oo#..",
      "..#o#....#o#..",
      "..#o#.........",
      "..#o#.........",
      "..#o#.........",
      "##############",
      "#oooooooooooo#",
      "#oooooooooooo#",
      "#ooooo##ooooo#",
      "#ooooo##ooooo#",
      "#oooooo#ooooo#",
      "#oooooooooooo#",
      "##############",
    ],
    // Backstage desktop
    trafficLight: [
      ".########.",
      "#oooooooo#",
      "#oo####oo#",
      "#o#rrrr#o#",
      "#o#rrrr#o#",
      "#oo####oo#",
      "#oo####oo#",
      "#o#aaaa#o#",
      "#o#aaaa#o#",
      "#oo####oo#",
      "#oo####oo#",
      "#o#gggg#o#",
      "#o#gggg#o#",
      "#oo####oo#",
      "#oooooooo#",
      ".########.",
      "....##....",
      "....##....",
    ],
    eye: [
      "......######......",
      "...###oooooo###...",
      ".##ooooo##ooooo##.",
      "#ooooo#bbbb#ooooo#",
      "#oooo#bbkkbb#oooo#",
      "#oooo#bbkkbb#oooo#",
      "#ooooo#bbbb#ooooo#",
      ".##ooooo##ooooo##.",
      "...###oooooo###...",
      "......######......",
    ],
    bubble: [
      "..############..",
      ".#oooooooooooo#.",
      "#oooooooooooooo#",
      "#oo##########oo#",
      "#oooooooooooooo#",
      "#oo########oooo#",
      "#oooooooooooooo#",
      "#oo#####ooooooo#",
      ".#oooooooooooo#.",
      "..####oo######..",
      ".....#oo#.......",
      "....#oo#........",
      "...###..........",
    ],
    rocket: [
      "......##......",
      ".....#oo#.....",
      "....#oooo#....",
      "....#oooo#....",
      "...#oooooo#...",
      "...#oo##oo#...",
      "...#o#bb#o#...",
      "...#o#bb#o#...",
      "...#oo##oo#...",
      "...#oooooo#...",
      "..##oooooo##..",
      ".#o#oooooo#o#.",
      "#oo#oooooo#oo#",
      "####oooooo####",
      "....######....",
      "....#aaaa#....",
      ".....aaaa.....",
      "......aa......",
    ],
    board: [
      "################",
      "#cccccccccccccc#",
      "#c##c..ccccccc.#",
      "#c#bb#ccrrc.c..#",
      "#c#bb#ccrrcccc.#",
      "#c####ccc#cc.cc#",
      "#cccccccc#cccc.#",
      "#cyyyy.ccccwwwc#",
      "#cyyyyccc.cwwwc#",
      "#cyyyyc.cccwwwc#",
      "#cccccccccccccc#",
      "################",
    ],
    note: [
      "##############",
      "#yyyyyyyyyyyy#",
      "#yykkkkkkkkyy#",
      "#yyyyyyyyyyyy#",
      "#yykkkkkkkkyy#",
      "#yyyyyyyyyyyy#",
      "#yykkkkkyyyyy#",
      "#yyyyyyyyyyyy#",
      "#yyyyyyyyy####",
      "#yyyyyyyyy#y#.",
      "#yyyyyyyyy##..",
      "###########...",
    ],
    speaker: [
      "......#.....",
      ".....##..#..",
      "....#o#...#.",
      "####oo#.#..#",
      "#ooooo#..#.#",
      "#ooooo#..#.#",
      "#ooooo#..#.#",
      "####oo#.#..#",
      "....#o#...#.",
      ".....##..#..",
      "......#.....",
    ],
    speakerOff: [
      "......#.....",
      ".....##.....",
      "....#o#.....",
      "####oo#.#..#",
      "#ooooo#..##.",
      "#ooooo#..##.",
      "#ooooo#.#..#",
      "####oo#.....",
      "....#o#.....",
      ".....##.....",
      "......#.....",
    ],
  };

  // mirrored copy for "back" links
  ICONS.arrowLeft = ICONS.arrowRight.map(function (r) { return r.split("").reverse().join(""); });

  const PALETTE = { "#": "currentColor", o: "#fff", w: "#fff", b: "#2f5bff", r: "#ff5f57", a: "#febc2e", g: "#28c840", y: "#ffd84d", k: "#111", c: "#b8834f" };

  function pixelSVG(rows, scale, opts) {
    opts = opts || {};
    const w = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    const h = rows.length;
    const pal = Object.assign({}, PALETTE, opts.palette || {});
    let rects = "";
    rows.forEach(function (row, y) {
      let x = 0;
      while (x < row.length) {
        const c = row[x];
        if (c === "." || c === " ") { x++; continue; }
        let run = 1;
        while (row[x + run] === c) run++;
        rects += '<rect x="' + x + '" y="' + y + '" width="' + run + '" height="1" fill="' + pal[c] + '"/>';
        x += run;
      }
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + " " + h + '" width="' + w * scale + '" height="' + h * scale + '" aria-hidden="true" focusable="false">' + rects + "</svg>";
  }

  function iconToDataURL(name, scale, palette) {
    const svg = pixelSVG(ICONS[name], scale, { palette: Object.assign({ "#": "#111" }, palette || {}) });
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  }

  function renderIcons(root) {
    (root || document).querySelectorAll("[data-px]").forEach(function (el) {
      const name = el.getAttribute("data-px");
      if (!ICONS[name]) return;
      const scale = parseFloat(el.getAttribute("data-scale") || "2");
      const pal = {};
      if (el.hasAttribute("data-ink")) pal["#"] = el.getAttribute("data-ink");
      if (el.hasAttribute("data-fill")) { pal.o = el.getAttribute("data-fill"); pal.w = el.getAttribute("data-fill"); }
      el.classList.add("px");
      el.innerHTML = pixelSVG(ICONS[name], scale, { palette: pal });
    });
  }

  // ---------- bottom dock ----------
  function buildDock() {
    const page = document.body.getAttribute("data-page") || "builds";
    const links = [["builds", "/"], ["studio", "/studio"], ["art", "/art"], ["about", "/about"]];
    const nav = document.createElement("nav");
    nav.className = "dock";
    nav.setAttribute("aria-label", "Primary");
    nav.innerHTML =
      '<div class="dock-left">' +
        '<button class="dock-home" type="button" aria-expanded="true" aria-controls="dock-links" aria-label="Hide menu">' +
          '<span class="f-open" data-px="folderOpen" data-scale="2"></span>' +
          '<span class="f-closed" data-px="folderFull" data-scale="2"></span>' +
        "</button>" +
        '<div class="dock-links" id="dock-links">' +
          links.map(function (l) {
            return '<a href="' + l[1] + '"' + (l[0] === page ? ' aria-current="page"' : "") + ">" + l[0] + "</a>";
          }).join("") +
        "</div>" +
      "</div>" +
      '<div class="dock-right">' +
        '<button class="dock-tool" type="button" data-cursor="pen" aria-pressed="false" aria-label="Pen: draw on the page"><span class="tip">draw</span><span data-px="pen" data-scale="1.6" data-ink="#2f5bff"></span></button>' +
        '<button class="dock-tool" type="button" data-cursor="eraser" aria-pressed="false" aria-label="Eraser: erase drawings"><span class="tip">erase</span><span data-px="eraser" data-scale="1.6" data-ink="#2f5bff"></span></button>' +
        '<button class="dock-tool dock-night" type="button" aria-pressed="false" aria-label="Lights"><span class="tip">lights</span><span class="dn-moon" data-px="moon" data-scale="2"></span><span class="dn-sun" data-px="sun" data-scale="2"></span></button>' +
        '<a class="dock-mail" href="mailto:toriola333@gmail.com" aria-label="Email Charles">' +
          '<span class="tip">toriola333@gmail.com</span>' +
          '<span data-px="windowOut" data-scale="2"></span>' +
        "</a>" +
      "</div>";
    const fade = document.createElement("div");
    fade.className = "dock-fade";
    document.body.appendChild(fade);
    document.body.appendChild(nav);
    setupFolder(nav);
  }

  // The open folder collapses the nav links into itself (and becomes a
  // closed folder); clicking it again lets them back out. Remembered.
  function setupFolder(nav) {
    const btn = nav.querySelector(".dock-home");
    const wrap = nav.querySelector(".dock-links");
    const items = Array.prototype.slice.call(wrap.querySelectorAll("a"));
    function aim() {
      // distance from each link back to the folder's mouth
      const f = btn.getBoundingClientRect();
      const fx = f.left + f.width * 0.55;
      items.forEach(function (a, i) {
        const r = a.getBoundingClientRect();
        a.style.setProperty("--dx", (fx - (r.left + r.width / 2)).toFixed(1) + "px");
        a.style.setProperty("--d-in", ((items.length - 1 - i) * 45) + "ms");
        a.style.setProperty("--d-out", (i * 55) + "ms");
      });
    }
    function set(closed, animate) {
      if (closed) aim();
      nav.classList.toggle("no-anim", !animate);
      nav.classList.toggle("collapsed", closed);
      btn.setAttribute("aria-expanded", String(!closed));
      btn.setAttribute("aria-label", closed ? "Show menu" : "Hide menu");
      items.forEach(function (a) { a.tabIndex = closed ? -1 : 0; });
      if (animate) {
        btn.classList.remove("gulp"); void btn.offsetWidth; btn.classList.add("gulp");
      }
      try { localStorage.setItem("ct-nav", closed ? "closed" : "open"); } catch (e) {}
    }
    let start = false;
    try { start = localStorage.getItem("ct-nav") === "closed"; } catch (e) {}
    // apply the saved state straight away (no animation, no flash), then
    // re-aim once fonts have settled
    set(start, false);
    requestAnimationFrame(function () { requestAnimationFrame(function () { nav.classList.remove("no-anim"); }); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (nav.classList.contains("collapsed")) aim(); });
    btn.addEventListener("click", function () { set(!nav.classList.contains("collapsed"), true); });
    window.addEventListener("resize", function () { if (nav.classList.contains("collapsed")) aim(); });
  }

  // ---------- pen / eraser tools ("click to use") ----------
  // The chosen tool follows the visitor from page to page (localStorage,
  // forgotten after two hours idle so a later visit starts fresh). The bottom dock and the drawing toolbar sit
  // above the ink, so navigation and "Done" always stay clickable.
  const TOOLS = ["pen", "eraser"];
  let tool = null;
  function setTool(next) {
    if (next === tool) next = null;
    tool = next;
    TOOLS.forEach(function (t) { document.body.classList.toggle("cursor-" + t, tool === t); });
    document.body.classList.toggle("drawing", !!tool);
    document.querySelectorAll("[data-cursor]").forEach(function (b) {
      const on = b.getAttribute("data-cursor") === tool;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    try {
      tool ? localStorage.setItem("ct-tool", JSON.stringify({ tool: tool, t: Date.now() }))
           : localStorage.removeItem("ct-tool");
    } catch (e) {}
    document.dispatchEvent(new CustomEvent("ct-tool", { detail: tool }));
  }
  function setupCursors() {
    const root = document.documentElement;
    root.style.setProperty("--cursor-eraser", 'url("' + iconToDataURL("eraser", 2, { w: "#fff" }) + '") 2 20');
    root.style.setProperty("--cursor-pen", 'url("' + iconToDataURL("pen", 2, { w: "#fff" }) + '") 2 26');
    try { localStorage.removeItem("ct-cursor"); } catch (e) {}   // old setting
    document.querySelectorAll("[data-cursor]").forEach(function (btn) {
      btn.addEventListener("click", function (e) { e.stopPropagation(); setTool(btn.getAttribute("data-cursor")); });
    });
    let keep = null;
    try {
      const raw = JSON.parse(localStorage.getItem("ct-tool") || "null");
      if (raw && Date.now() - raw.t < 2 * 60 * 60 * 1000) keep = raw.tool;
      sessionStorage.removeItem("ct-tool");           // older builds kept it here
    } catch (e) {}
    if (TOOLS.indexOf(keep) !== -1) setTool(keep);
  }
  window.CTTool = { set: setTool, get: function () { return tool; } };

  // ---------- cursors that carry things into place ----------
  // Pull.carry(el, opts): a pixel cursor flies in from opts.origin, grabs el
  // (which starts opts.off away from where it belongs), drags it home, lets go
  // and leaves for opts.back. Uses the separate `translate` and `rotate`
  // properties, so it never fights an element's own transform.
  const ease = {
    inOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    in: function (t) { return t * t * t; },
    back: function (t) { const c = 1.25, c3 = c + 1; return 1 + c3 * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  };
  const quad = function (a, c, b, t) { const u = 1 - t; return u * u * a + 2 * u * t * c + t * t * b; };
  function tween(ms, fn) {
    return new Promise(function (done) {
      const t0 = performance.now();
      (function step(now) {
        const t = Math.min(1, (now - t0) / ms);
        fn(t);
        if (t < 1) requestAnimationFrame(step); else done();
      })(t0);
    });
  }
  const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function makeCursor() {
    const c = document.createElement("span");
    c.className = "pull-cursor";
    c.setAttribute("aria-hidden", "true");
    c.innerHTML = pixelSVG(ICONS.arrowCursor, 2, { palette: { "#": "#111" } });
    let layer = document.querySelector(".pull-layer");
    if (!layer) { layer = document.createElement("div"); layer.className = "pull-layer"; layer.setAttribute("aria-hidden", "true"); document.body.appendChild(layer); }
    layer.appendChild(c);
    return c;
  }
  const put = function (c, x, y, s) { c.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) scale(" + s.toFixed(3) + ")"; };
  const restRotate = function (el) { const r = parseFloat(getComputedStyle(el).rotate); return isNaN(r) ? 0 : r; };

  async function carry(el, o) {
    const c = makeCursor();
    const rest = o.rest != null ? o.rest : restRotate(el);
    const off = o.off, grab = o.grab, rot0 = o.rot0 || 0;
    // where el belongs right now (follows the page if it scrolls meanwhile)
    let tx = off.x, ty = off.y;
    const home = function () { const r = el.getBoundingClientRect(); return { x: r.left - tx, y: r.top - ty }; };
    const set = function (x, y, rot, op) {
      tx = x; ty = y;
      el.style.translate = x.toFixed(1) + "px " + y.toFixed(1) + "px";
      el.style.rotate = (rest + rot).toFixed(2) + "deg";
      if (op != null) el.style.opacity = op.toFixed(3);
    };
    set(off.x, off.y, rot0, o.opacity0);
    if (o.onStart) o.onStart();
    const bend = o.bend == null ? 0.18 : o.bend;
    // 1. out to the grab point
    await tween(o.tIn || 520, function (t) {
      const h = home(), gx = h.x + off.x + grab.x, gy = h.y + off.y + grab.y;
      const cx = (o.origin.x + gx) / 2 + (gy - o.origin.y) * bend, cy = (o.origin.y + gy) / 2 - (gx - o.origin.x) * bend;
      const e = ease.inOut(t);
      put(c, quad(o.origin.x, cx, gx, e), quad(o.origin.y, cy, gy, e), o.grow ? 0.25 + 0.75 * Math.min(1, t * 2.2) : 1);
    });
    // 2. grab
    await tween(110, function (t) { const h = home(); put(c, h.x + off.x + grab.x, h.y + off.y + grab.y, 1 - 0.14 * Math.sin(t * Math.PI / 2)); });
    // 3. drag it home: overshoots a touch, tilting as it swings in
    let lastX = off.x;
    await tween(o.tDrag || 820, function (t) {
      const h = home();   // read before writing, so the browser needn't redo the page's styles mid-frame
      const e = ease.back(t), x = off.x * (1 - e), y = off.y * (1 - e);
      const swing = Math.max(-6, Math.min(6, (x - lastX) * 0.35)); lastX = x;
      set(x, y, rot0 * (1 - Math.min(1, t * 1.3)) - swing * (1 - t), o.opacity0 == null ? null : o.opacity0 + (1 - o.opacity0) * Math.min(1, t * 1.6));
      put(c, h.x + x + grab.x, h.y + y + grab.y, 0.86);
    });
    el.style.translate = ""; el.style.rotate = ""; el.style.opacity = ""; tx = ty = 0;
    if (o.onLand) o.onLand();
    // 4. let go, and leave
    const h0 = home(), sx = h0.x + grab.x, sy = h0.y + grab.y;
    await tween(90, function (t) { put(c, sx, sy, 0.86 + 0.14 * t); });
    const back = typeof o.back === "function" ? o.back() : o.back;
    await tween(o.tOut || 460, function (t) {
      const e = ease.in(t);
      put(c, sx + (back.x - sx) * e + Math.sin(t * Math.PI) * 30 * (o.side || 1), sy + (back.y - sy) * e, o.shrink ? 1 - 0.75 * t : 1);
    });
    c.remove();
  }
  window.Pull = { carry: carry, wait: wait, tween: tween };

  // As you scroll, cursors pull things into place, on every page. Things in
  // view when the page opens are already in place; nothing moves with reduced
  // motion, for automated browsers, or on the art desk (you drag things there).
  const PULL = [
    ".spot-head", ".spot-screen", ".spot-info", ".work-head", ".stack-more", ".kind-word", ".clients-kicker",
    ".about-copy .chips", ".contact-form",
    ".shelf-head", ".tiles .col", ".tiles .tile",
    ".case-sec > h2", ".case-gallery figure", ".case-next",
    "[data-pull]",
  ].join(",");
  // ---------- before and after sliders (case studies) ----------
  // Drag anywhere on the picture (or use the arrow keys on its slider) to move
  // the cut. The first one on a page shows itself off once, the first time it's
  // well in view: a pixel cursor grabs the handle and drags it each way.
  function setupCompare() {
    const figs = Array.prototype.slice.call(document.querySelectorAll("[data-ba]"));
    if (!figs.length) return;
    figs.forEach(function (fig) {
      const frame = fig.querySelector(".ba-frame"), range = fig.querySelector(".ba-range");
      fig._set = function (p) { p = Math.max(0, Math.min(100, p)); fig.style.setProperty("--p", p.toFixed(2) + "%"); range.value = String(Math.round(p)); fig.classList.toggle("is-before", p > 88); fig.classList.toggle("is-after", p < 12); };
      const touched = function () { fig._touched = true; };
      const at = function (e) { const r = frame.getBoundingClientRect(); return (e.clientX - r.left) / r.width * 100; };
      range.addEventListener("input", function () { touched(); fig._set(+range.value); });
      frame.addEventListener("pointerdown", function (e) {
        if (e.button) return;
        touched(); fig.classList.add("is-drag");
        // a touch only takes over once it's clearly sideways, so the page still scrolls
        const x0 = e.clientX, y0 = e.clientY, mouse = e.pointerType === "mouse";
        let live = mouse;
        if (mouse) { e.preventDefault(); frame.setPointerCapture(e.pointerId); fig._set(at(e)); range.focus({ preventScroll: true }); }
        const move = function (ev) {
          if (!live) {
            if (Math.abs(ev.clientY - y0) > 10) return end();
            if (Math.abs(ev.clientX - x0) < 6) return;
            live = true; try { frame.setPointerCapture(ev.pointerId); } catch (err) { /* already gone */ }
          }
          fig._set(at(ev));
        };
        const end = function (ev) {
          if (ev && ev.type === "pointerup" && !live && Math.abs(ev.clientX - x0) < 6) fig._set(at(ev));   // a tap moves the cut there
          fig.classList.remove("is-drag");
          frame.removeEventListener("pointermove", move); frame.removeEventListener("pointerup", end); frame.removeEventListener("pointercancel", end);
        };
        frame.addEventListener("pointermove", move); frame.addEventListener("pointerup", end); frame.addEventListener("pointercancel", end);
      });
      fig._set(50);
    });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.webdriver || !("IntersectionObserver" in window)) return;
    const first = figs[0];
    const io = new IntersectionObserver(function (en) {
      if (!en[0].isIntersecting) return;
      io.disconnect();
      if (!first._touched) wait(350).then(function () { return peek(first); });
    }, { threshold: 0.6 });
    io.observe(first);
  }
  async function peek(fig) {
    const frame = fig.querySelector(".ba-frame"), c = makeCursor();
    let p = 50;
    const spot = function () { const r = frame.getBoundingClientRect(); return { x: r.left + r.width * p / 100 - 2, y: r.top + r.height * 0.52 }; };
    const stop = function () { return fig._touched; };
    const o = { x: window.innerWidth + 30, y: spot().y + 120 };
    await tween(560, function (t) { if (stop()) return; const s = spot(), e = ease.inOut(t); put(c, o.x + (s.x - o.x) * e, quad(o.y, s.y - 60, s.y, e), 1); });
    await tween(110, function (t) { if (stop()) return; const s = spot(); put(c, s.x, s.y, 1 - 0.14 * Math.sin(t * Math.PI / 2)); });
    fig.classList.add("is-drag");
    for (const [from, to, ms] of [[50, 18, 700], [18, 80, 1000], [80, 50, 650]]) {
      await tween(ms, function (t) { if (stop()) return; p = from + (to - from) * ease.inOut(t); fig._set(p); const s = spot(); put(c, s.x, s.y, 0.86); });
      if (!stop()) await wait(140);
    }
    fig.classList.remove("is-drag");
    const s0 = spot();
    await tween(420, function (t) { const e = ease.in(t); put(c, s0.x + (window.innerWidth + 40 - s0.x) * e, s0.y + 80 * e, stop() ? 0 : 1); });
    c.remove();
  }

  function setupScrollPull() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.webdriver) return;
    if (!("IntersectionObserver" in window) || !CSS.supports("translate", "1px")) return;
    if (document.body.getAttribute("data-page") === "art" || /^\/(backstage|kind-words)/.test(location.pathname)) return;
    const vh = window.innerHeight, vw = document.documentElement.clientWidth;
    const els = Array.prototype.filter.call(document.querySelectorAll(PULL), function (el) {
      if (el.closest(".hero, .dock, [data-no-pull]")) return false;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (!r.width || r.height > vh * 0.8 || cs.position === "sticky" || cs.position === "fixed") return false;
      return r.top > vh * 0.92 || r.left > vw * 0.96;   // not in view yet (below, or off to the right on the studio rail)
    });
    // only the outermost of nested matches moves
    const list = els.filter(function (el) { return !els.some(function (o) { return o !== el && o.contains(el); }); });
    if (!list.length) return;
    const queue = []; let running = 0, lastStart = 0;
    const most = window.matchMedia("(hover: none)").matches ? 2 : 4;   // phones: two cursors at a time
    // no cursor to spare (or it scrolled away meanwhile): it slides home by itself
    const snap = function (el) {
      el.style.transition = "translate .45s var(--ease), rotate .45s var(--ease), opacity .45s";
      el.style.translate = ""; el.style.rotate = ""; el.style.opacity = "";
      setTimeout(function () { el.style.transition = ""; }, 500);
    };
    const inView = function (el) { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < vw; };
    function pump() {
      while (running < most && queue.length) {
        const job = queue.shift(); running++;
        const gap = Math.max(0, lastStart + 90 - performance.now()); lastStart = performance.now() + gap;
        wait(gap).then(job).catch(function () {}).then(function () { running--; pump(); });
      }
    }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        const el = en.target;
        if (queue.length >= most + 2) { snap(el); return; }
        queue.push(function () {
          if (!inView(el)) { snap(el); return; }
          const r = el.getBoundingClientRect();
          const side = el._side;
          const gy = Math.min(18, r.height * 0.3), gx = side < 0 ? Math.min(30, r.width * 0.2) : r.width - Math.min(44, r.width * 0.25);
          const edgeX = side < 0 ? -34 : vw + 6;
          return carry(el, {
            off: el._off, grab: { x: gx, y: gy }, rot0: side * 3.5, rest: el._rest, opacity0: 0.35, side: side,
            origin: { x: edgeX, y: r.top + (Math.random() - 0.3) * 160 },
            back: function () { return { x: edgeX, y: el.getBoundingClientRect().top + 120 + Math.random() * 120 }; },
            tIn: 380, tDrag: 640, tOut: 360, bend: 0.12 * side,
          });
        });
        pump();
      });
    }, { rootMargin: "0px 0px -12% 0px" });
    list.forEach(function (el) {
      const r = el.getBoundingClientRect();
      const side = r.left + r.width / 2 < vw / 2 ? -1 : 1;
      const dx = side * Math.max(48, Math.min(130, vw * 0.09));
      el._side = side; el._off = { x: dx, y: 26 }; el._rest = restRotate(el);
      el.style.translate = dx + "px 26px"; el.style.rotate = (el._rest + side * 3.5) + "deg"; el.style.opacity = "0.35";
      io.observe(el);
    });
  }

  // ---------- Abuja clock ----------
  // ---------- night mode (the flag itself is set early, in arrive.js) ----------
  // The dock's moon / sun switches it; the choice holds until the next sunset or
  // sunrise in Abuja, then the clock takes over again. If the page stays open
  // past 7pm or 6am, it follows.
  function setupNight() {
    if (document.body.classList.contains("backstage-page")) return;   // Backstage keeps its own look
    const html = document.documentElement, btn = document.querySelector(".dock-night");
    const N = window.CTNight || { from: 19, to: 6 };
    const hourNow = function () { return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Lagos" }).format(new Date())); };
    const autoNow = function () { const h = hourNow(); return h >= N.from || h < N.to; };
    // ms until the next 7pm or 6am in Abuja (Abuja is UTC+1 all year)
    function nextSwitch() {
      const now = new Date(), abuja = new Date(now.getTime() + 3600e3);
      const h = abuja.getUTCHours(), target = new Date(abuja);
      target.setUTCMinutes(0, 0, 0);
      if (h < N.to) target.setUTCHours(N.to);
      else if (h < N.from) target.setUTCHours(N.from);
      else { target.setUTCDate(target.getUTCDate() + 1); target.setUTCHours(N.to); }
      return target.getTime() - 3600e3;
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    function apply(on, animate) {
      // a soft cross-fade where the browser can (View Transitions), else a straight switch
      const flip = function () { html.classList.toggle("night", on); };
      if (animate && document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        html.classList.add("night-flip");
        const vt = document.startViewTransition(flip);
        vt.finished.finally(function () { html.classList.remove("night-flip"); });
      } else flip();
      if (meta) meta.setAttribute("content", on ? "#131418" : "#f4f4f4");
      if (btn) {
        btn.setAttribute("aria-pressed", String(on));
        btn.setAttribute("aria-label", on ? "Lights on" : "Lights off");
        btn.querySelector(".tip").textContent = on ? "lights on" : "lights off";
      }
      document.dispatchEvent(new CustomEvent("ct:night", { detail: on }));
    }
    const choice = function () {
      let pick = null;
      try { pick = JSON.parse(localStorage.getItem("ct-night") || "null"); } catch (e) {}
      return pick && pick.until > Date.now() ? pick.on : autoNow();
    };
    apply(choice(), false);   // (arrive.js has usually set it already, before the first paint)
    if (btn) btn.addEventListener("click", function () {
      const on = !html.classList.contains("night");
      try { localStorage.setItem("ct-night", JSON.stringify({ on: on, until: nextSwitch() })); } catch (e) {}
      apply(on, true);
    });
    // follow the clock while the page is open (unless a choice still holds)
    setInterval(function () {
      const want = choice();
      if (want !== html.classList.contains("night")) apply(want, true);
    }, 60e3);
  }

  // Holidays, by the date in Abuja: snow and a Christmas hat on 25 December,
  // fireworks and 2027 glasses on 1 January. Add ?festive=christmas or
  // ?festive=newyear to any page to preview. Reduced motion: no snow or
  // fireworks, but the hat and glasses still show.
  function festiveDay() {
    const q = new URLSearchParams(location.search).get("festive");
    if (q === "christmas" || q === "newyear") return q;
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", month: "2-digit", day: "2-digit" }).format(new Date());
    return d === "12-25" ? "christmas" : d === "01-01" ? "newyear" : null;
  }
  function setupFestive() {
    if (document.body.classList.contains("backstage-page")) return;
    const day = festiveDay();
    if (!day) return;
    document.documentElement.classList.add("festive-" + day);
    const fig = document.getElementById("figure");
    if (fig) fig.insertAdjacentHTML("beforeend", day === "christmas" ? HAT : glasses());
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    sky(day);
  }

  // drawn in the photo's own pixels (482 × 786), so it stays on his head at any size.
  // The canvas reaches past the photo on every side (Safari clips what spills out of an svg):
  // the front of the brim (175, 440 in the hat picture) sits on his hairline
  const HAT = '<svg class="festive-prop festive-hat" viewBox="-120 -160 722 946" aria-hidden="true" focusable="false">' +
    '<g transform="translate(126 120) rotate(14) scale(.4) translate(-175 -440)">' +
    '<image href="/assets/img/festive-hat.webp" width="640" height="465"/></g></svg>';

  // party glasses: gold rims, dark lenses, "2027" in pixel digits on top
  function glasses() {
    const DIG = { "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"], "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"], "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"] };
    let px = "";
    "2027".split("").forEach(function (ch, i) {
      DIG[ch].forEach(function (row, y) {
        for (let x = 0; x < 5; x++) if (row[x] === "1") px += '<rect x="' + (i * 6 + x) * 4.6 + '" y="' + y * 4.6 + '" width="4.7" height="4.7"/>';
      });
    });
    return '<svg class="festive-prop festive-glasses" viewBox="-120 -160 722 946" aria-hidden="true" focusable="false">' +
      '<g transform="translate(2 5) rotate(-5 180 150)">' +
      '<path d="M214 146L270 128" stroke="#e8b931" stroke-width="5" stroke-linecap="round"/>' +
      '<g transform="translate(124 92) scale(1.08)" fill="#f4c542" stroke="#5c3f00" stroke-width="2.4" paint-order="stroke" stroke-linejoin="round">' + px + '</g>' +
      '<ellipse cx="192" cy="151" rx="26" ry="20" fill="#14121c" stroke="#f4c542" stroke-width="6"/>' +
      '<ellipse cx="151" cy="156" rx="11" ry="18" fill="#14121c" stroke="#f4c542" stroke-width="5.5"/>' +
      '<path d="M162 151q4-4 7 0" fill="none" stroke="#f4c542" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M178 141l10-6M200 160l8-6" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>' +
      '<path d="M148 147l4-4" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".6"/>' +
      '</g></svg>';
  }

  // one canvas over the page: falling snow, or fireworks
  function sky(day) {
    const c = document.createElement("canvas");
    c.className = "festive-sky"; c.setAttribute("aria-hidden", "true");
    document.body.appendChild(c);
    const g = c.getContext("2d");
    let W = 0, H = 0, R = 1;
    const size = function () {
      R = Math.min(window.devicePixelRatio || 1, 1.5);
      W = window.innerWidth; H = window.innerHeight;
      c.width = Math.round(W * R); c.height = Math.round(H * R);
      g.setTransform(R, 0, 0, R, 0, 0);
    };
    size(); window.addEventListener("resize", size);
    const night = function () { return document.documentElement.classList.contains("night"); };
    let step;
    if (day === "christmas") {
      const n = Math.round(Math.min(150, Math.max(40, W * H / 9000)));
      const flakes = [];
      const make = function (top) { return { x: Math.random() * W, y: top ? -10 : Math.random() * H, r: 1.3 + Math.random() * 2.7, v: 0.35 + Math.random() * 0.9, a: Math.random() * 6.28, w: 0.004 + Math.random() * 0.012 }; };
      for (let i = 0; i < n; i++) flakes.push(make(false));
      step = function (dt) {
        g.clearRect(0, 0, W, H);
        const dark = night();
        g.fillStyle = dark ? "rgba(255,255,255,.85)" : "#fff";
        g.strokeStyle = dark ? "rgba(255,255,255,0)" : "rgba(80,100,150,.45)";
        g.lineWidth = 0.8;
        flakes.forEach(function (f, i) {
          f.a += f.w * dt; f.y += f.v * f.r * 0.5 * dt; f.x += Math.sin(f.a) * 0.35 * dt;
          if (f.y > H + 6) flakes[i] = make(true);
          g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.283); g.fill(); if (!dark) g.stroke();
        });
      };
    } else {
      const COLS = ["#f4c542", "#2f5bff", "#ff5a8a", "#4fd1a5", "#ffffff", "#ff8a3d", "#a78bfa"];
      const rockets = [], sparks = [];
      let next = 300;
      const launch = function () {
        rockets.push({ x: W * (0.12 + Math.random() * 0.76), y: H + 4, vy: -(H * 0.011 + Math.random() * H * 0.004), top: H * (0.12 + Math.random() * 0.3), col: COLS[Math.floor(Math.random() * COLS.length)] });
      };
      const burst = function (r) {
        const k = 80 + Math.floor(Math.random() * 40), two = Math.random() < 0.35 ? COLS[Math.floor(Math.random() * COLS.length)] : r.col;
        for (let i = 0; i < k; i++) {
          const ang = (i / k) * 6.283 + Math.random() * 0.2, sp = 2.6 + Math.random() * 3.6;
          sparks.push({ x: r.x, y: r.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1, fade: 0.010 + Math.random() * 0.008, col: i % 2 ? two : r.col });
        }
      };
      for (let i = 0; i < 3; i++) setTimeout(launch, 200 + i * 380);   // an opening volley
      step = function (dt) {
        const dark = night();
        g.globalCompositeOperation = "source-over";
        g.clearRect(0, 0, W, H);
        if (dark) g.globalCompositeOperation = "lighter";
        next -= dt * 16.7;
        if (next <= 0) { launch(); if (Math.random() < 0.4) launch(); next = 700 + Math.random() * 1200; }
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          r.y += r.vy * dt; r.vy *= 0.985;
          g.fillStyle = r.col; g.fillRect(r.x - 1.5, r.y, 3, 10);
          if (r.y <= r.top || r.vy > -1.2) { burst(r); rockets.splice(i, 1); }
        }
        for (let i = sparks.length - 1; i >= 0; i--) {
          const p = sparks[i];
          p.vx *= 0.975; p.vy = p.vy * 0.975 + 0.045 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= p.fade * dt;
          if (p.life <= 0) { sparks.splice(i, 1); continue; }
          g.globalAlpha = Math.max(0, p.life);
          g.strokeStyle = p.col; g.lineWidth = p.life > 0.5 ? 3 : 2; g.lineCap = "round";
          g.beginPath(); g.moveTo(p.x - p.vx * 3, p.y - p.vy * 3); g.lineTo(p.x, p.y); g.stroke();   // a short streak
        }
        g.globalAlpha = 1;
      };
    }
    let last = 0, raf = 0;
    const loop = function (t) {
      const dt = last ? Math.min(3, (t - last) / 16.7) : 1;
      last = t; step(dt); raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { cancelAnimationFrame(raf); last = 0; }
      else raf = requestAnimationFrame(loop);
    });
  }

  function setupClock() {
    const els = document.querySelectorAll("[data-abuja-time]");
    if (!els.length) return;
    const fmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
    const tick = function () { const t = fmt.format(new Date()); els.forEach(function (e) { e.textContent = t; }); };
    tick(); setInterval(tick, 15000);
  }

  window.PX = { ICONS: ICONS, pixelSVG: pixelSVG, iconToDataURL: iconToDataURL, renderIcons: renderIcons };

  // ---------- the tab icon: the pixel pen draws a C ----------
  // Browsers don't play animated favicon files (except Firefox), so each frame
  // is drawn on a small canvas and swapped in. Plays when the page opens and
  // when you come back to the tab; otherwise it rests on the finished C
  // (which is also /favicon.ico, for Safari and anything without JavaScript).
  function setupFavicon() {
    const N = 32, CX = 15.5, CY = 16, R = 9, W = 4, A0 = -48, SWEEP = 264, F = 30, D = 22, FRAME_MS = 50;
    const c = document.createElement("canvas");
    if (!c.getContext) return;
    c.width = c.height = N;
    const g = c.getContext("2d");
    let link = document.querySelector('link[rel~="icon"]');
    if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.appendChild(link); }
    link.type = "image/png"; link.removeAttribute("sizes");
    const at = function (t) { const a = (A0 - SWEEP * t) * Math.PI / 180; return [CX + R * Math.cos(a), CY + R * Math.sin(a)]; };
    function frame(k) {
      g.clearRect(0, 0, N, N);
      g.fillStyle = "#dcdcdc"; g.fillRect(2, 0, N - 4, N); g.fillRect(0, 2, N, N - 4); g.fillRect(1, 1, N - 2, N - 2);
      g.fillStyle = "#f4f4f4"; g.fillRect(2, 1, N - 4, N - 2); g.fillRect(1, 2, N - 2, N - 4);
      const t = Math.min(1, k / (D - 1)), steps = Math.max(1, Math.round(160 * t));
      g.fillStyle = PALETTE.b;
      for (let i = 0; i <= steps; i++) { const p = at(t * i / steps); g.fillRect(Math.round(p[0] - W / 2), Math.round(p[1] - W / 2), W, W); }
      let pen = null;
      if (k < D) { const p = at(t); pen = [p[0] + 1, p[1] + 1]; }
      else if (k < F - 1) { const p = at(1), u = (k - D + 1) / (F - D); pen = [p[0] + 1 + u * 16, p[1] + 1 - u * 20]; }
      if (pen) {
        const ox = Math.round(pen[0]) - 1, oy = Math.round(pen[1]) - 13; // the nib is at column 1, row 13
        ICONS.pen.forEach(function (row, j) {
          for (let i = 0; i < row.length; i++) { if (row[i] === ".") continue; g.fillStyle = row[i] === "#" ? "#111" : "#fff"; g.fillRect(ox + i, oy + j, 1, 1); }
        });
      }
      link.href = c.toDataURL("image/png");
    }
    let timer = 0, k = 0;
    function play() {
      clearInterval(timer); k = 0;
      timer = setInterval(function () { frame(k); if (++k >= F) clearInterval(timer); }, FRAME_MS);
    }
    frame(F - 1);
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let hiddenAt = document.hidden ? 0 : -1;
    if (!document.hidden) play();
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { clearInterval(timer); frame(F - 1); hiddenAt = Date.now(); return; }
      if (hiddenAt === 0 || Date.now() - hiddenAt > 15000) play(); // opened in the background, or away a while
    });
  }


  // Visitor counting for Backstage's Visitors app. No cookies, nothing kept on
  // this device: one call when the page opens, then a check-in every 20 seconds
  // while it's being looked at, so Backstage knows who's here and for how long.
  function setupVisits() {
    if (!/(^|\.)charlestoriola\.com$|^localhost$/.test(location.hostname)) return; // not the Netlify copy
    if (/^\/backstage/.test(location.pathname)) return;
    try { if (localStorage.getItem("ct-me") === "1") return; } catch (e) { /* storage blocked */ }
    let sid = null, idx = 0, seen = 0, since = 0, timer = 0;
    const post = function (action, payload, keep) {
      return fetch("/api/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: action, payload: payload }), keepalive: !!keep, credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    };
    const looked = function () { return seen + (since ? Date.now() - since : 0); };
    const beat = function (end) { if (sid) post("visit.beat", { s: sid, i: idx, d: Math.round(looked() / 1000), end: !!end }, end); };
    // goals: getting in touch, opening a project, the code or a social profile
    const waiting = [];
    const goal = function (g, to) { if (sid) post("visit.goal", { s: sid, g: g, to: to || "" }, true); else if (waiting.length < 10) waiting.push([g, to]); };
    const goalOf = function (a) {
      const h = a.getAttribute("href") || "";
      if (/^mailto:/i.test(h)) return ["email", ""];
      if (!/^https?:/i.test(h)) return null;
      let u; try { u = new URL(h, location.href); } catch (e) { return null; }
      const host = u.hostname.replace(/^www\./, "");
      if (host === location.hostname.replace(/^www\./, "") || /(^|\.)charlestoriola\.com$|(^|\.)netlify\.app$/.test(host)) return null;
      if (/^(instagram\.com|linkedin\.com|youtube\.com|youtu\.be|x\.com|twitter\.com|behance\.net|dribbble\.com|tiktok\.com|threads\.net)$/.test(host)) return ["social", host];
      if (host === "github.com") return ["code", (host + u.pathname.split("/").slice(0, 3).join("/")).replace(/\/$/, "")];
      if (/^(fonts\.|cdn\.)/.test(host)) return null;
      return ["project", host];
    };
    const onLink = function (e) {
      const a = e.target.closest && e.target.closest("a[href]");
      const g = a && goalOf(a);
      if (g) goal(g[0], g[1].replace(/[^\w.\-/]/g, "").slice(0, 80));
    };
    document.addEventListener("click", onLink, true);
    document.addEventListener("auxclick", function (e) { if (e.button === 1) onLink(e); }, true);
    document.addEventListener("ct:goal", function (e) { if (e.detail && e.detail.g) goal(e.detail.g, e.detail.to); });
    function start() {
      if (!document.hidden) since = Date.now();
      const q = new URLSearchParams(location.search);
      const p = { p: location.pathname, r: document.referrer, sw: screen.width, sh: screen.height, touch: navigator.maxTouchPoints > 0,
        lang: navigator.language || "", utm: q.get("utm_source") || q.get("ref") || "" };
      try { p.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* old browser */ }
      const send = function () {
        post("visit.hit", p).then(function (r) {
          if (!r || !r.s) return;
          sid = r.s; idx = r.i;
          waiting.splice(0).forEach(function (x) { goal(x[0], x[1]); });
          timer = setInterval(function () { if (!document.hidden) beat(false); }, 20000);
        });
      };
      // Android Chrome can say which phone it is (e.g. SM-A515F), if asked
      const uad = navigator.userAgentData;
      if (uad && uad.mobile && uad.getHighEntropyValues) {
        Promise.race([uad.getHighEntropyValues(["model"]), new Promise(function (r) { setTimeout(r, 400); })])
          .then(function (v) { if (v && v.model) p.model = v.model; }).catch(function () {}).then(send);
      } else send();
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { if (since) { seen += Date.now() - since; since = 0; } beat(true); }
      else { since = Date.now(); beat(false); }
    });
    window.addEventListener("pagehide", function () { if (since) { seen += Date.now() - since; since = 0; } beat(true); clearInterval(timer); });
    if (document.prerendering) document.addEventListener("prerenderingchange", start, { once: true }); else start();
  }

  // ---------- live presence: other people's cursors on the page you're reading ----------
  // Your pointer's path goes up in small batches (only after it moves); everyone
  // else's comes back and is replayed a few seconds behind, so cursors glide.
  // Checks every 3 s while someone else is here, every 12 s when you're alone.
  function setupPresence() {
    if (!/(^|\.)charlestoriola\.com$|^localhost$/.test(location.hostname)) return;
    if (/^\/(backstage|kind-words)/.test(location.pathname) || navigator.webdriver || !window.fetch) return;
    const mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
    const fine = mq("(pointer: fine)"), still = mq("(prefers-reduced-motion: reduce)");
    const DELAY = 3600, COLORS = ["#ff5f57", "#16a36a", "#f59e0b", "#a855f7", "#ec4899", "#0ea5e9", "#64748b", "#14b8a6"];
    const tracks = {};
    let buf = [], t0 = 0, lastS = 0, moved = 0, off = false, raf = 0, layer = null;
    const mid = function () { return document.documentElement.clientWidth / 2; };
    if (fine) document.addEventListener("pointermove", function (e) {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const now = performance.now();
      if (now - lastS < 100) return;
      lastS = now;
      if (!buf.length) t0 = now;
      if (now - t0 > 9000) return;
      buf.push(Math.round(e.pageX - mid()), Math.round(e.pageY), Math.round(now - t0));
      moved = Date.now();
    }, { passive: true });

    const arrow = function (color) { return pixelSVG(ICONS.arrowCursor, 1.5, { palette: { "#": "#111", o: color } }); };
    function track(o) {
      if (!layer) { layer = document.createElement("div"); layer.className = "presence"; layer.setAttribute("aria-hidden", "true"); document.body.appendChild(layer); }
      const color = o.me ? "#2f5bff" : COLORS[parseInt(o.k, 16) % COLORS.length];
      const el = document.createElement("div");
      el.className = "pr-cur gone"; el.style.setProperty("--c", color);
      el.innerHTML = arrow(color);
      const tag = document.createElement("span"); tag.textContent = o.who || "someone"; el.appendChild(tag);
      layer.appendChild(el);
      return { el: el, s: [] };
    }
    function take(o) {
      const tr = tracks[o.k] || (tracks[o.k] = track(o));
      if (tr.last === o.b) return; // the same batch, sent again
      tr.last = o.b;
      const base = Date.now() - (o.age || 0) - (o.s || 0);
      for (let i = 0; i + 2 < o.pts.length; i += 3) {
        const t = base + o.pts[i + 2];
        if (!tr.s.length || t > tr.s[tr.s.length - 1][0] + 1) tr.s.push([t, o.pts[i], o.pts[i + 1]]);
      }
      if (tr.s.length > 200) tr.s.splice(0, tr.s.length - 200);
      if (!raf) raf = requestAnimationFrame(frame);
    }
    function frame() {
      raf = 0;
      const play = Date.now() - DELAY, W = document.documentElement.clientWidth, H = document.documentElement.scrollHeight;
      Object.keys(tracks).forEach(function (k) {
        const tr = tracks[k], s = tr.s;
        if (!s.length || play - s[s.length - 1][0] > 10000) { tr.el.remove(); delete tracks[k]; return; }
        while (s.length > 2 && s[1][0] <= play) s.shift();
        let x = s[0][1], y = s[0][2];
        if (s.length > 1 && play > s[0][0]) {
          const a = s[0], b = s[1], f = Math.min(1, (play - a[0]) / Math.max(1, b[0] - a[0]));
          if (still) { if (f >= 1) { x = b[1]; y = b[2]; } } else { x = a[1] + (b[1] - a[1]) * f; y = a[2] + (b[2] - a[2]) * f; }
        }
        // shown from its first move until it's been still for 8 seconds
        tr.el.classList.toggle("gone", play < s[0][0] || play - s[s.length - 1][0] > 8000);
        tr.el.style.transform = "translate(" + Math.max(2, Math.min(W - 70, mid() + x)).toFixed(1) + "px," + Math.max(0, Math.min(H - 40, y)).toFixed(1) + "px)";
      });
      if (Object.keys(tracks).length) raf = requestAnimationFrame(frame);
    }
    function sync() {
      if (off) return;
      if (document.hidden) { setTimeout(sync, 5000); return; }
      let pts = buf;
      const span = buf.length ? Math.round(performance.now() - t0) : 0;
      buf = [];
      if (pts.length > 90) { // keep 30 samples, evenly spread
        const n = pts.length / 3, keep = [];
        for (let i = 0; i < 30; i++) { const j = Math.round((i * (n - 1)) / 29) * 3; keep.push(pts[j], pts[j + 1], pts[j + 2]); }
        pts = keep;
      }
      fetch("/api/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
        body: JSON.stringify({ action: "presence.sync", payload: { p: location.pathname, pts: pts, s: span } }) })
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
        .then(function (r) {
          if (!r || r.off) { off = true; return; }
          (r.others || []).forEach(take);
          let wait = r.wait || 12000;
          if (Date.now() - moved < 15000) wait = Math.min(wait, 3000 * (r.slow || 1));   // slow: the day's budget is half spent
          else if (Date.now() - moved > 300000 && !Object.keys(tracks).length) wait = 30000; // quiet for 5 minutes
          setTimeout(sync, wait);
        });
    }
    setTimeout(sync, 2000);
  }

  // The dock is built straight away (this script sits at the end of <body>),
  // so it's there when a page transition captures the new page
  let docked = false;
  function dockOnce() { if (docked || !document.body) return; docked = true; buildDock(); renderIcons(document.querySelector(".dock")); }
  dockOnce();
  document.addEventListener("DOMContentLoaded", function () {
    dockOnce();
    setupFavicon();
    renderIcons();
    setupScrollPull();
    setupCompare();
    setupCursors();
    setupClock();
    setupNight();
    setupFestive();
    setupVisits();
    setupPresence();
  });
})();
