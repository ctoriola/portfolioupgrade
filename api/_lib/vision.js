// The vision board: a private corkboard in Backstage. Never published.
// One board document (the word of the year, the pinned items, the red string,
// the pen), one document per photo, and the time capsule, which the server
// keeps sealed until its date: before then not even Backstage gets the text.
//
// Some goals keep score by themselves, from what the site already knows:
// new logos on the Logo wall, visitors this month, project briefs, messages,
// doodles on the wall, kind words on the site. A dream client is signed when
// a logo with its name goes up on the Logo wall.
import { HttpError } from "./config.js";
import { db } from "./db.js";
import { token } from "./crypto.js";
import { readFile } from "./github.js";
import { dayOf, dayStart, dayRollup } from "./visits.js";

export const W = 1400, H = 860;                 // the board, in its own units; Backstage scales it to fit
export const MAX_ITEMS = 80, MAX_STRINGS = 60, MAX_STROKES = 400, MAX_INK = 400e3, MAX_PHOTOS = 24, MAX_PHOTO = 420e3;
export const INKS = ["b", "r", "k", "w"];
export const SOURCES = {
  logos: "New logos on the Logo wall",
  visitors: "Visitors in a month",
  briefs: "Project briefs",
  messages: "Messages",
  doodles: "Doodles on the wall",
  kind: "Kind words on the site",
};
const KINDS = ["photo", "goal", "dream", "clip"];
const DAY = 864e5;

const int = (v, lo, hi, d = lo) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const tilt = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(-12, Math.min(12, n)) * 10) / 10 : 0; };
const text = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);
const isId = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(v);
const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "");
const spot = (p, d) => ({ x: int(p && p.x, 0, W, d.x), y: int(p && p.y, 0, H, d.y), r: tilt(p && p.r) });

export const EMPTY = { word: { text: "", x: 330, y: 40, r: -1.5 }, capsule: { x: 640, y: 640, r: 3 }, items: [], strings: [], ink: [] };

// ---------------------------------------------------------------- live counts
async function jsonCount(path) { try { const j = JSON.parse(await readFile(path)); return Array.isArray(j) ? j.length : 0; } catch (e) { return 0; } }
async function logoNames() { try { return JSON.parse(await readFile("data/clients.json")); } catch (e) { return []; } }
// the saved day totals from `from` to today (today's still being counted)
async function daysSince(from, now) {
  const first = dayOf(from), today = dayOf(now);
  const saved = await db().list("visitdays", { where: ["day", ">=", first], limit: 400 });
  const out = saved.filter((r) => r.day < today);
  out.push(await dayRollup(today, now));
  return out;
}
// Each source's raw number now; a goal's progress is raw minus where it stood when pinned
export async function counter(now) {
  const cache = {};
  const once = (k, f) => (cache[k] = cache[k] || f());
  return async function raw(source, since) {
    if (source === "logos") return (await once("logos", logoNames)).length;
    if (source === "doodles") return once("doodles", () => jsonCount("data/guestbook.json"));
    if (source === "kind") return once("kind", () => jsonCount("data/testimonials.json"));
    if (source === "messages") {
      const rows = await db().list("messages", { where: ["createdAt", ">=", since], limit: 2000 });
      return rows.filter((m) => !m.spam).length;
    }
    if (source === "briefs") {
      const days = await once("days:" + dayOf(since), () => daysSince(since, now));
      return days.reduce((a, r) => a + ((r.goals || {}).brief || 0), 0);
    }
    if (source === "visitors") {
      // this calendar month in Abuja
      const month = dayOf(now).slice(0, 7);
      const days = await once("days:" + month, () => daysSince(dayStart(month + "-01"), now));
      return days.filter((r) => String(r.day || dayOf(now)).startsWith(month)).reduce((a, r) => a + (r.visitors || 0), 0);
    }
    return 0;
  };
}
// where a source starts from when a goal is pinned: totals count from zero,
// "since you pinned it" sources from the number at that moment
async function baseFor(source, raw, now) {
  if (source === "doodles" || source === "kind" || source === "visitors" || source === "messages") return 0;
  return raw(source, now);
}

