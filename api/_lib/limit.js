// Rate limits in fixed time windows, stored with the rest of the private data
// so they hold across function instances. Each window is its own counter,
// bumped with an atomic increment, so a flood of parallel requests can't slip
// past the limit or jam the database.
import { db } from "./db.js";
import { HttpError } from "./config.js";
import { sha256 } from "./crypto.js";

// Count one hit for key; throw 429 once more than max hits land in the current window.
export async function limit(key, max, windowMs, message = "Too many tries. Please wait a little and try again.", now = Date.now()) {
  const bucket = Math.floor(now / windowMs);
  const id = sha256(key + ":" + windowMs + ":" + bucket).slice(0, 40);
  const count = await db().incr("limits", id, "count", 1, { resetAt: (bucket + 1) * windowMs });
  if (count > max) throw new HttpError(429, message);
}
