// Kind words: the public form (open, submit) and Backstage's app (the rest).
import { config, HttpError } from "../config.js";
import { db } from "../db.js";
import { limit } from "../limit.js";
import { sendEmail } from "../email.js";
import * as K from "../kind.js";

// ---------------------------------------------------------------- public: /kind-words
export async function open(p, ctx) {
  await limit("kind-open:" + ctx.ip, 40, 3600e3, "Too many tries. Please wait a little and try again.");
  const id = K.inviteId(String(p.t || ""));
  const inv = K.checkInvite(await db().get("invites", id), ctx.now);
  return { name: inv.name, company: inv.company, quoteMax: K.QUOTE_MAX };
}

export async function submit(p, ctx) {
  await limit("kind-submit:" + ctx.ip, 10, 3600e3, "Too many tries. Please wait a little and try again.");
  const t = String(p.t || ""), id = K.inviteId(t);
  await limit("kind-link:" + id, 12, 3600e3, "Too many tries with this link. Please wait a little and try again.");
  // bots: the hidden field gets filled, or the form comes back impossibly fast
  if (p.website) return { ok: true };
  if (!(Number(p.elapsed) >= K.MIN_FILL_MS)) throw new HttpError(400, "That was quick! Read it over once, then send it again.");
  const inv = K.checkInvite(await db().get("invites", id), ctx.now);
  if (p.consent !== true) throw new HttpError(400, "Tick the box to say Charles can show this on his site.");
  const words = K.cleanWords(p);
  const photo = K.cleanPhoto(p.photo);
  const sub = await K.saveSubmission(words, { source: "invite", inviteId: id, invitedAs: { name: inv.name, company: inv.company }, photo }, ctx.now);
  const clash = await K.useInvite(id, sub.id, ctx.now);
  if (clash) { await db().del("submissions", sub.id); K.checkInvite(clash, ctx.now); }
  try {
    await sendEmail({
      to: config.adminEmail,
      subject: "Kind words from " + words.name + (words.company ? " (" + words.company + ")" : ""),
      text: words.name + (words.role || words.company ? ", " + [words.role, words.company].filter(Boolean).join(", ") : "") + " wrote:\n\n" + words.quote +
        "\n\n" + (words.showName ? "They're happy for their name to be shown." : "They'd rather their name wasn't shown.") + (photo ? " They added a photo." : "") +
        "\n\nNothing is on the site yet. Open Backstage to approve, edit or hide it:\n" + (ctx.origin || config.origins[0]) + "/backstage",
    });
  } catch (e) { console.error("[kind] email", e.message); }
  return { ok: true, firstName: words.name.split(" ")[0] };
}

// ---------------------------------------------------------------- Backstage
export async function list(_p, ctx) {
  const [words, invites] = await Promise.all([K.all(ctx.now), K.invites(ctx.now)]);
  return { words: words.filter((w) => !w.deletedAt), invites, limits: { quote: K.QUOTE_MAX, field: K.FIELD_MAX, inviteDays: K.INVITE_DAYS } };
}

export async function invite(p, ctx) {
  await limit("kind-invite", 30, 864e5, "That's a lot of invites for one day. Try again tomorrow.");
  const inv = await K.createInvite(p, ctx.now);
  const link = (ctx.origin || config.origins[0]) + "/kind-words?t=" + inv.token;
  return { link, invite: { id: inv.id, name: inv.name, company: inv.company, createdAt: inv.createdAt, expiresAt: inv.expiresAt, usedAt: null, state: "open" } };
}

export async function revoke(p) {
  const id = String(p.id || "");
  if (!(await db().get("invites", id))) throw new HttpError(404, "That link isn't there any more.");
  await db().merge("invites", id, { revokedAt: Date.now() });
  return { ok: true };
}

// Quotes clients send you directly (by WhatsApp, email…)
export async function add(p, ctx) {
  const sub = await K.saveSubmission(K.cleanWords(p), { source: "manual", inviteId: null, invitedAs: null, photo: null }, ctx.now);
  return { id: sub.id };
}

const publishing = () => limit("kind-publish", 30, 3600e3, "That's a lot of changes for one hour. Give it a little while.");
export async function approve(p, ctx) { await publishing(ctx); return K.approve(p.id, ctx.now); }
export async function edit(p, ctx) { await publishing(ctx); return K.edit(p.id, p, ctx.now); }
export async function hide(p, ctx) { await publishing(ctx); return K.hide(p.id, ctx.now); }
export async function remove(p, ctx) { await publishing(ctx); return K.hide(p.id, ctx.now, { bin: true }); }
export async function feature(p, ctx) { await publishing(ctx); return K.feature(p.id, !!p.on, ctx.now); }
export async function restore(p) { return K.restore(p.id); }
export async function bin(_p, ctx) { return { words: (await K.all(ctx.now)).filter((w) => w.deletedAt) }; }