// ---------------------------------------------------------------- cleaning what Backstage sends
function cleanInk(list) {
  const out = []; let total = 0;
  for (const s of Array.isArray(list) ? list.slice(0, MAX_STROKES) : []) {
    if (!s || typeof s.p !== "string") continue;
    const nums = s.p.split(",").map((n) => Math.round(Number(n)));
    if (nums.length < 2 || nums.length % 2 || nums.some((n) => !Number.isFinite(n))) continue;
    const p = nums.map((n, i) => Math.max(0, Math.min(i % 2 ? H : W, n))).join(",");
    total += p.length;
    if (total > MAX_INK) throw new HttpError(400, "That's a lot of ink. Rub some out first.");
    out.push({ c: INKS.includes(s.c) ? s.c : "b", w: int(s.w, 2, 14, 4), p });
  }
  return out;
}
function cleanItem(it) {
  if (!it || !isId(it.id) || !KINDS.includes(it.kind)) return null;
  const base = { id: it.id, kind: it.kind, ...spot(it, { x: W / 2, y: H / 2 }), tray: !!it.tray };
  if (it.kind === "photo") return isId(it.photo) ? { ...base, photo: it.photo, cap: text(it.cap, 40) } : null;
  if (it.kind === "clip") return { ...base, text: text(it.text, 220) };
  if (it.kind === "dream") { const name = text(it.name, 40); return name ? { ...base, name } : null; }
  // goal
  const title = text(it.title, 70);
  if (!title) return null;
  const track = SOURCES[it.track] ? it.track : null;
  return { ...base, title, track, target: track ? int(it.target, 1, 1e6, 10) : null, done: track ? null : (Number(it.done) > 0 ? Math.round(Number(it.done)) : null) };
}

// ---------------------------------------------------------------- the board
async function stored() { return { ...EMPTY, ...((await db().get("vision", "board")) || {}) }; }

export async function save(p, now) {
  const cur = await stored();
  const before = Object.fromEntries(cur.items.map((x) => [x.id, x]));
  const items = [];
  const seen = new Set();
  for (const raw of Array.isArray(p.items) ? p.items : []) {
    const it = cleanItem(raw);
    if (!it || seen.has(it.id)) continue;
    seen.add(it.id); items.push(it);
  }
  if (items.length > MAX_ITEMS) throw new HttpError(400, "That's " + MAX_ITEMS + " things on the board. Take a few down first.");
  // what the server keeps: where a tracked goal started, when it was reached, when a dream client signed
  let raw = null;
  for (const it of items) {
    const old = before[it.id];
    if (it.kind === "goal" && it.track) {
      if (old && old.track === it.track && old.since) {
        it.since = old.since; it.base = old.base || 0;
        it.done = old.target === it.target ? old.done || null : null;   // a new target: not reached yet
      } else {
        raw = raw || await counter(now);
        it.since = now; it.base = await baseFor(it.track, raw, now); it.done = null;
      }
    }
    if (it.kind === "dream") {
      if (old && norm(old.name) === norm(it.name) && old.signed) { it.signed = old.signed; it.logo = old.logo || null; }
      else { it.signed = null; it.logo = null; }
    }
  }
  const ids = new Set(items.map((x) => x.id));
  const strings = [];
  for (const s of Array.isArray(p.strings) ? p.strings.slice(0, MAX_STRINGS) : []) {
    if (s && ids.has(s.a) && ids.has(s.b) && s.a !== s.b && !strings.some((x) => (x.a === s.a && x.b === s.b) || (x.a === s.b && x.b === s.a))) strings.push({ a: s.a, b: s.b });
  }
  const board = {
    word: { text: text(p.word && p.word.text, 24), ...spot(p.word, EMPTY.word) },
    capsule: spot(p.capsule, EMPTY.capsule),
    items, strings, ink: cleanInk(p.ink), updatedAt: now,
  };
  await db().set("vision", "board", board);
  // photos no longer pinned are forgotten a day later (so Undo can bring one back)
  // (checked only when the photos on the board change, so most saves cost nothing extra)
  const pinned = new Set(items.filter((x) => x.kind === "photo").map((x) => x.photo));
  const had = new Set(cur.items.filter((x) => x.kind === "photo").map((x) => x.photo));
  if (pinned.size !== had.size || [...pinned].some((id) => !had.has(id))) await sweepPhotos(pinned, now);
  return board;
}

