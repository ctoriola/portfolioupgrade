// Runs the Firestore REST driver against the real Firestore emulator.
// Not part of `npm test` (it needs the emulator running). Run with:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --test tests/firestore-emulator.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Set FIRESTORE_EMULATOR_HOST");
Object.assign(process.env, { DB_DRIVER: "firestore", FIREBASE_PROJECT_ID: "demo-backstage" });
const { db } = await import("../api/_lib/db.js");
const { limit } = await import("../api/_lib/limit.js");

test("set, get, merge, list and delete round-trip every value type", async () => {
  const doc = { s: "Hi, I'm Charles", n: 42, f: 1.5, b: true, z: null, arr: [1, "two", { three: 3 }], map: { a: { b: "c" } } };
  await db().set("t_round", "one", doc);
  assert.deepEqual(await db().get("t_round", "one"), doc);
  await db().merge("t_round", "one", { n: 43, extra: "x" });
  const merged = await db().get("t_round", "one");
  assert.equal(merged.n, 43); assert.equal(merged.extra, "x"); assert.equal(merged.s, doc.s);
  await db().set("t_round", "two", { order: 1 });
  await db().set("t_round", "three", { order: 2 });
  const rows = await db().list("t_round", { orderBy: "order", desc: true });
  assert.deepEqual(rows.map((r) => r.id), ["three", "two"]);
  await db().del("t_round", "one");
  assert.equal(await db().get("t_round", "one"), null);
  await db().del("t_round", "missing"); // deleting nothing is fine
});

test("ids with odd characters work", async () => {
  await db().set("t_ids", "a b+c=d", { ok: 1 });
  assert.deepEqual(await db().get("t_ids", "a b+c=d"), { ok: 1 });
});

test("update() is atomic: 8 parallel read-change-writes all land", async () => {
  await Promise.all(Array.from({ length: 8 }, () =>
    db().update("t_count", "x", (cur) => ({ data: { n: (cur?.n || 0) + 1 }, value: true }))));
  assert.equal((await db().get("t_count", "x")).n, 8);
});

test("incr() is atomic under a flood: 40 parallel increments all land", async () => {
  const values = await Promise.all(Array.from({ length: 40 }, () => db().incr("t_incr", "y", "count", 1, { tag: "z" })));
  assert.equal((await db().get("t_incr", "y")).count, 40);
  assert.deepEqual([...values].sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1));
});

test("update() can delete, and creating a missing doc works", async () => {
  const v = await db().update("t_new", "fresh", (cur) => ({ data: { seen: !!cur }, value: "made" }));
  assert.equal(v, "made");
  await db().update("t_new", "fresh", () => ({ data: null, value: null }));
  assert.equal(await db().get("t_new", "fresh"), null);
});

test("rate limits hold under parallel requests", async () => {
  const results = await Promise.allSettled(Array.from({ length: 30 }, () => limit("emu-key", 5, 60e3)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 5);
});
