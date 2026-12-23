// Small helpers for Vercel's Node request/response objects.
import { HttpError } from "./config.js";

// Requests up to MAX_BODY are read; each action then has its own, smaller limit
// (64 KB unless it accepts uploads), checked in rpc.js.
export const MAX_BODY = 3 * 1024 * 1024;
export const DEFAULT_LIMIT = 64 * 1024;

export async function readJson(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    Object.defineProperty(req.body, "__size", { value: JSON.stringify(req.body).length });
    return req.body;
  }
  let raw = typeof req.body === "string" ? req.body : "";
  if (!raw) {
    raw = await new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on("data", (c) => { size += c.length; if (size > MAX_BODY) { reject(new HttpError(413, "That's too large.")); req.destroy(); } else chunks.push(c); });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });
  }
  if (!raw) return {};
  let body;
  try { body = JSON.parse(raw); } catch { throw new HttpError(400, "Couldn't read that request."); }
  if (body && typeof body === "object") Object.defineProperty(body, "__size", { value: Buffer.byteLength(raw) });
  return body;
}

export function send(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || req.socket?.remoteAddress || "unknown";
}

export function originOf(req) {
  return String(req.headers.origin || "");
}
