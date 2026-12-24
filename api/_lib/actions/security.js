// Backstage's padlock: recent sign-ins, and signing out other devices.
import { makeSession, sessionCookie } from "../session.js";
import * as S from "../security.js";

export async function get(_p, ctx) {
  return { signins: await S.signins(10), issued: ctx.session.issued, notBefore: await S.notBefore(ctx.now) };
}

// Ends every other session; this device gets a fresh one so it stays signed in
export async function signOutOthers(_p, ctx) {
  await S.endOtherSessions(ctx.now);
  ctx.setCookie(sessionCookie(makeSession(ctx.session.email, ctx.now + 1)));
  return { ok: true, notBefore: ctx.now };
}
