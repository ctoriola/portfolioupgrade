// The weekly email: every Monday (Abuja time) the daily job sends Charles a
// short plain-text summary of the week before, Monday to Sunday: visits and
// where they came from, what people did, and what's waiting in Backstage.
// On by default; Backstage's Visitors app can turn it off or send one now.
import { config } from "./config.js";
import { db } from "./db.js";
import { sendEmail } from "./email.js";
import { dayOf, dayRollup, merge, GOALS } from "./visits.js";

const DAY = 864e5;
const SAY = { message: "Sent a message", brief: "Built a project brief", email: "Clicked your email", project: "Opened a live project",
  code: "Opened the code", social: "Opened a social profile", guestbook: "Drew on the doodle wall" };
const abujaDate = (day, o) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(new Date(day + "T12:00:00Z"));
const weekday = (now) => new Date(now + 3600e3).getUTCDay();   // 1 = Monday, in Abuja

// the seven Abuja days of the last full week (Monday to Sunday) before `now`
export function lastWeek(now) {
  const back = (weekday(now) + 6) % 7;                      // days since this Monday
  const monday = now - (back + 7) * DAY;
  return Array.from({ length: 7 }, (_, k) => dayOf(monday + k * DAY));
}

const n = (x) => Number(x || 0).toLocaleString("en-GB");
const plural = (x, one, many) => n(x) + " " + (x === 1 ? one : many || one + "s");
function mins(s) {
  if (!s) return "0s";
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return m ? m + "m " + String(r).padStart(2, "0") + "s" : r + "s";
}
function change(now, before) {
  if (!before) return "";
  const d = Math.round(((now - before) / before) * 100);
  return d === 0 ? ", the same as the week before" : ", " + (d > 0 ? "up " : "down ") + Math.abs(d) + "% on the week before";
}
const topList = (m, k = 5) => Object.entries(m || {}).sort((a, b) => b[1] - a[1]).slice(0, k);

export async function build(now) {
  const days = lastWeek(now), prevDays = days.map((d) => dayOf(Date.parse(d + "T12:00:00Z") - 7 * DAY));
  const [per, prev, messages, guests, kind] = await Promise.all([
    Promise.all(days.map((d) => dayRollup(d, now))),
    Promise.all(prevDays.map((d) => dayRollup(d, now))),
    db().list("messages", { limit: 500 }),
    db().list("guestbook", { where: ["status", "==", "pending"], limit: 200 }),
    db().list("submissions", { limit: 300 }),
  ]);
  const w = merge(per), p = merge(prev);
  const from = Date.parse(days[0] + "T00:00:00Z") - 3600e3, to = from + 7 * DAY;
  const fresh = messages.filter((m) => !m.spam && !m.deletedAt && m.createdAt >= from && m.createdAt < to);
  const unread = messages.filter((m) => !m.read && !m.deletedAt && !m.spam && !m.archived).length;
  const waitingKind = kind.filter((s) => s.status === "pending" && !s.deletedAt).length;
  const busiest = per.reduce((a, r) => (r.visits > (a ? a.visits : -1) ? r : a), null);

  const range = abujaDate(days[0], { day: "numeric", month: "short" }) + " to " + abujaDate(days[6], { day: "numeric", month: "short", year: "numeric" });
  const L = [];
  L.push("Your week on " + host() + ", " + range + " (Abuja time).", "");
  if (!w.visits) {
    L.push("No visits this week.");
  } else {
    L.push("Visits: " + n(w.visits) + " from " + plural(w.visitors, "person", "people") + change(w.visits, p.visits) + ".");
    L.push("Pages viewed: " + n(w.views) + ". Average visit: " + mins(w.dur / w.visits) + ".");
    if (busiest && busiest.visits) L.push("Busiest day: " + abujaDate(busiest.day, { weekday: "long", day: "numeric", month: "short" }) + ", with " + plural(busiest.visits, "visit") + ".");
    L.push("");
    const goals = GOALS.filter((g) => w.goals[g]).map((g) => "  " + SAY[g] + ": " + n(w.goals[g]));
    L.push(w.converted ? plural(w.converted, "visit") + " did something (" + Math.round((w.converted / w.visits) * 1000) / 10 + "%):" : "Nobody sent a message or opened a project this week.");
    goals.forEach((x) => L.push(x));
    const TOPICS = ["build", "rebrand", "film", "other"];   // a message's or brief's topic, not a link
    const opened = topList(Object.fromEntries(Object.entries(w.opened || {}).filter(([k]) => !TOPICS.includes(k))), 5);
    if (opened.length) { L.push("", "What they opened:"); opened.forEach(([k, v]) => L.push("  " + k + ": " + n(v))); }
    L.push("", "Top pages:"); topList(w.pages).forEach(([k, v]) => L.push("  " + k + ": " + n(v)));
    L.push("", "Where they came from:"); topList(w.sources).forEach(([k, v]) => L.push("  " + k + ": " + n(v)));
    const cities = topList(w.cities, 5);
    if (cities.length) { L.push("", "Cities:"); cities.forEach(([k, v]) => L.push("  " + k + ": " + n(v))); }
  }
  L.push("", "Waiting in Backstage:");
  L.push("  Messages this week: " + n(fresh.length) + (unread ? " (" + n(unread) + " unread in the Mailbox)" : ""));
  L.push("  Doodles waiting to go up: " + n(guests.length));
  L.push("  Kind words waiting: " + n(waitingKind));
  L.push("", "Backstage: " + (config.origins[0] || "https://" + host()) + "/backstage", "", "---",
    "You get this every Monday. To stop it, open Visitors in Backstage and turn off the weekly email.");
  const subject = "Your week: " + plural(w.visits, "visit") + (fresh.length ? ", " + plural(fresh.length, "message") : "") + (guests.length ? ", " + plural(guests.length, "doodle") + " waiting" : "");
  return { subject, text: L.join("\n"), week: days[0], days };
}
function host() {
  try { return new URL(config.origins[0]).host.replace(/^www\./, ""); } catch { return "charlestoriola.com"; }
}

export async function settings() {
  const s = (await db().get("settings", "digest")) || {};
  return { on: s.off !== true, last: s.last || null };
}
export async function setOn(on) {
  await db().merge("settings", "digest", { off: !on });
  return settings();
}

// called by the daily job: on Mondays, once per week
export async function maybeSend(now) {
  if (weekday(now) !== 1) return { sent: false, why: "not Monday" };
  const s = await settings();
  if (!s.on) return { sent: false, why: "off" };
  const d = await build(now);
  const key = "week-" + d.week;
  if (await db().get("digests", key)) return { sent: false, why: "already sent" };
  await db().set("digests", key, { at: now, subject: d.subject });   // claimed first: a retried job never sends twice
  await sendEmail({ to: config.adminEmail, subject: d.subject, text: d.text });
  await db().merge("settings", "digest", { last: now });
  return { sent: true, week: d.week };
}

// Backstage: "send me one now"
export async function sendNow(now) {
  const d = await build(now);
  await sendEmail({ to: config.adminEmail, subject: d.subject, text: d.text });
  return { ok: true, subject: d.subject };
}
