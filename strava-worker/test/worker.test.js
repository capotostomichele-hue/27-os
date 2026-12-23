// The routes of the Strava Worker with a fake Strava and a fake KV: no network. Run with: node --test
import {test} from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const KEY = "test-key", HOUR = 3600 * 1000, ORIGIN = "https://worker.test";
const iso = ms => new Date(ms).toISOString().slice(0, 19) + "Z";
const inSeconds = s => Math.floor(Date.now() / 1000) + s;

function fakeKv(start = {}) {
  const store = new Map(Object.entries(start).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])), ttl = new Map();
  return {
    store, ttl,
    get: async (k, type) => { const v = store.get(k) ?? null; return type === "json" && v !== null ? JSON.parse(v) : v; },
    put: async (k, v, o) => { store.set(k, v); ttl.set(k, o?.expirationTtl); },
    delete: async k => { store.delete(k); },
    list: async ({prefix = "", cursor} = {}) => { // two keys for each page
      const all = [...store.keys()].filter(k => k.startsWith(prefix) && (!cursor || k > cursor)).sort(), keys = all.slice(0, 2);
      return {keys: keys.map(name => ({name})), list_complete: all.length <= 2, cursor: all.length > 2 ? keys[1] : undefined};
    }
  };
}

const TOKENS = {access_token: "access", refresh_token: "refresh", expires_at: inSeconds(7200)};

// strava: (url, init) => value | Response
function setup({tokens = TOKENS, strava = () => ({})} = {}) {
  const KV = fakeKv(tokens ? {tokens} : {}), calls = [];
  const env = {APP_KEY: KEY, STRAVA_CLIENT_ID: "1", STRAVA_CLIENT_SECRET: "secret", KV};
  const get = async (path, {key = KEY, method = "GET"} = {}) => {
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      calls.push({url: String(url), init});
      const r = await strava(String(url), init);
      return r instanceof Response ? r : new Response(JSON.stringify(r));
    };
    let r;
    try { r = await worker.fetch(new Request(ORIGIN + path, {method, headers: key ? {"X-App-Key": key} : {}, redirect: "manual"}), env); }
    finally { globalThis.fetch = original; }
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    return {status: r.status, body, text, location: r.headers.get("Location")};
  };
  return {KV, calls, env, get};
}
const fail = status => new Response(JSON.stringify({message: "error"}), {status});

function activity(over = {}) {
  return {
    id: 123, name: "Secret name", sport_type: "Run", type: "Run", start_date: iso(Date.now() - 24 * HOUR), start_date_local: "2020-01-15T07:00:00Z",
    distance: 5004.4, moving_time: 1800, elapsed_time: 1860, average_heartrate: 149.6, max_heartrate: 170, total_elevation_gain: 20.4,
    device_name: "Secret watch", start_latlng: [12.3, 45.6], end_latlng: [12.3, 45.6], map: {polyline: "secretline"}, calories: 400,
    splits_metric: [
      {distance: 1000.4, elapsed_time: 370, moving_time: 360, elevation_difference: -1.24, average_heartrate: 140.4, average_speed: 2.8, split: 1},
      {distance: 400.4, elapsed_time: 150, moving_time: 144, elevation_difference: 0, split: 2}
    ], ...over
  };
}

test("the key is checked before anything else; unknown routes and methods are refused", async () => {
  const s = setup();
  for (const path of ["/status", "/days?from=2020-01-01&to=2020-01-02", "/run?id=1"]) {
    assert.equal((await s.get(path, {key: null})).status, 401, path);
    assert.equal((await s.get(path, {key: "wrong"})).status, 401, path);
  }
  assert.equal((await s.get("/disconnect", {key: null, method: "POST"})).status, 401);
  assert.equal((await s.get("/other")).status, 404);
  assert.equal((await s.get("/")).status, 404);
  for (const path of ["/status", "/days", "/run?id=1"]) assert.equal((await s.get(path, {method: "POST"})).status, 405, path);
  assert.equal((await s.get("/disconnect")).status, 405);
  s.env.APP_KEY = "";
  assert.equal((await s.get("/status", {key: null})).status, 401);
  assert.equal(s.calls.length, 0);
});

