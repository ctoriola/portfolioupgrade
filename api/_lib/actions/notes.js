// Sticky notes on the Backstage desktop. Private: stored in Firestore, never published.
// Deleting moves a note to the bin; the bin forgets notes after 30 days.
import { HttpError } from "../config.js";
import { db } from "../db.js";
import { token } from "../crypto.js";

const COLORS = ["yellow", "pink", "blue", "green"];
const MAX_NOTES = 40;
const MAX_TEXT = 2000;
const BIN_DAYS = 30;

const clamp01 = (n) => Math.min(1, Math.max(0, Number.isFinite(+n) ? +n : 0.5));
const pub = (n) => ({ id: n.id, text: n.text, color: n.color, x: n.x, y: n.y, updatedAt: n.updatedAt, deletedAt: n.deletedAt || null });

async function all() { return db().list("notes", { limit: 300 }); }

export async function list() {
  const rows = await all();
  return { notes: rows.filter((n) => !n.deletedAt).sort((a, b) => a.createdAt - b.createdAt).map(pub) };
}

export async function save(p, ctx) {
  const text = String(p.text ?? "").slice(0, MAX_TEXT);
  const color = COLORS.includes(p.color) ? p.color : "yellow";
  const fields = { text, color, x: clamp01(p.x), y: clamp01(p.y), updatedAt: ctx.now };
  if (p.id) {
    const id = String(p.id);
    const cur = await db().get("notes", id);
    if (!cur || cur.deletedAt) throw new HttpError(404, "That note isn't there any more.");
    await db().merge("notes", id, fields);
    return { note: pub({ ...cur, ...fields, id }) };
  }
  const active = (await all()).filter((n) => !n.deletedAt).length;
  if (active >= MAX_NOTES) throw new HttpError(400, "That's " + MAX_NOTES + " notes. Bin a few first.");
  const id = token(9);
  const note = { ...fields, createdAt: ctx.now, deletedAt: null };
  await db().set("notes", id, note);
  return { note: pub({ ...note, id }) };
}

export async function remove(p, ctx) {
  const id = String(p.id || "");
  const cur = await db().get("notes", id);
  if (!cur) throw new HttpError(404, "That note isn't there any more.");
  await db().merge("notes", id, { deletedAt: ctx.now });
  return { ok: true };
}

export async function restore(p) {
  const id = String(p.id || "");
  const cur = await db().get("notes", id);
  if (!cur || !cur.deletedAt) throw new HttpError(404, "That note isn't in the bin.");
  await db().merge("notes", id, { deletedAt: null });
  return { note: pub({ ...cur, deletedAt: null, id }) };
}

// The bin, oldest notes past 30 days forgotten on the way
export async function bin(_p, ctx) {
  const rows = (await all()).filter((n) => n.deletedAt);
  const cutoff = ctx.now - BIN_DAYS * 864e5;
  const old = rows.filter((n) => n.deletedAt < cutoff);
  await Promise.all(old.map((n) => db().del("notes", n.id)));
  return { notes: rows.filter((n) => n.deletedAt >= cutoff).sort((a, b) => b.deletedAt - a.deletedAt).map(pub) };
}

export async function emptyBin() {
  const rows = (await all()).filter((n) => n.deletedAt);
  await Promise.all(rows.map((n) => db().del("notes", n.id)));
  return { removed: rows.length };
}
