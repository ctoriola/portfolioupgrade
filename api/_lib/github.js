// Reads files from the repo and writes several files in one commit, through
// GitHub's REST API with a fine-grained token scoped to this one repository.
// GITHUB_DRIVER=local (development only) reads the working tree and writes
// into DEV_OVERLAY instead, which the dev server serves ahead of the repo.
import fs from "node:fs";
import path from "node:path";
import { config, HttpError } from "./config.js";

const API = "https://api.github.com";

async function gh(p, init = {}) {
  const { token, repo } = config.github;
  if (!token || !repo) throw new HttpError(500, "Backstage isn't set up yet (GitHub key).");
  const res = await fetch(API + "/repos/" + repo + p, {
    ...init,
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!res.ok) { const e = new HttpError(502, "GitHub said no (" + res.status + "). Nothing was changed."); e.code = res.status; throw e; }
  return res.status === 204 ? null : res.json();
}

const branch = () => encodeURIComponent(config.github.branch || "main");
const local = () => config.githubDriver === "local";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");

// ref: a branch or commit sha (defaults to the live branch)
export async function readFile(file, ref) {
  if (local()) {
    const o = process.env.DEV_OVERLAY && path.join(process.env.DEV_OVERLAY, file);
    return fs.readFileSync(o && fs.existsSync(o) ? o : path.join(ROOT, file), "utf8");
  }
  const data = await gh("/contents/" + file.split("/").map(encodeURIComponent).join("/") + "?ref=" + (ref ? encodeURIComponent(ref) : branch()));
  return Buffer.from(data.content, "base64").toString("utf8");
}

async function commitOnto(parentSha, baseTree, files, message) {
  const tree = await Promise.all(files.map(async (f) => {
    const blob = await gh("/git/blobs", { method: "POST", body: JSON.stringify(f.base64 != null ? { content: f.base64, encoding: "base64" } : { content: f.content, encoding: "utf-8" }) });
    return { path: f.path, mode: "100644", type: "blob", sha: blob.sha };
  }));
  const newTree = await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: baseTree, tree }) });
  const commit = await gh("/git/commits", { method: "POST", body: JSON.stringify({ message, tree: newTree.sha, parents: [parentSha] }) });
  // not forced: if anything else landed meanwhile, GitHub refuses and nothing changes
  await gh("/git/refs/heads/" + branch(), { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  return { sha: commit.sha, url: "https://github.com/" + config.github.repo + "/commit/" + commit.sha };
}

// files: [{ path, content: string } | { path, base64: string }]. All or nothing:
// the branch only moves once the whole commit exists.
export async function commitFiles(files, message) {
  const ref = await gh("/git/ref/heads/" + branch());
  const parent = await gh("/git/commits/" + ref.object.sha);
  return commitOnto(ref.object.sha, parent.tree.sha, files, message);
}

// Read `paths` as they are in the latest commit, let `change(current)` return
// { path: newText }, and commit whatever differs on top of that same commit,
// plus any new binary files in `extra` ([{ path, base64 }]).
// If something else lands in between, start again from the new commit.
export async function publish(paths, change, message, { attempts = 3, extra = [] } = {}) {
  if (local()) {
    const current = {};
    for (const p of paths) current[p] = await readFile(p);
    const next = change(current);
    const files = Object.keys(next).filter((p) => next[p] !== current[p]);
    const write = (p, data) => {
      const out = path.join(process.env.DEV_OVERLAY, p);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, data);
    };
    for (const p of files) write(p, next[p]);
    for (const f of extra) write(f.path, Buffer.from(f.base64, "base64"));
    const all = files.concat(extra.map((f) => f.path));
    return { sha: "local-" + Date.now(), url: "", files: all, unchanged: !all.length };
  }
  for (let i = 1; ; i++) {
    const ref = await gh("/git/ref/heads/" + branch());
    const head = ref.object.sha;
    const parent = await gh("/git/commits/" + head);
    const current = {};
    await Promise.all(paths.map(async (p) => { current[p] = await readFile(p, head); }));
    const next = change(current);
    const files = Object.keys(next).filter((p) => next[p] !== current[p]).map((p) => ({ path: p, content: next[p] })).concat(extra);
    if (!files.length) return { sha: head, url: "", files: [], unchanged: true };
    try {
      const out = await commitOnto(head, parent.tree.sha, files, message);
      return { ...out, files: files.map((f) => f.path), unchanged: false };
    } catch (e) {
      if (e.code === 422 && i < attempts) continue; // the branch moved: go again
      throw e;
    }
  }
}

export async function githubReady() {
  if (local()) return true;
  if (!config.github.token || !config.github.repo) return false;
  try { const r = await gh(""); return !!(r.permissions && r.permissions.push); } catch { return false; }
}
