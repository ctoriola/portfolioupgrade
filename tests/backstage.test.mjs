// Backstage server tests: node --test tests/
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { execFileSync } from "node:child_process";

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

async function call(action, payload = {}, { cookie = "", origin = ORIGIN, method = "POST", ip, headers = {} } = {}) {
  const req = Readable.from([Buffer.from(JSON.stringify({ action, payload }))]);
  req.method = method;
  req.headers = { origin, cookie, "x-forwarded-for": ip || "10.0.0." + (++ipCounter), ...headers };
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

// ---------------------------------------------------------------- status light
const statusLib = await import("../api/_lib/status.js");
const { renderAvailability } = render;

// A stand-in for GitHub's git API that keeps real history in memory
function fakeGitHub(files) {
  let n = 0; const id = (p) => p + (++n);
  const trees = { t0: { ...files } }, commits = { c0: { tree: "t0", parents: [], message: "start" } }, blobs = {};
  const repo = { head: "c0", trees, commits, blobs, beforePatch: null, patches: 0 };
  const ok = (v) => ({ ok: true, status: 200, json: async () => v });
  const no = (s) => ({ ok: false, status: s, json: async () => ({}) });
  repo.fetch = async (url, init = {}) => {
    const u = new URL(url), p = u.pathname.replace("/repos/o/r", ""), m = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    if (m === "GET" && p === "/git/ref/heads/main") return ok({ object: { sha: repo.head } });
    if (m === "GET" && p.startsWith("/git/commits/")) { const c = commits[p.split("/").pop()]; return c ? ok({ tree: { sha: c.tree } }) : no(404); }
    if (m === "GET" && p.startsWith("/contents/")) {
      const ref = u.searchParams.get("ref"), sha = ref === "main" ? repo.head : ref;
      const f = trees[commits[sha].tree][decodeURIComponent(p.slice(10))];
      return f == null ? no(404) : ok({ content: Buffer.from(f).toString("base64") });
    }
    if (m === "POST" && p === "/git/blobs") { const s = id("b"); blobs[s] = body.encoding === "base64" ? Buffer.from(body.content, "base64").toString() : body.content; return ok({ sha: s }); }
    if (m === "POST" && p === "/git/trees") { const s = id("t"); trees[s] = { ...trees[body.base_tree] }; body.tree.forEach((e) => { trees[s][e.path] = blobs[e.sha]; }); return ok({ sha: s }); }
    if (m === "POST" && p === "/git/commits") { const s = id("c"); commits[s] = { tree: body.tree, parents: body.parents, message: body.message }; return ok({ sha: s }); }
    if (m === "PATCH" && p === "/git/refs/heads/main") {
      if (repo.beforePatch) { const f = repo.beforePatch; repo.beforePatch = null; f(); }
      if (commits[body.sha].parents[0] !== repo.head && !body.force) return no(422);
      repo.head = body.sha; repo.patches++; return ok({});
    }
    return no(404);
  };
  repo.file = (path) => trees[commits[repo.head].tree][path];
  // someone else commits straight to the branch
  repo.otherCommit = (path, content) => { const t = id("t"); trees[t] = { ...trees[commits[repo.head].tree], [path]: content }; const c = id("c"); commits[c] = { tree: t, parents: [repo.head], message: "other" }; repo.head = c; };
  return repo;
}
const siteFiles = () => Object.fromEntries(["data/status.json", "data/clients.json", "data/testimonials.json", "data/spotlight.json", "data/guestbook.json", "about.html", "art.html", "index.html", "llms.txt"].map((f) => [f, fs.readFileSync(f, "utf8")]));
async function withGitHub(fn, files = siteFiles()) {
  const repo = fakeGitHub(files);
  const realFetch = globalThis.fetch;
  Object.assign(config.github, { token: "t", repo: "o/r", branch: "main" });
  globalThis.fetch = repo.fetch;
  try { await fn(repo); } finally { globalThis.fetch = realFetch; Object.assign(config.github, { token: "", repo: "", branch: "" }); }
}
const day = (n) => statusLib.abujaToday(Date.now() + n * 864e5);

test("llms.txt's Availability line (written by build_seo.py) matches the server's wording", () => {
  const llms = fs.readFileSync("llms.txt", "utf8"), st = JSON.parse(fs.readFileSync("data/status.json", "utf8"));
  assert.equal(/^Availability: .*$/m.exec(llms)[0], renderAvailability(st));
  // and for every state, by running the Python copy of the wording directly
  const py = fs.readFileSync("scripts/build_seo.py", "utf8");
  const fn = /^_MONTHS = .*$/m.exec(py)[0] + "\n" + /^def _availability\(s\):\n(?:    .*\n)+/m.exec(py)[0];
  for (const s of [{ state: "open", until: null, note: "" }, { state: "booked", until: "2027-01-20", note: "One slot left." },
    { state: "heads-down", until: null, note: "Back in March" }, { state: "break", until: "2027-01-05", note: "" }]) {
    const out = execFileSync("python3", ["-c", "import json, re, sys\n" + fn + "\nprint(_availability(json.loads(sys.argv[1])))", JSON.stringify(s)], { encoding: "utf8" }).trim();
    assert.equal(out, renderAvailability(s), s.state);
  }
});

test("On a break: dated like Booked, its own wording everywhere", () => {
  const s = { state: "break", until: "2027-01-05", note: "Family time" };
  assert.equal(render.statusLabel(s), "On a break until 5 January");
  assert.equal(render.renderStatusAbout(s), '<p class="status is-break"><i></i><span>On a break until 5 January · Family time · <span data-abuja-time>--:--</span> in Abuja (WAT, GMT+1)</span></p>');
  assert.match(render.renderStatusHome(s), /On a break until 5 January, from Abuja \(WAT, GMT\+1\)\. Email still reaches me, and I'll reply when I'm back\./);
  assert.equal(renderAvailability(s), "Availability: On a break until 5 January 2027; enquiries are welcome and will be answered after that. Family time.");
  assert.throws(() => statusLib.clean({ state: "break" }), /last day of your break/);
  assert.equal(statusLib.clean({ state: "break", until: day(2) }).until, day(2));
});

test("status input is checked: state, date, note", () => {
  assert.throws(() => statusLib.clean({ state: "busy" }), /Pick Open/);
  assert.throws(() => statusLib.clean({ state: "booked" }), /date/);
  assert.throws(() => statusLib.clean({ state: "booked", until: "2027-02-30" }), /date/);
  assert.throws(() => statusLib.clean({ state: "booked", until: day(-1) }), /passed/);
  assert.throws(() => statusLib.clean({ state: "booked", until: day(800) }), /two years/);
  assert.throws(() => statusLib.clean({ state: "open", note: "x".repeat(91) }), /90/);
  assert.deepEqual(statusLib.clean({ state: "heads-down", until: day(3), note: "  Back\n in   March " }), { state: "heads-down", until: null, note: "Back in March" });
  assert.equal(statusLib.clean({ state: "booked", until: day(0) }).until, day(0));
});

test("status.set publishes one commit touching only the status bits of four files", async () => {
  await withGitHub(async (repo) => {
    const before = siteFiles();
    const until = day(20);
    const r = await call("status.set", { state: "booked", until, note: "One slot left for February" }, { cookie: signedIn() });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(repo.patches, 1);
    assert.match(repo.commits[repo.head].message, /^Backstage: status is now Booked until \d+ \w+ \(One slot left for February\)$/);
    assert.deepEqual(JSON.parse(repo.file("data/status.json")), { state: "booked", until, note: "One slot left for February" });
    const about = repo.file("about.html");
    assert.match(about, /<p class="status is-booked"><i><\/i><span>Booked until \d+ \w+ · One slot left for February · <span data-abuja-time>/);
    // outside the markers, every file is byte for byte what it was
    const strip = (h) => h.replace(/<!-- data:(status-about|status-home) -->[\s\S]*?<!-- \/data:\1 -->/g, "").replace(/^Availability: .*$/m, "");
    for (const f of ["about.html", "index.html", "llms.txt"]) assert.equal(strip(repo.file(f)), strip(before[f]), f);
    assert.match(repo.file("index.html"), /Booked until \d+ \w+ and planning what comes next/);
    assert.match(repo.file("llms.txt"), /^Availability: Booked until \d+ \w+ \d{4}; enquiries for work after that are welcome\. One slot left for February\.$/m);
    // history, and the app reads it back
    const g = await call("status.get", {}, { cookie: signedIn() });
    assert.equal(g.data.status.state, "booked");
    assert.match(g.data.history[0].summary, /^Booked until .* · One slot left for February$/);
    // the same again changes nothing
    const again = await call("status.set", { state: "booked", until, note: "One slot left for February" }, { cookie: signedIn() });
    assert.equal(again.data.unchanged, true); assert.equal(repo.patches, 1);
  });
});

test("if someone else commits mid-publish, Backstage starts again on top of their commit", async () => {
  await withGitHub(async (repo) => {
    repo.beforePatch = () => repo.otherCommit("about.html", repo.file("about.html").replace("Hi, I'm Charles Toriola.", "Hi, I'm Charles Toriola!"));
    const r = await call("status.set", { state: "heads-down", note: "" }, { cookie: signedIn() });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const about = repo.file("about.html");
    assert.ok(about.includes("Hi, I'm Charles Toriola!"), "the other change survived");
    assert.ok(about.includes('class="status is-heads-down"'), "and so did ours");
  });
});

test("the daily job flips a past booking back to Open, and leaves everything else alone", async () => {
  await withGitHub(async (repo) => {
    const put = (s) => repo.otherCommit("data/status.json", JSON.stringify(s));
    put({ state: "booked", until: day(0), note: "" });
    assert.equal((await statusLib.revertIfDue()).changed, false); // booked through today
    put({ state: "heads-down", until: null, note: "" });
    assert.equal((await statusLib.revertIfDue()).changed, false);
    put({ state: "break", until: day(0), note: "" });
    assert.equal((await statusLib.revertIfDue()).changed, false); // last day off is today
    put({ state: "break", until: day(-1), note: "" });
    assert.equal((await statusLib.revertIfDue()).changed, true);
    assert.match(repo.commits[repo.head].message, /the break ended/);
    put({ state: "booked", until: day(-1), note: "x" });
    const out = await statusLib.revertIfDue();
    assert.equal(out.changed, true);
    assert.deepEqual(JSON.parse(repo.file("data/status.json")), { state: "open", until: null, note: "" });
    assert.match(repo.commits[repo.head].message, /Back to Open automatically/);
    assert.ok(repo.file("about.html").includes('<p class="status"><i></i><span>Open to contract and freelance work'));
  });
});

test("the daily job checks CRON_SECRET when one is set", async () => {
  const { default: cron } = await import("../api/cron.js");
  const run = async (auth) => {
    const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
    await cron({ headers: auth ? { authorization: auth } : {}, socket: { remoteAddress: "1.2.3.4" } }, res);
    return res.statusCode;
  };
  config.cronSecret = "s3cret";
  try {
    assert.equal(await run(), 401);
    assert.equal(await run("Bearer nope"), 401);
    await withGitHub(async () => { assert.equal(await run("Bearer s3cret"), 200); });
  } finally { config.cronSecret = ""; }
});

// ---------------------------------------------------------------- logo wall
const logosLib = await import("../api/_lib/logos.js");
const { imageInfo } = await import("../api/_lib/images.js");
const wallNow = () => JSON.parse(fs.readFileSync("data/clients.json", "utf8"));
const asItems = (list) => list.map((c) => ({ name: c.name, h: c.h, src: c.src }));
const webp = fs.readFileSync("assets/img/clients/tog.webp");

test("logo wall: add, reorder, resize and take down in one commit; the image goes in too", async () => {
  await withGitHub(async (repo) => {
    const wall = asItems(wallNow());
    const tog = wall.find((c) => c.name.startsWith("TOG"));
    const items = [{ name: "Outbid", h: 44, upload: { base64: webp.toString("base64") } }]
      .concat(wall.filter((c) => c !== tog).reverse().map((c, i) => (i === 0 ? { ...c, h: c.h + 4 } : c)));
    const r = await call("logos.save", { items }, { cookie: signedIn() });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(repo.patches, 1);
    assert.match(repo.commits[repo.head].message, /^Backstage: logo wall \(added Outbid; took down TOG \(Temple of Glory\); new order; resized or renamed\)$/);
    const list = JSON.parse(repo.file("data/clients.json"));
    assert.equal(list.length, wall.length);
    assert.match(list[0].src, /^\/assets\/img\/clients\/outbid-[a-z0-9]+\.webp$/);
    assert.deepEqual([list[0].width, list[0].height, list[0].h], [120, 120, 44]);
    assert.equal(repo.file(list[0].src.slice(1)), webp.toString(), "the image file is in the commit, byte for byte");
    // the row in index.html is exactly what the list renders, and nothing else moved
    assert.equal(readBlock(repo.file("index.html"), "clients"), render.renderClients(list));
    const strip = (h) => h.replace(/<!-- data:clients -->[\s\S]*?<!-- \/data:clients -->/, "");
    assert.equal(strip(repo.file("index.html")), strip(fs.readFileSync("index.html", "utf8")));
    // TOG waits in the bin and comes back from there
    const g = await call("logos.get", {}, { cookie: signedIn() });
    assert.deepEqual(g.data.bin.map((b) => b.name), [tog.name]);
    assert.equal((await call("desk.summary", {}, { cookie: signedIn() })).data.bin, 1);
    assert.match(g.data.history[0].summary, /^Added Outbid/);
    const onWall = JSON.parse(repo.file("data/clients.json"));
    const back = await call("logos.save", { items: asItems(onWall).concat([{ name: tog.name, h: tog.h, src: g.data.bin[0].src }]) }, { cookie: signedIn() });
    assert.equal(back.status, 200, JSON.stringify(back.data));
    const after = JSON.parse(repo.file("data/clients.json"));
    assert.equal(after.at(-1).src, tog.src);
    assert.equal((await call("logos.get", {}, { cookie: signedIn() })).data.bin.length, 0);
    // saving the same wall again changes nothing
    const same = await call("logos.save", { items: asItems(after) }, { cookie: signedIn() });
    assert.equal(same.data.unchanged, true); assert.equal(repo.patches, 2);
  });
});

test("logo wall refuses what it shouldn't publish", async () => {
  await withGitHub(async (repo) => {
    const wall = asItems(wallNow()), c = { cookie: signedIn() };
    const bad = async (items) => (await call("logos.save", { items }, c));
    assert.match((await bad([])).data.error, /at least one/);
    assert.match((await bad([{ name: "Sneaky", h: 40, upload: { base64: Buffer.from("<svg onload=alert(1)>" + "x".repeat(60)).toString("base64") } }])).data.error, /isn't an image/);
    assert.match((await bad([{ name: "Elsewhere", h: 40, src: "/assets/img/photos/charles-park.webp" }])).data.error, /isn't one Backstage knows/);
    assert.match((await bad([{ name: "Path", h: 40, src: "/assets/img/clients/../../index.html" }])).data.error, /isn't one Backstage knows/);
    assert.match((await bad([wall[0], wall[0]])).data.error, /twice/);
    assert.match((await bad([{ ...wall[0], h: 200 }])).data.error, /sizes go from/);
    assert.match((await bad([{ ...wall[0], name: "  " }])).data.error, /needs a name/);
    const seven = Array.from({ length: 7 }, (_, i) => ({ name: "New " + i, h: 40, upload: { base64: webp.toString("base64") } }));
    assert.match((await bad(seven)).data.error, /up to 6/);
    assert.equal(repo.patches, 0, "nothing was committed");
    // big requests only for the upload action
    assert.equal((await call("notes.save", { text: "x".repeat(70 * 1024) }, c)).status, 413);
  });
});

test("image check reads real sizes and refuses look-alikes", () => {
  assert.deepEqual(imageInfo(fs.readFileSync("assets/img/clients/primetek-ssc.webp")), { type: "webp", ext: "webp", width: 485, height: 120 });
  assert.deepEqual(imageInfo(fs.readFileSync("assets/img/icon-512.png")), { type: "png", ext: "png", width: 512, height: 512 });
  assert.equal(imageInfo(Buffer.from("GIF89a" + "x".repeat(40))), null);
  assert.equal(logosLib.slug("Hengtai Raytech, Ltd."), "hengtai-raytech-ltd");
  assert.equal(logosLib.slug("Ôutbid™"), "outbid");
});

// ---------------------------------------------------------------- kind words
const kindLib = await import("../api/_lib/kind.js");
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCABAAEABAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AJ//2Q==", "base64");
const noWordsYet = () => { const f = siteFiles(); f["data/testimonials.json"] = "[]\n"; f["index.html"] = replaceBlock(replaceBlock(f["index.html"], "testimonials", ""), "featured", ""); return f; };
const words = (extra = {}) => ({ quote: "Our proposals finally look like the company we are.", name: "Ada Obi", role: "Marketing lead", company: "FIPCO", showName: true, consent: true, elapsed: 20000, ...extra });
async function newLink(name = "Ada Obi", company = "FIPCO") {
  const r = await call("kind.invite", { name, company }, { cookie: signedIn() });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { t: new URL(r.data.link).searchParams.get("t"), id: r.data.invite.id, link: r.data.link };
}

test("kind words: a client's link opens once, the words wait privately, and Charles hears about it", async () => {
  const liveBefore = fs.readFileSync("data/testimonials.json", "utf8");
  const { t, link } = await newLink();
  assert.match(link, /^https:\/\/www\.charlestoriola\.com\/kind-words\?t=[\w-]{32}$/);
  // only a hash of the token is stored
  const stored = await db().list("invites");
  assert.equal(stored.length, 1); assert.ok(!JSON.stringify(stored).includes(t));
  const o = await call("kind.open", { t });
  assert.equal(o.status, 200); assert.deepEqual([o.data.name, o.data.company], ["Ada Obi", "FIPCO"]);
  const r = await call("kind.submit", { t, ...words({ photo: { base64: jpeg.toString("base64") } }) });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.firstName, "Ada");
  const mail = outbox().at(-1);
  assert.equal(mail.to, "owner@example.com"); assert.equal(mail.subject, "Kind words from Ada Obi (FIPCO)");
  assert.match(mail.text, /Our proposals finally look/); assert.match(mail.text, /Nothing is on the site yet/);
  // used: the link stops working, for opening and for sending
  assert.equal((await call("kind.open", { t })).status, 410);
  assert.match((await call("kind.submit", { t, ...words() })).data.error, /already been used/);
  const l = await call("kind.list", {}, { cookie: signedIn() });
  assert.equal(l.data.words.length, 1); assert.equal(l.data.words[0].status, "pending");
  assert.match(l.data.words[0].photo.data, /^data:image\/jpg;base64,/);
  assert.equal(l.data.invites[0].state, "used");
  assert.equal((await call("desk.summary", {}, { cookie: signedIn() })).data.pending, 1);
  // nothing public changed
  assert.equal(fs.readFileSync("data/testimonials.json", "utf8"), liveBefore);
});

test("kind words: approve, edit, take off and bin, each one commit touching only the slot", async () => {
  await withGitHub(async (repo) => {
    const { t } = await newLink();
    await call("kind.submit", { t, ...words({ photo: { base64: jpeg.toString("base64") } }) });
    const id = (await db().list("submissions"))[0].id, c = { cookie: signedIn() };
    const a = await call("kind.approve", { id }, c);
    assert.equal(a.status, 200, JSON.stringify(a.data)); assert.equal(repo.patches, 1);
    assert.equal(repo.commits[repo.head].message, "Backstage: kind words from Ada Obi (FIPCO) are on the site");
    const list = JSON.parse(repo.file("data/testimonials.json"));
    assert.equal(list.length, 1);
    assert.match(list[0].photo.src, /^\/assets\/img\/kind-words\/[a-z0-9]+-[a-z0-9]+\.jpg$/);
    assert.equal(repo.file(list[0].photo.src.slice(1)), jpeg.toString(), "the photo is in the same commit");
    assert.deepEqual(Object.keys(list[0]).sort(), ["company", "id", "name", "photo", "quote", "role"], "nothing private is published");
    const home = repo.file("index.html");
    assert.equal(readBlock(home, "testimonials"), render.renderTestimonials(list));
    assert.match(home, /<blockquote><p>Our proposals finally look like the company we are\.<\/p><\/blockquote><figcaption><img src="\/assets\/img\/kind-words\/[^"]+" alt="" width="64" height="64" loading="lazy"><span><b>Ada Obi<\/b><small>Marketing lead, FIPCO<\/small>/);
    const strip = (h) => h.replace(/<!-- data:testimonials -->[\s\S]*?<!-- \/data:testimonials -->/, "").replace(/<!-- data:featured -->[\s\S]*?<!-- \/data:featured -->/, "");
    assert.equal(strip(home), strip(fs.readFileSync("index.html", "utf8")));
    assert.equal((await call("desk.summary", {}, c)).data.pending, 0);
    // edit a live one: republished in place, the original kept
    const e = await call("kind.edit", { id, ...words({ quote: "Our proposals finally look like us." }) }, c);
    assert.equal(e.status, 200, JSON.stringify(e.data)); assert.equal(repo.patches, 2);
    assert.equal(JSON.parse(repo.file("data/testimonials.json"))[0].quote, "Our proposals finally look like us.");
    const w = (await call("kind.list", {}, c)).data.words[0];
    assert.equal(w.edited, true); assert.equal(w.original.quote, "Our proposals finally look like the company we are.");
    // take it off the site: kept as Hidden
    const h = await call("kind.hide", { id }, c);
    assert.equal(h.status, 200); assert.equal(repo.patches, 3);
    assert.deepEqual(JSON.parse(repo.file("data/testimonials.json")), []);
    assert.equal(readBlock(repo.file("index.html"), "testimonials"), "");
    assert.equal((await call("kind.list", {}, c)).data.words[0].status, "hidden");
    // approve again, then bin it: off the site, in the Bin, and back from there
    await call("kind.approve", { id }, c); assert.equal(JSON.parse(repo.file("data/testimonials.json")).length, 1);
    await call("kind.remove", { id }, c); assert.deepEqual(JSON.parse(repo.file("data/testimonials.json")), []);
    assert.equal((await call("kind.list", {}, c)).data.words.length, 0);
    assert.equal((await call("kind.bin", {}, c)).data.words.length, 1);
    assert.equal((await call("desk.summary", {}, c)).data.bin, 1);
    await call("kind.restore", { id }, c);
    assert.equal((await call("kind.list", {}, c)).data.words[0].status, "hidden");
    // hiding something that was never live commits nothing
    const before = repo.patches;
    await call("kind.add", { ...words({ name: "Tunde" }) }, c);
    const id2 = (await call("kind.list", {}, c)).data.words.find((x) => x.name === "Tunde").id;
    await call("kind.hide", { id: id2 }, c); assert.equal(repo.patches, before);
  }, noWordsYet());
});

test("kind words: featured ones float in the hero (4 at most), survive edits, and leave when taken off", async () => {
  await withGitHub(async (repo) => {
    const c = { cookie: signedIn() }, ids = [];
    for (const n of ["Ada", "Bo", "Cy", "Di", "Ed"]) {
      await call("kind.add", { ...words({ name: n, quote: n + " says: proper work, start to finish." }) }, c);
      const id = (await call("kind.list", {}, c)).data.words.find((x) => x.name === n).id;
      assert.equal((await call("kind.approve", { id }, c)).status, 200); ids.push(id);
    }
    // only live ones can be featured
    await call("kind.add", { ...words({ name: "Pending Pat" }) }, c);
    const pat = (await call("kind.list", {}, c)).data.words.find((x) => x.name === "Pending Pat").id;
    assert.equal((await call("kind.feature", { id: pat, on: true }, c)).status, 400);
    for (const id of ids.slice(0, 4)) assert.equal((await call("kind.feature", { id, on: true }, c)).status, 200);
    const five = await call("kind.feature", { id: ids[4], on: true }, c);
    assert.equal(five.status, 400); assert.match(five.data.error, /Four is the most/);
    let list = JSON.parse(repo.file("data/testimonials.json"));
    assert.equal(list.filter((x) => x.featured).length, 4);
    let hero = readBlock(repo.file("index.html"), "featured");
    assert.equal(hero, render.renderFeatured(list));
    assert.equal((hero.match(/class="hw"/g) || []).length, 4);
    assert.match(hero, /aria-hidden="true"/); assert.match(hero, /href="#kw-[^"]+" tabindex="-1"/);
    // each links to its full version in the list
    for (const m of hero.matchAll(/href="#(kw-[^"]+)"/g)) assert.ok(repo.file("index.html").includes('id="' + m[1] + '"'), m[1]);
    assert.equal(repo.commits[repo.head].message, "Backstage: featured kind words from Di (FIPCO) on the home page");
    assert.equal((await call("kind.list", {}, c)).data.words.filter((x) => x.featured).length, 4);
    // an edit keeps it featured; unfeaturing frees a spot
    await call("kind.edit", { id: ids[0], ...words({ name: "Ada", quote: "Ada, edited: still proper work." }) }, c);
    list = JSON.parse(repo.file("data/testimonials.json"));
    assert.equal(list.find((x) => x.id === ids[0]).featured, true);
    assert.match(readBlock(repo.file("index.html"), "featured"), /Ada, edited/);
    assert.equal((await call("kind.feature", { id: ids[1], on: false }, c)).status, 200);
    assert.equal("featured" in JSON.parse(repo.file("data/testimonials.json")).find((x) => x.id === ids[1]), false);
    assert.equal((await call("kind.feature", { id: ids[4], on: true }, c)).status, 200);
    // taking one off the site takes it out of the hero too
    await call("kind.hide", { id: ids[0] }, c);
    assert.doesNotMatch(readBlock(repo.file("index.html"), "featured"), /Ada/);
    assert.equal((await call("kind.list", {}, c)).data.words.find((x) => x.id === ids[0]).featured, false);
    assert.equal((await call("kind.feature", { id: ids[0], on: true }, c)).status, 400);
    // nothing featured: no hero cards at all
    for (const id of ids) await call("kind.feature", { id, on: false }, c);
    assert.equal(readBlock(repo.file("index.html"), "featured"), "");
  }, noWordsYet());
});

test("kind words: someone who'd rather not be named appears as A client, without their photo", async () => {
  await withGitHub(async (repo) => {
    const { t } = await newLink();
    await call("kind.submit", { t, ...words({ showName: false, photo: { base64: jpeg.toString("base64") } }) });
    const id = (await db().list("submissions"))[0].id;
    await call("kind.approve", { id }, { cookie: signedIn() });
    const [e] = JSON.parse(repo.file("data/testimonials.json"));
    assert.equal(e.name, ""); assert.equal(e.photo, null);
    assert.ok(!repo.file("index.html").includes("/kind-words/"), "no photo in the page");
    assert.match(readBlock(repo.file("index.html"), "testimonials"), /<b>A client<\/b><small>Marketing lead, FIPCO<\/small>/);
    assert.ok(!repo.file("index.html").includes("Ada Obi"));
  }, noWordsYet());
});

test("kind words: the form refuses bad links, bots and bad input", async () => {
  const { t, id } = await newLink();
  assert.equal((await call("kind.open", { t: "" })).status, 404);
  assert.equal((await call("kind.open", { t: t.slice(0, -1) + (t.endsWith("A") ? "B" : "A") })).status, 404);
  const bad = async (extra) => (await call("kind.submit", { t, ...words(extra) })).data.error;
  assert.match(await bad({ elapsed: 800 }), /quick/);
  assert.match(await bad({ consent: false }), /Tick the box/);
  assert.match(await bad({ quote: "Nice." }), /sentence or two/);
  assert.match(await bad({ quote: "x".repeat(601) }), /under 600/);
  assert.match(await bad({ name: " " }), /Add your name/);
  assert.match(await bad({ photo: { base64: Buffer.from("<svg onload=alert(1)>" + "x".repeat(60)).toString("base64") } }), /photo didn't work/);
  assert.equal((await call("kind.submit", { t, ...words({ photo: { base64: "x".repeat(300 * 1024) } }) })).status, 413);
  // a bot filling the hidden field is told "thanks" and nothing is kept
  assert.equal((await call("kind.submit", { t, ...words({ website: "http://spam.example" }) })).status, 200);
  assert.equal((await db().list("submissions")).length, 0);
  assert.equal((await call("kind.open", { t })).status, 200, "and the link still works for the real client");
  // too many tries with one link
  for (let i = 0; i < 12; i++) await call("kind.submit", { t, ...words({ elapsed: 1 }) });
  assert.match((await call("kind.submit", { t, ...words() })).data.error, /Too many tries with this link/);
  // expired and cancelled links
  await db().merge("invites", id, { expiresAt: Date.now() - 1 });
  assert.match((await call("kind.open", { t })).data.error, /expired/);
  const two = await newLink("Tunde");
  await call("kind.revoke", { id: two.id }, { cookie: signedIn() });
  assert.equal((await call("kind.open", { t: two.t })).status, 404);
  assert.equal((await call("kind.list", {}, { cookie: signedIn() })).data.invites.length, 1, "cancelled links aren't listed");
});

test("kind words: two sends with one link at the same moment, only one gets in", async () => {
  const { t } = await newLink();
  const rs = await Promise.all([call("kind.submit", { t, ...words() }), call("kind.submit", { t, ...words({ name: "Someone else" }) })]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 410]);
  assert.equal((await db().list("submissions")).length, 1);
});

test("kind words admin actions need a session", async () => {
  for (const a of ["kind.list", "kind.invite", "kind.revoke", "kind.add", "kind.approve", "kind.edit", "kind.hide", "kind.remove", "kind.restore", "kind.bin", "kind.feature"])
    assert.equal((await call(a, { id: "x", name: "x" })).status, 401, a);
});

test("the testimonial slot escapes everything and keeps paragraphs", () => {
  const h = render.renderTestimonials([{ id: "1", quote: "<b>Great</b> work.\n\nAgain & again.", name: "", role: "", company: "", photo: null }]);
  assert.match(h, /<blockquote><p>&lt;b&gt;Great&lt;\/b&gt; work\.<\/p><p>Again &amp; again\.<\/p><\/blockquote>/);
  assert.match(h, /<b>A happy client<\/b>/);
  assert.equal(render.renderTestimonials([]), "");
});

// ---------------------------------------------------------------- mailbox
const msg = (extra = {}) => ({ name: "Ngozi Eze", email: "Ngozi@Example.com", topic: "rebrand", message: "We need a new identity for our bakery before March.", elapsed: 9000, ...extra });
const { default: contact } = await import("../api/contact.js");
async function post(form, { origin = ORIGIN, ip, method = "POST" } = {}) {
  const req = Readable.from([Buffer.from(new URLSearchParams(form).toString())]);
  req.method = method; req.headers = { origin, "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": ip || "10.1.0." + (++ipCounter) };
  req.socket = { remoteAddress: "127.0.0.1" };
  const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b || ""; } };
  await contact(req, res);
  return res;
}

test("mailbox: a message is kept privately and Charles gets an alert he can reply to", async () => {
  const r = await call("mail.send", msg());
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.firstName, "Ngozi");
  const mail = outbox().at(-1);
  assert.equal(mail.to, "owner@example.com"); assert.equal(mail.replyTo, "ngozi@example.com");
  assert.equal(mail.subject, "Message from Ngozi Eze: Rebrand");
  assert.match(mail.text, /new identity for our bakery/); assert.match(mail.text, /Reply to this email to answer Ngozi/);
  const [stored] = await db().list("messages");
  assert.ok(!JSON.stringify(stored).includes("10.0.0."), "no IP address is stored");
  const c = { cookie: signedIn() };
  assert.equal((await call("desk.summary", {}, c)).data.unread, 1);
  const l = await call("mail.list", {}, c);
  assert.equal(l.data.messages.length, 1); assert.equal(l.data.messages[0].topicLabel, "Rebrand"); assert.equal(l.data.messages[0].read, false);
  const id = l.data.messages[0].id;
  await call("mail.flag", { id, read: true, starred: true }, c);
  assert.equal((await call("desk.summary", {}, c)).data.unread, 0);
  await call("mail.flag", { id, read: false, archived: true }, c);
  assert.equal((await call("desk.summary", {}, c)).data.unread, 0, "archived messages don't count as waiting");
  const m = (await call("mail.list", {}, c)).data.messages[0];
  assert.deepEqual([m.starred, m.archived, m.read], [true, true, false]);
  await call("mail.remove", { id }, c);
  assert.equal((await call("mail.list", {}, c)).data.messages.length, 0);
  assert.equal((await call("mail.bin", {}, c)).data.messages.length, 1);
  assert.equal((await call("desk.summary", {}, c)).data.bin, 1);
  await call("mail.restore", { id }, c);
  assert.equal((await call("mail.list", {}, c)).data.messages.length, 1);
});

