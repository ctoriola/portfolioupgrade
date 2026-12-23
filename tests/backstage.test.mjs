// Backstage server tests: node --test tests/
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Readable } from "node:stream";

Object.assign(process.env, {
  NODE_ENV: "test", DB_DRIVER: "memory", EMAIL_DRIVER: "console", INSECURE_COOKIES: "1",
  ADMIN_EMAIL: "owner@example.com", SESSION_SECRET: "s".repeat(40), CODE_SECRET: "c".repeat(40),
  ALLOWED_ORIGINS: "https://www.charlestoriola.com,http://localhost:8080",
});

const { default: handler } = await import("../api/rpc.js");
const { resetMemoryDb, db } = await import("../api/_lib/db.js");
const { outbox } = await import("../api/_lib/email.js");
const { readBlock, replaceBlock } = await import("../api/_lib/markers.js");
const render = await import("../api/_lib/render.js");
const { makeSession, COOKIE } = await import("../api/_lib/session.js");
const { config } = await import("../api/_lib/config.js");
const github = await import("../api/_lib/github.js");

const ORIGIN = "https://www.charlestoriola.com";
let ipCounter = 0;

async function call(action, payload = {}, { cookie = "", origin = ORIGIN, method = "POST", ip } = {}) {
  const req = Readable.from([Buffer.from(JSON.stringify({ action, payload }))]);
  req.method = method;
  req.headers = { origin, cookie, "x-forwarded-for": ip || "10.0.0." + (++ipCounter) };
  req.socket = { remoteAddress: "127.0.0.1" };
  const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } };
  await handler(req, res);
  const set = [].concat(res.headers["set-cookie"] || []);
  return { status: res.statusCode, data: JSON.parse(res.body), cookies: set };
}
const lastCode = () => /code is (\d{6})/.exec(outbox().at(-1).text)[1];
const cookieFrom = (r) => r.cookies.map((c) => c.split(";")[0]).join("; ");

beforeEach(() => { resetMemoryDb(); outbox().length = 0; });

// ---------------------------------------------------------------- pages and data
test("data files render exactly the HTML that is in the pages today", () => {
  const about = fs.readFileSync("about.html", "utf8"), home = fs.readFileSync("index.html", "utf8");
  const status = JSON.parse(fs.readFileSync("data/status.json", "utf8"));
  const clients = JSON.parse(fs.readFileSync("data/clients.json", "utf8"));
  const testimonials = JSON.parse(fs.readFileSync("data/testimonials.json", "utf8"));
  assert.equal(render.renderStatusAbout(status), readBlock(about, "status-about"));
  assert.equal(render.renderStatusHome(status), readBlock(home, "status-home"));
  assert.equal(render.renderClients(clients), readBlock(home, "clients"));
  assert.equal(render.renderTestimonials(testimonials), readBlock(home, "testimonials"));
});

test("markers: replace only the inside, and refuse a missing or doubled marker", () => {
  const html = "a<!-- data:x -->old<!-- /data:x -->b";
  assert.equal(replaceBlock(html, "x", "new"), "a<!-- data:x -->new<!-- /data:x -->b");
  assert.throws(() => replaceBlock(html, "y", "z"));
  assert.throws(() => replaceBlock(html + html, "x", "z"));
});

test("status wording for each state, and text is escaped", () => {
  assert.match(render.renderStatusAbout({ state: "booked", until: "2027-01-20", note: "" }), /Booked until 20 January/);
  assert.match(render.renderStatusAbout({ state: "heads-down", note: "<b>x</b>" }), /&lt;b&gt;x&lt;\/b&gt;/);
});

// ---------------------------------------------------------------- the endpoint
test("only POST, only from our own pages, only known actions", async () => {
  assert.equal((await call("auth.me", {}, { method: "GET" })).status, 405);
  assert.equal((await call("auth.me", {}, { origin: "https://evil.example" })).status, 403);
  assert.equal((await call("nope")).status, 404);
});

// ---------------------------------------------------------------- login
test("a code is emailed to the owner only; other addresses get the same reply and no email", async () => {
  const other = await call("auth.sendCode", { email: "someone@else.com" });
  assert.equal(other.status, 200); assert.equal(outbox().length, 0);
  const mine = await call("auth.sendCode", { email: " Owner@Example.com " });
  assert.equal(mine.status, 200); assert.equal(outbox().length, 1);
  assert.equal(outbox()[0].to, "owner@example.com");
  assert.match(outbox()[0].subject, /^Your Backstage code: \d{6}$/);
});

