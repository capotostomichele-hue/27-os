// Cloudflare Worker that reads Strava for 27 OS on the Mac: it keeps the OAuth tokens in KV and answers with the activities
// of some days (/days) or with one run, kilometre by kilometre (/run). Every request needs the key in the X-App-Key header,
// except the two that the browser opens: /auth takes the key in the address, and /callback, where Strava sends the browser back,
// needs no key because the one-time state written by /auth protects it.

const STRAVA = "https://www.strava.com";
const CACHE_TTL = 48 * 3600;                // Strava API policy: no copy older than seven days, deletions followed within 48 hours
const SETTLED_MS = 6 * 3600 * 1000;         // an activity can still change just after the upload: no copy before six hours

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: {"Content-Type": "application/json", "Cache-Control": "no-store"}
});
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const page = (msg, status = 200) => new Response(
  `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>27 OS · Strava</title>` +
  `<body style="background:#0e1113;color:#e8ecef;font:17px -apple-system,system-ui,sans-serif;text-align:center;padding:3rem 1.5rem">${msg}</body></html>`,
  {status, headers: {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store"}});

// Comparison in constant time.
function safeEqual(a, b) {
  const ua = new TextEncoder().encode(a || ""), ub = new TextEncoder().encode(b || "");
  let diff = ua.length ^ ub.length;
  for (let i = 0; i < Math.max(ua.length, ub.length); i++) diff |= (ua[i] || 0) ^ (ub[i] || 0);
  return diff === 0 && ua.length > 0;
}

class StravaError extends Error { constructor(status) { super("strava " + status); this.status = status; } }

// null when Strava refuses the code or the refresh token; a temporary problem (429, 5xx) is an error, so the tokens are kept.
async function tokenRequest(env, params) {
  const res = await fetch(`${STRAVA}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, ...params})
  });
  if (res.status === 429 || res.status >= 500) throw new StravaError(res.status);
  return res.ok ? res.json() : null;
}
const saveTokens = (env, t) => env.KV.put("tokens", JSON.stringify({access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at}));

async function getAccessToken(env) {
  const tok = await env.KV.get("tokens", "json");
  if (!tok) return null;
  if (tok.expires_at - 300 > Date.now() / 1000) return tok.access_token;
  const fresh = await tokenRequest(env, {grant_type: "refresh_token", refresh_token: tok.refresh_token});
  if (!fresh?.access_token) { await env.KV.delete("tokens"); return null; }
  await saveTokens(env, {...tok, ...fresh});
  return fresh.access_token;
}

async function stravaGet(path, token) {
  const res = await fetch(`${STRAVA}/api/v3${path}`, {headers: {Authorization: `Bearer ${token}`}});
  if (!res.ok) throw new StravaError(res.status);
  return res.json();
}
const settled = d => Date.now() - Date.parse(d.start_date) > SETTLED_MS;
const keep = (env, key, value) => env.KV.put(key, JSON.stringify(value), {expirationTtl: CACHE_TTL});

// kcal of one activity: they are only in the detail, not in the list.
async function activityKcal(env, act, token) {
  const key = `act:${act.id}`;
  const cached = await env.KV.get(key, "json");
  if (cached) return cached.kcal;
  const d = await stravaGet(`/activities/${act.id}`, token);
  let kcal = null;
  if (d.calories > 0) kcal = d.calories;
  else if (d.kilojoules > 0) kcal = d.kilojoules; // cycling: the kJ of work are close to the kcal spent
  if (settled(d)) await keep(env, key, {kcal});
  return kcal;
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const run = async () => { while (i < items.length) { const n = i++; out[n] = await fn(items[n]); } };
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, run));
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAYS_MAX = 62;
const epoch = (ymd, addDays) => Math.floor(Date.parse(ymd + "T00:00:00Z") / 1000) + addDays * 86400;

async function days(url, env) {
  const from = url.searchParams.get("from"), to = url.searchParams.get("to");
  if (!DAY.test(from || "") || !DAY.test(to || "") || isNaN(Date.parse(from)) || isNaN(Date.parse(to)) || from > to) return json({error: "invalid_dates"}, 400);
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > DAYS_MAX) return json({error: "range_too_big"}, 400);
  const token = await getAccessToken(env);
  if (!token) return json({error: "not_connected"}, 409);

  // Strava filters by UTC time: ask for a day more on each side, then keep the local days.
  const acts = [];
  for (let p = 1; p <= 5; p++) {
    const batch = await stravaGet(`/athlete/activities?after=${epoch(from, -1)}&before=${epoch(to, 2)}&per_page=100&page=${p}`, token);
    acts.push(...batch.filter(a => { const d = a.start_date_local.slice(0, 10); return d >= from && d <= to; }));
    if (batch.length < 100) break;
  }
  const kcals = await pool(acts, 4, a => activityKcal(env, a, token).catch(e => { if (e.status === 429) throw e; return null; }));

  const map = {};
  acts.forEach((a, i) => {
    const date = a.start_date_local.slice(0, 10);
    const day = map[date] ||= {date, kcal: 0, activities: []};
    day.activities.push({
      id: a.id, name: a.name, type: a.sport_type || a.type, start: a.start_date_local,
      moving_time_min: Math.round((a.moving_time || 0) / 60),
      distance_km: Math.round((a.distance || 0) / 100) / 10,
      kcal: kcals[i] == null ? null : Math.round(kcals[i])
    });
    day.kcal += kcals[i] || 0;
  });
  return json({days: Object.values(map).map(d => ({...d, kcal: Math.round(d.kcal)})).sort((a, b) => a.date.localeCompare(b.date))});
}

// One run. Only the fields listed here are copied: never name, map, coordinates or device.
const RUN_TYPES = ["Run", "TrailRun", "VirtualRun"];
const RUN_ID = /^[1-9]\d{0,18}$/;
const numOr = x => typeof x === "number" && Number.isFinite(x) ? x : null;
const round = (x, dec) => numOr(x) == null ? null : Math.round(x * 10 ** dec) / 10 ** dec;
const km = (m, dec) => numOr(m) == null ? null : round(m / 1000, dec);
const heart = x => numOr(x) > 0 ? Math.round(x) : null;

function runDetail(d, id) {
  const local = typeof d.start_date_local === "string" ? d.start_date_local : null;
  return {
    id, date: local ? local.slice(0, 10) : null, start: local, type: d.sport_type || d.type,
    km: km(d.distance, 2), moving_s: round(d.moving_time, 0), elapsed_s: round(d.elapsed_time, 0),
    avg_hr: heart(d.average_heartrate), max_hr: heart(d.max_heartrate), elev_m: round(d.total_elevation_gain, 0),
    splits: (Array.isArray(d.splits_metric) ? d.splits_metric : []).map(s => ({
      km: km(s?.distance, 3), s: round(s?.moving_time, 0), hr: heart(s?.average_heartrate),
      elev: round(s?.elevation_difference, 1)
    }))
  };
}

async function run(url, env) {
  const id = url.searchParams.get("id") || "";
  if (!RUN_ID.test(id)) return json({error: "invalid_id"}, 400);
  const key = `run:${id}`;
  const cached = await env.KV.get(key, "json");
  if (cached) return json(cached);
  const token = await getAccessToken(env);
  if (!token) return json({error: "not_connected"}, 409);
  let d;
  try { d = await stravaGet(`/activities/${id}`, token); }
  catch (e) {
    if (e instanceof StravaError && e.status === 404) return json({error: "not_found"}, 404);
    throw e;
  }
  if (!RUN_TYPES.includes(d.sport_type || d.type)) return json({error: "not_a_run"}, 422);
  const out = runDetail(d, id);
  if (settled(d)) await keep(env, key, out);
  return json(out);
}

// Revokes the access on Strava and forgets everything kept here.
async function disconnect(env) {
  const token = await getAccessToken(env).catch(() => null);
  if (token) await fetch(`${STRAVA}/oauth/deauthorize`, {method: "POST", headers: {Authorization: `Bearer ${token}`}}).catch(() => {});
  await env.KV.delete("tokens");
  for (const prefix of ["act:", "run:"]) {
    let cursor;
    do {
      const list = await env.KV.list({prefix, cursor});
      await Promise.all(list.keys.map(k => env.KV.delete(k.name)));
      cursor = list.list_complete ? undefined : list.cursor;
    } while (cursor);
  }
  return json({ok: true});
}

async function auth(url, env) {
  if (!safeEqual(url.searchParams.get("key"), env.APP_KEY)) return page("Link non valido.", 403);
  const state = crypto.randomUUID();
  await env.KV.put(`oauth_state:${state}`, "1", {expirationTtl: 600});
  const q = new URLSearchParams({
    client_id: env.STRAVA_CLIENT_ID, response_type: "code", redirect_uri: `${url.origin}/callback`,
    approval_prompt: "auto", scope: "read,activity:read_all", state
  });
  return Response.redirect(`${STRAVA}/oauth/authorize?${q}`, 302);
}

async function callback(url, env) {
  const p = url.searchParams;
  if (p.get("error")) return page(`Collegamento annullato (${esc(p.get("error"))}).`, 400);
  const state = p.get("state") || "";
  if (!(await env.KV.get(`oauth_state:${state}`))) return page("Sessione scaduta: riparti dall'app.", 400);
  await env.KV.delete(`oauth_state:${state}`);
  if (!(p.get("scope") || "").includes("activity:read_all"))
    return page("Serve il permesso di lettura di <b>tutte le attività</b>. Riprova e lascia la casella spuntata.", 400);
  const t = await tokenRequest(env, {code: p.get("code") || "", grant_type: "authorization_code"}).catch(() => null);
  if (!t?.access_token) return page("Scambio del codice non riuscito. Riprova.", 502);
  await saveTokens(env, t);
  return page("Strava collegato.<br><br>Puoi chiudere questa pagina e tornare all'app.");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname, method = request.method;
    try {
      if (path === "/auth" && method === "GET") return await auth(url, env);
      if (path === "/callback" && method === "GET") return await callback(url, env);

      if (!["/status", "/days", "/run", "/disconnect"].includes(path)) return new Response("Not found", {status: 404});
      if (!safeEqual(request.headers.get("X-App-Key"), env.APP_KEY)) return json({error: "unauthorized"}, 401);

      if (path === "/status" && method === "GET") return json({connected: !!(await env.KV.get("tokens"))});
      if (path === "/days" && method === "GET") return await days(url, env);
      if (path === "/run" && method === "GET") return await run(url, env);
      if (path === "/disconnect" && method === "POST") return await disconnect(env);
      return json({error: "method_not_allowed"}, 405);
    } catch (e) {
      if (e instanceof StravaError) {
        if (e.status === 429) return json({error: "rate_limited"}, 429);
        if (e.status === 401) { await env.KV.delete("tokens"); return json({error: "not_connected"}, 409); }
        return json({error: "strava_error", status: e.status}, 502);
      }
      console.error("server_error", e?.message);
      return json({error: "server_error"}, 500);
    }
  }
};