test("/status", async () => {
  assert.deepEqual((await setup().get("/status")).body, {connected: true});
  assert.deepEqual((await setup({tokens: null}).get("/status")).body, {connected: false});
});

test("connecting: /auth goes to Strava, /callback keeps the tokens and nothing about the athlete", async () => {
  const s = setup({tokens: null, strava: () => ({access_token: "a", refresh_token: "r", expires_at: 9, expires_in: 21600, athlete: {id: 1, firstname: "Nora"}})});
  assert.equal((await s.get("/auth?key=wrong", {key: null})).status, 403);
  const go = await s.get("/auth?key=" + KEY, {key: null}), to = new URL(go.location);
  assert.equal(go.status, 302);
  assert.equal(to.origin + to.pathname, "https://www.strava.com/oauth/authorize");
  assert.equal(to.searchParams.get("redirect_uri"), ORIGIN + "/callback");
  assert.equal(to.searchParams.get("scope"), "read,activity:read_all");
  assert.ok(!go.location.includes(KEY));
  const state = to.searchParams.get("state");
  assert.equal(s.KV.ttl.get("oauth_state:" + state), 600);

  const back = await s.get(`/callback?state=${state}&code=abc&scope=read,activity:read_all`, {key: null});
  assert.equal(back.status, 200);
  assert.match(back.text, /Strava collegato/);
  assert.deepEqual(Object.fromEntries(s.calls[0].init.body), {client_id: "1", client_secret: "secret", code: "abc", grant_type: "authorization_code"});
  assert.deepEqual(await s.KV.get("tokens", "json"), {access_token: "a", refresh_token: "r", expires_at: 9});
  // the state works once
  assert.equal((await s.get(`/callback?state=${state}&code=abc&scope=activity:read_all`, {key: null})).status, 400);
});

test("/callback: refused, without a state, without the permission, with a code Strava does not accept", async () => {
  const s = setup({tokens: null, strava: () => fail(400)});
  const no = await s.get("/callback?error=%3Cb%3Eno", {key: null});
  assert.equal(no.status, 400);
  assert.ok(no.text.includes("&lt;b&gt;no") && !no.text.includes("<b>no"));
  assert.equal((await s.get("/callback?state=made-up&code=1&scope=activity:read_all", {key: null})).status, 400);
  await s.KV.put("oauth_state:one", "1");
  assert.match((await s.get("/callback?state=one&code=1&scope=read", {key: null})).text, /tutte le attività/);
  assert.equal(s.calls.length, 0);
  await s.KV.put("oauth_state:two", "1");
  assert.equal((await s.get("/callback?state=two&code=1&scope=activity:read_all", {key: null})).status, 502);
  assert.equal(await s.KV.get("tokens"), null);
});

test("an expired token is renewed; the tokens are deleted only when Strava refuses them", async () => {
  const old = {...TOKENS, expires_at: inSeconds(60)};
  let s = setup({tokens: old, strava: url => /oauth\/token$/.test(url) ? {access_token: "new", refresh_token: "newer", expires_at: inSeconds(21600)} : []});
  assert.deepEqual((await s.get("/days?from=2020-01-01&to=2020-01-02")).body, {days: []});
  assert.equal(Object.fromEntries(s.calls[0].init.body).refresh_token, "refresh");
  assert.equal(s.calls[1].init.headers.Authorization, "Bearer new");
  assert.equal((await s.KV.get("tokens", "json")).refresh_token, "newer");

  s = setup({tokens: old, strava: () => fail(400)});
  assert.equal((await s.get("/run?id=1")).status, 409);
  assert.equal(await s.KV.get("tokens"), null);
  for (const [status, answer] of [[503, 502], [429, 429]]) {
    s = setup({tokens: old, strava: () => fail(status)});
    assert.equal((await s.get("/run?id=1")).status, answer);
    assert.deepEqual(await s.KV.get("tokens", "json"), old);
  }
  s = setup({strava: () => fail(401)}); // access revoked on strava.com
  assert.equal((await s.get("/run?id=1")).status, 409);
  assert.equal(await s.KV.get("tokens"), null);
});

