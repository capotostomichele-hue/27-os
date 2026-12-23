#!/usr/bin/env node
// Local server for the checks of the phone app: serves phone/web and answers like the Worker, with made-up data and a fixed test key.
// It listens on 127.0.0.1 only. The briefing is phone/web/dev/fake-briefing.json, where these placeholders become dates:
//   $TODAY, $TODAY+N, $TODAY-N, $TOMORROW, $MONTH (yyyy-mm), $PREVMONTH (name), $FIRST (weekday of the 1st, 0 = Monday)
// Paths starting with /__ are switches for the checks: network off, slow answers, Mac asleep, refused items, link over (401) or
// Worker without its secrets (503), everything sent so far confirmed by the Mac.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [webDirArg, portArg, briefingArg] = process.argv.slice(2);
const FLAGS = process.argv.slice(5);
const FAKE_NOW = (FLAGS.find((f) => f.startsWith('--fake-now=')) || '').slice(11);
const TEST = FLAGS.includes('--test');
const PHOTOS = FLAGS.includes('--photos'); // two exercises get a photo of one pixel, to check how photos are kept offline
if (!webDirArg || !portArg || !briefingArg) {
  console.error('uso: mock-server.js <webDir> <porta> <briefing.json> [--fake-now=…] [--test] [--photos]');
  process.exit(2);
}
const WEB = path.resolve(webDirArg);
const PORT = +portArg;

const PHONE_TOKEN = 'test-phone-token';
const SYNC_KEY = Buffer.alloc(32, 7);
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// public key for the push subscription, new at every start
const PUSH_KEY = (() => {
  const k = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ format: 'jwk' });
  return b64u(Buffer.concat([Buffer.from([4]), Buffer.from(k.x, 'base64url'), Buffer.from(k.y, 'base64url')]));
})();

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// what the Mac does with workouts and plans
const GYM = require('../web/gym.js');
let gymStore = null;
let macOn = true;
let refuse = 0;
// the workouts of the sample are written as days ago
function session(s) {
  const t = nowDate(), start = new Date(t.getFullYear(), t.getMonth(), t.getDate() - s.daysAgo, 8).getTime();
  return { id: 'g' + start.toString(36), rev: 1, day: ymd(new Date(start)), start, end: start + s.min * 60e3, plan: s.plan, ex: s.ex };
}
function gymStart(raw) {
  if (!gymStore) gymStore = GYM.normStore({ sessions: raw.gym.recent.map(session), cfg: { plans: raw.gym.plans, cat: raw.gym.cat } });
  return gymStore;
}
function gymApply(it) {
  const raw = JSON.parse(fs.readFileSync(briefingArg, 'utf8'));
  if (!raw.gym || !macOn || !it) return;
  if (it.t === 'gym') gymStore = GYM.applySession(gymStart(raw), it.s).store;
  if (it.t === 'gymcfg') gymStore = GYM.applyCfg(gymStart(raw), it.part, it.c).store;
}

// what the Mac does with a meal: a proposal to confirm
const mealKey = (m) => 'pasto:m' + m.it.at.toString(36) + '-1a2b';
let meals = [];
const MEAL_NAME = { colazione: 'Colazione', pranzo: 'Pranzo', cena: 'Cena', spuntini: 'Spuntini' };
function mealApply(it) {
  if (it && it.t === 'meal') meals.push({ it });
  if (it && it.t === 'decide') meals = meals.filter((m) => it.key !== mealKey(m));
}

const inbox = [];
const subs = [];
let offline = false;
let slowMs = 0;
let late = false;
let linkCode = 0;
let applied = 0; // time of the last item the Mac says it has

