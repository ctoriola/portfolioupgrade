// What the desktop needs on opening: badge counts for each app.
import { db } from "../db.js";
import { liveNow } from "../visits.js";

export async function summary(_p, ctx) {
  const [messages, invites, notes, logos, live, guests] = await Promise.all([
    db().list("messages", { limit: 300 }),
    db().list("submissions", { limit: 300 }),
    db().list("notes", { limit: 300 }),
    db().list("logoBin", { limit: 200 }),
    liveNow(ctx ? ctx.now : Date.now()).catch(() => []),
    db().list("guestbook", { where: ["status", "==", "pending"], limit: 200 }),
  ]);
  return {
    live: live.length,
    unread: messages.filter((m) => !m.read && !m.deletedAt && !m.spam && !m.archived).length,
    pending: invites.filter((s) => s.status === "pending" && !s.deletedAt).length,
    guests: guests.length,
    bin: notes.filter((n) => n.deletedAt).length + logos.length + invites.filter((s) => s.deletedAt).length + messages.filter((m) => m.deletedAt).length,
  };
}
