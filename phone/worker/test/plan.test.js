// Planned notices: the start of the blocks of the day, sent by the 5 minute cron even when the Mac is off.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {webcrypto} from "node:crypto";
import vm from "node:vm";
import worker, {runPlan, runMorning, runReview, planUnsent, localParts} from "../src/index.js";
import {FakeKV, makeEnv, makeCtx, call, MAC, PHONE} from "./helpers.js";
import {b64urlEncode} from "../src/webpush.js";

const UA_PUBLIC = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"; // RFC 8291, section 5
const KEYS = {p256dh: UA_PUBLIC, auth: "BTBZMqHH6r4Tts7J_aSIgg"};
const SUB = {endpoint: "https://web.push.apple.com/abc", keys: KEYS};
const SUB2 = {endpoint: "https://web.push.apple.com/two", keys: KEYS};
const MIN = 60000, HOUR = 60 * MIN;
const T = Date.UTC(2020, 0, 15, 8, 0);
let seq = 0;
const item = (at, iv = "iv" + String(++seq).padStart(14, "0")) => ({at, iv, ct: "C".repeat(200)});
const setPlan = (env, items) => env.KV.put("push:plan", JSON.stringify(items));

// a KV that counts the reads and remembers the expirations
class CountKV extends FakeKV {
  constructor() { super(); this.reads = 0; this.ttl = {}; }
  async get(k, t) { this.reads++; return super.get(k, t); }
  async put(k, v, o) { this.ttl[k] = o && o.expirationTtl; return super.put(k, v); }
}
async function vapidEnv(subs = [SUB]) {
  const pair = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const env = await makeEnv({KV: new CountKV(), VAPID_PUBLIC: b64urlEncode(raw), VAPID_PRIVATE: jwk.d, VAPID_SUBJECT: "https://example.org/"});
  if (subs) await env.KV.put("push:subs", JSON.stringify(subs));
  return env;
}
// status: a number, or a function (url, n) that returns one or throws
async function withFetch(status, fn) {
  const orig = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({url, init});
    return new Response(null, {status: typeof status === "function" ? status(url, calls.length) : status});
  };
  try { await fn(); } finally { globalThis.fetch = orig; }
  return calls;
}
// another instance of the Worker: same data in KV, empty memory
function otherIsolate(env) {
  const kv = new CountKV();
  kv.store = env.KV.store;
  return {...env, KV: kv};
}

test("PUT /api/push/plan: only the Mac, limits, replacement and empty list", async () => {
  const env = await vapidEnv();
  const put = (body, token = MAC) => call(env, "PUT", "/api/push/plan", {token, body});
  const now = Date.now(), ok = item(now + HOUR);
  assert.equal((await put({items: [ok]})).status, 200);
  assert.equal((await call(env, "PUT", "/api/push/plan", {body: {items: [ok]}})).status, 401);
  assert.equal((await put({items: [ok]}, PHONE)).status, 401);
  assert.equal((await call(env, "GET", "/api/push/plan", {token: MAC})).status, 405);
  // only at, iv and ct are kept
  let r = await put({items: [{...ok, title: "Analisi 1"}, item(now - HOUR + MIN), item(now + 50 * HOUR - MIN)]});
  assert.deepEqual(r.data, {ok: true, items: 3});
  let plan = await env.KV.get("push:plan", "json");
  assert.deepEqual(plan[0], ok);
  assert.ok(!env.KV.store.get("push:plan").includes("Analisi"));
  assert.equal(env.KV.ttl["push:plan"], 50 * 3600);
  for (const bad of [
    {}, {items: "x"}, {items: [null]}, {items: [[]]}, {items: Array.from({length: 25}, () => item(now))},
    {items: [{...ok, at: now + 50 * HOUR + MIN}]}, {items: [{...ok, at: now - HOUR - MIN}]}, {items: [{...ok, at: now + 0.5}]}, {items: [{...ok, at: String(now)}]},
    {items: [{at: ok.at, ct: ok.ct}]}, {items: [{...ok, iv: "a".repeat(33)}]}, {items: [{...ok, ct: "plain text!"}]}, {items: [{...ok, ct: "b".repeat(2049)}]},
    {items: [ok, {...ok, ct: ""}]} // one wrong item: no half plan
  ]) assert.equal((await put(bad)).status, 400, JSON.stringify(bad).slice(0, 80));
  assert.deepEqual(await env.KV.get("push:plan", "json"), plan, "a refused plan does not touch the one before");
  assert.equal((await put({items: [ok], x: "y".repeat(65 * 1024)})).status, 413);
  // the largest plan allowed fits in 64 KB
  assert.equal((await put({items: Array.from({length: 24}, () => ({...item(now), ct: "b".repeat(2048)}))})).status, 200);
  const other = item(now + 2 * HOUR);
  await put({items: [other]});
  assert.deepEqual(await env.KV.get("push:plan", "json"), [other], "replaced");
  await env.KV.put("push:planSent", "[]");
  assert.deepEqual((await put({items: []})).data, {ok: true, items: 0});
  assert.equal(await env.KV.get("push:plan"), null);
  assert.equal(await env.KV.get("push:planSent"), "[]", "the marks stay");
});