test("mailbox: bots are quietly dropped, bad input is explained, and floods are limited", async () => {
  const bad = async (extra, ip) => (await call("mail.send", msg(extra), { ip })).data.error;
  assert.equal((await call("mail.send", msg({ website: "https://spam.example" }))).status, 200);
  assert.equal((await db().list("messages")).length, 0, "the honeypot message was dropped");
  assert.equal(outbox().length, 0);
  assert.match(await bad({ elapsed: 500 }), /quick/);
  assert.match(await bad({ email: "not-an-email" }), /email address/);
  assert.match(await bad({ name: "" }), /Add your name/);
  assert.match(await bad({ message: "hi" }), /a little more/);
  assert.match(await bad({ message: "x".repeat(3001) }), /under 3000/);
  // links: Spam folder, no alert, not counted
  const r = await call("mail.send", msg({ email: "seo@example.com", message: "Rank higher! https://a.example https://b.example https://c.example" }));
  assert.equal(r.status, 200);
  assert.equal(outbox().length, 0, "no alert for spam");
  const [s] = (await call("mail.list", {}, { cookie: signedIn() })).data.messages;
  assert.equal(s.spam, true);
  assert.equal((await call("desk.summary", {}, { cookie: signedIn() })).data.unread, 0);
  // per email: 3 an hour
  for (let i = 0; i < 3; i++) assert.equal((await call("mail.send", msg({ email: "same@example.com" }))).status, 200);
  assert.match(await bad({ email: "same@example.com" }), /a few messages already/);
  // per IP: 5 an hour
  for (let i = 0; i < 5; i++) await call("mail.send", msg({ email: "p" + i + "@example.com" }), { ip: "10.9.9.9" });
  assert.match(await bad({ email: "q@example.com" }, "10.9.9.9"), /a few messages already/);
});

