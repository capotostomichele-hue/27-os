// Cloudflare Worker of the 27 OS phone app: it serves the PWA (../web) and the /api routes used by the Mac and the phone.
// Briefing, queue and notices arrive already encrypted (AES-GCM, with a key only the Mac and the phone know): the Worker
// stores and forwards them, it cannot read them. Tokens are compared by SHA-256, so the Worker never holds them either.
import {sendPush} from "./webpush.js";

const ID_RE = /^\d{13}-\d{4}$/;
const B64_RE = /^[A-Za-z0-9+/_=-]+$/;
const DEFAULT_TIME_ZONE = "Europe/Rome";                  // used when the TIME_ZONE variable is missing or not valid
const DEFAULT_WHEN = {hour: 7, minute: 30};               // morning notice, until the Mac sends its own time
const RATE = 60;                                          // requests per minute for each token
const RATE_FLUSH = 5;                                     // without the rate limit binding, write the counter every 5 requests
const INBOX_MAX = 200;
const ITEM_MAX = 8 * 1024;
const BRIEFING_CT_MAX = 4 * Math.ceil((65536 + 16) / 3);  // 64 KB of plain text plus the tag, in base64
const NOTICE_CT_MAX = 2048;
const MORNING_WINDOW = 180;                               // minutes: a late cron run can still send the notice
const FRESH_MS = 48 * 3600 * 1000;                        // no morning notice if the briefing is older than this

// Planned notices (start of a block), sent by the cron even when the Mac is asleep.
const PLAN_MAX = 24;
const PLAN_BODY_MAX = 64 * 1024;
const PLAN_PAST_MS = 3600 * 1000;
const PLAN_AHEAD_MS = 50 * 3600 * 1000;
const PLAN_LATE_MS = 15 * 60 * 1000;                      // later than this, the notice is no longer useful
const PLAN_SENT_MS = 3600 * 1000;
const PLAN_PUSH_TTL = 3600;

const MSG = {
  morning: {kind: "morning", title: "27 OS", body: "Il briefing di oggi è pronto.", url: "/"},
  confirm: {kind: "confirm", title: "27 OS", body: "C'è una cosa da confermare.", url: "/"},
  review_sun: {kind: "review", title: "Completa Andamento", body: "Guarda la settimana e scrivi cosa cambi la prossima.", url: "/"},
  review_mon: {kind: "review", title: "Completa Andamento", body: "Il riepilogo della settimana scorsa è ancora vuoto.", url: "/"}
};

// Weekly review: Sunday evening for the current week, Monday morning for the week that just ended.
const REVIEW_AT = {sun: {wd: 0, hour: 19, minute: 30}, mon: {wd: 1, hour: 9, minute: 0}};
const REVIEW_WINDOW = 180;
const WEEK_RE = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;
const REVIEW_TTL = 21 * 24 * 3600;
const REVIEW_SENT_TTL = 14 * 24 * 3600;

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status, headers: {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra}
  });
}
const empty = (status, extra = {}) => new Response(null, {status, headers: {"Cache-Control": "no-store", ...extra}});
class HttpError extends Error { constructor(status) { super(String(status)); this.status = status; } }

const te = new TextEncoder();

async function sha256Hex(str) {
  const buf = new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(str)));
  let out = "";
  for (const b of buf) out += b.toString(16).padStart(2, "0");
  return out;
}

// Comparison in constant time.
export function safeEqual(a, b) {
  const ua = te.encode(a || ""), ub = te.encode(b || "");
  let diff = ua.length ^ ub.length;
  const n = Math.max(ua.length, ub.length);
  for (let i = 0; i < n; i++) diff |= (ua[i] || 0) ^ (ub[i] || 0);
  return diff === 0 && ua.length > 0;
}

export async function authRole(request, env) {
  const h = request.headers.get("Authorization") || "";
  const m = /^Bearer\s+(\S+)$/.exec(h);
  if (!m) return null;
  const hash = await sha256Hex(m[1]);
  // Both comparisons always run, so the time does not tell which token was closer.
  const mac = safeEqual(hash, (env.MAC_TOKEN_HASH || "").trim().toLowerCase()) && !!env.MAC_TOKEN_HASH;
  const phone = safeEqual(hash, (env.PHONE_TOKEN_HASH || "").trim().toLowerCase()) && !!env.PHONE_TOKEN_HASH;
  return mac ? "mac" : phone ? "phone" : null;
}