test("runPlan: from its time to 15 minutes later, only once, as a notice from the Mac", async () => {
  const env = await vapidEnv();
  await setPlan(env, [item(T)]);
  const writes = env.KV.writes;
  let calls = await withFetch(201, async () => {
    assert.equal(await runPlan(env, T - 5 * MIN), 0);
    assert.equal(env.KV.writes, writes, "nothing to send: nothing written");
    assert.equal(await runPlan(env, T), 1);
    for (let k = 5; k <= 60; k += 5) assert.equal(await runPlan(env, T + k * MIN), 0);
  });
  assert.equal(calls.length, 1);
  assert.equal(env.KV.writes, writes + 1);
  assert.equal(calls[0].init.headers.TTL, "3600");
  assert.equal(calls[0].init.headers.Urgency, "high");
  assert.equal(env.KV.ttl["push:planSent"], 7200);
  // a late cron: 15 minutes yes, more no
  for (const [late, n] of [[15 * MIN, 1], [15 * MIN + 1, 0]]) {
    const e = await vapidEnv();
    await setPlan(e, [item(T)]);
    await withFetch(201, async () => assert.equal(await runPlan(e, T + late), n));
  }
  // no plan, or a broken value: nothing
  const e = await vapidEnv();
  assert.equal(await runPlan(e, T), 0);
  await e.KV.put("push:plan", "{}");
  assert.equal(await runPlan(e, T), 0);
});

test("runPlan: two notices at the same minute both go; if one fails, only that one goes again", async () => {
  let env = await vapidEnv();
  await setPlan(env, [item(T), item(T)]);
  let calls = await withFetch(201, async () => {
    assert.equal(await runPlan(env, T), 2);
    assert.equal(await runPlan(otherIsolate(env), T + 5 * MIN), 0);
  });
  assert.equal(calls.length, 2);
  env = await vapidEnv();
  await setPlan(env, [item(T), item(T)]);
  calls = await withFetch((url, n) => n === 1 ? 500 : 201, async () => {
    assert.equal(await runPlan(env, T), 1);
    assert.equal(await runPlan(otherIsolate(env), T + 5 * MIN), 1);
    assert.equal(await runPlan(otherIsolate(env), T + 10 * MIN), 0);
  });
  assert.equal(calls.length, 3);
});

test("runPlan: a double cron, at the same moment or before KV shows the mark", async () => {
  const env = await vapidEnv();
  await setPlan(env, [item(T)]);
  const calls = await withFetch(201, async () => {
    const r = await Promise.all([runPlan(env, T), runPlan(env, T)]);
    assert.deepEqual(r.sort(), [0, 1]);
    env.KV.store.delete("push:planSent"); // an old value read from KV
    assert.equal(await runPlan(env, T + 5 * MIN), 0);
  });
  assert.equal(calls.length, 1);
});

test("runPlan: a plan replaced halfway does not repeat what was sent, and the new notices go", async () => {
  const env = await vapidEnv();
  await setPlan(env, [item(T)]);
  const calls = await withFetch(201, async () => {
    assert.equal(await runPlan(env, T), 1);
    // same notice encrypted again (new iv), plus one with a time before the last one sent and one after
    await setPlan(env, [item(T - 5 * MIN), item(T), item(T + 5 * MIN)]);
    assert.equal(await runPlan(otherIsolate(env), T + 5 * MIN), 2);
    assert.equal(await runPlan(otherIsolate(env), T + 10 * MIN), 0);
  });
  assert.equal(calls.length, 3);
});

test("planUnsent: at the same minute it counts how many, then which", () => {
  const a = item(T), b = item(T), a2 = item(T);
  assert.deepEqual(planUnsent([a, b], [a]), [b]);
  assert.deepEqual(planUnsent([a2], [a]), [], "encrypted again: the same one");
  assert.deepEqual(planUnsent([a2, b], [a]), [a2, b], "it cannot tell which is new: none is lost");
  assert.deepEqual(planUnsent([a, b], [a, b]), []);
  assert.deepEqual(planUnsent([a], [item(T - MIN)]), [a]);
});

test("runPlan: phone not reachable, it tries again while the notice is useful; one lost phone does not stop the other", async () => {
  let env = await vapidEnv();
  await setPlan(env, [item(T)]);
  let calls = await withFetch((url, n) => { if (n === 1) throw new Error("network"); return n === 2 ? 503 : 201; }, async () => {
    assert.equal(await runPlan(env, T), 0);
    assert.equal(await env.KV.get("push:planSent"), null);
    assert.equal(await runPlan(env, T + 5 * MIN), 0);
    assert.equal(await runPlan(env, T + 10 * MIN), 1);
    assert.equal(await runPlan(env, T + 15 * MIN), 0);
  });
  assert.equal(calls.length, 3);
  // no subscription: no mark
  env = await vapidEnv(null);
  await setPlan(env, [item(T)]);
  assert.equal(await runPlan(env, T), 0);
  assert.equal(await env.KV.get("push:planSent"), null);
  // the first phone no longer exists (410) and KV refuses the clean-up: the other one still gets it, once
  env = await vapidEnv([SUB, SUB2]);
  await setPlan(env, [item(T)]);
  const put = env.KV.put;
  env.KV.put = function (k, ...x) { if (k === "push:subs") throw new Error("429"); return put.call(this, k, ...x); };
  calls = await withFetch(url => url === SUB.endpoint ? 410 : 201, async () => {
    assert.equal(await runPlan(env, T), 1);
    assert.equal(await runPlan(otherIsolate(env), T + 5 * MIN), 0);
  });
  assert.equal(calls.filter(c => c.url === SUB2.endpoint).length, 1);
});