test("mailbox: the form works without JavaScript too", async () => {
  const ok = await post({ name: "Ngozi Eze", email: "ngozi@example.com", topic: "film", message: "Can you film our launch on 14 February?" });
  assert.equal(ok.statusCode, 303); assert.equal(ok.headers.location, "/message-sent");
  const [m] = await db().list("messages");
  assert.equal(m.topic, "film"); assert.equal(m.spam, false); assert.equal(outbox().at(-1).subject, "Message from Ngozi Eze: Film or live");
  // a problem: a short page, escaped, with a way back
  const bad = await post({ name: "<script>x</script>", email: "nope", message: "Hello there friend" });
  assert.equal(bad.statusCode, 400);
  assert.match(bad.body, /Your message didn&#39;t send/); assert.ok(!bad.body.includes("<script>")); assert.match(bad.body, /Check your email address/); assert.match(bad.body, /href="\/about#message"/);
  // posts from other sites are refused; the Netlify copy passes its posts on
  assert.equal((await post({ name: "A", email: "a@example.com", message: "Hello there friend" }, { origin: "https://evil.example" })).statusCode, 403);
  assert.equal((await post({ name: "B", email: "b@example.com", message: "Hello there friend" }, { origin: "https://charlestoriola.netlify.app" })).statusCode, 303);
  // without JavaScript, any link means Spam (bots don't run scripts)
  await post({ name: "C", email: "c@example.com", message: "Visit https://x.example for cheap followers" });
  assert.equal((await db().list("messages")).find((x) => x.name === "C").spam, true);
  assert.equal((await post({}, { method: "GET" })).headers.location, "/about#message");
});

test("mailbox admin actions need a session", async () => {
  for (const a of ["mail.list", "mail.flag", "mail.remove", "mail.restore", "mail.bin"]) assert.equal((await call(a, { id: "x" })).status, 401, a);
});

// ---------------------------------------------------------------- Launchpad and the Spotlight
const R = await import("../api/_lib/repos.js");
const spotLib = await import("../api/_lib/spotlight.js");
// the fixture's repos, served as GitHub would for owner "o" (dates like "@-2d" are relative to now)
const repoFixture = () => JSON.parse(fs.readFileSync("tests/fixtures/repos.json", "utf8").replaceAll("ctoriola/", "o/"),
  (_k, v) => (typeof v === "string" && /^@-\d+[dh]$/.test(v) ? new Date(Date.now() - parseInt(v.slice(2), 10) * (v.endsWith("d") ? 864e5 : 36e5)).toISOString() : v));
const noSpotlightYet = () => {
  const f = siteFiles();
  f["data/spotlight.json"] = "{}\n"; f["index.html"] = replaceBlock(f["index.html"], "spotlight", ""); f["llms.txt"] = f["llms.txt"].replace(/^Now building: .*\n/m, "");
  return f;
};
async function withRepos(fn) {
  await withGitHub(async (repo) => {
    const fx = repoFixture(), site = repo.fetch;
    fx["/users/o/repos"] = fx["/users/o/repos"].filter((r) => !["portfolioupgrade", "ctoriola"].includes(r.name));
    repo.githubReads = 0;
    globalThis.fetch = async (url, init) => {
      const p = new URL(url).pathname;
      if (p.startsWith("/repos/o/r/")) return site(url, init);
      if (!(p in fx)) return { ok: false, status: 404, json: async () => ({}) };
      repo.githubReads++;
      const v = fx[p];
      return { ok: true, status: 200, json: async () => v, text: async () => String(v) };
    };
    await fn(repo);
  }, noSpotlightYet());
}
const entry = (extra = {}) => ({ title: "Tidepool", pitch: "Shared savings circles for friends and family.", now: "Wiring up Paystack payments.", progress: 45,
  next: [{ text: "Paystack webhooks" }, { text: "Contribution schedule", done: true }], stack: "TypeScript, Next.js", live: "https://tidepool-demo.vercel.app", ...extra });

test("launchpad: the scan puts work in progress first, says why, and skips forks, archives and this site", async () => {
  const saved = { driver: config.githubDriver, repo: config.github.repo };
  Object.assign(config, { githubDriver: "local" }); config.github.repo = "ctoriola/portfolioupgrade";
  try {
    const out = await R.scan(Date.now(), "");
    const names = out.repos.map((r) => r.name);
    assert.deepEqual(names, ["tidepool", "lanternbox", "papertrail", "oldsite"]);
    const [tide, lantern, paper, old] = out.repos;
    assert.equal(tide.verdict, "building"); assert.ok(tide.score > lantern.score);
    assert.match(tide.reasons.join(" · "), /3 of 7 checklist items done/);
    assert.equal(tide.suggest.progress, 43);
    assert.ok(tide.suggest.next.length <= 5 && tide.suggest.next.every((n) => !n.done || n.text));
    assert.equal(tide.weeks.length, 12);
    assert.match(lantern.reasons.join(" "), /starter template/);
    assert.equal(paper.verdict, "finished");
    assert.equal(old.verdict, "quiet"); assert.equal(old.light, true);
    // a repo already shown in builds is marked and drops down
    const again = await R.scan(Date.now(), '<a href="https://github.com/ctoriola/tidepool">');
    assert.equal(again.repos.find((r) => r.name === "tidepool").inBuilds, true);
  } finally { config.githubDriver = saved.driver; config.github.repo = saved.repo; }
});

test("launchpad: merge commits aren't shown or counted", () => {
  const c = (message, parents = 1) => ({ commit: { message }, parents: Array(parents).fill({}) });
  assert.equal(R.isMerge(c("Merge pull request #13 from ctoriola/claude/inspiring-x")), true);
  assert.equal(R.isMerge(c("Merge main into feature/livestream")), true);
  assert.equal(R.isMerge(c("Tidy up", 2)), true);
  assert.equal(R.isMerge(c("Logo preloader and loading placeholders")), false);
  assert.equal(R.isMerge(c("Merge the two upload forms")), false);
});

test("launchpad: reading a README", () => {
  const r = R.readReadme("# Tidepool\n\n![badge](x.svg)\n\nShared savings circles for friends and family, with receipts.\n\n## Roadmap\n- [x] Circles\n- [ ] Payments\n");
  assert.equal(r.title, "Tidepool"); assert.match(r.pitch, /^Shared savings circles/);
  assert.deepEqual(r.tasks, [{ text: "Circles", done: true }, { text: "Payments", done: false }]);
  const starter = R.readReadme("This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`].");
  assert.equal(starter.starter, true); assert.equal(starter.pitch, "");
  assert.equal(R.readReadme("").present, false);
});

test("launchpad: launch writes one commit touching only the Spotlight, llms.txt and its data file", async () => {
  await withRepos(async (repo) => {
    const before = noSpotlightYet();
    const r = await call("launchpad.launch", { name: "tidepool", entry: entry() }, { cookie: signedIn() });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(repo.patches, 1);
    assert.equal(repo.commits[repo.head].message, "Backstage: Tidepool is in the Spotlight");
    const s = JSON.parse(repo.file("data/spotlight.json"));
    assert.equal(s.repo, "tidepool"); assert.equal(s.code, "https://github.com/o/tidepool"); assert.equal(s.commits.length, 5);
    assert.equal(s.commits[0].msg, "Verify Paystack webhook signatures");
    const home = repo.file("index.html");
    assert.equal(readBlock(home, "spotlight"), render.renderSpotlight(s));
    assert.match(home, /<h2 class="spot-title" id="spot-title">Tidepool<\/h2>/);
    assert.match(home, /About 45% done/);
    const strip = (h) => h.replace(/<!-- data:spotlight -->[\s\S]*?<!-- \/data:spotlight -->/, "").replace(/^Now building: .*\n/m, "");
    assert.equal(strip(home), strip(before["index.html"]));
    assert.equal(strip(repo.file("llms.txt")), strip(before["llms.txt"]));
    assert.match(repo.file("llms.txt"), /^Availability: .*\nNow building: Tidepool\. Shared savings circles for friends and family\. About 45% done\. Code: https:\/\/github\.com\/o\/tidepool$/m);
    for (const f of ["about.html", "data/status.json", "data/clients.json", "data/testimonials.json"]) assert.equal(repo.file(f), before[f], f);
    // Backstage reads it back
    const g = await call("launchpad.get", {}, { cookie: signedIn() });
    assert.equal(g.data.spotlight.title, "Tidepool"); assert.equal(g.data.history[0].summary, "Tidepool in the Spotlight");
    // an edit keeps the date it first went up; the same again changes nothing
    await db().set("cache", "x", {});
    const again = await call("launchpad.launch", { name: "tidepool", entry: entry() }, { cookie: signedIn() });
    assert.equal(again.data.unchanged, true); assert.equal(repo.patches, 1);
    // take it down: the section disappears and llms.txt loses its line
    const down = await call("launchpad.clear", {}, { cookie: signedIn() });
    assert.equal(down.status, 200); assert.equal(repo.patches, 2);
    assert.equal(repo.commits[repo.head].message, "Backstage: Spotlight taken down");
    assert.equal(readBlock(repo.file("index.html"), "spotlight"), "");
    assert.equal(repo.file("llms.txt"), before["llms.txt"]);
    assert.deepEqual(JSON.parse(repo.file("data/spotlight.json")), {});
  });
});

test("launchpad: private repos keep their code and commit messages private when asked; input is checked", async () => {
  await withRepos(async (repo) => {
    const fx = repoFixture();
    const r = await call("launchpad.launch", { name: "tidepool", entry: entry({ showCode: false, showCommits: false, live: "", progress: null }) }, { cookie: signedIn() });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const s = JSON.parse(repo.file("data/spotlight.json"));
    assert.equal(s.code, null); assert.deepEqual(s.commits, []); assert.equal(s.progress, null);
    const block = readBlock(repo.file("index.html"), "spotlight");
    assert.doesNotMatch(block, /github\.com|Paystack webhook signatures|spot-progress/);
    assert.match(block, /Commits stay private on this one/);
    assert.match(repo.file("llms.txt"), /^Now building: Tidepool\. Shared savings circles for friends and family\.\s?(Preview: .*)?$/m);
    // the pulse respects it too
    const p = await call("spotlight.pulse", {});
    assert.equal(p.status, 200); assert.deepEqual(p.data.pulse.commits, []); assert.equal(p.data.pulse.weeks.length, 12);
    assert.ok(fx);
    // bad input
    for (const [e, re] of [[{ title: "" }, /title/], [{ pitch: "short" }, /what it is/], [{ live: "http://x.com" }, /https/], [{ progress: 140 }, /0 to 100/],
      [{ title: "x".repeat(61) }, /60/], [{ next: Array.from({ length: 6 }, (_, i) => ({ text: "n" + i })) }, /Up to 5/]]) {
      const bad = await call("launchpad.launch", { name: "tidepool", entry: entry(e) }, { cookie: signedIn() });
      assert.equal(bad.status, 400, JSON.stringify(e)); assert.match(bad.data.error, re);
    }
    const missing = await call("launchpad.launch", { name: "nope", entry: entry() }, { cookie: signedIn() });
    assert.equal(missing.status, 404);
  });
});

test("launchpad: everything escapes, and the preview is the real section", async () => {
  const s = { repo: "x", title: "<b>Hi</b>", pitch: "A & B \"quoted\" <script>", now: "", progress: 30, next: [{ text: "<i>", done: false }], stack: ["C#"],
    live: null, code: null, commits: [{ sha: "abc1234", msg: "<img src=x>", at: new Date().toISOString() }], weeks: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3], pushedAt: new Date().toISOString(), since: "2026-12-01" };
  const html = render.renderSpotlight(s, Date.now());
  assert.doesNotMatch(html, /<script>|<img src|<b>Hi|<i>&lt;|<\/?i>&lt;i&gt;<\/i>/);
  assert.match(html, /<li><i><\/i>&lt;i&gt;<\/li>/);
  assert.match(html, /&lt;b&gt;Hi&lt;\/b&gt;/);
  assert.equal(render.renderSpotlight({}), "");
  assert.equal(render.renderNowBuilding({}), "");
  const r = await call("launchpad.preview", { entry: entry(), repo: { name: "tidepool", url: "https://github.com/o/tidepool", commits: s.commits, weeks: s.weeks, pushedAt: s.pushedAt } }, { cookie: signedIn() });
  assert.equal(r.status, 200); assert.match(r.data.html, /^<section class="spotlight" id="now"/); assert.match(r.data.html, /code ↗|code<\/a>|>code/);
});

