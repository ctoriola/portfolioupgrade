// The guestbook: signing it (public, on the About page) and Backstage's app.
import { limit } from "../limit.js";
import * as G from "../guestbook.js";

export async function sign(p, ctx) {
  await limit("guest-try:" + ctx.ip, 30, 3600e3, "Too many tries. Please wait a little and try again.");
  return G.sign(p, ctx, () => limit("guest:" + ctx.ip, 3, 864e5, "You've signed three times today. Thank you! Come back tomorrow."));
}
export async function list() { return { guests: await G.all() }; }
export const approve = (p, ctx) => G.approve(p.id, ctx.now);
export const hide = (p, ctx) => G.hide(p.id, ctx.now);
export const bin = (p, ctx) => G.hide(p.id, ctx.now, { bin: true });