// Published without its two secrets, or with something else in them, the Worker recognises nobody. It must not say 401: that
// is the answer for a phone that is no longer linked, and the page deletes its data when it gets it.
const HASH_RE = /^[0-9a-f]{64}$/i;
const ready = env => [env.MAC_TOKEN_HASH, env.PHONE_TOKEN_HASH].every(h => HASH_RE.test((h || "").trim()));

// Uses the rate limit binding when there is one, otherwise a counter in KV written every RATE_FLUSH requests.
const pendingByKv = new WeakMap();

export async function rateLimit(env, role, nowMs = Date.now()) {
  if (env.RL && typeof env.RL.limit === "function") {
    try { return (await env.RL.limit({key: role})).success !== false; } catch { /* use KV */ }
  }
  const key = `rl:${role}:${Math.floor(nowMs / 60000)}`;
  let pending = pendingByKv.get(env.KV);
  if (!pending) { pending = new Map(); pendingByKv.set(env.KV, pending); }
  for (const k of pending.keys()) if (k !== key && k.startsWith(`rl:${role}:`)) pending.delete(k);
  const stored = parseInt(await env.KV.get(key), 10) || 0;
  const p = pending.get(key) || 0;
  if (stored + p >= RATE) return false;
  if (p + 1 >= RATE_FLUSH) {
    await env.KV.put(key, String(stored + p + 1), {expirationTtl: 120});
    pending.set(key, 0);
  } else pending.set(key, p + 1);
  return true;
}

async function readBody(request, maxBytes) {
  const len = parseInt(request.headers.get("Content-Length") || "0", 10);
  if (len > maxBytes) throw new HttpError(413);
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBytes) throw new HttpError(413);
  try {
    const v = JSON.parse(new TextDecoder().decode(buf));
    if (!v || typeof v !== "object" || Array.isArray(v)) throw 0;
    return v;
  } catch { throw new HttpError(400); }
}
const isB64 = (s, maxLen) => typeof s === "string" && s.length >= 1 && s.length <= maxLen && B64_RE.test(s);
const isTs = t => typeof t === "number" && Number.isFinite(t);
const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

// Date and time in the user's time zone (TIME_ZONE in the Wrangler configuration), daylight saving time included.
const formatters = new Map();
function formatterOf(timeZone) {
  const zone = timeZone || DEFAULT_TIME_ZONE;
  if (!formatters.has(zone)) {
    const options = {
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    };
    let f;
    try { f = new Intl.DateTimeFormat("en-GB", {...options, timeZone: zone}); }
    catch { f = new Intl.DateTimeFormat("en-GB", {...options, timeZone: DEFAULT_TIME_ZONE}); }
    formatters.set(zone, f);
  }
  return formatters.get(zone);
}

export function localParts(ms, timeZone) {
  const p = {};
  for (const {type, value} of formatterOf(timeZone).formatToParts(new Date(ms))) p[type] = value;
  return {date: `${p.year}-${p.month}-${p.day}`, hour: parseInt(p.hour, 10) % 24, minute: parseInt(p.minute, 10)};
}

// The morning notice: once a day, from the chosen time and for MORNING_WINDOW minutes.
export function morningDue(nowMs, when, sentDate, timeZone) {
  const p = localParts(nowMs, timeZone);
  const diff = (p.hour * 60 + p.minute) - (when.hour * 60 + when.minute);
  return sentDate !== p.date && diff >= 0 && diff < MORNING_WINDOW;
}