test("launchpad: llms.txt's Now building line (build_seo.py) matches the server's wording", () => {
  const py = fs.readFileSync("scripts/build_seo.py", "utf8");
  const fn = /^def _now_building\(s\):\n(?:    .*\n|\n)+?(?=\S)/m.exec(py)[0];
  for (const s of [{}, { repo: "a", title: "A", pitch: "B is good.", progress: 40, code: "https://github.com/o/a" },
    { repo: "a", title: "A", pitch: "B", progress: null, code: null, live: "https://a.vercel.app" }, { repo: "a", title: "A", pitch: "B", progress: 0, code: null, live: null }]) {
    const out = execFileSync("python3", ["-c", "import json, re, sys\n" + fn + "\nsys.stdout.write(_now_building(json.loads(sys.argv[1])))", JSON.stringify(s)], { encoding: "utf8" });
    assert.equal(out, render.renderNowBuilding(s) ? render.renderNowBuilding(s) + "\n" : "", JSON.stringify(s));
  }
});

test("launchpad: the pulse is public, cached for ten minutes, and empty with no Spotlight", async () => {
  await withRepos(async (repo) => {
    const none = await call("spotlight.pulse", {});
    assert.equal(none.status, 200); assert.equal(none.data.pulse, null);
    await call("launchpad.launch", { name: "tidepool", entry: entry() }, { cookie: signedIn() });
    await db().del("cache", "pulse");
    const reads = repo.githubReads;
    const a = await call("spotlight.pulse", {});
    assert.equal(a.data.pulse.commits[0].sha.length, 7);
    const used = repo.githubReads - reads;
    await call("spotlight.pulse", {});
    assert.equal(repo.githubReads - reads, used, "second pulse came from the cache");
  });
});

test("launchpad admin actions need a session", async () => {
  for (const a of ["launchpad.get", "launchpad.scan", "launchpad.repo", "launchpad.preview", "launchpad.launch", "launchpad.clear"]) {
    const r = await call(a, { name: "tidepool" });
    assert.equal(r.status, 401, a);
  }
});

// ---------------------------------------------------------------- Visitors
const V = await import("../api/_lib/visits.js");
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const visitor = (ua, ip, extra = {}) => ({ ip, headers: { "user-agent": ua, "x-vercel-ip-country": "NG", "x-vercel-ip-city": "Lagos", "x-vercel-ip-country-region": "LA", ...extra } });

