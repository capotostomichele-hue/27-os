/*
 * The workout screen of the phone (global GYMUI). The rules (sets, records, plans) are in gym.js; IndexedDB, queue and
 * encryption stay in app.js, which passes them to GYMUI.create.
 *
 * - The screen lives in #gym, outside #main: a new briefing never draws it again, onBlock() only updates the data.
 * - Every confirmed set and every changed number is saved before the screen is drawn. Only the touched row is updated.
 * - A workout leaves the queue only when `gym.got` of the briefing confirms its id and revision: see syncPlan.
 * - Workouts, draft and plans are written one at a time (serial), each from the state of that moment.
 *
 * In IndexedDB (store "kv"):
 *   gym:draft     { d: draft, rest: { from, end, i, j } | null, snooze: ms } | null
 *   gym:sessions  { list: [workouts and tombstones, 60 at most plus those not confirmed], ok: { id: revision confirmed by the Mac } }
 *   gym:cfg       { plans, cat, dirty: { plans?, cat? } }  dirty = changed here before knowing what the Mac has
 *   gym:mac       last `gym` block of the briefing, without `recent`
 *
 * create(o) -> { load, onBlock, sync, forget, open, close, busy, entry, tick, state, left }
 *   o = { el, strip, behind: [elements under the screen], kvGet, kvPut({key: value, …}) in one transaction, hasBrief(), linked(),
 *         sync(), changed(), idle(), pic(icon), motion(), light(day): true when the workout of that day is a light one }
 */
