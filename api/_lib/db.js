// Private data store. Production uses Cloud Firestore through its REST API,
// signed with the service account key (server only; Firestore rules refuse
// every direct client read and write). No dependencies: Node's crypto and fetch.
// DB_DRIVER=memory swaps in an in-memory store for tests and local development.
// FIRESTORE_EMULATOR_HOST points the Firestore driver at the local emulator.
import crypto from "node:crypto";
import { config, HttpError } from "./config.js";

let driver = null;

export function db() {
  if (!driver) driver = config.dbDriver === "memory" ? memoryDriver() : firestoreDriver();
  return driver;
}

// For tests: start from an empty memory store
export function resetMemoryDb() { driver = memoryDriver(); return driver; }

function memoryDriver() {
  const cols = new Map();
  const col = (name) => { if (!cols.has(name)) cols.set(name, new Map()); return cols.get(name); };
  const clone = (v) => (v == null ? null : structuredClone(v));
  return {
    kind: "memory",
    async get(c, id) { return clone(col(c).get(id)); },
    async set(c, id, data) { col(c).set(id, clone(data)); },
    async merge(c, id, data) { col(c).set(id, { ...(col(c).get(id) || {}), ...clone(data) }); },
    async del(c, id) { col(c).delete(id); },
    async list(c, { orderBy, desc = false, limit = 200, where } = {}) {
      let rows = [...col(c).entries()].map(([id, v]) => ({ id, ...clone(v) }));
      if (where) { const [f, op, v] = where; rows = rows.filter((r) => ({ "==": r[f] === v, ">=": r[f] >= v, ">": r[f] > v, "<": r[f] < v, "<=": r[f] <= v })[op]); }
      if (orderBy) rows.sort((a, b) => (a[orderBy] > b[orderBy] ? 1 : a[orderBy] < b[orderBy] ? -1 : 0) * (desc ? -1 : 1));
      return rows.slice(0, limit);
    },
    // Atomically run fn(current) and store its result; returns what fn returns as {value}
    async update(c, id, fn) {
      const next = fn(clone(col(c).get(id)));
      if (next.data === undefined) return next.value; // nothing to write
      if (next.data === null) col(c).delete(id); else col(c).set(id, clone(next.data));
      return next.value;
    },
    // Atomically add `by` to a numeric field, setting `extra` fields too; returns the new value
    async incr(c, id, field, by = 1, extra = {}) {
      const cur = col(c).get(id) || {};
      const next = { ...cur, ...clone(extra), [field]: (cur[field] || 0) + by };
      col(c).set(id, next);
      return next[field];
    },
    async ping() { return true; },
  };
}

// ---------------------------------------------------------------- Firestore over REST
// Values: JS <-> Firestore's typed JSON
const OPS = { "==": "EQUAL", ">=": "GREATER_THAN_OR_EQUAL", ">": "GREATER_THAN", "<": "LESS_THAN", "<=": "LESS_THAN_OR_EQUAL" };
export function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === "object") return { mapValue: { fields: toFields(v) } };
  throw new Error("Unsupported value");
}
export const toFields = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]));
export function fromValue(v) {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  if ("mapValue" in v) return fromFields(v.mapValue.fields || {});
  return null;
}
export const fromFields = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));

