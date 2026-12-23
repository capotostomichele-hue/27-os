// Weekly review notice: Sunday at 19:30 and Monday at 9:00, local time, unless the Mac says that the review of that week is
// done (or not wanted). At most one notice for each week and moment.
import {test} from "node:test";
import assert from "node:assert/strict";
import worker, {reviewMoment, runReview, isoWeekKey, weekdayOf, localParts} from "../src/index.js";
import {makeEnv, makeCtx, call, MAC, PHONE} from "./helpers.js";
import {b64urlEncode} from "../src/webpush.js";

const UA_PUBLIC = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"; // RFC 8291, section 5
const AUTH = "BTBZMqHH6r4Tts7J_aSIgg";
const SUB = {endpoint: "https://web.push.apple.com/abc", keys: {p256dh: UA_PUBLIC, auth: AUTH}};
const U = (y, mo, d, h, mi) => Date.UTC(y, mo, d, h, mi);

async function vapidEnv() {
  const pair = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const env = await makeEnv({VAPID_PUBLIC: b64urlEncode(raw), VAPID_PRIVATE: jwk.d, VAPID_SUBJECT: "https://example.org/"});
  await env.KV.put("push:subs", JSON.stringify([SUB]));
  return env;
}
async function withFetch(status, fn) {
  const orig = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({url, init}); return new Response(null, {status}); };
  try { await fn(); } finally { globalThis.fetch = orig; }
  return calls;
}

test("isoWeekKey and weekdayOf: ISO weeks, also around New Year (2020 has 53 weeks)", () => {
  assert.equal(isoWeekKey("2020-01-19"), "2020-W03");
  assert.equal(isoWeekKey("2020-01-20"), "2020-W04");
  assert.equal(isoWeekKey("2020-01-01"), "2020-W01");
  assert.equal(isoWeekKey("2018-12-31"), "2019-W01");
  assert.equal(isoWeekKey("2021-01-01"), "2020-W53");
  assert.equal(isoWeekKey("2021-01-03"), "2020-W53");
  assert.equal(isoWeekKey("2021-01-04"), "2021-W01");
  assert.equal(weekdayOf("2020-01-19"), 0);
  assert.equal(weekdayOf("2020-01-20"), 1);
});

test("reviewMoment in winter: Sunday 19:30 and Monday 9:00, with 3 hours to catch up", () => {
  // Sunday 19 January: 19:30 local time is 18:30 UTC
  assert.equal(reviewMoment(U(2020, 0, 19, 18, 15)), null);
  assert.deepEqual(reviewMoment(U(2020, 0, 19, 18, 30)), {moment: "sun", week: "2020-W03"});
  assert.deepEqual(reviewMoment(U(2020, 0, 19, 21, 15)), {moment: "sun", week: "2020-W03"});
  assert.equal(reviewMoment(U(2020, 0, 19, 21, 30)), null); // 22:30, too late
  // Monday 20 January: 9:00 local time is 8:00 UTC, for the week that just ended
  assert.equal(reviewMoment(U(2020, 0, 20, 7, 45)), null);
  assert.deepEqual(reviewMoment(U(2020, 0, 20, 8, 0)), {moment: "mon", week: "2020-W03"});
  assert.equal(reviewMoment(U(2020, 0, 20, 11, 0)), null);
  // never on the other days
  assert.equal(reviewMoment(U(2020, 0, 18, 18, 30)), null);
  assert.equal(reviewMoment(U(2020, 0, 21, 8, 0)), null);
  // around New Year: Sunday 3 January 2021 belongs to week 53 of 2020, and so does the Monday after
  assert.deepEqual(reviewMoment(U(2021, 0, 3, 18, 30)), {moment: "sun", week: "2020-W53"});
  assert.deepEqual(reviewMoment(U(2021, 0, 4, 8, 0)), {moment: "mon", week: "2020-W53"});
});