test("the right code signs in once; the session works; reusing the code fails", async () => {
  await call("auth.sendCode", { email: "owner@example.com" });
  const code = lastCode();
  const ok = await call("auth.verifyCode", { email: "owner@example.com", code });
  assert.equal(ok.status, 200);
  assert.ok(ok.cookies[0].includes("HttpOnly") && ok.cookies[0].includes("SameSite=Strict"));
  const me = await call("auth.me", {}, { cookie: cookieFrom(ok) });
  assert.deepEqual([me.data.signedIn, me.data.email], [true, "owner@example.com"]);
  const again = await call("auth.verifyCode", { email: "owner@example.com", code });
  assert.equal(again.status, 401);
});

test("five wrong codes kill the code, even if the right one comes next", async () => {
  await call("auth.sendCode", { email: "owner@example.com" });
  const code = lastCode();
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await call("auth.verifyCode", { email: "owner@example.com", code: wrong })).status, 401);
  assert.equal((await call("auth.verifyCode", { email: "owner@example.com", code })).status, 401);
});

test("an expired code fails", async () => {
  await call("auth.sendCode", { email: "owner@example.com" });
  const code = lastCode();
  const rows = await db().list("authCodes");
  await db().merge("authCodes", rows[0].id, { expires: Date.now() - 1 });
  assert.equal((await call("auth.verifyCode", { email: "owner@example.com", code })).status, 401);
});

test("asking again within 30 seconds is refused", async () => {
  const ip = "10.9.9.9";
  assert.equal((await call("auth.sendCode", { email: "owner@example.com" }, { ip })).status, 200);
  assert.equal((await call("auth.sendCode", { email: "owner@example.com" }, { ip })).status, 429);
});

test("a tampered or expired session cookie is refused", async () => {
  const good = makeSession("owner@example.com");
  const [payload, sig] = good.split(".");
  const forged = Buffer.from(JSON.stringify({ e: "owner@example.com", x: Date.now() + 9e9 })).toString("base64url") + "." + sig;
  assert.equal((await call("auth.me", {}, { cookie: COOKIE + "=" + forged })).data.signedIn, false);
  const old = makeSession("owner@example.com", Date.now() - 8 * 864e5);
  assert.equal((await call("auth.me", {}, { cookie: COOKIE + "=" + old })).data.signedIn, false);
  assert.equal((await call("auth.me", {}, { cookie: COOKIE + "=" + good })).data.signedIn, true);
  assert.ok(payload);
});

test("sign out clears the cookie", async () => {
  const r = await call("auth.signOut");
  assert.match(r.cookies[0], /Max-Age=0/);
});

// ---------------------------------------------------------------- publishing
test("commitFiles builds one commit and only moves the branch at the very end", async () => {
  Object.assign(config.github, { token: "t", repo: "o/r", branch: "main" });
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const path = url.replace("https://api.github.com/repos/o/r", ""), method = init.method || "GET";
    calls.push(method + " " + path);
    const json = (v) => ({ ok: true, status: 200, json: async () => v });
    if (path === "/git/ref/heads/main") return json({ object: { sha: "p1" } });
    if (path === "/git/commits/p1") return json({ tree: { sha: "t1" } });
    if (path === "/git/blobs") return json({ sha: "b" + calls.length });
    if (path === "/git/trees") return json({ sha: "t2" });
    if (path === "/git/commits") return json({ sha: "c2" });
    if (path === "/git/refs/heads/main") return json({});
    return { ok: false, status: 404, json: async () => ({}) };
  };
  try {
    const out = await github.commitFiles([{ path: "a.html", content: "x" }, { path: "data/b.json", content: "{}" }], "msg");
    assert.equal(out.sha, "c2");
    assert.equal(calls.at(-1), "PATCH /git/refs/heads/main");
    assert.equal(calls.filter((c) => c === "POST /git/blobs").length, 2);
    // a failure before the end leaves the branch alone
    calls.length = 0;
    globalThis.fetch = async (url, init = {}) => {
      const path = url.replace("https://api.github.com/repos/o/r", ""); calls.push((init.method || "GET") + " " + path);
      if (path === "/git/trees") return { ok: false, status: 500, json: async () => ({}) };
      if (path === "/git/ref/heads/main") return { ok: true, status: 200, json: async () => ({ object: { sha: "p1" } }) };
      if (path === "/git/commits/p1") return { ok: true, status: 200, json: async () => ({ tree: { sha: "t1" } }) };
      return { ok: true, status: 200, json: async () => ({ sha: "b" }) };
    };
    await assert.rejects(github.commitFiles([{ path: "a.html", content: "x" }], "msg"));
    assert.ok(!calls.some((c) => c.startsWith("PATCH")));
  } finally { globalThis.fetch = realFetch; Object.assign(config.github, { token: "", repo: "", branch: "" }); }
});