function firestoreDriver() {
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  let cached = { token: "", exp: 0 };

  function project() {
    const { projectId } = config.firebase;
    if (!projectId) throw new HttpError(500, "Backstage isn't set up yet (Firebase keys).");
    return projectId;
  }
  const root = () => "projects/" + project() + "/databases/(default)/documents";
  const base = () => (emulator ? "http://" + emulator : "https://firestore.googleapis.com") + "/v1/" + root();
  const name = (c, id) => root() + "/" + c + "/" + encodeURIComponent(id);

  // OAuth access token from the service account (JWT bearer grant), cached ~1 hour
  async function accessToken() {
    if (emulator) return "owner";
    const now = Math.floor(Date.now() / 1000);
    if (cached.token && cached.exp > now + 60) return cached.token;
    const { clientEmail, privateKey } = config.firebase;
    if (!clientEmail || !privateKey) throw new HttpError(500, "Backstage isn't set up yet (Firebase keys).");
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const unsigned = enc({ alg: "RS256", typ: "JWT" }) + "." + enc({
      iss: clientEmail, scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
    });
    const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(privateKey).toString("base64url");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + sig }),
    });
    if (!res.ok) throw new HttpError(500, "Couldn't sign in to the database.");
    const j = await res.json();
    cached = { token: j.access_token, exp: now + (j.expires_in || 3600) };
    return cached.token;
  }

  async function call(url, init = {}, { allow404 = false } = {}) {
    const res = await fetch(url, { ...init, headers: { Authorization: "Bearer " + (await accessToken()), "Content-Type": "application/json", ...(init.headers || {}) } });
    if (allow404 && res.status === 404) return null;
    if (!res.ok) { const e = new HttpError(502, "The database didn't answer properly."); e.code = res.status; throw e; }
    return res.json();
  }

  async function getDoc(c, id) {
    return call(base() + "/" + c + "/" + encodeURIComponent(id), {}, { allow404: true });
  }

  return {
    kind: "firestore",
    async get(c, id) { const d = await getDoc(c, id); return d ? fromFields(d.fields) : null; },
    async set(c, id, data) {
      await call(base() + "/" + c + "/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ fields: toFields(data) }) });
    },
    async merge(c, id, data) {
      const mask = Object.keys(data).map((k) => "updateMask.fieldPaths=" + encodeURIComponent("`" + k.replace(/`/g, "\\`") + "`")).join("&");
      await call(base() + "/" + c + "/" + encodeURIComponent(id) + "?" + mask, { method: "PATCH", body: JSON.stringify({ fields: toFields(data) }) });
    },
    async del(c, id) { await call(base() + "/" + c + "/" + encodeURIComponent(id), { method: "DELETE" }, { allow404: true }); },
    async list(c, { orderBy, desc = false, limit = 200, where } = {}) {
      const q = { from: [{ collectionId: c }], limit };
      if (where) q.where = { fieldFilter: { field: { fieldPath: where[0] }, op: OPS[where[1]], value: toValue(where[2]) } };
      if (orderBy) q.orderBy = [{ field: { fieldPath: orderBy }, direction: desc ? "DESCENDING" : "ASCENDING" }];
      const rows = await call(base() + ":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery: q }) });
      return rows.filter((r) => r.document).map((r) => ({ id: decodeURIComponent(r.document.name.split("/").pop()), ...fromFields(r.document.fields) }));
    },
    // Read, change, and write back only if nobody wrote in between (Firestore's
    // own precondition check); retried a few times if two requests collide.
    async update(c, id, fn) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const doc = await getDoc(c, id);
        const next = fn(doc ? fromFields(doc.fields) : null);
        if (next.data === undefined) return next.value; // nothing to write
        const pre = doc ? { updateTime: doc.updateTime } : { exists: false };
        const write = next.data === null
          ? (doc ? { delete: name(c, id), currentDocument: pre } : null)
          : { update: { name: name(c, id), fields: toFields(next.data) }, currentDocument: pre };
        if (!write) return next.value;
        try {
          await call(base() + ":commit", { method: "POST", body: JSON.stringify({ writes: [write] }) });
          return next.value;
        } catch (e) {
          if (e.code === 409 || e.code === 400) { await new Promise((r) => setTimeout(r, Math.random() * 40 * 2 ** Math.min(attempt, 5))); continue; }
          throw e;
        }
      }
      throw new HttpError(503, "Busy right now. Please try again.");
    },
    // Atomic server-side increment: no read first, so parallel calls never collide
    async incr(c, id, field, by = 1, extra = {}) {
      const write = {
        update: { name: name(c, id), fields: toFields(extra) },
        updateMask: { fieldPaths: Object.keys(extra) },
        updateTransforms: [{ fieldPath: field, increment: { integerValue: String(by) } }],
      };
      const r = await call(base() + ":commit", { method: "POST", body: JSON.stringify({ writes: [write] }) });
      return fromValue(r.writeResults[0].transformResults[0]);
    },
    async ping() { await this.list("_health", { limit: 1 }); return true; },
  };
}
