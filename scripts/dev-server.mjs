// Local development server for the site and Backstage: npm run dev
// - serves the pages with clean URLs, like Vercel
// - applies the headers from vercel.json (so Backstage's security policy is tested too)
// - runs api/rpc.js with an in-memory database and emails printed to this console
// - "publishing" writes the changed files to a scratch folder served ahead of the repo,
//   so the repo itself is never touched (set DEV_OVERLAY to keep them somewhere)
// Nothing here runs in production.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";

const PORT = Number(process.env.PORT || 8080);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

process.env.DB_DRIVER ||= "memory";
process.env.EMAIL_DRIVER ||= "console";
process.env.INSECURE_COOKIES ||= "1";
process.env.ALLOWED_ORIGINS ||= "http://localhost:" + PORT + ",http://127.0.0.1:" + PORT;
process.env.ADMIN_EMAIL ||= "you@example.com";
process.env.SESSION_SECRET ||= crypto.randomBytes(32).toString("hex");
process.env.CODE_SECRET ||= crypto.randomBytes(32).toString("hex");
process.env.GITHUB_DRIVER ||= "local";
process.env.DEV_OVERLAY ||= fs.mkdtempSync(path.join(os.tmpdir(), "backstage-publish-"));
const OVERLAY = process.env.DEV_OVERLAY;

const { default: rpc } = await import("../api/rpc.js");
const { outbox } = await import("../api/_lib/email.js");
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".mp4": "video/mp4", ".txt": "text/plain", ".xml": "application/xml" };
const HIDDEN = /^\/(api\/_lib|node_modules|\.git|tests)\b/;

function headersFor(urlPath) {
  const out = {};
  for (const h of vercel.headers || []) if (new RegExp("^" + h.source + "$").test(urlPath)) for (const { key, value } of h.headers) out[key] = value;
  return out;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/rpc") return rpc(req, res);
  if (url.pathname === "/api/cron") return (await import("../api/cron.js")).default(req, res);
  if (url.pathname === "/api/contact") return (await import("../api/contact.js")).default(req, res);
  if (url.pathname === "/__dev/outbox") { res.setHeader("Content-Type", "application/json"); return res.end(JSON.stringify(outbox())); }
  if (HIDDEN.test(url.pathname)) { res.statusCode = 404; return res.end("Not found"); }
  let file = path.join(ROOT, decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
  // published-in-development copies win
  for (const c of [file, file + ".html", path.join(file, "index.html")]) {
    const o = path.join(OVERLAY, path.relative(ROOT, c));
    if (o.startsWith(OVERLAY) && fs.existsSync(o) && fs.statSync(o).isFile()) { file = o; break; }
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file) && fs.existsSync(file + ".html")) file += ".html";
  if (!fs.existsSync(file)) { res.statusCode = 404; file = path.join(ROOT, "404.html"); }
  for (const [k, v] of Object.entries(headersFor(url.pathname))) res.setHeader(k, v);
  res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log("Site and Backstage on http://localhost:%d (sign in as %s; codes print here; published files go to %s)", PORT, process.env.ADMIN_EMAIL, OVERLAY));
