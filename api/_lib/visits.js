// Visitors: who's on the site, from where, on what, and for how long.
// No cookies and nothing stored on the visitor's device. IP addresses are never
// stored: each visitor gets an anonymous ID (a hash of the IP address, browser
// and a secret that changes every day), so a person can't be followed from one
// day to the next. Visits are deleted after 90 days; daily totals are kept.
import { config, HttpError } from "./config.js";
import { db } from "./db.js";
import { sha256 } from "./crypto.js";

const MIN = 60e3, DAY = 864e5;
export const LIVE_MS = 50e3;          // seen in the last 50 seconds = on the site now
export const SESSION_GAP = 30 * MIN;  // a new visit after 30 quiet minutes
export const KEEP_DAYS = 90;
const MAX_PAGES = 60;

// Days and hours in Lagos time (WAT, UTC+1, no daylight saving)
export const dayOf = (t) => new Date(t + 3600e3).toISOString().slice(0, 10);
export const hourOf = (t) => new Date(t + 3600e3).getUTCHours();
export const dayStart = (day) => Date.parse(day + "T00:00:00Z") - 3600e3;

export function visitorId(ip, ua, day) {
  return sha256((config.sessionSecret || "dev") + "|visitor|" + day + "|" + ip + "|" + ua).slice(0, 16);
}

// ---------------------------------------------------------------- reading a visitor
export const BOTS = /bot\b|bot\/|crawl|spider|slurp|mediapartners|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|facebookexternalhit|embedly|quora link|whatsapp\/[\d.]+ [ai]|curl|wget|python|node-fetch|axios|go-http|java\/|okhttp|phantom|selenium|puppeteer|playwright|vercel/i;

const BRANDS = [
  [/^SM-|Galaxy/i, "Samsung Galaxy"], [/Pixel/i, "Google Pixel"], [/Infinix|^X6\d\d/i, "Infinix"], [/TECNO/i, "TECNO"],
  [/^itel|^itel /i, "itel"], [/Redmi|POCO|Xiaomi|^M\d{4}|^2\d{3}[A-Z0-9]{3,}/i, "Xiaomi"], [/^CPH\d|OPPO/i, "OPPO"],
  [/^RMX/i, "realme"], [/^V\d{4}|vivo/i, "vivo"], [/moto/i, "Motorola"], [/Nokia/i, "Nokia"],
  [/HUAWEI|^[A-Z]{3}-[A-Z]?L\d/i, "Huawei"], [/OnePlus|^(KB|LE|NE|IN|HD|GM)\d{4}/i, "OnePlus"], [/HONOR/i, "Honor"],
];

