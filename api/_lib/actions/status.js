// Backstage's Status app.
import { clean, same, currentStatus, publishStatus, history, abujaToday, NOTE_MAX } from "../status.js";
import { limit } from "../limit.js";

export async function get(_p, ctx) {
  const [status, past] = await Promise.all([currentStatus(), history()]);
  return { status, history: past, today: abujaToday(ctx.now), noteMax: NOTE_MAX };
}

export async function set(p, ctx) {
  const next = clean(p, ctx.now);
  await limit("status-set", 20, 3600e3, "That's a lot of changes for one hour. Give it a little while.");
  const cur = await currentStatus();
  if (same(cur, next)) return { unchanged: true, status: cur };
  const out = await publishStatus(next, { now: ctx.now });
  return { unchanged: out.unchanged, status: next, sha: out.sha, url: out.url, history: await history() };
}
