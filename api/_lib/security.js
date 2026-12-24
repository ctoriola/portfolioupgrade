// Sign-in safety: a record of sign-ins (with an email for each new one), a
// daily ceiling on wrong codes (with an alert), and "sign out other devices",
// which ends every session issued before a moment.
import { config, HttpError } from "./config.js";
import { db } from "./db.js";
import { token } from "./crypto.js";
import { sendEmail } from "./email.js";
import { readDevice, readPlace, dayOf } from "./visits.js";

export const WRONG_ALERT = 5, WRONG_LOCK = 15;
const lagosTime = (t) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(t));

// ---------------------------------------------------------------- ending sessions
let cached = { at: 0, notBefore: 0 };
export async function notBefore(now = Date.now()) {
  if (now - cached.at < 20e3) return cached.notBefore;
  const s = await db().get("settings", "security");
  cached = { at: now, notBefore: (s && s.notBefore) || 0 };
  return cached.notBefore;
}
export async function revoked(session, now) { return (session.issued || 0) < (await notBefore(now)); }
export async function endOtherSessions(now) {
  await db().merge("settings", "security", { notBefore: now });
  cached = { at: now, notBefore: now };
}
export function forgetCache() { cached = { at: 0, notBefore: 0 }; }

// ---------------------------------------------------------------- wrong codes
const failId = (now) => "wrong-" + dayOf(now);
export async function lockedToday(now) {
  const d = await db().get("authFails", failId(now));
  return !!d && d.count >= WRONG_LOCK;
}
export async function wrongCode(now) {
  const n = await db().incr("authFails", failId(now), "count", 1, { day: dayOf(now) });
  if (n === WRONG_ALERT || n === WRONG_LOCK) {
    await sendEmail({
      to: config.adminEmail,
      subject: n === WRONG_LOCK ? "Backstage sign-in is locked for today" : "Wrong Backstage codes were entered today",
      text: (n === WRONG_LOCK
        ? WRONG_LOCK + " wrong sign-in codes were entered today, so Backstage sign-in is locked until midnight (Abuja time). If that wasn't you, someone is guessing codes; nothing has been opened, and you're already signed in on any device that was signed in before."
        : WRONG_ALERT + " wrong sign-in codes were entered in Backstage today. If that was you, no problem. If not, someone may be guessing codes: they're refused, and after " + WRONG_LOCK + " wrong codes sign-in locks until midnight (Abuja time).")
        + "\n\nOnly this address ever receives codes.",
    }).catch((e) => console.error("[security] alert", e));
  }
  return n;
}

// ---------------------------------------------------------------- sign-ins
export async function recordSignin(ctx) {
  const h = ctx.headers || {};
  const dev = readDevice(String(h["user-agent"] || ""));
  const place = readPlace(h);
  const row = { at: ctx.now, model: dev.model, browser: dev.browser, os: dev.os, city: place.city, country: place.country };
  await db().set("signins", ctx.now + "-" + token(4), row);
  let where = "";
  try { where = place.country ? (place.city ? place.city + ", " : "") + (new Intl.DisplayNames(["en"], { type: "region" }).of(place.country) || place.country) : ""; } catch { where = place.city || place.country; }
  await sendEmail({
    to: config.adminEmail,
    subject: "New sign-in to Backstage",
    text: "You signed in to Backstage:\n\n" + dev.model + " · " + dev.browser + (where ? "\n" + where : "") + "\n" + lagosTime(ctx.now) + " (Abuja time)\n\n"
      + "If that wasn't you, open Backstage, click the padlock at the top and choose \"Sign out other devices\". The code was sent only to this address, so also check who can read your email.",
  }).catch((e) => console.error("[security] sign-in email", e));
}
export async function signins(limit = 10) {
  return (await db().list("signins", { orderBy: "at", desc: true, limit })).map(({ id, ...r }) => r);
}

// ---------------------------------------------------------------- the database's own rules
// Firestore must refuse anyone who isn't the server. Ask it, without credentials.
export async function rulesHold() {
  if (config.dbDriver === "memory") return true;
  if (!config.firebase.projectId) throw new HttpError(500, "No Firebase project set.");
  const url = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(config.firebase.projectId) + "/databases/(default)/documents/messages?pageSize=1";
  const res = await fetch(url);
  return res.status === 403 || res.status === 401;
}