export function readDevice(ua, hints = {}) {
  const u = String(ua || "");
  const ver = (re) => { const m = re.exec(u); return m ? m[1] : ""; };
  let browser = "Other", v = "";
  const apps = [[/Instagram/, "Instagram app"], [/FBAN|FBAV|FB_IAB|FBIOS/, "Facebook app"], [/LinkedInApp/, "LinkedIn app"],
    [/Twitter/, "X app"], [/musical_ly|BytedanceWebview|TikTok/, "TikTok app"], [/Snapchat/, "Snapchat app"], [/GSA\//, "Google app"]];
  const app = apps.find(([re]) => re.test(u));
  if (app) browser = app[1];
  else if (/Edg(A|iOS)?\//.test(u)) { browser = "Edge"; v = ver(/Edg(?:A|iOS)?\/(\d+)/); }
  else if (/OPiOS|Opera Mini|OPR\/|Opera/.test(u)) { browser = /Opera Mini|OPiOS/.test(u) ? "Opera Mini" : "Opera"; v = ver(/OPR\/(\d+)/); }
  else if (/SamsungBrowser/.test(u)) { browser = "Samsung Internet"; v = ver(/SamsungBrowser\/(\d+)/); }
  else if (/UCBrowser/.test(u)) { browser = "UC Browser"; v = ver(/UCBrowser\/(\d+)/); }
  else if (/Firefox|FxiOS/.test(u)) { browser = "Firefox"; v = ver(/(?:Firefox|FxiOS)\/(\d+)/); }
  else if (/CriOS|Chrome\//.test(u)) { browser = "Chrome"; v = ver(/(?:CriOS|Chrome)\/(\d+)/); }
  else if (/Safari/.test(u) && /Version\//.test(u)) { browser = "Safari"; v = ver(/Version\/(\d+)/); }

  let os = "Other", device = "desktop", model = "";
  if (/iPad/.test(u) || (/Macintosh/.test(u) && hints.touch)) { os = "iPadOS"; device = "tablet"; model = "iPad"; }
  else if (/iPhone|iPod/.test(u)) { os = "iOS"; device = "phone"; model = "iPhone"; }
  else if (/Android/.test(u)) {
    os = "Android"; device = /Mobile/.test(u) ? "phone" : "tablet";
    const m = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(u);
    model = String(hints.model || (m && m[1] !== "K" ? m[1] : "")).trim().slice(0, 40);
  }
  else if (/Windows NT/.test(u)) { os = "Windows"; model = "Windows PC"; }
  else if (/CrOS/.test(u)) { os = "ChromeOS"; model = "Chromebook"; }
  else if (/Macintosh|Mac OS X/.test(u)) { os = "macOS"; model = "Mac"; }
  else if (/Linux/.test(u)) { os = "Linux"; model = "Linux PC"; }
  // a friendlier name for Android phones: "Samsung Galaxy (SM-A515F)"
  let label = model || (device === "phone" ? "Phone" : device === "tablet" ? "Tablet" : "Computer");
  if (os === "Android") {
    const brand = BRANDS.find(([re]) => re.test(model));
    label = brand ? brand[1] + (model && !new RegExp("^" + brand[1] + "$", "i").test(model) ? " (" + model + ")" : "")
      : model ? model : "Android " + (device === "tablet" ? "tablet" : "phone");
  }
  return { browser, bv: v, os, device, model: label };
}

// Where they came from, in words
const SOURCES = [
  [/(^|\.)gemini\.google\./, "Gemini"], [/(^|\.)google\./, "Google"], [/(^|\.)bing\.com$/, "Bing"], [/duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)yahoo\./, "Yahoo"], [/(^|\.)(chatgpt\.com|openai\.com)$/, "ChatGPT"], [/perplexity\.ai$/, "Perplexity"], [/(^|\.)claude\.ai$/, "Claude"],
  [/(^|\.)copilot\.microsoft\.com$/, "Copilot"], [/^t\.co$|(^|\.)(x|twitter)\.com$/, "X"], [/(^|\.)linkedin\.com$|^lnkd\.in$/, "LinkedIn"],
  [/(^|\.)instagram\.com$/, "Instagram"], [/(^|\.)(facebook|fb)\.com$|^fb\.me$/, "Facebook"], [/whatsapp\.(com|net)$|^wa\.me$/, "WhatsApp"],
  [/(^|\.)github\.com$/, "GitHub"], [/(^|\.)behance\.net$/, "Behance"], [/(^|\.)dribbble\.com$/, "Dribbble"],
  [/(^|\.)youtube\.com$|^youtu\.be$/, "YouTube"], [/(^|\.)tiktok\.com$/, "TikTok"], [/(^|\.)threads\.net$/, "Threads"],
  [/(^|\.)reddit\.com$/, "Reddit"], [/charlestoriola\.netlify\.app$/, "Netlify copy"], [/vercel\.app$/, "a Vercel app"],
];
const OWN = /(^|\.)charlestoriola\.com$|^localhost$/;
export function readSource(referrer, ua, utm) {
  const tag = String(utm || "").replace(/[^\w .-]/g, "").trim().slice(0, 40);
  let host = "", ref = "";
  try { const u = new URL(String(referrer || "")); if (/^https?:$/.test(u.protocol)) { host = u.hostname.replace(/^www\./, "").toLowerCase(); ref = (host + u.pathname).replace(/\/$/, "").slice(0, 150); } } catch { /* none */ }
  if (OWN.test(host)) { host = ""; ref = ""; }
  let src = "Direct";
  const known = host && SOURCES.find(([re]) => re.test(host));
  if (known) src = known[1]; else if (host) src = host;
  if (src === "Direct") { // in-app browsers often send no referrer
    const app = readDevice(ua).browser;
    if (/ app$/.test(app) && app !== "Google app") src = app.replace(/ app$/, "");
  }
  if (tag) src = tag.charAt(0).toUpperCase() + tag.slice(1);
  return { src, ref };
}

// Vercel tells us roughly where the request came from
export function readPlace(h) {
  const get = (k) => { try { return decodeURIComponent(String(h[k] || "")).slice(0, 60); } catch { return ""; } };
  const country = /^[A-Z]{2}$/.test(String(h["x-vercel-ip-country"] || "")) ? h["x-vercel-ip-country"] : "";
  return { country, region: get("x-vercel-ip-country-region"), city: get("x-vercel-ip-city") };
}

export function cleanPath(p) {
  let s = String(p || "").split(/[?#]/)[0].slice(0, 120);
  if (!s.startsWith("/")) return "";
  s = s.replace(/\/{2,}/g, "/").replace(/\.html$/, "").replace(/\/index$/, "/");
  if (s.length > 1) s = s.replace(/\/$/, "");
  return /^[\w\-./~%]*$/.test(s) ? s : "";
}
const small = (v, max, re) => { const s = String(v || "").slice(0, max); return re && !re.test(s) ? "" : s; };

// ---------------------------------------------------------------- counting
export async function hit(p, ctx) {
  const h = ctx.headers || {}, ua = String(h["user-agent"] || "").slice(0, 400);
  if (!ua || BOTS.test(ua)) return { skip: true };
  if (ctx.session) return { skip: true, me: true }; // Charles, signed in to Backstage
  const path = cleanPath(p.p);
  if (!path) throw new HttpError(400, "Bad page.");
  const now = ctx.now, day = dayOf(now), vid = visitorId(ctx.ip, ua, day);
  const ptr = await db().get("visitorptr", vid);
  const sid = ptr && now - ptr.last < SESSION_GAP ? ptr.sid : vid + "-" + now.toString(36);
  const index = await db().update("visits", sid, (cur) => {
    if (!cur) {
      const dev = readDevice(ua, { touch: !!p.touch, model: small(p.model, 40, /^[\w .()+-]*$/) });
      const w = Math.round(Number(p.sw) || 0), hh = Math.round(Number(p.sh) || 0);
      return { value: 0, data: {
        day, start: now, last: now, away: false, vid, pages: [{ p: path, t: 0, d: 0 }], n: 1, dur: 0,
        ...dev, ...readSource(p.r, ua, p.utm), ...readPlace(h),
        screen: w > 0 && w < 10000 && hh > 0 && hh < 10000 ? w + "×" + hh : "",
        lang: small(p.lang, 20, /^[A-Za-z-]*$/), tz: small(p.tz, 40, /^[\w/+-]*$/),
      } };
    }
    cur.last = now; cur.away = false; cur.n++;
    if (cur.pages.length >= MAX_PAGES) return { value: -1, data: cur };
    cur.pages.push({ p: path, t: Math.round((now - cur.start) / 1000), d: 0 });
    return { value: cur.pages.length - 1, data: cur };
  });
  await db().set("visitorptr", vid, { sid, last: now });
  return { s: sid, i: index };
}

// While the page is open (and visible), it checks in every 20 seconds with how long it's been looked at
export async function beat(p, ctx) {
  const h = ctx.headers || {}, ua = String(h["user-agent"] || "").slice(0, 400);
  const sid = String(p.s || ""), i = Math.round(Number(p.i)), d = Math.max(0, Math.min(6 * 3600, Math.round(Number(p.d) || 0)));
  // only the browser that started a visit can add to it
  const mine = [dayOf(ctx.now), dayOf(ctx.now - DAY)].some((day) => sid.startsWith(visitorId(ctx.ip, ua, day) + "-"));
  if (!mine || !/^[0-9a-f]{16}-[0-9a-z]+$/.test(sid)) return { ok: false };
  const ok = await db().update("visits", sid, (cur) => {
    if (!cur) return { value: false, data: undefined };
    if (!p.end && cur.away === false && ctx.now - cur.last < 8e3) return { value: true, data: undefined }; // too soon: no write
    if (cur.pages[i]) cur.pages[i].d = Math.max(cur.pages[i].d || 0, d);
    cur.dur = cur.pages.reduce((a, x) => a + (x.d || 0), 0);
    cur.last = ctx.now; cur.away = !!p.end;
    return { value: true, data: cur };
  });
  return { ok };
}

// Goals: the things a visit is for. Recorded once per kind and target in a visit.
export const GOALS = ["message", "brief", "email", "project", "code", "social", "guestbook"];
const MAX_GOALS = 30;
export async function goal(p, ctx) {
  const h = ctx.headers || {}, ua = String(h["user-agent"] || "").slice(0, 400);
  const sid = String(p.s || ""), g = String(p.g || ""), to = small(p.to, 80, /^[\w.\-/]*$/);
  if (!GOALS.includes(g)) return { ok: false };
  const mine = [dayOf(ctx.now), dayOf(ctx.now - DAY)].some((day) => sid.startsWith(visitorId(ctx.ip, ua, day) + "-"));
  if (!mine || !/^[0-9a-f]{16}-[0-9a-z]+$/.test(sid)) return { ok: false };
  const ok = await db().update("visits", sid, (cur) => {
    if (!cur) return { value: false, data: undefined };
    cur.goals = cur.goals || [];
    if (cur.goals.length >= MAX_GOALS || cur.goals.some((x) => x.g === g && x.to === to)) return { value: true, data: undefined };
    const page = cur.pages && cur.pages.length ? cur.pages[cur.pages.length - 1].p : "/";
    cur.goals.push({ g, to, p: page, t: Math.max(0, Math.round((ctx.now - cur.start) / 1000)) });
    cur.last = ctx.now;
    return { value: true, data: cur };
  });
  return { ok };
}

// ---------------------------------------------------------------- reading it back
const bump = (m, k, by = 1) => { const key = String(k || "").slice(0, 120) || "Unknown"; m[key] = (m[key] || 0) + by; };
export function rollup(day, rows) {
  const r = { day, visitors: new Set(rows.map((x) => x.vid)).size, visits: rows.length, views: 0, dur: 0, bounces: 0,
    pages: {}, sources: {}, countries: {}, cities: {}, browsers: {}, os: {}, devices: {}, hours: Array(24).fill(0),
    converted: 0, goals: {}, srcConv: {}, opened: {}, goalPages: {} };
  for (const x of rows) {
    const gs = x.goals || [];
    if (gs.length) {
      r.converted++; bump(r.srcConv, x.src);
      new Set(gs.map((y) => y.g)).forEach((g) => bump(r.goals, g));
      gs.forEach((y) => { if (y.to) bump(r.opened, y.to); });
      new Set(gs.map((y) => y.p)).forEach((pg) => bump(r.goalPages, pg));
    }
    r.views += x.n || 0; r.dur += x.dur || 0; if ((x.n || 0) <= 1) r.bounces++;
    (x.pages || []).forEach((pg) => bump(r.pages, pg.p));
    bump(r.sources, x.src); bump(r.countries, x.country); bump(r.browsers, x.browser); bump(r.os, x.os); bump(r.devices, x.model);
    if (x.city) bump(r.cities, x.city + (x.country ? ", " + x.country : ""));
    r.hours[hourOf(x.start)]++;
  }
  return r;
}
export function merge(list) {
  const out = rollup("", []);
  for (const r of list) {
    for (const k of ["visitors", "visits", "views", "dur", "bounces", "converted"]) out[k] += r[k] || 0;
    for (const k of ["pages", "sources", "countries", "cities", "browsers", "os", "devices", "goals", "srcConv", "opened", "goalPages"]) for (const [n, v] of Object.entries(r[k] || {})) bump(out[k], n, v);
    (r.hours || []).forEach((v, h) => { out.hours[h] += v; });
  }
  return out;
}
const top = (m, n = 8) => {
  const all = Object.entries(m).sort((a, b) => b[1] - a[1]);
  const head = all.slice(0, n).map(([name, count]) => ({ name, count }));
  const rest = all.slice(n).reduce((a, [, c]) => a + c, 0);
  return rest ? head.concat({ name: "Other", count: rest, other: true }) : head;
};
// what Backstage shows for one visit (no visitor ID)
export function view(x, now) {
  const last = x.pages && x.pages.length ? x.pages[x.pages.length - 1].p : "/";
  return { start: x.start, last: x.last, live: !x.away && now - x.last < LIVE_MS, n: x.n, dur: x.dur, page: last,
    pages: (x.pages || []).map((pg) => ({ p: pg.p, t: pg.t, d: pg.d })), browser: x.browser, bv: x.bv, os: x.os, device: x.device, model: x.model,
    src: x.src, ref: x.ref, country: x.country, region: x.region, city: x.city, screen: x.screen, lang: x.lang,
    goals: (x.goals || []).map((y) => ({ g: y.g, to: y.to, p: y.p, t: y.t })) };
}

export async function liveNow(now) {
  const rows = await db().list("visits", { where: ["last", ">=", now - LIVE_MS], limit: 100 });
  return rows.filter((x) => !x.away).sort((a, b) => a.start - b.start).map((x) => view(x, now));
}

export async function dayRollup(day, now) {
  const done = now >= dayStart(day) + DAY + 3600e3; // the day is over (plus an hour for late visits)
  if (done) { const saved = await db().get("visitdays", day); if (saved) return saved; }
  const r = rollup(day, await db().list("visits", { where: ["day", "==", day], limit: 3000 }));
  if (done) await db().set("visitdays", day, r);
  return r;
}

export async function stats(range, now) {
  const n = range === "30d" ? 30 : range === "7d" ? 7 : 1;
  const days = Array.from({ length: n }, (_, k) => dayOf(now - (n - 1 - k) * DAY));
  const saved = n > 1 ? Object.fromEntries((await db().list("visitdays", { where: ["day", ">=", days[0]], limit: 40 })).map((r) => [r.day, r])) : {};
  const per = await Promise.all(days.map((d) => saved[d] || dayRollup(d, now)));
  const all = merge(per);
  const [live, recent] = await Promise.all([liveNow(now), db().list("visits", { orderBy: "start", desc: true, limit: 40 })]);
  return {
    range, at: now, live,
    totals: { visitors: all.visitors, visits: all.visits, views: all.views, avg: all.visits ? Math.round(all.dur / all.visits) : 0,
      bounce: all.visits ? Math.round((all.bounces / all.visits) * 100) : 0, pagesPer: all.visits ? Math.round((all.views / all.visits) * 10) / 10 : 0,
      converted: all.converted, conv: all.visits ? Math.round((all.converted / all.visits) * 1000) / 10 : 0 },
    goals: GOALS.map((g) => ({ name: g, count: all.goals[g] || 0 })),
    // which sources lead somewhere: visits, visits that did something, and the share
    conversions: Object.entries(all.sources).map(([name, count]) => ({ name, count, conv: all.srcConv[name] || 0 }))
      .filter((x) => x.conv).sort((a, b) => b.conv - a.conv || a.count - b.count).slice(0, 8)
      .map((x) => ({ ...x, rate: Math.round((x.conv / x.count) * 100) })),
    opened: top(all.opened, 8), goalPages: top(all.goalPages, 6),
    series: n === 1 ? all.hours.map((v, h) => ({ label: String(h).padStart(2, "0") + ":00", key: h, visits: v }))
      : per.map((r) => ({ label: r.day, key: r.day, visits: r.visits, visitors: r.visitors, views: r.views })),
    pages: top(all.pages), sources: top(all.sources), countries: top(all.countries), cities: top(all.cities),
    browsers: top(all.browsers, 6), os: top(all.os, 6), devices: top(all.devices, 8),
    recent: recent.filter((x) => x.start >= dayStart(days[0])).map((x) => view(x, now)),
  };
}

// The daily job: forget visits after 90 days, and the day-old visitor pointers
export async function cleanup(now) {
  const old = await db().list("visits", { where: ["start", "<", now - KEEP_DAYS * DAY], limit: 400 });
  const ptrs = await db().list("visitorptr", { where: ["last", "<", now - 2 * DAY], limit: 400 });
  await Promise.all(old.map((x) => db().del("visits", x.id)).concat(ptrs.map((x) => db().del("visitorptr", x.id))));
  return { visits: old.length, pointers: ptrs.length };
}