// Calendar days as "YYYY-MM-DD"; weeks as ISO keys ("YYYY-Www").
export function weekdayOf(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function isoWeekKey(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7));
  const wy = t.getUTCFullYear(), jan4 = new Date(Date.UTC(wy, 0, 4));
  const w = 1 + Math.round(((t - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${wy}-W${String(w).padStart(2, "0")}`;
}
function addDaysYmd(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function reviewMoment(nowMs, timeZone) {
  const p = localParts(nowMs, timeZone), wd = weekdayOf(p.date), mins = p.hour * 60 + p.minute;
  for (const [moment, at] of Object.entries(REVIEW_AT)) {
    const diff = mins - (at.hour * 60 + at.minute);
    if (wd === at.wd && diff >= 0 && diff < REVIEW_WINDOW) {
      return {moment, week: isoWeekKey(moment === "mon" ? addDaysYmd(p.date, -1) : p.date)};
    }
  }
  return null;
}

export async function runReview(env, nowMs = Date.now()) {
  const m = reviewMoment(nowMs, env.TIME_ZONE);
  if (!m) return false;
  const sentKey = `rvsent:${m.week}:${m.moment}`;
  if (await env.KV.get(sentKey)) return false;
  const st = await env.KV.get("review:" + m.week, "json");
  const muted = st && (m.moment === "mon" && typeof st.muteMon === "boolean" ? st.muteMon : st.mute === true);
  if (st && (st.done === true || muted)) return false;
  const n = await notifyAll(env, MSG["review_" + m.moment]);
  if (n > 0) await env.KV.put(sentKey, "1", {expirationTtl: REVIEW_SENT_TTL});
  return n > 0;
}

async function putReview(env, b) {
  const ws = b.weeks;
  if (!Array.isArray(ws) || ws.length < 1 || ws.length > 4) return json({error: "bad"}, 400);
  for (const w of ws) {
    if (!w || typeof w !== "object" || Array.isArray(w) || Object.keys(w).some(k => !["week", "done", "mute", "muteMon"].includes(k)) ||
        typeof w.week !== "string" || !WEEK_RE.test(w.week) || typeof w.done !== "boolean" ||
        (w.mute !== undefined && typeof w.mute !== "boolean") || (w.muteMon !== undefined && typeof w.muteMon !== "boolean")) return json({error: "bad"}, 400);
  }
  for (const w of ws) {
    const mute = w.mute === true;
    await env.KV.put("review:" + w.week, JSON.stringify({done: w.done, mute, muteMon: w.muteMon === undefined ? mute : w.muteMon}), {expirationTtl: REVIEW_TTL});
  }
  return json({ok: true});
}

// Queue from the phone. Ids are "<13 digit time>-<4 digit counter>", always increasing, so they also give the order.
// Every item has its own key: adding one and confirming others never rewrite the same value, so nothing can be lost.
export function nextInboxId(lastId, nowMs) {
  let lastMs = -1, n = 0;
  if (lastId && ID_RE.test(lastId)) { lastMs = parseInt(lastId.slice(0, 13), 10); n = parseInt(lastId.slice(14), 10); }
  if (nowMs > lastMs) return `${String(nowMs).padStart(13, "0")}-0000`;
  if (n >= 9999) return `${String(lastMs + 1).padStart(13, "0")}-0000`;
  return `${String(lastMs).padStart(13, "0")}-${String(n + 1).padStart(4, "0")}`;
}

const CID_TTL = 48 * 3600;   // the phone can retry an item for two days without creating a copy
let lastIssued = null;

export async function listInboxIds(env) {
  const ids = [];
  let cursor;
  do {
    const page = await env.KV.list({prefix: "inbox:", cursor, limit: 1000});
    for (const {name} of page.keys) {
      const id = name.slice(6);
      if (ID_RE.test(id)) ids.push(id);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return ids.sort();
}

async function newInboxId(env, ids, nowMs) {
  const maxSeen = ids.length ? ids[ids.length - 1] : null;
  let id = nextInboxId(lastIssued && (!maxSeen || lastIssued > maxSeen) ? lastIssued : maxSeen, nowMs);
  // KV lists can be a little behind: check that the id is free.
  for (let i = 0; i < 5 && (await env.KV.get("inbox:" + id)) !== null; i++) id = nextInboxId(id, nowMs);
  lastIssued = id;
  return id;
}

async function postInbox(env, b) {
  const seen = await env.KV.get("cid:" + b.id);
  if (seen) return json({id: seen, dup: true});
  const ids = await listInboxIds(env);
  if (ids.length >= INBOX_MAX) return json({error: "full"}, 507);
  const id = await newInboxId(env, ids, Date.now());
  await env.KV.put("inbox:" + id, JSON.stringify({id, cid: b.id, iv: b.iv, ct: b.ct, ts: b.ts}));
  await env.KV.put("cid:" + b.id, id, {expirationTtl: CID_TTL});
  return json({id});
}

async function getInbox(env, after) {
  const ids = await listInboxIds(env);
  const want = after ? ids.filter(id => id > after) : ids;
  const items = (await Promise.all(want.map(id => env.KV.get("inbox:" + id, "json")))).filter(Boolean);
  return json({items, last: ids.length ? ids[ids.length - 1] : null});
}

async function ackInbox(env, b) {
  const okId = v => typeof v === "string" && ID_RE.test(v);
  if (!okId(b.upTo)) return json({error: "bad"}, 400);
  if (b.ids !== undefined && (!Array.isArray(b.ids) || b.ids.length > INBOX_MAX || !b.ids.every(okId))) {
    return json({error: "bad"}, 400);
  }
  const ids = await listInboxIds(env);
  const targets = new Set((b.ids || ids).filter(id => id <= b.upTo));
  await Promise.all([...targets].map(id => env.KV.delete("inbox:" + id)));
  return json({ok: true, left: ids.filter(id => id > b.upTo).length});
}

// One-time code. On the iPhone an app added to the Home Screen has its own storage, separate from Safari, so the link has
// to travel once from one to the other. Safari leaves it here encrypted with a throwaway key that never reaches the server.
const PAIR_TTL = 24 * 3600;
const CODE_RE = /^[A-Za-z0-9_-]{22}$/;

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function claimPair(env, b) {
  if (typeof b.code !== "string" || !CODE_RE.test(b.code)) return json({error: "bad"}, 400);
  const v = await env.KV.get("pair:" + b.code, "json");
  if (!v) return json({error: "none"}, 404);
  await env.KV.delete("pair:" + b.code);
  return json({iv: v.iv, ct: v.ct});
}

// Sends a notice to every subscribed phone and forgets the subscriptions that no longer exist. Returns how many arrived.
export async function notifyAll(env, payload, urgency = "high", ttl = 6 * 3600) {
  if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE) return 0;
  const subs = (await env.KV.get("push:subs", "json")) || [];
  const vapid = {publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE, subject: env.VAPID_SUBJECT};
  let ok = 0;
  const keep = [];
  for (const subscription of subs) {
    try {
      const r = await sendPush({subscription, payload, vapid, ttl, urgency});
      if (r.ok) ok++;
      if (!r.gone) keep.push(subscription);
    } catch {
      keep.push(subscription);
    }
  }
  if (keep.length !== subs.length) {
    try { await env.KV.put("push:subs", JSON.stringify(keep)); } catch {}
  }
  return ok;
}

export async function runMorning(env, nowMs = Date.now()) {
  const when = (await env.KV.get("push:when", "json")) || DEFAULT_WHEN;
  const sent = await env.KV.get("push:sent");
  if (!morningDue(nowMs, when, sent, env.TIME_ZONE)) return false;
  const b = await env.KV.get("briefing", "json");
  if (!b || !(nowMs - (b.at || 0) <= FRESH_MS)) return false;
  const n = await notifyAll(env, MSG.morning);
  if (n > 0) await env.KV.put("push:sent", localParts(nowMs, env.TIME_ZONE).date);
  return n > 0;
}

// Planned notices still to send. The Mac can send the plan again with new ciphertexts: a notice is matched by its time,
// and by iv when several share the same time.
export function planUnsent(due, sent) {
  return due.filter(x => {
    const old = sent.filter(s => s.at === x.at);
    return due.filter(y => y.at === x.at).length > old.length && !old.some(s => s.iv === x.iv);
  });
}

const planSeenByKv = new WeakMap();

export async function runPlan(env, nowMs = Date.now()) {
  const plan = await env.KV.get("push:plan", "json");
  const due = (Array.isArray(plan) ? plan : []).filter(x => x.at <= nowMs && nowMs - x.at <= PLAN_LATE_MS);
  if (!due.length) return 0;
  const stored = (await env.KV.get("push:planSent", "json")) || [];
  // Two runs close to each other may both read an old KV value: the notices sent by this instance are also kept in memory.
  let seen = planSeenByKv.get(env.KV);
  if (!seen) { seen = new Set(); planSeenByKv.set(env.KV, seen); }
  for (const s of seen) if (nowMs - s.at > PLAN_SENT_MS) seen.delete(s);
  const known = () => {
    const mine = [...seen];
    return stored.filter(s => nowMs - s.at <= PLAN_SENT_MS && !mine.some(m => m.at === s.at && m.iv === s.iv)).concat(mine);
  };
  // No await from here to the loop that reserves them: two runs at the same time must not take the same notice.
  const todo = planUnsent(due, known()).map(x => ({x, mark: {at: x.at, iv: x.iv}}));
  for (const {mark} of todo) seen.add(mark);
  let sent = 0;
  await Promise.all(todo.map(async ({x, mark}) => {
    let n = 0;
    try { n = await notifyAll(env, {kind: "mac", iv: x.iv, ct: x.ct}, "high", PLAN_PUSH_TTL); } catch {}
    if (n > 0) sent++;
    else seen.delete(mark);
  }));
  if (sent) await env.KV.put("push:planSent", JSON.stringify(known()), {expirationTtl: 2 * PLAN_SENT_MS / 1000});
  return sent;
}

async function putPlan(env, b, nowMs = Date.now()) {
  const items = b.items;
  if (!Array.isArray(items) || items.length > PLAN_MAX || !items.every(x => x && typeof x === "object" &&
      isInt(x.at, nowMs - PLAN_PAST_MS, nowMs + PLAN_AHEAD_MS) && isB64(x.iv, 32) && isB64(x.ct, NOTICE_CT_MAX))) {
    return json({error: "bad"}, 400);
  }
  if (!items.length) await env.KV.delete("push:plan");
  else {
    await env.KV.put("push:plan", JSON.stringify(items.map(x => ({at: x.at, iv: x.iv, ct: x.ct}))),
      {expirationTtl: PLAN_AHEAD_MS / 1000});
  }
  return json({ok: true, items: items.length});
}

async function api(request, env, ctx, url) {
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/push/vapid") {
    if (method !== "GET") return json({error: "method"}, 405);
    return json({key: env.VAPID_PUBLIC || null});
  }

  if (path === "/api/pair/claim") {
    if (method !== "POST") return json({error: "method"}, 405);
    if (!(await rateLimit(env, "claim"))) return json({error: "rate"}, 429);
    return claimPair(env, await readBody(request, 1024));
  }

  const role = await authRole(request, env);
  if (!role) return ready(env) ? empty(401) : json({error: "setup"}, 503);
  if (!(await rateLimit(env, role))) return json({error: "rate"}, 429);

  // Which token may use each route.
  const routes = {
    "/api/briefing": {PUT: "mac", GET: "any"},
    "/api/inbox": {POST: "phone", GET: "mac"},
    "/api/inbox/ack": {POST: "mac"},
    "/api/push/subscribe": {POST: "phone"},
    "/api/push/when": {PUT: "mac"},
    "/api/push/send": {POST: "mac"},
    "/api/push/plan": {PUT: "mac"},
    "/api/review": {PUT: "mac"},
    "/api/pair": {POST: "phone"}
  };
  const r = routes[path];
  if (!r) return json({error: "not found"}, 404);
  const who = r[method];
  if (!who) return json({error: "method"}, 405);
  if (who !== "any" && who !== role) return empty(401);
  const key = `${method} ${path}`;

  if (key === "PUT /api/briefing") {
    const b = await readBody(request, 100 * 1024);
    if (b.v !== 1 || !isB64(b.iv, 32) || !isB64(b.ct, BRIEFING_CT_MAX) || !isTs(b.ts)) return json({error: "bad"}, 400);
    await env.KV.put("briefing", JSON.stringify({v: 1, iv: b.iv, ct: b.ct, ts: b.ts, at: Date.now()}));
    if (b.notify === true) ctx.waitUntil(notifyAll(env, MSG.confirm));
    return json({ok: true});
  }

  if (key === "GET /api/briefing") {
    const b = await env.KV.get("briefing", "json");
    if (!b) return json({error: "none"}, 404);
    return json({v: b.v, iv: b.iv, ct: b.ct, ts: b.ts});
  }

  if (key === "POST /api/inbox") {
    const b = await readBody(request, ITEM_MAX);
    if (typeof b.id !== "string" || b.id.length < 1 || b.id.length > 64 || !isB64(b.iv, 32) ||
        !isB64(b.ct, ITEM_MAX) || !isTs(b.ts)) return json({error: "bad"}, 400);
    return postInbox(env, b);
  }

  if (key === "GET /api/inbox") {
    const after = url.searchParams.get("after");
    if (after !== null && after !== "" && !ID_RE.test(after)) return json({error: "bad"}, 400);
    return getInbox(env, after || null);
  }

  if (key === "POST /api/inbox/ack") return ackInbox(env, await readBody(request, 16 * 1024));

  if (key === "POST /api/push/subscribe") {
    const b = await readBody(request, 4096);
    const k = b.keys || {};
    let okUrl = false;
    try { okUrl = typeof b.endpoint === "string" && b.endpoint.length <= 1024 && new URL(b.endpoint).protocol === "https:"; } catch {}
    if (!okUrl || !isB64(k.p256dh, 128) || !isB64(k.auth, 64)) return json({error: "bad"}, 400);
    const sub = {endpoint: b.endpoint, keys: {p256dh: k.p256dh, auth: k.auth}};
    const subs = ((await env.KV.get("push:subs", "json")) || []).filter(s => s.endpoint !== sub.endpoint);
    await env.KV.put("push:subs", JSON.stringify([sub, ...subs].slice(0, 3)));
    return json({ok: true});
  }

  if (key === "PUT /api/push/when") {
    const b = await readBody(request, 1024);
    if (!isInt(b.hour, 0, 23) || !isInt(b.minute, 0, 59)) return json({error: "bad"}, 400);
    await env.KV.put("push:when", JSON.stringify({hour: b.hour, minute: b.minute}));
    return json({ok: true});
  }

  if (key === "POST /api/push/send") {
    const b = await readBody(request, 4096);
    if (!isB64(b.iv, 32) || !isB64(b.ct, NOTICE_CT_MAX)) return json({error: "bad"}, 400);
    const sent = await notifyAll(env, {kind: "mac", iv: b.iv, ct: b.ct});
    return json({ok: true, sent});
  }

  if (key === "PUT /api/push/plan") return putPlan(env, await readBody(request, PLAN_BODY_MAX));

  if (key === "PUT /api/review") return putReview(env, await readBody(request, 1024));

  if (key === "POST /api/pair") {
    const b = await readBody(request, 2048);
    if (!isB64(b.iv, 32) || !isB64(b.ct, 1024)) return json({error: "bad"}, 400);
    const code = b64url(crypto.getRandomValues(new Uint8Array(16)));
    await env.KV.put("pair:" + code, JSON.stringify({iv: b.iv, ct: b.ct}), {expirationTtl: PAIR_TTL});
    return json({code});
  }

  return json({error: "not found"}, 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", {status: 404});
    }

    const sameOrigin = request.headers.get("Origin") === url.origin;
    const cors = sameOrigin ? {"Access-Control-Allow-Origin": url.origin, "Vary": "Origin"} : {};
    if (request.method === "OPTIONS") {
      return empty(204, sameOrigin ? {
        ...cors,
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
        "Access-Control-Max-Age": "600"
      } : {});
    }
    let res;
    try {
      res = await api(request, env, ctx, url);
    } catch (e) {
      res = e instanceof HttpError
        ? json({error: e.status === 413 ? "too large" : "bad"}, e.status)
        : json({error: "server"}, 500);
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runMorning(env, controller.scheduledTime));
    ctx.waitUntil(runReview(env, controller.scheduledTime));
    ctx.waitUntil(runPlan(env, Math.max(controller.scheduledTime, Date.now())));
  }
};
