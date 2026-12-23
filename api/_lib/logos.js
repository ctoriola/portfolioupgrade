// The logo wall: the client logos in the home page's row.
// data/clients.json holds the list; index.html holds the rendered row between
// <!-- data:clients --> markers; images live in assets/img/clients/.
// Taken-down logos keep their file and wait in the Bin (Firestore) for 30 days.
import { HttpError } from "./config.js";
import { db } from "./db.js";
import { publish, readFile } from "./github.js";
import { replaceBlock } from "./markers.js";
import { renderClients } from "./render.js";
import { imageInfo } from "./images.js";
import { sha256, token } from "./crypto.js";

export const MAX_LOGOS = 24, MAX_UPLOADS = 6, MAX_BYTES = 400 * 1024, BIN_DAYS = 30;
export const H_MIN = 20, H_MAX = 80;
const SRC = /^\/assets\/img\/clients\/[a-z0-9][a-z0-9-]{0,70}\.(webp|png)$/;

export const slug = (name) => String(name).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "logo";
const binId = (src) => sha256("logo:" + src).slice(0, 32);
const clean = (n) => String(n || "").replace(/\s+/g, " ").trim();

export async function current() { return JSON.parse(await readFile("data/clients.json")); }

export async function bin(now = Date.now()) {
  const rows = await db().list("logoBin", { limit: 200 });
  const cutoff = now - BIN_DAYS * 864e5;
  await Promise.all(rows.filter((r) => r.removedAt < cutoff).map((r) => db().del("logoBin", r.id)));
  return rows.filter((r) => r.removedAt >= cutoff).sort((a, b) => b.removedAt - a.removedAt)
    .map((r) => ({ id: r.id, name: r.entry.name, src: r.entry.src, width: r.entry.width, height: r.entry.height, h: r.entry.h, removedAt: r.removedAt }));
}

// items: [{ name, h, src }] for logos already in the repo, or [{ name, h, upload: { base64 } }] for new ones
export function check(items, known) {
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, "Keep at least one logo on the wall.");
  if (items.length > MAX_LOGOS) throw new HttpError(400, "That's more than " + MAX_LOGOS + " logos.");
  const uploads = items.filter((i) => i && i.upload);
  if (uploads.length > MAX_UPLOADS) throw new HttpError(400, "Add up to " + MAX_UPLOADS + " new logos at a time.");
  const seen = new Set(), list = [], extra = [];
  for (const item of items) {
    const name = clean(item && item.name);
    if (!name) throw new HttpError(400, "Every logo needs a name (it's read out to people using screen readers).");
    if (name.length > 60) throw new HttpError(400, "Keep logo names under 60 characters.");
    const h = Math.round(Number(item.h));
    if (!(h >= H_MIN && h <= H_MAX)) throw new HttpError(400, "Logo sizes go from " + H_MIN + " to " + H_MAX + ".");
    if (item.upload) {
      const buf = Buffer.from(String(item.upload.base64 || ""), "base64");
      if (buf.length > MAX_BYTES) throw new HttpError(400, name + " is too big even after shrinking. Try a simpler file.");
      const info = imageInfo(buf);
      if (!info || (info.type !== "png" && info.type !== "webp")) throw new HttpError(400, name + " isn't an image Backstage can use.");
      if (info.width > 1600 || info.height > 600 || info.width < 8 || info.height < 8) throw new HttpError(400, name + " came out an odd size. Try another file.");
      const src = "/assets/img/clients/" + slug(name) + "-" + token(4).toLowerCase().replace(/[^a-z0-9]/g, "x") + "." + info.ext;
      extra.push({ path: src.slice(1), base64: buf.toString("base64") });
      list.push({ name, src, width: info.width, height: info.height, h });
      seen.add(src);
      continue;
    }
    const src = String(item.src || "");
    const k = known.get(src);
    if (!SRC.test(src) || !k) throw new HttpError(400, "One of those logos isn't one Backstage knows. Reload and try again.");
    if (seen.has(src)) throw new HttpError(400, name + " is on the wall twice.");
    seen.add(src);
    list.push({ name, src, width: k.width, height: k.height, h });
  }
  return { list, extra };
}

function summarise(before, after) {
  const b = new Map(before.map((c) => [c.src, c])), a = new Set(after.map((c) => c.src));
  const added = after.filter((c) => !b.has(c.src)).map((c) => c.name);
  const removed = before.filter((c) => !a.has(c.src)).map((c) => c.name);
  const kept = after.filter((c) => b.has(c.src));
  const order = kept.map((c) => c.src).join() !== before.filter((c) => a.has(c.src)).map((c) => c.src).join();
  const tweaked = kept.some((c) => b.get(c.src).h !== c.h || b.get(c.src).name !== c.name);
  const parts = [];
  if (added.length) parts.push("added " + added.join(", "));
  if (removed.length) parts.push("took down " + removed.join(", "));
  if (order) parts.push("new order");
  if (tweaked) parts.push("resized or renamed");
  return parts.join("; ");
}

export async function publishLogos(items, { now = Date.now() } = {}) {
  const [before, binned] = await Promise.all([current(), bin(now)]);
  const known = new Map(before.map((c) => [c.src, c]));
  binned.forEach((r) => { if (!known.has(r.src)) known.set(r.src, r); });
  const { list, extra } = check(items, known);
  const summary = summarise(before, list);
  if (!summary) return { unchanged: true, clients: before };
  const out = await publish(["data/clients.json", "index.html"], (cur) => ({
    "data/clients.json": JSON.stringify(list, null, 2) + "\n",
    "index.html": replaceBlock(cur["index.html"], "clients", renderClients(list)),
  }), "Backstage: logo wall (" + summary + ")", { extra });
  // the bin: taken-down logos go in, put-back ones come out
  const onWall = new Set(list.map((c) => c.src));
  await Promise.all(before.filter((c) => !onWall.has(c.src)).map((c) => db().set("logoBin", binId(c.src), { entry: c, removedAt: now })));
  await Promise.all(binned.filter((r) => onWall.has(r.src)).map((r) => db().del("logoBin", r.id)));
  await db().set("publishes", now + "-" + token(4), { at: now, kind: "logos", summary: summary.charAt(0).toUpperCase() + summary.slice(1), sha: out.sha, url: out.url, by: "Backstage" });
  return { unchanged: false, clients: list, sha: out.sha, url: out.url, summary };
}

export async function history(limit = 5) {
  const rows = await db().list("publishes", { orderBy: "at", desc: true, limit: 40 });
  return rows.filter((r) => r.kind === "logos").slice(0, limit).map((r) => ({ at: r.at, summary: r.summary, url: r.url }));
}