// ---------------------------------------------------------------- Firestore sign-in
test("Firestore driver signs a valid Google token request with the service account key", async () => {
  const crypto = await import("node:crypto");
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  // pasted the way the JSON file shows it: in quotes, with literal \n
  process.env.FIREBASE_PRIVATE_KEY = JSON.stringify(pem);
  const fresh = await import("../api/_lib/config.js?pk=" + Date.now());
  assert.equal(fresh.config.firebase.privateKey, pem);

  Object.assign(config, { dbDriver: "firestore" });
  Object.assign(config.firebase, { projectId: "demo", clientEmail: "bot@demo.iam.gserviceaccount.com", privateKey: pem });
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    seen.push(url);
    if (url === "https://oauth2.googleapis.com/token") {
      const jwt = new URLSearchParams(init.body).get("assertion");
      const [h, p, sig] = jwt.split(".");
      assert.ok(crypto.createVerify("RSA-SHA256").update(h + "." + p).verify(publicKey, Buffer.from(sig, "base64url")));
      const claims = JSON.parse(Buffer.from(p, "base64url"));
      assert.equal(claims.iss, "bot@demo.iam.gserviceaccount.com");
      assert.equal(claims.scope, "https://www.googleapis.com/auth/datastore");
      return { ok: true, status: 200, json: async () => ({ access_token: "tok", expires_in: 3600 }) };
    }
    assert.equal(init.headers.Authorization, "Bearer tok");
    return { ok: false, status: 404, json: async () => ({}) };
  };
  try {
    const { db: dbFresh } = await import("../api/_lib/db.js?fs=" + Date.now());
    assert.equal(await dbFresh().get("x", "y"), null);
    assert.equal(await dbFresh().get("x", "z"), null);
    assert.equal(seen.filter((u) => u.includes("oauth2")).length, 1); // token reused
    assert.ok(seen[1].startsWith("https://firestore.googleapis.com/v1/projects/demo/databases/(default)/documents/x/"));
  } finally { globalThis.fetch = realFetch; Object.assign(config, { dbDriver: "memory" }); }
});

// ---------------------------------------------------------------- desktop: notes and badges
const signedIn = () => COOKIE + "=" + makeSession("owner@example.com");

test("admin actions refuse anyone without a session", async () => {
  for (const a of ["desk.summary", "notes.list", "notes.save", "notes.remove", "notes.bin", "notes.emptyBin"]) {
    const r = await call(a, { text: "x" });
    assert.equal(r.status, 401, a);
  }
});

test("notes: create, edit, move, bin, restore, empty; input is cleaned up", async () => {
  const c = { cookie: signedIn() };
  const made = await call("notes.save", { text: "Call FIPCO", color: "purple", x: 7, y: -2 }, c);
  assert.equal(made.status, 200);
  const n = made.data.note;
  assert.deepEqual([n.color, n.x, n.y], ["yellow", 1, 0]); // unknown colour -> yellow, position clamped
  const long = await call("notes.save", { id: n.id, text: "z".repeat(5000), color: "pink", x: 0.4, y: 0.3 }, c);
  assert.equal(long.data.note.text.length, 2000);
  assert.equal((await call("notes.list", {}, c)).data.notes.length, 1);
  await call("notes.remove", { id: n.id }, c);
  assert.equal((await call("notes.list", {}, c)).data.notes.length, 0);
  assert.equal((await call("notes.bin", {}, c)).data.notes.length, 1);
  assert.equal((await call("desk.summary", {}, c)).data.bin, 1);
  assert.equal((await call("notes.save", { id: n.id, text: "edit in bin" }, c)).status, 404);
  await call("notes.restore", { id: n.id }, c);
  assert.equal((await call("notes.list", {}, c)).data.notes[0].color, "pink");
  await call("notes.remove", { id: n.id }, c);
  assert.equal((await call("notes.emptyBin", {}, c)).data.removed, 1);
  assert.equal((await call("notes.bin", {}, c)).data.notes.length, 0);
});

test("the bin forgets notes after 30 days, and there's a cap of 40 notes", async () => {
  const c = { cookie: signedIn() };
  const old = (await call("notes.save", { text: "old" }, c)).data.note;
  await call("notes.remove", { id: old.id }, c);
  await db().merge("notes", old.id, { deletedAt: Date.now() - 31 * 864e5 });
  assert.equal((await call("notes.bin", {}, c)).data.notes.length, 0);
  assert.equal(await db().get("notes", old.id), null);
  for (let i = 0; i < 40; i++) await db().set("notes", "n" + i, { text: "", color: "yellow", x: 0, y: 0, createdAt: i, deletedAt: null });
  assert.equal((await call("notes.save", { text: "one too many" }, c)).status, 400);
});

test("badges count unread messages and pending testimonials", async () => {
  await db().set("messages", "m1", { read: false });
  await db().set("messages", "m2", { read: true });
  await db().set("submissions", "s1", { status: "pending" });
  const r = await call("desk.summary", {}, { cookie: signedIn() });
  assert.deepEqual([r.data.unread, r.data.pending], [1, 1]);
});
