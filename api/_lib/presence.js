// Live presence: other people's cursors, on the page you're reading.
// Each browser sends a short batch of where its pointer went (only after it moved)
// and gets back everyone else's batches for the same page; it replays them a few
// seconds behind, so cursors glide. One small doc per visitor, named from the same
// daily anonymous ID as Visitors; no IP address is kept.
// It runs on the free database allowance, so it has a daily budget: past it,
// presence quietly switches off until tomorrow.
import { db } from "./db.js";
import { BOTS, cleanPath, dayOf, readPlace, visitorId } from "./visits.js";
import { sha256 } from "./crypto.js";

export const FRESH_MS = 9e3;          // a batch older than this is gone
export const MAX_PTS = 30;            // samples in one batch
export const BUDGET = 6000;           // calls a day, all visitors together
const CHUNK = 20;                     // counted in chunks of 20, to keep the counting itself cheap
export const FAST = 3000, SLOW = 12000;

// per instance: what's been counted towards today's budget, and who called last
let counted = { day: "", n: 0, pending: 0, off: false };
const lastCall = new Map();
export function _reset() { counted = { day: "", n: 0, pending: 0, off: false }; lastCall.clear(); }

async function spend(now) {
  const day = dayOf(now);
  if (counted.day !== day) counted = { day, n: 0, pending: 0, off: false };
  if (counted.off) return false;
  if (++counted.pending >= CHUNK) {
    const by = counted.pending; counted.pending = 0;
    counted.n = await db().incr("limits", "presence-" + day, "count", by, { resetAt: now + 2 * 864e5 });
  }
  if (counted.n >= BUDGET) counted.off = true;
  return !counted.off;
}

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
  if (!(await spend(now))) return { off: true };

  const pts = cleanPts(p.pts);
  if (pts.length) {
    const place = readPlace(h);
    const who = ctx.session ? "charles" : String(place.city || "").toLowerCase().slice(0, 24) || "someone";
    await db().set("presence", me, { page, pts, s: int(p.s, 0, 12000) || 0, t: now, who, me: !!ctx.session });
  }
  const rows = await db().list("presence", { where: ["t", ">=", now - FRESH_MS], limit: 30 });
  const others = rows.filter((r) => r.page === page && r.id !== me).slice(0, 8)
    .map((r) => ({ k: sha256("tag:" + r.id).slice(0, 6), b: r.t, who: r.who, me: !!r.me, age: Math.max(0, now - r.t), s: r.s || 0, pts: r.pts }));
  return { others, wait: others.length || pts.length ? FAST : SLOW };
}

// The daily job: forget presence docs from earlier in the day
export async function cleanup(now) {
  const old = await db().list("presence", { where: ["t", "<", now - 3600e3], limit: 400 });
  await Promise.all(old.map((x) => db().del("presence", x.id)));
  return old.length;
}
