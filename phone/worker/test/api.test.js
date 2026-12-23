// Authentication, briefing, queue, limits, pairing.
import {test} from "node:test";
import assert from "node:assert/strict";
import {authRole, rateLimit, nextInboxId, safeEqual, listInboxIds} from "../src/index.js";
import {makeEnv, call, MAC, PHONE, ORIGIN, sha256Hex} from "./helpers.js";

const IV = "AAAAAAAAAAAAAAAA";
const brief = (extra = {}) => ({v: 1, iv: IV, ct: "Y2lmcmF0bw", ts: 1600000000000, ...extra});
const item = (cid, extra = {}) => ({id: cid, iv: IV, ct: "eA", ts: 1600000000000, ...extra});

async function withNow(ms, fn) {
  const orig = Date.now;
  Date.now = () => ms;
  try { return await fn(); } finally { Date.now = orig; }
}

test("auth: 401 with no details, separate roles", async () => {
  const env = await makeEnv();
  let r = await call(env, "GET", "/api/briefing");
  assert.equal(r.status, 401);
  assert.equal(r.text, "");
  r = await call(env, "GET", "/api/briefing", {token: "wrong"});
  assert.equal(r.status, 401);
  assert.equal(r.text, "");
  r = await call(env, "GET", "/api/briefing", {headers: {Authorization: `Basic ${PHONE}`}});
  assert.equal(r.status, 401);
  // the Mac does not write in the queue of the phone, the phone does not write the briefing
  r = await call(env, "POST", "/api/inbox", {token: MAC, body: item("a")});
  assert.equal(r.status, 401);
  assert.equal(r.text, "");
  r = await call(env, "PUT", "/api/briefing", {token: PHONE, body: brief()});
  assert.equal(r.status, 401);
  r = await call(env, "GET", "/api/inbox", {token: PHONE});
  assert.equal(r.status, 401);
  r = await call(env, "PUT", "/api/push/when", {token: PHONE, body: {hour: 8, minute: 0}});
  assert.equal(r.status, 401);
  r = await call(env, "POST", "/api/push/subscribe", {token: MAC, body: {}});
  assert.equal(r.status, 401);

  const req = t => new Request(ORIGIN + "/api/briefing", {headers: {Authorization: `Bearer ${t}`}});
  assert.equal(await authRole(req(MAC), env), "mac");
  assert.equal(await authRole(req(PHONE), env), "phone");
  assert.equal(await authRole(req("x"), env), null);
  assert.equal(await authRole(new Request(ORIGIN), env), null);
});

test("auth: a missing secret never matches, and it is a 503: on a 401 the phone would delete its data", async () => {
  const env = await makeEnv({PHONE_TOKEN_HASH: undefined});
  let r = await call(env, "GET", "/api/briefing", {token: PHONE});
  assert.equal(r.status, 503);
  assert.deepEqual(r.data, {error: "setup"});
  const env2 = await makeEnv({MAC_TOKEN_HASH: ""});
  assert.equal(await authRole(new Request(ORIGIN, {headers: {Authorization: "Bearer "}}), env2), null);
  assert.equal((await call(env2, "GET", "/api/inbox", {token: MAC})).status, 503);
  // a token written in place of its SHA-256
  const env3 = await makeEnv({PHONE_TOKEN_HASH: PHONE});
  assert.equal((await call(env3, "GET", "/api/briefing", {token: PHONE})).status, 503);
  // the token that is set goes on working; with both in place a wrong token is a 401 again
  assert.equal((await call(env, "GET", "/api/inbox", {token: MAC})).status, 200);
  r = await call(await makeEnv(), "GET", "/api/briefing", {token: "wrong"});
  assert.equal(r.status, 401);
});

test("auth: comparison in constant time", async () => {
  const h = await sha256Hex("x");
  assert.equal(safeEqual(h, h), true);
  assert.equal(safeEqual(h, h.slice(0, 63) + (h[63] === "0" ? "1" : "0")), false);
  assert.equal(safeEqual(h, h + "0"), false);
  assert.equal(safeEqual("", ""), false);
});

