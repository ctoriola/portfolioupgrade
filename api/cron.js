// Daily job (see "crons" in vercel.json): flips a past booking back to Open,
// forgets visitor visits older than 90 days, and yesterday's live cursors.
// On Mondays it also sends the weekly email (once per week, see digest.js).
// Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set.
// Without it the job is still safe to call: it can only make the site agree
// with the date, never anything else.
import { config, HttpError } from "./_lib/config.js";
import { send, clientIp } from "./_lib/http.js";
import { limit } from "./_lib/limit.js";
import { revertIfDue } from "./_lib/status.js";
import { safeEqual } from "./_lib/crypto.js";
import { cleanup } from "./_lib/visits.js";
import { cleanup as cleanupPresence } from "./_lib/presence.js";
import { maybeSend as weeklyEmail } from "./_lib/digest.js";

export default async function handler(req, res) {
  try {
    if (config.cronSecret && !safeEqual(String(req.headers.authorization || ""), "Bearer " + config.cronSecret))
      throw new HttpError(401, "Not allowed.");
    await limit("cron-ip:" + clientIp(req), 6, 3600e3);
    const out = await revertIfDue();
    // forget visits older than 90 days (a failure here never blocks the status job)
    const forgot = await cleanup(Date.now()).catch((e) => { console.error("[cron] visits", e); return null; });
    if (forgot) forgot.presence = await cleanupPresence(Date.now()).catch(() => null);
    // Mondays: the weekly email (never blocks the rest either)
    const weekly = await weeklyEmail(Date.now()).catch((e) => { console.error("[cron] weekly email", e); return { sent: false, why: "error" }; });
    send(res, 200, { ok: true, changed: out.changed, state: out.status.state, forgot, weekly });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error("[cron]", err);
    send(res, status, { error: err instanceof HttpError ? err.message : "Something went wrong." });
  }
}
