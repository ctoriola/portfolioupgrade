// Live presence: other people's cursors, on the page you're reading.
// Each browser sends a short batch of where its pointer went (only after it moved)
// and gets back everyone else's batches for the same page; it replays them a few
// seconds behind, so cursors glide. One small doc per visitor, named from the same
// daily anonymous ID as Visitors; no IP address is kept.
// It runs on the free database allowance, so it has a daily budget counted in
// documents read and written: past half of it everyone checks in less often,
// and past all of it presence quietly switches off until tomorrow.
import { db } from "./db.js";
import { BOTS, cleanPath, dayOf, readPlace, visitorId } from "./visits.js";
import { sha256 } from "./crypto.js";

export const FRESH_MS = 9e3;          // a batch older than this is gone
export const MAX_PTS = 30;            // samples in one batch
// The daily budget, in what the free database allowance actually counts:
// documents read and documents written, all visitors together. The allowance
// is 50,000 reads and 20,000 writes a day for the whole site, so cursors get
// a quarter of the reads and a fifth of the writes; the contact form, the
// doodle wall, Visitors and Backstage keep the rest.
export const READ_BUDGET = 12000, WRITE_BUDGET = 4000;
export const LIST_MAX = 16;           // fresh cursors read per call, across the site (8 shown per page)
const CACHE_MS = 1000;                // one read of the list serves every call to this instance for a second
const CHUNK = 25;                     // what's spent is added up in the database in chunks, to keep the counting cheap
export const FAST = 3000, SLOW = 12000;

// per instance: what's been spent today, who called last, and the last list read
let counted = { day: "", reads: 0, writes: 0, pendR: 0, pendW: 0, off: false };
let cache = { at: 0, rows: [] };
const lastCall = new Map();
export function _reset() { counted = { day: "", reads: 0, writes: 0, pendR: 0, pendW: 0, off: false }; cache = { at: 0, rows: [] }; lastCall.clear(); }

// add what a call used; the counter's own write is counted too
async function spend(now, reads, writes) {
  const day = dayOf(now);
  if (counted.day !== day) counted = { day, reads: 0, writes: 0, pendR: 0, pendW: 0, off: false };
  counted.pendR += reads; counted.pendW += writes;
  if (counted.pendR + counted.pendW >= CHUNK) {
    const r = counted.pendR, w = counted.pendW + 1;
    counted.pendR = 0; counted.pendW = 0;
    counted.reads = await db().incr("limits", "presence-reads-" + day, "count", r, { resetAt: now + 2 * 864e5 });
    counted.writes = await db().incr("limits", "presence-writes-" + day, "count", w, { resetAt: now + 2 * 864e5 });
  }
  if (counted.reads + counted.pendR >= READ_BUDGET || counted.writes + counted.pendW >= WRITE_BUDGET) counted.off = true;
}
const used = () => Math.max((counted.reads + counted.pendR) / READ_BUDGET, (counted.writes + counted.pendW) / WRITE_BUDGET);

const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };
// [x, y, ms, x, y, ms, ...]: x from the page's centre line, y down the page, ms into the batch
export function cleanPts(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i + 2 < raw.length && out.length < MAX_PTS * 3; i += 3) {
    const x = int(raw[i], -3000, 3000), y = int(raw[i + 1], 0, 60000), t = int(raw[i + 2], 0, 10000);
    if (x === null || y === null || t === null) return [];
    out.push(x, y, t);
  }
  return out;
}

export async function sync(p, ctx) {
  const h = ctx.headers || {}, ua = String(h["user-agent"] || "").slice(0, 400), now = ctx.now;
  if (!ua || BOTS.test(ua)) return { off: true };
  const page = cleanPath(p.p);
  if (!page) return { off: true };
  const me = "p-" + visitorId(ctx.ip, ua, dayOf(now)).slice(0, 16);
  // one call every 1.5 seconds each, at most
  const prev = lastCall.get(me) || 0;
  if (now - prev < 1500) return { others: [], wait: FAST };
  lastCall.set(me, now);
  if (lastCall.size > 2000) lastCall.clear();
  const day = dayOf(now);
  if (counted.day === day && counted.off) return { off: true };

  const pts = cleanPts(p.pts);
  let reads = 0, writes = 0;
  if (pts.length) {
    const place = readPlace(h);
    const who = ctx.session ? "charles" : String(place.city || "").toLowerCase().slice(0, 24) || "someone";
    const doc = { page, pts, s: int(p.s, 0, 12000) || 0, t: now, who, me: !!ctx.session };
    await db().set("presence", me, doc);
    writes++;
    // keep the shared list current with what this instance just wrote (free: no read)
    cache.rows = cache.rows.filter((r) => r.id !== me).concat({ id: me, ...doc });
  }
  if (now - cache.at > CACHE_MS) {
    cache = { at: now, rows: await db().list("presence", { where: ["t", ">=", now - FRESH_MS], limit: LIST_MAX }) };
    reads += Math.max(1, cache.rows.length);   // an empty answer still costs one read
  }
  await spend(now, reads, writes);
  const others = cache.rows.filter((r) => r.page === page && r.id !== me && now - r.t < FRESH_MS).slice(0, 8)
    .map((r) => ({ k: sha256("tag:" + r.id).slice(0, 6), b: r.t, who: r.who, me: !!r.me, age: Math.max(0, now - r.t), s: r.s || 0, pts: r.pts }));
  // past half the day's budget, everyone checks in less often
  const slow = used() > 0.5 ? 2 : 1;
  return { others, wait: (others.length || pts.length ? FAST : SLOW) * slow, ...(slow > 1 ? { slow } : {}) };
}

// The daily job: forget presence docs from earlier in the day
export async function cleanup(now) {
  const old = await db().list("presence", { where: ["t", "<", now - 3600e3], limit: 400 });
  await Promise.all(old.map((x) => db().del("presence", x.id)));
  return old.length;
}