test("briefing: PUT from the Mac, GET from the phone, limits", async () => {
  const env = await makeEnv();
  let r = await call(env, "GET", "/api/briefing", {token: PHONE});
  assert.equal(r.status, 404);
  r = await call(env, "PUT", "/api/briefing", {token: MAC, body: brief()});
  assert.deepEqual(r.data, {ok: true});
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  r = await call(env, "GET", "/api/briefing", {token: PHONE});
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, {v: 1, iv: IV, ct: "Y2lmcmF0bw", ts: 1600000000000});
  // 64 KB of plain text plus the 16 byte tag: 87403 characters in base64url, 87404 in base64 with padding
  assert.equal(Buffer.alloc(65536 + 16).toString("base64url").length, 87403);
  r = await call(env, "PUT", "/api/briefing", {token: MAC, body: brief({ct: Buffer.alloc(65536 + 16, 7).toString("base64url")})});
  assert.equal(r.status, 200);
  r = await call(env, "PUT", "/api/briefing", {token: MAC, body: brief({ct: Buffer.alloc(65536 + 16, 7).toString("base64")})});
  assert.equal(r.status, 200);
  r = await call(env, "PUT", "/api/briefing", {token: MAC, body: brief({ct: "A".repeat(87405)})});
  assert.equal(r.status, 400);
  r = await call(env, "PUT", "/api/briefing", {token: MAC, body: brief({ct: "A".repeat(110000)})});
  assert.equal(r.status, 413);
  for (const bad of [{v: 2}, {iv: ""}, {iv: "no spaces"}, {ts: "yesterday"}, {ct: 5}]) {
    r = await call(env, "PUT", "/api/briefing", {token: MAC, body: brief(bad)});
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  r = await call(env, "PUT", "/api/briefing", {token: MAC, raw: "{not json"});
  assert.equal(r.status, 400);
  r = await call(env, "DELETE", "/api/briefing", {token: MAC});
  assert.equal(r.status, 405);
  r = await call(env, "GET", "/api/nothing", {token: MAC});
  assert.equal(r.status, 404);
});

test("queue: increasing ids, order, after, duplicates, ack", async () => {
  const env = await makeEnv();
  const ids = [];
  await withNow(1600000000000, async () => {
    for (const cid of ["c1", "c2", "c3"]) {
      const r = await call(env, "POST", "/api/inbox", {token: PHONE, body: item(cid)});
      assert.equal(r.status, 200);
      assert.match(r.data.id, /^\d{13}-\d{4}$/);
      ids.push(r.data.id);
    }
  });
  // same millisecond: the counter keeps the order
  assert.deepEqual(ids, ["1600000000000-0000", "1600000000000-0001", "1600000000000-0002"]);
  let r = await call(env, "POST", "/api/inbox", {token: PHONE, body: item("c2")});
  assert.deepEqual(r.data, {id: ids[1], dup: true});

  r = await call(env, "GET", "/api/inbox", {token: MAC});
  assert.deepEqual(r.data.items.map(i => i.cid), ["c1", "c2", "c3"]);
  assert.equal(r.data.last, ids[2]);
  r = await call(env, "GET", `/api/inbox?after=${ids[0]}`, {token: MAC});
  assert.deepEqual(r.data.items.map(i => i.id), [ids[1], ids[2]]);
  assert.deepEqual(Object.keys(r.data.items[0]).sort(), ["cid", "ct", "id", "iv", "ts"]);
  r = await call(env, "GET", "/api/inbox?after=xyz", {token: MAC});
  assert.equal(r.status, 400);

  r = await call(env, "POST", "/api/inbox/ack", {token: MAC, body: {upTo: ids[1]}});
  assert.deepEqual(r.data, {ok: true, left: 1});
  r = await call(env, "GET", "/api/inbox", {token: MAC});
  assert.deepEqual(r.data.items.map(i => i.id), [ids[2]]);
  r = await call(env, "POST", "/api/inbox/ack", {token: MAC, body: {upTo: "everything"}});
  assert.equal(r.status, 400);

  // after everything is confirmed the ids keep increasing, even if the clock goes back
  await call(env, "POST", "/api/inbox/ack", {token: MAC, body: {upTo: ids[2]}});
  r = await withNow(1599000000000, () => call(env, "POST", "/api/inbox", {token: PHONE, body: item("c4")}));
  assert.ok(r.data.id > ids[2], r.data.id);
});

test("queue: 8 KB for each item, 200 items at most", async () => {
  const env = await makeEnv();
  let r = await call(env, "POST", "/api/inbox", {token: PHONE, raw: JSON.stringify(item("big", {ct: "A".repeat(8200)}))});
  assert.equal(r.status, 413);
  r = await call(env, "POST", "/api/inbox", {token: PHONE, body: item("")});
  assert.equal(r.status, 400);
  r = await call(env, "POST", "/api/inbox", {token: PHONE, body: item("x".repeat(65))});
  assert.equal(r.status, 400);
  // the request limit applies here too: the queue is written directly, then the 201st item is tried
  let last = null;
  for (let i = 0; i < 200; i++) {
    last = nextInboxId(last, 1600000000000 + i);
    await env.KV.put("inbox:" + last, JSON.stringify({id: last, cid: "k" + i, iv: IV, ct: "eA", ts: 1}));
    await env.KV.put("cid:k" + i, last);
  }
  r = await call(env, "POST", "/api/inbox", {token: PHONE, body: item("other")});
  assert.equal(r.status, 507);
  assert.deepEqual(r.data, {error: "full"});
  r = await call(env, "POST", "/api/inbox", {token: PHONE, body: item("k5")});
  assert.equal(r.data.dup, true);
});

