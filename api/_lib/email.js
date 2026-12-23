// Sends email through Resend's HTTP API. EMAIL_DRIVER=console prints instead
// (local development and tests); outbox() exposes what was "sent" there.
import { config, HttpError } from "./config.js";

const sent = [];
export const outbox = () => sent;

export async function sendEmail({ to, subject, text, replyTo }) {
  if (config.emailDriver === "console") {
    sent.push({ to, subject, text, replyTo });
    if (process.env.NODE_ENV !== "test") console.log("\n[email] to %s: %s\n%s\n", to, subject, text);
    return { id: "console-" + sent.length };
  }
  if (!config.resendKey) throw new HttpError(500, "Backstage isn't set up yet (email key).");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + config.resendKey, "Content-Type": "application/json" },
    body: JSON.stringify({ from: config.emailFrom, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) throw new HttpError(502, "The email didn't send. Please try again.");
  return res.json();
}

export async function emailReady() {
  if (config.emailDriver === "console") return true;
  if (!config.resendKey) return false;
  // A send-only key may not list domains: Resend then answers "restricted_api_key",
  // which still proves the key is real. A wrong key gets a different error.
  const res = await fetch("https://api.resend.com/domains", { headers: { Authorization: "Bearer " + config.resendKey } });
  if (res.ok) return true;
  const body = await res.json().catch(() => ({}));
  return /restricted/i.test(String(body.name || body.message || ""));
}
