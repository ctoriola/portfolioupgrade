// The contact form without JavaScript: a plain HTML form post to /api/contact.
// Success goes to /message-sent; a problem gets a short page with a way back.
// (With JavaScript the form uses /api/rpc's mail.send instead, with no reload.)
import { config, HttpError } from "./_lib/config.js";
import { clientIp, originOf } from "./_lib/http.js";
import { receive } from "./_lib/mail.js";

const MIRROR = "https://charlestoriola.netlify.app";
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function readForm(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body; // Vercel parses forms
  let raw = typeof req.body === "string" ? req.body : Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
  if (!raw) {
    raw = await new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on("data", (c) => { size += c.length; if (size > 32 * 1024) { reject(new HttpError(413, "That message is too long.")); req.destroy(); } else chunks.push(c); });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function page(res, status, title, text) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<title>" + esc(title) + ' — Charles Toriola</title><link rel="stylesheet" href="/assets/css/style.css"></head>' +
    '<body class="about-page"><main class="note-page"><h1>' + esc(title) + "</h1><p>" + esc(text) + "</p>" +
    '<p><a class="link" href="/about#message">Back to the form</a> · or email <a class="link" href="mailto:toriola333@gmail.com">toriola333@gmail.com</a></p></main></body></html>');
}

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") { res.statusCode = 303; res.setHeader("Location", "/about#message"); return res.end(); }
    const origin = originOf(req);
    // the main site, or its Netlify copy (whose form posts are passed on here)
    if (origin && origin !== "null" && !config.origins.includes(origin) && origin !== MIRROR) throw new HttpError(403, "This form only works from charlestoriola.com.");
    const form = await readForm(req);
    await receive(form, { ip: clientIp(req), origin: config.origins.includes(origin) ? origin : "", now: Date.now() }, { viaScript: false });
    res.statusCode = 303;
    res.setHeader("Location", "/message-sent");
    res.setHeader("Cache-Control", "no-store");
    res.end();
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (!(err instanceof HttpError)) console.error("[contact]", err);
    page(res, status, "Your message didn't send", err instanceof HttpError ? err.message : "Something went wrong on our side. Please try again.");
  }
}