test("nextInboxId", () => {
  assert.equal(nextInboxId(null, 5), "0000000000005-0000");
  assert.equal(nextInboxId("0000000000005-0000", 5), "0000000000005-0001");
  assert.equal(nextInboxId("0000000000005-0001", 3), "0000000000005-0002");
  assert.equal(nextInboxId("0000000000005-0007", 6), "0000000000006-0000");
  assert.equal(nextInboxId("0000000000005-9999", 5), "0000000000006-0000");
  assert.equal(nextInboxId("broken", 9), "0000000000009-0000");
});

test("limit: 60 requests per minute for each token, few KV writes", async () => {
  const env = await makeEnv();
  const t0 = 1600000020000;
  for (let i = 1; i <= 60; i++) assert.equal(await rateLimit(env, "mac", t0), true, "request " + i);
  assert.equal(await rateLimit(env, "mac", t0), false);
  assert.equal(await rateLimit(env, "phone", t0), true); // a counter for each token
  assert.equal(await rateLimit(env, "mac", t0 + 60000), true);
  assert.ok(env.KV.writes <= 13, "writes: " + env.KV.writes);

  const env2 = await makeEnv();
  await withNow(t0, async () => {
    for (let i = 0; i < 60; i++) assert.equal((await call(env2, "GET", "/api/briefing", {token: PHONE})).status, 404);
    const r = await call(env2, "GET", "/api/briefing", {token: PHONE});
    assert.equal(r.status, 429);
    assert.equal((await call(env2, "GET", "/api/inbox", {token: MAC})).status, 200);
  });
});

test("push: public key without a token, subscription, time", async () => {
  const env = await makeEnv({VAPID_PUBLIC: "BPublic"});
  let r = await call(env, "GET", "/api/push/vapid");
  assert.deepEqual(r.data, {key: "BPublic"});
  const sub = {endpoint: "https://web.push.apple.com/abc", keys: {p256dh: "BCVxsr7N", auth: "BTBZMqHH6r4Tts7J_aSIgg"}};
  r = await call(env, "POST", "/api/push/subscribe", {token: PHONE, body: sub});
  assert.deepEqual(r.data, {ok: true});
  await call(env, "POST", "/api/push/subscribe", {token: PHONE, body: sub});
  assert.equal((await env.KV.get("push:subs", "json")).length, 1);
  r = await call(env, "POST", "/api/push/subscribe", {token: PHONE, body: {...sub, endpoint: "http://insecure"}});
  assert.equal(r.status, 400);
  r = await call(env, "PUT", "/api/push/when", {token: MAC, body: {hour: 8, minute: 15}});
  assert.deepEqual(r.data, {ok: true});
  assert.deepEqual(await env.KV.get("push:when", "json"), {hour: 8, minute: 15});
  for (const bad of [{hour: 24, minute: 0}, {hour: 7, minute: 60}, {hour: "7", minute: 0}, {hour: 7.5, minute: 0}]) {
    r = await call(env, "PUT", "/api/push/when", {token: MAC, body: bad});
    assert.equal(r.status, 400);
  }
});

test("CORS only for its own origin", async () => {
  const env = await makeEnv();
  let r = await call(env, "OPTIONS", "/api/briefing", {headers: {Origin: ORIGIN}});
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  r = await call(env, "OPTIONS", "/api/briefing", {headers: {Origin: "https://evil.example"}});
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), null);
  r = await call(env, "GET", "/api/briefing", {token: PHONE, headers: {Origin: "https://evil.example"}});
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), null);
  r = await call(env, "GET", "/api/briefing", {token: PHONE, headers: {Origin: ORIGIN}});
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
});

test("queue: an ack at the same time does not delete an item that has just arrived", async () => {
  const env = await makeEnv();
  const a = await call(env, "POST", "/api/inbox", {token: PHONE, body: item("a")});
  env.KV.putDelay = 5; // slow KV: the ack and the POST overlap
  const [ack, post] = await Promise.all([
    call(env, "POST", "/api/inbox/ack", {token: MAC, body: {upTo: a.data.id}}),
    call(env, "POST", "/api/inbox", {token: PHONE, body: item("b")})
  ]);
  env.KV.putDelay = 0;
  assert.equal(ack.status, 200);
  assert.equal(post.status, 200);
  const r = await call(env, "GET", "/api/inbox", {token: MAC});
  assert.deepEqual(r.data.items.map(i => i.cid), ["b"]);
  assert.equal(r.data.items[0].id, post.data.id);
});