test("visitors: reading devices, browsers and where people came from", () => {
  assert.deepEqual(V.readDevice(IPHONE), { browser: "Safari", bv: "18", os: "iOS", device: "phone", model: "iPhone" });
  assert.equal(V.readDevice(WINDOWS).model, "Windows PC");
  const samsung = V.readDevice("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", { model: "SM-A515F" });
  assert.deepEqual([samsung.os, samsung.device, samsung.model, samsung.browser], ["Android", "phone", "Samsung Galaxy (SM-A515F)", "Chrome"]);
  assert.equal(V.readDevice("Mozilla/5.0 (Linux; Android 13; TECNO KJ5 Build/TP1A) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36").model, "TECNO (TECNO KJ5)");
  assert.equal(V.readDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15", { touch: true }).model, "iPad");
  assert.equal(V.readDevice(IPHONE + " Instagram 350.0").browser, "Instagram app");
  assert.equal(V.readDevice("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0").browser, "Edge");
  assert.equal(V.readSource("https://www.google.com/", IPHONE).src, "Google");
  assert.equal(V.readSource("https://gemini.google.com/app", IPHONE).src, "Gemini");
  assert.deepEqual(V.readSource("https://www.linkedin.com/feed/?x=1", IPHONE), { src: "LinkedIn", ref: "linkedin.com/feed" });
  assert.equal(V.readSource("https://www.charlestoriola.com/studio", IPHONE).src, "Direct");
  assert.equal(V.readSource("", IPHONE + " Instagram 350.0").src, "Instagram");
  assert.equal(V.readSource("https://t.co/abc", IPHONE, "newsletter").src, "Newsletter");
  assert.equal(V.readSource("https://some-blog.dev/post", IPHONE).src, "some-blog.dev");
  assert.equal(V.cleanPath("/work/a-minute?x=1#top"), "/work/a-minute");
  assert.equal(V.cleanPath("/about.html"), "/about");
  assert.equal(V.cleanPath("/kind-words?t=secret"), "/kind-words");
  assert.equal(V.cleanPath("https://evil.com/"), "");
  assert.equal(V.cleanPath("/<script>"), "");
  assert.equal(V.dayOf(Date.parse("2026-12-24T23:30:00Z")), "2026-12-25", "days are Lagos days");
});

test("visitors: a visit, its pages and heartbeats; no IP address is stored", async () => {
  const a = visitor(IPHONE, "41.58.1.2");
  const h1 = await call("visit.hit", { p: "/", r: "https://www.google.com/", sw: 390, sh: 844, lang: "en-NG", tz: "Africa/Lagos" }, a);
  assert.equal(h1.status, 200, JSON.stringify(h1.data)); assert.equal(h1.data.i, 0);
  const h2 = await call("visit.hit", { p: "/studio", r: "https://www.charlestoriola.com/" }, a);
  assert.equal(h2.data.s, h1.data.s, "same visit"); assert.equal(h2.data.i, 1);
  // check-ins closer than 8 seconds apart are ignored (pages send one every 20)
  await call("visit.beat", { s: h2.data.s, i: 1, d: 3 }, a);
  assert.equal((await db().list("visits"))[0].pages[1].d, 0);
  await db().merge("visits", h2.data.s, { last: Date.now() - 20e3 });
  const b = await call("visit.beat", { s: h2.data.s, i: 1, d: 25 }, a);
  assert.equal(b.data.ok, true);
  const [v] = await db().list("visits");
  assert.deepEqual(v.pages.map((x) => x.p), ["/", "/studio"]);
  assert.equal(v.pages[1].d, 25); assert.equal(v.dur, 25); assert.equal(v.n, 2);
  assert.deepEqual([v.src, v.country, v.city, v.model, v.browser, v.screen, v.lang], ["Google", "NG", "Lagos", "iPhone", "Safari", "390×844", "en-NG"]);
  const everything = JSON.stringify(await Promise.all(["visits", "visitorptr", "limits"].map((c) => db().list(c))));
  assert.ok(!everything.includes("41.58.1.2"), "the IP address isn't stored anywhere");
  // someone else can't add to this visit
  const other = await call("visit.beat", { s: h2.data.s, i: 1, d: 9999 }, visitor(IPHONE, "102.89.3.3"));
  assert.equal(other.data.ok, false);
  assert.equal((await db().list("visits"))[0].pages[1].d, 25);
  // a second person is a second visit
  await call("visit.hit", { p: "/about" }, visitor(WINDOWS, "81.2.69.160", { "x-vercel-ip-country": "GB", "x-vercel-ip-city": "London" }));
  assert.equal((await db().list("visits")).length, 2);
});

test("visitors: bots and Charles himself aren't counted; bad pages are refused", async () => {
  const bot = await call("visit.hit", { p: "/" }, visitor("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "66.249.66.1"));
  assert.equal(bot.data.skip, true);
  const me = await call("visit.hit", { p: "/" }, { ...visitor(IPHONE, "41.58.1.2"), cookie: signedIn() });
  assert.equal(me.data.me, true);
  assert.equal((await db().list("visits")).length, 0);
  const bad = await call("visit.hit", { p: "javascript:alert(1)" }, visitor(IPHONE, "41.58.1.2"));
  assert.equal(bad.status, 400);
  assert.equal((await call("visit.hit", { p: "/", x: "y".repeat(5000) }, visitor(IPHONE, "41.58.1.2"))).status, 413);
});

test("visitors: who's on the site now, and who has left", async () => {
  const a = visitor(IPHONE, "41.58.1.2"), b = visitor(WINDOWS, "81.2.69.160");
  const ha = await call("visit.hit", { p: "/" }, a);
  const hb = await call("visit.hit", { p: "/art" }, b);
  let live = await call("visits.live", {}, { cookie: signedIn() });
  assert.equal(live.data.live.length, 2);
  assert.ok(!JSON.stringify(live.data).includes(ha.data.s.split("-")[0]), "the visitor ID isn't sent to Backstage");
  await call("visit.beat", { s: hb.data.s, i: 0, d: 40, end: true }, b); // closed the tab
  live = await call("visits.live", {}, { cookie: signedIn() });
  assert.deepEqual(live.data.live.map((x) => x.page), ["/"]);
  assert.equal((await call("desk.summary", {}, { cookie: signedIn() })).data.live, 1);
  // quiet for more than 50 seconds: gone
  const rows = await db().list("visits");
  for (const r of rows) await db().merge("visits", r.id, { last: Date.now() - 60e3 });
  assert.equal((await call("visits.live", {}, { cookie: signedIn() })).data.live.length, 0);
});

test("visitors: the numbers for today, 7 and 30 days, with finished days saved once", async () => {
  const now = Date.now(), day = 864e5;
  const mk = (id, start, extra) => db().set("visits", id, { day: V.dayOf(start), start, last: start + 60e3, away: true, vid: id.slice(0, 2), pages: [{ p: "/", t: 0, d: 30 }], n: 1, dur: 30,
    browser: "Chrome", os: "Android", device: "phone", model: "TECNO", src: "Google", ref: "", country: "NG", region: "LA", city: "Lagos", screen: "", lang: "", ...extra });
  await mk("aa-1", now - 5 * 60e3, { pages: [{ p: "/", t: 0, d: 30 }, { p: "/studio", t: 31, d: 90 }], n: 2, dur: 120 });
  await mk("bb-1", now - 10 * 60e3, { src: "LinkedIn", country: "GB", city: "London" });
  await mk("aa-2", now - 3 * day, {});
  await mk("cc-1", now - 20 * day, {});
  await mk("dd-1", now - 40 * day, {});
  const c = { cookie: signedIn() };
  const today = await call("visits.stats", { range: "today" }, c);
  assert.equal(today.status, 200, JSON.stringify(today.data));
  assert.deepEqual(today.data.totals, { visitors: 2, visits: 2, views: 3, avg: 75, bounce: 50, pagesPer: 1.5, converted: 0, conv: 0 });
  assert.equal(today.data.series.length, 24);
  assert.deepEqual(today.data.sources.map((x) => x.name), ["Google", "LinkedIn"]);
  assert.equal(today.data.pages[0].name, "/");
  assert.equal(today.data.recent.length, 2);
  const week = await call("visits.stats", { range: "7d" }, c);
  assert.equal(week.data.totals.visits, 3); assert.equal(week.data.series.length, 7);
  const month = await call("visits.stats", { range: "30d" }, c);
  assert.equal(month.data.totals.visits, 4); assert.equal(month.data.series.length, 30);
  // finished days are worked out once and kept
  const saved = await db().list("visitdays");
  assert.ok(saved.length >= 29 && !saved.some((r) => r.day === V.dayOf(now)));
  assert.equal(saved.find((r) => r.day === V.dayOf(now - 3 * day)).visits, 1);
  // a minute's cache, unless asked fresh
  await mk("ee-1", now - 60e3, {});
  assert.equal((await call("visits.stats", { range: "today" }, c)).data.totals.visits, 2);
  assert.equal((await call("visits.stats", { range: "today", fresh: true }, c)).data.totals.visits, 3);
  // the daily job forgets visits after 90 days
  await mk("old-1", now - 91 * day, {});
  await db().set("visitorptr", "zz", { sid: "zz-1", last: now - 3 * day });
  const out = await V.cleanup(now);
  assert.deepEqual(out, { visits: 1, pointers: 1 });
  assert.equal(await db().get("visits", "old-1"), null);
});

test("visitors: goals are recorded once per visit, only by its own browser, and add up by source", async () => {
  const a = visitor(IPHONE, "41.58.1.2");
  const h = await call("visit.hit", { p: "/work/vatclear", r: "https://www.linkedin.com/" }, a);
  const g = (x, who = a) => call("visit.goal", { s: h.data.s, ...x }, who);
  assert.equal((await g({ g: "project", to: "thetaxapp.vercel.app" })).data.ok, true);
  await g({ g: "project", to: "thetaxapp.vercel.app" }); // the same click twice counts once
  await g({ g: "code", to: "github.com/ctoriola/taxapp" });
  assert.equal((await g({ g: "hack", to: "x" })).data.ok, false, "only known goals");
  assert.equal((await g({ g: "email" }, visitor(IPHONE, "102.89.3.3"))).data.ok, false, "someone else can't add to this visit");
  await g({ g: "social", to: "<script>" });
  const [v] = await db().list("visits");
  assert.deepEqual(v.goals.map((x) => [x.g, x.to, x.p]), [["project", "thetaxapp.vercel.app", "/work/vatclear"], ["code", "github.com/ctoriola/taxapp", "/work/vatclear"], ["social", "", "/work/vatclear"]]);
  await call("visit.hit", { p: "/about" }, visitor(WINDOWS, "81.2.69.160")); // a visit that does nothing
  const c = { cookie: signedIn() };
  const st = (await call("visits.stats", { range: "today", fresh: true }, c)).data;
  assert.equal(st.totals.converted, 1); assert.equal(st.totals.conv, 50);
  assert.deepEqual(st.goals.filter((x) => x.count).map((x) => x.name), ["project", "code", "social"]);
  assert.deepEqual(st.conversions, [{ name: "LinkedIn", count: 1, conv: 1, rate: 100 }]);
  assert.deepEqual(st.opened.map((x) => x.name).sort(), ["github.com/ctoriola/taxapp", "thetaxapp.vercel.app"]);
  assert.equal(st.goalPages[0].name, "/work/vatclear");
  assert.equal(st.recent.find((x) => x.goals.length).goals.length, 3);
  assert.equal((await call("visit.goal", { s: h.data.s, g: "email", x: "y".repeat(2000) }, a)).status, 413);
});

test("visitors admin actions need a session", async () => {
  for (const a of ["visits.stats", "visits.live"]) assert.equal((await call(a, {})).status, 401, a);
});

// ---------------------------------------------------------------- hardening
const sec = await import("../api/_lib/security.js");
async function signIn(headers = {}) {
  await call("auth.sendCode", { email: "owner@example.com" });
  const r = await call("auth.verifyCode", { email: "owner@example.com", code: lastCode() }, { headers });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return cookieFrom(r);
}

test("hardening: every sign-in is recorded and emailed, with the device and place", async () => {
  sec.forgetCache();
  await signIn({ "user-agent": IPHONE, "x-vercel-ip-country": "NG", "x-vercel-ip-city": "Abuja" });
  const mail = outbox().at(-1);
  assert.equal(mail.subject, "New sign-in to Backstage");
  assert.match(mail.text, /iPhone · Safari\nAbuja, Nigeria\n/);
  assert.match(mail.text, /Sign out other devices/);
  const g = await call("security.get", {}, { cookie: signedIn() });
  assert.equal(g.data.signins.length, 1);
  assert.deepEqual([g.data.signins[0].model, g.data.signins[0].city], ["iPhone", "Abuja"]);
});

test("hardening: wrong codes raise an alert at 5 and lock sign-in for the day at 15", async () => {
  sec.forgetCache();
  await call("auth.sendCode", { email: "owner@example.com" });
  const right = lastCode(), wrong = right === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) await call("auth.verifyCode", { email: "owner@example.com", code: wrong });
  assert.equal(outbox().at(-1).subject, "Wrong Backstage codes were entered today");
  // other addresses never count (and never get codes)
  await call("auth.verifyCode", { email: "someone@else.com", code: wrong });
  assert.equal((await db().get("authFails", "wrong-" + V.dayOf(Date.now()))).count, 5);
  await db().incr("authFails", "wrong-" + V.dayOf(Date.now()), "count", 9);
  await call("auth.verifyCode", { email: "owner@example.com", code: wrong });
  assert.equal(outbox().at(-1).subject, "Backstage sign-in is locked for today");
  // locked: even a correct, fresh code is refused today
  await db().del("limits", (await db().list("limits")).find(() => true)?.id || "x");
  for (const l of await db().list("limits")) await db().del("limits", l.id);
  await call("auth.sendCode", { email: "owner@example.com" });
  const r = await call("auth.verifyCode", { email: "owner@example.com", code: lastCode() });
  assert.equal(r.status, 429); assert.match(r.data.error, /locked until midnight/);
  // tomorrow is a new day
  await db().del("authFails", "wrong-" + V.dayOf(Date.now()));
  assert.equal(await sec.lockedToday(Date.now()), false);
});

test("hardening: 'sign out other devices' ends every other session, and this one carries on", async () => {
  sec.forgetCache();
  const phone = COOKIE + "=" + makeSession("owner@example.com", Date.now() - 60e3);
  const laptop = COOKIE + "=" + makeSession("owner@example.com", Date.now() - 1000);
  const out = await call("security.signOutOthers", {}, { cookie: laptop });
  assert.equal(out.status, 200);
  const fresh = cookieFrom(out);
  assert.ok(fresh.startsWith(COOKIE + "="));
  // the phone is out: admin actions refused, auth.me says signed out, and its cookie is cleared
  assert.equal((await call("notes.list", {}, { cookie: phone })).status, 401);
  const me = await call("auth.me", {}, { cookie: phone });
  assert.equal(me.data.signedIn, false); assert.ok(me.cookies.some((c) => /^bs_session=;/.test(c)));
  // the old laptop cookie is out too, but the fresh one it was given works
  assert.equal((await call("notes.list", {}, { cookie: laptop })).status, 401);
  assert.equal((await call("notes.list", {}, { cookie: fresh })).status, 200);
  // signing in again afterwards works
  const again = await signIn();
  assert.equal((await call("notes.list", {}, { cookie: again })).status, 200);
  sec.forgetCache();
});

test("hardening: the health check includes the database's own rules", async () => {
  const h = await call("health", {});
  assert.equal(h.data.rules, true);
  assert.deepEqual(Object.keys(h.data).sort(), ["database", "email", "github", "ok", "rules", "secrets"], "yes or no answers only");
});

test("hardening: security headers on every page, and the home page's one inline script is allowed by its hash", async () => {
  const v = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
  const rule = (path) => v.headers.filter((h) => new RegExp("^" + h.source + "$").test(path)).flatMap((h) => h.headers);
  const get = (path, key) => rule(path).filter((h) => h.key === key).map((h) => h.value);
  const pages = execFileSync("git", ["ls-files", "*.html"], { encoding: "utf8" }).trim().split("\n").filter((f) => !f.startsWith("scripts/"));
  const crypto = await import("node:crypto");
  for (const f of pages) {
    const path = "/" + f.replace(/\.html$/, "").replace(/^index$/, "");
    const csp = get(path, "Content-Security-Policy");
    assert.equal(csp.length, 1, path + " has exactly one policy");
    for (const k of ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]) assert.equal(get(path, k).length, 1, path + " " + k);
    // every inline script is allowed by its hash; nothing else inline runs
    const html = fs.readFileSync(f, "utf8");
    for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      const h = "'sha256-" + crypto.createHash("sha256").update(m[1]).digest("base64") + "'";
      assert.ok(csp[0].includes(h), path + ": an inline script isn't allowed by the policy (move it to a file, or add " + h + ")");
    }
    assert.doesNotMatch(html, / on[a-z]+="/, path + " has an inline event handler");
  }
  assert.match(get("/backstage", "Content-Security-Policy")[0], /script-src 'self';/);
  assert.match(get("/", "Content-Security-Policy")[0], /frame-ancestors 'self'/);
  // working files aren't served
  const ignore = fs.readFileSync(".vercelignore", "utf8");
  for (const f of ["tests/", "scripts/", "README.md", ".env.example", "firestore.rules"]) assert.ok(ignore.includes(f), f);
});

test("every browser script parses (one syntax error blanks a whole page, as it did Backstage)", () => {
  for (const f of fs.readdirSync("assets/js").filter((f) => f.endsWith(".js"))) {
    try { execFileSync(process.execPath, ["--check", "assets/js/" + f], { stdio: "pipe" }); }
    catch (e) { assert.fail(f + ": " + String(e.stderr).split("\n").slice(0, 5).join("\n")); }
  }
});

test("phones: touch scrolls natively, the home loop sleeps, and nothing blurs the page while scrolling", () => {
  const home = fs.readFileSync("assets/js/home.js", "utf8");
  assert.ok(!/addEventListener\("touch(start|move|end)"/.test(home), "home.js must not drive touch scrolling");
  assert.match(home, /if \(\+\+still > 3\)/, "the scroll spring stops once it settles");
  assert.match(home, /Math\.abs\(e\.deltaX\) > Math\.abs\(e\.deltaY\)\) return;/, "weighted scroll leaves sideways swipes alone (the brand row)");
  assert.match(home, /function brandRow\(\)/); assert.match(home, /brandRow\(\);/);
  const css = fs.readFileSync("assets/css/style.css", "utf8");
  assert.match(css, /@media \(hover: none\) \{\s*\.dock-fade \{[^}]*backdrop-filter: none/, "no frosted dock on touch screens");
  assert.match(fs.readFileSync("assets/js/common.js", "utf8"), /matchMedia\("\(hover: none\)"\)\.matches \? 2 : 4/);
});

test("page transitions: every public page listens in <head> and holds its first paint until the dock exists", () => {
  const pages = execFileSync("git", ["ls-files", "*.html"], { encoding: "utf8" }).trim().split("\n")
    .filter((f) => !f.startsWith("scripts/") && !["backstage.html", "kind-words.html"].includes(f));
  for (const f of pages) {
    const html = fs.readFileSync(f, "utf8"), head = html.split("</head>")[0];
    assert.match(head, /<script src="\/assets\/js\/arrive\.js\?v=\d+"><\/script>/, f + " loads arrive.js in <head>");
    assert.match(head, /<link rel="expect" href="#ready" blocking="render">/, f + " waits for #ready");
    assert.match(html, /<script src="\/assets\/js\/common\.js\?v=\d+"><\/script><i id="ready" hidden><\/i>/, f + ": #ready comes straight after common.js");
  }
  const css = fs.readFileSync("assets/css/style.css", "utf8");
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*@view-transition \{ navigation: auto; \}/, "off with reduced motion");
  // the cursor rail rests off screen, so its keyframes must say where they end
  for (const k of ["vt-in", "vt-in-back"]) assert.match(css, new RegExp("@keyframes " + k + " \\{(?:[^{}]*\\{[^}]*\\})*?\\s*to \\{ transform: none; \\}"), k);
  // old page, new page and cursor rail keep in step: the same stops in each
  const stops = (k) => (css.match(new RegExp("@keyframes " + k + " \\{([\\s\\S]*?)\\n\\}"))[1].match(/(\d+%|to)(?= \{)/g) || []).map((x) => (x === "to" ? "100%" : x)).join();
  for (const k of ["vt-out", "vt-in-back", "vt-out-back"]) assert.equal(stops(k), stops("vt-in"), k + " has the same stops as vt-in");
});

test("share cards: every page in search points at its own 1200×630 card, stamped with its hash", () => {
  const jpegSize = (buf) => { // width and height from the JPEG's frame header
    for (let i = 2; i < buf.length;) {
      const marker = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  };
  const pages = ["index.html", "studio.html", "about.html", "art.html"].concat(fs.readdirSync("work").map((f) => "work/" + f));
  const seen = new Set();
  for (const f of pages) {
    const html = fs.readFileSync(f, "utf8");
    const m = /<meta property="og:image" content="https:\/\/www\.charlestoriola\.com(\/assets\/img\/cards\/[\w-]+\.jpg)\?v=(\w{8})">/.exec(html);
    assert.ok(m, f + " has a share card, stamped");
    // the stamp follows the picture, so chat apps fetch a retaken card afresh
    assert.equal(m[2], crypto.createHash("sha1").update(fs.readFileSync("." + m[1])).digest("hex").slice(0, 8), f + ": stamp matches the card");
    assert.ok(!seen.has(m[1]), f + ": each page has its own card"); seen.add(m[1]);
    assert.deepEqual(jpegSize(fs.readFileSync("." + m[1])), [1200, 630], m[1]);
    assert.match(html, /<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">/, f);
  }
});

// ---------------------------------------------------------------- guestbook
const G = await import("../api/_lib/guestbook.js");
const squiggle = (n = 20, y = 30) => [Array.from({ length: n }, (_, i) => [10 + i, y + (i % 3)]).flat()];

test("guestbook: drawings are numbers on the grid; bad ones, bots and rushers are turned away", async () => {
  const a = visitor(IPHONE, "41.58.1.2", { "x-vercel-ip-country": "NG", "x-vercel-ip-city": "Lagos" });
  const sign = (p, who = a) => call("guest.sign", { elapsed: 5000, ...p }, who);
  assert.equal((await sign({ strokes: [] })).status, 400);
  assert.equal((await sign({ strokes: [[1, 2, 3]] })).status, 400, "odd number of values");
  assert.equal((await sign({ strokes: [[500, 2, 3, 4]] })).status, 400, "off the grid");
  assert.equal((await sign({ strokes: [["<svg>", 2, 3, 4]] })).status, 400, "not a number");
  assert.equal((await sign({ strokes: [[1, 1, 2, 2]] })).status, 400, "too little to be a drawing");
  assert.equal((await sign({ strokes: squiggle(), elapsed: 300 })).status, 400, "too quick");
  assert.equal((await sign({ strokes: squiggle(), website: "spam.com" })).data.ok, true);
  assert.equal((await db().list("guestbook")).length, 0, "the hidden field: nothing kept");
  const ok = await sign({ strokes: squiggle(), name: "  Ada <b>Lovelace</b>  " });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const [g] = await db().list("guestbook");
  assert.equal(g.status, "pending"); assert.equal(g.name, "Ada bLovelace/b");
  assert.deepEqual(g.place, { city: "Lagos", country: "NG" });
  assert.ok(!JSON.stringify(g).includes("41.58.1.2"), "no IP address kept");
  await sign({ strokes: squiggle(), showPlace: false }, visitor(IPHONE, "41.58.1.3"));
  assert.equal((await db().list("guestbook")).find((x) => !x.name).place, null, "they can leave the city off");
  // three a day each
  await sign({ strokes: squiggle() }); await sign({ strokes: squiggle() });
  assert.equal((await sign({ strokes: squiggle() })).status, 429);
  assert.equal((await call("desk.summary", {}, { cookie: signedIn() })).data.guests, 4);
});

test("guestbook: putting one up writes it into the art page's Doodle wall folder; taking it down and binning", async () => {
  await withGitHub(async (repo) => {
    await call("guest.sign", { elapsed: 5000, strokes: squiggle(20, 10).concat([[50, 50]]), name: "Tolu" }, visitor(IPHONE, "41.58.1.2", { "x-vercel-ip-city": "Abuja", "x-vercel-ip-country": "NG" }));
    const c = { cookie: signedIn() };
    const [g] = (await call("guest.list", {}, c)).data.guests;
    assert.equal(g.where, "Abuja");
    const up = await call("guest.approve", { id: g.id }, c);
    assert.equal(up.status, 200, JSON.stringify(up.data)); assert.ok(up.data.sha);
    // the wall may already hold drawings Charles has put up: the new one goes first, the rest stay
    const before = JSON.parse(fs.readFileSync("data/guestbook.json", "utf8"));
    const wall = JSON.parse(repo.file("data/guestbook.json"));
    assert.deepEqual(wall.map((x) => [x.id, x.name]), [[g.id, "Tolu"]].concat(before.map((x) => [x.id, x.name])));
    const about = repo.file("art.html");
    assert.ok(!repo.file("about.html").includes("gb-card"), "About keeps only the pad");
    assert.match(about, new RegExp('<!-- data:guestbook --><div class="gb-wall" data-count="' + (before.length + 1) + '"><figure class="gb-card"><svg viewBox="0 0 100 66"'));
    assert.match(about, /<path pathLength="1" style="--d:0\.00s;--t:[\d.]+s" d="M10 10l1 1l1 1l1 -2/);
    assert.match(about, /d="M50 50h0"/, "a single dot is still drawn");
    assert.match(about, /<b>Tolu<\/b> · Abuja <time datetime="\d{4}-\d\d-\d\d">/);
    // it's the home page's doodle of the week, for a week from when it went up
    const pinned = wall[0].pinned;
    assert.ok(pinned > 0, "the wall remembers when it went up");
    const home = repo.file("index.html");
    assert.match(home, new RegExp('<!-- data:doodle-week --><section class="doodle-week" data-until="' + (pinned + 7 * 864e5) + '"[^>]*hidden>'));
    assert.match(home, /Doodle of the week[\s\S]*<figure class="gb-card"><svg[^>]*aria-label="A drawing by Tolu"[\s\S]*<!-- \/data:doodle-week -->/);
    assert.match(home, /<!-- data:testimonials -->/, "the rest of the home page is untouched");
    const down = await call("guest.hide", { id: g.id }, c);
    assert.ok(down.data.sha);
    assert.equal(JSON.stringify(JSON.parse(repo.file("data/guestbook.json"))), JSON.stringify(before), "taken down: the wall is as it was");
    assert.match(repo.file("art.html"), new RegExp('<!-- data:guestbook --><div class="gb-wall" data-count="' + before.length + '">'));
    assert.equal((await db().get("guestbook", g.id)).status, "hidden");
    assert.doesNotMatch(repo.file("index.html"), /aria-label="A drawing by Tolu"/, "taken down: off the home page too");
    await call("guest.bin", { id: g.id }, c);
    assert.equal(await db().get("guestbook", g.id), null);
  });
});

test("guestbook: a drawing sent from a page with the dock's pen keeps its page, on the wall and in Backstage", async () => {
  await withGitHub(async (repo) => {
    const who = visitor(IPHONE, "41.58.1.9", { "x-vercel-ip-city": "Lagos", "x-vercel-ip-country": "NG" });
    assert.equal((await call("guest.sign", { elapsed: 5000, strokes: squiggle(), on: "/work/fipco" }, who)).status, 200);
    assert.equal((await call("guest.sign", { elapsed: 5000, strokes: squiggle(), on: "javascript:alert(1)" }, who)).status, 200);
    const c = { cookie: signedIn() };
    const rows = (await call("guest.list", {}, c)).data.guests;
    assert.deepEqual(rows.map((g) => g.on).sort(), ["/work/fipco", null], "a junk page is dropped, the drawing kept");
    const g = rows.find((x) => x.on);
    await call("guest.approve", { id: g.id }, c);
    assert.equal(JSON.parse(repo.file("data/guestbook.json"))[0].on, "/work/fipco");
    assert.match(repo.file("art.html"), /<b>Someone<\/b> · Lagos <span class="gb-on">on \/work\/fipco<\/span> <time/);
  });
  const draw = fs.readFileSync("assets/js/draw.js", "utf8");
  assert.match(draw, /action: "guest\.sign"/); assert.match(draw, /on: PAGE/);
});

test("guestbook: Backstage actions need a session; the art page's wall matches data/guestbook.json", async () => {
  for (const a of ["guest.list", "guest.approve", "guest.hide", "guest.bin"]) assert.equal((await call(a, { id: "x" })).status, 401, a);
  assert.ok(!fs.readFileSync("about.html", "utf8").includes("data:guestbook"), "the wall lives on the art page");
  const about = fs.readFileSync("art.html", "utf8");
  assert.equal(about.match(/<!-- data:guestbook -->([\s\S]*?)<!-- \/data:guestbook -->/)[1], G.renderGuestbook(JSON.parse(fs.readFileSync("data/guestbook.json", "utf8"))));
});

// ---------------------------------------------------------------- live presence
const P = await import("../api/_lib/presence.js");
test("presence: cursors are shared only with people on the same page, labelled by city; bots and yourself left out", async () => {
  P._reset();
  const now = Date.now();
  const ctx = (ip, extra = {}, t = now, session = null) => ({ ...visitor(IPHONE, ip, extra), now: t, session });
  const a = ctx("41.58.1.2"), b = ctx("102.89.3.3", { "x-vercel-ip-city": "Abuja" });
  const moved = await P.sync({ p: "/studio", pts: [-120, 400, 0, -100, 420, 100], s: 300 }, a);
  assert.deepEqual(moved.others, []); assert.equal(moved.wait, P.FAST, "just moved: check again soon");
  const seen = await P.sync({ p: "/studio", pts: [] }, b);
  assert.equal(seen.others.length, 1);
  assert.deepEqual([seen.others[0].who, seen.others[0].pts, seen.others[0].me], ["lagos", [-120, 400, 0, -100, 420, 100], false]);
  assert.match(seen.others[0].k, /^[0-9a-f]{6}$/);
  assert.ok(!JSON.stringify(seen).includes("41.58") && !JSON.stringify(await db().list("presence")).includes("41.58"), "no IP address");
  assert.equal((await P.sync({ p: "/about", pts: [] }, ctx("102.89.3.4"))).others.length, 0, "another page: nobody");
  assert.equal((await P.sync({ p: "/studio", pts: [] }, ctx("41.58.1.2", {}, now + 2000))).others.length, 0, "you don't see yourself");
  assert.equal((await P.sync({ p: "/studio", pts: [1, 2, 3] }, { ...visitor("Googlebot/2.1", "66.249.66.1"), now })).off, true);
  // Charles, signed in to Backstage, is labelled as himself
  await P.sync({ p: "/studio", pts: [0, 100, 0] }, ctx("81.2.69.160", {}, now, { e: "owner@example.com" }));
  const two = await P.sync({ p: "/studio", pts: [] }, ctx("102.89.3.5", {}, now + 10));
  assert.deepEqual(two.others.map((o) => [o.who, o.me]).sort(), [["charles", true], ["lagos", false]]);
  // a batch more than 9 seconds old has gone
  assert.equal((await P.sync({ p: "/studio", pts: [] }, ctx("102.89.3.6", {}, now + 10000))).others.length, 0);
  assert.deepEqual(P.cleanPts([1, 2, "x"]), []); assert.deepEqual(P.cleanPts([99999, -5, 50]), [3000, 0, 50]);
  assert.equal(P.cleanPts(Array(300).fill(1)).length, P.MAX_PTS * 3);
  assert.equal(await P.cleanup(now + 2 * 3600e3), 2, "only people who moved have a record");
});

test("presence: one call every 1.5 s each; the budget counts documents read and written, slows everyone at half and switches off when spent", async () => {
  P._reset();
  const now = Date.now(), a = { ...visitor(IPHONE, "41.58.1.2"), now, session: null };
  await P.sync({ p: "/", pts: [0, 10, 0] }, a);
  await P.sync({ p: "/", pts: [5, 15, 0] }, { ...a, now: now + 500 });
  assert.equal((await db().list("presence"))[0].pts[0], 0, "too soon: not saved");
  const day = (await import("../api/_lib/visits.js")).dayOf(now);
  // a crowd: every read document counts, not just every call
  for (let i = 0; i < 20; i++) await db().set("presence", "p-crowd" + i, { page: "/x", pts: [0, 0, 0], t: now + 1000, who: "someone", me: false });
  P._reset();
  for (let i = 0; i < 6; i++) await P.sync({ p: "/", pts: [1, 2, 0] }, { ...visitor(IPHONE, "10.1.0." + i), now: now + 1500 + i * 1100 });
  const reads = (await db().get("limits", "presence-reads-" + day)).count;
  assert.ok(reads >= P.LIST_MAX * 2, "reads counted by the document (" + reads + ")");
  assert.ok((await db().get("limits", "presence-writes-" + day)).count >= 6, "writes counted");
  // one list read serves an instance for a second
  P._reset();
  const before = (await db().get("limits", "presence-reads-" + day)).count;
  for (let i = 0; i < 25; i++) await P.sync({ p: "/", pts: [] }, { ...visitor(IPHONE, "10.2.0." + i), now: now + 2000 });
  assert.ok((await db().get("limits", "presence-reads-" + day)).count - before <= P.LIST_MAX + 1, "25 calls in the same second: one read of the list");
  // past half the reads: slower for everyone
  P._reset();
  await db().set("limits", "presence-reads-" + day, { count: P.READ_BUDGET * 0.6 });
  let r = null;
  for (let i = 0; i < 30 && !(r && r.slow); i++) r = await P.sync({ p: "/", pts: [] }, { ...visitor(IPHONE, "10.3.0." + i), now: now + 4000 + i * 1100 });
  assert.equal(r.slow, 2); assert.ok(r.wait === P.FAST * 2 || r.wait === P.SLOW * 2, "twice as long between check-ins");
  // spent: off
  P._reset();
  await db().set("limits", "presence-writes-" + day, { count: P.WRITE_BUDGET });
  let off = null;
  for (let i = 0; i < 30 && off === null; i++) { const x = await P.sync({ p: "/", pts: [1, 1, 0] }, { ...visitor(IPHONE, "10.4.0." + i), now: now + 60000 + i * 1100 }); if (x.off) off = i; }
  assert.ok(off !== null && off < 26, "off within one chunk of the budget");
  assert.equal((await call("presence.sync", { p: "/", pts: [] }, visitor(IPHONE, "10.9.9.9"))).data.off, true, "the API says off too");
  assert.match(fs.readFileSync("assets/js/common.js", "utf8"), /3000 \* \(r\.slow \|\| 1\)/, "the browser slows down too");
});

test("night mode: dims after dark in Abuja, before the first paint, and every public page can switch it", () => {
  const arrive = fs.readFileSync("assets/js/arrive.js", "utf8");
  const common = fs.readFileSync("assets/js/common.js", "utf8");
  const css = fs.readFileSync("assets/css/style.css", "utf8");
  assert.match(arrive, /timeZone: "Africa\/Lagos"/, "Abuja time");
  assert.match(arrive, /NIGHT_FROM = 19, NIGHT_TO = 6/);
  assert.match(arrive, /html\.classList\.toggle\("night", on\)/, "set early, in the head script");
  assert.match(common, /class="dock-tool dock-night"/, "the moon / sun on the dock");
  assert.match(common, /localStorage\.setItem\("ct-night"/, "a visitor's choice is kept");
  assert.match(common, /until: nextSwitch\(\)/, "…until the next sunset or sunrise");
  assert.match(css, /html\.night \{[^}]*--bg: #131418/);
  assert.match(css, /html\.night \.hero-figure img \{ filter: saturate\(\.68\) brightness\(\.78\) contrast\(1\.12\); \}/, "the hero blue is calmer at night");
  // every page a visitor can reach loads the early script, so none flashes light
  for (const f of execFileSync("git", ["ls-files", "*.html"]).toString().trim().split("\n")) {
    if (/^(backstage|scripts\/)/.test(f)) continue;
    assert.match(fs.readFileSync(f, "utf8"), /\/assets\/js\/arrive\.js\?v=/, f + " loads arrive.js in the head");
  }
  // no surface is hard-coded white outside the little illustrated scenes
  const rules = css.split("\n").filter((l) => /^\.(project|kind-word|window|spot|case-stats|swatch|cf-|gb-tools|contact-sent)\b/.test(l));
  for (const l of rules) assert.doesNotMatch(l, /background: #fff\b/, l.slice(0, 60));
});

test("404: the empty folder is a game (fill the folder), with no inline styles or scripts", () => {
  const page = fs.readFileSync("404.html", "utf8"), js = fs.readFileSync("assets/js/lost.js", "utf8");
  assert.match(page, /<main class="nf">/);
  assert.match(page, /<canvas tabindex="0" role="img" aria-label="Fill the folder/);
  assert.match(page, /\/assets\/js\/lost\.js\?v=/);
  assert.doesNotMatch(page, /style="/, "styles live in style.css");
  assert.doesNotMatch(page, /<script>(?!<\/script>)/, "no inline scripts");
  assert.match(js, /const BEST = "ct-404-best"/, "the best score stays in this browser");
  assert.match(js, /This folder has " \+ files \+ "\."/);
  assert.match(js, /touch-action|setPointerCapture/);
  assert.match(js, /visibilitychange/, "pauses in a hidden tab");
});

test("doodle of the week: the most recently pinned doodle, hidden by the page after a week", async () => {
  const { doodleOfTheWeek, renderDoodleWeek, WEEK_MS } = await import("../api/_lib/guestbook.js");
  const a = { id: "a", name: "Old", at: 100, strokes: [[1, 1, 2, 2]] }, b = { id: "b", name: "Drawn earlier, pinned later", at: 50, pinned: 500, strokes: [[1, 1]] };
  assert.equal(doodleOfTheWeek([a, b]).id, "b", "goes by when it went up, not when it was drawn");
  assert.equal(renderDoodleWeek([]), "", "no doodles: nothing on the home page");
  assert.match(renderDoodleWeek([a]), new RegExp('data-until="' + (100 + WEEK_MS) + '"'));
  const js = fs.readFileSync("assets/js/guestbook.js", "utf8");
  assert.match(js, /Date\.now\(\) < Number\(week\.getAttribute\("data-until"\)/);
  assert.match(fs.readFileSync("index.html", "utf8"), /\/assets\/js\/guestbook\.js\?v=/);
  assert.match(fs.readFileSync("assets/js/art.js", "utf8"), /location\.hash === "#doodle-wall"/, "See the whole wall opens the folder");
});

test("art: a rejected logo can open side by side with the one that shipped", () => {
  const js = fs.readFileSync("assets/js/art.js", "utf8");
  const finals = [...js.matchAll(/\["\/assets\/img\/rejected\/[^"]+", "[^"]+", "[^"]+", null, null, "([^"]+)"\]/g)].map((m) => m[1]);
  assert.ok(finals.length >= 3, "PrimeTEK SSC (two concepts) and El-Pantomath");
  for (const f of finals) assert.ok(fs.existsSync(f.slice(1)), f + " exists");
  assert.match(js, /<span class="final-tag">vs\. what shipped<\/span>/);
  assert.match(js, /lb\.classList\.add\("pair"\)/);
});

test("start a project: four questions write the contact message, and Visitors counts the briefs", async () => {
  const about = fs.readFileSync("about.html", "utf8"), js = fs.readFileSync("assets/js/brief.js", "utf8");
  assert.match(about, /<section class="brief" id="start"[^>]*hidden>/, "hidden until the script runs: without it the plain form is all there is");
  assert.equal((about.match(/<fieldset class="brief-step"/g) || []).length, 4);
  assert.ok(about.indexOf('class="brief"') < about.indexOf('id="message"'), "it sits above the form it fills");
  assert.match(about, /\/assets\/js\/brief\.js\?v=/);
  assert.match(fs.readFileSync("index.html", "utf8"), /href="\/about#start">start a project<\/a>/);
  assert.match(js, /form\.elements\.message\.value = /, "it writes the message; nothing is sent from the builder");
  assert.doesNotMatch(js, /fetch\(|sendBeacon/);
  assert.match(js, /g: "brief"/);
  const { GOALS } = await import("../api/_lib/visits.js");
  assert.ok(GOALS.includes("brief"));
  assert.match(fs.readFileSync("assets/js/backstage-desk.js", "utf8"), /brief: \["Built a project brief"/);
});

test("weekly email: Mondays only, once a week, the week before in Abuja time; Backstage can turn it off or send one now", async () => {
  const D = await import("../api/_lib/digest.js");
  // Monday 28 Dec 2026, 00:05 in Abuja = Sunday 27 Dec 23:05 UTC (when the daily job runs)
  const monday = Date.parse("2026-12-27T23:05:00Z");
  assert.deepEqual(D.lastWeek(monday), ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
  assert.deepEqual(D.lastWeek(Date.parse("2026-12-30T10:00:00Z")), D.lastWeek(monday), "any day of the week means the same last full week");
  const mk = (id, start, extra) => db().set("visits", id, { day: V.dayOf(start), start, last: start + 60e3, away: true, vid: id.slice(0, 2), pages: [{ p: "/", t: 0, d: 30 }, { p: "/work/fipco", t: 31, d: 60 }], n: 2, dur: 90,
    browser: "Chrome", os: "Android", device: "phone", model: "TECNO", src: "WhatsApp", ref: "", country: "NG", region: "FC", city: "Abuja", screen: "", lang: "", ...extra });
  await mk("aa-1", Date.parse("2026-12-24T10:00:00Z"), { goals: [{ g: "brief", to: "build", p: "/about", t: 1 }, { g: "message", to: "build", p: "/about", t: 2 }] });
  await mk("bb-1", Date.parse("2026-12-24T11:00:00Z"), { src: "Google" });
  await mk("cc-1", Date.parse("2026-12-26T09:00:00Z"), {});
  await mk("dd-1", Date.parse("2026-12-16T09:00:00Z"), {});   // the week before: for the comparison
  await mk("ee-1", Date.parse("2026-12-28T09:00:00Z"), {});   // this week: not in it
  await db().set("messages", "m1", { name: "Ada", email: "ada@example.com", topic: "build", message: "Hello there", createdAt: Date.parse("2026-12-24T10:01:00Z"), read: false, spam: false, archived: false, deletedAt: null });
  await db().set("messages", "m2", { name: "Spam", email: "x@example.com", topic: "other", message: "buy now", createdAt: Date.parse("2026-12-24T10:01:00Z"), read: false, spam: true, archived: false, deletedAt: null });
  await db().set("guestbook", "g1", { status: "pending", strokes: [], createdAt: monday - 864e5 });
  const d = await D.build(monday);
  assert.equal(d.subject, "Your week: 3 visits, 1 message, 1 doodle waiting");
  assert.match(d.text, /21 Dec to 27 Dec 2026 \(Abuja time\)/);
  assert.match(d.text, /Visits: 3 from 3 people, up 200% on the week before\./);
  assert.match(d.text, /Busiest day: Thursday 24 Dec, with 2 visits\./);
  assert.match(d.text, /1 visit did something \(33\.3%\):\n  Sent a message: 1\n  Built a project brief: 1/);
  assert.match(d.text, /Where they came from:\n  WhatsApp: 2\n  Google: 1/);
  assert.match(d.text, /Messages this week: 1 \(1 unread in the Mailbox\)\n  Doodles waiting to go up: 1/);
  assert.doesNotMatch(d.text, /\*|<b>/, "plain text");
  assert.doesNotMatch(d.text, /What they opened:\n  build/, "a message's topic isn't something they opened");
  // the daily job: not on other days, once on Monday, never twice
  assert.deepEqual(await D.maybeSend(monday - 864e5), { sent: false, why: "not Monday" });
  assert.equal((await D.maybeSend(monday)).sent, true);
  assert.equal(outbox().at(-1).to, "owner@example.com"); assert.equal(outbox().at(-1).subject, d.subject);
  assert.deepEqual(await D.maybeSend(monday + 3600e3), { sent: false, why: "already sent" });
  // Backstage
  const c = { cookie: signedIn() };
  assert.equal((await call("digest.get", {}, c)).data.on, true);
  assert.equal((await call("digest.get", {})).status, 401, "admin only");
  assert.equal((await call("digest.set", { on: false }, c)).data.on, false);
  assert.deepEqual(await D.maybeSend(monday + 7 * 864e5), { sent: false, why: "off" });
  const now = await call("digest.send", {}, c);
  assert.equal(now.status, 200); assert.match(now.data.subject, /^Your week: /);
  // the daily job runs it
  assert.match(fs.readFileSync("api/cron.js", "utf8"), /await weeklyEmail\(Date\.now\(\)\)/);
});

test("holidays: snow and a hat on 25 December, fireworks and 2027 glasses on 1 January (Abuja), with a preview switch", () => {
  const js = fs.readFileSync("assets/js/common.js", "utf8");
  const src = js.slice(js.indexOf("  function festiveDay()"), js.indexOf("  function setupFestive()"));
  const at = (iso, search = "") => new Function("location", "URLSearchParams", src + "; return festiveDay();")({ search }, URLSearchParams);
  const RealDate = Date;
  const on = (iso, search) => { globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [iso])); } }; try { return at(iso, search); } finally { globalThis.Date = RealDate; } };
  assert.equal(on("2026-12-25T10:00:00Z"), "christmas");
  assert.equal(on("2026-12-24T23:30:00Z"), "christmas", "already the 25th in Abuja");
  assert.equal(on("2026-12-25T23:30:00Z"), null, "the 26th in Abuja");
  assert.equal(on("2027-01-01T12:00:00Z"), "newyear");
  assert.equal(on("2026-12-31T23:10:00Z"), "newyear", "midnight in Abuja comes an hour before UTC");
  assert.equal(on("2026-12-24T10:00:00Z"), null);
  assert.equal(on("2026-12-24T10:00:00Z", "?festive=newyear"), "newyear", "preview");
  assert.equal(on("2026-12-24T10:00:00Z", "?festive=<x>"), null, "only the two names");
  const setup = js.slice(js.indexOf("  function setupFestive()"), js.indexOf("  const HAT ="));
  assert.match(setup, /backstage-page/, "not in Backstage");
  assert.match(setup, /prefers-reduced-motion: reduce\)"\)\.matches\) return;\s*sky\(day\)/, "no snow or fireworks with reduced motion; the hat and glasses still show");
  assert.match(js, /setupNight\(\);\n\s*setupFestive\(\);/);
  assert.match(fs.readFileSync("assets/css/style.css", "utf8"), /\.festive-sky \{[^}]*pointer-events: none;/, "never in the way of a click");
});

// ---------------------------------------------------------------- the vision board
const VB = await import("../api/_lib/vision.js");
const vsave = (board) => call("vision.save", board, { cookie: signedIn() });
// the board reads the Logo wall, kind words and doodles from the repo: here, the files on disk
const localRepo = async (fn) => { const was = config.githubDriver; config.githubDriver = "local"; try { await fn(); } finally { config.githubDriver = was; } };

test("vision board: Backstage only, and what's saved is cleaned", async () => {
  for (const a of ["vision.get", "vision.save", "vision.photo", "vision.photoGet", "vision.seal"]) assert.equal((await call(a, {})).status, 401, a + " needs sign-in");
  const r = await vsave({
    word: { text: "  Bolder.  ", x: 9999, y: -5, r: 40 },
    items: [
      { id: "g1", kind: "goal", title: "Run a workshop", x: 100, y: 200, r: 3 },
      { id: "c1", kind: "clip", text: "Make the work <b>you</b> want", x: 10, y: 10 },
      { id: "x1", kind: "rocket", x: 1, y: 1 },                       // unknown: dropped
      { id: "bad id!", kind: "clip", text: "nope" },                   // bad id: dropped
      { id: "g2", kind: "goal", title: "", x: 1, y: 1 },               // no title: dropped
    ],
    strings: [{ a: "g1", b: "c1" }, { a: "c1", b: "g1" }, { a: "g1", b: "gone" }, [1, 2]],
    ink: [{ c: "r", w: 5, p: "10,10,20,25,30,40" }, { c: "zz", w: 99, p: "1,2,3" }, { p: "5000,-4" }],
  });
  assert.equal(r.status, 200);
  const b = r.data;
  assert.deepEqual(b.word, { text: "Bolder.", x: VB.W, y: 0, r: 12 }, "clamped to the board");
  assert.deepEqual(b.items.map((x) => x.id), ["g1", "c1"]);
  assert.equal(b.items[1].text, "Make the work <b>you</b> want", "kept as text; the board draws it with textContent");
  assert.deepEqual(b.strings, [{ a: "g1", b: "c1" }], "one string, both ends on the board, no doubles");
  assert.deepEqual(b.ink, [{ c: "r", w: 5, p: "10,10,20,25,30,40" }, { c: "b", w: 4, p: String(VB.W) + ",0" }], "odd or broken strokes dropped, points kept on the board");
  const stored = await db().get("vision", "board");
  assert.ok(!stored.ink.some((s) => Array.isArray(s.p)), "no arrays inside arrays (Firestore can't store them)");
  assert.ok(stored.strings.every((s) => !Array.isArray(s)));
  const tooMuch = await vsave({ items: Array.from({ length: VB.MAX_ITEMS + 1 }, (_, i) => ({ id: "c" + i, kind: "clip", text: "x" })) });
  assert.equal(tooMuch.status, 400);
});

test("vision board: goals keep score by themselves; dream clients are signed from the Logo wall", () => localRepo(async () => {
  const t0 = Date.now();
  await db().set("messages", "old", { createdAt: t0 - 5000, name: "before" });
  const r = await vsave({ items: [
    { id: "m", kind: "goal", title: "Two messages", track: "messages", target: 2, x: 10, y: 10 },
    { id: "l", kind: "goal", title: "New logos", track: "logos", target: 3, x: 10, y: 10 },
    { id: "k", kind: "goal", title: "Kind words", track: "kind", target: 1, x: 10, y: 10 },
    { id: "h", kind: "goal", title: "By hand", done: 123, x: 10, y: 10 },
    { id: "d1", kind: "dream", name: "PrimeTEK", x: 10, y: 10 },
    { id: "d2", kind: "dream", name: "a Nigerian airline", x: 10, y: 10 },
  ] });
  const by = (b) => Object.fromEntries(b.items.map((x) => [x.id, x]));
  let g = by(r.data);
  assert.equal(g.m.have, 0, "messages count from when it was pinned");
  assert.equal(g.l.have, 0, "logos already on the wall don't count");
  assert.equal(g.l.base, JSON.parse(fs.readFileSync("data/clients.json", "utf8")).length);
  assert.ok(g.k.have >= 1 && g.k.done, "a total that's already there is done at once");
  assert.equal(g.h.done, 123, "ticked by hand");
  assert.ok(g.d1.signed, "PrimeTEK SSC is on the Logo wall");
  assert.equal(g.d1.logo.src, "/assets/img/clients/primetek-ssc.webp");
  assert.equal(g.d2.signed, null);
  // two messages arrive
  await db().set("messages", "a", { createdAt: Date.now() + 1, name: "a" });
  await db().set("messages", "s", { createdAt: Date.now() + 1, name: "spam", spam: true });
  await db().set("messages", "b", { createdAt: Date.now() + 2, name: "b" });
  g = by((await call("vision.get", {}, { cookie: signedIn() })).data);
  assert.equal(g.m.have, 2); assert.ok(g.m.done, "reached: done, and saved");
  assert.ok((await db().get("vision", "board")).items.find((x) => x.id === "m").done);
  // Backstage can't fake the server's numbers
  const forged = await vsave({ items: [g.m, { ...g.l, base: -50, since: 1, done: 5 }, { ...g.d2, signed: 9, logo: { src: "x" } }] });
  g = by(forged.data);
  assert.equal(g.l.base, JSON.parse(fs.readFileSync("data/clients.json", "utf8")).length); assert.equal(g.l.done, null);
  assert.equal(g.d2.signed, null);
  // a new target starts over
  g = by((await vsave({ items: [{ ...by((await call("vision.get", {}, { cookie: signedIn() })).data).m, target: 50 }] })).data);
  assert.equal(g.m.done, null); assert.equal(g.m.have, 2);
}));

test("vision board: visitors this month and project briefs count from the saved day totals", async () => {
  const now = Date.UTC(2027, 2, 20, 12);                 // 20 March 2027
  await db().set("visitdays", "2027-02-28", { day: "2027-02-28", visitors: 999, goals: { brief: 9 } });
  await db().set("visitdays", "2027-03-01", { day: "2027-03-01", visitors: 40, goals: { brief: 1 } });
  await db().set("visitdays", "2027-03-19", { day: "2027-03-19", visitors: 60, goals: { brief: 2 } });
  await VB.save({ items: [
    { id: "v", kind: "goal", title: "Visitors", track: "visitors", target: 100, x: 1, y: 1 },
    { id: "b", kind: "goal", title: "Briefs", track: "briefs", target: 5, x: 1, y: 1 },
  ] }, Date.UTC(2027, 2, 1, 6));
  const b = await VB.get(now);
  const v = b.items.find((x) => x.id === "v"), br = b.items.find((x) => x.id === "b");
  assert.equal(v.have, 100, "March only"); assert.ok(v.done);
  assert.equal(br.have, 3, "briefs from the day it was pinned (that morning's count, live, was its start)");
});

test("vision board: the time capsule stays sealed until its day, even to Backstage", async () => {
  const now = Date.UTC(2026, 11, 28, 12);
  assert.equal((await call("vision.seal", { text: "  " }, { cookie: signedIn() })).status, 400, "something to seal");
  await assert.rejects(VB.seal({ text: "hi", openOn: "2026-12-28" }, now), /tomorrow/);
  await assert.rejects(VB.seal({ text: "hi", openOn: "2040-01-01" }, now), /Ten years/);
  const s = await VB.seal({ text: "Dear me: did you do it?" }, now);
  assert.deepEqual(s.capsule, { sealed: true, sealedAt: now, openOn: "2026-12-31", days: 3 }, "this year's last day by default, in Abuja");
  const before = await VB.get(Date.UTC(2026, 11, 30, 22, 59));   // 23:59 on the 30th in Abuja
  assert.ok(!JSON.stringify(before).includes("did you do it"), "the text never leaves the server early");
  assert.equal(before.capsuleNote.sealed, true);
  await assert.rejects(VB.seal({ text: "another" }, now), /already a sealed letter/);
  const after = await VB.get(Date.UTC(2026, 11, 30, 23, 0));     // midnight in Abuja
  assert.deepEqual([after.capsuleNote.open, after.capsuleNote.text], [true, "Dear me: did you do it?"]);
  const next = await VB.seal({ text: "next year", openOn: "2027-12-31" }, Date.UTC(2027, 0, 2));
  assert.equal(next.capsule.openOn, "2027-12-31", "once it's open, a new one can be sealed");
});

test("vision board: photos are private documents, forgotten a day after they come down", async () => {
  const data = "data:image/webp;base64," + "A".repeat(400);
  assert.equal((await call("vision.photo", { data: "data:text/html;base64,AAAA" }, { cookie: signedIn() })).status, 400);
  assert.equal((await call("vision.photo", { data: "data:image/webp;base64," + "A".repeat(VB.MAX_PHOTO) }, { cookie: signedIn() })).status, 400, "too big");
  const id = (await call("vision.photo", { data }, { cookie: signedIn() })).data.id;
  assert.equal((await call("vision.photoGet", { id }, { cookie: signedIn() })).data.data, data);
  const t = Date.now();
  await VB.save({ items: [{ id: "p", kind: "photo", photo: id, x: 1, y: 1 }] }, t);
  await VB.save({ items: [] }, t + 1000);
  assert.ok((await db().get("visionPhotos", id)).orphanAt, "marked, so Undo can still bring it back");
  await VB.save({ items: [{ id: "p", kind: "photo", photo: id, x: 1, y: 1 }] }, t + 2000);
  assert.equal((await db().get("visionPhotos", id)).orphanAt, null, "pinned again: kept");
  await VB.save({ items: [] }, t + 3000);
  await VB.save({ items: [{ id: "q", kind: "clip", text: "x", x: 1, y: 1 }] }, t + 4000);
  await VB.save({ items: [{ id: "p", kind: "photo", photo: "zz", x: 1, y: 1 }] }, t + 5000);
  await VB.save({ items: [] }, t + 3000 + 864e5 + 1);
  assert.equal(await db().get("visionPhotos", id), null, "gone a day later");
});