test("reviewMoment in summer and on the days the clock changes", () => {
  // Sunday 14 June: 19:30 local time is 17:30 UTC
  assert.equal(reviewMoment(U(2020, 5, 14, 17, 15)), null);
  assert.deepEqual(reviewMoment(U(2020, 5, 14, 17, 30)), {moment: "sun", week: "2020-W24"});
  assert.deepEqual(reviewMoment(U(2020, 5, 15, 7, 0)), {moment: "mon", week: "2020-W24"});
  assert.equal(reviewMoment(U(2020, 5, 15, 6, 45)), null);
  // Sunday 29 March: summer time starts, the evening is already in summer time
  assert.equal(reviewMoment(U(2020, 2, 29, 18, 30)).moment, "sun"); // 20:30, still in time
  assert.deepEqual(reviewMoment(U(2020, 2, 29, 17, 30)), {moment: "sun", week: "2020-W13"});
  assert.equal(reviewMoment(U(2020, 2, 29, 17, 15)), null);
  // Sunday 25 October: summer time ends, the evening is in winter time
  assert.equal(reviewMoment(U(2020, 9, 25, 17, 30)), null); // 18:30
  assert.deepEqual(reviewMoment(U(2020, 9, 25, 18, 30)), {moment: "sun", week: "2020-W43"});
  assert.deepEqual(reviewMoment(U(2020, 9, 26, 8, 0)), {moment: "mon", week: "2020-W43"});
  // another time zone
  assert.deepEqual(reviewMoment(U(2020, 0, 20, 0, 30), "America/New_York"), {moment: "sun", week: "2020-W03"});
});

// the cron on a whole week, from Tuesday to Tuesday
async function simulateWeek(env, fromMs) {
  const sent = [];
  const calls = await withFetch(201, async () => {
    for (let t = fromMs; t < fromMs + 7 * 86400000; t += 5 * 60000) if (await runReview(env, t)) sent.push(t);
  });
  return {sent, calls};
}

test("a cron every 5 minutes: with no news from the Mac, one notice on Sunday and one on Monday", async () => {
  for (const from of [U(2020, 0, 14, 0, 0), U(2020, 5, 9, 0, 0), U(2020, 2, 24, 0, 0), U(2020, 9, 20, 0, 0)]) {
    const env = await vapidEnv();
    const {sent, calls} = await simulateWeek(env, from);
    assert.equal(sent.length, 2, new Date(from).toISOString());
    assert.equal(calls.length, 2);
    const p = sent.map(t => localParts(t));
    assert.deepEqual([p[0].hour, p[0].minute, weekdayOf(p[0].date)], [19, 30, 0]);
    assert.deepEqual([p[1].hour, p[1].minute, weekdayOf(p[1].date)], [9, 0, 1]);
  }
});

test("runReview: nothing if the Mac says done or muted; once for each week and moment", async () => {
  const SUN = U(2020, 0, 19, 18, 30), MON = U(2020, 0, 20, 8, 0);
  let env = await vapidEnv();
  let r = await call(env, "PUT", "/api/review", {token: MAC, body: {weeks: [{week: "2020-W03", done: true, mute: false}]}});
  assert.equal(r.status, 200);
  let calls = await withFetch(201, async () => {
    assert.equal(await runReview(env, SUN), false);
    assert.equal(await runReview(env, MON), false);
  });
  assert.equal(calls.length, 0);
  // empty on Sunday, written before Monday
  env = await vapidEnv();
  await call(env, "PUT", "/api/review", {token: MAC, body: {weeks: [{week: "2020-W03", done: false}]}});
  calls = await withFetch(201, async () => {
    assert.equal(await runReview(env, SUN), true);
    assert.equal(await runReview(env, SUN + 15 * 60000), false, "already sent");
  });
  assert.equal(calls.length, 1);
  assert.equal(await env.KV.get("rvsent:2020-W03:sun"), "1");
  await call(env, "PUT", "/api/review", {token: MAC, body: {weeks: [{week: "2020-W03", done: true}]}});
  calls = await withFetch(201, async () => assert.equal(await runReview(env, MON), false));
  assert.equal(calls.length, 0);
  // mute: the notice is off, or that day is a holiday
  env = await vapidEnv();
  await call(env, "PUT", "/api/review", {token: MAC, body: {weeks: [{week: "2020-W03", done: false, mute: true}]}});
  calls = await withFetch(201, async () => assert.equal(await runReview(env, SUN), false));
  assert.equal(calls.length, 0);
  // muteMon: Sunday yes, Monday no
  env = await vapidEnv();
  await call(env, "PUT", "/api/review", {token: MAC, body: {weeks: [{week: "2020-W03", done: false, mute: false, muteMon: true}]}});
  calls = await withFetch(201, async () => {
    assert.equal(await runReview(env, SUN), true);
    assert.equal(await runReview(env, MON), false);
  });
  assert.equal(calls.length, 1);
  // a value with only mute counts for both moments
  env = await vapidEnv();
  await env.KV.put("review:2020-W03", JSON.stringify({done: false, mute: true}));
  calls = await withFetch(201, async () => { assert.equal(await runReview(env, SUN), false); assert.equal(await runReview(env, MON), false); });
  assert.equal(calls.length, 0);
  // another week does not count
  env = await vapidEnv();
  await call(env, "PUT", "/api/review", {token: MAC, body: {weeks: [{week: "2020-W02", done: true}]}});
  calls = await withFetch(201, async () => assert.equal(await runReview(env, SUN), true));
  assert.equal(calls.length, 1);
  // no news from the Mac: Sunday and Monday
  env = await vapidEnv();
  calls = await withFetch(201, async () => { await runReview(env, SUN); await runReview(env, MON); });
  assert.equal(calls.length, 2);
  assert.ok(calls.every(c => c.url === SUB.endpoint && c.init.headers.Urgency === "high"));
});