(function (root, GYM) {
  'use strict';

  var HOUR = 3600000, DAY = 24 * HOUR, MAX_KEEP = 60, WINDOW = GYM.LIMITS.got, SHOW = 30;
  var GG = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
  var GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function copy(o, x) { return Object.assign({}, o, x); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Does the draft have confirmed sets that the workout does not have, or with other numbers?
  function beyond(d, s) {
    var n = {};
    function each(x, f) { x.ex.forEach(function (e) { e.s.forEach(function (t) { if (t.length < 4 || t[3] > 0) f([e.e, t[0], t[1], t[2]].join('|')); }); }); }
    each(s, function (k) { n[k] = (n[k] || 0) + 1; });
    var more = false;
    each(d, function (k) { if (n[k] > 0) n[k]--; else more = true; });
    return more;
  }

  // What is in IndexedDB, even broken or missing, as a valid state.
  function normState(raw) {
    raw = isObj(raw) ? raw : {};
    var c = isObj(raw.cfg) ? raw.cfg : {}, ss = isObj(raw.sessions) ? raw.sessions : {}, dr = isObj(raw.draft) ? raw.draft : {};
    var cat = GYM.normCat(c.cat), d = GYM.normDraft(dr.d, cat), r = dr.rest, ok = {};
    var list = GYM.mergeSessions(arr(ss.list).map(function (s) { return GYM.normSession(s, cat); }).filter(Boolean), []);
    // the same workout as a draft and in the list: the draft stays only if it has something more
    var twin = d && list.filter(function (s) { return s.id === d.id; })[0];
    if (twin && !twin.del && (d.rev > twin.rev || beyond(d, twin))) {
      d.rev = Math.max(d.rev, twin.rev + 1);
      list = list.filter(function (s) { return s !== twin; });
    } else if (twin) d = null;
    list.forEach(function (s) { if (isObj(ss.ok) && ss.ok[s.id] > 0) ok[s.id] = ss.ok[s.id]; });
    return { sessions: list, ok: ok, mac: isObj(raw.mac) ? raw.mac : null, draft: d,
      cfg: { plans: GYM.normPlans(c.plans), cat: cat, dirty: isObj(c.dirty) ? c.dirty : {} },
      rest: d && isObj(r) && r.end > 0 && r.from > 0 ? { from: r.from, end: r.end, i: -1, j: -1 } : null, snooze: d && dr.snooze > 0 ? dr.snooze : 0 };
  }

  // A `gym` block of the briefing into the state: the changed fields, or null if there is no block (nothing is deleted then).
  function mergeBlock(st, b, now) {
    if (!isObj(b) || !isObj(b.got)) return null;
    var mac = copy(st.mac || {}), cfg = copy(st.cfg, { dirty: copy(st.cfg.dirty) }), rev = isObj(b.cfgRev) ? b.cfgRev : {}, ok = {};
    ['n', 'plans', 'cat', 'last', 'best'].forEach(function (k) { if (b[k] != null) mac[k] = b[k]; });
    mac.got = b.got; mac.cfgRev = { plans: +rev.plans || 0, cat: +rev.cat || 0 };
    ['plans', 'cat'].forEach(function (k) {
      if (isObj(b[k])) cfg[k] = GYM.newest(cfg[k], k === 'cat' ? GYM.normCat(b[k]) : GYM.normPlans(b[k]));
      // changed here without knowing what the Mac had: if the Mac has nothing newer, it goes now
      if (cfg.dirty[k] && !(mac.cfgRev[k] > cfg[k].rev)) {
        if (cfg[k].rev === st.cfg[k].rev) cfg[k] = copy(cfg[k], { rev: GYM.nextRev(cfg[k].rev, now) });
        delete cfg.dirty[k];
      }
    });
    var recent = arr(b.recent).map(function (s) { return GYM.normSession(s, cfg.cat); }).filter(Boolean);
    var all = GYM.mergeSessions(st.sessions, recent).slice().reverse();
    // among the most recent ones `got` decides; for the others the old confirmation stays
    all.forEach(function (s, i) {
      var r = b.got[s.id] > 0 ? b.got[s.id] : i >= WINDOW ? st.ok[s.id] : 0;
      if (r > 0) ok[s.id] = r;
    });
    var list = GYM.mergeSessions(all, [], { max: MAX_KEEP, got: ok });
    Object.keys(ok).forEach(function (id) { if (!list.some(function (s) { return s.id === id; })) delete ok[id]; });
    return { mac: mac, cfg: cfg, sessions: list, ok: ok };
  }
  function itemKey(it) { return !isObj(it) ? '' : it.t === 'gym' && isObj(it.s) ? 'gym:' + it.s.id : it.t === 'gymcfg' ? 'gymcfg:' + it.part : ''; }
  function itemRev(it) { return it.t === 'gym' ? it.s.rev : it.c.rev; }

  // What the Mac is missing, against the queue as it is: { add: [{ item, n }], drop: [records], ok, big: [id], refused: [id], back: [workouts] }.
  // back = workouts found only in the queue: they return to the list. A record sent (or refused) more than a day ago is made again
  // with a new id; after three rounds without a newer briefing (Mac switched off) only once a week, not to fill the inbox.
  function syncPlan(st, queue, now, generated) {
    var got = st.mac && isObj(st.mac.got) ? st.mac.got : {}, cfgRev = st.mac && isObj(st.mac.cfgRev) ? st.mac.cfgRev : {};
    var out = { add: [], drop: [], ok: copy(st.ok), big: [], refused: [], back: [] }, by = {}, want = {}, here = {};
    arr(queue).forEach(function (r) { var k = itemKey(r.item); if (k) (by[k] = by[k] || []).push(r); });
    st.sessions.forEach(function (s) { here[s.id] = s.rev; });
    arr(queue).forEach(function (r) {
      var s = itemKey(r.item).indexOf('gym:') === 0 ? GYM.normSession(r.item.s, st.cfg.cat) : null;
      if (!s) return;
      if (st.draft && st.draft.id === s.id) want['gym:' + s.id] = true;
      else if (here[s.id] ? s.rev > here[s.id] : !(got[s.id] >= s.rev)) out.back.push(s);
    });
    var sessions = out.back.length ? GYM.mergeSessions(st.sessions, out.back) : st.sessions;
    function need(key, rev, make) {
      want[key] = true;
      var same = null, L = by[key] || [];
      L.forEach(function (r) { if (!same && itemRev(r.item) === rev) same = r; else out.drop.push(r); });
      var n = same ? +same.n || 1 : 0;
      if (same) {
        var at = same.sentAt || same.at, wait = n <= 3 || generated > at ? DAY : 7 * DAY;
        if (same.status === 'refused' && key.indexOf('gym:') === 0) out.refused.push(key.slice(4));
        if (same.status === 'pending' || now - at <= wait) return;
        out.drop.push(same);
      }
      var it = make();
      if (it.ok) out.add.push({ item: it.item, n: n + 1 }); else out.big.push(key);
    }
    var newest = sessions.slice().reverse();
    var miss = GYM.pending(sessions, got);
    newest.slice(WINDOW).forEach(function (s) {
      // outside the window of `got` the Mac cannot confirm them any more: it is enough that they left and that the Mac worked after that
      if (out.ok[s.id] >= s.rev) return;
      if ((by['gym:' + s.id] || []).some(function (r) { return r.status === 'sent' && itemRev(r.item) === s.rev && generated > r.sentAt + HOUR; })) { out.ok[s.id] = s.rev; return; }
      miss.push(s);
    });
    miss.reverse().forEach(function (s) { need('gym:' + s.id, s.rev, function () { return GYM.sessionItem(s, now); }); });
    ['plans', 'cat'].forEach(function (k) {
      var c = st.cfg[k];
      if (!(c.rev > (cfgRev[k] || 0)) || st.cfg.dirty[k]) return;
      if (st.draft) { want['gymcfg:' + k] = true; return; } // never during a workout
      need('gymcfg:' + k, c.rev, function () { return GYM.cfgItem(k, c, now); });
    });
    Object.keys(by).forEach(function (k) { if (!want[k]) out.drop = out.drop.concat(by[k]); });
    return out;
  }

  function leftOf(st) { return { n: st.sessions.filter(function (s) { return !(st.ok[s.id] >= s.rev); }).length, draft: !!st.draft }; }

  // "Push · Corsa facile" -> "push"; anything else -> null, the plan is chosen by hand.
  function planFromText(t) { var m = /(?:^|[^a-z])(push|pull|legs)(?![a-z])/i.exec(String(t || '')); return m ? m[1].toLowerCase() : null; }

  // Replaces exercise i. The sets already confirmed stay with the old one, and the new one goes right after it.
  function replaceEx(ex, i, row) {
    var x = ex[i], done = x.s.filter(function (s) { return s[3] > 0; }), out = ex.slice(), n = { e: row.e, s: row.s }, m = GYM.members(ex, i), at = i;
    if (!done.length) { if (x.g != null) n.g = x.g; out[i] = n; }
    else {
      out[i] = copy(x, { s: done });
      if (m.length > 1 && m.length < 4) { n.g = x.g; at = i + 1; } else at = m[m.length - 1] + 1;
      out.splice(at, 0, n);
    }
    return { ex: GYM.normGroups(out), i: at };
  }

  // The set shown in "ultima": the heaviest of the normal ones, then the one with more repetitions.
  function topSet(sets) {
    var w = arr(sets).filter(function (s) { return s[2] !== 1; });
    return (w.length ? w : arr(sets)).reduce(function (b, s) {
      return !b || (s[0] || 0) > (b[0] || 0) || ((s[0] || 0) === (b[0] || 0) && s[1] > b[1]) ? s : b;
    }, null);
  }
  function clockText(ms) {
    var t = Math.floor(Math.max(0, ms) / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60;
    return (h ? h + ':' + pad(m) : String(m)) + ':' + pad(t % 60);
  }
  function restText(rest, now) { return !rest ? '' : now >= rest.end ? 'Recupero finito' : 'Recupero ' + clockText(Math.ceil((rest.end - now) / 1000) * 1000); }
  function dateOf(day) { return new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)); }
  function shortDay(day) { var d = dateOf(day); return GG[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1); }

  function dayText(day, today) {
    if (day === today) return 'di oggi';
    var d = dateOf(day);
    return day < today && day >= GYM.addDays(today, -6) ? 'di ' + GIORNI[d.getDay()] : 'del ' + d.getDate() + '/' + (d.getMonth() + 1);
  }
  function countAll(ex) { return ex.reduce(function (n, x) { return n + x.s.length; }, 0); }

  var PURE = { normState: normState, mergeBlock: mergeBlock, syncPlan: syncPlan, itemKey: itemKey, planFromText: planFromText, replaceEx: replaceEx, leftOf: leftOf,
    topSet: topSet, clockText: clockText, restText: restText, dayText: dayText };

  // Suggested exercises, offered with one touch while a plan is almost empty.
  var TIP_MIN = 3, TIP_SETS = 3;
  var SOFT = 'cubic-bezier(.22,1,.36,1)', SHEET = 'cubic-bezier(.32,.72,0,1)';
  var DEPTH = { inizio: 0, seduta: 1, picker: 2, nuovo: 3, sfoltisci: 3, sedute: 1, dettaglio: 2 };
  var OK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.7 2.7 5.3-5.8"/></svg>';

  function create(o) {
    var st = normState(null), el = o.el, doc = el.ownerDocument;
    var G = { open: false, scr: '', arg: null, next: null, edit: null, ed: null, top: 0, sheet: null, bad: false, badRead: false, noWake: false, saving: false, big: [], refused: [], P: null, asks: [] };
    var now = function () { return Date.now(); };
    el.innerHTML = '<div class="g-main"><header class="g-head"></header><div class="g-prog" aria-hidden="true" hidden><i></i></div><p class="g-warn" role="alert" hidden></p><div class="g-body"></div>' +
      '<footer class="g-foot"><div class="g-rest" hidden><i class="g-rest-b" aria-hidden="true"></i><span class="g-rest-t" role="timer" aria-live="off"></span>' +
      '<button type="button" class="pill" data-g="rest" data-n="-15" aria-label="Recupero: 15 secondi in meno">−15</button>' +
      '<button type="button" class="pill" data-g="rest" data-n="15" aria-label="Recupero: 15 secondi in più">+15</button>' +
      '<button type="button" class="pill" data-g="rest-end">Salta</button></div><div class="g-acts"></div></footer></div>' +
      '<div class="g-over" hidden><div class="g-sheet" role="dialog" aria-modal="true" tabindex="-1"></div></div><p class="g-toast" aria-live="polite"></p>';
    function q(s) { return el.querySelector(s); }
    function all(s) { return Array.prototype.slice.call(el.querySelectorAll(s)); }
    var $main = q('.g-main'), $head = q('.g-head'), $warn = q('.g-warn'), $body = q('.g-body'), $foot = q('.g-foot'), $rest = q('.g-rest'),
      $acts = q('.g-acts'), $over = q('.g-over'), $sheet = q('.g-sheet'), $toast = q('.g-toast'),
      $prog = q('.g-prog'), $restB = q('.g-rest-b');

    var NOPH = '<span class="g-ph none" aria-hidden="true">' + (o.pic ? o.pic('palestra') : '') + '</span>';
    function has(id) { return typeof GYM_PHOTOS !== 'undefined' && !!GYM_PHOTOS[id]; }
    function photo(id, big) {
      if (!has(id)) return '';
      if (big) return '<div class="g-demo"><img src="/ex/' + id + '-0.webp" alt=""><img src="/ex/' + id + '-1.webp" alt=""></div>';
      return '<img class="g-ph" src="/ex/' + id + '.webp" alt="" loading="lazy" decoding="async" width="56" height="56">';
    }
    // a missing photo: the large one falls back to the small one, then only the name stays
    el.addEventListener('error', function (ev) { var n = ev.target, small;
      if (n.tagName !== 'IMG') return;
      small = n.src.replace(/-[01]\.webp$/, '.webp');
      if (small !== n.src) n.src = small;
      else if (n.closest('.g-pick')) n.outerHTML = NOPH;
      else (n.closest('.g-demo,button.g-ph') || n).hidden = true;
    }, true);

    function moves() { return !!(o.motion && o.motion()) && !(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) && doc.visibilityState === 'visible'; }
    function anim(n, frames, ms, ease, delay) {
      if (!n || typeof n.animate !== 'function' || !moves()) return null;
      return n.animate(frames, { duration: ms, easing: ease || SOFT, delay: delay || 0, fill: 'backwards' });
    }
    function rise(n, y, delay) { anim(n, [{ opacity: 0, transform: 'translateY(' + y + 'px)' }, { opacity: 1, transform: 'none' }], 420, SOFT, delay); }

    // true when it is written. If IndexedDB refuses or does not answer: a fixed warning, and tick() tries again.
    var saveSeq = 0;
    function put(map) {
      var seq = ++saveSeq, late;
      if (G.badRead) return Promise.resolve(false); // never write over something that could not be read
      var job = o.kvPut(map).then(function () { if (seq === saveSeq) setBad(false); return true; }, function () { setBad(true); return false; });
      return Promise.race([job, new Promise(function (res) { late = setTimeout(function () { setBad(true); res(false); }, 3000); })])
        .then(function (r) { clearTimeout(late); return r; });
    }

    // One write at a time. Inside f never wait for another serial: they would wait for each other.
    var chain = Promise.resolve(), waitingDraft = null, retrying = false;
    function serial(f) {
      var p = chain.then(f);
      chain = p.then(function () {}, function () {});
      return p;
    }

    // Finish, save and delete: no touches and no keys until it is known whether it was written.
    function locked(f) {
      if (G.saving) return Promise.resolve(null);
      function done() { G.saving = false; el.inert = false; }
      G.saving = true; el.inert = true;
      return serial(f).then(function (r) { done(); return r; }, function (e) { done(); throw e; });
    }
    function setBad(v) { if (G.bad === v) return; G.bad = v; paintWarn(); paintStrip(); }
    function draftRec() { return st.draft ? { d: st.draft, rest: st.rest, snooze: st.snooze } : null; }
    function sessRec(list) { return { list: list || st.sessions, ok: st.ok }; }

    // Saves the draft. Who draws the screen waits for it, 400 ms at most: a touch without an answer would be repeated.
    function commit() {
      if (G.ed) return Promise.resolve(true);
      // one already in line will also write this change
      if (!waitingDraft) waitingDraft = serial(function () { waitingDraft = null; return put({ 'gym:draft': draftRec() }); });
      return Promise.race([waitingDraft, new Promise(function (res) { setTimeout(res, 400); })]);
    }
    function saveCfg() { return serial(function () { return put({ 'gym:cfg': st.cfg }); }).then(function (r) { o.sync(); return r; }); }

    // Do we know what the Mac has of this part? If not, a new revision could cover plans never seen here.
    function known(part) { return st.mac ? !((st.mac.cfgRev || {})[part] > st.cfg[part].rev) : !!o.hasBrief(); }
    function bump(part) {
      if (!known(part)) { st.cfg.dirty[part] = true; return st.cfg[part].rev; }
      return GYM.nextRev(st.cfg[part].rev, now());
    }
    function setPlans(f) { var r = bump('plans'); st.cfg.plans = f(st.cfg.plans, r); return saveCfg(); }
    function setCat(f) { var r = bump('cat'); st.cfg.cat = f(st.cfg.cat, r); return saveCfg(); }

    function load() {
      var keys = ['draft', 'sessions', 'cfg', 'mac'];
      return Promise.all(keys.map(function (k) { return o.kvGet('gym:' + k); })).then(function (v) {
        var raw = {};
        keys.forEach(function (k, i) { raw[k] = v[i]; });
        st = normState(raw);
        G.badRead = false;
        // same workout as a draft and in the list: write what normState decided
        var dr = isObj(raw.draft) && isObj(raw.draft.d) ? raw.draft.d : null;
        if (dr && isObj(raw.sessions) && arr(raw.sessions.list).some(function (s) { return isObj(s) && s.id === dr.id; }))
          serial(function () { return put({ 'gym:sessions': sessRec(), 'gym:draft': draftRec() }); });
      }, function () { G.badRead = true; }).then(function () { paintWarn(); paintStrip(); loop(); });
    }
    function onBlock(b) {
      if (G.badRead) return Promise.resolve();
      return serial(function () {
        var m = mergeBlock(st, b, now());
        if (!m) return false;
        Object.assign(st, m);
        return put({ 'gym:mac': st.mac, 'gym:cfg': st.cfg, 'gym:sessions': sessRec() }).then(function () { return true; });
      }).then(function (r) {
        o.sync();
        if (r) repaintList();
      });
    }

    function repaintList() {
      if (!G.open || !$over.hidden || (G.scr !== 'sedute' && G.scr !== 'dettaglio')) return;
      var top = $body.scrollTop;
      paintScreen(); $body.scrollTop = top;
    }
    function sync(queue, generated) {
      if (G.badRead) return { add: [], drop: [] };
      var p = syncPlan(st, queue, now(), generated), grew = Object.keys(p.ok).some(function (k) { return p.ok[k] !== st.ok[k]; });
      var was = G.big.concat(G.refused).join(), flags = p.big.concat(p.refused).join();
      st.ok = p.ok; G.big = p.big; G.refused = p.refused;
      if (was !== flags) repaintList();
      if (grew || p.back.length) serial(function () {
        if (p.back.length) st.sessions = GYM.mergeSessions(st.sessions, p.back);
        return put({ 'gym:sessions': sessRec() });
      }).then(function () { if (p.back.length) { repaintList(); o.changed(); } });
      return p;
    }

    // The phone is no longer linked (unlink in app.js): what the Mac has goes away, what it never confirmed stays. The plans stay
    // with it, because they give the names to the new exercises.
    function forget() {
      if (G.badRead) return Promise.resolve();
      return serial(function () {
        var rev = (st.mac || {}).cfgRev || {};
        st.sessions = st.sessions.filter(waiting);
        if (!st.sessions.length && !st.draft && ['plans', 'cat'].every(function (k) { return !st.cfg.dirty[k] && !(st.cfg[k].rev > (rev[k] || 0)); })) st.cfg = normState().cfg;
        st.ok = {}; st.mac = null; G.refused = [];
        return put({ 'gym:sessions': sessRec(), 'gym:cfg': st.cfg, 'gym:mac': null });
      }).then(repaintList);
    }

    var lock = null, asking = false, audio = null, timer = 0, ticks = 0;
    function wake() {
      var want = G.open && !!st.draft && !G.ed && doc.visibilityState === 'visible';
      if (!want) { if (lock) { lock.release().catch(function () {}); lock = null; } return; }
      if (lock || asking) return;
      if (!root.navigator.wakeLock) { setNoWake(true); return; }
      asking = true;
      root.navigator.wakeLock.request('screen').then(function (l) {
        asking = false; lock = l; setNoWake(false);
        l.addEventListener('release', function () { if (lock === l) lock = null; });
        wake();
      }, function () { asking = false; if (doc.visibilityState === 'visible') setNoWake(true); });
    }
    function setNoWake(v) { G.noWake = v; var p = q('.g-wake'); if (p) p.hidden = !v; }

    // Audio can only start inside a touch. 'transient' plays over the music without stopping it.
    function unlock() {
      if (!st.cfg.plans.sound) return;
      try {
        if (root.navigator.audioSession) root.navigator.audioSession.type = 'transient';
        var A = root.AudioContext || root.webkitAudioContext;
        if (!audio && A) audio = new A();
        if (audio && audio.state !== 'running') audio.resume().catch(function () {});
      } catch (e) { audio = null; }
    }
    function beep() {
      if (!st.cfg.plans.sound || !audio) return;
      try {
        [0, 0.28].forEach(function (d) {
          var t = audio.currentTime + d, s = audio.createOscillator(), g = audio.createGain();
          s.frequency.value = 880;
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
          s.connect(g); g.connect(audio.destination); s.start(t); s.stop(t + 0.2);
        });
      } catch (e) { /* no sound */ }
    }
    function loop() {
      clearInterval(timer); timer = 0;
      if (st.draft || G.bad) timer = setInterval(tick, 500);
    }

    // The clock counts, not the timer.
    function tick() {
      if (doc.visibilityState !== 'visible') return;
      if (G.bad && ++ticks % 10 === 0 && !retrying) {
        retrying = true;
        serial(function () { return put({ 'gym:draft': draftRec(), 'gym:sessions': sessRec(), 'gym:cfg': st.cfg }); }).then(function (r) { retrying = false; if (r) loop(); });
      }
      if (!st.draft) return;
      if (ticks % 10 === 0 || !G.bad) paintStrip();
      if (!G.open) return;
      paintClock();
      paintRest();
    }
    function paintClock() { var c = q('.g-clock'); if (c && st.draft && !G.ed && G.scr === 'seduta') c.textContent = clockText(now() - st.draft.start); }
    function paintRest() {
      var r = st.rest, on = !!r && !G.ed && G.scr === 'seduta', t = on ? restText(r, now()) : '', over = on && now() >= r.end, lbl = $rest.querySelector('.g-rest-t');
      if (on && $rest.hidden) { $rest.hidden = false; rise($rest, 14); }
      $rest.hidden = !on;
      $foot.hidden = !on && !$acts.firstChild;
      if (!on) return;
      if (lbl.textContent !== t) lbl.textContent = t;
      $restB.style.transform = 'scaleX(' + (over ? 0 : Math.max(0, Math.min(1, (r.end - now()) / Math.max(1, r.end - r.from)))).toFixed(4) + ')';
      $rest.classList.toggle('over', over);
      all('.g-rest [data-g="rest"]').forEach(function (b) { b.hidden = over; });
      if (!over || r.rung) return;
      r.rung = true;
      if (now() - r.end > 4000) return; // it ended while the app was closed: no late sound
      beep();
      [$rest, q('.g-set.next')].forEach(function (x) {
        if (!x) return;
        x.classList.add('blink');
        setTimeout(function () { x.classList.remove('blink'); }, 2600);
      });
    }

    var toastT = 0;
    function toast(t) {
      $toast.textContent = t; $toast.classList.add('on');
      clearTimeout(toastT);
      toastT = setTimeout(function () { $toast.classList.remove('on'); }, 2600);
    }
    function paintWarn() {
      var t = G.badRead ? 'Non riesco a leggere le sedute salvate. Chiudi l\'app e riaprila.' : G.bad ? 'Non riesco a salvare. Non chiudere l\'app: riprovo da solo.' : '';
      if ($warn.textContent !== t) $warn.textContent = t;
      $warn.hidden = !t;
      if (G.bad && !timer) loop();
    }
    function planName(p) { return p === 'libera' ? 'Seduta libera' : GYM.planLabel(p, st.cfg.plans); }
    function paintStrip() {
      var h = '', d = st.draft, stale = d && staleNow();
      if (d || G.bad || G.badRead) {
        var t = stale ? (stale.empty ? 'Seduta ' + dayText(d.day, today()) + ' senza serie' : 'Chiudo la seduta ' + dayText(d.day, today()) + '?')
          : d ? planName(d.plan) + ' in corso, ' + Math.floor(Math.max(0, now() - d.start) / 60000) + ' min' : 'Palestra';
        h = '<button type="button" class="g-strip" data-action="gym-open">' + (o.pic ? o.pic('palestra') : '') + '<span>' + esc(t) + '</span>' +
          (G.bad || G.badRead ? '<span class="g-strip-w">' + (G.badRead ? 'Non riesco a leggere' : 'Non riesco a salvare') + '</span>' : '<span aria-hidden="true">›</span>') + '</button>';
      }
      if (o.strip && o.strip.innerHTML !== h && o.strip.getAttribute('data-h') !== h) { o.strip.innerHTML = h; o.strip.setAttribute('data-h', h); }
    }
    function today() { return GYM.localDay(now()); }
    function staleNow() {
      var s = GYM.staleDraft(st.draft, now());
      return s && now() - st.snooze > GYM.STALE_MS ? s : null;
    }
    function W() { return G.ed ? G.ed.d : st.draft; }
    function item(e) { return GYM.find(e, st.cfg.cat); }
    function macLast() { return st.mac && isObj(st.mac.last) ? st.mac.last : null; }
    function newRow(e) { return GYM.row(e, st.sessions, { macLast: macLast() }); }
    function totalDone() { return Math.max(GYM.live(st.sessions).filter(GYM.sessionDone).length, st.mac && st.mac.n > 0 ? st.mac.n : 0); }
    function used() {
      var u = GYM.usage(st.sessions);
      Object.keys(macLast() || {}).forEach(function (id) { if (!u[id]) u[id] = 1; });
      return u;
    }
    function btn(a, label, cls, extra) { return '<button type="button" class="' + (cls || 'pill') + '" data-g="' + a + '"' + (extra ? ' ' + extra : '') + '>' + label + '</button>'; }
    function head(back, title, right) {
      $head.innerHTML = '<button type="button" class="g-back" data-g="' + back[0] + '">‹ ' + esc(back[1]) + '</button><h2 tabindex="-1">' + esc(title) + '</h2><span class="g-clock">' + esc(right || '') + '</span>';
    }

    var opener = null;
    function sheet(html, label) {
      $toast.classList.remove('on');
      var fresh = $over.hidden;
      if (fresh) opener = doc.activeElement;
      $sheet.innerHTML = html;
      $sheet.setAttribute('aria-label', label || '');
      $over.hidden = false; $main.inert = true;
      $sheet.scrollTop = 0;
      if (fresh) {
        anim($over, [{ backgroundColor: 'rgba(0,0,0,0)' }, {}], 320, 'ease-out');
        anim($sheet, [{ transform: 'translateY(100%)' }, { transform: 'none' }], 460, SHEET);
      }
      $sheet.focus({ preventScroll: true });
    }
    function unsheet() {
      if ($over.hidden) return;
      // the real sheet closes at once; what slides down is a copy that takes no touches
      if (moves()) {
        var g = $over.cloneNode(true);
        g.classList.add('g-ghost'); g.inert = true; g.setAttribute('aria-hidden', 'true');
        g.querySelectorAll('[data-g],[data-f],[id]').forEach(function (n) { ['data-g', 'data-f', 'id'].forEach(function (k) { n.removeAttribute(k); }); });
        el.appendChild(g);
        g.animate([{}, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' });
        g.firstElementChild.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 280, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'forwards' });
        setTimeout(function () { g.remove(); }, 280);
      }
      $over.hidden = true; $main.inert = false; $sheet.innerHTML = ''; G.sheet = null;
      if (opener && el.contains(opener)) opener.focus({ preventScroll: true });
      opener = null;
    }

    // Question with two answers: yes and no = [text, function]; a third true value in yes = it deletes something.
    function ask(title, text, yes, no) {
      G.sheet = { yes: yes[1], no: no[1] || null };
      sheet('<h3>' + esc(title) + '</h3>' + (text ? '<p>' + esc(text) + '</p>' : '') + '<div class="g-two">' + btn('no', esc(no[0])) + btn('yes', esc(yes[0]), yes[2] ? 'pill del' : 'pill yes') + '</div>', title);
    }

    function show(scr, arg) {
      if (G.scr === 'seduta') G.top = $body.scrollTop;
      blurIn(); unsheet();
      var dir = G.scr && G.scr !== scr ? (DEPTH[scr] < DEPTH[G.scr] ? -1 : 1) : 0;
      G.scr = scr; G.arg = arg == null ? null : arg;
      paintScreen();
      $body.scrollTop = scr === 'seduta' ? G.top : 0;
      if (dir) [$body, $head.querySelector('h2')].forEach(function (n) {
        anim(n, [{ opacity: 0, transform: 'translateX(' + dir * 36 + 'px)' }, { opacity: 1, transform: 'none' }], 420);
      });
      wake(); loop();
    }
    function paintScreen() { $foot.classList.remove('typing'); SCR[G.scr](); paintProg(); paintRest(); paintClock(); paintWarn(); }

    function paintProg() {
      var on = G.scr === 'seduta' && !G.ed && !!st.draft, n = on ? countAll(st.draft.ex) : 0;
      $prog.hidden = !on;
      if (on) $prog.firstChild.style.transform = 'scaleX(' + (n ? GYM.doneSets(st.draft) / n : 0).toFixed(4) + ')';
    }

    var SCR = {
      inizio: function () {
        head(['close', 'Chiudi'], 'Palestra');
        $body.innerHTML = '<p class="g-p">Che scheda fai?</p><div class="g-plans big">' + GYM.planList(st.cfg.plans).map(function (p) {
          var n = p === 'libera' ? 0 : (st.cfg.plans[p] || []).length;
          return btn('start', (photo((p !== 'libera' && (st.cfg.plans[p] || []).filter(function (id) { return has(id); })[0]) || { push: 'c001', pull: 'c074', legs: 'c235' }[p]) || (o.pic ? o.pic('palestra') : '')) + '<b>' + esc(GYM.planLabel(p, st.cfg.plans)) + '</b><span class="g-small">' + (p === 'libera' ? 'da zero' : plural(n, 'esercizio', 'esercizi')) + '</span>', 'pill', 'data-p="' + p + '"');
        }).join('') + '</div>' + btn('sedute', 'Sedute', 'pill g-wide');
        $acts.innerHTML = '';
      },
      seduta: function () {
        var d = W(), ed = !!G.ed;
        head(ed ? ['ed-no', 'Annulla'] : ['close', 'Chiudi'], GYM.planLabel(d.plan, st.cfg.plans) + ' · ' + shortDay(d.day), '');
        var h = ed || !GYM.doneSets(d) ? '<div class="g-plans" role="group" aria-label="Scheda">' + GYM.planList(st.cfg.plans).map(function (p) {
          return btn('plan', esc(GYM.planLabel(p, st.cfg.plans)), 'pill', 'data-p="' + p + '" aria-pressed="' + (d.plan === p) + '"');
        }).join('') + '</div>' : '';
        if (!d.ex.length) h += '<p class="g-p">Nessun esercizio. Aggiungi il primo.</p>';
        var L = GYM.letters(d.ex);
        d.ex.forEach(function (x, i) {
          if (L[i] && L[i].first) h += '<div class="g-ss" role="group" aria-label="Superserie di ' + L[i].size + ' esercizi"><p class="g-ss-h">Superserie</p>';
          h += card(d, x, i, L[i]);
          if (L[i] && L[i].last) h += '</div>';
        });
        var tips = ed ? [] : tipsFor(d);
        if (tips.length) h += '<div class="g-tips"><p class="g-p"><b>Scheda consigliata</b><br>' + tips.map(function (id) { return esc(item(id).name); }).join(', ') + '.</p>' +
          btn('tips', tips.length === 1 ? 'Aggiungi' : 'Aggiungi tutti e ' + tips.length, 'pill') + '</div>';
        if (ed) h += '<label class="g-lab">Nota della seduta<textarea class="g-text" data-f="note" maxlength="300" rows="2">' + esc(d.note || '') + '</textarea></label>';
        else h += '<div class="g-opt"><span>Suono a fine recupero</span>' + btn('sound', '', 'sw', 'role="switch" aria-checked="' + st.cfg.plans.sound + '" aria-label="Suono a fine recupero"') + '</div>' +
          '<p class="g-wake g-small"' + (G.noWake ? '' : ' hidden') + '>Il telefono non permette di tenere acceso lo schermo: può spegnersi da solo.</p>';
        $body.innerHTML = h;
        $acts.innerHTML = btn('add', '+ esercizio') + (ed ? btn('ed-save', 'Salva', 'pill yes') : btn('end', 'Termina seduta', 'pill yes'));
        paintRows();
      },
      picker: function () {
        var P = G.P;
        head(['pick-no', 'Indietro'], P.rep != null ? 'Sostituisci' : 'Aggiungi esercizio');
        $body.innerHTML = '<div class="g-find"><input type="search" class="g-text" data-f="q" placeholder="Cerca: lento, bench…" aria-label="Cerca un esercizio" autocomplete="off" autocorrect="off" value="' + esc(P.q) + '">' +
          '<div class="g-chips" role="group" aria-label="Muscolo">' + [{ id: '', label: 'Tutti' }].concat(muscles()).map(function (m) {
            return btn('mus', esc(m.label), 'pill g-chip', 'data-m="' + m.id + '" aria-pressed="' + (P.m === m.id) + '"'); }).join('') + '</div>' +
          '<div class="g-sels"><select class="g-text" data-f="eq" aria-label="Attrezzo"><option value="">Tutti gli attrezzi</option>' + GYM.EQ.map(function (e) {
            return '<option value="' + e.id + '"' + (P.eq === e.id ? ' selected' : '') + '>' + esc(e.label) + '</option>'; }).join('') + '</select></div></div><div class="g-list"></div>' +
          '<div class="g-col">' + btn('new', 'Esercizio nuovo') + btn('hidden', '', 'pill', 'aria-pressed="false"') + btn('prune', 'Sfoltisci il catalogo') + '</div>';
        $acts.innerHTML = P.rep != null ? '' : btn('pick-ok', '', 'pill yes');
        paintList();
      },
      nuovo: function () {
        head(['new-no', 'Indietro'], 'Esercizio nuovo');
        $body.innerHTML = '<label class="g-lab">Nome<input class="g-text" id="g-n" maxlength="40" autocomplete="off" value="' + esc(G.P.q) + '"></label>' +
          '<label class="g-lab">Attrezzo<select class="g-text" id="g-e"><option value="">Scegli</option>' + GYM.EQ.map(function (e) { return '<option value="' + e.id + '">' + esc(e.label) + '</option>'; }).join('') + '</select></label>' +
          '<label class="g-lab">Muscolo principale<select class="g-text" id="g-m"><option value="">Scegli</option>' + GYM.MUSCLES.map(function (m) { return '<option value="' + m.id + '">' + esc(m.label) + '</option>'; }).join('') + '</select></label>' +
          '<label class="g-chk"><input type="checkbox" id="g-t"><span>A tempo: secondi al posto delle ripetizioni</span></label><p class="g-err" role="alert"></p>';
        $acts.innerHTML = btn('new-ok', 'Crea e aggiungi', 'pill yes');
      },
      sfoltisci: function () {
        var l = GYM.pruneList(used(), st.cfg.cat, st.cfg.plans);
        head(['prune-no', 'Indietro'], 'Sfoltisci');
        $body.innerHTML = '<p class="g-p">Hai usato ' + l.used + ' esercizi su ' + l.total + '. Togli la spunta a quelli da tenere. Nascosto non è cancellato: «Mostra nascosti» li ritrova.</p>' +
          l.groups.map(function (g) {
            return '<details class="g-gr"><summary>' + esc(g.label) + '<span class="g-small">' + g.items.length + '</span></summary>' + g.items.map(function (x) {
              return '<label class="g-chk"><input type="checkbox" data-f="hide" value="' + esc(x.id) + '" checked><span>' + esc(x.name) + '</span></label>'; }).join('') + '</details>';
          }).join('');
        $acts.innerHTML = btn('prune-ok', '', 'pill yes');
        countPrune();
      },
      sedute: function () {
        head(G.arg === 'fine' ? ['close', 'Chiudi'] : ['back', 'Indietro'], 'Sedute');
        var L = GYM.live(st.sessions).reverse().slice(0, SHOW), w = L.filter(waiting).length;
        var f = G.arg === 'fine' && L[0], kg = f ? GYM.live([f])[0].ex.reduce(function (n, x) {
          return n + x.s.reduce(function (k, s) { return k + (s[2] !== 1 && s[0] > 0 && !item(x.e).time ? s[0] * s[1] : 0); }, 0); }, 0) : 0;
        $body.innerHTML = (f ? '<section class="g-done"><p class="g-small">Seduta finita</p><h3>' + esc(planName(f.plan)) + '</h3><dl class="g-sum"><div><dt>Minuti</dt><dd>' + GYM.duration(f) + '</dd></div><div><dt>Serie</dt><dd>' +
          GYM.workingSets(f) + '</dd></div><div><dt>Kg mossi</dt><dd>' + String(Math.round(kg)).replace(/\B(?=(\d{3})+$)/g, '.') + '</dd></div></dl></section>' : '') +
          '<p class="g-p">' + (!L.length ? 'Nessuna seduta.' : w ? (w === 1 ? '1 seduta salvata' : w + ' sedute salvate') + (o.linked() ? ' qui. Il Mac le prende da solo, in pochi minuti se è acceso.' : ' solo qui: questo telefono non è collegato al Mac.') : 'Sedute: tutte sul Mac') + '</p>' + L.map(function (s) {
          return '<button type="button" class="g-item" data-g="see" data-id="' + esc(s.id) + '"><span><b>' + esc(GYM.planLabel(s.plan, st.cfg.plans)) + ' · ' + esc(shortDay(s.day)) + '</b><span class="g-small">' +
            esc(sum(s)) + (waiting(s) ? ' · ' + waitText(s) : '') + '</span></span><span aria-hidden="true">›</span></button>';
        }).join('');
        $acts.innerHTML = '';
      },
      dettaglio: function () {
        var s = byId(G.arg);
        if (!s) { show('sedute'); return; }
        var v = GYM.view(s, st.sessions, st.cfg.cat), rec = recMap(s);
        head(['see-no', 'Sedute'], v.label + ' · ' + shortDay(s.day));
        var open = null, h = '<p class="g-p">' + esc(sum(s)) + (waiting(s) ? '<br>' + waitText(s) : '') + '</p>' + (v.note ? '<p class="g-p">' + esc(v.note) + '</p>' : '');
        v.rows.forEach(function (r, i) {
          if (open != null && r.group !== open) { h += '</div>'; open = null; }
          if (r.group != null && open == null) { h += '<div class="g-ss"><p class="g-ss-h">Superserie</p>'; open = r.group; }
          h += '<section class="g-ex"><h3 class="g-ex-n">' + (r.letter ? '<span class="g-let">' + r.letter + '</span>' : '') + esc(r.name) + '</h3><ul class="g-see">' + r.sets.map(function (t, j) {
            return '<li>' + (t.warm ? 'R ' : '') + esc(t.text) + (rec[i + ':' + j] ? ' <b>record</b>' : '') + '</li>'; }).join('') + '</ul>' + (r.note ? '<p class="g-small">' + esc(r.note) + '</p>' : '') + '</section>';
        });
        $body.innerHTML = h + (open != null ? '</div>' : '');
        $acts.innerHTML = btn('del', 'Elimina', 'pill del') + btn('fix', 'Correggi', 'pill yes');
      }
    };
    function byId(id) { return GYM.live(st.sessions).filter(function (s) { return s.id === id; })[0]; }
    function waiting(s) { return !(st.ok[s.id] >= s.rev); }
    function waitText(s) {
      return G.big.indexOf('gym:' + s.id) >= 0 ? 'troppo grande: resta sul telefono' : G.refused.indexOf(s.id) >= 0 ? 'non accettata: resta qui, riprovo tra un giorno' : 'salvata qui, non ancora sul Mac';
    }
    function sum(s) {
      var r = Object.keys(recMap(s)).length;
      return GYM.duration(s) + ' min · ' + plural(GYM.workingSets(s), 'serie', 'serie') + (r ? ' · ' + r + ' record' : '');
    }
    function recMap(s) {
      var m = {};
      GYM.records(s, st.sessions, st.cfg.cat, { best: st.mac && st.mac.best }).forEach(function (r) { m[r.i + ':' + r.j] = true; });
      return m;
    }

    function card(d, x, i, L) {
      var it = item(x.e), eq = GYM.EQ.filter(function (e) { return e.id === it.eq; })[0] || GYM.EQ[GYM.EQ.length - 1];
      var l = GYM.lastSets(st.sessions, x.e, { before: d.start, macLast: G.ed ? null : macLast() }), t = l ? topSet(l.s) : null;
      var last = t ? 'ultima: ' + GYM.setText(t, it) : 'prima volta', D = 'data-i="' + i + '"', nm = esc(it.name);
      // column "prima": the same set of the last time, warm-up with warm-up
      function was(j) {
        var k = x.s.slice(0, j).filter(function (s) { return (s[2] === 1) === (x.s[j][2] === 1); }).length;
        var p = l && l.s.filter(function (s) { return (s[2] === 1) === (x.s[j][2] === 1); })[k];
        return p ? GYM.setText(p, it).replace(/ × /, '×') : '–';
      }
      return '<section class="g-ex" data-e="' + esc(x.e) + '" ' + D + '><div class="g-ex-h">' + (has(x.e) ? '<button type="button" class="g-ph" data-g="demo" data-id="' + esc(x.e) + '" aria-label="Come si fa: ' + esc(it.name) + '">' + photo(x.e).replace('class="g-ph" ', '') + '</button>' : '') + '<h3 class="g-ex-n">' + (L ? '<span class="g-let">' + L.letter + '</span>' : '') + nm + '</h3>' +
        btn('menu', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>', 'g-ic', D + ' aria-label="Azioni su ' + nm + '"') + '</div>' +
        '<p class="g-small g-ex-s"><span>kg: ' + esc(eq.hint) + '</span><span class="g-last">' + esc(last) + '</span></p>' + (x.n ? '<p class="g-small">' + esc(x.n) + '</p>' : '') +
        '<div class="g-cols" aria-hidden="true"><span>serie</span><span class="g-prev">prima</span><span>kg</span><span>' + (it.time ? 'sec' : 'rip') + '</span><span></span></div>' +
        '<ol class="g-sets">' + x.s.map(function (s, j) { return setHtml(it, i, j, was(j)); }).join('') + '</ol>' + btn('add-set', '+ serie', 'g-link', D + ' aria-label="Aggiungi una serie a ' + nm + '"') + '</section>';
    }
    function setHtml(it, i, j, prev) {
      var D = 'data-i="' + i + '" data-j="' + j + '"', u = it.time ? 'sec' : 'rip', corpo = it.eq === 'corpo';
      function st4(f, n, lab) { return btn('step', n < 0 ? '−' : '+', 'g-ic', D + ' data-k="' + f + '" data-n="' + n + '" aria-label="' + lab + '"'); }
      return '<li class="g-set" ' + D + '><div class="g-row">' + btn('warm', '', 'g-num', D) + '<span class="g-prev">' + esc(prev) + '</span><span class="g-rec" hidden>record</span>' +
        '<input class="g-in" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" maxlength="7" data-f="kg" ' + D + ' placeholder="–">' +
        '<input class="g-in g-r" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" maxlength="4" data-f="rip" ' + D + ' placeholder="–">' + btn('ok', OK_SVG, 'g-ok', D) + '</div><div class="g-step" hidden>' +
        st4('kg', -1, 'Meno chili') + (corpo ? btn('sign', '+/−', 'g-ic', D + ' aria-label="Zavorra o assistito: cambia il segno dei chili"') : '<span class="g-u">kg</span>') + st4('kg', 1, 'Più chili') + '<span class="g-gap"></span>' +
        st4('rip', -1, it.time ? 'Meno secondi' : 'Meno ripetizioni') + '<span class="g-u">' + u + '</span>' + st4('rip', 1, it.time ? 'Più secondi' : 'Più ripetizioni') + btn('del-set', 'Togli', 'g-link', D) + '</div></li>';
    }

    // Updates a row in place; the field in use is left alone unless force (changed with − or +).
    function paintRow(li, rec, force) {
      var i = +li.getAttribute('data-i'), j = +li.getAttribute('data-j'), x = W().ex[i], s = x && x.s[j];
      if (!s) return;
      var it = item(x.e), n = 0, warm = s[2] === 1, done = s[3] > 0, next = !G.ed && !!G.next && G.next.i === i && G.next.j === j;
      for (var k = 0; k <= j; k++) if (x.s[k][2] !== 1) n++;
      var name = warm ? 'riscaldamento' : 'serie ' + n, of = ' di ' + it.name;
      li.className = 'g-set' + (done ? ' done' : '') + (warm ? ' warm' : '') + (next ? ' next' : '') + (li.classList.contains('blink') ? ' blink' : '');
      if (next) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      var num = li.querySelector('.g-num'), okB = li.querySelector('.g-ok'), isRec = !!rec[i + ':' + j];
      num.textContent = warm ? 'R' : String(n);
      num.setAttribute('aria-label', (warm ? 'Riscaldamento' : 'Serie ' + n) + of + ': tocca per ' + (warm ? 'farne una serie normale' : 'segnarla come riscaldamento'));
      Array.prototype.forEach.call(li.querySelectorAll('.g-in'), function (inp) {
        var f = inp.getAttribute('data-f'), v = f === 'kg' ? GYM.fmtKg(s[0]) : s[1] == null ? '' : String(s[1]);
        inp.setAttribute('aria-label', (f === 'kg' ? 'Chili' : it.time ? 'Secondi' : 'Ripetizioni') + ', ' + name + of);
        if (inp.value !== v && (force || inp !== doc.activeElement)) { inp.value = v; inp.removeAttribute('aria-invalid'); }
      });
      okB.setAttribute('aria-pressed', String(done));
      okB.setAttribute('aria-label', (done ? 'Segnata, tocca per togliere il segno: ' : 'Segna ') + name + of);
      li.querySelector('.g-rec').hidden = !isRec; li.querySelector('.g-prev').hidden = isRec;
      li.querySelector('.g-step').hidden = !(G.edit && G.edit.i === i && G.edit.j === j);
    }
    function paintRows(force) {
      if (G.scr !== 'seduta') return;
      var d = W(), rec = recMap(d);
      if (!G.ed && (!G.next || !openAt(d, G.next))) G.next = GYM.nextOpen(d.ex);
      all('.g-set').forEach(function (li) { paintRow(li, rec, force); });
      d.ex.forEach(function (x, i) { var c = q('.g-ex[data-i="' + i + '"]'); if (c) c.classList.toggle('full', x.s.length > 0 && x.s.every(function (s) { return s[3] > 0; })); });
      paintProg();
      var pl = q('.g-plans');
      if (pl && !G.ed) pl.hidden = GYM.doneSets(d) > 0;
    }
    function openAt(d, p) { var s = d.ex[p.i] && d.ex[p.i].s[p.j]; return !!s && !s[3]; }
    function rowEl(i, j) { return q('.g-set[data-i="' + i + '"][data-j="' + j + '"]'); }
    function toNext() {
      var li = G.next && rowEl(G.next.i, G.next.j);
      if (li) li.scrollIntoView({ block: 'nearest', behavior: moves() ? 'smooth' : 'auto' });
    }

    function setEx(ex, focusI) {
      blurIn();
      W().ex = ex; G.next = null; G.edit = null;
      if (st.rest) st.rest.i = -1;
      G.top = $body.scrollTop;
      return commit().then(function () {
        if (G.scr !== 'seduta') return;
        // those already there slide to their new place, the new ones rise
        var was = {}, had = {};
        all('.g-ex').forEach(function (n) { var e = n.getAttribute('data-e'); was[e] = n.getBoundingClientRect().top; had[e] = n.querySelectorAll('.g-set').length; });
        paintScreen(); $body.scrollTop = G.top;
        all('.g-ex').forEach(function (n) {
          var e = n.getAttribute('data-e'), dy, sets = n.querySelectorAll('.g-set');
          if (!(e in was)) { rise(n, 24); return; }
          dy = was[e] - n.getBoundingClientRect().top;
          if (Math.abs(dy) > 1 && Math.abs(dy) < 2000) anim(n, [{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], 460);
          if (sets.length > had[e]) rise(sets[sets.length - 1], -12);
        });
        var c = focusI != null && q('.g-ex[data-i="' + focusI + '"]');
        if (c) c.scrollIntoView({ block: 'nearest' });
      });
    }

    function blurIn() { var a = doc.activeElement; if (a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur(); }
    function pos(t) { return { i: +t.getAttribute('data-i'), j: +t.getAttribute('data-j') }; }
    function setOf(t) { var p = pos(t), x = W() && W().ex[p.i]; return x && x.s[p.j] ? { x: x, s: x.s[p.j], it: item(x.e), i: p.i, j: p.j } : null; }
    function openStep(i, j) {
      G.edit = { i: i, j: j };
      all('.g-set').forEach(function (li) { li.querySelector('.g-step').hidden = !(+li.getAttribute('data-i') === i && +li.getAttribute('data-j') === j); });
    }

    // While correcting a past workout there is no circle to touch: a set with its repetitions counts.
    function edMark(s) { if (G.ed && s[1] != null) s[3] = 1; }

    // At every key: a valid number goes into the draft and is saved, half a number stays only in the field.
    function typed(t) {
      var c = setOf(t), f = t.getAttribute('data-f'), empty = !t.value.trim();
      if (!c) return;
      var v = f === 'kg' ? GYM.parseKg(t.value) : GYM.parseReps(t.value, c.it.time), bad = !empty && v == null;
      if (bad) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid');
      if (bad || (f === 'rip' && empty && c.s[3])) return;
      var k = f === 'kg' ? 0 : 1, same = c.s[k] === v, was = c.s[3];
      c.s[k] = v; edMark(c.s);
      if (same && c.s[3] === was) return;
      commit().then(function () { paintRows(); });
    }
    el.addEventListener('focusin', function (e) {
      var t = e.target, f = t.getAttribute && t.getAttribute('data-f');
      if (f !== 'kg' && f !== 'rip') return;
      var p = pos(t);
      openStep(p.i, p.j);
      if (!G.ed) $foot.classList.add('typing');
      setTimeout(function () { if (doc.activeElement === t) t.setSelectionRange(0, t.value.length); }, 0);
    });
    el.addEventListener('focusout', function (e) {
      var t = e.target, f = t.getAttribute && t.getAttribute('data-f');
      if (f !== 'kg' && f !== 'rip') return;
      $foot.classList.remove('typing');
      if (t.getAttribute('aria-invalid') === 'true') toast('Numero non valido: resta quello di prima');
      var c = setOf(t);
      if (c) { t.value = f === 'kg' ? GYM.fmtKg(c.s[0]) : c.s[1] == null ? '' : String(c.s[1]); t.removeAttribute('aria-invalid'); }
    });
    el.addEventListener('input', function (e) {
      var t = e.target, f = t.getAttribute('data-f');
      if (f === 'kg' || f === 'rip') typed(t);
      else if (f === 'q') { G.P.q = t.value; paintList(); }
      else if (f === 'note') { W().note = t.value; if (!t.value.trim()) delete W().note; commit(); }
      else if (f === 'n') { var x = W().ex[+t.getAttribute('data-i')]; if (x) { x.n = t.value; if (!t.value.trim()) delete x.n; commit(); } }
    });
    el.addEventListener('change', function (e) {
      var t = e.target, f = t.getAttribute('data-f');
      if (f === 'm' || f === 'eq') { G.P[f] = t.value; paintList(); }
      else if (f === 'hide') countPrune();
    });
    el.addEventListener('keydown', function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-f');
      if (e.key === 'Escape') { if (!$over.hidden && !(G.sheet && G.sheet.keep)) { e.preventDefault(); unsheet(); } return; }
      if (e.key !== 'Enter') return;
      if (f === 'kg') { e.preventDefault(); var r = e.target.parentNode.querySelector('[data-f="rip"]'); r.focus(); }
      else if (f === 'rip' || f === 'q' || f === 'n') { e.preventDefault(); e.target.blur(); }
    });

    // − and + do not take the cursor away from the field, so the keyboard stays open.
    el.addEventListener('pointerdown', function (e) { if (e.target.closest('[data-g="step"],[data-g="sign"]')) e.preventDefault(); });
    el.addEventListener('mousedown', function (e) { if (e.target.closest('[data-g="step"],[data-g="sign"]')) e.preventDefault(); });

    function paintList() {
      var P = G.P, u = used(), here = {}, box = q('.g-list'), hb = q('[data-g="hidden"]');
      (W() ? W().ex : []).forEach(function (x) { here[x.e] = true; });
      var L = GYM.search(P.q, { cat: st.cfg.cat, used: u, plan: W() ? W().plan : '', m: P.m || null, eq: P.eq || null, hidden: P.hidden }), max = P.all ? L.length : 60;
      var group = '', flat = !!P.q.trim() || !!P.m || !!P.eq, mus = GYM.PLAN_MUSCLES[W() ? W().plan : 'libera'] || [];
      function title(x) {
        var t = flat ? '' : u[x.id] ? 'Usati' : mus.indexOf(x.m[0]) >= 0 ? 'Per ' + GYM.planLabel(W().plan, st.cfg.plans) : 'Altri';
        if (!t || t === group) return '';
        group = t;
        return '<h3 class="g-gh">' + esc(t) + '</h3>';
      }
      box.innerHTML = (L.length ? '' : '<p class="g-p">Nessun esercizio trovato.</p>') + L.slice(0, max).map(function (x) {
        var eq = GYM.EQ.filter(function (e) { return e.id === x.eq; })[0];
        var on = P.sel.indexOf(x.id) >= 0;
        return title(x) + '<button type="button" class="g-item g-pick' + (on ? ' on' : '') + '" data-g="pick" data-id="' + esc(x.id) + '"' + (P.rep == null ? ' aria-pressed="' + on + '"' : '') + '>' + (photo(x.id) || NOPH) + '<span class="g-pick-t"><b>' + esc(x.name) + '</b><span class="g-small">' + esc(eq ? eq.label : '') + (x.m[0] ? ' · ' + esc(GYM.MUSCLE_LABEL[x.m[0]]) : '') +
          (x.hidden ? ' · nascosto' : '') + '</span></span><span class="g-small">' + (here[x.id] ? 'già qui' : u[x.id] && flat ? 'usato' : '') + '</span>' + (P.rep == null && !here[x.id] ? '<span class="g-plus" aria-hidden="true">' + OK_SVG + '</span>' : '') + '</button>';
      }).join('') + (L.length > max ? btn('all', 'Mostra tutti (' + L.length + ')', 'g-link') : '');
      hb.textContent = P.hidden ? 'Non mostrare i nascosti' : 'Mostra nascosti (' + st.cfg.cat.hidden.length + ')';
      hb.setAttribute('aria-pressed', String(P.hidden));
      hb.hidden = !st.cfg.cat.hidden.length;
      paintSel();
    }
    function paintSel() {
      var b = q('[data-g="pick-ok"]'), n = G.P.sel.length;
      if (!b) return;
      b.textContent = n ? 'Aggiungi ' + plural(n, 'esercizio', 'esercizi') : 'Tocca quelli da aggiungere'; b.disabled = !n;
    }

    function muscles() {
      var p = GYM.PLAN_MUSCLES[W() ? W().plan : 'libera'] || [];
      return GYM.MUSCLES.filter(function (m) { return p.indexOf(m.id) >= 0; }).concat(GYM.MUSCLES.filter(function (m) { return p.indexOf(m.id) < 0; }));
    }
    function tipsFor(d) {
      var here = d.ex.map(function (x) { return x.e; });
      var tips = GYM.START_PLANS[GYM.planBase(d.plan)];
      if (!tips || here.length >= TIP_MIN) return [];
      return tips.filter(function (id) { return here.indexOf(id) < 0 && st.cfg.cat.hidden.indexOf(id) < 0; });
    }

    // Several exercises together, as many as fit. sets = empty rows for those without a history.
    function addMany(ids, sets) {
      var ex = W().ex.slice(), at = ex.length, skip = 0, show1 = ids.filter(function (id) { return st.cfg.cat.hidden.indexOf(id) >= 0; });
      if (show1.length) setCat(function (c, rev) { return GYM.setHidden(c, show1, false, rev); });
      ids.forEach(function (id) {
        var r = newRow(id), room = GYM.LIMITS.sets - countAll(ex);
        if (ex.some(function (x) { return x.e === id; })) return;
        if (ex.length >= GYM.LIMITS.ex || room < 1) { skip++; return; }
        if (sets && r.s.length === 1) while (r.s.length < sets) r.s.push(r.s[0].slice());
        r.s = r.s.slice(0, room);
        r.s.forEach(edMark);
        ex.push(r);
      });
      if (skip) toast('La seduta è piena: ' + plural(skip, 'esercizio lasciato fuori', 'esercizi lasciati fuori'));
      if (G.scr !== 'seduta') show('seduta');
      if (ex.length > at) setEx(ex, at);
    }
    function pick(id) {
      var ex = W().ex, at = ex.map(function (x) { return x.e; }).indexOf(id), P = G.P, r, res;
      if (at >= 0) { toast('È già nella seduta'); show('seduta'); q('.g-ex[data-i="' + at + '"]').scrollIntoView({ block: 'nearest' }); return; }
      if (ex.length >= GYM.LIMITS.ex && P.rep == null) { toast('Al massimo ' + GYM.LIMITS.ex + ' esercizi'); return; }
      if (st.cfg.cat.hidden.indexOf(id) >= 0) setCat(function (c, rev) { return GYM.setHidden(c, [id], false, rev); });
      r = newRow(id);
      r.s = r.s.slice(0, Math.max(1, GYM.LIMITS.sets - countAll(ex)));
      r.s.forEach(edMark);
      if (countAll(ex) + r.s.length > GYM.LIMITS.sets || (P.rep != null && ex.length >= GYM.LIMITS.ex && GYM.doneSets({ ex: [ex[P.rep]] }))) { toast('La seduta è piena'); return; }
      res = P.rep != null ? replaceEx(ex, P.rep, r) : { ex: ex.concat([r]), i: ex.length };
      show('seduta');
      setEx(res.ex, res.i);
    }
    function countPrune() { var n = all('[data-f="hide"]:checked').length, b = q('[data-g="prune-ok"]'); b.textContent = n ? 'Nascondi ' + n : 'Niente da nascondere'; b.disabled = !n; }

    function menu(i) {
      var ex = W().ex, x = ex[i], m = GYM.members(ex, i), nm = item(x.e).name, D = 'data-i="' + i + '"', r = GYM.restFor(x.e, st.cfg.plans, st.cfg.cat);
      function b(a, t, off) { return btn(a, t, 'g-act', D + (off ? ' disabled' : '')); }
      sheet('<h3>' + esc(nm) + '</h3><div class="g-opt"><span>Recupero <b class="g-rs">' + clockText(r * 1000) + '</b></span>' + btn('rs', '−15', 'pill', D + ' data-n="-15" aria-label="Recupero: 15 secondi in meno"') +
        btn('rs', '+15', 'pill', D + ' data-n="15" aria-label="Recupero: 15 secondi in più"') + '</div>' +
        '<label class="g-lab">Nota<input class="g-text" data-f="n" ' + D + ' maxlength="120" autocomplete="off" value="' + esc(x.n || '') + '"></label>' +
        b('swap', 'Sostituisci') + b('up', m.length > 1 ? 'Sposta su la superserie' : 'Sposta su', m[0] === 0) + b('down', m.length > 1 ? 'Sposta giù la superserie' : 'Sposta giù', m[m.length - 1] === ex.length - 1) +
        b('ss', m.length > 1 ? 'Cambia superserie…' : 'Superserie con…', ex.length < 2) + (m.length > 1 ? b('ss-no', 'Sciogli superserie') : '') + btn('rm', 'Togli', 'g-act del', D) + btn('menu-ok', 'Fatto', 'pill yes g-wide'), 'Azioni su ' + nm);
    }

    // Superset: four exercises at most; those already in another superset are not offered.
    function ssSheet(i, sel) {
      var ex = W().ex, m = GYM.members(ex, i);
      sel = sel || m.slice();
      G.sheet = { i: i, sel: sel };
      sheet('<h3>Superserie con…</h3><p>' + esc(item(ex[i].e).name) + '. Da 2 a 4 esercizi, senza recupero tra uno e l\'altro.</p>' + ex.map(function (x, k) {
        if (k === i || (x.g != null && m.indexOf(k) < 0)) return '';
        var on = sel.indexOf(k) >= 0;
        return btn('ss-t', '<span>' + esc(item(x.e).name) + '</span><span>' + (on ? 'sì' : '') + '</span>', 'g-act' + (on ? ' on' : ''), 'data-i="' + k + '" aria-pressed="' + on + '"' + (!on && sel.length >= 4 ? ' disabled' : ''));
      }).join('') + '<div class="g-two">' + btn('menu-ok', 'Annulla') + btn('ss-ok', 'Unisci', 'pill yes', sel.length < 2 ? 'disabled' : '') + '</div>', 'Superserie');
    }

    function begin(plan) {
      if (G.badRead) { toast('Non riesco a leggere le sedute salvate'); return; }
      st.draft = GYM.newDraft({ plan: plan, now: now(), plans: st.cfg.plans, sessions: st.sessions, cat: st.cfg.cat, macLast: macLast() });
      if (o.light && o.light(st.draft.day)) st.draft = GYM.lighten(st.draft);
      st.rest = null; st.snooze = 0; G.next = null; G.edit = null; G.top = 0;
      if (root.navigator.storage && root.navigator.storage.persist) root.navigator.storage.persist().catch(function () {});
      commit().then(function () { show('seduta'); paintStrip(); o.changed(); });
    }
    function drop() {
      st.draft = null; st.rest = null; st.snooze = 0;
      return commit().then(function () { paintStrip(); o.sync(); o.changed(); close(); });
    }

    // Workout into the list and draft away in one transaction: if it is not written, the draft stays open.
    function finish() {
      locked(function () {
        var s = st.draft && GYM.finish(st.draft, now(), st.cfg.cat);
        if (!s) return null;
        s = above(s);
        var list = GYM.mergeSessions(st.sessions, [s], { max: MAX_KEEP, got: st.ok });
        return put({ 'gym:sessions': sessRec(list), 'gym:draft': null }).then(function (r) {
          if (r) { st.sessions = list; st.draft = null; st.rest = null; st.snooze = 0; return s; }
          // the slow write may still succeed: this one goes after it, and the higher revision says that the draft went on
          st.draft.rev = s.rev + 1;
          put({ 'gym:sessions': sessRec(), 'gym:draft': draftRec() });
          return false;
        });
      }).then(function (s) {
        if (!s) { unsheet(); if (s === false) toast('Non riesco a salvare: la seduta resta aperta'); return; }
        paintStrip();
        G.asks = [];
        if (GYM.planDiffers(st.cfg.plans, s)) G.asks.push(function () {
          var L = GYM.letters(s.ex);
          ask('Aggiorno ' + GYM.planLabel(s.plan, st.cfg.plans) + ' con gli esercizi di oggi?', s.ex.map(function (x, i) { return (L[i] ? L[i].letter + ' ' : '') + item(x.e).name; }).join(', '),
            ['Sì', function () { setPlans(function (p, rev) { return GYM.planFrom(s, p, rev); }).then(nextAsk); }], ['No', nextAsk]);
        });
        if (GYM.pruneAsk(totalDone(), st.cfg.plans)) G.asks.push(function () {
          var l = GYM.pruneList(used(), st.cfg.cat, st.cfg.plans);
          ask('Hai usato ' + l.used + ' esercizi su ' + l.total + '. Nascondo gli altri?', 'Prima vedi l\'elenco e scegli quali tenere. Lo storico non cambia.',
            ['Vedi l\'elenco', function () { G.P = null; show('sfoltisci', 'fine'); }],
            ['Non ora', function () { setPlans(function (p, rev) { return GYM.pruneAnswer(p, totalDone(), false, rev); }).then(nextAsk); }]);
        });
        show('sedute', 'fine');
        o.sync(); o.changed();
        nextAsk();
      });
    }
    function nextAsk() { unsheet(); var f = G.asks.shift(); if (f) { f(); G.sheet.keep = true; } else if (G.scr === 'sedute') paintScreen(); }
    function endSheet() {
      var d = st.draft, n = GYM.workingSets(d), r = Object.keys(recMap(d)).length, open = countAll(d.ex) - GYM.doneSets(d);
      if (!GYM.doneSets(d)) { ask('Nessuna serie segnata. Butto la seduta?', '', ['Butta', drop, true], ['Continua']); return; }
      sheet('<h3>Termina seduta</h3><dl class="g-sum"><div><dt>Durata</dt><dd>' + Math.round(Math.max(0, Math.min(GYM.LIMITS.ms, now() - d.start)) / 60000) + ' min</dd></div><div><dt>Serie</dt><dd>' + n + '</dd></div><div><dt>Record</dt><dd>' + r + '</dd></div></dl>' +
        (open ? '<p>' + openText(open) + '</p>' : '') +
        '<label class="g-lab">Nota<textarea class="g-text" data-f="note" maxlength="300" rows="2">' + esc(d.note || '') + '</textarea></label><div class="g-two">' + btn('menu-ok', 'Continua') + btn('end-ok', 'Termina', 'pill yes') + '</div>', 'Termina seduta');
    }
    function staleSheet(s) {
      var d = st.draft, t = dayText(d.day, today());
      function keep() { st.snooze = now(); commit().then(function () { unsheet(); paintStrip(); }); }
      if (s.empty) ask('La seduta ' + t + ' non ha serie. La butto?', '', ['Butta', drop, true], ['No, continuo', keep]);
      else ask('Chiudo la seduta ' + t + '?', 'Durata fino all\'ultima serie: ' + Math.round((s.end - d.start) / 60000) + ' min.', ['Chiudi seduta', finish], ['No, continuo', keep]);
    }

    // The revision must be higher than the one in the list, otherwise the Mac drops it as a duplicate.
    function above(s) {
      var old = st.sessions.filter(function (x) { return x.id === s.id; })[0];
      return old && old.rev >= s.rev ? copy(s, { rev: old.rev + 1 }) : s;
    }
    function openText(n) { return plural(n, 'riga non segnata non si salva', 'righe non segnate non si salvano') + '.'; }

    function saveSession(s) {
      return locked(function () {
        var list = GYM.mergeSessions(st.sessions, [above(s)], { max: MAX_KEEP, got: st.ok });
        return put({ 'gym:sessions': sessRec(list) }).then(function (r) {
          if (r) st.sessions = list; else put({ 'gym:sessions': sessRec() });
          return r;
        });
      }).then(function (r) {
        if (!r) { unsheet(); toast('Non riesco a salvare'); return false; }
        o.sync(); o.changed();
        return true;
      });
    }

    var ACT = {
      close: function () { close(); },
      back: function () { if (st.draft) show('seduta'); else if (G.from === 'inizio') show('inizio'); else close(); },
      sedute: function () { G.from = G.scr; show('sedute'); },
      start: function (b) { begin(b.getAttribute('data-p')); },
      plan: function (b) {
        var p = b.getAttribute('data-p'), d = W();
        if (d.plan === p) return;
        if (G.ed) { d.plan = p; show('seduta'); return; }
        if (GYM.doneSets(d)) return;
        st.draft = GYM.newDraft({ plan: p, now: d.start, plans: st.cfg.plans, sessions: st.sessions, cat: st.cfg.cat, macLast: macLast() });
        if (o.light && o.light(st.draft.day)) st.draft = GYM.lighten(st.draft);
        G.next = null; G.edit = null;
        commit().then(function () { show('seduta'); paintStrip(); });
      },
      ok: function (b) {
        blurIn();
        var c = setOf(b);
        if (!c) return;
        if (c.s[3]) {
          c.s[3] = 0; G.next = { i: c.i, j: c.j };
          if (st.rest && st.rest.i === c.i && st.rest.j === c.j) st.rest = null;
        } else {
          if (c.s[1] == null) { toast(c.it.time ? 'Scrivi i secondi' : 'Scrivi le ripetizioni'); rowEl(c.i, c.j).querySelector('[data-f="rip"]').focus(); return; }
          c.s[3] = now(); G.edit = null;
          anim(b.firstChild, [{ transform: 'scale(.7)' }, { transform: 'scale(1.16)', offset: 0.45 }, { transform: 'none' }], 440, 'ease-out');
          if (!G.ed) {
            unlock();
            var r = GYM.afterConfirm(W().ex, c.i, c.j, { plans: st.cfg.plans, cat: st.cfg.cat });
            G.next = r.next;
            st.rest = r.rest > 0 ? { from: now(), end: now() + r.rest * 1000, i: c.i, j: c.j } : null;
          }
        }
        commit().then(function () { paintRows(); paintRest(); if (c.s[3]) toNext(); });
      },
      warm: function (b) {
        var c = setOf(b);
        if (!c) return;
        c.s[2] = c.s[2] === 1 ? 0 : 1;
        commit().then(function () { paintRows(); });
      },
      step: function (b) {
        var c = setOf(b), n = +b.getAttribute('data-n');
        if (!c) return;
        if (b.getAttribute('data-k') === 'kg') c.s[0] = GYM.stepKg(c.s[0], c.it.eq, n);
        else c.s[1] = Math.max(1, Math.min(c.it.time ? GYM.LIMITS.secs : GYM.LIMITS.reps, (c.s[1] || 0) + n * (c.it.time ? 5 : 1)));
        edMark(c.s);
        commit().then(function () { paintRows(true); });
      },
      sign: function (b) { var c = setOf(b); if (!c || !c.s[0]) return; c.s[0] = Math.max(GYM.LIMITS.kgMin, -c.s[0]); edMark(c.s); commit().then(function () { paintRows(true); }); },
      'add-set': function (b) {
        var ex = W().ex, i = pos(b).i, x = ex[i], l = x.s[x.s.length - 1];
        if (countAll(ex) >= GYM.LIMITS.sets) { toast('Al massimo ' + GYM.LIMITS.sets + ' serie'); return; }
        var out = ex.slice(), s = [l ? l[0] : null, l ? l[1] : null, 0, 0];
        edMark(s);
        out[i] = copy(x, { s: x.s.concat([s]) });
        setEx(out);
      },
      'del-set': function (b) {
        var c = setOf(b), out;
        if (!c) return;
        function go() { out = W().ex.slice(); out[c.i] = copy(c.x, { s: c.x.s.filter(function (s) { return s !== c.s; }) }); unsheet(); setEx(out); }
        if (c.s[3]) ask('Tolgo una serie già segnata?', GYM.setText(c.s, c.it), ['Togli', go, true], ['No']); else go();
      },
      rest: function (b) { if (!st.rest) return; st.rest.end = Math.max(now(), st.rest.end + (+b.getAttribute('data-n')) * 1000); commit().then(paintRest); },
      'rest-end': function () { st.rest = null; commit().then(paintRest); },
      sound: function (b) {
        setPlans(function (p, rev) { return copy(p, { rev: rev, sound: !p.sound }); });
        b.setAttribute('aria-checked', String(st.cfg.plans.sound));
        unlock(); beep();
      },
      demo: function (b) {
        var id = b.getAttribute('data-id'), it = item(id);
        blurIn();
        sheet('<h3>' + esc(it.name) + '</h3>' + photo(id, true) + '<p class="g-p">' + it.m.map(function (m) { return esc(GYM.MUSCLE_LABEL[m]); }).join(', ') + '</p>' + btn('no', 'Chiudi', 'pill g-wide'), it.name);
      },
      menu: function (b) { blurIn(); menu(pos(b).i); },
      'menu-ok': function () { blurIn(); unsheet(); if (G.scr === 'seduta') { G.top = $body.scrollTop; paintScreen(); $body.scrollTop = G.top; } },
      rs: function (b) {
        var e = W().ex[pos(b).i].e, r = Math.max(0, Math.min(GYM.LIMITS.restMax, GYM.restFor(e, st.cfg.plans, st.cfg.cat) + (+b.getAttribute('data-n'))));
        setPlans(function (p, rev) { var m = copy(p.rest); delete m[e]; m[e] = r; return GYM.normPlans(copy(p, { rev: rev, rest: m })); });
        q('.g-rs').textContent = clockText(r * 1000);
      },
      up: function (b) { unsheet(); setEx(GYM.move(W().ex, pos(b).i, -1)); },
      down: function (b) { unsheet(); setEx(GYM.move(W().ex, pos(b).i, 1)); },
      ss: function (b) { ssSheet(pos(b).i); },
      'ss-t': function (b) {
        var k = pos(b).i, s = G.sheet, at = s.sel.indexOf(k);
        ssSheet(s.i, at >= 0 ? s.sel.filter(function (x) { return x !== k; }) : s.sel.concat([k]));
        var again = $sheet.querySelector('[data-i="' + k + '"]');
        if (again) again.focus({ preventScroll: true });
      },
      'ss-ok': function () {
        var s = G.sheet, first = W().ex[Math.min.apply(null, s.sel)], ex = GYM.group(GYM.ungroup(W().ex, s.i), s.sel);
        unsheet();
        if (!ex) { toast('Non si possono unire'); return; }
        setEx(ex, ex.map(function (x) { return x.e; }).indexOf(first.e));
      },
      'ss-no': function (b) { unsheet(); setEx(GYM.ungroup(W().ex, pos(b).i)); },
      rm: function (b) {
        var i = pos(b).i, x = W().ex[i], n = GYM.doneSets({ ex: [x] });
        function go() { unsheet(); setEx(GYM.removeEx(W().ex, i)); }
        if (n) ask('Tolgo ' + item(x.e).name + '?', 'Ha ' + plural(n, 'serie segnata', 'serie segnate') + ': si toglie anche quello.', ['Togli', go, true], ['No']); else go();
      },
      add: function () { G.P = { q: '', m: '', eq: '', hidden: false, all: false, rep: null, sel: [] }; show('picker'); },
      swap: function (b) { var i = pos(b).i; G.P = { q: '', m: item(W().ex[i].e).m[0] || '', eq: '', hidden: false, all: false, rep: i, sel: [] }; show('picker'); },
      pick: function (b) {
        var id = b.getAttribute('data-id'), s = G.P.sel, at = s.indexOf(id), on = at < 0;
        if (G.P.rep != null || W().ex.some(function (x) { return x.e === id; })) { pick(id); return; }
        if (on) s.push(id); else s.splice(at, 1);
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
        if (on) anim(b.querySelector('.g-plus'), [{ transform: 'scale(.7)' }, { transform: 'scale(1.14)', offset: 0.45 }, { transform: 'none' }], 400, 'ease-out');
        paintSel();
      },
      'pick-ok': function () { addMany(G.P.sel); },
      tips: function () { addMany(tipsFor(W()), TIP_SETS); },
      mus: function (b) {
        G.P.m = b.getAttribute('data-m');
        all('.g-chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c === b)); });
        b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: moves() ? 'smooth' : 'auto' });
        paintList();
        anim(q('.g-list'), [{ opacity: 0 }, { opacity: 1 }], 260, 'ease-out');
      },
      'pick-no': function () { show('seduta'); },
      all: function () { G.P.all = true; paintList(); },
      hidden: function () { G.P.hidden = !G.P.hidden; paintList(); },
      'new': function () {
        if (!known('cat')) { toast('Aspetto gli esercizi dal Mac: riprova con la rete'); return; }
        show('nuovo');
      },
      'new-no': function () { show('picker'); },
      'new-ok': function () {
        var ids = Object.keys(macLast() || {}), rev = bump('cat');
        st.sessions.concat(W() ? [W()] : []).forEach(function (s) { arr(s.ex).forEach(function (x) { ids.push(x.e); }); });
        var r = GYM.newCustom(st.cfg.cat, { name: q('#g-n').value, eq: q('#g-e').value, m: [q('#g-m').value], m2: [], time: q('#g-t').checked }, ids, rev);
        if (r.error) {
          q('.g-err').textContent = { nome: 'Scrivi il nome.', doppio: 'C\'è già un esercizio con questo nome.', attrezzo: 'Scegli l\'attrezzo.', muscolo: 'Scegli il muscolo.', pieni: 'Sono già 30, il massimo.' }[r.error];
          return;
        }
        st.cfg.cat = r.cat;
        saveCfg().then(function () { if (G.P.rep != null) pick(r.id); else addMany(G.P.sel.concat([r.id])); });
      },
      prune: function () { show('sfoltisci', 'picker'); },
      'prune-no': function () { show(G.arg === 'fine' ? 'sedute' : 'picker', G.arg === 'fine' ? 'fine' : null); },
      'prune-ok': function () {
        var ids = all('[data-f="hide"]:checked').map(function (c) { return c.value; }), back = G.arg;
        setCat(function (c, rev) { return GYM.setHidden(c, ids, true, rev); });
        setPlans(function (p, rev) { return GYM.pruneAnswer(p, totalDone(), true, rev); }).then(function () {
          show(back === 'fine' ? 'sedute' : 'picker', back === 'fine' ? 'fine' : null);
          toast(plural(ids.length, 'esercizio nascosto', 'esercizi nascosti'));
        });
      },
      end: function () { blurIn(); endSheet(); },
      'end-ok': function (b) { b.disabled = true; blurIn(); finish(); },
      see: function (b) { show('dettaglio', b.getAttribute('data-id')); },
      'see-no': function () { show('sedute'); },
      del: function () {
        var s = byId(G.arg);
        ask('Elimino la seduta ' + dayText(s.day, today()) + '?', sum(s) + '. Sparisce anche dal Mac.', ['Elimina', function () { saveSession(GYM.tombstone(s)).then(function (r) { if (r) show('sedute'); }); }, true], ['No']);
      },
      fix: function () {
        var s = byId(G.arg);
        G.ed = { base: s, d: JSON.parse(JSON.stringify(copy(s, { ex: s.ex.map(function (x) { return copy(x, { s: x.s.map(function (t) { return t.concat([1]); }) }); }) }))) };
        G.ed.was = JSON.stringify(G.ed.d); G.edit = null; G.top = 0;
        show('seduta');
      },
      'ed-no': function () {
        var id = G.ed.base.id;
        function out() { unsheet(); G.ed = null; show('dettaglio', id); }
        blurIn();
        if (JSON.stringify(G.ed.d) !== G.ed.was) ask('Butto le correzioni?', '', ['Butta', out, true], ['Continuo']); else out();
      },
      'ed-save': function () {
        blurIn();
        var d = G.ed.d, b = G.ed.base, s = GYM.normSession(copy(b, { rev: b.rev + 1, plan: d.plan, note: d.note, ex: d.ex.map(function (x) {
          return copy(x, { s: x.s.filter(function (t) { return t[3] > 0; }).map(function (t) { return t.slice(0, 3); }) });
        }) }), st.cfg.cat);
        if (!GYM.doneSets(s)) { toast('Senza serie: usa «Elimina»'); return; }
        function go() { saveSession(s).then(function (r) { if (r) { G.ed = null; show('dettaglio', s.id); } }); }
        var open = countAll(d.ex) - GYM.doneSets(d);
        if (open) ask('Salvo le correzioni?', openText(open), ['Salva', go], ['Continuo']); else go();
      },
      yes: function () { var f = G.sheet && G.sheet.yes; if (f) f(); },
      no: function () { var f = G.sheet && G.sheet.no; if (f) f(); else unsheet(); }
    };
    el.addEventListener('click', function (e) {
      if (G.saving) return;
      if (e.target === $over && !(G.sheet && G.sheet.keep)) { ACT['menu-ok'](); return; }
      var b = e.target.closest('[data-g]');
      if (b && !b.disabled) ACT[b.getAttribute('data-g')](b);
    });

    function behind(v) { arr(o.behind).forEach(function (x) { if (x) x.inert = v; }); doc.documentElement.classList.toggle('gym-on', v); }

    var vv = root.visualViewport;
    // Keyboard open: the screen takes the height that can really be seen. Without a field in use it is full height, because iOS
    // sometimes leaves visualViewport short after the keyboard.
    function fit() {
      if (!G.open || !vv) return;
      var a = doc.activeElement, kb = !!a && a.matches('input:not([type="checkbox"]),textarea');
      el.style.setProperty('--g-h', Math.round(kb ? vv.height : root.innerHeight) + 'px'); el.style.setProperty('--g-top', Math.round(vv.offsetTop) + 'px');
      if (kb && a.classList.contains('g-in')) a.closest('.g-set').scrollIntoView({ block: 'nearest' });
    }
    if (vv) {
      vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
      el.addEventListener('focusout', function () { [120, 500].forEach(function (ms) { setTimeout(fit, ms); }); });
    }

    // plan = the plan of the day, null = to be chosen; to = 'sedute' opens the list.
    function open(plan, to) {
      G.from = null;
      if (closing) { closing.onfinish = null; closing.cancel(); closing = null; el.style.pointerEvents = ''; }
      if (!G.open) {
        G.open = true; G.scr = ''; el.hidden = false; behind(true); fit();
        anim(el, [{ transform: 'translateY(100%)' }, { transform: 'none' }], 520, SHEET);
      }
      if (to === 'sedute') show('sedute');
      else if (st.draft) { show('seduta'); toNext(); var s = staleNow(); if (s) staleSheet(s); }
      else if (plan && !G.badRead) begin(GYM.nextPlan(plan, st.sessions, st.cfg.plans));
      else show('inizio');
      var h = $head.querySelector('h2');
      if (h && $over.hidden) h.focus({ preventScroll: true });
    }
    var closing = null;
    function close() {
      blurIn(); unsheet();
      G.open = false; G.asks = []; behind(false);
      if (el.getAnimations) el.getAnimations().forEach(function (a) { a.cancel(); });
      closing = anim(el, [{ transform: 'none' }, { transform: 'translateY(100%)' }], 340, 'cubic-bezier(.4,0,.7,.2)');
      if (closing) {
        el.style.pointerEvents = 'none';
        closing.onfinish = closing.oncancel = function () { closing = null; el.style.pointerEvents = ''; if (!G.open) el.hidden = true; };
      } else el.hidden = true;
      wake(); paintStrip(); o.changed();
      if (!busy()) o.idle();
    }
    function busy() { return !!(st.draft || G.ed || G.open); }

    // Rows for the workout section of the page: what was done today, the button to start or resume, past workouts.
    function entry(plan) {
      var turn = plan && GYM.nextPlan(plan, st.sessions, st.cfg.plans);
      var L = GYM.live(st.sessions).filter(function (s) { return s.day === today(); });
      return L.map(function (s) {
        return '<div class="row"><span class="ic g-did">' + OK_SVG + '</span><span class="t">' + esc(GYM.planLabel(s.plan, st.cfg.plans)) + ' segnata</span><span class="m">' + esc(sum(s)) + '</span></div>';
      }).join('') + '<div class="row g-entry"><button type="button" class="pill yes" data-action="gym-open"' + (plan ? ' data-plan="' + plan + '"' : '') + '>' +
        (st.draft ? 'Riprendi ' + (st.draft.plan === 'libera' ? 'la seduta' : GYM.planLabel(st.draft.plan, st.cfg.plans)) : 'Inizia ' + (turn ? GYM.planLabel(turn, st.cfg.plans) : 'una seduta')) + '</button>' +
        '<button type="button" class="pill" data-action="gym-sedute">Sedute</button></div>';
    }
    doc.addEventListener('visibilitychange', function () { wake(); if (doc.visibilityState === 'visible') { paintStrip(); tick(); } });

    return { load: load, onBlock: onBlock, sync: sync, forget: forget, open: open, close: close, busy: busy, entry: entry, tick: tick, state: function () { return st; },
      left: function () { return G.badRead ? null : leftOf(st); } };
  }

  var GYMUI = Object.assign({ create: create }, PURE);
  if (typeof module !== 'undefined' && module.exports) module.exports = GYMUI;
  if (root) root.GYMUI = GYMUI;
})(typeof window !== 'undefined' ? window : null, typeof window !== 'undefined' ? window.GYM : require('./gym.js'));
