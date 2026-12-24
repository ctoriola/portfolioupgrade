// Login with a 6-digit code emailed to ADMIN_EMAIL. Any other address gets the
// same answer and no email, so the reply never reveals which address works.
import { config, HttpError, CODE_MINUTES, CODE_ATTEMPTS, requireSecrets } from "../config.js";
import { db } from "../db.js";
import { hmac, safeEqual, sha256, sixDigitCode } from "../crypto.js";
import { limit } from "../limit.js";
import { sendEmail } from "../email.js";
import { makeSession, sessionCookie, clearCookie } from "../session.js";
import { lockedToday, wrongCode, recordSignin } from "../security.js";

const cleanEmail = (e) => String(e || "").trim().toLowerCase().slice(0, 200);
const codeId = (email) => sha256("code:" + email).slice(0, 40);
const codeHash = (email, code) => hmac(config.codeSecret, email + ":" + code);
const BAD_CODE = "That code didn't work. Check it, or send a new one.";

export async function sendCode({ email }, ctx) {
  requireSecrets();
  email = cleanEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "That doesn't look like an email address.");
  await limit("send-ip:" + ctx.ip, 10, 3600e3);
  await limit("send-email:" + email, 5, 3600e3);
  await limit("send-email-30s:" + email, 1, 30e3, "A code is on its way. You can ask for another in 30 seconds.");
  await limit("send-email-day:" + email, 12, 864e5, "That's the most codes for one day. Try again tomorrow.");
  if (email === config.adminEmail) {
    const code = sixDigitCode();
    const expires = ctx.now + CODE_MINUTES * 60e3;
    await db().set("authCodes", codeId(email), { hash: codeHash(email, code), expires, attempts: 0 });
    const at = new Date(expires).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
    await sendEmail({
      to: email,
      subject: "Your Backstage code: " + code,
      text: "Your Backstage code is " + code + ".\n\nIt works once and expires at " + at + " (Abuja time).\n\nIf you didn't ask for this, you can ignore this email.",
    });
  }
  return { ok: true };
}

export async function verifyCode({ email, code }, ctx) {
  requireSecrets();
  email = cleanEmail(email);
  code = String(code || "").replace(/\D/g, "");
  await limit("verify-ip:" + ctx.ip, 30, 3600e3);
  if (code.length !== 6 || email !== config.adminEmail) throw new HttpError(401, BAD_CODE);
  if (await lockedToday(ctx.now)) throw new HttpError(429, "Too many wrong codes today, so sign-in is locked until midnight (Abuja time).");
  const ok = await db().update("authCodes", codeId(email), (cur) => {
    if (!cur || cur.expires < ctx.now || cur.attempts >= CODE_ATTEMPTS) return { data: null, value: false };
    if (safeEqual(cur.hash, codeHash(email, code))) return { data: null, value: true }; // single use
    const attempts = cur.attempts + 1;
    return { data: attempts >= CODE_ATTEMPTS ? null : { ...cur, attempts }, value: false };
  });
  if (!ok) { await wrongCode(ctx.now); throw new HttpError(401, BAD_CODE); }
  ctx.setCookie(sessionCookie(makeSession(email, ctx.now)));
  await recordSignin(ctx);
  return { ok: true, email };
}

export async function me(_p, ctx) {
  return ctx.session ? { signedIn: true, email: ctx.session.email, expires: ctx.session.expires } : { signedIn: false };
}

export async function signOut(_p, ctx) {
  ctx.setCookie(clearCookie());
  return { ok: true };
}
