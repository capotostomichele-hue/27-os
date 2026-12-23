// A fake KV namespace and direct calls to the Worker, so the tests need only "node --test".
import worker from "../src/index.js";

export class FakeKV {
  constructor() { this.store = new Map(); this.writes = 0; }
  async get(key, type) {
    if (!this.store.has(key)) return null;
    const v = this.store.get(key);
    return type === "json" ? JSON.parse(v) : v;
  }
  async put(key, value) {
    this.writes++;
    if (this.putDelay) await new Promise(r => setTimeout(r, this.putDelay));
    this.store.set(key, String(value));
  }
  async delete(key) { this.writes++; this.store.delete(key); }
  // like KV: sorted keys, in pages, with a cursor
  async list({prefix = "", cursor, limit = 1000} = {}) {
    const names = [...this.store.keys()].filter(k => k.startsWith(prefix)).sort();
    const start = cursor ? parseInt(cursor, 10) : 0;
    const page = names.slice(start, start + limit);
    const done = start + limit >= names.length;
    return {keys: page.map(name => ({name})), list_complete: done, cursor: done ? undefined : String(start + limit)};
  }
}

export async function sha256Hex(s) {
  const buf = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return [...buf].map(b => b.toString(16).padStart(2, "0")).join("");
}

export const MAC = "mac-token-for-tests-0123456789";
export const PHONE = "phone-token-for-tests-9876543210";

export async function makeEnv(extra = {}) {
  return {KV: new FakeKV(), MAC_TOKEN_HASH: await sha256Hex(MAC), PHONE_TOKEN_HASH: await sha256Hex(PHONE), ...extra};
}

export function makeCtx() {
  const pending = [];
  return {pending, waitUntil(p) { pending.push(p); }};
}

export const ORIGIN = "https://phone.example.org";

export async function call(env, method, path, {token, body, raw, headers = {}, ctx = makeCtx()} = {}) {
  const h = {...headers};
  if (token) h.Authorization = `Bearer ${token}`;
  let b;
  if (raw !== undefined) b = raw;
  else if (body !== undefined) { b = JSON.stringify(body); h["Content-Type"] = "application/json"; }
  const res = await worker.fetch(new Request(ORIGIN + path, {method, headers: h, body: b}), env, ctx);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  return {status: res.status, data, text, headers: res.headers};
}
