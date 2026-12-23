

(function (root) {
  'use strict';
  function AB() { return (root && root.AB) || require('./logic.js'); }
  var SWITCHES = ['plan', 'learn', 'facts', 'quiet'], DAYKINDS = ['riprendi', 'recupero', 'leggera'], LEARN = ['allunga', 'avviso', 'smetti'];
  var MUTES = ['giornata', 'riprendi', 'recupero', 'leggera', 'gap', 'schema'], ANSWERS = ['si', 'no', 'ignorato', 'annullato', 'caduta'];
  var LOG_MAX = 800, LOG_DAYS = 120, PLAN_MAX = 30, PLAN_DAYS = 21, FACT_MAX = 30, OPS_MAX = 6, BODY_MAX = 220, PIECES = 4;
  var NEED = 60;
  var BLOCK_MIN = 105;
  var FAR = 7;
  // General limits of the day, in minutes: a proposal places nothing before 8:00 or after 20:00 (LATE, or the hour the user asked to
  // remember), waits for the data of the night until 8:45 and moves study blocks only until 18:00.
  var EARLY = 480, LATE = '20:00', NIGHT_WAIT = 525, NOON = 720, STUDY_END = 1080, NIGHT = 1380;
  var CLASH = ['appuntamento', 'studio', 'esame', 'lezione'];
  var KEY_RE = /^(?:plan-\d{8}-[12]|fact-\d{8})$/, ISO_RE = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;
  var FULL = 'Ho già ' + FACT_MAX + ' ricordi: togline uno.', GONE = 'Questo ricordo non c\'è più.', BLANK = 'Scrivi che cosa devo ricordare.';
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function num(x) { return typeof x === 'number' && isFinite(x); }
  function str(x, n) { return typeof x === 'string' ? AB().oneLine(x, n) : ''; }
  function idOk(x) { return typeof x === 'string' && !!x && x.length <= 200 && x !== '__proto__'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function mins(t) { var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }
  function night(t) { var m = mins(t); return m != null && m < NOON ? m + 1440 : m; }
  function ymd(ms) { return AB().ymd(new Date(ms)); }
  function minOf(ms) { var d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); }
  function msAt(day, m) { return new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), Math.floor(m / 60), m % 60).getTime(); }
  function iso(day, m) { return day + 'T' + hhmm(m); }
  function low(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function median(l) { l = l.slice().sort(function (a, b) { return a - b; }); var m = l.length >> 1; return l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2; }
  function al(d) { return (/^(?:8|11)\//.test(d) ? 'all\'' : 'al ') + d; }

  var PLAIN = /^(?:esami?|prova|orale|scritto|appello|parziale|finale|ripasso|attivo|voce|generale|lezion[ei]|del|dei|della|delle|con|per)$/;
  function word(s) { return AB().subjectKey(s).split(' ').filter(function (w) { return w.length >= 3 && !PLAIN.test(w); })[0] || ''; }

  function normSettings(o) { var r = {}; SWITCHES.forEach(function (k) { r[k] = !(isObj(o) && o[k] === false); }); return r; }
  function setOn(state, k) { return normSettings(isObj(state && state.settings) ? state.settings.brain : null)[k] === true; }
  function turn(state, k, on) {
    if (SWITCHES.indexOf(k) < 0) return false;
    var r = normSettings(state.settings.brain);
    r[k] = on === true;
    if (SWITCHES.every(function (x) { return r[x]; })) delete state.settings.brain; else state.settings.brain = r;
    return true;
  }
  function empty() { return { upTo: null, facts: [], log: [], plan: [], mute: {} }; }
  function get(state) { return isObj(state && state.brain) ? Object.assign(empty(), state.brain) : empty(); }
  function brain(state) {
    var b = isObj(state.brain) ? state.brain : (state.brain = {}), e = empty();
    Object.keys(e).forEach(function (k) { if (b[k] === undefined) b[k] = e[k]; });
    return b;
  }
  function normFact(f) {
    if (!isObj(f) || !/^f-[a-z0-9-]{1,24}$/.test(f.id || '')) return null;
    var t = str(f.text, 120), v = null, until = AB().isRealYmd(f.until) ? f.until : null;
    if (f.k === 'sera') v = mins(f.v) >= 720 && mins(f.v) <= 1320 ? f.v : null;
    else if (f.k === 'posto') v = str(f.v, 40) || null;
    else if (f.k === 'piu') v = until && isObj(f.v) && word(f.v.s) && [15, 30, 45].indexOf(f.v.m) >= 0 ? { s: str(f.v.s, 40), m: f.v.m } : null;
    if (!t || (f.k !== 'libero' && !v)) return null;
    return { id: f.id, k: f.k, v: v, text: t, src: ['mano', 'nota', 'dati'].indexOf(f.src) >= 0 ? f.src : 'mano', at: num(f.at) ? f.at : 0,
      until: f.k === 'piu' ? until : null };
  }

  function sameFact(a, b) { return a.k === b.k && a.k !== 'libero' && (a.k !== 'piu' || word(a.v.s) === word(b.v.s)); }
  function normLog(v) {
    if (!isObj(v) || !/^[a-z]{2,10}$/.test(v.t || '') || !AB().isRealYmd(v.d)) return null;
    var o = { t: v.t, k: str(v.k, 80), d: v.d, at: num(v.at) ? v.at : 0 };
    if (!o.k) return null;
    if (typeof v.a === 'string') o.a = v.a.slice(0, 12);
    ['p', 'f', 'o', 'c'].forEach(function (k) { if (num(v[k]) && v[k] >= 0) o[k] = v[k]; });
    return o;
  }
  function normMute(k, m) {
    if (MUTES.indexOf(k) < 0 || !isObj(m)) return null;
    var time = k === 'giornata' && m.off !== true && mins(m.time) != null ? m.time : null;
    return m.off === true || time ? { off: m.off === true, time: time, at: num(m.at) ? m.at : 0 } : null;
  }
  function span(a, b, day) { return ISO_RE.test(a) && ISO_RE.test(b) && a.slice(0, 10) === day && b.slice(0, 10) === day && a < b; }
  function normOp(o, key, day) {
    if (!isObj(o)) return null;
    var L = AB(), t = str(o.title, 120), was = arr(o.was), to = arr(o.to);
    if (o.o === 'set') return idOk(o.id) && span(was[0], was[1], day) && span(to[0], to[1], day) ? { o: 'set', id: o.id, was: [was[0], was[1]], to: [to[0], to[1]] } : null;
    if (o.o === 'add') return o.id === key + 'a' && t && span(o.start, o.end, day) ? { o: 'add', id: o.id, of: idOk(o.of) ? o.of : null, todo: L.normTodo(o.todo),
      title: t, start: o.start, end: o.end, folder: L.normFolder(o.folder) } : null;
    return o.o === 'light' && idOk(o.id) && o.day === day && t ? { o: 'light', day: day, id: o.id, title: t } : null;
  }
  function normSet(s) {
    if (!isObj(s)) return null;
    if (isObj(s.fact)) { var f = normFact(Object.assign({}, s.fact, { id: 'f-0' })); return f ? { fact: { k: f.k, v: f.v, text: f.text, until: f.until } } : null; }
    if (isObj(s.mute)) { var m = normMute(s.mute.id, s.mute); return m ? { mute: m.off ? { id: s.mute.id, off: true } : { id: s.mute.id, time: m.time } } : null; }
    return s.ask === false ? { ask: false } : null;
  }
  function normUndo(u) {
    if (!isObj(u)) return null;
    if (typeof u.fact === 'string') return { fact: u.fact.slice(0, 26), was: normFact(u.was) };
    if (MUTES.indexOf(u.mute) >= 0) return { mute: u.mute, was: normMute(u.mute, u.was) };
    return u.ask === true ? { ask: true } : null;
  }

  function normPlan(p) {
    if (!isObj(p) || !KEY_RE.test(p.key || '') || !AB().isRealYmd(p.d) || !AB().isRealYmd(p.day) || p.day < p.d || !num(p.end)) return null;
    var today = DAYKINDS.indexOf(p.k) >= 0, ops = arr(p.ops).map(function (o) { return normOp(o, p.key, p.day); }), set = p.set == null ? null : normSet(p.set);
    if (p.key.charAt(0) === 'f' ? p.k !== 'ricordo' : !today && LEARN.indexOf(p.k) < 0) return null;
    if (ops.length > OPS_MAX || ops.indexOf(null) >= 0 || (today ? !ops.length || !num(p.fin) || p.set != null : !set || ops.length)) return null;
    var t = str(p.title, 120), src = isObj(p.src) ? idOk(p.src.of) ? { of: p.src.of } : str(p.src.s, 60) ? { s: str(p.src.s, 60) } : null : null;
    if (!t || (p.a != null && ANSWERS.indexOf(p.a) < 0)) return null;
    return { key: p.key, k: p.k, d: p.d, day: p.day, at: num(p.at) ? p.at : 0, end: p.end, fin: num(p.fin) ? p.fin : null, a: p.a == null ? null : p.a, aAt: num(p.aAt) ? p.aAt : null,
      vote: p.vote === 'utile' || p.vote === 'inutile' ? p.vote : null, undo: normUndo(p.undo), title: t, why: str(p.why, 240), done: str(p.done, 160), ops: ops, set: set, src: src };
  }

  function norm(o, today) {
    if (!isObj(o)) return null;
    if (!AB().isRealYmd(today)) today = ymd(Date.now());
    var L = AB(), out = empty(), old = L.addDays(today, -LOG_DAYS), pOld = L.addDays(today, -PLAN_DAYS), ids = {};
    out.upTo = L.isRealYmd(o.upTo) && o.upTo <= today ? o.upTo : null;
    arr(o.facts).map(normFact).reverse().forEach(function (f) {
      if (f && !(f.until && f.until < today) && !out.facts.some(function (x) { return x.id === f.id || sameFact(x, f); })) out.facts.unshift(f);
    });
    out.facts = out.facts.slice(-FACT_MAX);
    out.log = arr(o.log).map(normLog).filter(function (v) { return v && v.d >= old; }).slice(-LOG_MAX);
    out.plan = arr(o.plan).map(normPlan).filter(function (p) { var ok = p && p.d >= pOld && !ids[p.key]; if (ok) ids[p.key] = true; return ok; }).slice(-PLAN_MAX);
    MUTES.forEach(function (k) { var m = normMute(k, isObj(o.mute) ? o.mute[k] : null); if (m) out.mute[k] = m; });
    return out.upTo || out.facts.length || out.log.length || out.plan.length || Object.keys(out.mute).length ? out : null;
  }
  function vac(state, day) {
    var l = arr(state.vacations).filter(function (v) { return isObj(v) && day >= v.from && day <= v.to; });
    return l.filter(function (v) { return v.type === 'esame'; })[0] || l[0] || null;
  }

  function mode(state, day) {
    if (AB().beforeStart(state, day)) return 'fermo';
    var v = vac(state, day);
    if (v && v.type !== 'esame') return 'pausa';
    if (day < AB().OS_START) return 'raccolta';
    return v ? 'esame' : 'attivo';
  }

  function log(state, v) {
    v = normLog(v);
    if (!v) return false;
    var b = brain(state);
    if (v.t === 'ore') b.log = b.log.filter(function (x) { return !(x.t === 'ore' && x.k === v.k && x.d === v.d); });
    b.log = b.log.concat([v]).slice(-LOG_MAX);
    return true;
  }
  function fact(state, k) { return setOn(state, 'facts') ? get(state).facts.filter(function (f) { return f.k === k; })[0] || null : null; }
  function late(state) { var f = fact(state, 'sera'); return mins(f ? f.v : LATE); }

  function exams(state, events, ctx, day) {
    var L = AB(), out = {};
    function add(date, name, time) {
      var w = L.isRealYmd(date) && date >= day ? word(name) : '', k = date + '|' + w;
      if (!w) return;
      if (!out[k]) out[k] = { date: date, word: w, name: cap(w), time: null, type: 'esame', days: L.diffDays(day, date) };
      if (time && !out[k].time) out[k].time = time;
    }
    arr(state.vacations).forEach(function (v) { if (isObj(v) && v.type === 'esame') add(v.from, v.name); });
    events.forEach(function (e) { if (e.kind === 'esame') add(e.date, e.title, e.time); });
    try { arr(L.ctxExams(isObj(ctx) ? ctx : {}, day, events)).forEach(function (x) { add(x.date, x.name, x.time); }); } catch (e) {  }
    var l = Object.keys(out).map(function (k) { return out[k]; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    l.forEach(function (x) {
      events.some(function (e) {
        var m = e.kind === 'studio' && word(L.blockSubject(e.title)) === x.word ? /\b(orale|scritto)\s+\d{1,2}\/\d{1,2}/i.exec(e.title) : null;
        if (m) x.type = m[1].toLowerCase();
        return !!m;
      });
    });
    return l;
  }
  function examOf(list, subject) { var w = word(subject); return list.filter(function (x) { return x.word === w; })[0] || null; }
  function whenExam(x, day) { var n = AB().diffDays(day, x.date); return x.type + (n === 0 ? ' oggi' : n === 1 ? ' domani' : ' ' + AB().dayLong(x.date)); }
  function alExam(x) { return (x.type === 'scritto' ? 'allo ' : 'all\'') + x.type + ' di ' + AB().dayLong(x.date); }
  function plain(s) { var r = s.replace(/^Ripasso /, ''); return word(r) ? r : s; }

  function dayBlocks(events, day) {
    var L = AB();
    return events.filter(function (e) { return !e.allDay && mins(e.time) != null && mins(e.endTime) != null && e.date <= day && e.endDate >= day; }).map(function (e) {
      var a = e.date < day ? 0 : mins(e.time), b = e.endDate > day || e.endTime === '00:00' ? 1440 : mins(e.endTime), one = e.date === e.endDate && b < 1440;
      return { id: e.id, title: e.title, subject: plain(L.blockSubject(e.title)), kind: one ? e.kind : '', a: a, b: b, folder: e.folder || null, todo: e.todo || [] };
    }).filter(function (x) { return x.b > x.a; }).sort(function (x, y) { return x.a - y.a || x.b - y.b; });
  }
  function freeWindows(blocks, from, to) {
    var t = from, out = [];
    blocks.forEach(function (x) { if (x.a > t) out.push({ a: t, b: Math.min(x.a, to) }); t = Math.max(t, x.b); });
    if (t < to) out.push({ a: t, b: to });
    return out.filter(function (w) { return w.b > w.a; });
  }

  function place(blocks, xs, s, need, from, to, swap) {
    var sx = examOf(xs, s), free = (swap ? [] : freeWindows(blocks, from, to)).map(function (w) {
      var after = blocks.some(function (x) { return x.kind === 'studio' && x.b === w.a; });
      return after && w.b - w.a >= need + 15 ? { a: w.a + 15, b: w.b } : w;
    }).filter(function (w) { return w.b - w.a >= need; })[0];
    if (free) return { a: free.a, b: free.a + need, cut: null, exam: null };
    var c = blocks.filter(function (x) {
      if (x.kind !== 'studio' || !idOk(x.id) || x.a < from || word(x.subject) === word(s) || x.b - x.a < BLOCK_MIN || x.a + need > to) return false;
      if (blocks.some(function (y) { return y !== x && (!y.kind || CLASH.indexOf(y.kind) >= 0) && y.a < x.a + need && y.b > x.a; })) return false;
      var ex = examOf(xs, x.subject);
      return !ex || (!!sx && AB().diffDays(sx.date, ex.date) >= FAR);
    }).map(function (x) { return { x: x, ex: examOf(xs, x.subject) }; }).sort(function (p, q) {
      var a = p.ex ? p.ex.date : '9999', b = q.ex ? q.ex.date : '9999';
      return a < b ? 1 : a > b ? -1 : (q.x.b - q.x.a) - (p.x.b - p.x.a) || q.x.a - p.x.a;
    })[0];
    return c ? { a: c.x.a, b: c.x.a + need, cut: c.x, exam: c.ex } : null;
  }

  function sig(state) { var b = get(state); return JSON.stringify([b.plan, b.facts, normSettings((state.settings || {}).brain), arr(state.vacations)]); }
  function ts(x) { return String(x).slice(0, 16); }
  function added(id, title, a, b, why, folder, todo) {
    return { id: id, cal: '27 OS', title: title, start: a, end: b, allDay: false, location: '', kind: 'studio', how: 'regola', why: why, folder: folder || null, todo: todo || [] };
  }

  function patch(evs, p) {
    var out = evs.slice(), adds = p.ops.filter(function (o) { return o.o === 'add'; }), ok = p.ops.every(function (o) {
      var i = -1;
      if (o.o === 'add') return true;
      out.some(function (e, n) { if (isObj(e) && e.id === o.id) i = n; return i >= 0; });
      if (i < 0) return false;
      var e = out[i], same = o.o === 'set' ? ts(e.start) === o.was[0] && ts(e.end) === o.was[1] : e.kind === 'allenamento' && ts(e.start).slice(0, 10) === o.day;
      if (same) out[i] = Object.assign({}, e, o.o === 'set' ? { start: o.to[0], end: o.to[1] } : { title: o.title });
      return same;
    });
    if (!ok || adds.some(function (o) {
      return out.some(function (e) { return isObj(e) && !e.allDay && CLASH.indexOf(e.kind) >= 0 && ts(e.start) < o.end && ts(e.end) > o.start; });
    })) return null;
    return out.concat(adds.map(function (o) { return added(o.id, o.title, o.start, o.end, 'proposta accettata', o.folder, o.todo); }));
  }

  function extra(evs, state) {
    (setOn(state, 'facts') ? get(state).facts : []).forEach(function (f) {
      if (f.k !== 'piu') return;
      var L = AB(), list = L.agendaEvents({ events: evs }), d1 = L.addDays(ymd(f.at), 1), d0 = d1 < L.OS_START ? L.OS_START : d1, xs = exams(state, list, null, d0), days = {};
      list.forEach(function (e) { if (e.kind === 'studio' && !e.allDay && e.date >= d0 && e.date < f.until && word(L.blockSubject(e.title)) === word(f.v.s)) days[e.date] = e; });
      Object.keys(days).forEach(function (d) {
        var at = place(dayBlocks(list, d), xs, f.v.s, f.v.m, EARLY, late(state));
        if (!at) return;
        evs = evs.map(function (e) { return at.cut && isObj(e) && e.id === at.cut.id ? Object.assign({}, e, { start: iso(d, at.b) }) : e; })
          .concat([added('piu-' + d.replace(/-/g, '') + '-' + word(f.v.s), f.v.s + ' — tempo in più', iso(d, at.a), iso(d, at.b), 'tempo in più', days[d].folder, days[d].todo)]);
      });
    });
    return evs;
  }

  function patched(json, state) {
    var r = { json: json, off: [] };
    if (!isObj(json) || !Array.isArray(json.events)) return r;
    var evs = extra(json.events, state);
    (setOn(state, 'plan') ? get(state).plan : []).forEach(function (p) {
      if (p.a !== 'si' || !p.ops.length) return;
      var x = patch(evs, p);
      if (x) evs = x; else r.off.push(p);
    });
    if (evs !== json.events) r.json = Object.assign({}, json, { events: evs });
    return r;
  }

  var memo = null;
  function overlay(json, state) {
    var g = sig(state);
    if (!memo || memo.json !== json || memo.sig !== g) memo = { json: json, sig: g, r: patched(json, state).json };
    return memo.r;
  }

  var SIG = [
    ['hours', function (v, m) { return v <= m - 1; }, 'notte di', ' ore'], ['hrv', function (v, m) { return v <= m * 0.88; }, 'HRV', ''],
    ['score', function (v, m) { return v <= m - 8; }, 'sonno', ' su 100'], ['fc', function (v, m) { return v >= m + 3; }, 'cuore a riposo', ''],
    ['bb', function (v, m) { return v <= m - 15; }, 'Body Battery', '']];
  function signals(state, day) {
    var L = AB(), n = L.garminNight(state, L.addDays(day, -1)), g = L.garminDay(state, day), h = L.garminHealth(state, day);
    return { hours: n ? n.hours : null, hrv: h ? h.hrv : null, score: n ? n.score : null, fc: g ? g.restingHr : null, bb: g ? g.bbMax : null, bed: n ? n.bed : null };
  }

  function recovery(state, day) {
    var L = AB(), s = signals(state, day), old = [], out = [];
    if (!num(s.score) && !num(s.hours)) return null;
    for (var i = 1; i <= 28; i++) old.push(signals(state, L.addDays(day, -i)));
    SIG.forEach(function (g) {
      var k = g[0], h = old.map(function (x) { return x[k]; }).filter(num), m = h.length ? median(h) : 0;
      if (num(s[k]) && h.length >= 10 && g[1](s[k], m)) out.push({ k: k, text: g[2] + ' ' + L.fmtNum(s[k]) + g[3] + ' (di solito ' + L.fmtNum(k === 'hours' ? Math.round(m * 10) / 10 : Math.round(m)) + ')' });
    });
    return { low: out.length >= 2, n: out.length, parts: out, text: out.slice(0, 2).map(function (x) { return x.text; }).join(', ') };
  }
  function nightReady(state, day, nowMs) { return num(signals(state, day).score) || minOf(nowMs) >= NIGHT_WAIT; }

  var ICON = { riprendi: 'studio', recupero: 'sonno', leggera: 'palestra', allunga: 'studio', avviso: 'campanella', smetti: 'campanella', ricordo: 'nota' };
  function isDay(p) { return DAYKINDS.indexOf(p.k) >= 0; }
  function find(state, key) { return get(state).plan.filter(function (p) { return p.key === key; })[0] || null; }
  function muted(state, k) { var m = get(state).mute[k]; return !!(m && m.off); }
  function notified(state, day) { var n = isObj(state.notified) ? state.notified[day] : null; return isObj(n) ? n : {}; }
  function mk(k, day, title, why, o) {
    return Object.assign({ key: null, k: k, d: null, day: day, at: 0, end: null, fin: null, a: null, aAt: null, vote: null, undo: null, title: title, why: why, done: '', ops: [], set: null, src: null }, o);
  }
  function hoursText(m) {
    return m === 60 ? 'un\'ora' : m === 30 ? 'mezz\'ora' : m < 60 ? m + ' minuti' : m % 60 ? Math.floor(m / 60) + ' h ' + pad(m % 60) : m / 60 + ' ore';
  }

  function pending(state, nowMs, alone) {
    if (mode(state, ymd(nowMs)) !== 'attivo') return null;
    var l = get(state).plan.filter(function (p) {
      return p.a == null && nowMs <= p.end && setOn(state, p.k === 'ricordo' ? 'facts' : 'plan') && (LEARN.indexOf(p.k) < 0 || setOn(state, 'learn'));
    });
    return l.filter(function (p) { return p.k !== 'ricordo'; }).pop() || (alone ? null : l.pop()) || null;
  }

  function next(state, ctx, nowMs) {
    if (!num(nowMs) || !setOn(state, 'plan') || !isObj(ctx) || !ctx.agenda) return null;
    var L = AB(), day = ymd(nowMs), m = minOf(nowMs), told = notified(state, day), base = 'plan-' + day.replace(/-/g, '') + '-';
    if (mode(state, day) !== 'attivo' || pending(state, nowMs, true)) return null;
    var asked = get(state).plan.filter(function (p) { return p.d === day && p.k !== 'ricordo'; }).length, n = asked + 1;
    if (n > 2 || [1, 2].some(function (i) { return told[base + i] && !find(state, base + i); })) return null;
    var evs = L.agendaEvents(ctx.agenda), p = null;
    if (!evs.length) return null;
    var e = { L: L, day: day, m: m, evs: evs, xs: exams(state, evs, ctx, day), bl: dayBlocks(evs, day), key: base + n, from: Math.max(EARLY, Math.ceil((m + 15) / 15) * 15), to: late(state) };
    if (m >= 300 && m < STUDY_END) {
      var first = m < NOON && !asked;
      if (first && !nightReady(state, day, nowMs)) return null;

      p = (muted(state, 'riprendi') ? null : riprendi(state, e, !first)) || (!first || muted(state, 'recupero') ? null : recupero(state, e)) || (first ? impara(state, e) : null);
    } else if (m >= mins(eveningTime(state)) && m < NIGHT && !muted(state, 'leggera')) p = leggera(state, e, L.addDays(day, 1));
    return p ? Object.assign(p, { key: e.key, d: day, at: nowMs }) : null;
  }
  function costText(at) { return at.cut ? hoursText(at.b - at.a) + ' in meno a ' + at.cut.subject + (at.exam ? ' (' + AB().dmText(at.exam.date) + ')' : '') : 'in uno spazio libero'; }

  function riprendi(state, e, todayOnly) {
    var L = e.L, plan = get(state).plan, weak = !!(recovery(state, e.day) || {}).low;
    var open = L.openBlocks(state, e.day).map(function (b) { return { b: b, x: examOf(e.xs, b.subject) }; }).filter(function (o) {
      if (!o.x || o.x.days < 1 || o.x.days > 21 || o.b.date < L.addDays(e.day, todayOnly ? 0 : o.x.days <= 2 ? -3 : -1)) return false;
      var same = plan.filter(function (p) { return p.src && p.src.of === o.b.id; });
      return !same.length || (same.length < 2 && (same[0].a === 'si' || same[0].a === 'caduta') && same[0].d < e.day);
    }).sort(function (p, q) { return p.x.date < q.x.date ? -1 : p.x.date > q.x.date ? 1 : p.b.date < q.b.date ? -1 : p.b.date > q.b.date ? 1 : 0; });
    for (var i = 0; i < open.length; i++) {
      var b = open[i].b, s = plain(b.subject), at = place(e.bl, e.xs, s, NEED, e.from, e.to, weak);

      if (!at || plan.some(function (p) { return p.d === e.day && p.a === 'no' && p.title === 'Riprendi ' + s + ' ' + hhmm(at.a) + '–' + hhmm(at.b) + '?'; })) continue;
      var what = L.blockDetail(b.title).split(' · ')[0], when = b.date === e.day ? 'oggi' : b.date === L.addDays(e.day, -1) ? 'ieri' : L.dayLong(b.date), hours = hhmm(at.a) + '–' + hhmm(at.b), ops = [];
      if (at.cut) ops.push({ o: 'set', id: at.cut.id, was: [iso(e.day, at.cut.a), iso(e.day, at.cut.b)], to: [iso(e.day, at.b), iso(e.day, at.cut.b)] });
      ops.push({ o: 'add', id: e.key + 'a', of: b.id, todo: [], title: b.title, start: iso(e.day, at.a), end: iso(e.day, at.b), folder: b.folder });
      return mk('riprendi', e.day, 'Riprendi ' + s + ' ' + hours + '?', 'Non finito ' + when + (what ? ': ' + L.cutWord(what, 60) : '') + ' · ' + whenExam(open[i].x, e.day) + ' · ' + costText(at),
        { ops: ops, src: { of: b.id }, end: msAt(e.day, at.a), fin: msAt(e.day, at.b), done: s + ' ' + hours + (at.cut ? ', poi ' + at.cut.subject + ' fino alle ' + hhmm(at.cut.b) : '') });
    }
    return null;
  }

  function cutHour(e) {
    var near = e.xs[0] || null, st = e.bl.filter(function (x) { return x.kind === 'studio' && x.b > e.from; });
    var tot = st.reduce(function (a, x) { return a + x.b - Math.max(x.a, e.from); }, 0);
    if ((near && near.days <= 3) || tot < 360) return null;
    var c = st.filter(function (x) { return idOk(x.id) && x.a >= e.from && x.b - x.a >= BLOCK_MIN; }).map(function (x) { return { x: x, ex: examOf(e.xs, x.subject) }; })
      .filter(function (y) { return !near || !y.ex || y.ex.date > near.date || near.days >= 8; })
      .sort(function (p, q) { var a = p.ex ? p.ex.date : '9999', b = q.ex ? q.ex.date : '9999'; return a < b ? 1 : a > b ? -1 : q.x.a - p.x.a; })[0];
    if (!c) return null;
    var x = c.x, end = x.b, ops = [{ o: 'set', id: x.id, was: [iso(e.day, x.a), iso(e.day, end)], to: [iso(e.day, x.a), iso(e.day, end - NEED)] }];
    st.forEach(function (y) {
      if (y.a !== end || y === x || !idOk(y.id)) return;
      ops.push({ o: 'set', id: y.id, was: [iso(e.day, y.a), iso(e.day, y.b)], to: [iso(e.day, y.a - NEED), iso(e.day, y.b - NEED)] });
      end = y.b;
    });
    return { ops: ops, x: x, exam: c.ex, end: end - NEED, left: tot - NEED, last: !st.some(function (y) { return y.b > end; }) };
  }

  function gymAhead(state, e, day) {
    var g = e.L.trainingDay(state, day, e.day).gym;
    if (!g || !g.required || g.status === 'done' || get(state).plan.some(function (p) { return p.ops.some(function (o) { return o.o === 'light' && o.day === day; }); })) return null;
    var ev = dayBlocks(e.evs, day).filter(function (x) { return x.kind === 'allenamento' && idOk(x.id) && x.title.toLowerCase().indexOf(g.label.toLowerCase()) >= 0; })[0], t = lightLabel(g.label);
    return ev && (day !== e.day || ev.a >= e.m + 30) ? { ev: ev, label: t, op: { o: 'light', day: day, id: ev.id, title: t } } : null;
  }
  function nearText(e, max) { var x = e.xs[0]; return x && x.days <= max ? ' · ' + x.name + ', ' + whenExam(x, e.day) : ''; }
  function recupero(state, e) {
    var r = recovery(state, e.day), c = r && r.low ? cutHour(e) : null, g = r && r.low ? gymAhead(state, e, e.day) : null;
    var ops = (c ? c.ops : []).concat(g ? [g.op] : []);
    if (!ops.length || ops.length > OPS_MAX) return null;
    var what = [g ? g.label : '', c ? c.last ? 'studio fino alle ' + hhmm(c.end) : 'un\'ora di studio in meno' : ''].filter(Boolean).join(' e ');
    var why = 'Recupero basso: ' + r.text + (c ? ' · un\'ora in meno a ' + c.x.subject + (c.exam ? ' (' + e.L.dmText(c.exam.date) + ')' : '') + ', restano ' + hoursText(c.left) : '') +
      (g ? ' · una serie in meno per esercizio' : '') + (c && e.xs[0] && e.xs[0].word === word(c.x.subject) ? '' : nearText(e, 14));
    return mk('recupero', e.day, 'Oggi ' + what + '?', why, { ops: ops, done: 'Oggi ' + what,
      end: Math.min.apply(null, (c ? [msAt(e.day, c.x.b - NEED)] : []).concat(g ? [msAt(e.day, g.ev.a)] : [])), fin: Math.max(c ? msAt(e.day, c.end) : 0, g ? msAt(e.day, g.ev.b) : 0) });
  }

  function leggera(state, e, day) {
    var r = recovery(state, e.day), g = r && r.low ? gymAhead(state, e, day) : null;
    if (!g || g.ev.a > NOON) return null;   // an afternoon session is decided tomorrow, with the data of the night
    return mk('leggera', day, 'Domani ' + g.label + '?', 'Recupero basso oggi: ' + r.text + ' · una serie in meno per esercizio, stessi chili' + nearText(e, 7),
      { ops: [g.op], end: msAt(day, g.ev.a), fin: msAt(day, g.ev.b), done: 'Domani ' + g.label + ': una serie in meno per esercizio' });
  }
  function lightLabel(l) { return l + (/^legs/i.test(l) ? ' leggere' : ' leggera'); }

  function light(state, day) {
    return setOn(state, 'plan') && get(state).plan.some(function (p) { return p.a === 'si' && p.ops.some(function (o) { return o.o === 'light' && o.day === day; }); });
  }

  var KIND_TEXT = { riprendi: 'di riprendere i blocchi non finiti', recupero: 'giornate più leggere', leggera: 'la palestra leggera', gap: '«Ti sta sfuggendo»', schema: 'gli schemi' };

  function impara(state, e) {
    if (!setOn(state, 'learn') || (e.xs[0] && e.xs[0].days <= 3)) return null;
    if (get(state).plan.some(function (p) { return LEARN.indexOf(p.k) >= 0 && p.d > e.L.addDays(e.day, -3); })) return null;
    return allunga(state, e) || avviso(state, e) || smetti(state, e);
  }
  function asked30(state, e, k) {
    return get(state).log.some(function (v) { return v.k === k && v.d > e.L.addDays(e.day, -30) && ['si', 'no', 'ignora'].indexOf(v.t) >= 0; });
  }
  function learn(k, e, title, why, set, s, done) { return mk(k, e.day, title, why, { set: set, src: { s: s }, end: msAt(e.day, 1320), done: done }); }
  function allunga(state, e) {
    var by = {}, from = e.L.addDays(e.day, -14), hit = null, b = get(state);
    if (!setOn(state, 'facts')) return null;
    b.log.forEach(function (v) {
      if (v.t !== 'ore' || v.d < from || v.d >= e.day || !(v.o || v.c || v.f >= 30)) return;
      (by[v.k] = by[v.k] || []).push(v.o > 0 || (v.p > 0 && v.f >= v.p + 30));
    });
    e.xs.some(function (x) {
      var s = Object.keys(by).filter(function (k) { return word(k) === x.word; })[0], l = s ? by[s] : [], n = l.filter(Boolean).length;
      if (x.days < 2 || x.days > 30 || l.length < 4 || n / l.length < 0.6 || asked30(state, e, 'allunga|' + x.word)) return false;
      if (b.facts.some(function (f) { return f.k === 'piu' && word(f.v.s) === x.word; })) return false;
      hit = learn('allunga', e, 'Allungo ' + s + ' di mezz\'ora al giorno?', 'Non finita ' + n + ' giorni su ' + l.length + ' · fino ' + alExam(x) + ' · toglie tempo solo agli esami più lontani',
        { fact: { k: 'piu', v: { s: s, m: 30 }, text: s + ' sfora: mezz\'ora in più al giorno', until: x.date } }, x.word, s + ': mezz\'ora in più al giorno fino ' + al(e.L.dmText(x.date)));
      return true;
    });
    return hit;
  }

  function eveningTime(state) {
    var m = get(state).mute.giornata, c = ((state.settings || {}).notifications || {}).sonno || {};
    return m && m.time ? m.time : mins(c.time) != null ? c.time : '22:30';
  }
  function askOn(state) { return ((state.settings || {}).adesso || {}).ask !== false; }
  function setAsk(state, on) { state.settings.adesso = Object.assign({}, state.settings.adesso, { ask: on }); }
  function avviso(state, e) {
    var b = get(state), L = e.L, from = L.addDays(e.day, -21);
    var l = b.log.filter(function (v) { return v.t === 'avviso' && v.k === 'giornata' && v.d > from; }).slice(-10), no = l.filter(function (v) { return v.a === 'ignorato'; }).length;
    if (l.length >= 10 && no >= 7 && !muted(state, 'giornata') && !asked30(state, e, 'avviso|giornata')) {
      var beds = [], why = 'Nelle ultime 10 sere non è servito ' + no + ' volte';
      for (var i = 1; i <= 21; i++) { var t = night(signals(state, L.addDays(e.day, -i)).bed); if (t != null) beds.push(t); }
      var at = beds.length >= 7 ? Math.min(1350, Math.round((median(beds) - 60) / 10) * 10) : 0;
      if (at >= mins(eveningTime(state)) + 20) return learn('avviso', e, 'Sposto l\'avviso della sera alle ' + hhmm(at) + '?', why + ' · vai a letto verso le ' + bedText(beds),
        { mute: { id: 'giornata', time: hhmm(at) } }, 'giornata', 'Avviso della sera alle ' + hhmm(at));
      return learn('avviso', e, 'Tolgo l\'avviso della sera?', why, { mute: { id: 'giornata', off: true } }, 'giornata', 'Niente più avviso della sera');
    }
    var p = 0, c = 0;
    b.log.forEach(function (v) { if (v.t === 'avviso' && v.k === 'finito' && v.d > L.addDays(e.day, -14)) { p += v.p || 0; c += v.c || 0; } });
    if (p < 10 || c / p > 0.2 || !askOn(state) || asked30(state, e, 'avviso|finito')) return null;
    return learn('avviso', e, 'Smetto di chiederti «finito?»?', (c ? 'Hai risposto ' + (c === 1 ? 'una volta' : c + ' volte') : 'Nessuna risposta') + ' su ' + p + ' in due settimane', { ask: false }, 'finito', 'Niente più domanda «finito?»');
  }
  function bedText(beds) { return hhmm(Math.round(median(beds) / 5) * 5 % 1440); }

  function tally(state, k) {
    var by = {}, l = [];
    get(state).log.forEach(function (v) {
      if (v.k.indexOf(k + '|') !== 0 || ['si', 'no', 'annulla', 'voto'].indexOf(v.t) < 0) return;
      if (!by[v.k]) { by[v.k] = {}; l.push(v.k); }
      by[v.k][v.t] = v.a || true;
    });
    return l.slice(-5).map(function (x) { var y = by[x]; return y.voto ? y.voto === 'inutile' : !!(y.no || y.annulla); });
  }
  function smetti(state, e) {
    var hit = null;
    Object.keys(KIND_TEXT).some(function (k) {
      var l = tally(state, k), n = l.filter(Boolean).length;
      if (n < 3 || muted(state, k) || asked30(state, e, 'smetti|' + k)) return false;
      hit = learn('smetti', e, 'Smetto di proporti ' + KIND_TEXT[k] + '?', 'Nelle ultime ' + l.length + ' volte ' + n + ' No o «inutile»', { mute: { id: k, off: true } }, k, 'Non te lo propongo più');
      return true;
    });
    return hit;
  }

  function logKey(p) { return p.k + '|' + (p.src && p.src.s ? p.src.s : p.key); }
  function expire(state, p, nowMs) { p.a = 'ignorato'; p.aAt = nowMs; log(state, { t: 'ignora', k: logKey(p), d: p.d, at: nowMs }); }
  function decide(state, key, yes, nowMs) {
    var p = find(state, key), back = !!p && p.a === 'ignorato' && nowMs <= p.end;
    if (!p || (p.a != null && !back)) return { ok: false, said: 'La proposta è cambiata, rispondi di nuovo' };
    if (yes === true && nowMs > p.end) { expire(state, p, nowMs); return { ok: false, said: 'Ormai è tardi per questa modifica' }; }
    var was = yes === true && p.set ? apply(state, p, nowMs) : null;
    if (yes === true && p.set && !was) return { ok: false, said: FULL };
    var b = brain(state);
    if (back) b.log = b.log.filter(function (v) { return !(v.t === 'ignora' && v.k === logKey(p)); });
    p.a = yes === true ? 'si' : 'no'; p.aAt = nowMs; p.undo = was;
    log(state, { t: p.a, k: logKey(p), d: ymd(nowMs), at: nowMs });
    if (p.k === 'leggera') touched(state, msAt(p.d, NOON), p.key);
    return { ok: true, said: p.a === 'si' ? p.done : 'Resta tutto com\'è' };
  }

  function apply(state, p, nowMs) {
    var s = p.set;
    if (s.fact) { var was = get(state).facts.filter(function (x) { return sameFact(x, s.fact); })[0] || null, f = factAdd(state, s.fact, p.k === 'ricordo' ? 'nota' : 'dati', nowMs); return f ? { fact: f.id, was: was } : null; }
    if (s.ask === false) { setAsk(state, false); return { ask: true }; }
    var m = brain(state).mute, old = m[s.mute.id] || null;
    m[s.mute.id] = { off: s.mute.off === true, time: s.mute.time || null, at: nowMs };
    return { mute: s.mute.id, was: old };
  }
  function undo(state, key, nowMs) {
    var p = find(state, key), u = p && p.undo, b = p && brain(state);
    if (!p || p.a !== 'si') return { ok: false, said: 'Non c\'è niente da annullare' };
    if (u && u.fact && b.facts.some(function (f) { return f.id === u.fact; })) b.facts = b.facts.filter(function (f) { return f.id !== u.fact; }).concat(u.was ? [u.was] : []);
    if (u && u.mute) { if (u.was) b.mute[u.mute] = u.was; else delete b.mute[u.mute]; }
    if (u && u.ask) setAsk(state, true);
    p.a = 'annullato'; p.aAt = nowMs; p.undo = null;
    log(state, { t: 'annulla', k: logKey(p), d: ymd(nowMs), at: nowMs });
    return { ok: true, said: p.ops.length ? 'Annullato: resta il calendario' : 'Annullato' };
  }

  function vote(state, key, v, nowMs) {
    var p = find(state, key);
    if ((v !== 'utile' && v !== 'inutile') || (p ? p.a !== 'si' : KEY_RE.test(key || ''))) return { ok: false, said: '' };
    if (!log(state, { t: 'voto', k: p ? logKey(p) : key, a: v, d: ymd(nowMs), at: nowMs })) return { ok: false, said: '' };
    if (p) p.vote = v;
    return { ok: true, said: 'Segnato: ' + v };
  }
  function phoneVote(state, key, v, nowMs) {
    var r = v === 'annulla' ? undo(state, key, nowMs) : v === 'togli' ? factDel(state, key) : v === 'rimetti' ? unmute(state, key) : vote(state, key, v, nowMs);
    return { ok: r.ok, said: r.said || r.error || '' };
  }

  function answered(state, block, answer, nowMs, events) {
    if (!isObj(block)) return false;
    var L = AB(), p = get(state).plan.filter(function (x) { return x.key + 'a' === block.id; })[0], src = p && p.src && p.src.of ? (state.blocks || {})[p.src.of] : null;
    if (Array.isArray(events) && setOn(state, 'quiet')) chain(events, block.id).forEach(function (e) {
      if (!(state.blocks || {})[e.id] && msAt(e.date, mins(e.endTime)) <= nowMs && !answered(state, e, answer, nowMs)) L.blockAnswer(state, e, 'done', nowMs);
    });
    if (!src) return false;
    if (answer === 'done') L.blockAnswer(state, Object.assign({}, src, { id: p.src.of }), 'done', nowMs);
    return L.blockAnswer(state, block, 'done', nowMs);
  }

  function factAdd(state, u, src, nowMs, old) {
    var l = get(state).facts, base = 'f-' + Math.floor(nowMs).toString(36), id = base, n = 0;
    while (l.some(function (x) { return x.id === id; })) id = base + '-' + ++n;
    return factPut(state, { id: id, k: u.k, v: u.v, text: u.text, src: src, at: nowMs, until: u.until || null }, old);
  }
  function factPut(state, f, old) {
    f = normFact(f);
    if (!f) return null;
    var l = get(state).facts.filter(function (x) { return x.id !== f.id && x.id !== old && !sameFact(x, f); });
    if (l.length >= FACT_MAX) return null;
    brain(state).facts = l.concat([f]);
    return f;
  }
  function flat(t) { return String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, '\'').replace(/\s+/g, ' ').trim(); }
  var HOURW = { una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, mezzogiorno: 12 }, HOURS = Object.keys(HOURW).join('|');
  var AFTER_RE = new RegExp('\\b(?:dopo|dalle|oltre|passate|verso)\\s+(?:le |l\')?(\\d{1,2}(?:[:.]\\d{2})?|' + HOURS + ')\\b');
  var TIRED_RE = /\b(non (?:rendo|studio|capisco (?:piu|niente|nulla)|mi concentro|ce la faccio piu)|non riesco (?:piu )?a (?:studiare|leggere|concentrarmi|seguire|capire|ragionare)|niente studio|rendo (?:male|poco|meno|peggio)|crollo|sono (?:cott[oa]|fus[oa])|inutile|la testa non|smetto di studiare|basta studi)/;
  var BETTER = '(?:molto |davvero |sempre )?(?:meglio|di piu|il doppio)', DOES = '(?:studio|rendo|lavoro|mi concentro)', PREP = '(in|al|allo|alla|all\'|a|da|dal|dalla|dallo)';
  var PLACE_1 = new RegExp('\\b' + PREP + '\\s?([a-z\' ]{3,30}?) ' + DOES + ' ' + BETTER), PLACE_2 = new RegExp('\\b' + DOES + ' ' + BETTER + ' ' + PREP + '\\s?([a-z\' ]{3,40})');
  var MORE_RE = /\b(sfora|sempre (?:di )?piu|il doppio|piu tempo|(?:va|vado) a rilento|non mi basta mai)\b/;

  var NOPLACE_RE = /\b(mattina|mattino|pomeriggio|sera|notte|mezzogiorno|digiuno|lungo|volte|solo|gruppo|orario|oggi|domani|ieri|adesso|ora|qui|settimana|mese|(?:lune|marte|mercole|giove|vener)di|sabato|domenica|gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b/;

  function hourOf(t) {
    var m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(t), h = m ? +m[1] : HOURW[t], i = m && m[2] ? +m[2] : 0;
    if (h == null || h > 23 || i > 59) return null;
    h = (h < 12 ? h + 12 : h) * 60 + i;
    return h >= 720 && h <= 1320 ? h : null;
  }

  function placeOf(text, prep, name) {
    name = name.replace(/ (che|perche|quando|se|ma|e|rispetto|anche)\b.*$/, '').replace(/[^a-z' ]+$/, '').trim();
    if (name.length < 3 || NOPLACE_RE.test(name)) return null;
    var f = flat(text), i = f.indexOf(prep + (prep.slice(-1) === '\'' ? '' : ' ') + name), n = prep.length + (prep.slice(-1) === '\'' ? 0 : 1) + name.length;
    return i < 0 ? null : (f.length === text.length ? text.substr(i, n) : f.substr(i, n)).trim().slice(0, 40);
  }
  function effectText(f) {
    if (f.k === 'sera') return 'Non ti propongo studio dopo le ' + f.v;
    if (f.k === 'posto') return 'Il primo avviso di studio arriva mezz\'ora prima, con il posto';
    if (f.k === 'piu') return cap(hoursText(f.v.m)) + ' in più al giorno fino ' + al(AB().dmText(f.until));
    return 'Solo da leggere: non cambia le proposte';
  }

  function understand(text, xs) {
    var t = AB().oneLine(String(text == null ? '' : text).replace(/\s+/g, ' '), 120), f = flat(t), m = AFTER_RE.exec(f), h = m && TIRED_RE.test(f) ? hourOf(m[1]) : null, v, x;
    if (!t) return null;
    if (h != null) return { k: 'sera', v: hhmm(h), text: t, until: null };
    if (((m = PLACE_1.exec(f)) && (v = placeOf(t, m[1], m[2]))) || ((m = PLACE_2.exec(f)) && (v = placeOf(t, m[1], m[2])))) return { k: 'posto', v: v, text: t, until: null };
    if (MORE_RE.test(f) && (x = arr(xs).filter(function (y) { return y.days > 0 && (' ' + f.replace(/[^a-z0-9]+/g, ' ') + ' ').indexOf(' ' + y.word + ' ') >= 0; })[0])) return { k: 'piu', v: { s: x.name, m: 30 }, text: t, until: x.date };
    return { k: 'libero', v: null, text: t, until: null };
  }
  var REMEMBER_RE = /^\s*ricorda(?:ti)?\s+che(?:\s+|$)/i;

  function dated(text, nowMs) {
    var t = String(text == null ? '' : text), day = ymd(nowMs == null ? Date.now() : nowMs), u = understand(t.replace(REMEMBER_RE, ''), []), r;
    if (!u || u.k !== 'libero' || MORE_RE.test(flat(t)) || /\b(?:il|la|ogni|di|del|al) (?:luned|marted|mercoled|gioved|venerd|sabat|domenic)/.test(flat(t))) return false;
    r = AB().parseQuickEntry(t, day);
    if (r && r.type !== 'place' && /\b(?:dal|dall['’]|fino (?:a|al|all['’])) ?(?:\d|primo|domani|oggi|luned|marted|mercoled|gioved|venerd|sabat|domenic)/.test(flat(t))) return false;
    return !!r && (r.type === 'place' || (!!r.date && (r.date > day || (!!r.time && /\b(?:oggi|stasera|stamattina|stamani|pomeriggio)\b/.test(flat(t))))));
  }
  function isRemember(text, nowMs) { return REMEMBER_RE.test(String(text == null ? '' : text)) && !dated(text, nowMs); }
  function xsNow(state, ctx, nowMs) { return exams(state, AB().agendaEvents(isObj(ctx) ? ctx.agenda : null), ctx, ymd(nowMs)); }
  function written(state, ctx, text, nowMs, old) {
    var t = AB().oneLine(String(text == null ? '' : text).replace(REMEMBER_RE, ''), 1000), long = Array.from(t).length > 120, u = understand(cap(long ? AB().cutWord(t, 120) : t), xsNow(state, ctx, nowMs)), f;
    if (!u) return { ok: false, error: BLANK };
    if (!setOn(state, 'facts')) return { ok: false, error: '«Cosa so di te» è spento: si riaccende in Impostazioni.' };
    f = factAdd(state, u, 'mano', nowMs, old);
    return f ? { ok: true, said: (old ? 'Corretto. ' : 'Me lo ricordo. ') + effectText(f) + (long ? '. Era lunga: ho tenuto le prime 120 lettere' : ''), fact: f } : { ok: false, error: FULL };
  }
  function remember(state, ctx, text, nowMs) { return written(state, ctx, text, nowMs, null); }
  function factOf(state, id) { return get(state).facts.filter(function (f) { return f.id === id; })[0] || null; }
  function factEdit(state, ctx, id, text, nowMs) { return factOf(state, id) ? written(state, ctx, text, nowMs, id) : { ok: false, error: GONE }; }
  function factDel(state, id) {
    var f = factOf(state, id);
    if (!f) return { ok: false, error: GONE };
    brain(state).facts = get(state).facts.filter(function (x) { return x.id !== id; });
    return { ok: true, said: 'Dimenticato: ' + f.text, fact: f };
  }

  function unmute(state, id) {
    if (id === 'finito' && !askOn(state)) setAsk(state, true);
    else if (get(state).mute[id]) delete brain(state).mute[id];
    else return { ok: false, said: 'È già com\'era' };
    return { ok: true, said: 'Rimesso com\'era' };
  }
  function askedOff(state) { return !askOn(state) && get(state).log.some(function (v) { return v.t === 'si' && v.k === 'avviso|finito'; }); }

  function forget(state) {
    var up = get(state).upTo;
    if (askedOff(state)) setAsk(state, true);
    delete state.brain;
    if (up) brain(state).upTo = up;
    return { ok: true, said: 'Dimenticato tutto' };
  }

  function fromNote(state, ctx, date, text, nowMs) {
    var L = AB(), day = ymd(nowMs), b = get(state), key = 'fact-' + day.replace(/-/g, ''), hit = null, xs;
    if ((date !== day && date !== L.addDays(day, -1)) || !setOn(state, 'facts') || mode(state, day) !== 'attivo' || !L.noteCanGo(state, text)) return null;
    if (b.facts.length >= FACT_MAX || b.plan.some(function (p) { return p.k === 'ricordo' && (p.key === key || (p.a == null && nowMs <= p.end)); })) return null;
    xs = xsNow(state, ctx, nowMs);
    String(text || '').split(/[.!?;\n]+/).some(function (x) {
      x = x.trim();
      var u = x.length >= 8 && x.length <= 160 ? understand(cap(x), xs) : null, tag = L.oneLine(flat(x), 60);
      if (!u || u.k === 'libero' || b.log.some(function (v) { return v.k === 'ricordo|' + tag; })) return false;
      if (b.facts.some(function (f) { return sameFact(f, u) && (u.k === 'piu' || flat(f.v) === flat(u.v)); })) return false;
      hit = mk('ricordo', day, 'Me lo ricordo?', (date === day ? 'Oggi' : 'Ieri') + ' hai scritto «' + L.cutWord(x, 80) + '» · ' + effectText(u),
        { key: key, d: day, at: nowMs, set: { fact: { k: u.k, v: u.v, text: u.text, until: u.until } }, src: { s: tag }, end: msAt(L.addDays(day, 1), 1439), done: 'Me lo ricordo. ' + effectText(u) });
      return true;
    });
    if (hit) ask(state, hit);
    return hit;
  }
  function ask(state, p) { var b = brain(state); b.plan = b.plan.concat([p]).slice(-PLAN_MAX); }

  function card(state, ctx, nowMs) {
    var day = ymd(nowMs), md = mode(state, day), p = pending(state, nowMs), l = setOn(state, 'plan') ? get(state).plan.filter(isDay) : [];
    if (md !== 'attivo' && md !== 'esame') return null;
    function out(x, st, title, why) {
      var li = x.ops.filter(function (o) { return o.o === 'light'; })[0];
      function og(t) { return x.day === day ? t.replace(/^Domani /, 'Oggi ') : t; }
      return { key: x.key, k: x.k, state: st, icon: ICON[x.k], title: og(title), why: why, done: og(x.done), light: li ? li.day : null, end: x.end, fin: x.fin };
    }
    if (p) return out(p, 'ask', p.title, p.why);
    p = l.filter(function (x) { return x.a === 'si' && nowMs < x.fin; }).pop();
    if (p) return out(p, 'on', p.done, p.ops.some(function (o) { return o.o !== 'light'; }) ? 'Solo in 27 OS: Google Calendar resta com\'è' : 'Stessi chili: la scheda sul telefono è già più corta');
    p = l.filter(function (x) { return x.a === 'caduta' && nowMs < x.fin; }).pop();
    if (p) return out(p, 'off', p.done, 'Non vale più: il calendario è cambiato');
    p = l.filter(function (x) { return x.a === 'si' && x.vote == null && nowMs >= x.fin && ymd(x.fin) === day; }).pop();
    return p ? out(p, 'vote', p.done, 'È servito?') : null;
  }
  var ORDER = ['sera', 'posto', 'piu', 'libero'], FROM = { mano: 'scritto da te', nota: 'dalla tua nota', dati: 'dai tuoi dati' };

  function know(state, ctx, nowMs) {
    var L = AB(), day = ymd(nowMs), b = get(state), nums = [], beds = [], hours = [], off = [], from = L.addDays(day, -14), c = { si: 0, no: 0, utile: 0, inutile: 0 };
    var rows = (setOn(state, 'facts') ? b.facts : []).filter(function (f) { return !f.until || f.until >= day; }).sort(function (x, y) { return ORDER.indexOf(x.k) - ORDER.indexOf(y.k) || y.at - x.at; })
      .map(function (f) { return { id: f.id, k: f.k, text: f.text, effect: effectText(f), src: FROM[f.src] + ', ' + L.dmText(ymd(f.at)) }; });
    MUTES.forEach(function (k) {
      var m = b.mute[k];
      if (m) off.push({ id: k, text: k !== 'giornata' ? 'Non ti propongo più ' + KIND_TEXT[k] : m.off ? 'Niente avviso della sera' : 'Avviso della sera alle ' + m.time });
    });
    if (askedOff(state)) off.push({ id: 'finito', text: 'Non ti chiedo più «finito?»' });
    for (var i = 0; i < 28; i++) { var s = signals(state, L.addDays(day, -i)), t = night(s.bed); if (t != null) beds.push(t); if (num(s.hours)) hours.push(s.hours); }
    if (beds.length >= 10 && hours.length) nums.push('A letto verso le ' + bedText(beds) + ', ' + L.fmtNum(Math.round(median(hours) * 10) / 10) + ' ore a notte');
    function quarter(m) { return m ? hoursText(Math.max(15, Math.round(m / 15) * 15)) : 'niente'; }
    xsNow(state, ctx, nowMs).slice(0, 3).forEach(function (x) {
      var l = b.log.filter(function (v) { return v.t === 'ore' && v.d >= from && word(v.k) === x.word; }), p = 0, f = 0, o = 0;
      l.forEach(function (v) { p += v.p || 0; f += v.f || 0; if (v.o) o++; });
      if (l.length) nums.push(x.name + ' in 14 giorni: previste ' + quarter(p) + ', al cronometro ' + quarter(f) + (o ? ', non finita ' + (o === 1 ? 'un giorno' : o + ' giorni') : ''));
    });
    b.log.forEach(function (v) { var k = v.t === 'voto' ? v.a : v.t; if (c[k] != null) c[k]++; });
    if (c.si + c.no) nums.push('Risposte: ' + c.si + ' Sì, ' + c.no + ' No' + (c.utile + c.inutile ? ' · ' + c.utile + (c.utile === 1 ? ' utile, ' : ' utili, ') + c.inutile + (c.inutile === 1 ? ' inutile' : ' inutili') : ''));
    return { rows: rows, off: off, nums: nums, empty: !rows.length && !off.length };
  }

  function phone(state, ctx, nowMs) {
    var k = know(state, ctx, nowMs);
    return { card: card(state, ctx, nowMs), facts: k.rows.slice(0, 10).map(function (r) { return { id: r.id, text: r.text, effect: r.effect, src: r.src }; }),
      more: Math.max(0, k.rows.length - 10), off: k.off.slice(0, 5), nums: k.nums.slice(0, 4) };
  }

  function studio(e) { return e.kind === 'studio' && !e.allDay && mins(e.time) != null && mins(e.endTime) != null && e.endDate === e.date && e.date >= AB().OS_START; }

  function joined(p, e) {
    var gap = p.date === e.date ? mins(e.time) - mins(p.endTime) : -1, w = word(AB().blockSubject(e.title));
    return gap >= 0 && gap <= 5 && !!w && w === word(AB().blockSubject(p.title)) && (e.folder || null) === (p.folder || null);
  }
  function chain(events, id) {
    var out = [], last = null;
    events.filter(studio).some(function (e) {
      if (last && !joined(last, e)) return true;
      if (last) out.push(e);
      if (last || e.id === id) last = e;
      return false;
    });
    return out;
  }

  function forNotices(state, events, nowMs) {
    if (!setOn(state, 'quiet')) return events;
    var L = AB(), out = [], last = null, seen = {}, posto = fact(state, 'posto');
    events.forEach(function (e) {
      if (e.kind === 'esame' && e.date >= L.OS_START) return;
      if (!studio(e)) { out.push(e); return; }
      if (last && joined(last, e)) { last.end = e.end; last.endTime = e.endTime; return; }
      last = Object.assign({}, e);
      var a = mins(e.time) - 30;
      if (posto && !seen[e.date] && a >= 300 && !(num(nowMs) && nowMs > msAt(e.date, a + 10))) {
        last.todo = ['Dalle ' + e.time + ' ' + low(posto.v) + ' · ' + (arr(e.todo)[0] || L.blockDetail(e.title) || last.title)].concat(arr(e.todo).slice(1));
        last.time = hhmm(a); last.start = iso(e.date, a);
      }
      seen[e.date] = true;
      out.push(last);
    });
    return out;
  }

  function missing(state, day) { return AB().dayScore(shown(state), day).missing.filter(function (h) { return !h.logNextMorning; }).length; }

  function closeDays(state, agenda, nowMs) {
    var L = AB(), today = ymd(nowMs), up = get(state).upTo, from = up && up <= today ? L.addDays(up, 1) : L.addDays(today, -1), min = L.addDays(today, -6), n = 0;
    if (!isObj(agenda) || !arr(agenda.events).length) return 0;
    if (from < min) from = min;
    var stop = nightReady(state, today, nowMs) ? today : L.addDays(today, -1), evs = from < stop ? L.agendaEvents(overlay(agenda, state)) : [];
    for (var d = from; d < stop; d = L.addDays(d, 1)) {
      if (L.beforeStart(state, d)) continue;
      if (setOn(state, 'learn')) { hoursOf(state, evs, d, nowMs); answersOf(state, d, nowMs); }
      brain(state).upTo = d; n++;
    }
    return n;
  }

  function hoursOf(state, evs, d, nowMs) {
    var by = {}, lg = isObj(state.studyLog) && isObj(state.studyLog[d]) ? state.studyLog[d] : {}, bs = isObj(state.blocks) ? state.blocks : {};
    function of(s) {
      if (!word(s)) return {};
      var k = Object.keys(by).filter(function (x) { return word(x) === word(s); })[0] || s;
      return by[k] || (by[k] = { p: 0, f: 0, o: 0, c: 0 });
    }
    dayBlocks(evs, d).forEach(function (x) { if (x.kind === 'studio') of(x.subject).p += x.b - x.a; });
    Object.keys(lg).forEach(function (s) { if (num(lg[s])) of(s).f += lg[s]; });
    Object.keys(bs).forEach(function (id) { if (bs[id].date === d && !/^plan-/.test(id)) of(plain(bs[id].subject))[bs[id].a === 'open' ? 'o' : 'c']++; });
    Object.keys(by).forEach(function (k) { log(state, { t: 'ore', k: k, d: d, at: nowMs, p: by[k].p, f: Math.round(by[k].f), o: by[k].o, c: by[k].c }); });
  }

  function answersOf(state, d, nowMs) {
    var L = AB(), told = notified(state, d), g = told.giornata, ids = Object.keys(told).filter(function (k) { return k.indexOf('ask:') === 0; }), bs = isObj(state.blocks) ? state.blocks : {};
    if (ids.length) log(state, { t: 'avviso', k: 'finito', d: d, at: nowMs, p: ids.length, c: ids.filter(function (k) { return !!bs[k.slice(4)]; }).length });
    if (!isObj(g)) return;
    var bed = night(signals(state, L.addDays(d, 1)).bed), goal = night(g.bed), ok = g.hit === true || missing(state, d) < (g.miss || 0) || (bed != null && goal != null && bed <= goal + 60);
    if (ok || bed != null) log(state, { t: 'avviso', k: 'giornata', d: d, at: nowMs, a: ok ? 'seguito' : 'ignorato' });
  }

  function tick(state, ctx, nowMs) {
    var raw = isObj(ctx) ? ctx.agendaRaw || ctx.agenda : null, day = ymd(nowMs), n = closeDays(state, raw, nowMs), p = null;
    get(state).plan.forEach(function (x) { if (x.a == null && nowMs > x.end) { expire(state, x, nowMs); n++; } });
    if (isObj(raw) && arr(raw.events).length) {
      patched(raw, state).off.forEach(function (x) { if (x.day >= day && nowMs < x.fin) { x.a = 'caduta'; x.aAt = nowMs; n++; } });
      p = next(state, Object.assign({}, ctx, { agenda: overlay(raw, state) }), nowMs);
      if (p) ask(state, p);
    }
    return { changed: n > 0 || !!p, asked: p };
  }

  function shown(state) { return Object.create(state, { habits: { value: arr(state.habits).filter(function (h) { return isObj(h) && !h.private && h.type !== 'avoid'; }) } }); }
  function three(l) { return l.slice(0, 3).join(', ') + (l.length === 4 ? ' e un\'altra' : l.length > 4 ? ' e altre ' + (l.length - 3) : ''); }
  function wakeOf(events, day) { var e = dayBlocks(events, day).filter(function (x) { return /^sveglia/i.test(x.title); })[0]; return e ? e.a : null; }

  function compose(list, head) {
    var pick = [], len = head.length;
    list.filter(function (x) { return x.must; }).concat(list.filter(function (x) { return !x.must; })).forEach(function (x) {
      var n = x.t.length + (len ? 3 : 0);
      if (x.s && len && len + n > BODY_MAX) { x.t = x.s; n = x.t.length + 3; }
      if (!x.must && (pick.length >= (head ? 1 : PIECES) || (len + n > BODY_MAX && len))) return;
      pick.push(x); len += n;
    });
    if (head && len > BODY_MAX && pick.length) head = AB().cutWord(head, Math.max(60, BODY_MAX - (len - head.length)));
    return { pick: list.filter(function (x) { return pick.indexOf(x) >= 0; }), head: head };
  }
  function message(k, title, list, p, marks) {
    var c = compose(list, p ? p.why : ''), told = c.pick.map(function (x) { return x.k; });
    function text(l) { return AB().cutWord([c.head].concat(l.map(function (x) { return x.t; })).filter(Boolean).join(' · '), BODY_MAX); }
    return { id: p ? p.key : k === 'sera' ? 'giornata' : k, k: k, title: p ? p.title : title, body: text(c.pick), phone: text(c.pick.filter(function (x) { return x.k !== 'riepilogo'; })),
      actions: p ? ['yes', 'no'] : [], marks: marks.concat(['scadenze', 'mai2', 'glance-evening', 'schermo', 'riepilogo'].filter(function (id) { return told.indexOf(id) >= 0; })) };
  }

  function notices(state, ctx, nowMs) {
    var L = AB(), day = ymd(nowMs), m = minOf(nowMs), md = mode(state, day);
    if (!setOn(state, 'quiet') || (md !== 'attivo' && md !== 'esame')) return null;
    if (!ctx) return [];
    var N = (state.settings || {}).notifications || {}, told = notified(state, day), pub = shown(state), evs = L.agendaEvents(ctx.agenda), xs = exams(state, evs, ctx, day);
    var pd = pending(state, nowMs, true), wd = L.weekday(day), from = L.hm((N.mattina || {}).time), et = mins(eveningTime(state)), list = [], out = null;
    function on(id) { return !!(N[id] && N[id].on) && !told[id]; }

    function add(k, t, must, s) {
      if (t && L.MAIL && L.MAIL.health(t)) t = { gap: 'Ti sta sfuggendo una cosa, la trovi in Oggi', scadenze: 'Una scadenza, la trovi in Oggi', mai2: 'Non saltare due volte, guarda in Oggi' }[k] || '';
      if (t) list.push({ k: k, t: t, must: !!must, s: s || '' });
      return t;
    }
    function old(id) {
      var n = null;
      try { n = on(id) ? L.buildNotification(pub, id, day, nowMs, ctx) : null; } catch (e) { n = null; }
      return n ? n.body : '';
    }

    function scade() { var t = old('scadenze'); add('scadenze', t, /\bscadenz[ae] (?:entro )?(?:oggi|domani)\b/.test(t)); }
    function hour(x) { return x.time ? ' alle ' + x.time : ''; }

    function due(id, n, o, said) {
      var d = L.addDays(day, n), g = null, out = [], l = [];
      said = said || [];
      if (!on(id)) return { g: null, t: '' };
      if (o.scad || o.fare || o.meet > 1) try { g = L.glance(state, ctx, d, nowMs); } catch (e) { g = null; }
      function gone(x) { return !n && !!x.time && mins(x.time) < m; }

      function same(a, b) {
        return a.k === b.k || (a.src !== b.src && (a.k.slice(0, 12) === b.k.slice(0, 12) || (!!a.time && a.time === b.time && a.k.split(/[^a-z0-9]+/).some(function (w) {
          return w.length > 3 && (' ' + b.k.replace(/[^a-z0-9]+/g, ' ') + ' ').indexOf(' ' + w + ' ') >= 0;
        }))));
      }

      function put(x, t, hush, max, src) {
        var y = { k: flat(t), src: src, time: x.time || '' }, show = L.MAIL && L.MAIL.health(t) ? hush : L.maskMoney(src === 'evento' ? L.tidyTitle(t, max) : t);
        if (!show || said.some(function (z) { return same(y, z); })) return;
        if (Array.from(show).length > max) show = show.replace(/(\S)\s+\(.*$/, '$1');
        show = L.cutWord(show, max) + (gone(x) ? '' : hour(x)) + (/\bda confermare\b/i.test(x.title || '') && x.time ? ' (da confermare)' : '');
        said.push(y); if (out.indexOf(show) < 0) out.push(show);
      }
      function mine(x) { return !x.done && x.kind === 'incombenza' && x.date === d; }

      if ((o.scad || o.fare > 1) && g) g.today.memos.forEach(function (x) {
        if (!x.done && x.kind !== 'incombenza' && x.date && x.date.slice(5) === d.slice(5)) put(x, String(x.text || '') + (x.kind === 'documento' ? ' (scade)' : ''), x.kind === 'ricorda' ? 'una cosa di salute' : 'una scadenza di salute', 60, 'mano');
      });
      if (o.scad && g) g.today.events.forEach(function (x) {
        var t = String(x.title || '').split(' → ')[0].replace(/^scadenza\s*:\s*/i, '');
        if (x.kind === 'scadenza' && !gone(x) && !xs.some(function (y) { return y.days === n && flat(t).indexOf(y.word) >= 0; })) put(x, t, 'una scadenza di salute', 60, x.src === L.SRC_DL ? 'vault' : 'calendario');
      });
      if (o.meet) l = evs.filter(function (x) { return x.date === d && x.time && (x.kind === 'appuntamento' || x.kind === 'viaggio') && !gone(x); }).map(function (x) { return [x, x.title, 'evento']; });
      if (o.meet > 1 && g) l = l.concat(g.today.memos.filter(function (x) { return mine(x) && x.time && x.src !== 'agenda'; }).map(function (x) { return [x, x.text, 'mano']; }));
      l.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return mins(a[0][0].time) - mins(b[0][0].time) || a[1] - b[1]; }).forEach(function (x) { put(x[0][0], String(x[0][1] || ''), 'un appuntamento', 36, x[0][2]); });
      if (o.fare && g) g.today.memos.forEach(function (x) { if (mine(x) && (o.fare > 1 || x.src !== 'agenda')) put(x, String(x.text || ''), 'una cosa di salute', 40, x.src === 'agenda' ? 'evento' : 'mano'); });
      return { g: g, t: three(out) };
    }
    if (!told.mattina && m >= (from == null ? 360 : from) && m < et && nightReady(state, day, nowMs)) {
      out = morning();
      if (out) return [out];
    }
    if (!isObj(told.giornata) && m >= et && m <= et + 120) {
      out = evening();
      if (out) return [out];
    }

    return pd && pd.k === 'riprendi' && !told[pd.key] && (told.mattina || m > NOON) ? [message('cambio', '', [], pd, [])] : [];

    function morning() {
      var tardi = m > NOON, p = !tardi && pd && pd.k !== 'leggera' && !told[pd.key] ? pd : null, gm = null, line = '', nm = [], said = [], meet = due('glance-morning', 0, { meet: 1 }, said).t, now = due('glance-morning', 0, { scad: true, fare: 1 }, said), g = now.g, x0 = xs[0];
      xs.forEach(function (x) { if (x.days === 0 && !(x.time && mins(x.time) < m)) add('esame', 'Oggi ' + x.type + ' di ' + x.name + hour(x), true); });
      scade();
      xs.forEach(function (x) { if (x.days === 1) add('esame', cap(x.type) + ' di ' + x.name + ' domani' + hour(x), true); });
      add('impegni', meet && 'Oggi: ' + meet, true);
      add('oggi', now.t && 'Da fare oggi: ' + now.t, true);
      if (md === 'attivo' && !tardi) {
        if (x0 && x0.days > 1 && x0.days <= 7 && on('glance-morning') && !(p && p.why.indexOf(L.dayLong(x0.date)) >= 0)) add('esame', cap(x0.type) + ' di ' + x0.name + ' tra ' + x0.days + ' giorni');
        try { gm = L.gapsMorning(state, ctx, day, nowMs); } catch (e) { gm = null; }
        if (gm) line = add('gap', String(gm.text || '').replace(/\.$/, ''));
        if (on('mai2')) nm = L.neverMissTwice(pub, day, day).filter(function (x) { return !x.done; }).map(function (x) { return x.habit.name; });
        if (nm.length) add('mai2', 'Non saltare due volte: ' + three(nm));
        old('mattina').split(' · ').forEach(function (x) {
          if (/^Oggi: /.test(x)) { x = x.slice(6).split(', ').filter(function (y) { return nm.indexOf(y) < 0; }).join(', '); x = x && 'Da segnare: ' + x; }
          add('mattina', x);
        });
        if (g && g.counts.overdue) add('ritardo', g.counts.overdue + ' in ritardo');
        if (wd === 1) add('riepilogo', old('riepilogo'));
      }
      if (!p && !list.some(function (x) { return x.k !== 'ritardo'; })) return null;
      var r = message('mattina', 'Buongiorno', list, p, tardi ? ['mattina'] : ['mattina', 'glance-morning']);
      if (gm && line && r.body.indexOf(line) >= 0) r.gaps = gm.keys;
      return r;
    }
    function evening() {
      var off = muted(state, 'giornata'), q = pd && pd.k === 'leggera' && !told[pd.key] ? pd : null, eve = xs.filter(function (x) { return x.days === 1; }), r = recovery(state, day);
      var wake = wakeOf(evs, L.addDays(day, 1)), was = wakeOf(evs, day), bed = null, tom = due('glance-evening', 1, { scad: true, meet: off ? 0 : 2 }).t, gb, food, names, so, left;
      eve.forEach(function (x) { add('esame', 'Domani ' + x.type + ' di ' + x.name + hour(x), true); });
      scade();
      add('domani', tom && 'Domani: ' + tom, true);
      if (md === 'attivo' && !eve.length && !off) {
        gb = old('giornata');
        food = L.nutritionPrivate(state) ? [] : gb.match(/Pasti da segnare: [^.]+|Mancano \d+ g di proteine/g) || [];
        names = !gb ? [] : L.dayScore(pub, day).missing.filter(function (h) { return !h.logNextMorning && !(h.auto === 'diarioProt' && /Mancano \d+ g/.test(gb)); }).map(function (h) { return h.name; });
        if (!gb && !told.giornata && !L.nutritionPrivate(state)) { food = ['colazione', 'pranzo'].filter(old); food = food.length ? ['Pasti da segnare: ' + food.join(', ')] : []; }
        left = due('glance-evening', 0, { fare: 2 }).t;
        add('glance-evening', left && 'Resta da fare oggi: ' + left, true);

        add('giornata', names.length && 'Manca: ' + three(names), false, names.length + (names.length === 1 ? ' cosa da segnare' : ' cose da segnare'));
        food.forEach(function (x) { add('giornata', x); });
        so = on('schermo') ? L.screenOver(ctx.schermo, day) : [];
        if (so.length) add('schermo', 'Troppo tempo su ' + so[0].name);
        if (wd === 0) add('riepilogo', old('riepilogo'));
      }

      var why = eve.length || (!off && (list.length || (r && (r.low || r.parts.some(function (x) { return x.k === 'hours'; }))) || (wake != null && was != null && Math.abs(wake - was) >= 30)));
      if (wake != null && wake <= 480 && why && on('sonno')) bed = bedLine(wake);
      if (bed) list.splice(eve.length, 0, { k: 'letto', t: bed.text });
      if (!list.length && !q) return null;
      out = message('sera', 'Stasera', list, q, ['giornata', 'sonno', 'colazione', 'pranzo']);
      return Object.assign(out, { bed: bed && out.body.indexOf(bed.text) >= 0 ? bed.at : null, miss: missing(state, day) });
    }

    function bedLine(wake) {
      var hs = [], i, h, q, at;
      for (i = 0; i < 28; i++) { h = signals(state, L.addDays(day, -i)).hours; if (num(h)) hs.push(h); }
      if (hs.length < 10) return null;
      q = Math.round(median(hs) * 4) * 15; at = wake - q + 1440;
      return at > m ? { at: hhmm(at % 1440), text: 'Sveglia alle ' + hhmm(wake) + ': a letto per le ' + hhmm(at % 1440) + ' dormi le tue ' + L.fmtNum(Math.round(q / 6) / 10) + ' ore' } : null;
    }
  }

  function sent(state, n, nowMs) {
    var L = AB(), day = ymd(nowMs);
    n.marks.concat(n.id).forEach(function (id) { L.markNotified(state, day, id); });
    if (n.k === 'sera') state.notified[day].giornata = { bed: n.bed || null, miss: n.miss || 0 };
    if (n.gaps) L.gapsTold(state, n.gaps);
  }

  function touched(state, nowMs, id) {
    var g = notified(state, ymd(nowMs)).giornata, p = id && id !== 'giornata' ? find(state, id) : null;
    if (isObj(g) && (!id || id === 'giornata' || (p && p.k === 'leggera'))) g.hit = true;
  }

  var BRAIN = { norm: norm, normSettings: normSettings, on: setOn, turn: turn, mode: mode, log: log, muted: muted, exams: exams, recovery: recovery, tick: tick, next: next, card: card, decide: decide, undo: undo,
    vote: vote, phoneVote: phoneVote, understand: understand, isRemember: isRemember, dated: dated, remember: remember, factEdit: factEdit, factDel: factDel, factPut: factPut, unmute: unmute, forget: forget, fromNote: fromNote,
    know: know, phone: phone, overlay: overlay, sig: sig, light: light, lightLabel: lightLabel, eveningTime: eveningTime, forNotices: forNotices, answered: answered, notices: notices, sent: sent, touched: touched,
    dayBlocks: dayBlocks, closeDays: closeDays, signals: signals };
  if (typeof module !== 'undefined' && module.exports) module.exports = BRAIN;
  if (root) root.BRAIN = BRAIN;
})(typeof window !== 'undefined' ? window : null);
