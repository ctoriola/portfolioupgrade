// Backstage's one server function. POST /api/rpc with { action, payload }.
// Every action runs here so the site stays far under Vercel's function limit.
import { config, HttpError } from "./_lib/config.js";
import { readJson, send, clientIp, originOf, DEFAULT_LIMIT } from "./_lib/http.js";
import { readSession, clearCookie } from "./_lib/session.js";
import { revoked } from "./_lib/security.js";
import * as security from "./_lib/actions/security.js";
import * as auth from "./_lib/actions/auth.js";
import { health } from "./_lib/actions/health.js";
import * as notes from "./_lib/actions/notes.js";
import * as desk from "./_lib/actions/desk.js";
import * as status from "./_lib/actions/status.js";
import * as logos from "./_lib/actions/logos.js";
import * as kind from "./_lib/actions/kind.js";
import * as launchpad from "./_lib/actions/launchpad.js";
import * as mail from "./_lib/actions/mail.js";
import * as visits from "./_lib/actions/visits.js";
import * as guestbook from "./_lib/actions/guestbook.js";
import * as vision from "./_lib/actions/vision.js";
import * as presence from "./_lib/presence.js";

// public: anyone may call; admin: needs a valid session
const ACTIONS = {
  "auth.sendCode": { run: auth.sendCode, access: "public" },
  "auth.verifyCode": { run: auth.verifyCode, access: "public" },
  "auth.me": { run: auth.me, access: "public" },
  "auth.signOut": { run: auth.signOut, access: "public" },
  health: { run: health, access: "public" },
  "desk.summary": { run: desk.summary, access: "admin" },
  "notes.list": { run: notes.list, access: "admin" },
  "notes.save": { run: notes.save, access: "admin" },
  "notes.remove": { run: notes.remove, access: "admin" },
  "notes.restore": { run: notes.restore, access: "admin" },
  "notes.bin": { run: notes.bin, access: "admin" },
  "notes.emptyBin": { run: notes.emptyBin, access: "admin" },
  "status.get": { run: status.get, access: "admin" },
  "status.set": { run: status.set, access: "admin" },
  "logos.get": { run: logos.get, access: "admin" },
  "logos.save": { run: logos.save, access: "admin", maxBody: 3 * 1024 * 1024 },
  // the client-facing testimonial form at /kind-words
  "kind.open": { run: kind.open, access: "public" },
  "kind.submit": { run: kind.submit, access: "public", maxBody: 200 * 1024 },
  "kind.list": { run: kind.list, access: "admin" },
  "kind.invite": { run: kind.invite, access: "admin" },
  "kind.revoke": { run: kind.revoke, access: "admin" },
  "kind.add": { run: kind.add, access: "admin" },
  "kind.approve": { run: kind.approve, access: "admin" },
  "kind.edit": { run: kind.edit, access: "admin" },
  "kind.hide": { run: kind.hide, access: "admin" },
  "kind.remove": { run: kind.remove, access: "admin" },
  "kind.restore": { run: kind.restore, access: "admin" },
  "kind.feature": { run: kind.feature, access: "admin" },
  "kind.bin": { run: kind.bin, access: "admin" },
  "guest.sign": { run: guestbook.sign, access: "public", maxBody: 40 * 1024 },
  "guest.list": { run: guestbook.list, access: "admin" },
  "guest.approve": { run: guestbook.approve, access: "admin" },
  "guest.hide": { run: guestbook.hide, access: "admin" },
  "guest.bin": { run: guestbook.bin, access: "admin" },
  "vision.get": { run: vision.get, access: "admin" },
  "vision.save": { run: vision.save, access: "admin", maxBody: 900 * 1024 },
  "vision.photo": { run: vision.photo, access: "admin", maxBody: 450 * 1024 },
  "vision.photoGet": { run: vision.photoGet, access: "admin" },
  "vision.seal": { run: vision.seal, access: "admin", maxBody: 16 * 1024 },
  "launchpad.get": { run: launchpad.get, access: "admin" },
  "launchpad.scan": { run: launchpad.scan, access: "admin" },
  "launchpad.repo": { run: launchpad.repo, access: "admin" },
  "launchpad.preview": { run: launchpad.preview, access: "admin" },
  "launchpad.launch": { run: launchpad.launch, access: "admin" },
  "launchpad.clear": { run: launchpad.clear, access: "admin" },
  "spotlight.pulse": { run: launchpad.pulse, access: "public" },
  // the contact form on the About page, and the Mailbox
  "mail.send": { run: mail.send, access: "public" },
  "mail.list": { run: mail.list, access: "admin" },
  "mail.flag": { run: mail.flag, access: "admin" },
  "mail.remove": { run: mail.remove, access: "admin" },
  "mail.restore": { run: mail.restore, access: "admin" },
  "mail.bin": { run: mail.bin, access: "admin" },
  // visitor counting: every public page reports a visit and a heartbeat while it's open
  "visit.hit": { run: visits.hit, access: "public", maxBody: 4 * 1024 },
  "visit.beat": { run: visits.beat, access: "public", maxBody: 1024 },
  "visit.goal": { run: visits.goal, access: "public", maxBody: 1024 },
  "presence.sync": { run: presence.sync, access: "public", maxBody: 4 * 1024 },
  "visits.stats": { run: visits.stats, access: "admin" },
  "visits.live": { run: visits.live, access: "admin" },
  "digest.get": { run: visits.digestGet, access: "admin" },
  "digest.set": { run: visits.digestSet, access: "admin" },
  "digest.send": { run: visits.digestSend, access: "admin" },
  "security.get": { run: security.get, access: "admin" },
  "security.signOutOthers": { run: security.signOutOthers, access: "admin" },
};

export default async function handler(req, res) {
  const cookies = [];
  try {
    if (req.method !== "POST") throw new HttpError(405, "Use POST.");
    // Only our own pages may call this (blocks other sites driving a signed-in browser)
    const origin = originOf(req);
    if (!config.origins.includes(origin)) throw new HttpError(403, "Not allowed from here.");
    const body = await readJson(req);
    const entry = ACTIONS[body.action];
    if (!entry) throw new HttpError(404, "Unknown action.");
    if ((body.__size || 0) > (entry.maxBody || DEFAULT_LIMIT)) throw new HttpError(413, "That's too large.");
    let session = readSession(req);
    // a session ended by "Sign out other devices" (checked only when there is one)
    if (session && await revoked(session, Date.now())) { session = null; cookies.push(clearCookie()); }
    if (entry.access === "admin" && !session) throw new HttpError(401, "Please sign in again.");
    const ctx = { ip: clientIp(req), origin, now: Date.now(), session, headers: req.headers || {}, setCookie: (c) => cookies.push(c) };
    const result = await entry.run(body.payload || {}, ctx);
    send(res, 200, result, cookies.length ? { "Set-Cookie": cookies } : {});
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500 && !(err instanceof HttpError)) console.error("[rpc]", err);
    send(res, status, { error: err instanceof HttpError ? err.message : "Something went wrong on our side." }, cookies.length ? { "Set-Cookie": cookies } : {});
  }
}
