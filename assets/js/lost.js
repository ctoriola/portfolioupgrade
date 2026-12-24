// The 404 page's game, "Fill the folder". The page says the folder is
// empty, so fill it: files fall, you slide the open folder under them.
// Miss three, or catch a bug, and it's over. Mouse, finger or arrow keys.
// The best score stays in this browser only.
(function () {
  const root = document.querySelector(".nf");
  if (!root) return;
  const stage = root.querySelector(".nf-stage"), canvas = root.querySelector("canvas"), playBtn = root.querySelector(".nf-play");
  const title = root.querySelector("h1"), say = root.querySelector(".nf-say");
  const g = canvas.getContext("2d");
  const BEST = "ct-404-best";

  // ---------- sprites: # ink, o paper, b blue, y yellow, r red, g green, k dark ----------
  const S = {
    doc: [
      "#######...",
      "#ooooo##..",
      "#ooooo#o#.",
      "#ooooo####",
      "#oooooooo#",
      "#obbbbbbo#",
      "#oooooooo#",
      "#obbbbbbo#",
      "#oooooooo#",
      "#obbbbooo#",
      "#oooooooo#",
      "##########",
    ],
    pic: [
      "############",
      "#oooooooooo#",
      "#ooooooyyoo#",
      "#ooooooyyoo#",
      "#oooooooooo#",
      "#oooboooooo#",
      "#oobbbooogo#",
      "#obbbbbgggg#",
      "#bbbbbbgggg#",
      "############",
    ],
    film: [
      "############",
      "#o#oooooo#o#",
      "###oooooo###",
      "#o#oobooo#o#",
      "###oobboo###",
      "#o#oobooo#o#",
      "###oooooo###",
      "#o#oooooo#o#",
      "############",
    ],
    note: [
      "##########",
      "#yyyyyyyy#",
      "#ykkkkkky#",
      "#yyyyyyyy#",
      "#ykkkkkky#",
      "#yyyyyyyy#",
      "#ykkkkyyy#",
      "#yyyyyy###",
      "#yyyyyy#y#",
      "########..",
    ],
    bug: [
      "..#.....#..",
      "...#...#...",
      "..#######..",
      ".##rrrrr##.",
      "#.#rrkrr#.#",
      ".##rrrrr##.",
      "#.#rkrrr#.#",
      "..#######..",
      ".#.......#.",
    ],
    heart: [
      ".##.##.",
      "#rr#rr#",
      "#rrrrr#",
      ".#rrr#.",
      "..#r#..",
      "...#...",
    ],
    folder: [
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
  };
  const FILES = ["doc", "doc", "pic", "film", "note"];

  // colours follow the page (day or night)
  let C = {};
  function palette() {
    const cs = getComputedStyle(document.documentElement), v = function (n, d) { return (cs.getPropertyValue(n) || d).trim() || d; };
    const night = document.documentElement.classList.contains("night");
    C = { "#": v("--ink", "#111"), o: night ? "#24262d" : "#fff", b: v("--blue", "#2f5bff"), y: "#ffd84d", r: "#ff5f57", g: "#28c840", k: "#111",
      line: v("--hair", "#e3e3e3"), muted: v("--muted", "#8b8b8b") };
  }

  // ---------- sizing ----------
  let W = 0, H = 0, P = 3;   // P: screen px per sprite pixel
  function size() {
    const r = stage.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.round(r.width); H = Math.round(r.height);
    canvas.width = W * dpr; canvas.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false;
    P = W < 360 ? 2.5 : 3;
  }
  function sprite(rows, x, y, p, alpha) {
    g.globalAlpha = alpha == null ? 1 : alpha;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === "." || ch === " ") continue;
        g.fillStyle = C[ch] || C["#"];
        g.fillRect(Math.round(x + c * p), Math.round(y + r * p), Math.ceil(p), Math.ceil(p));
      }
    }
    g.globalAlpha = 1;
  }
  const wOf = function (rows) { return Math.max.apply(null, rows.map(function (r) { return r.length; })); };

  // ---------- state ----------
  let state = "idle", raf = 0, last = 0;
  let fx = 0, target = 0, items = [], pops = [], score = 0, lives = 3, clock = 0, nextAt = 0, shake = 0, best = 0;
  try { best = Number(localStorage.getItem(BEST)) || 0; } catch (e) {}
  const folderW = function () { return wOf(S.folder) * P; };
  const folderY = function () { return H - S.folder.length * P - 14; };

  function start() {
    palette(); size();
    state = "play"; score = 0; lives = 3; items = []; pops = []; clock = 0; nextAt = 0.4; shake = 0;
    fx = target = (W - folderW()) / 2;
    root.classList.add("playing"); root.classList.remove("over");
    title.textContent = "This folder is empty.";
    say.textContent = "";
    canvas.focus({ preventScroll: true });
    last = performance.now();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  function over() {
    state = "over";
    const isBest = score > best;
    if (isBest) { best = score; try { localStorage.setItem(BEST, String(best)); } catch (e) {} }
    root.classList.remove("playing"); root.classList.add("over");
    const files = score === 1 ? "1 file" : score + " files";
    title.textContent = score ? "This folder has " + files + "." : "This folder is still empty.";
    say.textContent = (isBest && score ? "New best! " : best ? "Best: " + best + ". " : "") + (score >= 25 ? "Honestly, you should see the real work." : "");
    playBtn.querySelector(".lbl").textContent = "again";
    playBtn.focus({ preventScroll: true });
    draw();
  }

  function spawn() {
    const speed = Math.min(1, score / 30);
    const bug = score >= 3 && Math.random() < 0.16 + speed * 0.1;
    const kind = bug ? "bug" : FILES[(Math.random() * FILES.length) | 0];
    const w = wOf(S[kind]) * P;
    items.push({ kind: kind, x: 6 + Math.random() * (W - w - 12), y: -S[kind].length * P, v: (110 + speed * 230) * (0.85 + Math.random() * 0.3), spin: (Math.random() - 0.5) * 0.6 });
    nextAt = clock + Math.max(0.34, 0.95 - speed * 0.6) * (0.75 + Math.random() * 0.5);
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (state !== "play") return;
    clock += dt;
    if (clock >= nextAt) spawn();
    // the folder eases toward the pointer / keys
    if (keys.left) target -= 520 * dt;
    if (keys.right) target += 520 * dt;
    target = Math.max(0, Math.min(W - folderW(), target));
    fx += (target - fx) * Math.min(1, dt * 16);
    const fy = folderY(), mouthL = fx + 4 * P, mouthR = fx + 23 * P;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i], rows = S[it.kind], w = wOf(rows) * P, h = rows.length * P;
      it.y += it.v * dt;
      const cx = it.x + w / 2;
      if (!it.done && it.y + h >= fy + 4 * P && it.y + h <= fy + 9 * P && cx > mouthL && cx < mouthR) {
        items.splice(i, 1);
        if (it.kind === "bug") { lives--; shake = 0.35; pops.push({ x: cx, y: fy, t: 0, text: "bug!", bad: true }); }
        else { score++; pops.push({ x: cx, y: fy, t: 0, text: "+1" }); }
        continue;
      }
      if (it.y > H) {
        items.splice(i, 1);
        if (it.kind !== "bug") { lives--; shake = 0.25; pops.push({ x: Math.max(16, Math.min(W - 16, cx)), y: H - 18, t: 0, text: "missed", bad: true }); }
      }
    }
    pops = pops.filter(function (p) { p.t += dt; return p.t < 0.8; });
    shake = Math.max(0, shake - dt);
    draw();
    if (lives <= 0) { over(); return; }
    raf = requestAnimationFrame(tick);
  }

  function draw() {
    g.clearRect(0, 0, W, H);
    const fy = folderY(), sx = shake ? (Math.random() - 0.5) * 6 : 0;
    // ground line
    g.fillStyle = C.line; g.fillRect(0, H - 8, W, 1);
    // falling things
    items.forEach(function (it) {
      const rows = S[it.kind], w = wOf(rows) * P, h = rows.length * P;
      g.save(); g.translate(it.x + w / 2, it.y + h / 2); g.rotate(Math.sin((it.y / 60) + it.spin * 10) * it.spin * 0.5);
      sprite(rows, -w / 2, -h / 2, P); g.restore();
    });
    // the folder, with its files stacking up inside
    sprite(S.folder, fx + sx, fy, P);
    const fill = Math.min(6, Math.floor(score / 3));
    g.fillStyle = C.b;
    for (let i = 0; i < fill; i++) g.fillRect(Math.round(fx + sx + 7 * P + i * 2.2 * P), Math.round(fy + 2 * P + (i % 2) * P), Math.ceil(P * 1.6), Math.ceil(P * 2));
    // score and hearts
    g.fillStyle = C["#"]; g.font = "12px Silkscreen, 'Courier New', monospace"; g.textBaseline = "top";
    g.textAlign = "left"; g.fillText(String(score).padStart(2, "0") + (score === 1 ? " FILE" : " FILES"), 10, 10);
    for (let i = 0; i < 3; i++) sprite(S.heart, W - 10 - (3 - i) * 9 * 2, 10, 2, i < lives ? 1 : 0.18);
    // little pops
    pops.forEach(function (p) {
      g.globalAlpha = 1 - p.t / 0.8; g.fillStyle = p.bad ? C.r : C.b; g.textAlign = "center";
      g.fillText(p.text, p.x, p.y - 10 - p.t * 40);
    });
    g.globalAlpha = 1; g.textAlign = "left";
  }

  // ---------- controls ----------
  const keys = { left: false, right: false };
  function aim(clientX) {
    const r = canvas.getBoundingClientRect();
    target = clientX - r.left - folderW() / 2;
  }
  canvas.addEventListener("pointermove", function (e) { if (state === "play" && (e.pointerType === "mouse" || e.buttons)) aim(e.clientX); });
  canvas.addEventListener("pointerdown", function (e) { if (state === "play") { aim(e.clientX); try { canvas.setPointerCapture(e.pointerId); } catch (x) {} } });
  canvas.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft" || e.key === "a") { keys.left = true; e.preventDefault(); }
    if (e.key === "ArrowRight" || e.key === "d") { keys.right = true; e.preventDefault(); }
    if (e.key === "Escape" && state === "play") { lives = 0; }
  });
  canvas.addEventListener("keyup", function (e) {
    if (e.key === "ArrowLeft" || e.key === "a") keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d") keys.right = false;
  });
  playBtn.addEventListener("click", start);
  // pause when the tab is hidden; carry on when it's back
  document.addEventListener("visibilitychange", function () {
    if (state !== "play") return;
    if (document.hidden) cancelAnimationFrame(raf);
    else { last = performance.now(); raf = requestAnimationFrame(tick); }
  });
  window.addEventListener("resize", function () { if (state !== "idle") { size(); draw(); } });
  document.addEventListener("ct:night", function () { palette(); if (state !== "idle") draw(); });
  if (best) say.textContent = "Best so far: " + best + ".";
  // before the first round: a still scene, so the box doesn't look empty
  function preview() {
    palette(); size();
    fx = (W - folderW()) / 2;
    items = [{ kind: "doc", x: W * 0.18, y: H * 0.12, spin: 0.2 }, { kind: "pic", x: W * 0.7, y: H * 0.2, spin: -0.3 }, { kind: "bug", x: W * 0.46, y: H * 0.05, spin: 0.1 }, { kind: "note", x: W * 0.82, y: H * 0.5, spin: 0.25 }];
    draw();
    items = [];
  }
  preview();
  window.addEventListener("resize", function () { if (state === "idle") preview(); });
  document.addEventListener("ct:night", function () { if (state === "idle") preview(); });
})();
