// The Spotlight: the project Charles is building right now, on the home page.
// Lives in data/spotlight.json and is written into index.html (between the
// <!-- data:spotlight --> markers) and llms.txt, in one commit. An empty
// object means no Spotlight, and the section disappears.
import { HttpError } from "./config.js";
import { db } from "./db.js";
import { publish, readFile } from "./github.js";
import { replaceBlock } from "./markers.js";
import { renderSpotlight, renderNowBuilding } from "./render.js";
import { token } from "./crypto.js";
import { repoMeta, inspect } from "./repos.js";

export const LIMITS = { title: 60, pitch: 180, now: 120, next: 5, nextText: 80, stack: 5, stackText: 24 };
const FILES = ["data/spotlight.json", "index.html", "llms.txt"];
const line = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
const url = (v) => {
  const s = String(v || "").trim();
  if (!s) return null;
  let u; try { u = new URL(s); } catch { throw new HttpError(400, "That preview link isn't a web address."); }
  if (u.protocol !== "https:") throw new HttpError(400, "The preview link needs to start with https://");
  return u.href.slice(0, 200);
};

// What Charles typed, checked. `repo` facts (private, links, commits) come from GitHub, not the browser.
export function clean(p) {
  const title = line(p.title, 200), pitch = line(p.pitch, 400), now = line(p.now, 400);
  if (!title) throw new HttpError(400, "Give it a title.");
  if (title.length > LIMITS.title) throw new HttpError(400, "Keep the title under " + LIMITS.title + " characters.");
  if (pitch.length < 10) throw new HttpError(400, "Add a line about what it is.");
  if (pitch.length > LIMITS.pitch) throw new HttpError(400, "Keep the pitch under " + LIMITS.pitch + " characters.");
  if (now.length > LIMITS.now) throw new HttpError(400, "Keep \"Right now\" under " + LIMITS.now + " characters.");
  let progress = null;
  if (p.progress !== null && p.progress !== undefined && p.progress !== "") {
    progress = Math.round(Number(p.progress));
    if (!(progress >= 0 && progress <= 100)) throw new HttpError(400, "Progress goes from 0 to 100.");
  }
  const next = (Array.isArray(p.next) ? p.next : []).map((n) => ({ text: line(n && n.text, LIMITS.nextText), done: !!(n && n.done) })).filter((n) => n.text);
  if (next.length > LIMITS.next) throw new HttpError(400, "Up to " + LIMITS.next + " things in Next up.");
  const stack = (Array.isArray(p.stack) ? p.stack : String(p.stack || "").split(/[,·]/)).map((s) => line(s, LIMITS.stackText)).filter(Boolean).slice(0, LIMITS.stack);
  const started = /^\d{4}-\d{2}-\d{2}$/.test(String(p.started || "")) ? p.started : null;
  return { title, pitch, now, progress, next, stack, live: url(p.live), showCode: p.showCode !== false, showCommits: p.showCommits !== false, started };
}

// The full entry: what Charles wrote plus fresh facts from the repo
export async function build(name, p, now) {
  const words = clean(p);
  const meta = await repoMeta(name);
  if (!meta) throw new HttpError(404, "Launchpad can't see that repo. Rescan and try again.");
  const r = await inspect(meta, now);
  return {
    repo: meta.name, ...words,
    code: words.showCode && !meta.private ? meta.html_url : null,
    private: !!meta.private,
    commits: words.showCommits ? r.commits : [],
    weeks: r.weeks, total: r.weeks.reduce((a, b) => a + b, 0), pushedAt: r.pushedAt,
    since: new Date(now).toISOString().slice(0, 10),
  };
}

export function rewrite(current, s) {
  const llms = current["llms.txt"].replace(/^Now building: .*\n/m, "");
  const nb = renderNowBuilding(s);
  return {
    "data/spotlight.json": JSON.stringify(s, null, 2) + "\n",
    "index.html": replaceBlock(current["index.html"], "spotlight", renderSpotlight(s)),
    "llms.txt": nb ? llms.replace(/^(Availability: .*\n)/m, "$1" + nb + "\n") : llms,
  };
}

export async function current() {
  try { return JSON.parse(await readFile("data/spotlight.json")); } catch { return {}; }
}

export async function publishSpotlight(s, now) {
  const message = s.repo ? "Backstage: " + s.title + " is in the Spotlight" : "Backstage: Spotlight taken down";
  const out = await publish(FILES, (cur) => rewrite(cur, s), message);
  if (!out.unchanged) await db().set("publishes", now + "-" + token(4), { at: now, kind: "spotlight", summary: s.repo ? s.title + " in the Spotlight" : "Spotlight taken down", sha: out.sha, url: out.url, by: "Backstage" });
  await db().del("cache", "pulse");
  return out;
}

export async function history(limit = 5) {
  const rows = await db().list("publishes", { orderBy: "at", desc: true, limit: 40 });
  return rows.filter((r) => r.kind === "spotlight").slice(0, limit).map((r) => ({ at: r.at, summary: r.summary, url: r.url }));
}

// The live pulse for the home page: latest commits and weekly counts,
// fetched from GitHub at most every 10 minutes
export async function pulse(now) {
  const cached = await db().get("cache", "pulse");
  if (cached && now - cached.at < 10 * 60e3) return cached.data;
  const s = await current();
  let data = null;
  if (s.repo) {
    const meta = await repoMeta(s.repo);
    if (meta) {
      const r = await inspect(meta, now);
      data = { repo: s.repo, commits: s.showCommits ? r.commits : [], weeks: r.weeks, total: r.weeks.reduce((a, b) => a + b, 0), pushedAt: r.pushedAt };
    }
  }
  await db().set("cache", "pulse", { at: now, data });
  return data;
}