test("scheduled(): the plan looks at the real time, not at the one the cron was meant for", async () => {
  const env = await vapidEnv();
  const now = Date.now();
  await setPlan(env, [item(now - 20 * MIN), item(now - MIN)]);
  const ctx = makeCtx();
  await withFetch(201, async () => {
    await worker.scheduled({scheduledTime: now - 20 * MIN, cron: "*/5 * * * *"}, env, ctx); // it started 20 minutes late
    await Promise.all(ctx.pending);
  });
  assert.deepEqual((await env.KV.get("push:planSent", "json")).map(s => s.at), [now - MIN]);
});

test("wrangler.toml: one cron, every 5 minutes", () => {
  assert.match(readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8"), /^crons = \["\*\/5 \* \* \* \*"\]$/m);
});

test("a whole day of the 5 minute cron: one push for each notice, few KV reads and writes", async () => {
  const env = await vapidEnv();
  const day = Date.UTC(2020, 0, 18, 23, 0); // a Sunday, from midnight local time, so the weekly review is there too
  const starts = Array.from({length: 12}, (_, k) => day + (8 + k) * HOUR + (k % 3) * 7 * MIN); // also at times that are not multiples of 5
  await setPlan(env, starts.map(at => item(at)));
  await env.KV.put("briefing", JSON.stringify({v: 1, iv: "a", ct: "b", ts: 1, at: day}));
  env.KV.reads = 0; env.KV.writes = 0;
  const got = [];
  const calls = await withFetch(201, async () => {
    for (let t = day; t < day + 24 * HOUR; t += 5 * MIN) {
      if (await runMorning(env, t)) got.push(["morning", localParts(t).hour, localParts(t).minute]);
      if (await runReview(env, t)) got.push(["review", localParts(t).hour, localParts(t).minute]);
      await runPlan(env, t);
    }
  });
  assert.deepEqual(got, [["morning", 7, 30], ["review", 19, 30]]);
  assert.equal(calls.length, 14);
  assert.ok(env.KV.reads < 1200, String(env.KV.reads));
  assert.equal(env.KV.writes, 14);
});

test("sw.js: a planned notice has a tag of its own, always the same for the same block; odd ids do not", async () => {
  const code = readFileSync(new URL("../../web/sw.js", import.meta.url), "utf8");
  const raw = webcrypto.getRandomValues(new Uint8Array(32));
  const key = await webcrypto.subtle.importKey("raw", raw, {name: "AES-GCM"}, false, ["encrypt", "decrypt"]);
  async function tagOf(id) {
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const ct = await webcrypto.subtle.encrypt({name: "AES-GCM", iv}, key, new TextEncoder().encode(JSON.stringify({id, title: "Analisi 1", body: "Fino alle 11"})));
    const data = {kind: "mac", iv: b64urlEncode(iv), ct: b64urlEncode(new Uint8Array(ct))};
    const on = {}, shown = [];
    const get = {set onsuccess(f) { get.result = {token: "t", key}; setTimeout(f); }};
    const db = {objectStoreNames: {contains: () => true}, close() {}, transaction: () => ({objectStore: () => ({get: () => get})})};
    vm.runInNewContext(code, {crypto: webcrypto, TextDecoder, Uint8Array, atob, URL, setTimeout,
      indexedDB: {open: () => ({result: db, set onsuccess(f) { setTimeout(f); }})},
      self: {addEventListener: (n, f) => { on[n] = f; }, location: {origin: "x"},
        registration: {showNotification: async (t, o) => { shown.push([t, o.body, o.tag]); }}}});
    let p;
    on.push({data: {json: () => data, text: () => ""}, waitUntil: x => { p = x; }});
    await p;
    assert.deepEqual(shown[0].slice(0, 2), ["Analisi 1", "Fino alle 11"]);
    return shown[0][2];
  }
  assert.equal(await tagOf("blk:a1b2c3d4e5f6"), "os27-blk:a1b2c3d4e5f6");
  assert.equal(await tagOf("blk:a1b2c3d4e5f6"), await tagOf("blk:a1b2c3d4e5f6"));
  assert.equal(await tagOf("schermo"), "os27-schermo");
  for (const id of ["blk:", "ask:a1b2c3d4e5f6", "blk:a b", "blk:" + "a".repeat(65), "x:y"]) assert.equal(await tagOf(id), "os27-mac", String(id));
});
