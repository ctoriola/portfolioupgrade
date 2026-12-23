// Daily job (see "crons" in vercel.json): flips a past booking back to Open.
// Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set.
// Without it the job is still safe to call: it can only make the site agree
// with the date, never anything else.
import { config, HttpError } from "./_lib/config.js";
import { send, clientIp } from "./_lib/http.js";
import { limit } from "./_lib/limit.js";
import { revertIfDue } from "./_lib/status.js";
import { safeEqual } from "./_lib/crypto.js";

export default async function handler(req, res) {
  try {
    if (config.cronSecret && !safeEqual(String(req.headers.authorization || ""), "Bearer " + config.cronSecret))
      throw new HttpError(401, "Not allowed.");
    await limit("cron-ip:" + clientIp(req), 6, 3600e3);
    const out = await revertIfDue();
    send(res, 200, { ok: true, changed: out.changed, state: out.status.state });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error("[cron]", err);
    send(res, status, { error: err instanceof HttpError ? err.message : "Something went wrong." });
  }
}
