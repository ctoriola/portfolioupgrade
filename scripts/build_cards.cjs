/* Share cards: the picture WhatsApp, X, LinkedIn and iMessage show when someone
   shares a page. One per page, 1200×630, in the site's own look: the page's title
   on paper, and the page itself (its hero, posters or photos) being dragged in by
   cursors, with the dock along the bottom.

   It photographs the real pages, so start the dev server first, then from the repo root:
       node scripts/dev-server.mjs &
       node scripts/build_cards.cjs            (all cards)
       node scripts/build_cards.cjs vatclear   (only the ones whose name contains this)
   Writes assets/img/cards/*.jpg. Then run python3 scripts/build_seo.py and
   python3 scripts/build_cases.py so the pages point at them. Needs Playwright. */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const BASE = process.env.CARD_BASE || "http://localhost:8080";
const OUT = path.join(__dirname, "..", "assets", "img", "cards");
const only = process.argv[2] || "";

const PAGES = [
  { name: "home", path: "/", kick: "charles toriola", title: "Charles Toriola", home: true,
    lede: "Design engineer and creative lead in Abuja. <b>Brands, websites and films</b> you can step into." },
  { name: "studio", path: "/studio", kick: "studio", title: "Brands, posters, films and live",
    lede: "Brand overhauls, posters, event films and livestream production, by Charles Toriola in Abuja.", shot: "studio" },
  { name: "art", path: "/art", kick: "art", title: "Posters, portraits and experiments",
    lede: "Photo and video work by Charles Toriola, laid out like a desktop.",
    fan: ["/assets/img/posters/poster-press-freedom.webp", "/assets/img/photos/charles-palms.webp", "/assets/img/posters/poster-waec.webp"] },
  { name: "about", path: "/about", kick: "about", title: "Hi, I'm Charles Toriola.",
    lede: "Design engineer and creative lead in Abuja. I design brands and interfaces and <b>build them myself</b>.", shot: ".about-photos .stick" },
];
for (const f of fs.readdirSync(path.join(__dirname, "..", "work")).filter((f) => f.endsWith(".html")).sort()) {
  PAGES.push({ name: "work-" + f.replace(/\.html$/, ""), path: "/work/" + f.replace(/\.html$/, ""), kick: "case study", fromPage: true, shot: ".case-hero" });
}

// the site's pixel cursor (the same one the page transitions use)
const CURSOR = ["#...........", "##..........", "#o#.........", "#oo#........", "#ooo#.......", "#oooo#......", "#ooooo#.....", "#oooooo#....",
  "#ooooooo#...", "#oooooooo#..", "#ooooo#####.", "#oo#oo#.....", "#o#.#oo#....", "##..#oo#....", "#....#oo#...", ".....#oo#...", "......##...."];
