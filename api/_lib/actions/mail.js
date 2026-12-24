// The contact form (public, with JavaScript) and Backstage's Mailbox app.
import * as M from "../mail.js";

export async function send(p, ctx) { return M.receive(p, ctx, { viaScript: true }); }

export async function list(_p, ctx) {
  const rows = await M.all(ctx.now);
  return { messages: rows.filter((m) => !m.deletedAt) };
}
export async function flag(p) { return { message: await M.setFlags(p.id, p) }; }
export async function remove(p) { return { message: await M.setFlags(p.id, { deleted: true }) }; }
export async function restore(p) { return { message: await M.setFlags(p.id, { deleted: false }) }; }
export async function bin(_p, ctx) { return { messages: (await M.all(ctx.now)).filter((m) => m.deletedAt) }; }
