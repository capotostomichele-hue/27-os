// Local time with daylight saving time, morning cron and the "something to confirm" notice.
import {test} from "node:test";
import assert from "node:assert/strict";
import worker, {localParts, morningDue, runMorning} from "../src/index.js";
import {makeEnv, makeCtx, call, MAC} from "./helpers.js";
import {b64urlEncode} from "../src/webpush.js";

const W = {hour: 7, minute: 0};
const U = (mo, d, h, mi) => Date.UTC(2020, mo, d, h, mi);
const UA_PUBLIC = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"; // RFC 8291, section 5
const AUTH = "BTBZMqHH6r4Tts7J_aSIgg";

test("localParts: winter and summer time, another time zone, a time zone that does not exist", () => {
  assert.deepEqual(localParts(U(0, 15, 6, 0)), {date: "2020-01-15", hour: 7, minute: 0});
  assert.deepEqual(localParts(U(6, 15, 5, 0)), {date: "2020-07-15", hour: 7, minute: 0});
  assert.deepEqual(localParts(U(0, 14, 23, 5)), {date: "2020-01-15", hour: 0, minute: 5});
  assert.deepEqual(localParts(U(6, 14, 22, 0)), {date: "2020-07-15", hour: 0, minute: 0});
  assert.deepEqual(localParts(U(0, 15, 3, 0), "America/New_York"), {date: "2020-01-14", hour: 22, minute: 0});
  assert.deepEqual(localParts(U(0, 15, 6, 0), "Mars/Olympus"), localParts(U(0, 15, 6, 0)));
});

test("morningDue: last Sunday of March (one hour less)", () => {
  assert.equal(morningDue(U(2, 28, 6, 0), W, null), true);    // Saturday 07:00, winter time
  assert.equal(morningDue(U(2, 28, 5, 0), W, null), false);   // Saturday 06:00
  assert.equal(morningDue(U(2, 29, 5, 0), W, null), true);    // Sunday 07:00, summer time
  assert.equal(morningDue(U(2, 29, 4, 45), W, null), false);  // 06:45
  assert.equal(morningDue(U(2, 29, 5, 45), W, null), true);   // 07:45, still in time
  assert.equal(morningDue(U(2, 29, 8, 0), W, null), false);   // 10:00, too late
  assert.equal(morningDue(U(2, 29, 5, 0), W, "2020-03-29"), false); // already sent today
  assert.equal(morningDue(U(2, 29, 5, 0), W, "2020-03-28"), true);
  // 02:30 does not exist on that day: it goes at 03:00 (01:00 UTC)
  const W230 = {hour: 2, minute: 30};
  assert.equal(morningDue(U(2, 29, 0, 45), W230, null), false); // 01:45, winter time
  assert.equal(morningDue(U(2, 29, 1, 0), W230, null), true);   // 03:00, summer time
});

test("morningDue: last Sunday of October (one hour more)", () => {
  assert.equal(morningDue(U(9, 24, 5, 0), W, null), true);    // Saturday 07:00, summer time
  assert.equal(morningDue(U(9, 24, 6, 0), W, null), true);    // Saturday 08:00, still in time
  assert.equal(morningDue(U(9, 25, 5, 0), W, null), false);   // Sunday 06:00, winter time
  assert.equal(morningDue(U(9, 25, 6, 0), W, null), true);    // Sunday 07:00
  // 02:30 comes twice: the second time nothing is sent again
  const W230 = {hour: 2, minute: 30};
  assert.equal(morningDue(U(9, 25, 0, 30), W230, null), true);
  assert.equal(morningDue(U(9, 25, 1, 30), W230, "2020-10-25"), false);
});

