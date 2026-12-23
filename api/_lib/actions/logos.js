// Backstage's Logo wall app.
import { current, bin, publishLogos, history, MAX_LOGOS, MAX_UPLOADS, H_MIN, H_MAX } from "../logos.js";
import { limit } from "../limit.js";

export async function get(_p, ctx) {
  const [clients, binned, past] = await Promise.all([current(), bin(ctx.now), history()]);
  return { clients, bin: binned, history: past, limits: { logos: MAX_LOGOS, uploads: MAX_UPLOADS, hMin: H_MIN, hMax: H_MAX } };
}

export async function save(p, ctx) {
  await limit("logos-save", 20, 3600e3, "That's a lot of changes for one hour. Give it a little while.");
  return publishLogos(p.items, { now: ctx.now });
}

