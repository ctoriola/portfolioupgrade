// What the desktop needs on opening: badge counts for each app.
import { db } from "../db.js";

export async function summary() {
  const [messages, invites, notes] = await Promise.all([
    db().list("messages", { limit: 300 }),
    db().list("submissions", { limit: 300 }),
    db().list("notes", { limit: 300 }),
  ]);
  return {
    unread: messages.filter((m) => !m.read && !m.deletedAt).length,
    pending: invites.filter((s) => s.status === "pending").length,
    bin: notes.filter((n) => n.deletedAt).length,
    staged: 0, // the publish tray arrives with the rocket (Phase H)
  };
}
