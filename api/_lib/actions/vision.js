// Backstage's Vision board app: private, never published.
import { limit } from "../limit.js";
import * as V from "../vision.js";

export const get = (_p, ctx) => V.get(ctx.now);
export async function save(p, ctx) {
  await limit("vision-save", 1500, 3600e3, "That's a lot of saving for one hour. Give it a minute.");
  await V.save(p, ctx.now);
  return V.get(ctx.now);
}
export async function photo(p, ctx) {
  await limit("vision-photo", 40, 3600e3, "That's a lot of photos for one hour.");
  return V.addPhoto(p, ctx.now);
}
export const photoGet = (p) => V.getPhoto(p);
export async function seal(p, ctx) {
  await limit("vision-seal", 10, 864e5);
  return V.seal(p, ctx.now);
}
