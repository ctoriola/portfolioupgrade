// Launchpad's repo scanner: which of Charles's GitHub repos look like work in
// progress, and why. Reads public repos with the site's GitHub key (every key
// can read public repos); with GITHUB_READ_TOKEN set (read-only, all repos),
// private repos are included too.
// GITHUB_DRIVER=local (development and tests) reads a fixture file instead.
import fs from "node:fs";
import path from "node:path";
import { config, HttpError } from "./config.js";

const API = "https://api.github.com";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
export const owner = () => (config.github.repo || "ctoriola/portfolioupgrade").split("/")[0];
const siteRepo = () => (config.github.repo || "ctoriola/portfolioupgrade").split("/")[1];
const DAY = 864e5;

let fixture = null;
function fromFixture(p) {
  // dates in the fixture are written relative to now, like "@-2d" or "@-5h"
  if (!fixture) fixture = JSON.parse(fs.readFileSync(process.env.DEV_REPOS || path.join(ROOT, "tests/fixtures/repos.json"), "utf8"),
    (_k, v) => (typeof v === "string" && /^@-\d+[dh]$/.test(v) ? new Date(Date.now() - parseInt(v.slice(2), 10) * (v.endsWith("d") ? DAY : 36e5)).toISOString() : v));
  const key = p.split("?")[0];
  return key in fixture ? fixture[key] : null;
}

// GET from GitHub; null when it isn't there (or the repo is empty)
async function gh(p, { raw = false, read = false } = {}) {
  if (config.githubDriver === "local") return fromFixture(p);
  const token = (read && config.github.readToken) || config.github.token;
  const res = await fetch(API + p, {
    headers: { ...(token ? { Authorization: "Bearer " + token } : {}), Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
  });
  if (res.status === 404 || res.status === 409) return null;
  if (!res.ok) throw new HttpError(502, "GitHub didn't answer (" + res.status + "). Try again in a minute.");
  return raw ? res.text() : res.json();
}

// ---------------------------------------------------------------- reading a README
const STARTERS = /bootstrapped with \[?`?create-(next|react)-app|# Getting Started with Create React App|This template provides a minimal setup to get React working|# React \+ (TypeScript|Vite)|Welcome to your Lovable project|# Vue 3 \+ Vite|This is a \[Next\.js\]\(https:\/\/nextjs\.org\) project/i;
const WIP = /\b(wip|work in progress|in progress|coming soon|todo|to-do|roadmap|under construction|not finished|unfinished)\b/i;
const strip = (s) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>#]/g, "").replace(/\s+/g, " ").trim();

export function readReadme(text) {
  const md = String(text || "");
  const tasks = [...md.matchAll(/^\s*[-*]\s+\[( |x|X)\]\s+(.+)$/gm)].map((m) => ({ text: strip(m[2]).slice(0, 80), done: m[1] !== " " }));
  const h1 = /^#\s+(.+)$/m.exec(md);
  // the first proper sentence: not a heading, badge, list or code
  let pitch = "";
  for (const line of md.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || /^(#|!\[|\[!\[|[-*+] |\d+\. |```|<|\||---|===)/.test(t)) continue;
    const s = strip(t);
    if (s.length >= 25) { pitch = s.length > 180 ? s.slice(0, 177).replace(/\s+\S*$/, "") + "…" : s; break; }
  }
  return {
    present: md.trim().length > 0,
    starter: STARTERS.test(md),
    wip: WIP.test(md.replace(/^\s*[-*]\s+\[[ xX]\].*$/gm, "")),
    tasks: tasks.slice(0, 30),
    title: h1 ? strip(h1[1]).slice(0, 60) : "",
    pitch: STARTERS.test(md) ? "" : pitch,
    length: md.length,
  };
}

export const prettyName = (name) => String(name).replace(/[-_.]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\b\w/g, (c) => c.toUpperCase()).trim();

// 12 weekly commit counts, oldest first, ending now
export function weeks(commits, now) {
  const out = new Array(12).fill(0);
  for (const c of commits) {
    const age = Math.floor((now - Date.parse(c.at)) / (7 * DAY));
    if (age >= 0 && age < 12) out[11 - age]++;
  }
  return out;
}
export const isMerge = (c) => (Array.isArray(c.parents) && c.parents.length > 1) || /^Merge (pull request|branch|remote-tracking branch|[\w./-]+ into )/.test(String((c.commit && c.commit.message) || ""));
const commitView = (c) => ({ sha: String(c.sha || "").slice(0, 7), msg: String((c.commit && c.commit.message) || "").split("\n")[0].slice(0, 90), at: (c.commit && (c.commit.committer || c.commit.author) || {}).date || null });