test("/days: local days, kcal from the detail, one detail request for each activity", async () => {
  const list = [
    {id: 1, name: "Morning run", sport_type: "Run", start_date_local: "2020-01-15T07:00:00Z", moving_time: 1800, distance: 5004},
    {id: 2, name: "Weights", sport_type: "WeightTraining", start_date_local: "2020-01-15T18:00:00Z", moving_time: 3600, distance: 0},
    {id: 3, name: "Ride", type: "Ride", start_date_local: "2020-01-14T09:00:00Z", moving_time: 3600, distance: 20000},
    {id: 4, name: "The day before", sport_type: "Run", start_date_local: "2020-01-13T23:59:00Z", moving_time: 60, distance: 100}
  ];
  const detail = {1: {calories: 400.4}, 2: {calories: 0}, 3: {kilojoules: 500}};
  const s = setup({strava: url => {
    const id = /\/activities\/(\d+)$/.exec(url)?.[1];
    return id ? {start_date: iso(Date.now() - 24 * HOUR), ...detail[id]} : list;
  }});
  const path = "/days?from=2020-01-14&to=2020-01-15", r = await s.get(path);
  assert.deepEqual(r.body, {days: [
    {date: "2020-01-14", kcal: 500, activities: [{id: 3, name: "Ride", type: "Ride", start: "2020-01-14T09:00:00Z", moving_time_min: 60, distance_km: 20, kcal: 500}]},
    {date: "2020-01-15", kcal: 400, activities: [
      {id: 1, name: "Morning run", type: "Run", start: "2020-01-15T07:00:00Z", moving_time_min: 30, distance_km: 5, kcal: 400},
      {id: 2, name: "Weights", type: "WeightTraining", start: "2020-01-15T18:00:00Z", moving_time_min: 60, distance_km: 0, kcal: null}
    ]}
  ]});
  assert.equal(s.calls.length, 4);
  const q = new URL(s.calls[0].url).searchParams;
  assert.equal(+q.get("after"), Date.UTC(2020, 0, 13) / 1000);
  assert.equal(+q.get("before"), Date.UTC(2020, 0, 17) / 1000);
  assert.deepEqual((await s.get(path)).body, r.body);
  assert.equal(s.calls.length, 5); // only the list again
  assert.ok(["act:1", "act:2", "act:3"].every(k => s.KV.ttl.get(k) === 48 * 3600));
});

test("/days: dates, range, one activity that fails, too many requests", async () => {
  const s = setup();
  for (const q of ["", "?from=x&to=y", "?from=2020-01-02&to=2020-01-01", "?from=2020-01-01"]) assert.deepEqual((await s.get("/days" + q)).body, {error: "invalid_dates"}, q);
  assert.deepEqual((await s.get("/days?from=2020-01-01&to=2020-06-01")).body, {error: "range_too_big"});
  assert.equal(s.calls.length, 0);
  assert.deepEqual((await setup({tokens: null}).get("/days?from=2020-01-01&to=2020-01-02")).body, {error: "not_connected"});
  const list = [{id: 1, name: "Run", type: "Run", start_date_local: "2020-01-01T07:00:00Z", moving_time: 60, distance: 100}];
  const with_ = status => setup({strava: url => /\/activities\/1$/.test(url) ? fail(status) : list}).get("/days?from=2020-01-01&to=2020-01-02");
  assert.equal((await with_(500)).body.days[0].activities[0].kcal, null);
  assert.deepEqual((await with_(429)).body, {error: "rate_limited"});
});