// the cron on a whole local day
function simulateDay(y, mo, d, when, step = 5) {
  const sends = [];
  let sent = null;
  for (let t = Date.UTC(y, mo, d - 1, 20, 0); t <= Date.UTC(y, mo, d, 23, 45); t += step * 60000) {
    if (morningDue(t, when, sent)) { sent = localParts(t).date; sends.push(t); }
  }
  return sends.filter(t => localParts(t).date === `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
}

test("a cron every 5 minutes: one notice a day, at the chosen local time", () => {
  for (const [mo, d, utcHour] of [[2, 28, 6], [2, 29, 5], [2, 30, 5], [9, 24, 5], [9, 25, 6], [9, 26, 6], [0, 1, 6]]) {
    const s = simulateDay(2020, mo, d, W);
    assert.equal(s.length, 1, `${d}/${mo + 1}`);
    assert.equal(s[0], U(mo, d, utcHour, 0), `${d}/${mo + 1}`);
    assert.deepEqual([localParts(s[0]).hour, localParts(s[0]).minute], [7, 0]);
  }
  // a time that is not a multiple of 5 minutes: it goes at the next run
  const s = simulateDay(2020, 9, 25, {hour: 8, minute: 12});
  assert.equal(s.length, 1);
  assert.deepEqual([localParts(s[0]).hour, localParts(s[0]).minute], [8, 15]);
});

async function vapidEnv(extra = {}) {
  const pair = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return makeEnv({VAPID_PUBLIC: b64urlEncode(raw), VAPID_PRIVATE: jwk.d, VAPID_SUBJECT: "https://example.org/", ...extra});
}

async function withFetch(status, fn) {
  const orig = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({url, init}); return new Response(null, {status}); };
  try { await fn(); } finally { globalThis.fetch = orig; }
  return calls;
}

const SUB = {endpoint: "https://web.push.apple.com/abc", keys: {p256dh: UA_PUBLIC, auth: AUTH}};
const MORNING = U(2, 29, 5, 30);   // 07:30, the time used until the Mac sends one

test("runMorning: sent once, with a recent briefing and a subscribed phone", async () => {
  const env = await vapidEnv();
  let calls = await withFetch(201, async () => assert.equal(await runMorning(env, MORNING), false));
  assert.equal(calls.length, 0); // no briefing
  await env.KV.put("briefing", JSON.stringify({v: 1, iv: "a", ct: "b", ts: 1, at: MORNING - 49 * 3600000}));
  calls = await withFetch(201, async () => assert.equal(await runMorning(env, MORNING), false));
  assert.equal(calls.length, 0); // the briefing is 49 hours old
  await env.KV.put("briefing", JSON.stringify({v: 1, iv: "a", ct: "b", ts: 1, at: MORNING - 7 * 3600000}));
  calls = await withFetch(201, async () => assert.equal(await runMorning(env, MORNING), false));
  assert.equal(calls.length, 0); // no subscription
  await env.KV.put("push:subs", JSON.stringify([SUB]));
  calls = await withFetch(201, async () => {
    assert.equal(await runMorning(env, MORNING - 15 * 60000), false); // 07:15
    assert.equal(await runMorning(env, MORNING), true);
    assert.equal(await runMorning(env, MORNING + 15 * 60000), false); // already sent
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, SUB.endpoint);
  assert.equal(calls[0].init.headers.Urgency, "high");
  assert.equal(await env.KV.get("push:sent"), "2020-03-29");
  // the time chosen on the Mac
  await call(env, "PUT", "/api/push/when", {token: MAC, body: {hour: 8, minute: 0}});
  calls = await withFetch(201, async () => assert.equal(await runMorning(env, U(2, 30, 6, 0)), true)); // 08:00, summer time
  assert.equal(calls.length, 1);
});

test("runMorning: TIME_ZONE decides which morning it is", async () => {
  const env = await vapidEnv({TIME_ZONE: "America/New_York"}), morning = U(0, 15, 12, 30); // 07:30 in New York
  await env.KV.put("briefing", JSON.stringify({v: 1, iv: "a", ct: "b", ts: 1, at: morning}));
  await env.KV.put("push:subs", JSON.stringify([SUB]));
  await withFetch(201, async () => {
    assert.equal(await runMorning(env, U(0, 15, 6, 30)), false); // 07:30 in Rome
    assert.equal(await runMorning(env, morning), true);
  });
  assert.equal(await env.KV.get("push:sent"), "2020-01-15");
});

test("runMorning: nothing without VAPID keys; an expired subscription is removed", async () => {
  const env = await makeEnv();
  await env.KV.put("briefing", JSON.stringify({v: 1, iv: "a", ct: "b", ts: 1, at: MORNING}));
  await env.KV.put("push:subs", JSON.stringify([SUB]));
  assert.equal(await runMorning(env, MORNING), false);
  const env2 = await vapidEnv();
  await env2.KV.put("briefing", JSON.stringify({v: 1, iv: "a", ct: "b", ts: 1, at: MORNING}));
  await env2.KV.put("push:subs", JSON.stringify([SUB]));
  await withFetch(410, async () => assert.equal(await runMorning(env2, MORNING), false));
  assert.deepEqual(await env2.KV.get("push:subs", "json"), []);
  assert.equal(await env2.KV.get("push:sent"), null);
});

test("PUT /api/briefing with notify: true sends a notice; scheduled() runs", async () => {
  const env = await vapidEnv();
  await env.KV.put("push:subs", JSON.stringify([SUB]));
  const ctx = makeCtx();
  let calls = await withFetch(201, async () => {
    await call(env, "PUT", "/api/briefing", {token: MAC, body: {v: 1, iv: "AAAA", ct: "BBBB", ts: 1}, ctx});
    assert.equal(ctx.pending.length, 0); // no notify, no notice
    await call(env, "PUT", "/api/briefing", {token: MAC, body: {v: 1, iv: "AAAA", ct: "BBBB", ts: 2, notify: true}, ctx});
    await Promise.all(ctx.pending);
  });
  assert.equal(calls.length, 1);
  const ctx2 = makeCtx();
  calls = await withFetch(201, async () => {
    await worker.scheduled({scheduledTime: U(0, 15, 12, 0), cron: "*/5 * * * *"}, env, ctx2);
    await Promise.all(ctx2.pending);
  });
  assert.equal(calls.length, 0);
});