test("runReview: if nothing arrives, nothing is marked and the next run tries again", async () => {
  const SUN = U(2020, 0, 19, 18, 30);
  const env = await makeEnv(); // no VAPID keys
  assert.equal(await runReview(env, SUN), false);
  assert.equal(await env.KV.get("rvsent:2020-W03:sun"), null);
  const env2 = await vapidEnv();
  await withFetch(500, async () => assert.equal(await runReview(env2, SUN), false));
  assert.equal(await env2.KV.get("rvsent:2020-W03:sun"), null);
  const calls = await withFetch(201, async () => assert.equal(await runReview(env2, SUN + 15 * 60000), true));
  assert.equal(calls.length, 1);
});

test("PUT /api/review: only the Mac, only week keys and booleans", async () => {
  const env = await makeEnv();
  const ok = {weeks: [{week: "2020-W50", done: true, mute: false}, {week: "2020-W51", done: false}]};
  assert.equal((await call(env, "PUT", "/api/review", {body: ok})).status, 401);
  assert.equal((await call(env, "PUT", "/api/review", {token: PHONE, body: ok})).status, 401);
  assert.equal((await call(env, "GET", "/api/review", {token: MAC})).status, 405);
  const r = await call(env, "PUT", "/api/review", {token: MAC, body: ok});
  assert.equal(r.status, 200);
  assert.deepEqual(await env.KV.get("review:2020-W50", "json"), {done: true, mute: false, muteMon: false});
  assert.deepEqual(await env.KV.get("review:2020-W51", "json"), {done: false, mute: false, muteMon: false});
  await call(env, "PUT", "/api/review", {token: MAC, body: {weeks: [{week: "2020-W52", done: false, mute: true}, {week: "2020-W53", done: false, mute: false, muteMon: true}]}});
  assert.deepEqual(await env.KV.get("review:2020-W52", "json"), {done: false, mute: true, muteMon: true}, "without muteMon, mute counts");
  assert.deepEqual(await env.KV.get("review:2020-W53", "json"), {done: false, mute: false, muteMon: true});
  for (const bad of [
    {}, {weeks: []}, {weeks: "2020-W50"},
    {weeks: [{week: "2020-W54", done: true}]}, {weeks: [{week: "2020-50", done: true}]}, {weeks: [{week: "2020-W00", done: true}]},
    {weeks: [{week: "2020-W50", done: "yes"}]}, {weeks: [{week: "2020-W50"}]}, {weeks: [{week: "2020-W50", done: true, mute: 1}]},
    {weeks: [{week: "2020-W50", done: true, muteMon: "no"}]},
    {weeks: [{week: "2020-W50", done: true, text: "the text of the review"}]}, // the content stays on the Mac
    {weeks: Array(5).fill({week: "2020-W50", done: true})}
  ]) {
    assert.equal((await call(env, "PUT", "/api/review", {token: MAC, body: bad})).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call(env, "PUT", "/api/review", {token: MAC, raw: "x".repeat(2000), headers: {"Content-Type": "application/json"}})).status, 413);
});

test("scheduled(): the cron also runs the weekly review", async () => {
  const env = await vapidEnv();
  const ctx = makeCtx();
  await withFetch(201, async () => {
    await worker.scheduled({scheduledTime: U(2020, 0, 19, 18, 30), cron: "*/5 * * * *"}, env, ctx);
    await Promise.all(ctx.pending);
  });
  assert.equal(ctx.pending.length, 3); // morning, weekly review, planned notices
  assert.equal(await env.KV.get("rvsent:2020-W03:sun"), "1");
});