// ---------------------------------------------------------------- one repo, closely
export async function inspect(r, now, { inBuilds = false } = {}) {
  const full = r.full_name || owner() + "/" + r.name;
  const since = new Date(now - 84 * DAY).toISOString();
  const [readme, commits, langs] = await Promise.all([
    gh("/repos/" + full + "/readme", { raw: true, read: r.private }),
    gh("/repos/" + full + "/commits?since=" + since + "&per_page=100", { read: r.private }),
    gh("/repos/" + full + "/languages", { read: r.private }),
  ]);
  const rd = readReadme(readme);
  // merge commits are bookkeeping (and name branches): only real work is counted and shown
  const recent = (commits || []).filter((c) => !isMerge(c)).map(commitView).filter((c) => c.at);
  const last = recent[0] ? Date.parse(recent[0].at) : Date.parse(r.pushed_at);
  const days = Math.max(0, Math.floor((now - last) / DAY));
  const in30 = recent.filter((c) => now - Date.parse(c.at) < 30 * DAY).length;
  const in7 = recent.filter((c) => now - Date.parse(c.at) < 7 * DAY).length;
  const ageDays = Math.floor((now - Date.parse(r.created_at)) / DAY);
  const open = rd.tasks.filter((t) => !t.done).length;

  // why it looks unfinished (or finished), in plain words
  const reasons = [];
  let score = Math.min(40, in7 * 3 + in30);
  if (in7) reasons.push(in7 + (in7 === 1 ? " commit" : " commits") + " this week");
  else if (in30) reasons.push(in30 + (in30 === 1 ? " commit" : " commits") + " in the last 30 days");
  else reasons.push("last commit " + (days === 0 ? "today" : days + (days === 1 ? " day" : " days") + " ago"));
  if (!rd.present) { score += 4; reasons.push("no README yet"); }
  else if (rd.starter) { score += 8; reasons.push("README is still the starter template"); }
  if (rd.tasks.length && open) { score += 6 + Math.round(6 * open / rd.tasks.length); reasons.push((rd.tasks.length - open) + " of " + rd.tasks.length + " checklist items done"); }
  if (rd.wip && !open) { score += 5; reasons.push("README mentions work still to do"); }
  if (!r.description) { score += 2; reasons.push("no description"); }
  if (ageDays <= 120) { score += 3; reasons.push("started " + (ageDays < 14 ? ageDays + " days" : Math.round(ageDays / 7) + " weeks") + " ago"); }
  const unfinished = !rd.present || rd.starter || open > 0 || rd.wip;
  if (days > 45) score -= 15;
  if (r.description && rd.length > 600 && !unfinished) { score -= 6; reasons.push("described, documented, nothing left on its list"); }
  if (inBuilds) { score -= 4; reasons.push("already in your builds"); }
  const verdict = days <= 14 || in30 >= 3 ? "building" : unfinished && days <= 90 ? "paused" : "finished";

  return {
    name: r.name, full, private: !!r.private, description: r.description || "", homepage: r.homepage || "", url: r.html_url || "https://github.com/" + full,
    createdAt: r.created_at, pushedAt: recent[0] ? recent[0].at : r.pushed_at, language: r.language || "",
    stack: Object.keys(langs || {}).slice(0, 4), verdict, score, reasons, inBuilds,
    weeks: weeks(recent, now), commits: recent.slice(0, 5), in30,
    suggest: {
      title: rd.title && rd.title.length <= 40 && !/^(react|vite|next\.js|getting started)/i.test(rd.title) ? rd.title : prettyName(r.name),
      pitch: r.description || rd.pitch,
      next: rd.tasks.filter((t) => !t.done).slice(0, 4).concat(rd.tasks.filter((t) => t.done).slice(-1)).slice(0, 5),
      progress: rd.tasks.length >= 3 ? Math.round(100 * (rd.tasks.length - open) / rd.tasks.length) : null,
      started: String(r.created_at || "").slice(0, 10),
    },
  };
}

// ---------------------------------------------------------------- every repo, ranked
// `builds` is the text of the pages that list finished work, to spot repos already there
export async function scan(now, builds = "") {
  const pub = (await gh("/users/" + owner() + "/repos?per_page=100&sort=pushed&type=owner")) || [];
  let all = pub;
  if (config.github.readToken && config.githubDriver !== "local") {
    const mine = (await gh("/user/repos?per_page=100&sort=pushed&affiliation=owner", { read: true })) || [];
    const seen = new Set(pub.map((r) => r.name));
    all = pub.concat(mine.filter((r) => !seen.has(r.name)));
  }
  const repos = all.filter((r) => !r.fork && !r.archived && r.name !== siteRepo() && r.name.toLowerCase() !== owner().toLowerCase());
  repos.sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at));
  const listed = (r) => builds.includes("github.com/" + owner() + "/" + r.name + '"') || (r.homepage && builds.includes(String(r.homepage).replace(/^https?:\/\//, "").replace(/\/$/, "")));
  // a close look at the dozen most recently touched; the rest are listed plainly
  const close = repos.filter((r) => now - Date.parse(r.pushed_at) < 180 * DAY).slice(0, 12);
  const looked = await Promise.all(close.map((r) => inspect(r, now, { inBuilds: listed(r) })));
  looked.sort((a, b) => b.score - a.score);
  const rest = repos.filter((r) => !close.includes(r)).map((r) => ({
    name: r.name, full: r.full_name, private: !!r.private, description: r.description || "", pushedAt: r.pushed_at, language: r.language || "", verdict: "quiet", light: true,
  }));
  return { at: now, total: repos.length, repos: looked.concat(rest) };
}

export async function repoMeta(name) {
  if (!/^[\w.-]{1,100}$/.test(String(name || ""))) return null;
  return gh("/repos/" + owner() + "/" + name, { read: true });
}