function ymd(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function nowDate() { return FAKE_NOW ? new Date(FAKE_NOW) : new Date(); }

function encrypt(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', SYNC_KEY, iv);
  const ct = Buffer.concat([c.update(Buffer.from(JSON.stringify(obj), 'utf8')), c.final(), c.getAuthTag()]);
  return { iv: b64u(iv), ct: b64u(ct) };
}
function decrypt(iv, ct) {
  const buf = unb64u(ct);
  const d = crypto.createDecipheriv('aes-256-gcm', SYNC_KEY, unb64u(iv));
  d.setAuthTag(buf.subarray(buf.length - 16));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(0, buf.length - 16)), d.final()]).toString('utf8'));
}

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
function briefing() {
  const raw = JSON.parse(fs.readFileSync(briefingArg, 'utf8'));
  const t = nowDate(), tm = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
  const map = { $TODAY: ymd(t), $TOMORROW: ymd(tm), $MONTH: ymd(t).slice(0, 7), $PREVMONTH: MESI[(t.getMonth() + 11) % 12] };
  const walk = (v) => {
    if (typeof v === 'string') {
      const m = /^\$TODAY([+-]\d+)$/.exec(v);
      if (m) return ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + +m[1]));
      return Object.prototype.hasOwnProperty.call(map, v) ? map[v] : v;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach((k) => { o[k] = walk(v[k]); }); return o; }
    return v;
  };
  const out = walk(raw);

  const mo = out.days && out.days[0] && out.days[0].training && out.days[0].training.month;
  if (mo && mo.first === '$FIRST') {
    // the workouts of the month: past ones as written, from today on only planned
    mo.first = (new Date(t.getFullYear(), t.getMonth(), 1).getDay() + 6) % 7;
    mo.days = mo.days.slice(0, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()).replace(/./g, (c, i) => (c !== 'r' && i + 1 >= t.getDate() ? 'o' : c));
    mo.sessions = mo.activeDays = mo.days.replace(/[^dp]/g, '').length;
    mo.planned = mo.days.replace(/r/g, '').length;
  }
  const gi = out.days && out.days[0] && out.days[0].vita && out.days[0].vita.giorno, wd = (t.getDay() + 6) % 7;
  if (gi) {
    gi.week = gi.week.map((w, i) => ({ d: w.d, n: new Date(t.getFullYear(), t.getMonth(), t.getDate() - wd + i).getDate(), kind: i <= wd ? 'day' : 'future',
      done: i < wd ? w.done : i === wd ? gi.done : 0, total: i === wd ? gi.total : w.total, today: i === wd }));
  }
  if (raw.gym) out.gym = GYM.briefBlock(gymStart(raw));
  if (applied) out.applied = applied;
  if (macOn && meals.length) {
    out.days[0].proposals = meals.map((m) => (/boh/.test(m.it.text) ? { key: mealKey(m), kind: 'pasto', mac: true, text: MEAL_NAME[m.it.meal] + ': «boh» da completare. Si completa dal Mac' }
      : { key: mealKey(m), kind: 'pasto', text: MEAL_NAME[m.it.meal] + ': Riso 100 g, Mela 150 g · 440 kcal. Lo aggiungo?' })).concat(out.days[0].proposals);
    out.applied = Math.max(...meals.map((m) => m.it.at));
  }

  out.generated = t.getTime() + (late ? 60e3 : -3600e3);
  return out;
}