const cursor = (() => {
  let r = "";
  CURSOR.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] !== ".") r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${row[x] === "#" ? "#111" : "#fff"}"/>`; });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 17" width="36" height="51" shape-rendering="crispEdges">${r}</svg>`;
})();
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dataUrl = (buf, type = "png") => `data:image/${type};base64,${buf.toString("base64")}`;

function card(p, shot, dock) {
  const right = p.fan
    ? p.fan.map((src, i) => `<figure class="fan f${i}"><img src="${src}" alt=""></figure>`).join("") +
      [0.25, 0.6].map((t, i) => `<i class="c grip" style="--t:${t};--i:${i};left:${[700, 640][i]}px">${cursor}</i>`).join("")
    : p.home
    ? `<img class="hero" src="/assets/img/hero-blue.webp" alt=""><i class="c" style="left:735px;top:318px">${cursor}</i><i class="c" style="left:690px;top:400px">${cursor}</i>`
    : `<figure class="shot"><img src="${shot}" alt=""></figure>` +
      [0.2, 0.5, 0.8].map((t, i) => `<i class="c grip" style="--t:${t};--i:${i}">${cursor}</i>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><base href="${BASE}/">
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600&family=Silkscreen&family=Young+Serif&display=swap" rel="stylesheet">
<style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #f4f4f4; color: #111; font-family: "Inter Tight", Arial, sans-serif; }
  .copy { position: absolute; left: 72px; top: 64px; width: ${p.home ? 560 : 500}px; }
  .kick { margin: 0 0 22px; font-family: Silkscreen, monospace; font-size: 17px; letter-spacing: .06em; text-transform: uppercase; color: #2f5bff; }
  h1 { margin: 0 0 22px; font-family: "Young Serif", Georgia, serif; font-weight: 400; font-size: ${p.home ? 104 : 66}px; line-height: 1.02; letter-spacing: -.02em; }
  .lede { margin: 0; font-size: 25px; line-height: 1.38; color: #7a7a7a; }
  .lede b, .lede .hl { color: #111; font-weight: 500; }
  .dock { position: absolute; left: 0; right: 0; bottom: 0; width: 1200px; display: block; }
  .shot { position: absolute; margin: 0; left: 640px; top: 56px; width: 620px; padding: 10px; background: #fff; border-radius: 16px;
          transform: rotate(-2.5deg); box-shadow: 0 34px 60px -24px rgba(0,0,0,.38), 0 2px 6px rgba(0,0,0,.06); }
  .shot img { display: block; width: 100%; max-height: 430px; object-fit: cover; object-position: top center; border-radius: 9px; }
  .fan { position: absolute; margin: 0; padding: 9px 9px 34px; background: #fff; border-radius: 6px; box-shadow: 0 30px 50px -22px rgba(0,0,0,.4), 0 2px 5px rgba(0,0,0,.07); }
  .fan img { display: block; width: 250px; height: 320px; object-fit: cover; }
  .f0 { left: 640px; top: 96px; transform: rotate(-8deg); }
  .f1 { left: 800px; top: 60px; transform: rotate(3deg); z-index: 1; }
  .f2 { left: 960px; top: 110px; transform: rotate(10deg); }
  .hero { position: absolute; right: 40px; bottom: 0; height: 610px; }
  .c { position: absolute; display: block; filter: drop-shadow(0 3px 3px rgba(0,0,0,.18)); }
  .grip { left: 618px; top: calc(60px + var(--t) * 400px); transform: rotate(-2.5deg) translateX(calc(var(--i) * 3px)); }
</style></head><body>
<div class="copy"><p class="kick">${esc(p.kick)}</p><h1>${esc(p.title)}</h1><p class="lede">${p.lede}</p></div>
${right}
<img class="dock" src="${dock}" alt="">
</body></html>`;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const site = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await site.addInitScript(() => { try { sessionStorage.setItem("ct-intro", "1"); localStorage.setItem("ct-me", "1"); } catch (e) { /* storage */ } });
  const small = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await small.addInitScript(() => { try { sessionStorage.setItem("ct-intro", "1"); localStorage.setItem("ct-me", "1"); } catch (e) { /* storage */ } });
  const out = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const moving = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await moving.addInitScript(() => { try { sessionStorage.setItem("ct-intro", "1"); localStorage.setItem("ct-me", "1"); } catch (e) { /* storage */ } });
  const still = await site.newPage(), live = await moving.newPage(), sm = await small.newPage(), cp = await out.newPage();
  for (const p of PAGES.filter((x) => x.name.includes(only))) {
    // case heroes are animated scenes: let them play to a full frame
    const pg = p.fromPage ? live : still;
    await pg.goto(BASE + p.path, { waitUntil: "networkidle" });
    await pg.waitForTimeout(p.fromPage ? 5200 : 1800);
    await pg.addStyleTag({ content: ".dock, .dock-fade, .pull-layer { display: none !important; }" });
    if (p.fromPage) {
      const t = await pg.evaluate(() => ({
        title: document.querySelector(".case-head h1").innerText.trim(),
        lede: document.querySelector(".case-lede").innerHTML.trim(),
      }));
      p.title = t.title; p.lede = t.lede.replace(/<(?!\/?(b|span)\b)[^>]*>/g, "");
    }
    let shot = "";
    if (p.shot === "viewport") shot = dataUrl(await pg.screenshot());
    else if (p.shot === "studio") {
      const r = await pg.evaluate(() => { const t = document.querySelector(".tiles"); scrollTo(0, t.getBoundingClientRect().top + scrollY - 20); const b = t.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width }; });
      await pg.waitForTimeout(800);
      shot = dataUrl(await pg.screenshot({ clip: { x: r.x, y: Math.max(0, r.y), width: Math.min(r.w, 1000), height: 400 } }));
    } else if (p.shot) shot = dataUrl(await pg.locator(p.shot).first().screenshot());
    await sm.goto(BASE + p.path, { waitUntil: "networkidle" });
    await sm.waitForTimeout(500);
    await sm.addStyleTag({ content: "body > :not(.dock):not(script) { display: none !important; } html, body { background: transparent !important; } .dock { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: transparent !important; box-shadow: none !important; }" });
    const dock = dataUrl(await sm.locator(".dock").screenshot({ omitBackground: true }));
    await cp.setContent(card(p, shot, dock), { waitUntil: "networkidle" });
    await cp.evaluate(() => document.fonts.ready);
    // shrink a long title until it fits above the lede; cursors grip the photo's real edge
    await cp.evaluate(() => {
      const shot = document.querySelector(".shot");
      if (shot) {
        const r = shot.getBoundingClientRect();
        document.querySelectorAll(".grip").forEach((c) => { c.style.top = r.top + 8 + parseFloat(c.style.getPropertyValue("--t")) * (r.height - 40) + "px"; });
      }
      const h = document.querySelector("h1"), copy = document.querySelector(".copy");
      let size = parseFloat(getComputedStyle(h).fontSize);
      while (copy.getBoundingClientRect().bottom > 520 && size > 34) { size -= 2; h.style.fontSize = size + "px"; }
      const lede = document.querySelector(".lede");
      while (copy.getBoundingClientRect().bottom > 540 && parseFloat(getComputedStyle(lede).fontSize) > 17) lede.style.fontSize = parseFloat(getComputedStyle(lede).fontSize) - 1 + "px";
    });
    const file = path.join(OUT, p.name + ".jpg");
    await cp.screenshot({ path: file, type: "jpeg", quality: 86 });
    console.log("card:", path.relative(process.cwd(), file), Math.round(fs.statSync(file).size / 1024) + " KB");
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
