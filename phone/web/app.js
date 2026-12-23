/*
 * 27 OS on the phone: the page, the link with the Mac, the encrypted briefing and the offline queue.
 * Plain JavaScript, no framework and no build step. The fields of the briefing and of the queue are listed in phone/README.md.
 *
 * Link: the QR code of the Mac opens /#p=<token>.<key>. The part after # never reaches a server; token and key are kept in
 * IndexedDB (the key as a CryptoKey that cannot be exported, where the browser can store one) and removed from the address at
 * once. On the iPhone an app added to the Home Screen does not share its storage with Safari, so there #p becomes #c=<code>.<K>:
 * a one-time code, valid for a day, that the installed app exchanges for token and key. The Worker only sees them encrypted
 * with K. When the Worker answers 401 the link is over: see unlink.
 */
(function () {
  'use strict';

  var REFRESH_MS = 5 * 60 * 1000;

  // Colours of the kinds: the tints defined in :root of styles.css.
  var KIND_COLOR = { studio: '--t-studio', allenamento: '--t-allen', pasto: '--t-pasto', faccenda: '--t-routine', routine: '--t-routine' };
  var OTHER_COLOR = '--ink';
  var GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  var MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre',
    'novembre', 'dicembre'];
  var MAX_ROWS = 5;

  var S = {
    pair: null,          // {token, key}
    brief: null,         // the briefing, decrypted
    generated: 0,
    fromCache: false,
    offline: false,
    error: null,         // 'unpaired' | 'empty' | 'key' (the server answers, the key does not open it) | 'bad'
    lastOk: 0,
    queue: [],           // [{id, at, status: 'pending' | 'sent' | 'refused', item}]
    view: 0,             // 0 today, 1 tomorrow
    mealDraft: '',
    mealPick: null,
    later: false,        // a redraw is waiting for the end of the typing or of the entrance
    animEnd: 0,
    habDraft: {},
    open: {},
    installLater: false,
    pushBusy: false,
    focus: null,         // running timer: {start, pausedAt, pausedMs, subject}
    fcSubject: null,
    push: 'unknown',
    dock: 'oggi',
    back: 'oggi',        // where the settings were opened from
    scroll: {},
    write: false,        // the text field is open in place of the tabs
    ans: [],             // answers still to read, the first one is on screen
    ready: false
  };

  var $ = function (id) { return document.getElementById(id); };

  var kindCache = {};
  function kindColor(kind) {
    var name = KIND_COLOR[kind] || OTHER_COLOR;
    if (!kindCache[name]) {
      var v = '';
      try { v = String(getComputedStyle(document.documentElement).getPropertyValue(name) || '').trim(); } catch (e) { v = ''; }
      if (!v) return 'var(' + name + ')';
      kindCache[name] = v;
    }
    return kindCache[name];
  }

  // The stops of the sky come from :root, so the contrast checked in styles.css is the one on screen.
  var skyStops = null;
  function skyStopsRead() {
    var cs = getComputedStyle(document.documentElement), out = {}, ok = true;
    ['notte', 'alba', 'giorno', 'tramonto'].forEach(function (f) {
      out[f] = [1, 2, 3].map(function (n) {
        var v = String(cs.getPropertyValue('--sky-' + f + '-' + n) || '').trim();
        if (!/^#[0-9a-f]{6}$/i.test(v)) ok = false;
        return v;
      });
    });
    return ok ? out : null;
  }

  // Writes only the --sky-* variables: the page is not drawn again.
  function skyPaint() {
    if (typeof SKY === 'undefined') return;
    try {
      if (skyStops === null) skyStops = skyStopsRead() || false;
      var s = SKY.at(Date.now(), skyStops || undefined), html = document.documentElement;
      html.style.setProperty('--sky-top', s.top);
      html.style.setProperty('--sky-mid', s.mid);
      html.style.setProperty('--sky-bot', s.bot);
      html.setAttribute('data-sky', s.phase);
    } catch (e) { /* the default sky of the style sheet stays */ }
  }

  var glassMq = window.matchMedia ? window.matchMedia('(prefers-reduced-transparency: reduce)') : null;
  function glassPref() { try { return localStorage.getItem('ab:vetro') === 'opaco' ? 'opaco' : 'pieno'; } catch (e) { return 'pieno'; } }
  function glassApply() {
    document.documentElement.classList.toggle('opaco', glassPref() === 'opaco' || !!(glassMq && glassMq.matches));
  }
  if (glassMq) {
    if (glassMq.addEventListener) glassMq.addEventListener('change', glassApply);
    else if (glassMq.addListener) glassMq.addListener(glassApply);
  }
  glassApply();
  skyPaint();

  function animPref() { try { return localStorage.getItem('ab:animazioni') !== 'no'; } catch (e) { return true; } }

  function b64uToBytes(s) {
    s = String(s || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64u(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // IndexedDB: 'kv' (settings, link, last briefing) and 'queue' (things still to send).
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      var req = indexedDB.open('os27', 1);
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('queue')) d.createObjectStore('queue', { keyPath: 'id' });
      };
      req.onsuccess = function () {
        // iOS can close the connection while the app is in the background: the next read opens it again
        req.result.onclose = function () { dbp = null; };
        resolve(req.result);
      };
      req.onerror = function () { dbp = null; reject(req.error); };
    });
    return dbp;
  }
  function tx(store, mode, fn, again) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var t;
        try { t = d.transaction(store, mode); } catch (e) {
          dbp = null;
          if (again) reject(e); else resolve(tx(store, mode, fn, true));
          return;
        }
        var req = fn(t.objectStore(store));
        t.oncomplete = function () { resolve(req ? req.result : undefined); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error); };
      });
    });
  }
  var kvGet = function (k) { return tx('kv', 'readonly', function (s) { return s.get(k); }); };
  var kvSet = function (k, v) { return tx('kv', 'readwrite', function (s) { return s.put(v, k); }); };
  // several keys in one transaction
  var kvPut = function (o) { return tx('kv', 'readwrite', function (s) { var r; Object.keys(o).forEach(function (k) { r = s.put(o[k], k); }); return r; }); };
  var kvDel = function (keys) { return tx('kv', 'readwrite', function (s) { keys.forEach(function (k) { s.delete(k); }); }); };
  var qAll = function () { return tx('queue', 'readonly', function (s) { return s.getAll(); }); };
  var qPut = function (r) { return tx('queue', 'readwrite', function (s) { return s.put(r); }); };
  var qDel = function (id) { return tx('queue', 'readwrite', function (s) { return s.delete(id); }); };

  // AES-GCM, 256 bit key, random 12 byte iv, the tag at the end of the ciphertext.
  function importKey(raw) {
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }
  function decryptEnv(key, env) {
    var iv = b64uToBytes(env.iv), ct = b64uToBytes(env.ct);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct).then(function (pt) {
      return JSON.parse(new TextDecoder().decode(pt));
    });
  }
  function encryptObj(key, obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj)))
      .then(function (ct) { return { iv: bytesToB64u(iv), ct: bytesToB64u(ct) }; });
  }

  function isIOS() {
    return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function standalone() {
    return navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  }
  function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && (standalone() || !isIOS());
  }

  function readFragment() {
    var m = /(?:^#|&)p=([^&]+)/.exec(location.hash || '');
    if (!m) return null;
    var v = decodeURIComponent(m[1]), i = v.lastIndexOf('.');
    if (i < 1) return null;
    var raw;
    try { raw = b64uToBytes(v.slice(i + 1)); } catch (e) { return null; }
    return raw.length === 32 ? { token: v.slice(0, i), raw: raw } : null;
  }
  function readCode() {
    var m = /(?:^#|&)c=([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]+)/.exec(location.hash || '');
    if (!m) return null;
    var k;
    try { k = b64uToBytes(m[2]); } catch (e) { return null; }
    return k.length === 16 ? { code: m[1], k: k } : null;
  }
  function setHash(h) { history.replaceState(null, '', location.pathname + location.search + (h || '')); }
  function stripFragment() { if (location.hash) setHash(''); }

  function makeCode(token, raw) {
    var k = crypto.getRandomValues(new Uint8Array(16));
    return crypto.subtle.importKey('raw', k, { name: 'AES-GCM' }, false, ['encrypt']).then(function (wrap) {
      return encryptObj(wrap, { token: token, raw: bytesToB64u(raw) });
    }).then(function (enc) {
      return fetch('/api/pair', { method: 'POST', cache: 'no-store', body: JSON.stringify(enc),
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' } });
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      return j && typeof j.code === 'string' ? '#c=' + j.code + '.' + bytesToB64u(k) : null;
    }).catch(function () { return null; });
  }
  function claimCode(c) {
    return fetch('/api/pair/claim', { method: 'POST', cache: 'no-store', body: JSON.stringify({ code: c.code }),
      headers: { 'Content-Type': 'application/json' } }).then(function (r) {
      if (!r.ok) return null;
      return r.json().then(function (env) {
        return crypto.subtle.importKey('raw', c.k, { name: 'AES-GCM' }, false, ['decrypt']).then(function (wrap) {
          return decryptEnv(wrap, env);
        }).then(function (o) {
          var raw = o && typeof o.raw === 'string' ? b64uToBytes(o.raw) : null;
          return o && typeof o.token === 'string' && o.token && raw && raw.length === 32 ? { token: o.token, raw: raw } : null;
        });
      });
    }).catch(function () { return null; });
  }
  function savePair(token, raw) {
    return Promise.all([importKey(raw), kvGet('pair').catch(function () { return null; })]).then(function (r) {
      var rec = { token: token, key: r[0] }, same = !!r[1] && r[1].token === token;
      // if this browser cannot store a CryptoKey, keep the bytes
      return kvSet('pair', rec).catch(function () {
        return kvSet('pair', { token: token, raw: raw });
      }).then(function () { newLink = !same; return same ? null : dropLinked([]); }).then(function () { return rec; });
    });
  }
  var newLink = false; // the page has just been opened with another link (start)
  // What belongs to one link: the saved day (sw.js has a copy too), which opens only with its key, and the note that the Worker
  // has the push address of this phone.
  function dropLinked(more) {
    return Promise.all([kvDel(['env', 'pushSync'].concat(more)), window.caches ? caches.delete('os27-data') : null]).catch(function () {});
  }
  // Does the Worker know this token? null without an answer. This address only takes POST: a token it knows gets a 405.
  function known(token) {
    return fetch('/api/pair', { headers: { 'Authorization': 'Bearer ' + token }, cache: 'no-store' }).then(function (r) {
      return r.status === 401 ? false : r.status === 429 || r.status >= 500 ? null : true;
    }, function () { return null; });
  }
  // Anybody can send a link with #p=. It takes the place of the stored one only if the Worker knows it, or if the stored one is over.
  function keepOld(token) {
    return storedPair().then(function (old) {
      if (!old || old.token === token) return null;
      return Promise.all([known(token), known(old.token)]).then(function (k) { return k[0] === true || k[1] === false ? null : old; });
    }).catch(function () { return null; });
  }
  function linkWith(frag) {
    return savePair(frag.token, frag.raw).then(function (rec) {
      if (!(isIOS() && !standalone())) { stripFragment(); return rec; }
      return makeCode(frag.token, frag.raw).then(function (h) { if (h) setHash(h); return rec; });
    });
  }
  function loadPair() {
    var frag = readFragment();
    if (frag) {
      return keepOld(frag.token).then(function (old) { return old || linkWith(frag); });
    }
    var code = readCode();
    // in Safari the code stays in the address for the app of the Home Screen: using it here would burn it
    if (code && !(isIOS() && !standalone())) {
      return claimCode(code).then(function (p) {
        stripFragment();
        return p ? savePair(p.token, p.raw) : storedPair();
      });
    }
    return storedPair();
  }
  function storedPair() {
    return kvGet('pair').then(function (p) {
      if (!p || !p.token) return null;
      if (p.key) return p;
      if (p.raw) return importKey(p.raw).then(function (key) { return { token: p.token, key: key }; });
      return null;
    });
  }

  function api(path, opts) {
    opts = opts || {};
    var h = { 'Authorization': 'Bearer ' + S.pair.token };
    if (opts.body) h['Content-Type'] = 'application/json';
    return fetch(path, { method: opts.method || 'GET', headers: h, body: opts.body, cache: 'no-store' });
  }
  function toMs(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    var t = Date.parse(v);
    return isFinite(t) ? t : 0;
  }
  function useEnvelope(env) {
    if (!S.pair || !env || typeof env.iv !== 'string' || typeof env.ct !== 'string') return Promise.reject(new Error('busta'));
    return decryptEnv(S.pair.key, env).then(function (b) {
      if (!b || !Array.isArray(b.days)) throw new Error('briefing');
      S.brief = b;
      S.generated = toMs(b.generated) || toMs(env.ts);
      S.error = null;
      if (b.asks) askBack(b.asks);
      return pruneQueue().then(function () { return GY && GY.onBlock(b.gym); });
    });
  }
  var refreshing = null;
  function refresh() {
    if (!S.pair) return Promise.resolve();
    if (refreshing) return refreshing;
    refreshing = api('/api/briefing').then(function (r) {
      if (r.status === 401) return unlink();
      if (r.status === 404) { S.error = S.brief ? null : 'empty'; return null; }
      if (!r.ok) throw new Error('http ' + r.status);
      var cached = r.headers.get('X-OS27-Cache') === '1';
      return r.json().then(function (env) {
        return useEnvelope(env).then(function () {
          S.fromCache = cached;
          S.offline = cached;
          if (!cached) S.lastOk = Date.now();
          return kvSet('env', env);
        }, function () {
          S.offline = false; S.error = 'key';
          setTimeout(function () { if (S.error === 'key') refresh(); }, 20000);
        });
      });
    }).catch(function () {
      S.offline = true;
      if (S.brief) return null;
      // no service worker yet: the last briefing saved in IndexedDB
      return kvGet('env').then(function (env) {
        if (env) return useEnvelope(env).then(function () { S.fromCache = true; });
        return null;
      }).catch(function () { S.error = 'bad'; });
    }).then(function () { refreshing = null; render(true); });
    return refreshing;
  }

  // "sent" only means that the Worker has it, and after a change of link nobody can open that copy any more. So what no day of the
  // Mac has confirmed starts again, with a new id because the Worker remembers the old one. The Mac knows an item by its time: if it
  // already has it, nothing is counted twice. Workouts have their own rules (gymSync), an old question is not worth asking again.
  function sendAgain() {
    var old = S.queue.filter(function (r) { return r.status !== 'pending' && !isGym(r) && !!r.item && r.item.t !== 'ask'; });
    var recs = old.map(function (r) { return { id: newId(), at: r.at, status: 'pending', item: r.item }; });
    S.queue = S.queue.filter(function (r) { return old.indexOf(r) < 0; }).concat(recs);
    return Promise.all(recs.map(qPut)).then(function () { return Promise.all(old.map(function (r) { return qDel(r.id); })); }).catch(function () {});
  }

  // 401: the Worker no longer knows this link (setup.sh --reset), and the phone may be in other hands. What the page keeps of its
  // owner goes away. Only what the Mac has not confirmed stays, because this may be its only copy: renderUnpaired shows it.
  var unlinkTimer = 0;
  function unlink() {
    if (!S.pair) return Promise.resolve();
    S.error = 'unpaired';
    if (!S.brief) {
      // this link has never worked yet: a new token takes a moment to reach all the servers of Cloudflare
      clearTimeout(unlinkTimer);
      unlinkTimer = setTimeout(function () { if (S.error === 'unpaired') refresh(); }, 20000);
      return Promise.resolve();
    }
    S.pair = S.brief = S.focus = null; S.generated = 0; S.ans = [];
    var again = sendAgain(), gone = S.queue.filter(function (r) { return r.status !== 'pending'; });
    S.queue = S.queue.filter(function (r) { return r.status === 'pending'; });
    render();
    if (pushSupported()) {
      navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) { return s && s.unsubscribe(); }).catch(function () {});
    }
    return Promise.all([again, dropLinked(['pair', 'focus']), GY ? GY.forget() : null].concat(gone.map(function (r) { return qDel(r.id); }))).catch(function () {});
  }

  function newId() {
    var r = crypto.getRandomValues(new Uint8Array(6));
    return Date.now().toString(36) + '-' + bytesToB64u(r);
  }
  function enqueue(item) {
    item.at = Date.now();
    var rec = { id: newId(), at: item.at, status: 'pending', item: item };
    S.queue.push(rec);
    render();
    return qPut(rec).then(flush).then(function () { return rec; });
  }
  var flushing = null, flushAgain = false;
  function flush() {
    if (!S.pair) return Promise.resolve();
    // something added while sending: one more round at the end
    if (flushing) { flushAgain = true; return flushing; }
    var list = S.queue.filter(function (r) { return r.status === 'pending'; })
      .sort(function (a, b) { return a.at - b.at; });
    var drops = 0;
    flushing = list.reduce(function (p, rec) {
      return p.then(function (stop) {
        if (stop || !S.pair) return true;
        if (S.queue.indexOf(rec) < 0) return false;
        return encryptObj(S.pair.key, rec.item).then(function (enc) {
          return api('/api/inbox', { method: 'POST', body: JSON.stringify({ id: rec.id, iv: enc.iv, ct: enc.ct, ts: rec.at }) });
        }).then(function (r) {
          if (r.ok) {
            rec.status = 'sent'; rec.sentAt = Date.now(); S.offline = false;
            if (S.queue.indexOf(rec) < 0) return false;
            return qPut(rec).then(function () { return false; });
          }
          if ((r.status === 400 || r.status === 413) && isGym(rec)) { // a workout is never thrown away: gymSync tries again
            rec.status = 'refused'; rec.sentAt = Date.now();
            gymSync();
            return S.queue.indexOf(rec) < 0 ? false : qPut(rec).then(function () { return false; });
          }
          if (r.status === 400 || r.status === 413) { // it will never go through
            drops++;
            S.queue = S.queue.filter(function (x) { return x !== rec; });
            return qDel(rec.id).then(function () { return false; });
          }
          return r.status === 401 ? unlink().then(function () { return true; }) : true;
        }, function () { S.offline = true; return true; });
      });
    }, Promise.resolve(false)).then(function (stopped) {
      flushing = null;
      if (drops) toast(drops === 1 ? 'Una cosa non è partita' : drops + ' cose non sono partite');
      var again = flushAgain;
      flushAgain = false;
      if (again && !stopped) return flush();
      render(true);
    });
    return flushing;
  }

  var DAY_MS = 24 * 3600 * 1000;
  // Something sent stays on screen until the briefing shows that the Mac has applied it.
  function itemApplied(rec, b) {
    if (isGym(rec)) return false; // gymSync decides
    if (rec.item && rec.item.t === 'ask') return arr(b && b.asks).some(function (x) { return x.at === rec.at; }) || Date.now() - rec.at > DAY_MS;
    if (rec.status !== 'sent' || !b) return false;
    if (typeof b.applied === 'number' && rec.at <= b.applied) return true;
    var it = rec.item || {}, days = arr(b.days), found = false, match = false;
    if (it.t === 'vote' || (it.t === 'decide' && /^(?:plan-|fact-|schema:)/.test(it.key))) return !stillAsked(it, b) || toMs(b.generated) - (rec.sentAt || rec.at) > DAY_MS;
    if (it.t === 'tick') {
      days.forEach(function (d) {
        arr(d.todo).forEach(function (t) { if (t.id === it.id) { found = true; if (!!t.done === !!it.done) match = true; } });
      });
      if (match) return true;
    } else if (it.t === 'move') {
      days.forEach(function (d) {
        if (d.date === it.date) arr(d.todo).forEach(function (t) { if (t.id === it.id && !(+t.late > 0)) match = true; });
      });
      if (match) return true;
    } else if (it.t === 'decide' || it.t === 'person') {
      days.forEach(function (d) {
        if (it.t === 'decide') arr(d.proposals).forEach(function (p) { if (p.key === it.key) found = true; });
        else arr(d.people).forEach(function (p) { if (p.name === it.name) found = true; });
      });
      if (!found) return true;
    } else if (it.t === 'meal') {
      // the key of the proposal starts with the time the meal was written
      days.forEach(function (d) { arr(d.proposals).forEach(function (p) { if (String(p.key).indexOf('pasto:m' + Math.floor(it.at).toString(36) + '-') === 0) match = true; }); });
      return match || Date.now() - (rec.sentAt || rec.at) > 7 * DAY_MS;
    }
    // after a day, let it go
    return Date.now() - (rec.sentAt || rec.at) > DAY_MS;
  }

  // The briefing still shows the question that was already answered here.
  function stillAsked(it, b) {
    var r = b.brain && typeof b.brain === 'object' ? b.brain : {}, c = r.card || {};
    function has(l, k) { return arr(l).some(function (x) { return x[k] === it.key; }); }
    if (it.v === 'togli') return has(r.facts, 'id');
    if (it.v === 'rimetti') return has(r.off, 'id');
    if (/^schema:/.test(it.key)) return has(b.schemi && b.schemi.rows, 'key');
    if (c.key !== it.key) return false;
    return it.t === 'decide' ? c.state === 'ask' : it.v !== 'annulla' || c.state === 'on' || c.state === 'ask';
  }
  function pruneQueue() {
    var gone = S.queue.filter(function (r) { return itemApplied(r, S.brief); });
    if (!gone.length) return Promise.resolve();
    S.queue = S.queue.filter(function (r) { return gone.indexOf(r) < 0; });
    return Promise.all(gone.map(function (r) { return qDel(r.id); }));
  }

  function isGym(rec) { var it = rec.item; return !!it && (it.t === 'gym' || it.t === 'gymcfg'); }
  // The queue mirrors the workouts and the plans the Mac does not have yet.
  function gymSync() {
    if (!GY || !S.pair) return Promise.resolve();
    var p = GY.sync(S.queue, S.generated);
    if (!p.add.length && !p.drop.length) return Promise.resolve();
    var recs = p.add.map(function (a) { return { id: newId(), at: a.item.at, status: 'pending', item: a.item, n: a.n }; });
    S.queue = S.queue.filter(function (r) { return p.drop.indexOf(r) < 0; }).concat(recs);
    return Promise.all(p.drop.map(function (r) { return qDel(r.id); }).concat(recs.map(qPut))).catch(function () {})
      .then(function () { return recs.length ? flush() : null; });
  }

  // The queue seen on top of the briefing: what was done here shows at once.
  function overlay() {
    var o = { ticks: {}, people: {}, decided: {}, captures: [], study: [], moves: {}, habits: {}, meals: [], answers: {}, votes: {} };
    S.queue.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (r) {
      var it = r.item || {}, pend = r.status === 'pending';
      if (it.t === 'tick') o.ticks[it.id] = { done: !!it.done, pending: pend };
      else if (it.t === 'person') o.people[it.name] = true;
      else if (it.t === 'decide') { o.decided[it.key] = true; o.answers[it.key] = !!it.yes; }
      else if (it.t === 'vote') o.votes[it.key] = it.v;
      else if (it.t === 'ask') o.captures.push({ text: it.text, pending: pend, ask: true });
      else if (it.t === 'capture') o.captures.push({ text: it.text, pending: pend });
      else if (it.t === 'study') o.study.push({ h: quarterH(it.ms), subject: it.subject || '', pending: pend });
      else if (it.t === 'meal') o.meals.push({ text: it.text, meal: it.meal, date: it.date, pending: pend });
      else if (it.t === 'habit') o.habits[it.id + '|' + it.date] = { v: it.v, pending: pend };
      else if (it.t === 'move') o.moves[it.id] = { date: it.date, pending: pend };
    });
    return o;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function hm(s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(s || '');
    return m ? +m[1] * 60 + +m[2] : null;
  }
  function clock(ms) { var d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function num(x) {
    var r = Math.round(x * 10) / 10;
    return String(r).replace('.', ',');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function arr(x) { return Array.isArray(x) ? x.filter(function (v) { return v && typeof v === 'object'; }) : []; }

  var I = {
    circle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/></svg>',
    checked: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.2 12.3l2.6 2.6 5-5.4"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></svg>',
    sent: '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>',
    weight: '<svg viewBox="0 0 24 24"><path d="M4 12h16M6.5 8v8M17.5 8v8M3.5 10v4M20.5 10v4"/></svg>',
    food: '<svg viewBox="0 0 24 24"><path d="M7 3.5v7.5M4.5 3.5V8a2.5 2.5 0 005 0V3.5M7 11v9.5M16.5 20.5V3.5c-2 1.2-3 3.6-3 6.5v3.5h3"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M5 5.5h14M5 10.5h14M5 15.5h9"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6.5 16.5V11a5.5 5.5 0 0111 0v5.5l1.5 1.5H5l1.5-1.5zM10 20.5h4"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M12 14.5V3.5M8 7.5l4-4 4 4M8.5 10.5H6.5v10h11v-10h-2"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="15" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M4.5 11L12 4.5l7.5 6.5M6.5 9.5v10h11v-10"/></svg>',
    event: '<svg viewBox="0 0 24 24"><rect x="4.5" y="5.5" width="15" height="14" rx="2.5"/><path d="M4.5 10h15M9 3.5v4M15 3.5v4"/></svg>',
    pulse: '<svg viewBox="0 0 24 24"><path d="M3.5 12.5h4l2-5 4 10 2.2-5h4.8"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M19 14.5A7.5 7.5 0 019.5 5a7.5 7.5 0 109.5 9.5z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M8.5 5.5v13M15.5 5.5v13"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="2"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 19.5s-7.5-4.6-7.5-9.8A4 4 0 0112 7.4a4 4 0 017.5 2.3c0 5.2-7.5 9.8-7.5 9.8z"/></svg>'
  };

  // Icons of icon-data.js; without that file the page is still readable.
  function pic(key) {
    var d = typeof ICON_DATA !== 'undefined' && ICON_DATA[key];
    return d ? '<svg class="gi gi-' + key + '" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false">' + d + '</svg>' : '';
  }
  var SEC_ICON = { sto: 'sonno', 'oggi-fare': 'fare', vedere: 'persone', obiettivi: 'obiettivi', scade: 'scadenze', todo: 'fare', capt: 'nota', agenda: 'calendario', focus: 'cronometro', study: 'studio',
    train: 'palestra', body: 'hp', food: 'nutrizione', people: 'persone', prop: 'campanella', giorno: 'giornata-piena', exams: 'esami', ricordi: 'personaggio', schemi: 'hp', left: 'iphone' };
  var KIND_ICON = { studio: 'studio', esame: 'esami', allenamento: 'palestra', pasto: 'nutrizione', documento: 'documento', viaggio: 'viaggio' };

  function sleepRing(rows) {
    var m = /^Sonno (\d{1,3})\b/.exec(rows && rows[0] && rows[0].text || ''), c = 2 * Math.PI * 34, v = m ? Math.min(100, +m[1]) : 0;
    return !v ? '' : '<span class="sl-ring" role="img" aria-label="Sonno ' + v + ' su 100"><svg viewBox="0 0 76 76" aria-hidden="true"><circle class="sl-bg" cx="38" cy="38" r="34"/><circle class="sl-fg" cx="38" cy="38" r="34" stroke-dasharray="' +
      (c * v / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 38 38)"/></svg><b>' + v + '</b></span>';
  }
  function pendMark(p) {
    return p ? '<span class="pend" title="in attesa" aria-label="in attesa">' + I.clock + '</span>' : '';
  }

  function todayIndex() {
    var b = S.brief, t = ymd(new Date());
    if (!b) return -1;
    for (var i = 0; i < b.days.length; i++) if (b.days[i] && b.days[i].date === t) return i;
    return -1;
  }
  function shownDay() {
    var b = S.brief;
    if (!b || !b.days.length) return { day: null, isToday: false };
    var ti = todayIndex();
    if (ti < 0) return { day: b.days[0], isToday: false, stale: true };
    var i = Math.min(ti + S.view, b.days.length - 1);
    return { day: b.days[i], isToday: i === ti };
  }

  function hasCards(shown) { return shown.isToday && !!shown.day.vita && typeof shown.day.vita === 'object'; }
  function hasTomorrow() { var ti = todayIndex(); return ti >= 0 && S.brief.days.length > ti + 1; }

  function renderDate(day) {
    var d = parseYmd(day && day.date) || new Date();
    $('date').innerHTML = esc(GIORNI[d.getDay()]) + ' <span class="num">' + d.getDate() + '</span> ' + esc(MESI[d.getMonth()]);
  }

  function renderStatus(shown) {
    var parts = [], pend = S.queue.filter(function (r) { return r.status === 'pending'; }).length;
    var where = shown.day && shown.day.where;
    if (where && where.text && where.atHome === false) parts.push(esc(where.text));
    if (S.offline) parts.push('<span class="off">senza rete</span>');
    if (S.generated) parts.push((shown.stale ? 'briefing del ' + shortDate(S.brief.days[0].date) + ', ' : 'aggiornato alle ') + clock(S.generated));
    if (pend) parts.push(pend + ' in attesa');
    $('status').innerHTML = parts.join(', ');
  }
  function shortDate(s) { var d = parseYmd(s); return d ? d.getDate() + ' ' + MESI[d.getMonth()] : ''; }

  function renderLine(day, isToday) {
    var blocks = arr(day.timeline).map(function (b) {
      var a = hm(b.time), e = hm(b.endTime);
      if (a == null) return null;
      if (e == null || e <= a) e = a + 15;
      return { a: a, e: Math.min(e, 1440), kind: b.kind, title: b.title };
    }).filter(Boolean).sort(function (x, y) { return x.a - y.a; });
    if (!blocks.length) return '';
    var now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    var lo = Math.min(6 * 60, Math.floor(blocks[0].a / 60) * 60);
    var hi = Math.max(22 * 60, Math.ceil(Math.max.apply(null, blocks.map(function (b) { return b.e; })) / 60) * 60);
    var span = hi - lo, pct = function (m) { return ((m - lo) / span * 100).toFixed(2) + '%'; };
    var cur = null, next = null;
    if (isToday) {
      blocks.forEach(function (b) { if (b.a <= nowM && nowM < b.e && (!cur || b.a >= cur.a)) cur = b; });
      // the next one is not a block with the same title inside the current one
      blocks.forEach(function (b) {
        if (cur && b.e <= cur.e && String(b.title).toLowerCase() === String(cur.title).toLowerCase()) return;
        if (b.a > nowM && !next) next = b;
      });
    }
    var open = !!S.lineOpen;
    var h = '<section class="line' + (open ? ' open' : '') + '" aria-label="Linea del giorno"><button class="track-btn" data-action="line" aria-expanded="' + open +
      '" aria-label="' + (open ? 'Chiudi il programma' : 'Apri il programma del giorno') + '"><div class="track">';
    blocks.forEach(function (b) {
      var cls = 'seg' + (isToday && b.e <= nowM ? ' past' : '') + (b === cur ? ' cur' : '');
      h += '<i class="' + cls + '" style="left:' + pct(b.a) + ';width:calc(' + ((b.e - b.a) / span * 100).toFixed(2) +
        '% - 2px);background:' + kindColor(b.kind) + '" title="' + esc(b.title) + '"></i>';
    });
    if (isToday && nowM >= lo && nowM <= hi) h += '<i class="needle" style="left:' + pct(nowM) + '" aria-hidden="true"></i>';
    h += '</div><div class="hours" aria-hidden="true">';
    for (var m = Math.ceil(lo / 180) * 180; m < hi; m += 180) h += '<span style="left:' + pct(m) + '">' + (m / 60) + '</span>';
    h += '</div></button>';
    var dot = function (b) { return '<i class="dot" style="background:' + kindColor(b.kind) + '"></i>'; };
    if (cur) {
      h += '<p class="nowline">' + dot(cur) + '<span class="t">' + esc(cur.title) + '</span><span class="m">fino alle ' +
        pad(Math.floor(cur.e / 60) % 24) + ':' + pad(cur.e % 60) + '</span></p>';
      if (next) h += '<p class="nextline">poi ' + esc(next.title) + ' alle ' + pad(Math.floor(next.a / 60)) + ':' + pad(next.a % 60) + '</p>';
    } else if (next) {
      h += '<p class="nowline">' + dot(next) + '<span class="t">' + esc(next.title) + '</span><span class="m">alle ' +
        pad(Math.floor(next.a / 60)) + ':' + pad(next.a % 60) + '</span></p>';
    } else if (!isToday) {
      var f = blocks[0];
      h += '<p class="nowline">' + dot(f) + '<span class="t">' + esc(f.title) + '</span><span class="m">alle ' +
        pad(Math.floor(f.a / 60)) + ':' + pad(f.a % 60) + '</span></p>';
    }
    if (open) {
      var t = function (m) { return pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60); };
      h += '<ol class="plan">' + blocks.map(function (b) {
        var cls = (isToday && b.e <= nowM ? 'past' : '') + (b === cur ? ' cur' : '');
        return '<li class="' + cls.trim() + '"><span class="pt">' + t(b.a) + '<small>' + t(b.e) + '</small></span>' + dot(b) +
          '<span class="pn">' + esc(b.title) + '</span></li>';
      }).join('') + '</ol>';
    }
    return h + '</section>';
  }

  function section(id, title, right, rows, lead) {
    if (!rows.length && !lead) return '';
    var shown = rows, more = '';
    if (rows.length > MAX_ROWS && !S.open[id]) {
      shown = rows.slice(0, MAX_ROWS);
      more = '<button type="button" class="more" data-action="more" data-sec="' + id + '">altri ' + (rows.length - MAX_ROWS) + '</button>';
    }
    return '<section class="sec" id="sec-' + id + '"><h2 class="sec-h"><span>' + pic(SEC_ICON[id]) + title + '</span>' +
      (right ? '<span class="n">' + right + '</span>' : '') + '</h2>' + (lead || '') + shown.join('') + more + '</section>';
  }

  // The page is always drawn in full: data-d says in which tabs each section is visible, the style sheet hides the others.
  var DOCK = [['oggi', 'Oggi', 'giornata-piena'], ['agenda', 'Agenda', 'calendario'], ['studio', 'Studio', 'studio'], ['corpo', 'Corpo', 'hp'], ['cibo', 'Cibo', 'nutrizione']];

  var SEZIONI = { install: 'oggi', notify: 'oggi', line: 'agenda', 'sec-vita': 'oggi agenda corpo', 'v-sto': 'oggi corpo', 'v-oggi-fare': 'oggi', 'v-vedere': 'agenda', 'v-obiettivi': 'oggi', 'v-scade': 'agenda',
    'sec-giorno': 'oggi', 'sec-todo': 'agenda', 'sec-agenda': 'agenda', 'sec-focus': 'studio', 'sec-study': 'studio', 'sec-train': 'corpo', 'sec-body': 'corpo', 'sec-food': 'cibo', 'sec-exams': 'agenda',
    'sec-people': 'agenda', 'sec-prop': 'oggi', 'sec-capt': 'oggi agenda', 'sec-vetro': 'impostazioni', 'sec-impost': 'impostazioni', 'sec-app': 'impostazioni',
    'sec-cervello': 'oggi', 'sec-ricordi': 'impostazioni', 'sec-schemi': 'corpo' };

  // Without the cards of today, the first tab also takes these sections, so it is never empty.
  var SENZA_CARD = { line: 1, 'sec-todo': 1, 'sec-agenda': 1, 'sec-exams': 1 };

  function dockOf(h, cards) {
    var meals = /class="row ml-prop/.test(h);
    return h.replace(/<(?:section|div|button type="button") class="(line|notify|card|sec|v-card)(?: [^"]*)?"(?: id="([a-z-]+)")?/g, function (tag, cls, id) {
      var k = id || cls, d = SEZIONI[k];
      if (!d) return tag;
      if (!cards && SENZA_CARD[k]) d = 'oggi ' + d;
      if (k === 'sec-prop' && meals) d += ' cibo';
      return tag + ' data-d="' + d + '"';
    });
  }

  function dockEmpty(h, g) {
    var say = { oggi: 'Niente in programma ' + g, agenda: 'Niente in agenda ' + g, studio: 'Niente da studiare ' + g, corpo: 'Nessun allenamento ' + g, cibo: 'Niente da segnare ' + g };
    return DOCK.map(function (v) {
      return new RegExp(' data-d="(?:[a-z]+ )*' + v[0] + '[ "]').test(h) ? '' : '<p class="empty" data-d="' + v[0] + '">' + say[v[0]] + '.</p>';
    }).join('');
  }

  function dockCounts(ov) {
    var ti = todayIndex(), d = ti < 0 ? null : S.brief.days[ti], mac = d && S.brief.focus && S.brief.focus.mac, late = 0, meals = 0, props = 0;
    arr(d && d.proposals).forEach(function (p) { if (p.key && !ov.decided[p.key]) { if (p.kind === 'pasto') meals++; else props++; } });
    if (d && S.brief.brain && (brainNow(ov) || {}).state === 'ask') props++;
    arr(d && d.todo).forEach(function (t) { var o = ov.ticks[t.id]; if (+t.late > 0 && !(o ? o.done : t.done) && !ov.moves[t.id]) late++; });
    var on = S.focus ? typeof S.focus.pausedAt !== 'number' : !!mac && typeof mac.startMs === 'number' && typeof mac.pausedAt !== 'number';
    return { oggi: [props, props === 1 ? 'proposta da decidere' : 'proposte da decidere'], agenda: [late, 'in ritardo'], studio: [on ? 1 : 0, 'cronometro acceso'], cibo: [meals, meals === 1 ? 'pasto da confermare' : 'pasti da confermare'] };
  }
  function paired() { return !!S.pair && S.error !== 'unpaired'; }

  function dockBar() {
    var on = paired(), add = $('add');
    $('voci').hidden = !on || S.write;
    $('capture').hidden = !on || !S.write;
    add.hidden = $('gear').hidden = !on;
    add.setAttribute('aria-expanded', String(S.write));
    add.setAttribute('aria-label', S.write ? 'Chiudi' : 'Scrivi una cosa per il Mac');
    $('capture-text').placeholder = typeof ASK !== 'undefined' && S.brief && S.brief.ask && S.brief.ask.v === 1 ? 'Scrivi o chiedi' : 'Scrivi una cosa';
  }

  function dockPaint(ov) {
    var html = document.documentElement, nav = $('voci'), at = -1, set = S.dock === 'impostazioni', shown = shownDay();
    var wd = shown.stale && parseYmd(shown.day.date), n = ov ? dockCounts(ov) : null, title = 'Impostazioni';
    if (!nav.firstChild) {
      nav.innerHTML = DOCK.map(function (v) {
        return '<button type="button" data-action="dock" data-dock="' + v[0] + '"><span class="dk-i">' + pic(v[2]) + '<b class="dk-n" aria-hidden="true" hidden></b></span><span class="dk-t">' + v[1] + '</span></button>';
      }).join('');
    }
    html.setAttribute('data-dock', S.dock);
    DOCK.forEach(function (v, i) {
      var b = nav.children[i], dot = b.querySelector('.dk-n'), c = n && (n[v[0]] || [0]);
      if (v[0] === S.dock) { b.setAttribute('aria-current', 'page'); at = i; title = v[1]; } else b.removeAttribute('aria-current');
      if (!c) return;
      dot.hidden = !c[0];
      dot.textContent = v[0] === 'studio' ? '' : c[0] > 99 ? '99+' : String(c[0]);
      b.setAttribute('aria-label', v[1] + (!c[0] ? '' : ', ' + (v[0] === 'studio' ? '' : c[0] + ' ') + c[1]));
    });
    nav.classList.toggle('none', at < 0);
    if (at >= 0) nav.style.setProperty('--i', at);
    if (at === 0) title = wd ? cap(GIORNI[wd.getDay()]) : shown.day && !shown.isToday ? 'Domani' : title;
    $('title').textContent = paired() ? title : '';
    var gear = $('gear');
    gear.innerHTML = set ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8"/></svg>' : pic('impostazioni');
    gear.setAttribute('aria-label', set ? 'Chiudi le impostazioni' : 'Impostazioni');
  }

  function dockOpen(v) {
    if (v === S.dock || !(v === 'impostazioni' || DOCK.some(function (x) { return x[0] === v; }))) return;
    S.scroll[S.dock] = window.scrollY;
    if (v === 'impostazioni') S.back = S.dock;
    S.dock = v;
    try { sessionStorage.setItem('ab:dock', v); } catch (e) { /* not remembered */ }
    if (typeof MOTION !== 'undefined') MOTION.cancel($('main'));
    S.animEnd = 0;
    dockPaint();
    window.scrollTo(0, S.scroll[v] || 0);
  }

  function goTo(id) {
    var to = document.getElementById(id), d = to && (to.getAttribute('data-d') || S.dock).split(' ');
    if (!to) return;
    var here = d.indexOf(S.dock) >= 0, y = window.scrollY;
    if (!here) dockOpen(d[0]);
    to.setAttribute('tabindex', '-1');
    to.scrollIntoView({ block: to.offsetHeight > window.innerHeight * 0.6 ? 'start' : 'center' });
    to.focus({ preventScroll: true });
    // it was already in view and nothing moved: light it up for a moment, so the touch has an answer
    if (here && Math.abs(window.scrollY - y) < 24) { to.classList.add('hit'); setTimeout(function () { to.classList.remove('hit'); }, 900); }
  }

  // The field takes the focus in the same touch, otherwise iOS does not open the keyboard.
  function writeOpen() { S.write = true; dockBar(); $('capture-text').focus(); }
  function writeClose() { S.write = false; $('capture-text').blur(); dockBar(); }

  var ASK_WAIT_MS = 10 * 60 * 1000;

  // How far to trust an answer worked out here: 0 as it is, 1 can also ask the Mac, 2 only the Mac can say it (a zero or a
  // "nothing" may only mean that the briefing is old).
  function askLate(P, q, a) {
    var r = ASK.parse(q, P), p = r.p || {};
    if (P.made === P.today) return a.ok && Date.now() - S.generated > ASK_WAIT_MS && !/^(?:esame|evento)$/.test(r.m) && !(p.to && p.to < P.today) && !(p.from > P.today) && (/^0(?![,:\d])/.test(a.head) || /^0 \S+ oggi\b/.test(a.text || '')) ? 2 : 0;
    if (!(P.made < P.today)) return 0;
    if (r.m === 'esame' || (p.to && p.to < P.made)) return 0;
    if (a.ok ? /^(?:0(?![,:\d])|(?:No|Niente|Pari)$)/.test(a.head) : a.why === 'vuoto' && !(p.from > P.made)) return 2;
    return a.ok ? 1 : 0;
  }

  // True if the text was a question. An error here must not lose what was written: it is captured as before.
  function askNow(text) {
    var P, a, late, mac, e;
    try {
      P = typeof ASK === 'undefined' || typeof GYM === 'undefined' ? null : ASK.phoneData(S.brief, GYM, ymdPlus(0));
      if (!P || !ASK.isQuestion(text, P)) return false;
      a = ASK.ask(P, text); late = askLate(P, text, a); mac = late === 2 || ASK.toMac(P, text, a);
      e = { day: P.today, q: text, card: mac ? null : ASK.card(a), from: S.generated, more: !!a.partial || late === 1 };
    } catch (err) { return false; }
    S.ans[0] = e;
    if (mac) askMac(e); else paintAnswer(true);
    return true;
  }
  function askMac(e) {
    var item = { t: 'ask', text: e.q };
    e.wait = true; paintAnswer(true);
    enqueue(item);
    e.at = item.at;
  }

  // Answers of the Mac to the questions still in the queue: shown once.
  function askBack(l) {
    var now = arr(l).filter(function (x) { return x.a && typeof x.a === 'object' && S.queue.some(function (r) { return r.item && r.item.t === 'ask' && r.at === x.at; }); });
    if (!now.length) return;
    S.ans = now.map(function (x) { return { day: ymdPlus(0), at: x.at, q: str(x.q), card: x.a, from: S.generated }; })
      .concat(S.ans.filter(function (e) { return !now.some(function (x) { return x.at === e.at; }); }));
    paintAnswer(true);
  }

  function fromMac(t) {
    var d = new Date(t);
    return 'Dal Mac ' + (ymd(d) === ymdPlus(0) ? '' : GIORNI[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1) + ' ') + 'alle ' + clock(t) + '.';
  }
  function answerHtml(e) {
    var c = e.card, btn = function (act, text) { return '<div class="an-b"><button type="button" class="pill" data-action="' + act + '">' + text + '</button></div>'; };
    var h = '';
    if (c) {
      h = (str(c.head) ? '<p class="an-h">' + esc(str(c.head)) + '</p>' : '') + (str(c.text) ? '<p class="an-t">' + esc(str(c.text)) + '</p>' : '');
      var rows = arr(c.rows).slice(0, 5).map(function (r) { return '<div><dt>' + esc(r.t) + '</dt><dd>' + esc(r.v) + '</dd></div>'; }).join('');
      if (rows) h += '<dl class="an-r">' + rows + '</dl>';
      if (str(c.got)) h += '<p class="an-c">' + esc((str(c.cover) ? str(c.cover) + ' ' : '') + fromMac(e.from)) + '</p>';
    }
    if (e.wait) h += '<p class="an-w">' + (S.offline ? 'Senza rete: la domanda parte appena torna. La' : 'Lo chiedo al Mac: la') + ' risposta arriva qui e come notifica.</p>';
    return '<div class="an" role="group" aria-label="Risposta"><p class="an-q">' + esc((c && str(c.got)) || e.q) + '</p><div class="an-s">' + h + '</div>' + (e.wait ? '' : c && c.unknown ? btn('ans-save', 'Salvala in Da fare') : e.more ? btn('ans-mac', 'Chiedi al Mac') : '') +
      '<button type="button" class="an-x" data-action="ans-close" aria-label="Chiudi la risposta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8"/></svg></button></div>';
  }

  function paintAnswer(fresh) {
    var el = $('answer'), h;
    S.ans = S.ans.filter(function (e) { return e.day === ymdPlus(0); });
    h = S.ans.length && paired() ? answerHtml(S.ans[0]) : '';
    if (h === (S.ansHtml || '')) return;
    S.ansHtml = h; el.innerHTML = h;
    if (h && fresh && el.animate && typeof MOTION !== 'undefined' && MOTION.allowed(animPref())) el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'cubic-bezier(.32,.72,0,1)' });
  }

  // iOS: keeps the bar at the bottom at the right height when the browser bars and the keyboard come and go.
  function barOf(v) {
    var ghost = v.h - v.vh, up = Math.round(v.h - v.bottom);
    if (v.writing) return { lift: 0, kb: ghost >= 60 };
    if (Math.abs(v.scale - 1) > 0.01 || up < 2 || up > v.h * 0.7) return { lift: 0, kb: false };
    if (ghost < 60 && (v.y < 0 || v.y > v.max + 1)) return { lift: v.was, kb: false };
    return { lift: ghost >= 60 ? Math.min(up, ghost) : up, kb: false };
  }
  function barFit() {
    var vv = window.visualViewport, a = document.activeElement, dock = $('dock'), root = document.documentElement;
    var on = !!a && a.matches('input,textarea'), b = barOf({ h: window.innerHeight, vh: vv.height, bottom: $('floor').getBoundingClientRect().bottom,
      scale: vv.scale, y: window.scrollY, max: root.scrollHeight - window.innerHeight, writing: on, was: S.lift || 0 });
    if (b.lift !== (S.lift || 0)) { S.lift = b.lift; dock.style.setProperty('--lift', b.lift + 'px'); }
    dock.classList.toggle('kb', b.kb && !dock.contains(a));
  }

  function barSoon() { barFit(); [120, 400, 1000].forEach(function (ms) { setTimeout(barFit, ms); }); }
  var barEnd = 0;
  function barMove() { barFit(); clearTimeout(barEnd); barEnd = setTimeout(barFit, 150); }
  if (window.visualViewport) {
    ['resize', 'scroll'].forEach(function (e) { window.visualViewport.addEventListener(e, barMove); });
    window.addEventListener('scroll', barMove, { passive: true });
    window.addEventListener('pageshow', barSoon);
    ['focusin', 'focusout', 'visibilitychange'].forEach(function (e) { document.addEventListener(e, barSoon); });
  }

  function hmShort(t) { var m = /^(\d{2}):(\d{2})$/.exec(t || ''); return m ? +m[1] + ':' + m[2] : String(t || ''); }
  function cosaText(n) { return n === 1 ? '1 cosa' : n + ' cose'; }

  // Ticks and moves made here change the counts of the card before the Mac knows.
  function vitaAdj(day, ov) {
    var a = { todo: 0, late: 0 };
    arr(day && day.todo).forEach(function (t) {
      var before = t.done ? '' : +t.late > 0 ? 'late' : 'todo';
      var o = ov.ticks[t.id], mv = ov.moves[t.id], done = o ? !!o.done : !!t.done, late = +t.late > 0, gone = false;
      if (mv && mv.date) { if (mv.date > day.date) gone = true; else late = false; }
      var after = done || gone ? '' : late ? 'late' : 'todo';
      if (before) a[before]--;
      if (after) a[after]++;
    });
    return a;
  }

  // The card "Cosa devo fare oggi", worked out again with the clock of the phone.
  function vitaFare(o, nowM, adj) {
    o = o && typeof o === 'object' ? o : {};
    var text = typeof o.text === 'string' ? o.text : '';
    if (!Array.isArray(o.timed) || typeof o.todo !== 'number' || typeof o.late !== 'number' || typeof nowM !== 'number') return { text: text, left: [] };
    var all = arr(o.timed).filter(function (x) { return x.meet !== true; }).map(function (x) {
      var a = hm(x.time), b = hm(x.end);
      if (a == null) return null;
      if (b == null || b < a) b = a;
      return { a: a, b: b, time: x.time, end: x.end, text: String(x.text || ''), kind: x.kind };
    }).filter(Boolean);
    var left = all.filter(function (x) { return x.b > nowM; });
    // an exam with no end stays for the whole day
    var exams = arr(o.exams).map(function (x) {
      var a = hm(x.time), b = hm(x.end);
      return { a: a, b: b == null || a == null || b < a ? a : b, time: x.time, end: x.end, text: String(x.text || ''), kind: 'esame' };
    }).filter(function (x) { return !(x.b > x.a) || x.b > nowM; });
    adj = adj || {};
    var todo = Math.max(0, o.todo + (+adj.todo || 0)), k = Math.max(0, o.late + (+adj.late || 0));
    var n = left.length + exams.length + todo, cur = null, next = null, s;
    left.concat(exams.filter(function (x) { return x.a != null; })).forEach(function (x) {
      if (x.b > x.a && x.a <= nowM && (!cur || x.a >= cur.a)) cur = x;
      if (x.a > nowM && (!next || x.a < next.a)) next = x;
    });
    var hp0 = arr(o.habits).filter(function (x) { return !x.done; }).length, hp = typeof adj.habits === 'number' ? adj.habits : hp0;
    function none(p) { return !p ? 'Niente da fare oggi' : p === 1 ? 'Resta 1 abitudine' : 'Restano ' + p + ' abitudini'; }
    if (!n) s = none(hp);
    else if (cur) s = 'Adesso ' + cur.text + (cur.b < 1440 ? ' fino alle ' + hmShort(cur.end) : '') + (n > 1 ? ', poi ' + cosaText(n - 1) : '');
    else if (next) s = cosaText(n) + ', la ' + (all.some(function (x) { return x.a <= nowM; }) ? 'prossima' : 'prima') + ' alle ' + hmShort(next.time);
    else s = n === 1 ? 'Resta 1 cosa' : 'Restano ' + n + ' cose';
    s += (k ? ', ' + k + ' in ritardo' : '') + '.';
    var n0 = typeof o.n === 'number' ? o.n : all.length + arr(o.exams).length + o.todo;
    var core = (n0 ? cosaText(n0) + ' oggi' : none(hp0)) + (o.late ? ', ' + o.late + ' in ritardo' : '') + '.';
    if (text.length > core.length + 1 && text.slice(-core.length - 1) === ' ' + core) s = text.slice(0, -core.length) + s;
    if (Array.isArray(o.exams)) {
      left = exams.concat(left.filter(function (x) { return x.kind === 'esame'; }), left.filter(function (x) { return x.kind !== 'esame'; }));
    }
    return { text: s, left: left };
  }

  // The few habits that can be ticked here, with what is already in the queue.
  function vitaHabits(day, ov) {
    return arr(day.vita && day.vita.oggi && day.vita.oggi.habits).map(function (h) {
      var q = (ov.habits || {})[h.id + '|' + day.date], r = { id: h.id, name: h.name, unit: h.unit, done: h.done === true, wait: !!q };
      if (q) { r.done = q.v !== false; r.value = typeof q.v === 'number' ? q.v : undefined; }
      return r;
    });
  }

  function renderPush(o) {
    var p = o && o.push;
    return p && p.label ? vRow('<span class="t">Oggi spingi su <b>' + esc(p.label) + '</b>' + (p.step ? '<br>' + esc(p.step) : '') + '</span>', PUSH_SEC[p.go], 'v-push') : '';
  }

  function renderVitaHabits(hs, date) {
    if (!hs.some(function (h) { return !h.done || h.wait; })) return '';
    return '<div class="v-habs" role="group" aria-label="Abitudini di oggi">' + hs.map(function (h) {
      var at = ' data-id="' + esc(h.id) + '" data-date="' + esc(date) + '"', isNum = typeof h.unit === 'string';
      if (h.done || !isNum) return '<button type="button" class="pill v-hab' + (h.done ? ' on' : '') + '" data-action="habit"' + at + ' data-done="' + (h.done ? 1 : 0) + '" aria-pressed="' + h.done + '">' +
        (h.done ? '✓ ' : pic(h.id)) + esc(h.name) + (h.done && isNum && h.value != null ? ' ' + esc(num(h.value) + ' ' + h.unit) : '') + '</button>';
      var dr = (S.habDraft || {})[h.id + '|' + date];
      return '<span class="v-hab-n"><input type="text" inputmode="decimal" autocomplete="off" maxlength="7" data-hab="' + esc(h.id + '|' + date) + '" value="' + esc(dr || '') + '" placeholder="' +
        esc(h.name + (h.unit ? ', ' + h.unit : '')) + '" aria-label="' + esc(h.name + (h.unit ? ' in ' + h.unit : '')) + '"><button type="button" class="pill" data-action="habit-num"' + at + ' aria-label="Salva ' + esc(h.name) + '">Salva</button></span>';
    }).join('') + '</div>';
  }

  function renderVitaFare(left, day) {
    // what expires today without a time comes first
    return arr(day.agenda).filter(function (e) { return !e.time && e.kind === 'scadenza'; }).map(function (e) { return { text: e.title, kind: e.kind }; }).concat(left).map(function (x) {
      return vRow('<span class="m v-time">' + esc(x.time || 'oggi') + '</span>' + pic(KIND_ICON[x.kind] || 'calendario') +
        '<span class="t">' + esc(x.text) + '</span>', KIND_SEC[x.kind]);
    });
  }

  // The card "Chi devo vedere", worked out again with the clock of the phone.
  function vitaVedi(v, nowM, gone) {
    v = v && typeof v === 'object' ? v : {};
    gone = gone || {};
    var text = typeof v.text === 'string' ? v.text : '', more = Math.max(0, +v.more || 0), done = 0, sent = 0, begun = false, cur = null;
    var rows = arr(v.rows).filter(function (r) {
      if (r.kind === 'person') { if (r.src !== 'app' || !gone[r.text]) return true; sent++; return false; }
      var a = r.kind === 'meet' && r.days === 0 ? hm(r.time) : null, b = hm(r.end);
      if (a == null) return true;
      if (b == null || b < a) b = a;
      if (a <= nowM) begun = true;
      if (b <= nowM && !(b === a && a === nowM)) { done++; return false; }
      if (a <= nowM && nowM < b && !cur) cur = r;
      return true;
    });
    if (typeof v.n !== 'number' || typeof v.ppl !== 'number' || text === '—') return { text: text, rows: rows, more: more };
    var n = Math.max(0, v.n - done), k = Math.max(0, v.ppl - sent), s;
    function inc(x) { return x === 1 ? '1 incontro' : x + ' incontri'; }
    function day(r) { var d = parseYmd(r.date); return r.days === 1 ? 'domani' : d ? GIORNI[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1) : ''; }
    var who = k ? (k === 1 ? '1 persona' : k + ' persone') + ' da sentire' : '';
    if (cur) {
      var poi = (n > 1 ? [inc(n - 1)] : []).concat(who ? [who] : []);
      s = 'Adesso ' + cur.text + (cur.end !== '24:00' ? ', fino alle ' + hmShort(cur.end) : '') + (poi.length ? ', poi ' + poi.join(' e ') : '');
    } else if (n) {
      var t = rows.filter(function (r) { return r.kind === 'meet' && r.days === 0 && r.time; })[0];
      s = inc(n) + ' oggi' + (t ? (n === 1 ? ', alle ' : begun ? ', il prossimo alle ' : ', il primo alle ') + hmShort(t.time) : '') +
        (who ? (t ? ', e ' : ' e ') + who : '');
    } else if (!rows.length && !more) s = 'Nessuno da vedere nei prossimi 7 giorni';
    else {
      var bt = rows.filter(function (r) { return r.kind === 'birthday' && r.days === 0; }).length;
      var bits = (bt ? [bt === 1 ? '1 compleanno' : bt + ' compleanni'] : []).concat(who ? [who] : []);
      var ml = rows.filter(function (r) { return r.kind === 'meet' && r.days > 0; })[0], b1 = rows.filter(function (r) { return r.kind === 'birthday'; })[0];
      s = 'Oggi nessun incontro' + (bits.length ? ', ' + bits.join(' e ') : ml ? ', il prossimo ' + day(ml) : b1 ? ', 1 compleanno ' + day(b1) : '');
    }
    return { text: s + '.', rows: rows, more: more };
  }

  function vedeGente(day) { var v = day && day.vita && day.vita.vedere; return !!v && typeof v === 'object' && typeof v.ppl === 'number'; }

  function renderVitaVedi(rows) {
    return rows.map(function (r) {
      if (r.kind === 'person') {
        var when = r.late ? '<span class="m late">' + esc(r.late) + '</span>' : r.days === 0 ? '<span class="m">oggi</span>' : '';
        return '<div class="row v-row">' + pic('persona') + '<span class="t"' + (r.why ? ' title="' + esc(r.why) + '"' : '') + '>' + esc(r.text) + (when ? ' ' + when : '') + '</span>' +
          (r.src === 'app' ? '<button type="button" class="pill" data-action="person" data-name="' + esc(r.text) + '" aria-label="Sentito: ' + esc(r.text) + '">Sentito</button>' : '') + '</div>';
      }
      var d = r.days === 0 ? null : parseYmd(r.date), at = d ? GIORNI[d.getDay()].slice(0, 3) + ' ' + d.getDate() + (r.time ? ', ' + hmShort(r.time) : '') : r.time || 'oggi';
      return vRow('<span class="m v-time' + (d ? ' v-day' : '') + '">' + esc(at) + '</span>' + pic(r.kind === 'birthday' ? 'compleanno' : 'persone') + '<span class="t">' + (r.kind === 'birthday' ? 'Compleanno: ' : '') + esc(r.text) + '</span>' +
        (r.pill ? '<span class="m">' + esc(r.pill) + '</span>' : '') +
        (Array.isArray(r.card) && r.card.length ? '<span class="v-say">' + r.card.slice(0, 3).map(esc).join('<br>') + '</span>' : ''), r.days === 1 ? 'domani' : null);
    });
  }

  var TONES = { ok: 1, attn: 1, dati: 1, decidi: 1 };
  function renderVitaObiettivi(o, asked) {
    return arr(o.rows).map(function (r) {
      var next = r.next === 'Rispondi in Proposte' && !asked ? '' : r.next === 'Scrivilo' ? 'Scrivilo sul Mac' : r.next;
      return '<div class="row v-row v-goal' + (TONES[r.tone] === 1 ? ' v-goal-' + r.tone : '') + '"><span class="v-goal-t">' + esc(r.title) + '</span><span class="v-goal-x"><span class="v-goal-s">' +
        esc(r.text) + '</span>' + (!next ? '' : next === 'Rispondi in Proposte' ? '<button type="button" class="v-goal-n v-goal-go" data-action="goto" data-sec="sec-prop">' + esc(next) + '</button>' :
          /^Scrivi i carichi/.test(next) ? '<button type="button" class="v-goal-n v-goal-go" data-action="write">' + esc(next) + '</button>' :
          '<span class="v-goal-n">' + esc(next) + '</span>') + '</span></div>';
    });
  }

  // Where a touch goes: the id of a section (only if it is there), 'domani' or 'scrivi'.
  var KIND_SEC = { studio: 'sec-focus', esame: 'sec-focus', allenamento: 'sec-train', pasto: 'sec-food' };
  var PUSH_SEC = { universita: 'sec-focus', allenamento: 'sec-train', nutrizione: 'sec-food', agenda: 'sec-todo', sonno: 'sec-body' };
  function vCan(to) { return !!to && (to === 'domani' ? !!S.tom : to === 'scrivi' || !!(S.secs && S.secs[to])); }
  function vRow(inner, to, cls) {
    if (to === 'sec-focus' && !vCan(to)) to = 'sec-study';
    if (!vCan(to)) return '<div class="' + (cls || 'row v-row') + '">' + inner + '</div>';
    return '<button type="button" class="' + (cls || 'row v-row') + ' v-go" ' + (to === 'domani' ? 'data-action="view" data-view="1"' : to === 'scrivi' ? 'data-action="write"' : 'data-action="goto" data-sec="' + to + '"') + '>' + inner + '<span class="v-chev" aria-hidden="true">›</span></button>';
  }

  function vitaCard(id, title, verdict, rows, foot, to, side) {
    var shown = rows, more = '';
    if (rows.length > MAX_ROWS && !S.open['v-' + id]) {
      shown = rows.slice(0, MAX_ROWS);
      more = '<button type="button" class="more" data-action="more" data-sec="v-' + id + '">altri ' + (rows.length - MAX_ROWS) + '</button>';
    }
    var vt = esc(typeof verdict === 'string' && verdict ? verdict : '—');
    if (to && vCan(to)) vt = '<button type="button" class="v-vgo" data-action="goto" data-sec="' + to + '">' + vt + '</button>';
    return '<div class="v-card" id="v-' + id + '" role="group" aria-labelledby="v-h-' + id + '"><h2 class="sec-h" id="v-h-' + id + '"><span>' + pic(SEC_ICON[id]) + esc(title) +
      '</span></h2>' + (side ? '<div class="v-sto">' + side : '') + '<p class="v-verdict">' + vt + '</p>' + (side ? '</div>' : '') + shown.join('') + more + (foot || '') + '</div>';
  }
  function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function vitaMore(n) { return +n > 0 ? '<p class="v-more">' + (+n === 1 ? 'Un\'altra' : 'Altre ' + (+n)) + ' in Agenda, sul Mac</p>' : ''; }

  function renderVita(day, ov) {
    var v = day.vita;
    if (!v || typeof v !== 'object') return '';
    var sto = v.sto && typeof v.sto === 'object' ? v.sto : {}, sc = v.scade && typeof v.scade === 'object' ? v.scade : {};
    var habs = vitaHabits(day, ov), adj = vitaAdj(day, ov);
    if (habs.length) adj.habits = habs.filter(function (h) { return !h.done; }).length;
    var f = vitaFare(v.oggi, nowMin(), adj);
    var stoRows = arr(sto.rows).map(function (r, i, all) {
      return vRow(pic(i === all.length - 1 ? 'serie' : i === 0 ? 'sonno' : 'umore') + '<span class="t"' + (r.title ? ' title="' + esc(r.title) + '"' : '') + '>' + esc(r.text) + '</span>', i === all.length - 1 ? null : i === 0 ? 'sec-body' : 'sec-focus');
    });
    var scRows = arr(sc.rows).map(function (r) {
      var d = typeof r.days === 'number' ? r.days : null;
      var when = d == null ? '' : d === 0 ? 'oggi' : d === 1 ? 'domani' : 'tra ' + d + ' giorni';
      return vRow(pic(KIND_ICON[r.kind] || 'calendario') + '<span class="t"' + (r.date ? ' title="' + esc(shortDate(r.date)) + '"' : '') + '>' + esc(r.text) + '</span>' +
        (when ? '<span class="m' + (d <= 7 ? ' soon' : '') + '">' + when + '</span>' : ''), r.kind === 'esame' ? 'sec-focus' : d === 1 ? 'domani' : null);
    });

    var ved = v.vedere && typeof v.vedere === 'object' ? vitaVedi(v.vedere, nowMin(), ov.people) : null;
    var ob = v.obiettivi && typeof v.obiettivi === 'object' ? v.obiettivi : null;
    var asked = arr(day.proposals).some(function (p) { return p.kind === 'fase' && !ov.decided[p.key]; });
    return '<section class="sec v-cards" id="sec-vita" data-mo="group" aria-label="Come sto, cosa devo fare oggi, ' + (ved ? 'chi devo vedere, ' : '') +
      (ob ? 'i miei obiettivi, ' : '') + 'cosa scade">' +
      vitaCard('sto', 'Come sto', sto.text, stoRows, '', null, sleepRing(sto.rows)) +
      vitaCard('oggi-fare', 'Cosa devo fare oggi', f.text, renderVitaFare(f.left, day), renderPush(v.oggi) + renderVitaHabits(habs, day.date), 'sec-todo') +
      (ved ? vitaCard('vedere', 'Chi devo vedere', ved.text, renderVitaVedi(ved.rows), vitaMore(ved.more)) : '') +
      (ob ? vitaCard('obiettivi', 'I miei obiettivi', ob.text, renderVitaObiettivi(ob, asked)) : '') +
      vitaCard('scade', 'Cosa scade', sc.text, scRows, vitaMore(sc.more)) + '</section>';
  }

  var AREA_SEC = { forza: 'sec-train', mente: 'sec-focus', disciplina: 'sec-body', corpo: 'sec-body' };

  // The day of the briefing with the ticks made here and not yet arrived at the Mac.
  function giornoNow(day, ov) {
    var g = day.vita && day.vita.giorno;
    if (!g || typeof g !== 'object' || !arr(g.areas).length) return null;
    var was = {}, plus = {}, now = {}, n = 0;
    arr(day.vita.oggi && day.vita.oggi.habits).forEach(function (h) { was[h.id] = h; });
    vitaHabits(day, ov).forEach(function (h) {
      var a = (g.card || {})[h.id], k = (h.done ? 1 : 0) - (was[h.id].done === true ? 1 : 0);
      if (!a) return;
      now[h.id] = h;
      plus[a] = (plus[a] || 0) + k; n += k;
    });
    var miss = arr(g.miss).filter(function (m) { return !(now[m.id] && now[m.id].done); });
    Object.keys(now).forEach(function (id) { if (!now[id].done && was[id].done === true) miss.push({ id: id, name: now[id].name, area: g.card[id] }); });
    return { done: g.done + n, total: g.total, vac: g.vac, miss: miss, week: arr(g.week),
      areas: g.areas.map(function (a) { return { id: a.id, name: a.name, done: a.done + (plus[a.id] || 0), total: a.total, skipped: a.skipped, tonight: a.tonight }; }) };
  }
  function giRing(done, total, inner) {
    var c = 2 * Math.PI * 22, p = total ? Math.max(0, Math.min(1, done / total)) : 0, d = ' stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 28 28)"/>';
    return '<span class="gi-ring"><svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="22" class="gi-bg"/>' +
      (p > 0 ? '<circle cx="28" cy="28" r="22" class="gi-fg"' + d : '') + '</svg>' + (inner || '') + '</span>';
  }
  function renderGiorno(day, ov) {
    var g = giornoNow(day, ov);
    if (!g) return '';
    var left = g.total - g.done, open = !!S.open.giorno;
    var cap = g.vac ? esc(g.vac) + ': giorno neutro' : !g.total ? 'Niente di richiesto oggi' : left <= 0 ? 'Giornata piena' : g.done * 5 >= g.total * 4 ? 'Giornata buona' : '';
    var head = '<div class="gi-top">' + giRing(g.done, g.total, '<b>' + (g.total ? Math.round(g.done / g.total * 100) + '%' : '–') + '</b>') +
      '<span class="gi-cap">' + (g.total ? '<b>' + g.done + ' su ' + g.total + '</b>' : '') + (cap ? '<span class="m">' + cap + '</span>' : '') +
      (g.miss.length ? '<button type="button" class="gi-miss" data-action="giorno" aria-expanded="' + open + '">' + (left === 1 ? 'Manca 1' : 'Mancano ' + left) + '</button>' : '') + '</span></div>';
    var list = !open || !g.miss.length ? '' : '<div class="gi-list">' + g.areas.map(function (a) {
      var m = g.miss.filter(function (x) { return x.area === a.id; });
      return m.length ? '<p><b>' + esc(a.name) + '</b> ' + m.map(function (x) { return esc(x.name); }).join(', ') + '</p>' : '';
    }).join('') + '</div>';
    var rows = g.areas.map(function (a) {
      var sub = [a.tonight ? a.tonight + ' stasera' : '', a.skipped ? a.skipped + (a.skipped === 1 ? ' saltata' : ' saltate') : ''].filter(Boolean).join(', ');
      return vRow(pic('area-' + a.id) + '<span class="gi-n">' + esc(a.name) + '</span><span class="gi-x"><span class="gi-bar" aria-hidden="true"><i style="width:' + (a.total ? Math.round(a.done / a.total * 100) : 0) + '%"></i></span>' +
        (sub ? '<span class="m">' + sub + '</span>' : '') + '</span><span class="m">' + (a.total ? a.done + '/' + a.total : '–') + '</span>', AREA_SEC[a.id], 'row gi-row');
    }).join('');
    var week = '<div class="gi-week" role="group" aria-label="Settimana" data-tips>' + g.week.map(function (c) {
      var done = c.today ? g.done : c.done, what = c.kind === 'day' ? done + ' su ' + c.total : c.kind === 'vacation' ? 'in vacanza' : c.kind === 'future' ? 'deve venire' : 'niente';
      return '<span class="gi-day' + (c.today ? ' today' : '') + (c.kind === 'day' ? '' : ' off') + '" role="img" aria-label="' + esc(c.d + ' ' + c.n + ': ' + what) + '" data-tip="' + esc(c.d + ' ' + c.n + ': ' + what) + '"><span>' + esc(c.d) + '</span>' +
        giRing(c.kind === 'day' ? done : 0, c.total) + '<span>' + c.n + '</span></span>';
    }).join('') + '</div>';
    return '<section class="sec" id="sec-giorno"><h2 class="sec-h"><span>' + pic('giornata-piena') + 'Il giorno</span></h2>' + head + list + rows + week + '</section>';
  }

  function ymdPlus(n) { var d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); }
  function moveBtn(t, to) {
    var w = to === 'tomorrow' ? 'domani' : 'oggi';
    return '<button type="button" class="pill mv" data-action="move" data-id="' + esc(t.id) + '" data-to="' + to +
      '" aria-label="Sposta ' + esc(t.text) + ' a ' + w + '">' + (to === 'tomorrow' ? 'Domani' : 'Oggi') + '</button>';
  }
  function renderTodo(day, isToday, ov) {
    var items = arr(day.todo).map(function (t) {
      var o = ov.ticks[t.id], mv = ov.moves[t.id], late = +t.late || 0, moved = '';
      if (mv && mv.date && mv.date !== day.date) moved = mv.date > day.date ? 'domani' : 'oggi';
      else if (mv && mv.date === day.date && late > 0) { late = 0; moved = 'oggi'; }
      return { id: t.id, text: t.text, time: t.time, late: late, done: o ? o.done : !!t.done,
        pending: !!(o && o.pending) || !!(mv && mv.pending), movable: t.movable === true && !mv, moved: moved };
    });
    var open = items.filter(function (t) { return !t.done && t.moved !== 'domani'; });
    items.sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if ((a.late > 0) !== (b.late > 0)) return a.late > 0 ? -1 : 1;
      var x = hm(a.time), y = hm(b.time);
      if (x != null && y != null) return x - y;
      return x != null ? -1 : y != null ? 1 : 0;
    });
    var lateMv = isToday ? items.filter(function (t) { return t.movable && !t.done && t.late > 0; }) : [];
    var rows = items.map(function (t) {
      var meta = t.moved ? '<span class="m">→ ' + t.moved + '</span>'
        : t.late > 0 ? '<span class="m late">da ' + t.late + (t.late === 1 ? ' giorno' : ' giorni') + '</span>'
        : t.time ? '<span class="m">' + esc(t.time) + '</span>' : '';
      var mvb = isToday && t.movable && !t.done ? moveBtn(t, t.late > 0 ? 'today' : 'tomorrow') : '';
      return '<div class="row todo' + (t.done ? ' done' : '') + (t.moved === 'domani' ? ' moved' : '') + '">' +
        '<button type="button" class="tick" data-action="tick" data-id="' + esc(t.id) + '" data-done="' + (t.done ? 1 : 0) +
        '" aria-pressed="' + t.done + '" aria-label="' + (t.done ? 'Da rifare: ' : 'Fatto: ') + esc(t.text) + '">' +
        (t.done ? I.checked : I.circle) + '</button><span class="t">' + esc(t.text) + '</span>' + pendMark(t.pending) + meta + mvb + '</div>';
    });
    var now = new Date(), lead = '';
    if (isToday && now.getHours() >= 18) {
      var ev = day.evening && day.evening.text ? '<span class="m">' + esc(day.evening.text) + '</span>' : '';
      lead = '<div class="row evening"><span class="t">' + (open.length ? 'Stasera restano ' + open.length +
        (open.length === 1 ? ' cosa' : ' cose') : 'Stasera niente da fare') + '</span>' + ev + '</div>';
    }
    if (lateMv.length >= 2) {
      lead += '<div class="row mv-all"><span class="t">' + lateMv.length + ' in ritardo</span><button type="button" class="pill mv" data-action="move-all"' +
        ' aria-label="Sposta a oggi le ' + lateMv.length + ' cose in ritardo">Tutte a oggi</button></div>';
    }
    if (!items.length) {
      return '<section class="sec" id="sec-todo"><h2 class="sec-h"><span>' + pic('fare') + 'Da fare</span></h2>' + lead +
        '<p class="empty">' + (isToday ? 'Niente da fare oggi' : 'Niente da fare') + '</p></section>';
    }
    return section('todo', 'Da fare', open.length ? String(open.length) : '', rows, lead);
  }

  function renderCaptures(ov) {
    var rows = ov.captures.map(function (c) {
      return '<div class="row">' + pic('nota') + '<span class="t">' + esc(c.text) + '</span>' +
        (c.pending ? pendMark(true) : c.ask ? '<span class="pend" title="arrivata, il Mac ti risponde" aria-label="inviata, aspetta la risposta">' + I.sent + '</span>'
          : '<span class="pend" title="arrivata, il Mac la vedrà" aria-label="inviata">' + I.sent + '</span>') + '</div>';
    });
    return section('capt', 'Scritte da qui', '', rows);
  }

  function renderAgenda(day) {
    var onLine = {};
    arr(day.timeline).forEach(function (b) { onLine[(b.time || '') + '|' + b.title] = true; });
    var rows = arr(day.agenda).filter(function (e) { return !onLine[(e.time || '') + '|' + e.title]; }).map(function (e) {
      return '<div class="row">' + pic('calendario') + '<span class="t">' + esc(e.title) + '</span>' +
        (e.time ? '<span class="m">' + esc(e.time) + '</span>' : '') + '</div>';
    });
    return section('agenda', 'Agenda', '', rows);
  }

  // Study timer: it runs on the clock, also while the app is closed.
  function quarterH(ms) { var m = Math.floor(Math.max(0, +ms || 0) / 60000); return Math.round(m / 15) / 4; }
  function fcElapsed(f, now) {
    if (!f) return 0;
    var end = typeof f.pausedAt === 'number' ? f.pausedAt : now;
    return Math.max(0, end - f.start - (+f.pausedMs || 0));
  }
  function fcText(ms) {
    var t = Math.floor(Math.max(0, ms) / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    return (h ? h + ':' + pad(m) : String(m)) + ':' + pad(sec);
  }
  function fcSave() { return kvSet('focus', S.focus).catch(function () {}); }
  function fcStart() {
    var subs = (S.brief && S.brief.focus && Array.isArray(S.brief.focus.subjects)) ? S.brief.focus.subjects : [];
    var sub = S.fcSubject && subs.indexOf(S.fcSubject) >= 0 ? S.fcSubject : (subs[0] || '');
    S.focus = { start: Date.now(), pausedMs: 0, subject: sub };
    fcSave(); render(); fcLoop();
  }
  function fcPause() {
    var f = S.focus, now = Date.now();
    if (!f) return;
    if (typeof f.pausedAt === 'number') { f.pausedMs = (+f.pausedMs || 0) + Math.max(0, now - f.pausedAt); delete f.pausedAt; }
    else f.pausedAt = Math.max(now, f.start);
    fcSave(); render(); fcLoop();
  }
  function fcStop() {
    var f = S.focus, now = Date.now();
    if (!f) return;
    var end = typeof f.pausedAt === 'number' ? f.pausedAt : now, ms = fcElapsed(f, now), h = quarterH(ms);
    S.focus = null;
    kvSet('focus', null).catch(function () {});
    if (h <= 0) { toast('Meno di 8 minuti: nessuna ora aggiunta'); render(); return; }
    enqueue({ t: 'study', start: f.start, end: Math.max(end, f.start), ms: ms, subject: f.subject || '' }).then(function (rec) {
      toast('Studio +' + num(h) + ' h' + (rec.status === 'pending' ? ', parte appena c\'è rete' : ', mandato al Mac'));
    });
  }
  var fcTimer = 0;
  function fcLoop() {
    clearInterval(fcTimer);
    if (!S.focus || typeof S.focus.pausedAt === 'number') return;
    fcTimer = setInterval(function () {
      if (!S.focus) { clearInterval(fcTimer); return; }
      if (document.visibilityState !== 'visible') return;
      var el = document.querySelector('[data-fc]');
      if (el) el.textContent = fcText(fcElapsed(S.focus, Date.now()));
    }, 1000);
  }
  function renderFocus(day, ov) {
    var fo = S.brief && S.brief.focus;
    if (!fo || typeof fo !== 'object') return '';
    var f = S.focus, rows = [], right = '';
    if (f) {
      var paused = typeof f.pausedAt === 'number';
      rows.push('<div class="fc"><div class="fc-clock' + (paused ? ' paused' : '') + '" data-fc role="timer" aria-live="off">' +
        fcText(fcElapsed(f, Date.now())) + '</div>' +
        '<div class="fc-sub">' + esc(f.subject || 'Studio') + (paused ? ' · in pausa' : '') + '</div>' +
        '<div class="fc-btns"><button type="button" class="pill" data-action="fc-pause">' + (paused ? I.play + 'Riprendi' : I.pause + 'Pausa') +
        '</button><button type="button" class="pill yes" data-action="fc-stop">' + I.stop + 'Ferma</button></div></div>');
    } else {
      var subs = Array.isArray(fo.subjects) ? fo.subjects.filter(function (x) { return typeof x === 'string' && x; }) : [];
      var pick = S.fcSubject && subs.indexOf(S.fcSubject) >= 0 ? S.fcSubject : subs[0];
      var sel = subs.length ? '<select id="fc-subject" class="fc-sel" aria-label="Materia">' + subs.map(function (x) {
        return '<option' + (x === pick ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('') + '</select>' : '';
      rows.push('<div class="fc idle">' + sel + '<button type="button" class="pill yes" data-action="fc-start">' + I.play + 'Avvia</button></div>');
      if (fo.mac && typeof fo.mac.startMs === 'number') {
        var macPaused = typeof fo.mac.pausedAt === 'number', macMs = fcElapsed({ start: fo.mac.startMs, pausedMs: fo.mac.pausedMs, pausedAt: macPaused ? fo.mac.pausedAt : undefined }, Date.now());
        rows.push('<div class="row"><span class="ic">' + I.clock + '</span><span class="t">Cronometro acceso sul Mac' +
          (fo.mac.subject ? ' · ' + esc(fo.mac.subject) : '') + '</span><span class="m">' + (macPaused ? 'in pausa' : 'da ' + fcText(macMs).replace(/:\d\d$/, '')) + '</span></div>');
      }
    }
    ov.study.forEach(function (x) {
      rows.push('<div class="row"><span class="ic">' + I.clock + '</span><span class="t">Sessione dal telefono' + (x.subject ? ' · ' + esc(x.subject) : '') +
        '</span><span class="m">+' + num(x.h) + ' h</span>' + (x.pending ? pendMark(true) : '<span class="pend" title="arrivata, il Mac la vedrà" aria-label="inviata">' + I.sent + '</span>') + '</div>');
    });
    return section('focus', 'Focus', right, rows);
  }

  function renderStudy(day) {
    var st = day.study;
    if (!st || typeof st !== 'object') return '';
    var subs = arr(st.subjects);
    if (!subs.length) return '';
    var rows = subs.map(function (s) {
      var d = +s.done || 0, p = +s.planned || 0, w = p > 0 ? Math.min(100, d / p * 100) : (d > 0 ? 100 : 0);
      return '<div class="subj"><div class="top-r"><span>' + esc(s.name) + '</span><span class="m">' + num(d) + ' su ' + num(p) +
        ' h</span></div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + p + '" aria-valuenow="' + d +
        '"><i style="width:' + w.toFixed(1) + '%"></i></div></div>';
    });
    var right = typeof st.planned === 'number' ? num(+st.done || 0) + ' su ' + num(st.planned) + ' h' : '';
    return section('study', 'Studio', right, rows);
  }

  // Month of the workouts: one letter for each day.
  var TM_ST = { d: ['done', 'fatto'], p: ['part', 'metà'], x: ['missed', 'mancato'], o: ['planned', 'previsto'], v: ['vac', 'vacanza'],
    s: ['skip', 'saltato'], r: ['rest', 'riposo'], n: ['off', 'prima dell\'inizio'] };
  function renderMonth(m, date) {
    if (!m || typeof m !== 'object' || typeof m.ym !== 'string' || !/^\d{4}-\d\d$/.test(m.ym) || typeof m.days !== 'string') return '';
    var mi = +m.ym.slice(5, 7) - 1, first = Math.max(0, Math.min(6, +m.first || 0));
    var td = typeof date === 'string' && date.slice(0, 7) === m.ym ? +date.slice(8, 10) : 0;
    if (!MESI[mi]) return '';
    var cells = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(function (w) { return '<span class="tm-wd" aria-hidden="true">' + w + '</span>'; });
    for (var i = 0; i < first; i++) cells.push('<span aria-hidden="true"></span>');
    var len = new Date(+m.ym.slice(0, 4), mi + 1, 0).getDate();
    m.days.slice(0, len).split('').forEach(function (ch, k) {
      var st = TM_ST[ch] || TM_ST.r, n = k + 1;
      cells.push('<span class="tm-c tm-' + st[0] + (n === td ? ' today' : '') + '" role="img" data-tip="' + n + ' ' + MESI[mi] + ': ' + st[1] + '" aria-label="' + n + ' ' + MESI[mi] + ': ' + st[1] + '">' + n + '</span>');
    });
    var sum = [];
    if (isNum(m.sessions)) sum.push(m.sessions + (m.sessions === 1 ? ' allenamento' : ' allenamenti') + (isNum(m.planned) && m.planned ? ' su ' + m.planned + (m.planned === 1 ? ' previsto' : ' previsti') : ''));
    if (isNum(m.activeDays)) sum.push(m.activeDays + (m.activeDays === 1 ? ' giorno attivo' : ' giorni attivi'));
    if (isNum(m.delta) && str(m.prevLabel)) {
      var pl = esc(str(m.prevLabel)), cmp = ' rispetto ' + (m.same ? 'allo stesso periodo di ' : 'a ') + pl;
      sum.push(m.delta > 0 ? '+' + m.delta + cmp : m.delta < 0 ? '−' + (-m.delta) + cmp : 'come ' + (m.same ? 'lo stesso periodo di ' : '') + pl);
    }
    return '<div class="tm" role="group" aria-label="Allenamenti di ' + MESI[mi] + '"><div class="tm-grid" data-tips>' + cells.join('') + '</div>' +
      (sum.length ? '<p class="tm-sum">' + sum.join(' · ') + '</p>' : '') + '</div>';
  }

  var RUN_ROWS = 12;
  function km2(x) { return String(Math.round(x * 100) / 100).replace('.', ','); }

  function runDay(s, today) {
    var d = parseYmd(s);
    return !d ? '' : s === today ? 'oggi' : s === ymdPlus(-1) ? 'ieri' : GIORNI[d.getDay()].slice(0, 3) + ' ' + d.getDate() + '/' + (d.getMonth() + 1);
  }

  // Length of a bar: longer is faster. It starts at 60% of the speed of the fastest kilometre, so small differences can be seen.
  function runBar(pace, best) { return isNum(pace) && pace > 0 && best > 0 ? Math.max(6, Math.min(100, (best / pace - 0.6) / 0.4 * 100)) : null; }
  function renderRun(r, today) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return '';
    var rows = arr(r.rows).slice(0, 25), why = r.why && typeof r.why === 'object' ? r.why : {}, when = runDay(r.date, today);
    if (!isNum(r.km) && !isNum(r.moving_s) && !rows.length) return '';
    var time = function (s) { return isNum(s) && s > 0 ? fcText(s * 1000) : '—'; }, pos = function (x) { return isNum(x) && x > 0; };
    var kv = [['Distanza', pos(r.km) ? km2(r.km) + ' km' : '—'], ['Tempo', time(r.moving_s)], ['Passo medio', pos(r.pace_s) ? time(r.pace_s) + ' /km' : '—'],
      ['Battito medio', pos(r.avg_hr) ? Math.round(r.avg_hr) + ' bpm' : '—'], ['Battito massimo', pos(r.max_hr) ? Math.round(r.max_hr) + ' bpm' : '—']];
    var h = '<div class="rn"><h3 class="rn-h">Ultima corsa' + (when ? '<span class="rn-m">' + esc(when) + '</span>' : '') + '</h3>' +
      (str(r.phrase) ? '<p class="rn-p">' + esc(str(r.phrase)) + '</p>' : '') +
      '<dl class="rn-kv">' + kv.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + x[1] + '</dd></div>'; }).join('') + '</dl>';
    if (rows.length) {
      var cmp = rows.filter(function (x) { return x.cmp !== false && pos(x.pace_s); });
      var best = Math.min.apply(null, (cmp.length ? cmp : rows.filter(function (x) { return pos(x.pace_s); })).map(function (x) { return x.pace_s; }));
      var all = rows.length <= RUN_ROWS || !!S.open.run, list = all ? rows : rows.slice(0, RUN_ROWS);
      h += '<div class="rn-row rn-top" aria-hidden="true"><span>km</span><span></span><span>passo</span><span>battito</span></div>' +
        '<div class="rn-rows" role="group" aria-label="Passo e battito, km per km" data-tips>' + list.map(function (x) {
          var w = isFinite(best) ? runBar(x.pace_s, best) : null, hr = pos(x.hr) ? String(Math.round(x.hr)) : '—', lab = str(x.label) || '—';
          var tip = (lab.indexOf(',') > 0 ? lab + ' km' : 'Km ' + lab) + (when ? ', ' + when : '') + '\nPasso ' + time(x.pace_s) + (pos(x.pace_s) ? ' /km' : '') + '\nBattito ' + hr + (pos(x.hr) ? ' bpm' : '') +
            (isNum(x.elev) ? '\nDislivello ' + (x.elev < 0 ? '−' : x.elev > 0 ? '+' : '') + num(Math.abs(x.elev)) + ' m' : '') + (x.cmp === false ? '\nFuori dai confronti' : '');
          return '<div class="rn-row' + (x.cmp === false ? ' rn-tail' : '') + '" data-tip="' + esc(tip) + '"><span>' + esc(lab) + '</span><span class="rn-b" aria-hidden="true">' +
            (w == null ? '' : '<i data-mo="bar" style="width:' + w.toFixed(1) + '%"></i>') + '</span><span>' + time(x.pace_s) + '</span><span>' + hr + '</span></div>';
        }).join('') + '</div>' + (all ? '' : '<button type="button" class="more" data-action="more" data-sec="run">altri ' + (rows.length - RUN_ROWS) + '</button>');
    } else h += '<p class="rn-w">Km per km: — ' + esc(str(why.rows)) + '</p>';
    var z = Array.isArray(r.zones) && r.zones.length === 5 && r.zones.every(function (x) { return isNum(x) && x >= 0; }) ? r.zones : null;
    var tot = z ? z.reduce(function (a, x) { return a + x; }, 0) : 0;
    if (tot > 0) {
      h += '<h4 class="rn-z">Tempo nelle zone</h4><div class="rn-rows" role="group" aria-label="Tempo nelle zone di battito" data-tips>' + z.map(function (s, i) {
        var pct = Math.round(s / tot * 100);
        return '<div class="rn-row" data-tip="' + esc('Zona ' + (i + 1) + (when ? ', ' + when : '') + '\n' + time(s).replace('—', '0:00') + ', ' + pct + '%') + '"><span>Z' + (i + 1) + '</span><span class="rn-b" aria-hidden="true">' +
          (s > 0 ? '<i data-mo="bar" style="width:' + Math.max(1, s / tot * 100).toFixed(1) + '%"></i>' : '') + '</span><span>' + time(s).replace('—', '0:00') + '</span><span>' + pct + '%</span></div>';
      }).join('') + '</div>';
    } else h += '<p class="rn-w">Zone: — ' + esc(str(why.zones)) + '</p>';
    if (!pos(r.avg_hr) && str(why.hr)) h += '<p class="rn-w">' + esc(str(why.hr)) + '</p>';
    if (!str(r.phrase) && str(why.phrase)) h += '<p class="rn-w">' + esc(str(why.phrase)) + '</p>';
    return h + '</div>';
  }

  function renderTraining(day) {
    var t = day.training, now = ymd(new Date());
    var gym = GY && !(day.date > now) ? GY.entry(day.date === now && t ? GYMUI.planFromText(t.text) : null) : '';
    if (!t || typeof t !== 'object') return gym ? section('train', 'Allenamento', '', [gym]) : '';
    var rows = [];
    if (t.text) {
      var meta = t.done ? '<span class="m">fatto</span>' : t.time ? '<span class="m">' + esc(t.time) + '</span>' : '';
      rows.push('<div class="row' + (t.done ? ' done' : '') + '"><span class="ic">' + (pic(/cors|run/i.test(t.text || t.name || '') ? 'corsa' : 'palestra') || I.weight) +
        '</span><span class="t">' + esc(t.text) + '</span>' + meta + '</div>');
      if (str(t.hint) && overlay().answers['schema:pausa-carico'] !== false) rows.push('<p class="empty tr-n">' + esc(str(t.hint)) + '</p>');
    }
    if (gym) rows.push(gym);
    var mo = renderMonth(t.month, day.date);
    if (mo) rows.push(mo);
    var run = renderRun(t.run, now);
    if (run) rows.push(run);
    return section('train', 'Allenamento', '', rows);
  }

  var BODY_LEVELS = { pronto: 1, attento: 1, leggero: 1 };
  var BODY_LONG_MAX = 4;
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function str(x) { return typeof x === 'string' ? x.trim() : ''; }

  function fmtMin(m) {
    m = Math.round(m);
    if (m < 60) return m + ' min';
    return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + pad(m % 60) : '');
  }

  // Broken data: the row is missing, never an error.
  function bodyRows(body) {
    var rows = [];
    if (!body || typeof body !== 'object') return rows;
    var r = body.ready;
    if (r && typeof r === 'object') {
      if (r.pending === true) rows.push({ icon: 'pulse', text: str(r.text) || 'Dati di stanotte non ancora arrivati', subs: [], muted: true });
      else if (BODY_LEVELS[r.level] === 1) rows.push({ icon: 'pulse', text: 'Recupero: ' + r.level, subs: [str(r.text), str(r.tip)].filter(Boolean) });
    }
    var n = body.night;
    if (n && typeof n === 'object') {
      var p = [];
      if (isNum(n.hours) && n.hours > 0) p.push(num(n.hours) + ' h');
      if (isNum(n.score)) p.push('punteggio ' + Math.round(n.score));
      if (isNum(n.deepMin) && n.deepMin >= 0) p.push('profondo ' + fmtMin(n.deepMin));
      if (isNum(n.remMin) && n.remMin >= 0) p.push('REM ' + fmtMin(n.remMin));
      if (isNum(n.hrv) && n.hrv > 0) p.push('HRV ' + Math.round(n.hrv) + ' ms' + (str(n.hrvWord) ? ' (' + str(n.hrvWord) + ')' : ''));
      if (p.length) rows.push({ icon: 'moon', text: 'Stanotte: ' + p.slice(0, 2).join(' · '), subs: p.length > 2 ? [p.slice(2).join(' · ')] : [] });
    }
    var L = body.long && typeof body.long === 'object' ? body.long : {}, lg = [];
    function o(k) { return L[k] && typeof L[k] === 'object' ? L[k] : null; }
    var v = o('vo2'), f = o('fitness'), h = o('rhr'), hv = o('hrv'), im = o('im'), sl = o('sleep');
    if (v && isNum(v.value)) lg.push({ text: 'VO2max ' + num(v.value), meta: str(v.word) });
    if (f && isNum(f.age)) {
      lg.push({ text: 'Età fitness ' + num(f.age), meta: isNum(f.chrono) ? 'hai ' + Math.round(f.chrono) + ' anni' : '',
        subs: str(f.tip) ? [str(f.tip)] : [] });
    }
    if (h && isNum(h.avg7)) lg.push({ text: 'FC a riposo ' + Math.round(h.avg7), meta: 'media 7 giorni' + (str(h.word) ? ' · ' + str(h.word) : '') });
    if (hv && isNum(hv.value) && !(n && typeof n === 'object' && isNum(n.hrv) && n.hrv > 0)) {
      var band = isNum(hv.low) && isNum(hv.high) ? Math.round(hv.low) + '–' + Math.round(hv.high) : '';
      lg.push({ text: 'HRV ' + Math.round(hv.value) + ' ms', meta: str(hv.word) ? str(hv.word) + (band ? ' (' + band + ')' : '') : band ? 'norma ' + band : '' });
    }
    if (im && isNum(im.total)) lg.push({ text: 'Minuti intensi ' + Math.round(im.total) + (isNum(im.goal) && im.goal > 0 ? ' su ' + Math.round(im.goal) : ''), meta: 'questa settimana' });
    if (sl && isNum(sl.sd)) {
      lg.push({ text: str(sl.word) ? 'Sonno ' + str(sl.word) : 'Orario di letto', meta: 'letto ±' + Math.round(sl.sd) + ' min' +
        (isNum(sl.meanHours) && sl.meanHours > 0 ? ' · ' + num(sl.meanHours) + ' h' : '') });
    }
    lg.slice(0, BODY_LONG_MAX).forEach(function (x) {
      var two = !!(x.subs && x.subs.length);
      rows.push({ icon: 'heart', text: two && x.meta ? x.text + ' · ' + x.meta : x.text, meta: two ? '' : x.meta || '', subs: x.subs || [] });
    });
    return rows;
  }

  var BODY_ICON = [[/^VO2max/, 'corsa'], [/^Età fitness/, 'area-forza'], [/^Minuti intensi/, 'cronometro'], [/^(Sonno|Stanotte)/, 'sonno']];
  function bodyPic(r) { var b = BODY_ICON.filter(function (x) { return x[0].test(r.text); })[0]; return b ? b[1] : 'hp'; }
  function renderBody(day) {
    var rows = bodyRows(day.body).map(function (r) {
      var subs = (r.subs || []).map(function (s) { return '<span class="s">' + esc(s) + '</span>'; }).join('');
      return '<div class="row body' + (r.muted ? ' muted' : '') + '"><span class="ic">' + (pic(bodyPic(r)) || I[r.icon]) + '</span><span class="bt"><span class="t">' +
        esc(r.text) + '</span>' + subs + '</span>' + (r.meta ? '<span class="m">' + esc(r.meta) + '</span>' : '') + '</div>';
    });
    return section('body', 'Corpo', '', rows);
  }

  function renderSchemi(ov) {
    var v = S.brief && S.brief.schemi;
    var rows = arr(v && v.rows).map(function (r) {
      var key = str(r.key), ans = key ? ov.answers[key] : undefined;
      if (!str(r.t) || (ans === false && !/:prima$/.test(key))) return '';
      return '<div class="row sk"><span class="t">' + esc(str(r.t)) + '</span>' + [str(r.v), ans === undefined ? str(r.ask) : ''].filter(Boolean).map(function (x) { return '<span class="s">' + esc(x) + '</span>'; }).join('') +
        (key && ans === undefined ? '<span class="sk-b">' + [[str(r.yes) || 'Sì', 1], [str(r.no) || 'No', 0]].map(function (b) {
          return '<button type="button" class="pill" data-action="decide" data-key="' + esc(key) + '" data-yes="' + b[1] + '">' + esc(b[0]) + '</button>';
        }).join('') + '</span>' : '') + '</div>';
    }).filter(Boolean);
    return section('schemi', 'Schemi', esc(str(v && v.head)), rows);
  }

  var MEALS = [['colazione', 'Colazione'], ['pranzo', 'Pranzo'], ['cena', 'Cena'], ['spuntini', 'Spuntini']];
  function mealLabel(id) { var m = MEALS.filter(function (x) { return x[0] === id; })[0]; return m ? m[1] : 'Pasto'; }
  function mealGuess(h) { return h < 11 ? 'colazione' : h < 16 ? 'pranzo' : h < 19 ? 'spuntini' : 'cena'; }
  function mealField() {
    var pick = S.mealPick || mealGuess(new Date().getHours());
    return '<div class="ml"><label for="meal-text">Scrivi cosa hai mangiato</label><input id="meal-text" type="text" class="ml-in" maxlength="300" autocomplete="off" autocapitalize="sentences"' +
      ' enterkeyhint="send" placeholder="Es. 100 g di riso e una mela" value="' + esc(S.mealDraft) + '"><div class="ml-r"><select id="meal-id" class="fc-sel" aria-label="Pasto">' + MEALS.map(function (m) {
        return '<option value="' + m[0] + '"' + (m[0] === pick ? ' selected' : '') + '>' + m[1] + '</option>';
      }).join('') + '</select><button type="button" class="pill yes" data-action="meal">Manda</button></div></div>';
  }

  function mealRows(meals, today) {
    return meals.map(function (m) {
      return '<div class="row ml-q"><span class="ic">' + (m.pending ? I.clock : I.sent) + '</span><span class="ml-x"><span>' + esc(mealLabel(m.meal) + (m.date && m.date !== today ? ' del ' + shortDate(m.date) : '') + ': ' + m.text) +
        '</span><span class="m">' + (m.pending ? 'In attesa, parte appena c\'è rete' : 'Mandato: il Mac lo legge e ti chiede conferma') + '</span></span></div>';
    });
  }
  function mealSend() {
    var el = $('meal-text'), sel = $('meal-id'), text = String(el ? el.value : S.mealDraft).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!text) { if (el) el.focus(); return; }
    var meal = sel ? sel.value : S.mealPick || mealGuess(new Date().getHours());
    S.mealDraft = ''; S.mealPick = null;
    if (el) { el.value = ''; el.blur(); }
    enqueue({ t: 'meal', text: text, meal: meal, date: ymdPlus(0) }).then(function (rec) {
      toast(rec.status === 'pending' ? 'Salvato, parte appena c\'è rete' : 'Mandato al Mac');
    });
  }
  function renderFood(day) {
    var today = ymd(new Date()), ov = overlay(), here = !(day.date > today);
    var wait = arr(day.proposals).filter(function (p) { return p.kind === 'pasto' && p.key && !ov.decided[p.key]; }).length;
    var top = here ? mealRows(ov.meals, today) : [];
    if (here && wait) top.push('<button type="button" class="row v-go" data-action="goto" data-sec="sec-prop">' + pic('nutrizione') + '<span class="t">' + (wait === 1 ? '1 pasto da confermare' : wait + ' pasti da confermare') + '</span><span class="v-chev" aria-hidden="true">›</span></button>');
    var f = day.food;
    var miss = f && Array.isArray(f.missing) ? f.missing.filter(function (x) { return typeof x === 'string' && x; }) : [];
    return section('food', 'Mangiare', '', miss.map(function (m) {
      return '<div class="row">' + (pic('pasto-' + m.toLowerCase()) || pic(/protein/i.test(m) ? 'proteine' : /kcal/i.test(m) ? 'kcal' : 'nutrizione')) + '<span class="t">' + esc(cap(m)) + '</span></div>';
    }), here ? mealField() + top.join('') : '');
  }

  function renderExams(day) {
    var ex = arr(day.exams).filter(function (x) { return typeof x.days === 'number' && x.days >= 0; })
      .sort(function (a, b) { return a.days - b.days; });
    if (!ex.length) return '';
    var tiles = ex.map(function (x) {
      var big = x.days === 0 ? 'oggi' : String(x.days), u = x.days === 0 ? '' : x.days === 1 ? 'giorno' : 'giorni';
      return '<div class="tile"><div><span class="big">' + big + '</span>' + (u ? '<span class="u">' + u + '</span>' : '') +
        '</div><div class="nm">' + esc(x.name) + '</div></div>';
    });
    return '<section class="sec" id="sec-exams"><h2 class="sec-h"><span>' + pic('esami') + 'Esami</span></h2><div class="tiles">' + tiles.join('') + '</div></section>';
  }

  function renderPeople(day, ov) {
    var rows = arr(day.people).filter(function (p) { return p.name && !ov.people[p.name]; }).map(function (p) {
      return '<div class="row">' + pic('persona') + '<span class="t">' + esc(p.name) + (p.text ? ' <span class="m">' + esc(p.text) + '</span>' : '') +
        '</span><button type="button" class="pill" data-action="person" data-name="' + esc(p.name) + '">Sentito</button></div>';
    });
    return section('people', 'Persone', '', rows);
  }

  function renderProposals(day, ov) {
    var rows = arr(day.proposals).filter(function (p) { return p.key && !ov.decided[p.key]; }).map(function (p) {
      if (p.kind === 'pasto') {
        var open = p.mac === true;
        return '<div class="row ml-prop"><span>' + esc(p.text) + '</span>' + '<span class="ml-btns">' +
          (open ? '' : '<button type="button" class="pill yes" data-action="decide" data-key="' + esc(p.key) + '" data-yes="1">Sì, aggiungi</button>') +
          '<button type="button" class="pill" data-action="decide" data-key="' + esc(p.key) + '" data-yes="0">No' + (open ? ', scarta' : '') + '</button></span></div>';
      }
      return '<div class="row prop"><span class="t">' + esc(p.text) + '</span>' +
        '<button type="button" class="pill yes" data-action="decide" data-key="' + esc(p.key) + '" data-yes="1">Sì</button>' +
        '<button type="button" class="pill" data-action="decide" data-key="' + esc(p.key) + '" data-yes="0">No</button></div>';
    });
    var h = section('prop', 'Proposte', '', rows);
    if (rows.length <= MAX_ROWS || S.open.prop) return h;
    // meals after the fifth row are there too: the food tab shows them all
    var extra = rows.slice(MAX_ROWS).filter(function (r) { return r.indexOf('<div class="row ml-prop">') === 0; }).map(function (r) { return r.replace('ml-prop', 'ml-prop extra'); }).join('');
    return h.replace('<button type="button" class="more"', function (b) { return extra + b; });
  }

  // The proposal as it is now, with the clock of the phone (the Mac may be asleep) and the answers in the queue.
  function brainNow(ov) {
    var b = S.brief && S.brief.brain, c = b && typeof b === 'object' ? b.card : null, now = Date.now(), today = ymd(new Date(now));
    if (!c || typeof c !== 'object' || !str(c.key) || ov.votes[c.key]) return null;
    var st = c.state, yes = ov.answers[c.key], why = str(c.why), mine = st === 'ask' && yes === true;
    if (st === 'ask' && !mine && (yes === false || (isNum(c.end) && now > c.end))) return null;
    if (mine) { st = 'on'; why = c.light ? 'La scheda qui è già più corta' : 'Il Mac la applica appena si accende'; }
    if (st === 'on' && isNum(c.fin) && now >= c.fin) st = 'vote';
    if (st === 'off' && isNum(c.fin) && now >= c.fin) return null;
    if (st === 'vote') {
      if (!isNum(c.fin) || ymd(new Date(c.fin)) !== today) return null;
      why = 'È servito?';
    }
    var t = (st !== 'ask' && str(c.done)) || str(c.title);
    return !BRAIN_BTN[st] || !t ? null : { state: st, key: c.key, icon: str(c.icon), title: c.light === today ? t.replace(/^Domani /, 'Oggi ') : t, why: why };
  }

  var BRAIN_BTN = { ask: [['Sì', 'decide', '1'], ['No', 'decide', '0']], on: [['Annulla', 'brain-vote', 'annulla']], off: [], vote: [['Utile', 'brain-vote', 'utile'], ['Inutile', 'brain-vote', 'inutile']] };
  function renderBrain(ov) {
    var c = shownDay().isToday ? brainNow(ov) : null;
    if (!c) return '';
    return '<section class="sec br" id="sec-cervello" aria-label="Proposta"><div class="br-t">' + (pic(c.icon) || pic('nota')) + '<h2>' + esc(c.title) + '</h2></div>' + (c.why ? '<p class="br-w">' + esc(c.why) + '</p>' : '') +
      (!BRAIN_BTN[c.state].length ? '' : '<div class="br-b">' + BRAIN_BTN[c.state].map(function (x, i) {
        return '<button type="button" class="pill' + (c.state === 'ask' && !i ? ' yes' : '') + '" data-action="' + x[1] + '" data-key="' + esc(c.key) + '" data-' + (x[1] === 'decide' ? 'yes' : 'v') + '="' + x[2] + '">' + x[0] + '</button>';
      }).join('') + '</div>') + '</section>';
  }

  // Is the workout of that day a light one? A yes given here counts at once.
  function lightDay(day) {
    var b = S.brief || {}, c = b.brain && b.brain.card, ov = overlay();
    if (c && c.light === day) {
      if (ov.votes[c.key] === 'annulla') return false;
      if (ov.answers[c.key] || c.state === 'on' || c.state === 'vote') return true;
    }
    return arr(b.days).some(function (d) { return d.date === day && !!d.training && d.training.light === true; });
  }

  function renderRicordi(ov) {
    var b = S.brief && S.brief.brain;
    if (!b || typeof b !== 'object') return '';
    function row(x, sub, v, say) {
      return '<div class="row body"><span class="bt"><span class="t">' + esc(x.text) + '</span>' + (sub ? '<span class="s">' + esc(sub) + '</span>' : '') + '</span>' +
        '<button type="button" class="pill" data-action="brain-vote" data-key="' + esc(x.id) + '" data-v="' + v + '" aria-label="' + esc(say + ': ' + x.text) + '">' + say + '</button></div>';
    }
    var left = function (x) { return str(x.id) && str(x.text) && !ov.votes[x.id]; };
    var rows = arr(b.facts).filter(left).map(function (f) { return row(f, [str(f.effect), str(f.src)].filter(Boolean).join(' · '), 'togli', 'Togli'); })
      .concat(arr(b.off).filter(left).map(function (x) { return row(x, '', 'rimetti', 'Rimetti'); }));
    var nums = (Array.isArray(b.nums) ? b.nums : []).map(str).filter(Boolean).slice(0, 4), more = isNum(b.more) && b.more > 0 ? b.more : 0;
    if (more) nums.unshift(more === 1 ? 'Un altro ricordo sul Mac' : 'Altri ' + more + ' ricordi sul Mac');
    return section('ricordi', 'Cosa so di te', '', rows, rows.length ? '' : '<p class="empty">Ancora niente da ricordare.</p>')
      .replace(/<\/section>$/, function (end) { return nums.map(function (x) { return '<p class="empty br-n">' + esc(x) + '</p>'; }).join('') + '<p class="empty">Per aggiungere un ricordo tocca ＋ e scrivi «Ricorda che…».</p>' + end; });
  }

  function renderInstall() {
    if (!isIOS() || standalone() || S.installLater) return '';
    return '<section class="card" id="install" aria-label="Aggiungi a Home"><ol>' +
      '<li>Tocca Condividi ' + I.share + '</li>' +
      '<li>Scegli Aggiungi alla schermata Home ' + I.plus + '</li>' +
      '<li>Apri 27 OS dalla Home ' + I.home + '</li>' +
      '</ol><button type="button" class="later" data-action="install-later">Più tardi</button></section>';
  }

  function needsPushButton() {
    return pushSupported() && (Notification.permission === 'default' ||
      (Notification.permission === 'granted' && S.push === 'missing'));
  }
  function renderNotify() {
    if (!needsPushButton()) return '';
    return '<button type="button" class="notify" data-action="push"' + (S.pushBusy ? ' disabled' : '') + '>' + (pic('campanella') || I.bell) +
      '<span>Attiva notifiche</span></button>';
  }

  function onOff(a, on, v, label) {
    return '<button type="button" class="sw" role="switch" aria-checked="' + on + '" aria-label="' + label + '" data-action="' + a + '" data-v="' + v + '"></button>';
  }

  // Turned in place, without drawing the page again: the focus stays there.
  function flip(el, on, v) { el.setAttribute('aria-checked', String(on)); el.setAttribute('data-v', v); }
  function glassText() {
    return glassPref() === 'pieno' && glassMq && glassMq.matches ? 'Il telefono chiede meno trasparenza: il vetro resta opaco.' : 'Spento, le sezioni stanno su un fondo pieno, senza trasparenza. Il cielo resta.';
  }

  function renderGlass() {
    var full = glassPref() === 'pieno';
    return '<section class="sec glass-sw" id="sec-vetro" aria-label="Vetro"><div class="row">' + pic('acqua') + '<span class="t">Vetro</span>' + onOff('vetro', full, full ? 'opaco' : 'pieno', 'Vetro') +
      '</div><p class="empty">' + glassText() + '</p></section>';
  }

  // The icon of the iPhone keeps its data for itself: removed, or left without its link, it can no longer send them to the Mac.
  var ICON_KEEP = 'Finché non sono zero non togliere l\'icona dalla Home e non fare un nuovo collegamento sul Mac: andrebbero perse.';

  // stop = without the icon or the link of now something would be lost.
  function gymLeft() {
    if (!GY) return { text: '', stop: false };
    var l = GY.left();
    if (!l) return { text: 'Non riesco a leggere le sedute su questo telefono.', stop: true };
    var n = l.n === 1 ? '1 seduta che il Mac non ha ancora confermato' : l.n + ' sedute che il Mac non ha ancora confermato';
    return { text: !l.n && !l.draft ? 'Sedute non ancora sul Mac: 0.' : (l.n ? cap(n) + (l.draft ? ', più quella in corso' : '') : '1 seduta in corso, ancora solo qui') + '.', stop: l.n > 0 || l.draft };
  }
  function renderSettings() {
    var on = animPref(), g = gymLeft();
    return '<section class="sec glass-sw" id="sec-impost" aria-label="Impostazioni"><div class="row">' + pic('xp') + '<span class="t">Animazioni</span>' + onOff('anim', on, on ? 'no' : 'si', 'Animazioni') +
      '</div><p class="empty">Con «Riduci movimento» del telefono restano ferme.</p>' +
      (g.text ? '<div class="row">' + pic('palestra') + '<span class="im-t">' + esc(g.text) + '</span></div><p class="empty">' + (g.stop ? ICON_KEEP
        : 'Prima di togliere l\'icona dalla Home o di fare un nuovo collegamento sul Mac, controlla che qui ci sia 0 e che sotto il titolo non ci sia niente in attesa: quello che non è arrivato al Mac va perso.') + '</p>' : '') + '</section>';
  }

  // Not linked: what to do, and what never reached the Mac. On the iPhone the new QR code makes another icon, with its own storage,
  // so from this one nothing can leave any more; in another browser the queue starts again with the new link.
  function renderUnpaired() {
    var icon = isIOS() && standalone(), over = S.error === 'unpaired', l = GY && GY.left(), g = gymLeft(), rows = [], other = 0;
    var text = S.pair ? 'Il collegamento non funziona ancora: riprovo tra poco. Se resta così, inquadra di nuovo il QR in Impostazioni, Telefono, sul Mac.'
      : icon ? 'Questa icona non è ' + (over ? 'più ' : '') + 'collegata al Mac. Inquadra il QR in Impostazioni, Telefono, sul Mac, aggiungi la pagina alla schermata Home e poi togli questa icona.'
      : over ? 'Questo telefono non è più abbinato. Inquadra di nuovo il QR in Impostazioni, Telefono, sul Mac.'
      : 'Inquadra il QR in Impostazioni, Telefono, sul Mac.';
    if (g.stop) rows.push('<div class="row">' + pic('palestra') + '<span class="t">' + esc(g.text) + '</span>' + (l && l.n ? '<button type="button" class="pill" data-action="gym-sedute">Vedi</button>' : '') + '</div>');
    S.queue.forEach(function (r) {
      if (r.status !== 'pending' || isGym(r)) return;
      if (r.item && str(r.item.text)) rows.push('<div class="row">' + pic('nota') + '<span class="t">' + esc(r.item.text) + '</span></div>'); else other++;
    });
    if (other) rows.push('<div class="row">' + pic('fare') + '<span class="t">' + (other === 1 ? '1 spunta, abitudine o altra cosa segnata qui' : other + ' tra spunte, abitudini e altre cose segnate qui') + '</span></div>');
    return '<div class="pair"><div class="big">27</div><p>' + text + '</p></div>' + (!rows.length ? '' : section('left', 'Solo su questo telefono', '', rows,
      S.pair ? '' : '<p class="empty">' + (icon ? 'Non risulta sul Mac, e da questa icona non può più partire. Copia quello che ti serve prima di toglierla.'
        : 'Non risulta ancora sul Mac: parte quando inquadri di nuovo il QR con questo browser.') + '</p>'));
  }

  function renderApp() {
    return '<section class="sec glass-sw" id="sec-app" aria-label="App"><div class="row">' + pic('iphone') + '<span class="t">27 OS</span><button type="button" class="pill" data-action="hard-update" aria-label="Aggiorna l\'app">Aggiorna</button></div>' +
      '<p class="empty">Ricarica l\'app dalla rete. Quello che hai scritto qui resta.</p></section>';
  }

  function enter(from) {
    if (typeof MOTION === 'undefined' || !$('gym').hidden) return;
    if (MOTION.enter($('main'), { on: animPref(), phone: true, from: from || 0 })) S.animEnd = Date.now() + MOTION.PRESET.phone.total + 160;
  }

  function typing() { var a = document.activeElement; return !!(a && a.closest && a.closest('#main') && a.matches('input,select')); }
  function renderLater(ms) { setTimeout(function () { if (S.later && !typing()) { S.later = false; render(true); } }, ms); }

  // soft = data that arrived on its own: it waits for the end of the typing or of the entrance.
  function render(soft) {
    var main = $('main');
    if (soft === true && S.ready) {
      var left = S.animEnd - Date.now();
      if (typing()) { S.later = true; return; }
      if (left > 0 && left < 2000) { S.later = true; renderLater(left); return; }
    }
    S.later = false;
    $('switch').hidden = !(paired() && S.brief && hasTomorrow());
    dockBar();
    paintAnswer();
    if (!paired()) {
      $('date').innerHTML = '';
      $('status').textContent = '';
      dockPaint();
      main.innerHTML = renderUnpaired();
      return;
    }
    var shown = shownDay(), day = shown.day;
    renderDate(day);
    renderStatus(shown);
    Array.prototype.forEach.call(document.querySelectorAll('#switch button'), function (b) {
      b.setAttribute('aria-selected', String(+b.getAttribute('data-view') === S.view));
    });
    var ov = overlay(), h = renderInstall() + renderNotify();
    dockPaint(ov);
    if (!day) {
      h += '<p class="empty" data-d="oggi agenda studio corpo cibo">' + (S.error === 'empty' ? 'Il Mac non ha ancora mandato il briefing.'
        : S.error === 'key' ? 'Il Mac non ha ancora mandato il briefing con questo collegamento. Apri 27 OS sul Mac e aspetta un minuto. Se resta così, inquadra di nuovo il QR.'
        : S.offline ? 'Senza rete e senza un briefing salvato.' : 'Carico il briefing…') + '</p>';
      h += renderCaptures(ov);
      if (GY) h += section('train', 'Allenamento', '', [GY.entry(null)]);
      h += renderFood({}) + renderGlass() + renderSettings() + renderApp();
      main.innerHTML = dockOf(h, false);
      return;
    }

    // the rest of the page first, so the rows of the cards know which sections are there
    var cards = hasCards(shown);
    var rest = renderTodo(day, shown.isToday, ov) + (cards ? '' : renderAgenda(day)) + (shown.isToday ? renderFocus(day, ov) : '') + renderStudy(day) +
      renderTraining(day) + (shown.isToday ? renderBody(day) : '') + renderFood(day) + (shown.isToday || shown.stale ? renderSchemi(ov) : '') + (cards ? '' : renderExams(day)) + (cards && vedeGente(day) ? '' : renderPeople(day, ov)) +
      renderProposals(day, ov) + (shown.isToday || shown.stale ? renderCaptures(ov) : '') + renderRicordi(ov) + renderGlass();
    rest += renderSettings() + renderApp();
    h += S.brainHtml = renderBrain(ov);
    S.secs = {}; S.tom = hasTomorrow();
    rest.replace(/<section class="[^"]*" id="(sec-[a-z]+)"/g, function (m, id) { S.secs[id] = true; return m; });
    S.vitaHtml = cards ? dockOf(renderVita(day, ov), true) : '';
    h = dockOf(h + renderLine(day, shown.isToday), cards) + S.vitaHtml + dockOf((cards ? renderGiorno(day, ov) : '') + rest, cards);
    h += dockEmpty(h, shown.isToday ? 'oggi' : shown.stale ? 'quel giorno' : 'domani');
    // a field in use keeps focus and cursor when the page is drawn again
    var af = document.activeElement, hk = af && af.getAttribute ? af.getAttribute('data-hab') : null, mk = !!af && af.id === 'meal-text', pos = hk || mk ? af.selectionStart : 0;
    main.innerHTML = h;
    if (hk) Array.prototype.forEach.call(main.querySelectorAll('[data-hab]'), function (el) {
      if (el.getAttribute('data-hab') === hk) { el.focus({ preventScroll: true }); el.setSelectionRange(pos, pos); }
    });
    if (mk && $('meal-text')) { $('meal-text').focus({ preventScroll: true }); $('meal-text').setSelectionRange(pos, pos); }
    tickPop();
    S.drawn = drawKey();
    if (!S.ready) { S.ready = true; document.documentElement.setAttribute('data-ready', '1'); enter(); }
  }

  function tickPop() {
    var p = S.pop, t = p ? Date.now() - p.at : 0;
    if (!p || t > 380 || typeof MOTION === 'undefined' || !MOTION.allowed(animPref())) { S.pop = null; return; }
    Array.prototype.forEach.call(document.querySelectorAll('.done .tick'), function (b) {
      if (b.getAttribute('data-id') !== p.id || !b.animate) return;
      b.firstElementChild.animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.14)', offset: .55 }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.32,.72,0,1)' }).currentTime = t;
    });
  }

  var toastTimer = 0;
  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  function pushKey() {
    return fetch('/api/push/vapid', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('vapid');
      return r.json();
    }).then(function (j) {
      if (!j || !j.key) throw new Error('vapid');
      return b64uToBytes(j.key);
    });
  }

  // A push service refuses the notices signed with a key other than the one of the subscription (RFC 8292).
  function madeFor(s, key) {
    var k = s.options && s.options.applicationServerKey;
    return !k || bytesToB64u(k) === bytesToB64u(key);
  }

  // With the permission given: makes the subscription if it is missing or if the Worker has another key (setup.sh
  // --new-push-keys), and sends it to the Worker when it is new or every 12 hours, because the Worker may have lost it. If the
  // browser refuses, because it wants a touch, the button «Attiva notifiche» tries again.
  function syncPush(force) {
    if (!S.pair || !pushSupported() || Notification.permission !== 'granted') return Promise.resolve(false);
    var sub;
    // the push service sometimes does not answer
    var late = new Promise(function (resolve, reject) { setTimeout(function () { reject(new Error('timeout')); }, 10000); });
    return Promise.race([late, navigator.serviceWorker.ready]).then(function (reg) {
      function subscribe(key) {
        force = true;
        return Promise.race([late, reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })]);
      }
      return reg.pushManager.getSubscription().then(function (s) {
        if (!s) return pushKey().then(subscribe);
        return pushKey().then(function (key) {
          return madeFor(s, key) ? s : s.unsubscribe().then(function () { return subscribe(key); });
        }, function () { return s; }); // key not known now: what is there stays
      });
    }).then(function (s) {
      sub = s.toJSON();
      return kvGet('pushSync').catch(function () { return null; });
    }).then(function (rec) {
      if (!force && rec && rec.endpoint === sub.endpoint && Date.now() - rec.at < DAY_MS / 2) return true;
      return api('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub) }).then(function (r) {
        if (!r.ok) throw new Error('subscribe');
        return kvSet('pushSync', { endpoint: sub.endpoint, at: Date.now() });
      }).then(function () { return true; });
    }).then(function () { S.push = 'ok'; return true; }, function () { S.push = 'missing'; return false; });
  }
  function enablePush() {
    if (S.pushBusy) return;
    S.pushBusy = true;
    // iOS wants the request inside the touch
    Promise.resolve(Notification.requestPermission()).then(function (perm) {
      if (perm !== 'granted') { S.push = 'missing'; return null; }
      return syncPush(true).then(function (ok) { toast(ok ? 'Notifiche attive' : 'Notifiche non attivate'); });
    }).catch(function () { toast('Notifiche non attivate'); })
      .then(function () { S.pushBusy = false; render(); });
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (/^gym-/.test(a) && typeof MOTION !== 'undefined') MOTION.cancel($('main'));
    if (a === 'gym-open') { if (GY) GY.open(el.getAttribute('data-plan')); return; }
    if (a === 'gym-sedute') { if (GY) GY.open(null, 'sedute'); return; }
    if (a === 'hard-update') { hardUpdate(el); return; }
    if (a === 'line') {
      S.lineOpen = !S.lineOpen; render();
      var pl = document.querySelector('.plan');
      if (pl && pl.animate && typeof MOTION !== 'undefined' && MOTION.allowed(animPref())) pl.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.32,.72,0,1)' });
      return;
    }
    if (a === 'dock') {
      var v = el.getAttribute('data-dock');
      if (v !== S.dock) dockOpen(v); else window.scrollTo({ top: 0, behavior: typeof MOTION !== 'undefined' && MOTION.allowed(animPref()) ? 'smooth' : 'auto' });
      return;
    }
    if (a === 'settings') { dockOpen(S.dock === 'impostazioni' ? S.back : 'impostazioni'); return; }
    if (a === 'view') { var was = S.view; S.view = +el.getAttribute('data-view') || 0; S.scroll = {}; render(); window.scrollTo(0, 0); if (S.view !== was) enter(S.view > was ? 1 : -1); }
    else if (a === 'tick') {
      var on = el.getAttribute('data-done') !== '1';
      S.pop = on ? { id: el.getAttribute('data-id'), at: Date.now() } : null;
      enqueue({ t: 'tick', id: el.getAttribute('data-id'), done: on });
    }
    else if (a === 'habit') enqueue({ t: 'habit', id: el.getAttribute('data-id'), date: el.getAttribute('data-date'), v: el.getAttribute('data-done') !== '1' });
    else if (a === 'habit-num') habitSave(el.getAttribute('data-id'), el.getAttribute('data-date'));
    else if (a === 'meal') mealSend();
    else if (a === 'person') enqueue({ t: 'person', name: el.getAttribute('data-name') });
    else if (a === 'decide') enqueue({ t: 'decide', key: el.getAttribute('data-key'), yes: el.getAttribute('data-yes') === '1' });
    else if (a === 'brain-vote') brainVote(el.getAttribute('data-key'), el.getAttribute('data-v'));
    else if (a === 'ans-close') { S.ans.shift(); paintAnswer(true); }
    else if (a === 'ans-mac') askMac(S.ans[0]);
    else if (a === 'ans-save') { var lost = S.ans.shift(); paintAnswer(true); capture(lost.q); }
    else if (a === 'more') { S.open[el.getAttribute('data-sec')] = true; render(); }
    else if (a === 'goto') goTo(el.getAttribute('data-sec'));
    else if (a === 'giorno') { S.open.giorno = !S.open.giorno; render(); var gm = document.querySelector('.gi-miss'); if (gm) gm.focus({ preventScroll: true }); }
    else if (a === 'write') { if (S.write && el.id === 'add') writeClose(); else writeOpen(); }
    else if (a === 'install-later') { S.installLater = true; kvSet('installLater', true); render(); }
    else if (a === 'push') enablePush();
    else if (a === 'fc-start') fcStart();
    else if (a === 'fc-pause') fcPause();
    else if (a === 'fc-stop') fcStop();
    else if (a === 'move') moveOne(el.getAttribute('data-id'), el.getAttribute('data-to'));
    else if (a === 'move-all') moveAll();
    else if (a === 'vetro') {
      try { localStorage.setItem('ab:vetro', el.getAttribute('data-v') === 'opaco' ? 'opaco' : 'pieno'); } catch (err) { /* only for this time */ }
      glassApply(); flip(el, glassPref() === 'pieno', glassPref() === 'pieno' ? 'opaco' : 'pieno');
      el.closest('section').querySelector('.empty').textContent = glassText();
    }
    else if (a === 'anim') {
      try { localStorage.setItem('ab:animazioni', el.getAttribute('data-v') === 'no' ? 'no' : 'si'); } catch (err) { /* only for this time */ }
      if (typeof MOTION !== 'undefined') MOTION.cancel();
      flip(el, animPref(), animPref() ? 'no' : 'si');
    }
  });

  // The redraw that was waiting. Not at once: the touch that took the focus away must first reach its button.
  document.addEventListener('focusout', function () { if (S.later) renderLater(400); });

  function moveOne(id, to) {
    if (!id) return;
    var tm = to === 'tomorrow';
    enqueue({ t: 'move', id: id, date: ymdPlus(tm ? 1 : 0) }).then(function (rec) {
      toast((tm ? 'Spostata a domani' : 'Spostata a oggi') + (rec.status === 'pending' ? ', parte appena c\'è rete' : ''));
    });
  }
  function moveAll() {
    var shown = shownDay(), day = shown.day;
    if (!day || !shown.isToday) return;
    var ov = overlay(), ids = arr(day.todo).filter(function (t) {
      return t.movable === true && !t.done && +t.late > 0 && !ov.moves[t.id] && !(ov.ticks[t.id] && ov.ticks[t.id].done);
    }).map(function (t) { return t.id; });
    if (!ids.length) return;
    var date = ymdPlus(0);
    Promise.all(ids.map(function (id) { return enqueue({ t: 'move', id: id, date: date }); })).then(function () {
      toast(ids.length === 1 ? 'Spostata a oggi' : ids.length + ' spostate a oggi');
    });
  }

  var BRAIN_SAID = { utile: 'Segnato: utile', inutile: 'Segnato: inutile', annulla: 'Annullato', togli: 'Dimenticato', rimetti: 'Rimesso com\'era' };
  function brainVote(key, v) {
    if (!key || !BRAIN_SAID[v]) return;
    enqueue({ t: 'vote', key: key, v: v }).then(function (rec) { toast(BRAIN_SAID[v] + (rec.status === 'pending' ? ', parte appena c\'è rete' : '')); });
  }

  // A notice with a question leads to its card. The Mac sends the briefing before the notice, so read it again first.
  function noticeOpen(id) {
    if (!/^(?:plan|fact)-/.test(id)) { refresh(); return; }
    S.view = 0; S.scroll = {};
    dockOpen('oggi'); render(); window.scrollTo(0, 0);
    refresh().then(function () { goTo('sec-cervello'); });
  }

  function habitSave(id, date) {
    var k = id + '|' + date, t = String(S.habDraft[k] || '').replace(',', '.').replace(/[^0-9.]/g, ''), v = parseFloat(t);
    if (!(v >= 20 && v <= 400)) { toast('Controlla il numero'); return; }
    delete S.habDraft[k];
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    enqueue({ t: 'habit', id: id, date: date, v: Math.round(v * 10) / 10 });
  }
  document.addEventListener('input', function (e) {
    var k = e.target && e.target.getAttribute ? e.target.getAttribute('data-hab') : null;
    if (k) S.habDraft[k] = e.target.value;
    if (e.target && e.target.id === 'meal-text') S.mealDraft = e.target.value;
  });
  document.addEventListener('keydown', function (e) {
    var k = e.key === 'Enter' && e.target && e.target.getAttribute ? e.target.getAttribute('data-hab') : null;
    if (k) { e.preventDefault(); habitSave(k.split('|')[0], k.split('|')[1]); }
    if (e.key === 'Enter' && !e.isComposing && e.target && e.target.id === 'meal-text') { e.preventDefault(); mealSend(); }
  });
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'fc-subject') S.fcSubject = e.target.value;
    if (e.target && e.target.id === 'meal-id') S.mealPick = e.target.value;
  });

  $('capture').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('capture-text'), text = input.value.replace(/\s+/g, ' ').trim();
    if (!text) return;
    input.value = '';
    if (askNow(text)) { writeClose(); return; }
    input.focus();
    capture(text);
  });
  function capture(text) {
    enqueue({ t: 'capture', text: text.slice(0, 2000) }).then(function (rec) {
      toast(rec.status === 'pending' ? 'Salvata, parte appena c\'è rete' : 'Mandata al Mac');
    });
  }

  // Focus lost with nothing written: the tabs come back. Not at once: Safari takes the focus away before the touch reaches "Invia".
  $('capture').addEventListener('focusout', function () {
    setTimeout(function () { if (S.write && !$('capture').contains(document.activeElement) && !$('capture-text').value.trim()) writeClose(); }, 150);
  });
  $('capture').addEventListener('keydown', function (e) { if (e.key === 'Escape') { writeClose(); $('add').focus(); } });

  // Touching ✕ or "Invia" does not take the focus away from the field, so the keyboard stays still.
  $('dock').addEventListener('mousedown', function (e) { if (S.write && e.target.closest('#add,.send')) e.preventDefault(); });

  function wake() {
    gymSync().then(flush).then(refresh);
    var before = S.push;
    syncPush(false).then(function () { if (S.push !== before) render(true); });
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') wake(); });
  window.addEventListener('online', wake);
  setInterval(function () { if (document.visibilityState === 'visible') wake(); }, REFRESH_MS);

  function drawKey() { var d = new Date(); return ymd(d) + (d.getHours() >= 18 ? 'e' : ''); }

  // Every 30 seconds: the sky, the line of the day and the cards that follow the clock. Everything else is drawn again only when
  // the day changes or at 18, when the evening row appears.
  function moveNeedle() {
    if (document.visibilityState !== 'visible') return;
    skyPaint();
    if (!S.brief) return;
    if (S.queue.some(function (r) { return r.item && r.item.t === 'ask' && Date.now() - r.at < ASK_WAIT_MS; })) flush().then(refresh);
    if (drawKey() !== S.drawn) { render(true); return; }
    if (S.brief.brain && renderBrain(overlay()) !== S.brainHtml) { render(true); return; }
    var shown = shownDay(), el = document.querySelector('#main .line');
    var vEl = document.getElementById('sec-vita');
    if (shown.day && shown.isToday && vEl) {
      var vh = dockOf(renderVita(shown.day, overlay()), true);
      if (vh !== S.vitaHtml) { vEl.outerHTML = vh; S.vitaHtml = vh; }
    }
    if (!shown.day || !el) return;
    var html = dockOf(renderLine(shown.day, shown.isToday), hasCards(shown));
    if (el.outerHTML !== html) el.outerHTML = html;
  }
  setInterval(moveNeedle, 30 * 1000);

  // "Aggiorna": removes service worker and cached files, then loads the page again. Link, briefing and queue stay in IndexedDB.
  function hardUpdate(el) {
    if (GY && GY.busy()) { toast('Seduta in corso: aggiorna dopo averla terminata'); return; }
    if (el) { el.disabled = true; el.textContent = 'Aggiorno…'; }
    var jobs = [];
    if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
    }
    if (window.caches && caches.keys) {
      jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('os27-shell-') === 0; }).map(function (k) { return caches.delete(k); })); }));
    }
    Promise.all(jobs).catch(function () {}).then(function () { location.replace('/?u=' + Date.now()); });
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').then(function (reg) {
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}); });
    }).catch(function () {});
    // a new version is active: load the page again, once, and never during a workout
    var hadCtl = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadCtl || reloaded) { hadCtl = true; return; }
      if (GY && GY.busy()) { S.reloadLater = true; return; }
      reloaded = true; location.reload();
    });
    // a notice was touched while the app was open (sw.js)
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && typeof e.data.notice === 'string') noticeOpen(e.data.notice); });
  }

  var GY = typeof GYMUI === 'undefined' ? null : GYMUI.create({ el: $('gym'), strip: $('gym-strip'), behind: [$('app'), $('dock')],
    kvGet: kvGet, kvPut: kvPut, hasBrief: function () { return !!S.brief; }, linked: function () { return !!S.pair; }, sync: gymSync, changed: function () { render(); }, motion: animPref, pic: pic, light: lightDay,
    idle: function () { if (S.reloadLater) location.reload(); } });

  if (typeof MOTION !== 'undefined') MOTION.attachTips(document);

  // Downloads the small photos of the exercises once, four at a time: there may be no signal in the gym.
  function keepPhotos() {
    var sw = navigator.serviceWorker, ids = typeof GYM_PHOTOS !== 'undefined' ? Object.keys(GYM_PHOTOS) : [];
    if (!sw || !sw.controller || !window.caches || !ids.length) return;
    caches.open('os27-photos-1').then(function (c) { return c.keys(); }).then(function (have) {
      var got = {};
      have.forEach(function (r) { got[new URL(r.url).pathname] = 1; });
      var left = ids.map(function (id) { return '/ex/' + id + '.webp'; }).filter(function (u) { return !got[u]; });
      (function next() {
        var four = left.splice(0, 4);
        if (four.length) Promise.all(four.map(function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); }); })).then(next, function () {});
      })();
    }).catch(function () {});
  }
  setTimeout(keepPhotos, 2500);
  // Without this, Safari does not show :active on touch.
  document.addEventListener('touchstart', function () {}, { passive: true });

  function start() {
    try { var dk = sessionStorage.getItem('ab:dock'); if (dk === 'impostazioni' || DOCK.some(function (x) { return x[0] === dk; })) S.dock = dk; } catch (e) { /* start from the first tab */ }
    return Promise.all([loadPair(), qAll().catch(function () { return []; }), kvGet('installLater').catch(function () { return false; }),
      kvGet('focus').catch(function () { return null; }), GY ? GY.load() : null])
      .then(function (r) {
        S.pair = r[0];
        S.queue = Array.isArray(r[1]) ? r[1] : [];
        if (newLink) sendAgain();
        S.installLater = r[2] === true;
        var f = r[3];
        if (f && typeof f === 'object' && typeof f.start === 'number' && isFinite(f.start)) { S.focus = f; fcLoop(); }
        render();
        if (!S.pair) return null;
        // the saved copy first, then the network
        return kvGet('env').then(function (env) { return env ? useEnvelope(env).then(function () { render(true); }) : null; })
          .catch(function () {}).then(wake);
      });
  }

  // Used by the browser checks in phone/tools.
  window.os27 = { state: S, gym: GY, dock: function (v) { if (v) dockOpen(v); return S.dock; }, refresh: refresh, flush: flush, moveNeedle: moveNeedle, ready: start().catch(function (e) { S.error = 'bad'; render(); throw e; }) };
})();
