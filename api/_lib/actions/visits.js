// Backstage's Visitors app, and the two calls every public page makes.
import { db } from "../db.js";
import { limit } from "../limit.js";
import * as V from "../visits.js";
import * as D from "../digest.js";

export async function hit(p, ctx) {
  await limit("visit:" + ctx.ip, 300, 3600e3, "Slow down a little.");
  return V.hit(p, ctx);
}
export const beat = (p, ctx) => V.beat(p, ctx);
export async function goal(p, ctx) {
  await limit("goal:" + ctx.ip, 120, 3600e3, "Slow down a little.");
  return V.goal(p, ctx);
}

// The numbers for a range, worked out at most once a minute
export async function stats(p, ctx) {
  const range = ["today", "7d", "30d"].includes(p.range) ? p.range : "today";
  const cached = await db().get("cache", "visits-" + range);
  if (cached && !p.fresh && ctx.now - cached.at < 60e3) return { ...cached.data, live: await V.liveNow(ctx.now) };
  const data = await V.stats(range, ctx.now);
  await db().set("cache", "visits-" + range, { at: ctx.now, data });
  return data;
}
export async function live(_p, ctx) { return { live: await V.liveNow(ctx.now), at: ctx.now }; }

// the weekly email: on or off, and "send me one now"
export const digestGet = () => D.settings();
export const digestSet = (p) => D.setOn(p.on !== false);
export async function digestSend(_p, ctx) {
  await limit("digest-now", 4, 3600e3, "That's a few already. Try again in a while.");
  return D.sendNow(ctx.now);
}
