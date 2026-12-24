// The guestbook: visitors sign the About page in pen, or send what they drew on any page
// with the dock's pen (then `on` says which page).
// A drawing arrives as strokes on a small grid (100 × 66 ink pixels, the site's
// chunky pen), so nothing but numbers ever comes in. Signatures wait privately in
// Firestore until Charles puts one up; then it's written into data/guestbook.json
// and the guestbook slot on art.html (the Guestbook folder), in one commit, like kind words.
import { HttpError } from "./config.js";
import { db } from "./db.js";
import { publish } from "./github.js";
import { replaceBlock, hasBlock } from "./markers.js";
import { readPlace, cleanPath } from "./visits.js";
import { token } from "./crypto.js";

export const W = 100, H = 66;                       // the grid
export const MAX_STROKES = 80, MAX_POINTS = 1500, MIN_POINTS = 12;
export const NAME_MAX = 30, SHOWN = 18, WAITING_MAX = 100, MIN_MS = 2500;

const one = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

// Strokes: [[x, y, x, y, ...], ...], whole numbers on the grid, near points dropped
export function cleanStrokes(raw) {
  if (!Array.isArray(raw) || !raw.length) throw new HttpError(400, "Draw something first.");
  if (raw.length > MAX_STROKES) throw new HttpError(400, "That's a lot of lines. Try something simpler.");
  let total = 0;
  const out = raw.map((s) => {
    if (!Array.isArray(s) || s.length < 2 || s.length % 2) throw new HttpError(400, "That drawing didn't come through. Try again.");
    const pts = [];
    for (let i = 0; i < s.length; i += 2) {
      const x = Number(s[i]), y = Number(s[i + 1]);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= W || y >= H) throw new HttpError(400, "That drawing didn't come through. Try again.");
      if (pts.length && pts[pts.length - 2] === x && pts[pts.length - 1] === y) continue;
      pts.push(x, y);
    }
    total += pts.length / 2;
    return pts;
  });
  if (total > MAX_POINTS) throw new HttpError(400, "That's a lot of ink. Try something simpler.");
  if (total < MIN_POINTS) throw new HttpError(400, "Draw a little more first: a doodle, a signature, a hello.");
  return out;
}

// SVG path for one stroke: a move, then small relative steps
export function strokePath(s) {
  let d = "M" + s[0] + " " + s[1];
  if (s.length === 2) return d + "h0";
  for (let i = 2; i < s.length; i += 2) d += "l" + (s[i] - s[i - 2]) + " " + (s[i + 1] - s[i - 1]);
  return d;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "Africa/Lagos" });
let regions = null;
try { regions = new Intl.DisplayNames(["en"], { type: "region" }); } catch { /* small ICU */ }
export const placeLabel = (p) => (!p ? "" : p.city || (p.country && regions ? regions.of(p.country) : p.country) || "");

// The wall in the art page's Guestbook folder: newest first.
export function renderGuestbook(list) {
  const shown = list.slice(0, SHOWN);
  const cards = shown.map((g) => {
    let t = 0;
    const paths = g.strokes.map((s) => {
      const len = s.length / 2, dur = Math.min(0.9, 0.12 + len * 0.012);
      const p = '<path pathLength="1" style="--d:' + t.toFixed(2) + "s;--t:" + dur.toFixed(2) + 's" d="' + strokePath(s) + '"/>';
      t += dur * 0.85;
      return p;
    }).join("");
    const who = g.name ? esc(g.name) : "Someone";
    const where = placeLabel(g.place);
    return '<figure class="gb-card"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="A drawing by ' + who + '" shape-rendering="crispEdges">' + paths +
      '</svg><figcaption><b>' + who + "</b>" + (where ? " · " + esc(where) : "") + (g.on ? ' <span class="gb-on">on ' + esc(g.on) + "</span>" : "") + ' <time datetime="' + new Date(g.at).toISOString().slice(0, 10) + '">' + MONTH.format(new Date(g.at)) + "</time></figcaption></figure>";
  }).join("");
  return '<div class="gb-wall" data-count="' + list.length + '">' + cards + "</div>";
}

// The home page's "Doodle of the week": the doodle pinned up most recently.
// It shows for a week after it went up (the page hides it after that, in
// guestbook.js), and the next one pinned takes its place.
export const WEEK_MS = 7 * 864e5;
export function doodleOfTheWeek(list) {
  let pick = null;
  for (const g of list) if (!pick || (g.pinned || g.at) > (pick.pinned || pick.at)) pick = g;
  return pick;
}
export function renderDoodleWeek(list) {
  const g = doodleOfTheWeek(list);
  if (!g) return "";
  const card = renderGuestbook([g]).replace(/^<div class="gb-wall" data-count="1">/, "").replace(/<\/div>$/, "");
  const until = (g.pinned || g.at) + WEEK_MS;
  return '<section class="doodle-week" data-until="' + until + '" aria-labelledby="dw-h" hidden>' +
    '<div class="dw-text"><p class="dw-kicker"><span data-px="pen" data-scale="1.4"></span>Doodle of the week</p>' +
    '<h2 id="dw-h">Showcasing my favorite doodle this week.</h2>' +
    '<p class="dim">Every week the newest doodle on the wall gets this spot. Yours could be next: grab the pen on the dock, draw on any page and press Pin to the doodle wall.</p>' +
    '<p class="dw-links"><a class="link" href="/art#doodle-wall">See the whole wall</a><a class="link" href="/about#doodle-wall">Draw one</a></p></div>' +
    card + "</section>";
}

