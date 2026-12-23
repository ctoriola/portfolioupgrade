// The status light: what the site says about Charles's availability.
// Lives in data/status.json and is written into about.html, index.html and
// llms.txt. Every change is one commit; Booked and On a break flip back to Open by itself
// the day after its date (Abuja time), via the daily job in api/cron.js.
import { HttpError } from "./config.js";
import { db } from "./db.js";
import { publish, readFile } from "./github.js";
import { replaceBlock } from "./markers.js";
import { renderStatusAbout, renderStatusHome, renderAvailability, statusLabel } from "./render.js";
import { token } from "./crypto.js";

export const STATES = ["open", "booked", "heads-down", "break"];
const DATED = ["booked", "break"];
export const NOTE_MAX = 90;
const FILES = ["data/status.json", "about.html", "index.html", "llms.txt"];

// Today's date in Abuja, as YYYY-MM-DD
export function abujaToday(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
}
const addDays = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

export function clean(input, now = Date.now()) {
  const state = String(input.state || "");
  if (!STATES.includes(state)) throw new HttpError(400, "Pick Open, Booked, Heads down or On a break.");
  const note = String(input.note || "").replace(/\s+/g, " ").trim();
  if (note.length > NOTE_MAX) throw new HttpError(400, "Keep the note to " + NOTE_MAX + " characters.");
  let until = null;
  if (DATED.includes(state)) {
    until = String(input.until || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || isNaN(Date.parse(until + "T12:00:00Z")) || addDays(until, 0) !== until)
      throw new HttpError(400, state === "break" ? "Pick the last day of your break." : "Pick the date you're booked until.");
    const today = abujaToday(now);
    if (until < today) throw new HttpError(400, "That date has already passed.");
    if (until > addDays(today, 730)) throw new HttpError(400, "Pick a date within the next two years.");
  }
  return { state, until, note };
}

// The new text of each file for status s
export function rewrite(current, s) {
  return {
    "data/status.json": JSON.stringify({ state: s.state, until: s.until, note: s.note }, null, 2) + "\n",
    "about.html": replaceBlock(current["about.html"], "status-about", renderStatusAbout(s)),
    "index.html": replaceBlock(current["index.html"], "status-home", renderStatusHome(s)),
    "llms.txt": current["llms.txt"].replace(/^Availability: .*$/m, renderAvailability(s)),
  };
}

export const same = (a, b) => a.state === b.state && (a.until || null) === (b.until || null) && (a.note || "") === (b.note || "");

async function record(entry, now) {
  await db().set("publishes", now + "-" + token(4), { at: now, ...entry });
}

export async function publishStatus(s, { now = Date.now(), by = "Backstage" } = {}) {
  const message = "Backstage: status is now " + statusLabel(s) + (s.note ? " (" + s.note + ")" : "") + (by === "Backstage" ? "" : "\n\n" + by);
  const out = await publish(FILES, (cur) => rewrite(cur, s), message);
  if (!out.unchanged) await record({ kind: "status", summary: statusLabel(s) + (s.note ? " · " + s.note : ""), sha: out.sha, url: out.url, by, status: s }, now);
  return out;
}

export async function currentStatus() {
  return JSON.parse(await readFile("data/status.json"));
}

export async function history(limit = 6) {
  const rows = await db().list("publishes", { orderBy: "at", desc: true, limit: 30 });
  return rows.filter((r) => r.kind === "status").slice(0, limit).map((r) => ({ at: r.at, summary: r.summary, url: r.url, by: r.by }));
}

// Called daily: once a booking's or a break's date has passed, go back to Open
export async function revertIfDue(now = Date.now()) {
  const cur = await currentStatus();
  const today = abujaToday(now);
  if (!DATED.includes(cur.state) || !cur.until || cur.until >= today) return { changed: false, status: cur };
  const next = { state: "open", until: null, note: "" };
  const out = await publishStatus(next, { now, by: "Back to Open automatically: the " + (cur.state === "break" ? "break" : "booking") + " ended " + cur.until + "." });
  return { changed: !out.unchanged, status: next, sha: out.sha };
}
