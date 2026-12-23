// Is everything Backstage needs reachable? Answers yes/no per service, nothing more.
import { config } from "../config.js";
import { db } from "../db.js";
import { emailReady } from "../email.js";
import { githubReady } from "../github.js";
import { limit } from "../limit.js";

const check = async (fn) => { try { return !!(await fn()); } catch { return false; } };

export async function health(_p, ctx) {
  await limit("health-ip:" + ctx.ip, 20, 3600e3);
  const secrets = !!config.adminEmail && config.sessionSecret.length >= 32 && config.codeSecret.length >= 32;
  const [database, email, github] = await Promise.all([check(() => db().ping()), check(emailReady), check(githubReady)]);
  return { ok: secrets && database && email && github, secrets, database, email, github };
}