test("/run: only the listed fields, moving time for each split; never name, map, coordinates or device", async () => {
  const s = setup({strava: () => activity()}), r = await s.get("/run?id=123");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    id: "123", date: "2020-01-15", start: "2020-01-15T07:00:00Z", type: "Run", km: 5, moving_s: 1800, elapsed_s: 1860,
    avg_hr: 150, max_hr: 170, elev_m: 20,
    splits: [{km: 1, s: 360, hr: 140, elev: -1.2}, {km: 0.4, s: 144, hr: null, elev: 0}]
  });
  for (const text of [r.text, await s.KV.get("run:123")]) assert.doesNotMatch(text, /secret|latlng|45\.6|polyline|map/i);
  assert.equal(s.calls.length, 1);
  assert.match(s.calls[0].url, /\/api\/v3\/activities\/123$/);
});

test("/run: the id is checked before calling Strava", async () => {
  const s = setup();
  for (const id of ["", "12a", "../1", "-1", "0", "1%2F2", "1%0A", "1".repeat(20)]) {
    const r = await s.get("/run?id=" + id);
    assert.equal(r.status, 400, id);
    assert.equal(r.body.error, "invalid_id");
  }
  assert.equal((await s.get("/run")).status, 400);
  assert.equal(s.calls.length, 0);
});

test("/run: a copy for 48 hours, only of activities older than 6 hours", async () => {
  const old = setup({strava: () => activity({start_date: iso(Date.now() - 7 * HOUR)})});
  const a = await old.get("/run?id=123"), b = await old.get("/run?id=123");
  assert.deepEqual(a.body, b.body);
  assert.equal(old.calls.length, 1);
  assert.equal(old.KV.ttl.get("run:123"), 48 * 3600);
  for (const start_date of [iso(Date.now() - 5 * HOUR), undefined]) {
    const s = setup({strava: () => activity({start_date})});
    await s.get("/run?id=123"); await s.get("/run?id=123");
    assert.equal(s.calls.length, 2);
    assert.equal(await s.KV.get("run:123"), null);
  }
});

test("/run: only runs, errors from Strava, missing data", async () => {
  for (const t of ["WeightTraining", "Ride", "Walk", "Hike"]) {
    const s = setup({strava: () => activity({sport_type: t, type: t})}), r = await s.get("/run?id=123");
    assert.equal(r.status, 422, t);
    assert.deepEqual(r.body, {error: "not_a_run"});
    assert.equal(await s.KV.get("run:123"), null);
  }
  for (const t of ["Run", "TrailRun", "VirtualRun"]) assert.equal((await setup({strava: () => activity({sport_type: t})}).get("/run?id=1")).status, 200, t);
  assert.deepEqual((await setup({tokens: null}).get("/run?id=1")).body, {error: "not_connected"});
  const none = await setup({strava: () => fail(404)}).get("/run?id=1");
  assert.equal(none.status, 404);
  assert.deepEqual(none.body, {error: "not_found"});
  assert.deepEqual((await setup({strava: () => fail(500)}).get("/run?id=1")).body, {error: "strava_error", status: 500});
  const s = await setup({strava: () => ({sport_type: "Run", start_date: iso(Date.now() - 24 * HOUR)})}).get("/run?id=7");
  assert.deepEqual(s.body, {id: "7", date: null, start: null, type: "Run", km: null, moving_s: null, elapsed_s: null, avg_hr: null, max_hr: null, elev_m: null, splits: []});
});

test("/disconnect: access revoked on Strava, tokens and copies deleted", async () => {
  const s = setup();
  for (const k of ["act:1", "act:2", "act:3", "act:4", "act:5", "run:1"]) await s.KV.put(k, "{}");
  assert.deepEqual((await s.get("/disconnect", {method: "POST"})).body, {ok: true});
  assert.deepEqual(s.calls.map(c => c.url), ["https://www.strava.com/oauth/deauthorize"]);
  assert.equal(s.KV.store.size, 0);
});

test("an unexpected error is a 500 without details", async () => {
  const s = setup(), log = console.error;
  s.env.KV.get = async () => { throw new Error("private detail"); };
  console.error = () => {};
  try {
    const r = await s.get("/status");
    assert.equal(r.status, 500);
    assert.deepEqual(r.body, {error: "server_error"});
  } finally { console.error = log; }
});
