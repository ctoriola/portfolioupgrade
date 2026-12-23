// Reads files from the repo and writes several files in one commit, through
// GitHub's REST API with a fine-grained token scoped to this one repository.
import { config, HttpError } from "./config.js";

const API = "https://api.github.com";

async function gh(path, init = {}) {
  const { token, repo } = config.github;
  if (!token || !repo) throw new HttpError(500, "Backstage isn't set up yet (GitHub key).");
  const res = await fetch(API + "/repos/" + repo + path, {
    ...init,
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!res.ok) throw new HttpError(502, "GitHub said no (" + res.status + "). Nothing was changed.");
  return res.status === 204 ? null : res.json();
}

const branch = () => encodeURIComponent(config.github.branch || "main");

export async function readFile(path) {
  const data = await gh("/contents/" + path.split("/").map(encodeURIComponent).join("/") + "?ref=" + branch());
  return Buffer.from(data.content, "base64").toString("utf8");
}

// files: [{ path, content: string } | { path, base64: string }]. All or nothing:
// the branch only moves once the whole commit exists.
export async function commitFiles(files, message) {
  const ref = await gh("/git/ref/heads/" + branch());
  const parent = await gh("/git/commits/" + ref.object.sha);
  const tree = await Promise.all(files.map(async (f) => {
    const blob = await gh("/git/blobs", { method: "POST", body: JSON.stringify(f.base64 != null ? { content: f.base64, encoding: "base64" } : { content: f.content, encoding: "utf-8" }) });
    return { path: f.path, mode: "100644", type: "blob", sha: blob.sha };
  }));
  const newTree = await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: parent.tree.sha, tree }) });
  const commit = await gh("/git/commits", { method: "POST", body: JSON.stringify({ message, tree: newTree.sha, parents: [ref.object.sha] }) });
  await gh("/git/refs/heads/" + branch(), { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  return { sha: commit.sha, url: "https://github.com/" + config.github.repo + "/commit/" + commit.sha };
}

export async function githubReady() {
  if (!config.github.token || !config.github.repo) return false;
  try { const r = await gh(""); return !!(r.permissions && r.permissions.push); } catch { return false; }
}