test("queue: an ack with the ids that were read deletes only those", async () => {
  const env = await makeEnv();
  const ids = [];
  for (const cid of ["x1", "x2", "x3"]) ids.push((await call(env, "POST", "/api/inbox", {token: PHONE, body: item(cid)})).data.id);
  // the Mac has read x1 and x3 (x2 was not visible to it yet)
  let r = await call(env, "POST", "/api/inbox/ack", {token: MAC, body: {upTo: ids[2], ids: [ids[0], ids[2]]}});
  assert.deepEqual(r.data, {ok: true, left: 0});
  assert.deepEqual(await listInboxIds(env), [ids[1]]);
  for (const bad of [{upTo: ids[2], ids: "all"}, {upTo: ids[2], ids: [5]}, {upTo: ids[2], ids: [[ids[1]]]}, {upTo: 7}]) {
    r = await call(env, "POST", "/api/inbox/ack", {token: MAC, body: bad});
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
});

test("queue: sending again after the ack of the Mac creates no copy", async () => {
  const env = await makeEnv();
  const first = await call(env, "POST", "/api/inbox", {token: PHONE, body: item("lost")});
  await call(env, "POST", "/api/inbox/ack", {token: MAC, body: {upTo: first.data.id}});
  assert.deepEqual(await listInboxIds(env), []);
  // the answer was lost: the phone tries again with the same id
  const again = await call(env, "POST", "/api/inbox", {token: PHONE, body: item("lost")});
  assert.deepEqual(again.data, {id: first.data.id, dup: true});
  assert.deepEqual(await listInboxIds(env), []);
});

test("queue: KV lists in pages", async () => {
  const env = await makeEnv();
  for (let i = 0; i < 3; i++) await env.KV.put(`inbox:160000000000${i}-0000`, "{}");
  await env.KV.put("inbox:broken", "{}");
  const list = env.KV.list.bind(env.KV);
  env.KV.list = o => list({...o, limit: 2});
  assert.deepEqual(await listInboxIds(env), ["1600000000000-0000", "1600000000001-0000", "1600000000002-0000"]);
});

test("limit: with the RL binding, the binding decides and nothing is written in KV", async () => {
  const keys = [];
  let allow = true;
  const env = await makeEnv({RL: {async limit({key}) { keys.push(key); return {success: allow}; }}});
  assert.equal(await rateLimit(env, "mac"), true);
  allow = false;
  assert.equal((await call(env, "GET", "/api/briefing", {token: PHONE})).status, 429);
  assert.deepEqual(keys, ["mac", "phone"]);
  assert.equal(env.KV.writes, 0);
  const broken = await makeEnv({RL: {async limit() { throw new Error("no"); }}});
  assert.equal(await rateLimit(broken, "mac"), true); // it goes back to KV
});

test("pairing: one-time code, only the phone can create it", async () => {
  const env = await makeEnv();
  let r = await call(env, "POST", "/api/pair", {token: MAC, body: {iv: IV, ct: "eA"}});
  assert.equal(r.status, 401);
  r = await call(env, "POST", "/api/pair", {body: {iv: IV, ct: "eA"}});
  assert.equal(r.status, 401);
  r = await call(env, "POST", "/api/pair", {token: PHONE, body: {iv: IV, ct: "A".repeat(1025)}});
  assert.equal(r.status, 400);
  r = await call(env, "POST", "/api/pair", {token: PHONE, body: {iv: IV, ct: "Y2lmcmF0bw"}});
  assert.equal(r.status, 200);
  assert.match(r.data.code, /^[A-Za-z0-9_-]{22}$/);
  const code = r.data.code;
  // collected without a token, only once
  r = await call(env, "POST", "/api/pair/claim", {body: {code}});
  assert.deepEqual(r.data, {iv: IV, ct: "Y2lmcmF0bw"});
  r = await call(env, "POST", "/api/pair/claim", {body: {code}});
  assert.equal(r.status, 404);
  r = await call(env, "POST", "/api/pair/claim", {body: {code: "../x"}});
  assert.equal(r.status, 400);
  r = await call(env, "GET", "/api/pair/claim");
  assert.equal(r.status, 405);
});

test("push/send: only the Mac, only encrypted data, nothing in KV", async () => {
  const env = await makeEnv();
  const good = {iv: "a".repeat(16), ct: "b".repeat(200)};
  const send = (token, body) => call(env, "POST", "/api/push/send", {token, body});
  assert.equal((await send(PHONE, good)).status, 401);
  for (const b of [{}, {iv: good.iv}, {iv: good.iv, ct: "plain text!"}, {iv: good.iv, ct: "b".repeat(2049)}]) {
    assert.equal((await send(MAC, b)).status, 400);
  }
  const r = await send(MAC, good);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, {ok: true, sent: 0});
  assert.ok(![...env.KV.store.values()].some(v => v.includes(good.ct)));
});
