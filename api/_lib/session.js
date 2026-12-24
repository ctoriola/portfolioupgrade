// The Backstage session: a signed cookie, valid for SESSION_DAYS.
// Format: base64url(JSON {e: email, x: expiry ms, i: issued ms}) + "." + HMAC-SHA256.
// "Sign out other devices" refuses sessions issued before a moment (security.js).
import { config, SESSION_DAYS } from "./config.js";
import { b64url, hmac, safeEqual } from "./crypto.js";
import { parseCookies } from "./http.js";

export const COOKIE = "bs_session";

export function makeSession(email, now = Date.now()) {
  const payload = b64url(JSON.stringify({ e: email, x: now + SESSION_DAYS * 864e5, i: now }));
  return payload + "." + hmac(config.sessionSecret, payload);
}

export function readSession(req, now = Date.now()) {
  const raw = parseCookies(req)[COOKIE];
  if (!raw || !raw.includes(".")) return null;
  const [payload, sig] = raw.split(".");
  if (!safeEqual(sig, hmac(config.sessionSecret, payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.x !== "number" || data.x < now) return null;
    if (data.e !== config.adminEmail) return null; // a changed ADMIN_EMAIL signs everyone out
    return { email: data.e, expires: data.x, issued: typeof data.i === "number" ? data.i : 0 };
  } catch { return null; }
}

function cookieAttrs(maxAgeSeconds) {
  const parts = ["Path=/", "HttpOnly", "SameSite=Strict", "Max-Age=" + maxAgeSeconds];
  if (config.secureCookies) parts.push("Secure");
  return parts.join("; ");
}

export const sessionCookie = (value) => COOKIE + "=" + encodeURIComponent(value) + "; " + cookieAttrs(SESSION_DAYS * 86400);
export const clearCookie = () => COOKIE + "=; " + cookieAttrs(0);
