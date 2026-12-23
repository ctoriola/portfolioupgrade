// Signing, hashing and random values, all from Node's built-in crypto.
import crypto from "node:crypto";

export const b64url = (buf) => Buffer.from(buf).toString("base64url");

export function hmac(secret, value) {
  return crypto.createHmac("sha256", secret).update(String(value)).digest("base64url");
}

export function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

// Constant-time comparison of two strings
export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function sixDigitCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

export function token(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}