// ---------------------------------------------------------------- signing
// beforeSave runs once the drawing has passed every check (the daily limit lives there,
// so a rejected try doesn't use one up)
export async function sign(p, ctx, beforeSave = async () => {}) {
  if (p.website) return { ok: true }; // the hidden field: a bot
  if (!(Number(p.elapsed) >= MIN_MS)) throw new HttpError(400, "That was quick! Take a moment, then send it.");
  const strokes = cleanStrokes(p.strokes);
  await beforeSave();
  const waiting = await db().list("guestbook", { where: ["status", "==", "pending"], limit: WAITING_MAX + 1 });
  if (waiting.length >= WAITING_MAX) throw new HttpError(429, "The doodle wall has lots waiting to go up. Try again in a few days!");
  const place = p.showPlace === false ? null : (({ city, country }) => (city || country ? { city, country } : null))(readPlace(ctx.headers || {}));
  const id = ctx.now.toString(36) + token(6).replace(/[^a-zA-Z0-9]/g, "x");
  const on = cleanPath(p.on).slice(0, 60);   // drawn on a page with the dock's pen
  await db().set("guestbook", id, { strokes, name: one(p.name, NAME_MAX), place, on: on || null, status: "pending", createdAt: ctx.now, approvedAt: null });
  return { ok: true };
}

// ---------------------------------------------------------------- Backstage
const pub = (g) => ({ id: g.id, strokes: g.strokes, name: g.name, place: g.place, where: placeLabel(g.place), on: g.on || null, status: g.status, createdAt: g.createdAt, approvedAt: g.approvedAt || null });
export const entryFor = (g) => ({ id: g.id, name: g.name, place: g.place, at: g.createdAt, strokes: g.strokes, ...(g.on ? { on: g.on } : {}), ...(g.approvedAt ? { pinned: g.approvedAt } : {}) });

export async function all() {
  const rows = await db().list("guestbook", { limit: 400 });
  return rows.sort((a, b) => b.createdAt - a.createdAt).map(pub);
}
async function getOne(id) {
  const g = await db().get("guestbook", String(id || ""));
  if (!g) throw new HttpError(404, "That doodle isn't there any more.");
  return { id: String(id), ...g };
}
function publishList(change, message) {
  return publish(["data/guestbook.json", "art.html", "index.html"], (cur) => {
    const next = change(JSON.parse(cur["data/guestbook.json"] || "[]")).sort((a, b) => b.at - a.at);
    const out = { "data/guestbook.json": JSON.stringify(next) + "\n", "art.html": replaceBlock(cur["art.html"], "guestbook", renderGuestbook(next)) };
    if (cur["index.html"] && hasBlock(cur["index.html"], "doodle-week")) out["index.html"] = replaceBlock(cur["index.html"], "doodle-week", renderDoodleWeek(next));
    return out;
  }, message);
}
const who = (g) => (g.name ? g.name : "someone") + (placeLabel(g.place) ? " in " + placeLabel(g.place) : "");
async function record(summary, out, now) {
  if (out.unchanged) return;
  await db().set("publishes", now + "-" + token(4), { at: now, kind: "guestbook", summary, sha: out.sha, url: out.url, by: "Backstage" });
}

export async function approve(id, now) {
  const g = await getOne(id);
  const out = await publishList((list) => [entryFor({ ...g, approvedAt: now })].concat(list.filter((x) => x.id !== g.id)), "Backstage: " + who(g) + " drew on the doodle wall");
  await db().merge("guestbook", g.id, { status: "live", approvedAt: now });
  await record("Pinned up a doodle from " + who(g), out, now);
  return { ...out, entry: pub({ ...g, status: "live", approvedAt: now }) };
}

// Off the wall (if it's there). bin: forget it entirely.
export async function hide(id, now, { bin = false } = {}) {
  const g = await getOne(id);
  let out = { unchanged: true };
  if (g.status === "live") {
    out = await publishList((list) => list.filter((x) => x.id !== g.id), "Backstage: took a doodle from " + who(g) + " down");
    await record("Took down a doodle from " + who(g), out, now);
  }
  if (bin) await db().del("guestbook", g.id);
  else await db().merge("guestbook", g.id, { status: "hidden" });
  return { ...out, id: g.id, status: bin ? "gone" : "hidden" };
}
