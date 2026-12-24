// Kind words: testimonials from clients.
// Charles makes a private invite link per client (only its hash is stored;
// each works once and expires after 30 days). The client writes their words
// at /kind-words. Submissions wait privately in Firestore until Charles
// approves one; then it's written into data/testimonials.json and the
// testimonials slot in index.html, in one commit.
import { HttpError } from "./config.js";
import { db } from "./db.js";
import { publish } from "./github.js";
import { replaceBlock } from "./markers.js";
import { renderTestimonials, renderFeatured, FEATURED_MAX } from "./render.js";
import { imageInfo } from "./images.js";
import { sha256, token } from "./crypto.js";

export const INVITE_DAYS = 30, BIN_DAYS = 30;
export const QUOTE_MAX = 600, FIELD_MAX = 80, PHOTO_BYTES = 60 * 1024;
export const MIN_FILL_MS = 3000;

export const inviteId = (t) => sha256("invite:" + String(t)).slice(0, 40);
const one = (v, max = FIELD_MAX) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
const quoteText = (v) => String(v == null ? "" : v).replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

// The words themselves, checked the same way for clients and for Charles
export function cleanWords(p) {
  const quote = quoteText(p.quote);
  if (quote.length < 12) throw new HttpError(400, "Write a sentence or two first.");
  if (quote.length > QUOTE_MAX) throw new HttpError(400, "Keep it under " + QUOTE_MAX + " characters. Short reads best.");
  const name = one(p.name), role = one(p.role), company = one(p.company);
  if (!name) throw new HttpError(400, "Add your name. You can choose not to show it.");
  return { quote, name, role, company, showName: p.showName !== false };
}

export function cleanPhoto(photo) {
  if (!photo) return null;
  const buf = Buffer.from(String(photo.base64 || ""), "base64");
  if (buf.length > PHOTO_BYTES) throw new HttpError(400, "That photo is too big. Try another one.");
  const info = imageInfo(buf);
  if (!info || info.width < 32 || info.height < 32 || info.width > 400 || info.height > 400) throw new HttpError(400, "That photo didn't work. Try another one, or leave it out.");
  return { base64: buf.toString("base64"), ext: info.ext, width: info.width, height: info.height };
}

// ---------------------------------------------------------------- invites
function inviteState(inv, now) {
  if (!inv || inv.revokedAt) return "gone";
  if (inv.usedAt) return "used";
  if (inv.expiresAt < now) return "expired";
  return "open";
}
export function checkInvite(inv, now) {
  const s = inviteState(inv, now);
  if (s === "used") throw new HttpError(410, "This link has already been used. Thank you! If you'd like to change what you wrote, just message Charles.");
  if (s === "expired") throw new HttpError(410, "This link has expired. Ask Charles for a fresh one.");
  if (s === "gone") throw new HttpError(404, "This link doesn't work. Check you copied all of it, or ask Charles for a new one.");
  return inv;
}

export async function createInvite({ name, company }, now) {
  const n = one(name), c = one(company);
  if (!n) throw new HttpError(400, "Add the client's name, so the page can greet them.");
  const t = token(24);
  const inv = { name: n, company: c, createdAt: now, expiresAt: now + INVITE_DAYS * 864e5, usedAt: null, revokedAt: null, submissionId: null };
  await db().set("invites", inviteId(t), inv);
  return { token: t, id: inviteId(t), ...inv };
}

export async function invites(now) {
  const rows = await db().list("invites", { limit: 300 });
  const cutoff = now - 90 * 864e5;
  await Promise.all(rows.filter((r) => r.createdAt < cutoff).map((r) => db().del("invites", r.id)));
  return rows.filter((r) => r.createdAt >= cutoff && !r.revokedAt).sort((a, b) => b.createdAt - a.createdAt)
    .map((r) => ({ id: r.id, name: r.name, company: r.company, createdAt: r.createdAt, expiresAt: r.expiresAt, usedAt: r.usedAt, state: inviteState(r, now) }));
}

// Mark the invite used, atomically: two submissions with one link can't both get through
export async function useInvite(id, submissionId, now) {
  return db().update("invites", id, (inv) => {
    if (inviteState(inv, now) !== "open") return { data: inv, value: inv };
    return { data: { ...inv, usedAt: now, submissionId }, value: null };
  });
}

// ---------------------------------------------------------------- submissions
const pubWords = (w) => ({
  id: w.id, source: w.source, status: w.status, createdAt: w.createdAt, approvedAt: w.approvedAt || null, deletedAt: w.deletedAt || null,
  quote: w.quote, name: w.name, role: w.role, company: w.company, showName: w.showName !== false,
  edited: !!w.original && (w.original.quote !== w.quote || w.original.name !== w.name || w.original.role !== w.role || w.original.company !== w.company),
  original: w.original || null, invitedAs: w.invitedAs || null, featured: !!w.featured && w.status === "live",
  photo: w.photoSrc ? { src: w.photoSrc, width: w.photo && w.photo.width, height: w.photo && w.photo.height } : w.photo ? { data: "data:image/" + w.photo.ext + ";base64," + w.photo.base64, width: w.photo.width, height: w.photo.height } : null,
});

export async function all(now) {
  const rows = await db().list("submissions", { limit: 300 });
  const cutoff = now - BIN_DAYS * 864e5;
  await Promise.all(rows.filter((r) => r.deletedAt && r.deletedAt < cutoff).map((r) => db().del("submissions", r.id)));
  return rows.filter((r) => !r.deletedAt || r.deletedAt >= cutoff).sort((a, b) => b.createdAt - a.createdAt).map(pubWords);
}