function send(res, status, body, type) {
  res.writeHead(status, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function authed(req) { return req.headers.authorization === 'Bearer ' + PHONE_TOKEN; }
function readBody(req, cb) {
  const parts = [];
  let n = 0, over = false;
  req.on('data', (c) => { n += c.length; if (n > 65536) over = true; else parts.push(c); });
  req.on('end', () => cb(over, Buffer.concat(parts).toString('utf8')));
}

// The checks set the clock of the page (--fake-now) and add pwa-test.js (--test).
function injected() {
  let s = '';
  if (FAKE_NOW) {
    s += '<script>(function(){var R=Date,off=new R(' + JSON.stringify(FAKE_NOW) + ').getTime()-R.now();' +
      'function D(){var a=[].slice.call(arguments);return a.length?new (Function.prototype.bind.apply(R,[null].concat(a)))():new R(R.now()+off);}' +
      'D.prototype=R.prototype;D.now=function(){return R.now()+off;};D.UTC=R.UTC;D.parse=R.parse;window.Date=D;})();</script>';
  }
  if (TEST) {
    s += '<script>window.__errors=[];addEventListener("error",function(e){__errors.push(String(e.message||e))});' +
      'addEventListener("unhandledrejection",function(e){__errors.push("promise: "+String(e.reason&&e.reason.message||e.reason))});</script>' +
      '<script src="/__test.js" defer></script>';
  }
  return s;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;

  if (p === '/__offline') { offline = url.searchParams.get('on') === '1'; return send(res, 200, { offline }); }
  if (p === '/__inbox') return send(res, 200, inbox);
  if (p === '/__subs') return send(res, 200, subs);
  if (p === '/__slow') { slowMs = +url.searchParams.get('ms') || 0; return send(res, 200, { slowMs }); }
  if (p === '/__mac') { macOn = url.searchParams.get('on') === '1'; return send(res, 200, { macOn }); }
  if (p === '/__refuse') { refuse = +url.searchParams.get('code') || 0; return send(res, 200, { refuse }); }
  if (p === '/__gym') return send(res, 200, gymStore || {});
  if (p === '/__late') { late = url.searchParams.get('on') === '1'; return send(res, 200, { late }); }
  if (p === '/__link') { linkCode = +url.searchParams.get('code') || 0; return send(res, 200, { linkCode }); }
  if (p === '/__applied') { applied = inbox.reduce((m, x) => Math.max(m, x.item.at), 0); return send(res, 200, { applied }); }
  if (p === '/__test.js' && TEST) return send(res, 200, fs.readFileSync(path.join(__dirname, 'pwa-test.js')), TYPES['.js']);

  if (p.startsWith('/api/')) {
    if (offline) { req.socket.destroy(); return; }
    if (p === '/api/push/vapid' && req.method === 'GET') {
      return send(res, 200, { key: PUSH_KEY });
    }
    if (linkCode) return send(res, linkCode, { error: 'link' });
    if (!authed(req)) return send(res, 401, { error: 'unauthorized' });
    if (p === '/api/briefing' && req.method === 'GET') {
      return send(res, 200, Object.assign({ v: 1 }, encrypt(briefing()), { ts: Date.now() }));
    }
    if (p === '/api/inbox' && req.method === 'POST') {
      return readBody(req, (over, body) => {
        if (over) return send(res, 413, { error: 'too large' });
        try {
          const b = JSON.parse(body);
          if (typeof b.id !== 'string' || typeof b.iv !== 'string' || typeof b.ct !== 'string') throw new Error('shape');
          if (refuse) return send(res, refuse, { error: 'rifiutata' });
          const got = decrypt(b.iv, b.ct);
          inbox.push({ id: b.id, item: got });
          gymApply(got);
          mealApply(got);
          setTimeout(() => send(res, 200, { ok: true }), slowMs);
        } catch (e) { send(res, 400, { error: 'bad request' }); }
      });
    }
    if (p === '/api/push/subscribe' && req.method === 'POST') {
      return readBody(req, (over, body) => {
        try { subs.push(JSON.parse(body)); send(res, 200, { ok: true }); } catch (e) { send(res, 400, { error: 'bad request' }); }
      });
    }
    return send(res, 404, { error: 'not found' });
  }

  if (req.method !== 'GET') return send(res, 405, { error: 'method' });
  if (PHOTOS && p === '/gym-photos.js') return send(res, 200, 'window.GYM_PHOTOS = { c001: 1, c016: 1 };', TYPES['.js']);
  if (PHOTOS && /^\/ex\/c0(?:01|16)(?:-[01])?\.webp$/.test(p)) return send(res, 200, Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'), TYPES['.webp']);
  const rel = p === '/' ? '/index.html' : decodeURIComponent(p);
  const file = path.resolve(WEB, '.' + rel);
  if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'not found', 'text/plain');
  let body = fs.readFileSync(file);
  if (rel === '/index.html' && (FAKE_NOW || TEST)) body = body.toString('utf8').replace('<head>', '<head>' + injected());
  send(res, 200, body, TYPES[path.extname(file)] || 'application/octet-stream');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('READY http://127.0.0.1:' + PORT + '/#p=' + PHONE_TOKEN + '.' + b64u(SYNC_KEY));
});
