// Backstage's Launchpad: scan the repos, pick what's in the Spotlight, launch it.
// spotlight.pulse is public: the home page asks it for the latest commits.
import { HttpError } from "../config.js";
import { db } from "../db.js";
import { readFile } from "../github.js";
import { limit } from "../limit.js";
import { renderSpotlight } from "../render.js";
import * as R from "../repos.js";
import * as S from "../spotlight.js";

const SCAN_MINUTES = 20;

export async function get(_p, ctx) {
  const [spotlight, past, cached] = await Promise.all([S.current(), S.history(), db().get("cache", "launchpad")]);
  return { spotlight, history: past, scan: cached && ctx.now - cached.at < SCAN_MINUTES * 60e3 ? cached.data : null, limits: S.LIMITS };
}

export async function scan(p, ctx) {
  const cached = await db().get("cache", "launchpad");
  if (cached && !p.fresh && ctx.now - cached.at < SCAN_MINUTES * 60e3) return cached.data;
  await limit("launchpad-scan", 30, 3600e3, "That's a lot of scans for one hour. Give it a little while.");
  // repos already shown as finished work, so they can be marked
  const builds = (await Promise.all(["index.html", "studio.html"].map((f) => readFile(f).catch(() => "")))).join("\n");
  const data = await R.scan(ctx.now, builds.replace(/<!-- data:spotlight -->[\s\S]*?<!-- \/data:spotlight -->/, ""));
  await db().set("cache", "launchpad", { at: ctx.now, data });
  return data;
}

// A closer look at a repo that wasn't in the first dozen
export async function repo(p, ctx) {
  const meta = await R.repoMeta(p.name);
  if (!meta) throw new HttpError(404, "Launchpad can't see that repo.");
  return { repo: await R.inspect(meta, ctx.now) };
}

// What the section will look like, exactly (Backstage shows it in a frame)
export async function preview(p, ctx) {
  const words = S.clean(p.entry || {});
  const r = p.repo || {};
  const s = {
    repo: String(r.name || "project").slice(0, 100), ...words,
    code: words.showCode && !r.private && r.url ? r.url : null,
    commits: words.showCommits ? (r.commits || []).slice(0, 5) : [],
    weeks: Array.isArray(r.weeks) ? r.weeks.slice(0, 12).map((n) => Math.max(0, Math.round(Number(n) || 0))) : [],
    pushedAt: r.pushedAt || null, since: new Date(ctx.now).toISOString().slice(0, 10),
  };
  return { html: renderSpotlight(s, ctx.now) };
}

export async function launch(p, ctx) {
  await limit("launchpad-launch", 20, 3600e3, "That's a lot of launches for one hour. Give it a little while.");
  const s = await S.build(p.name, p.entry || {}, ctx.now);
  const cur = await S.current();
  if (cur.repo === s.repo && cur.since) s.since = cur.since; // an edit keeps its "in the Spotlight since" date
  const out = await S.publishSpotlight(s, ctx.now);
  return { ...out, spotlight: s, history: await S.history() };
}

export async function clear(_p, ctx) {
  const out = await S.publishSpotlight({}, ctx.now);
  return { ...out, spotlight: {}, history: await S.history() };
}

export async function pulse(_p, ctx) {
  await limit("pulse:" + ctx.ip, 120, 3600e3, "Slow down a little.");
  return { pulse: await S.pulse(ctx.now) };
}
