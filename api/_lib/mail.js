// The Mailbox: messages sent from the contact form on the About page.
// They're kept privately in Firestore (no IP addresses are stored) and
// Charles gets an email alert he can reply to directly.
// The form works two ways: with JavaScript (POST /api/rpc, mail.send) and
// without it (a plain form post to /api/contact). Both end up in receive().
import { config, HttpError } from "./config.js";
import { db } from "./db.js";
import { limit } from "./limit.js";
import { sendEmail } from "./email.js";
import { sha256, token } from "./crypto.js";

export const TOPICS = { build: "Build", rebrand: "Rebrand", film: "Film or live", other: "Something else" };
export const MESSAGE_MAX = 3000, BIN_DAYS = 30, MIN_FILL_MS = 3000;
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

export function clean(p) {
  const name = String(p.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = String(p.email || "").trim().toLowerCase().slice(0, 200);
  const topic = TOPICS[p.topic] ? p.topic : "other";
  const message = String(p.message || "").replace(/\r/g, "").replace(/\n{4,}/g, "\n\n\n").trim();
  if (!name) throw new HttpError(400, "Add your name.");
  if (!EMAIL.test(email)) throw new HttpError(400, "Check your email address: that's where the reply goes.");
  if (message.length < 10) throw new HttpError(400, "Write a little more, so I know how to help.");
  if (message.length > MESSAGE_MAX) throw new HttpError(400, "Keep it under " + MESSAGE_MAX + " characters. You can send more by email.");
  return { name, email, topic, message };
}

// Lots of links, or links from a form posted without JavaScript, look like spam:
// kept in the Spam folder, with no email alert
export function looksLikeSpam(m, viaScript) {
  const links = (m.message.match(/https?:\/\/|www\./gi) || []).length;
  return links >= 3 || (!viaScript && links >= 1);
}

export async function receive(p, ctx, { viaScript }) {
  await limit("mail-ip:" + ctx.ip, 5, 3600e3, "That's a few messages already. Please wait a little, or email me directly.");
  // bots: the hidden field gets filled, or the form comes back impossibly fast
  if (p.website) return { ok: true };
  if (viaScript && !(Number(p.elapsed) >= MIN_FILL_MS)) throw new HttpError(400, "That was quick! Read it over once, then send it again.");
  const m = clean(p);
  await limit("mail-email:" + sha256(m.email).slice(0, 24), 3, 3600e3, "That's a few messages already. Please wait a little, or email me directly.");
  await limit("mail-all", 80, 864e5, "The mailbox is very busy today. Please email me directly.");
  const spam = looksLikeSpam(m, viaScript);
  const id = ctx.now.toString(36) + token(6).replace(/[^a-zA-Z0-9]/g, "x");
  await db().set("messages", id, { ...m, createdAt: ctx.now, read: false, starred: false, archived: false, spam, deletedAt: null, viaScript: !!viaScript });
  if (!spam) {
    try {
      await sendEmail({
        to: config.adminEmail, replyTo: m.email,
        subject: "Message from " + m.name + ": " + TOPICS[m.topic],
        text: m.name + " <" + m.email + ">\nAbout: " + TOPICS[m.topic] + "\n\n" + m.message +
          "\n\n---\nReply to this email to answer " + m.name.split(" ")[0] + ". It's also in Backstage's Mailbox:\n" + (ctx.origin || config.origins[0]) + "/backstage",
      });
    } catch (e) { console.error("[mail] alert", e.message); }
  }
  return { ok: true, firstName: m.name.split(" ")[0] };
}

const pub = (r) => ({ id: r.id, name: r.name, email: r.email, topic: r.topic, topicLabel: TOPICS[r.topic] || "Something else", message: r.message,
  createdAt: r.createdAt, read: !!r.read, starred: !!r.starred, archived: !!r.archived, spam: !!r.spam, deletedAt: r.deletedAt || null });

export async function all(now) {
  const rows = await db().list("messages", { limit: 500 });
  const cutoff = now - BIN_DAYS * 864e5;
  await Promise.all(rows.filter((r) => r.deletedAt && r.deletedAt < cutoff).map((r) => db().del("messages", r.id)));
  return rows.filter((r) => !r.deletedAt || r.deletedAt >= cutoff).sort((a, b) => b.createdAt - a.createdAt).map(pub);
}

const FLAGS = ["read", "starred", "archived", "spam"];
export async function setFlags(id, flags) {
  const cur = await db().get("messages", String(id || ""));
  if (!cur) throw new HttpError(404, "That message isn't there any more.");
  const next = {};
  for (const f of FLAGS) if (typeof flags[f] === "boolean") next[f] = flags[f];
  if ("deleted" in flags) next.deletedAt = flags.deleted ? Date.now() : null;
  await db().merge("messages", String(id), next);
  return pub({ id: String(id), ...cur, ...next });
}