async function sweepPhotos(pinned, now) {
  const rows = await db().list("visionPhotos", { limit: 100 });
  for (const r of rows) {
    if (pinned.has(r.id)) { if (r.orphanAt) await db().merge("visionPhotos", r.id, { orphanAt: null }); continue; }
    if (!r.orphanAt) await db().merge("visionPhotos", r.id, { orphanAt: now });
    else if (now - r.orphanAt > DAY) await db().del("visionPhotos", r.id);
  }
}

// The board as Backstage shows it: each goal with its progress, dream clients
// checked against the Logo wall. A goal reached or a client signed is saved then.
export async function get(now) {
  const board = await stored();
  const raw = await counter(now);
  let changed = false, logos = null;
  for (const it of board.items) {
    if (it.kind === "goal" && it.track) {
      const have = Math.max(0, (await raw(it.track, it.since || now)) - (it.base || 0));
      it.have = have;
      if (!it.done && have >= it.target) { it.done = now; changed = true; }
    }
    if (it.kind === "dream" && !it.signed) {
      logos = logos || await logoNames();
      const n = norm(it.name);
      const hit = n.length >= 3 && logos.find((l) => { const m = norm(l.name); return m && (m === n || (m.length >= 3 && (m.includes(n) || n.includes(m)))); });
      if (hit) { it.signed = now; it.logo = { name: hit.name, src: hit.src }; changed = true; }
    }
  }
  if (changed) await db().set("vision", "board", { ...board, items: board.items.map(({ have, ...x }) => x) });
  return { ...board, capsuleNote: await capsuleView(now), sources: SOURCES, size: { w: W, h: H } };
}

// ---------------------------------------------------------------- photos
export async function addPhoto(p, now) {
  const data = String(p.data || "");
  if (!/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data)) throw new HttpError(400, "That isn't a picture.");
  if (data.length > MAX_PHOTO) throw new HttpError(400, "That picture is too big.");
  const rows = await db().list("visionPhotos", { limit: 100 });
  if (rows.filter((r) => !r.orphanAt).length >= MAX_PHOTOS) throw new HttpError(400, "That's " + MAX_PHOTOS + " photos. Take one down first.");
  const id = token(9);
  await db().set("visionPhotos", id, { data, at: now, orphanAt: null });
  return { id };
}
export async function getPhoto(p) {
  if (!isId(p.id)) throw new HttpError(404, "That photo isn't there.");
  const r = await db().get("visionPhotos", p.id);
  if (!r) throw new HttpError(404, "That photo isn't there.");
  return { id: p.id, data: r.data };
}

// ---------------------------------------------------------------- the time capsule
// Opens at midnight in Abuja on its date
export const opensAt = (date) => dayStart(date);
async function capsuleView(now) {
  const c = await db().get("vision", "capsule");
  if (!c) return null;
  if (now >= opensAt(c.openOn)) return { open: true, text: c.text, sealedAt: c.sealedAt, openOn: c.openOn };
  return { sealed: true, sealedAt: c.sealedAt, openOn: c.openOn, days: Math.ceil((opensAt(c.openOn) - now) / DAY) };
}
export async function seal(p, now) {
  const body = String(p.text == null ? "" : p.text).replace(/\r\n/g, "\n").trim().slice(0, 6000);
  if (!body) throw new HttpError(400, "Write something first.");
  const openOn = /^\d{4}-\d{2}-\d{2}$/.test(String(p.openOn || "")) ? p.openOn : String(new Date(now + 3600e3).getUTCFullYear()) + "-12-31";
  const at = opensAt(openOn);
  if (!Number.isFinite(at) || at <= now + DAY / 2) throw new HttpError(400, "Pick a day at least tomorrow.");
  if (at > now + 10 * 366 * DAY) throw new HttpError(400, "Ten years at most.");
  const cur = await db().get("vision", "capsule");
  if (cur && now < opensAt(cur.openOn)) throw new HttpError(400, "There's already a sealed letter. It opens on " + cur.openOn + ".");
  await db().set("vision", "capsule", { text: body, sealedAt: now, openOn });
  return { capsule: await capsuleView(now) };
}