export async function saveSubmission(words, extra, now) {
  const id = now.toString(36) + token(6).replace(/[^a-zA-Z0-9]/g, "x");
  const doc = { ...words, ...extra, original: { quote: words.quote, name: words.name, role: words.role, company: words.company }, status: "pending", createdAt: now, deletedAt: null, approvedAt: null };
  await db().set("submissions", id, doc);
  return { id, ...doc };
}

async function getWords(id) {
  const w = await db().get("submissions", String(id || ""));
  if (!w) throw new HttpError(404, "Those kind words aren't there any more.");
  return { id: String(id), ...w };
}

// ---------------------------------------------------------------- publishing
// What goes on the site: no private details beyond what the client agreed to show
export function entryFor(w, photoSrc) {
  return {
    id: w.id, quote: w.quote, name: w.showName === false ? "" : w.name, role: w.role, company: w.company,
    photo: photoSrc && w.showName !== false ? { src: photoSrc, width: w.photo.width, height: w.photo.height } : null,
  };
}

// change(list) returns the new list; worked out on top of the latest commit
async function publishList(change, message, extra = []) {
  return publish(["data/testimonials.json", "index.html"], (cur) => {
    const next = change(JSON.parse(cur["data/testimonials.json"]));
    return {
      "data/testimonials.json": JSON.stringify(next, null, 2) + "\n",
      "index.html": replaceBlock(replaceBlock(cur["index.html"], "testimonials", renderTestimonials(next)), "featured", renderFeatured(next)),
    };
  }, message, { extra });
}

const who = (w) => w.name + (w.company ? " (" + w.company + ")" : "");

async function record(kind, summary, out, now) {
  if (out.unchanged) return;
  await db().set("publishes", now + "-" + token(4), { at: now, kind: "kind", summary, sha: out.sha, url: out.url, by: "Backstage" });
}

export async function approve(id, now) {
  const w = await getWords(id);
  if (w.deletedAt) throw new HttpError(400, "Take it out of the bin first.");
  let src = w.photoSrc || null, extra = [];
  if (!src && w.photo && w.showName !== false) {
    src = "/assets/img/kind-words/" + w.id.toLowerCase().replace(/[^a-z0-9]/g, "") + "-" + token(3).toLowerCase().replace(/[^a-z0-9]/g, "x") + "." + w.photo.ext;
    extra = [{ path: src.slice(1), base64: w.photo.base64 }];
  }
  const entry = entryFor(w, src);
  const out = await publishList((list) => [entry].concat(list.filter((x) => x.id !== w.id)),
    "Backstage: kind words from " + who(w) + " are on the site", extra);
  await db().merge("submissions", w.id, { status: "live", approvedAt: now, photoSrc: src });
  await record("approve", "Kind words from " + who(w) + " went live", out, now);
  return { ...out, entry, words: pubWords({ ...w, status: "live", approvedAt: now, photoSrc: src }) };
}

// Edit the wording. The original is kept; a live one is republished in place.
export async function edit(id, p, now) {
  const w = await getWords(id);
  const words = cleanWords(p);
  const next = { ...w, ...words };
  await db().merge("submissions", w.id, words);
  if (w.status !== "live") return { unchanged: true, words: pubWords(next) };
  const entry = entryFor(next, w.photoSrc);
  const out = await publishList((list) => list.some((x) => x.id === w.id) ? list.map((x) => (x.id === w.id ? { ...entry, ...(x.featured ? { featured: true } : {}) } : x)) : [entry].concat(list),
    "Backstage: edited kind words from " + who(next));
  await record("edit", "Edited kind words from " + who(next), out, now);
  return { ...out, entry, words: pubWords(next) };
}

// Off the site (if it's there); kept privately as Hidden
export async function hide(id, now, { bin = false } = {}) {
  const w = await getWords(id);
  let out = { unchanged: true };
  if (w.status === "live") {
    out = await publishList((list) => list.filter((x) => x.id !== w.id), "Backstage: took kind words from " + who(w) + " off the site");
    await record("hide", "Took kind words from " + who(w) + " off the site", out, now);
  }
  const fields = { status: w.status === "pending" && !bin ? "hidden" : w.status === "live" ? "hidden" : w.status, featured: false };
  if (bin) fields.deletedAt = now;
  await db().merge("submissions", w.id, fields);
  return { ...out, words: pubWords({ ...w, ...fields }) };
}

// Featured: floats behind Charles in the hero (4 at most)
export async function feature(id, on, now) {
  const w = await getWords(id);
  if (w.status !== "live") throw new HttpError(400, "Make it live first, then feature it.");
  let full = false;
  const out = await publishList((list) => {
    const count = list.filter((x) => x.featured && x.id !== w.id).length;
    if (on && count >= FEATURED_MAX) { full = true; return list; }
    return list.map((x) => (x.id === w.id ? (on ? { ...x, featured: true } : (({ featured, ...rest }) => rest)(x)) : x));
  }, on ? "Backstage: featured kind words from " + who(w) + " on the home page" : "Backstage: kind words from " + who(w) + " are no longer featured");
  if (full) throw new HttpError(400, "Four is the most that fit around you. Unfeature one first.");
  await db().merge("submissions", w.id, { featured: !!on });
  await record("feature", (on ? "Featured" : "Unfeatured") + " kind words from " + who(w), out, now);
  return { ...out, words: pubWords({ ...w, featured: !!on }) };
}

export async function restore(id) {
  const w = await getWords(id);
  await db().merge("submissions", w.id, { deletedAt: null, status: "hidden" });
  return { words: pubWords({ ...w, deletedAt: null, status: "hidden" }) };
}
