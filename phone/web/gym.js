

(function (root, CATALOG) {
  'use strict';

  var DAY = 86400000, HOUR = 3600000;
  var IDS = CATALOG.IDS;
  var LIMITS = { ex: 25, sets: 100, kgMin: -200, kgMax: 500, reps: 100, secs: 3600, ms: 6 * HOUR, note: 120, sessionNote: 300,
    custom: 30, name: 40, rest: 60, restMax: 600, plan: 25, recent: 12, got: 30, used: 60 };
  var MAX_BYTES = 5500, PRUNE_EVERY = 12, REST_MULTI = 150, REST_SINGLE = 90, STALE_MS = 4 * HOUR;
  var BASES = ['push', 'pull', 'legs'], CARDS = ['push', 'push2', 'pull', 'pull2', 'legs', 'legs2'], PLANS = CARDS.concat('libera');

  var PLAN_LABEL = { push: 'Push', push2: 'Push', pull: 'Pull', pull2: 'Pull', legs: 'Legs', legs2: 'Legs', libera: 'Libera' };
  var PLAN_MUSCLES = {
    push: ['petto', 'spalle', 'tricipiti'], pull: ['dorsali', 'alta_schiena', 'bicipiti', 'avambracci'],
    legs: ['quadricipiti', 'femorali', 'glutei', 'polpacci', 'adduttori', 'lombari'], libera: []
  };
  BASES.forEach(function (b) { PLAN_MUSCLES[b + '2'] = PLAN_MUSCLES[b]; });
  var MUSCLES = [
    { id: 'petto', label: 'Petto' }, { id: 'spalle', label: 'Spalle' }, { id: 'dorsali', label: 'Dorsali' },
    { id: 'alta_schiena', label: 'Alta schiena' }, { id: 'lombari', label: 'Lombari' }, { id: 'bicipiti', label: 'Bicipiti' },
    { id: 'tricipiti', label: 'Tricipiti' }, { id: 'avambracci', label: 'Avambracci' }, { id: 'addome', label: 'Addome' },
    { id: 'quadricipiti', label: 'Quadricipiti' }, { id: 'femorali', label: 'Femorali' }, { id: 'glutei', label: 'Glutei' },
    { id: 'polpacci', label: 'Polpacci' }, { id: 'adduttori', label: 'Adduttori e abduttori' }
  ];
  var MUSCLE_IDS = MUSCLES.map(function (m) { return m.id; }), MUSCLE_LABEL = {};
  MUSCLES.forEach(function (m) { MUSCLE_LABEL[m.id] = m.label; });

  var EQ = [
    { id: 'bilanciere', label: 'Bilanciere', step: 2.5, hint: 'totale con il bilanciere' },
    { id: 'manubri', label: 'Manubri', step: 2, hint: 'come lo segni di solito, sempre uguale' },
    { id: 'macchina', label: 'Macchina', step: 5, hint: 'quello che dice la macchina' },
    { id: 'multipower', label: 'Multipower', step: 2.5, hint: 'totale dei dischi' },
    { id: 'cavi', label: 'Cavi', step: 5, hint: 'quello che dice la macchina' },
    { id: 'corpo', label: 'Corpo libero', step: 2.5, hint: 'la zavorra: vuoto = solo corpo, negativo = assistito' },
    { id: 'kettlebell', label: 'Kettlebell', step: 4, hint: 'una kettlebell' },
    { id: 'altro', label: 'Altro', step: 2.5, hint: 'il peso usato' }
  ];
  var EQ_IDS = EQ.map(function (e) { return e.id; }), EQ_BY = {};
  EQ.forEach(function (e) { EQ_BY[e.id] = e; });

  // First cards of a push, pull, legs plan: everything can be changed from the phone.
  var START_PLANS = {
    push: [IDS.PANCA, 'c008', 'c034', 'c045', 'c176'],
    pull: ['c085', 'c097', 'c106', 'c144'],
    legs: ['c235', IDS.RUMENO, 'c250', 'c282', 'c310']
  };
  var ID_RE = /^g[0-9a-z]{1,11}$/, EX_RE = /^(?:c\d{3,4}|u\d{1,4})$/;

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function num(x) { return typeof x === 'number' && isFinite(x); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function copy(o, x) { return Object.assign({}, o, x); }
  function sortBy(list, f) {
    return list.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) { return f(a.x, b.x) || a.i - b.i; }).map(function (o) { return o.x; });
  }

  function line(s, max) {
    if (typeof s !== 'string') return '';
    return s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[\ud800-\udbff]$/, '').trim();
  }
  function utf8Len(s) {
    s = String(s);
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { n += 4; i++; }
      else n += 3;
    }
    return n;
  }
  function bytes(x) { return utf8Len(JSON.stringify(x)); }

  function toUTC(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); }
  function fromUTC(t) { return new Date(t).toISOString().slice(0, 10); }
  function isDay(d) {
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    var t = toUTC(d);
    return isFinite(t) && fromUTC(t) === d;
  }
  function addDays(d, n) { return fromUTC(toUTC(d) + n * DAY); }
  function mondayOf(d) { return addDays(d, -((new Date(toUTC(d)).getUTCDay() + 6) % 7)); }
  function isoKey(d) {
    var thu = toUTC(mondayOf(d)) + 3 * DAY, y = new Date(thu).getUTCFullYear();
    return y + '-W' + pad(1 + Math.floor((thu - Date.UTC(y, 0, 1)) / DAY / 7));
  }
  function localDay(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function cleanKg(x) {
    if (!num(x)) return null;
    x = Math.round(x * 4) / 4;
    return x < LIMITS.kgMin || x > LIMITS.kgMax ? null : x === 0 ? 0 : x;
  }
  function cleanReps(x, time) {
    if (!num(x)) return null;
    x = Math.round(x);
    return x < 1 || x > (time ? LIMITS.secs : LIMITS.reps) ? null : x;
  }
  function parseNum(s) {
    if (num(s)) return s;
    s = String(s == null ? '' : s).replace(/\s/g, '').replace(/[−–]/g, '-').replace(',', '.');
    return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : null;
  }
  function parseKg(s) { return cleanKg(parseNum(s)); }
  function parseReps(s, time) { return cleanReps(parseNum(s), time); }
  function fmtKg(x) { return num(x) ? String(Math.round(x * 100) / 100).replace('.', ',').replace('-', '−') : ''; }
  function stepKg(kg, eq, dir) {
    var st = (EQ_BY[eq] || EQ_BY.altro).step, v = (num(kg) ? kg : 0) + (dir < 0 ? -st : st);
    if (eq !== 'corpo' && v < 0) v = 0;
    return Math.max(LIMITS.kgMin, Math.min(LIMITS.kgMax, Math.round(v * 4) / 4));
  }
  function setText(s, item) {
    var kg = s[0], r = s[1], t = item && item.time, reps = r == null ? '' : t ? r + ' s' : String(r);
    if (item && item.eq === 'corpo') {
      if (!kg) return t ? reps : 'corpo × ' + reps;
      return (kg > 0 ? '+' : '') + fmtKg(kg) + ' × ' + reps;
    }
    if (kg == null) return t ? reps : '— × ' + reps;
    return fmtKg(kg) + ' × ' + reps;
  }

  var BY_ID = {};
  CATALOG.forEach(function (x) { BY_ID[x.id] = x; });

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function find(id, cat) {
    if (has(BY_ID, id)) return BY_ID[id];
    var c = isObj(cat) ? arr(cat.custom).filter(function (x) { return x && x.id === id; })[0] : null;
    if (c) return copy({ en: '', m: [], m2: [] }, copy(c, { custom: true }));
    return { id: id, name: 'Esercizio ' + id, en: '', eq: 'altro', m: [], m2: [], missing: true };
  }
  function list(cat, o) {
    var hid = {}, all = o && o.hidden;
    arr(cat && cat.hidden).forEach(function (id) { hid[id] = true; });
    return CATALOG.concat(arr(cat && cat.custom).map(function (c) { return find(c.id, cat); })).filter(function (x) {
      return all || !hid[x.id];
    }).map(function (x) { return hid[x.id] ? copy(x, { hidden: true }) : x; });
  }

  var SYN = {
    flessioni: ['piegamenti'], pushup: ['push up'], pushups: ['push up'], pullup: ['pull up'], pullups: ['pull up'], chinup: ['chin up'],
    situp: ['sit up'], distensioni: ['panca', 'lento', 'chest press', 'shoulder press'], spinte: ['panca', 'lento'], aperture: ['croci'], alzata: ['alzate'], pressa: ['leg press'],
    parallele: ['dip'], stacchi: ['stacco'], trazione: ['trazioni'], croce: ['croci'], affondo: ['affondi'], addominali: ['addome', 'crunch'],
    smith: ['multipower'], polpaccio: ['calf'], bicipite: ['bicipiti'], tricipite: ['tricipiti'], pulldown: ['lat machine'], schiena: ['dorsali'],
    gambe: ['quadricipiti', 'femorali'], abduttori: ['abductor'], ohp: ['military press'], rdl: ['stacco rumeno'], pec: ['pectoral']
  };

  function hit(text, tok) {
    var i = (' ' + text).indexOf(' ' + tok);
    if (i >= 0) return (' ' + text + ' ').indexOf(' ' + tok + ' ') >= 0 ? 4 : 3;
    return tok.length >= 3 && text.indexOf(tok) >= 0 ? 1 : 0;
  }
  function score(x, toks, q) {
    var name = norm(x.name), en = norm(x.en), tags = norm((EQ_BY[x.eq] || EQ_BY.altro).label + ' ' +
      x.m.concat(x.m2).map(function (m) { return MUSCLE_LABEL[m] || ''; }).join(' ')), tot = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i], b = Math.max(hit(name, t), hit(en, t), hit(tags, t) ? 0.5 : 0);
      (has(SYN, t) ? SYN[t] : []).forEach(function (w) { b = Math.max(b, hit(name, w) ? 2 : 0, hit(en, w) ? 2 : 0, hit(tags, w) ? 0.5 : 0); });
      if (!b) return 0;
      tot += b;
    }
    if (name === q || en === q) tot += 20;
    else if (name.indexOf(q) === 0) tot += 8;
    return tot;
  }
  function search(q, o) {
    o = isObj(o) ? o : {};
    var nq = norm(q), toks = nq ? nq.split(' ') : [], used = isObj(o.used) ? o.used : {}, mus = PLAN_MUSCLES[o.plan] || [], out = [];
    list(o.cat, { hidden: o.hidden === true }).forEach(function (x) {
      if (o.eq && x.eq !== o.eq) return;
      if (o.m && x.m.indexOf(o.m) < 0 && x.m2.indexOf(o.m) < 0) return;
      var s = toks.length ? score(x, toks, nq) : 1;
      if (!s) return;
      out.push({ x: x, s: s, u: has(used, x.id) ? used[x.id] : 0, main: !o.m || x.m.indexOf(o.m) >= 0 ? 0 : 1,
        k: has(used, x.id) && used[x.id] > 0 ? 0 : mus.indexOf(x.m[0]) >= 0 ? 1 : 2 });
    });
    out = sortBy(out, function (a, b) {

      return a.k - b.k || a.main - b.main || b.s - a.s || b.u - a.u;
    }).map(function (r) { return r.x; });
    return o.max > 0 ? out.slice(0, o.max) : out;
  }
  function normCustom(x) {
    if (!isObj(x) || typeof x.id !== 'string' || !/^u\d{1,4}$/.test(x.id)) return null;
    var name = line(x.name, LIMITS.name), m = arr(x.m).filter(function (k) { return MUSCLE_IDS.indexOf(k) >= 0; }).slice(0, 1);

    while (name && bytes(name) > 62) name = line(name.slice(0, -1), LIMITS.name);
    if (!name) return null;
    var o = { id: x.id, name: name, eq: EQ_IDS.indexOf(x.eq) >= 0 ? x.eq : 'altro', m: m,
      m2: arr(x.m2).filter(function (k, i, a) { return MUSCLE_IDS.indexOf(k) >= 0 && m.indexOf(k) < 0 && a.indexOf(k) === i; }).slice(0, 4) };
    if (x.time === true) o.time = true;
    return o;
  }

  function packCat(cat) {
    var c = normCat(cat), nums = [], us = [], parts = [], i;
    c.hidden.forEach(function (id) { if (id[0] === 'c') nums.push(+id.slice(1)); else us.push(id); });
    nums.sort(function (a, b) { return a - b; });
    for (i = 0; i < nums.length; i++) {
      var a = nums[i];
      while (nums[i + 1] === nums[i] + 1) i++;
      parts.push(a === nums[i] ? String(a) : a + '-' + nums[i]);
    }
    return { rev: c.rev, hidden: parts.join(',') + (us.length ? ';' + us.join(',') : ''), custom: c.custom.map(function (x) {
      return [x.id, x.name, EQ_IDS.indexOf(x.eq), MUSCLE_IDS.indexOf(x.m[0]), x.m2.map(function (m) { return MUSCLE_IDS.indexOf(m); }), x.time ? 1 : 0];
    }) };
  }
  function unpackHidden(s) {
    var p = s.slice(0, 5000).split(';'), out = [];
    p[0].split(',').forEach(function (r) {
      var m = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(r);
      if (!m) return;
      for (var i = +m[1], end = m[2] ? +m[2] : i; i <= end; i++) out.push('c' + ('00' + i).slice(-Math.max(3, String(i).length)));
    });
    return out.concat(p[1] ? p[1].split(',') : []);
  }
  function normCat(x) {
    x = isObj(x) ? x : {};
    var seen = {}, ids = {}, hidden = typeof x.hidden === 'string' ? unpackHidden(x.hidden) : arr(x.hidden), custom = [];
    arr(x.custom).forEach(function (c) {
      if (Array.isArray(c)) c = { id: c[0], name: c[1], eq: EQ_IDS[c[2]], m: [MUSCLE_IDS[c[3]]], m2: arr(c[4]).map(function (i) { return MUSCLE_IDS[i]; }), time: c[5] === 1 };
      c = normCustom(c);
      if (c && !ids[c.id] && custom.length < LIMITS.custom) { ids[c.id] = true; custom.push(c); }
    });
    return { rev: revOf(x.rev, 0), custom: custom, hidden: hidden.filter(function (id) {
      if (typeof id !== 'string' || !EX_RE.test(id) || seen[id]) return false;
      return (seen[id] = true);
    }) };
  }
  function setHidden(cat, ids, on, rev) {
    var c = normCat(cat), set = {};
    arr(ids).forEach(function (id) { set[id] = true; });
    var rest = c.hidden.filter(function (id) { return !set[id]; });
    return normCat({ rev: rev, custom: c.custom, hidden: on ? rest.concat(Object.keys(set)) : rest });
  }
  function newCustom(cat, x, usedIds, rev) {
    var c = normCat(cat), n = 1, taken = {}, name = line(x && x.name, LIMITS.name);
    if (!name) return { error: 'nome' };
    if (EQ_IDS.indexOf(x.eq) < 0) return { error: 'attrezzo' };
    if (!arr(x.m).length || MUSCLE_IDS.indexOf(x.m[0]) < 0) return { error: 'muscolo' };
    if (c.custom.length >= LIMITS.custom) return { error: 'pieni' };
    if (list(c, { hidden: true }).some(function (y) { return norm(y.name) === norm(name) && norm(name); })) return { error: 'doppio' };

    c.custom.forEach(function (y) { taken[y.id] = true; });
    arr(usedIds).concat(c.hidden).forEach(function (id) { taken[id] = true; });
    while (taken['u' + n]) n++;
    c.custom.push(copy(x, { id: 'u' + n, name: name }));
    c.rev = rev;
    return { cat: normCat(c), id: 'u' + n };
  }

  function newId(ms) { return 'g' + Math.floor(ms).toString(36); }
  function idTime(id) { var t = typeof id === 'string' && ID_RE.test(id) ? parseInt(id.slice(1), 36) : 0; return isFinite(t) ? t : 0; }
  function revOf(x, dflt) { return num(x) && x >= 1 && x <= 9e15 ? Math.floor(x) : dflt; }
  function nextRev(old, now) { return Math.max(Math.floor(now), (num(old) ? old : 0) + 1); }
  function tombstone(s) { return { id: s.id, rev: s.rev + 1, del: true }; }
  function isDone(s) { return Array.isArray(s) && (s.length < 4 || s[3] > 0); }

  function normEx(x, cat, budget, draft) {
    if (!isObj(x) || typeof x.e !== 'string' || !EX_RE.test(x.e)) return null;
    var it = find(x.e, cat), time = it.time || it.missing, sets = [];
    arr(x.s).forEach(function (s) {
      if (!Array.isArray(s) || sets.length >= budget) return;
      var kg = cleanKg(s[0]), r = cleanReps(s[1], time), warm = s[2] === 1 ? 1 : 0;
      if (!draft) { if (r != null) sets.push([kg, r, warm]); return; }
      sets.push([kg, r, warm, r != null && num(s[3]) && s[3] > 0 ? s[3] : 0]);
    });
    var o = { e: x.e }, n = line(x.n, LIMITS.note);
    if (num(x.g) && x.g >= 1 && x.g <= 12 && Math.floor(x.g) === x.g) o.g = x.g;
    if (n) o.n = n;
    o.s = sets;
    return sets.length || draft ? o : null;
  }
  function normBody(x, cat, draft) {
    var start = num(x.start) && x.start > 0 ? Math.floor(x.start) : idTime(x.id), left = LIMITS.sets, ex = [];
    arr(x.ex).forEach(function (r) {
      if (ex.length >= LIMITS.ex) return;
      r = normEx(r, cat, left, draft);
      if (r) { left -= r.s.length; ex.push(r); }
    });
    var o = { id: x.id, rev: revOf(x.rev, 1), day: isDay(x.day) ? x.day : localDay(Math.min(start, 4e12)), start: start };
    if (!draft) o.end = Math.max(start, Math.min(start + LIMITS.ms, num(x.end) ? Math.floor(x.end) : start));
    o.plan = PLANS.indexOf(x.plan) >= 0 ? x.plan : 'libera';
    var n = line(x.note, LIMITS.sessionNote);
    if (n) o.note = n;
    if (x.light === true) o.light = true;
    o.ex = normGroups(ex);
    return o;
  }
  function normSession(x, cat) {
    if (!isObj(x) || typeof x.id !== 'string' || !ID_RE.test(x.id)) return null;
    if (x.del === true) return { id: x.id, rev: revOf(x.rev, 1), del: true };
    return normBody(x, cat, false);
  }
  function normDraft(x, cat) {
    if (!isObj(x) || typeof x.id !== 'string' || !ID_RE.test(x.id) || x.del === true) return null;
    return normBody(x, cat, true);
  }
  function byStart(a, b) { return a.start - b.start || idTime(a.id) - idTime(b.id); }
  function live(sessions) {
    return sortBy(arr(sessions).filter(function (s) { return isObj(s) && s.del !== true && Array.isArray(s.ex) && num(s.start); }), byStart);
  }
  function newestFirst(sessions) { return sortBy(arr(sessions), function (a, b) { return idTime(b.id) - idTime(a.id); }); }
  function mergeSessions(a, b, o) {
    var by = {};
    o = isObj(o) ? o : {};
    arr(a).concat(arr(b)).forEach(function (s) {
      if (!isObj(s) || !ID_RE.test(s.id)) return;

      if (!has(by, s.id) || s.rev > by[s.id].rev || (s.rev === by[s.id].rev && s.del && !by[s.id].del)) by[s.id] = s;
    });
    var l = newestFirst(Object.keys(by).map(function (k) { return by[k]; }));
    if (o.max > 0) l = l.filter(function (s, i) { return i < o.max || (isObj(o.got) && !(o.got[s.id] >= s.rev)); });
    return l.reverse();
  }
  function newest(a, b) { return !isObj(a) ? (isObj(b) ? b : null) : !isObj(b) || !(b.rev > a.rev) ? a : b; }

  function normPlans(x) {
    x = isObj(x) ? x : {};
    var o = { rev: revOf(x.rev, 0) }, ss = {}, src = isObj(x.ss) ? x.ss : {}, rest = {}, p = isObj(x.prune) ? x.prune : {};
    CARDS.forEach(function (k) {
      o[k] = (Array.isArray(x[k]) ? x[k] : arr(START_PLANS[k])).filter(function (id, i, a) {
        return typeof id === 'string' && EX_RE.test(id) && a.indexOf(id) === i;
      }).slice(0, LIMITS.plan);

      var taken = {}, l = [];
      arr(src[k]).forEach(function (g) {
        if (!Array.isArray(g) || g.length < 2 || g.length > 4 || l.length >= 12) return;
        var at = g.map(function (id) { return o[k].indexOf(id); }).sort(function (a, b) { return a - b; });
        if (at.some(function (i, n) { return i < 0 || taken[i] || (n && i !== at[n - 1] + 1); })) return;
        at.forEach(function (i) { taken[i] = true; });
        l.push(at.map(function (i) { return o[k][i]; }));
      });
      if (l.length) ss[k] = l;
      if (!o[k].length && BASES.indexOf(k) < 0) delete o[k];
    });
    o.ss = ss;
    if (isObj(x.rest)) Object.keys(x.rest).filter(function (id) { return EX_RE.test(id) && num(x.rest[id]) && x.rest[id] >= 0 && x.rest[id] <= LIMITS.restMax; })
      .slice(-LIMITS.rest).forEach(function (id) { rest[id] = Math.round(x.rest[id]); });
    o.rest = rest;
    o.sound = x.sound !== false;
    o.prune = { asked: num(p.asked) && p.asked > 0 ? Math.floor(p.asked) : 0, done: p.done === true };
    return o;
  }

  function sessionItem(s, at) {
    var c = s.del ? s : copy(s, { ex: s.ex.map(function (x) { return copy(x); }) }), item = { t: 'gym', s: c, at: at }, n = bytes(item), trimmed = false;
    function longest() {
      return s.del ? null : c.ex.reduce(function (b, x) { return x.n && (!b || utf8Len(x.n) > utf8Len(b.n)) ? x : b; }, null);
    }
    while (n > MAX_BYTES) {
      var x = longest();
      if (x) delete x.n;
      else if (c.note) delete c.note;
      else break;
      trimmed = true;
      n = bytes(item);
    }
    return { ok: n <= MAX_BYTES, item: item, bytes: n, trimmed: trimmed };
  }
  function cfgItem(part, c, at) {
    var item = { t: 'gymcfg', part: part, c: part === 'cat' ? packCat(c) : normPlans(c), at: at }, n = bytes(item);
    return { ok: n <= MAX_BYTES, item: item, bytes: n };
  }
  function pending(sessions, got) {
    got = isObj(got) ? got : {};
    return newestFirst(sessions).slice(0, LIMITS.got).filter(function (s) { return !(has(got, s.id) && got[s.id] >= s.rev); });
  }

  function countSets(s, warm) {
    var n = 0;
    if (isObj(s) && s.del !== true) arr(s.ex).forEach(function (x) { arr(x.s).forEach(function (t) { if (isDone(t) && (warm || t[2] !== 1)) n++; }); });
    return n;
  }
  function workingSets(s) { return countSets(s, false); }
  function doneSets(s) { return countSets(s, true); }
  function sessionDone(s) { return workingSets(s) > 0; }
  function e1rm(kg, reps) { return num(kg) && kg > 0 && num(reps) && reps >= 1 && reps <= 12 ? kg * (1 + reps / 30) : null; }
  function mode(it) { return it.time ? 'tempo' : it.eq === 'corpo' ? 'corpo' : 'kg'; }
  function usage(sessions) {
    var out = {};
    live(sessions).forEach(function (s) {
      var seen = {};
      s.ex.forEach(function (x) { if (!seen[x.e] && arr(x.s).some(isDone)) { seen[x.e] = true; out[x.e] = (out[x.e] || 0) + 1; } });
    });
    return out;
  }
  function lastSets(sessions, e, o) {
    var out = null, L = live(sessions);
    o = isObj(o) ? o : {};
    for (var i = L.length - 1; i >= 0 && !out; i--) {
      if (o.before != null && L[i].start >= o.before) continue;
      L[i].ex.forEach(function (x) {
        var s = x.e === e ? x.s.filter(isDone).map(function (t) { return t.slice(0, 3); }) : [];
        if (s.length && !out) out = { day: L[i].day, s: s };
      });
    }
    var m = isObj(o.macLast) && has(o.macLast, e) ? o.macLast[e] : null;
    if (isObj(m) && isDay(m.d) && Array.isArray(m.s) && m.s.length && (!out || m.d > out.day)) out = { day: m.d, s: m.s.map(function (t) { return t.slice(0, 3); }) };
    return out;
  }

  function cmpSet(a, b, md) {
    var d = md === 'kg' ? e1rm(a[0], a[1]) - e1rm(b[0], b[1]) : (a[0] || 0) - (b[0] || 0) || a[1] - b[1];
    return Math.abs(d) < 1e-9 ? 0 : d;
  }
  function valid(s, md) { return isDone(s) && s[2] !== 1 && s[1] != null && (md !== 'kg' || e1rm(s[0], s[1]) != null); }
  function eachSet(s, e, f) { arr(s.ex).forEach(function (x, i) { if (x.e === e) arr(x.s).forEach(function (t, j) { f(t, i, j); }); }); }
  function best(sessions, e, cat) {
    var md = mode(find(e, cat)), b = null;
    live(sessions).forEach(function (s) {
      eachSet(s, e, function (t) { if (valid(t, md) && (!b || cmpSet(t, b.t, md) > 0)) b = { t: t, day: s.day }; });
    });
    return b && { kg: b.t[0], reps: b.t[1], day: b.day, v: md === 'kg' ? e1rm(b.t[0], b.t[1]) : null };
  }
  function records(s, sessions, cat, o) {
    if (!isObj(s) || s.del) return [];
    var before = live(sessions).filter(function (x) { return x.id !== s.id && x.start < s.start; }), done = {}, out = [];
    var mac = o && isObj(o.best) ? o.best : {};
    arr(s.ex).forEach(function (x) {
      if (done[x.e]) return;
      done[x.e] = true;
      var md = mode(find(x.e, cat)), old = [], m = has(mac, x.e) ? mac[x.e] : null, top = null;
      if (isObj(m) && num(m.r) && !(m.d >= s.day)) old.push([m.kg, m.r, 0]);
      before.forEach(function (p) { eachSet(p, x.e, function (t) { if (valid(t, md)) old.push(t); }); });
      if (!old.length) return;
      eachSet(s, x.e, function (t, i, j) {
        if (!valid(t, md)) return;

        var same = md === 'kg' ? old : old.filter(function (p) { return (p[0] || 0) === (t[0] || 0); });
        var win = md === 'kg' ? true : same.length ? true : old.every(function (p) { return (t[0] || 0) > (p[0] || 0); });
        if (!win || !same.every(function (p) { return cmpSet(t, p, md) > 0; })) return;
        if (!top || cmpSet(t, top.t, md) > 0) top = { t: t, i: i, j: j, e: x.e };
      });
      if (top) out.push({ i: top.i, j: top.j, e: top.e });
    });
    return out;
  }
  function trend(sessions, e, o) {
    o = isObj(o) ? o : {};
    var it = find(e, o.cat), md = mode(it), to = isDay(o.today) ? o.today : '9999-12-31', from = isDay(o.today) ? addDays(to, 1 - 7 * (o.weeks || 12)) : '0000-01-01', pts = [], load = false;
    live(sessions).forEach(function (s) {
      if (s.day < from || s.day > to) return;
      var b = null, l = null;
      eachSet(s, e, function (t) {
        if (!valid(t, md)) return;
        if (!b || cmpSet(t, b, md) > 0) b = t;
        if (!l || t[1] > l[1]) l = t;
      });
      if (!b) return;
      if (b[0]) load = true;
      pts.push({ day: s.day, id: s.id, b: b, l: l });
    });

    var unit = md === 'tempo' ? 's' : md === 'kg' || load ? 'kg' : 'rip';
    return { unit: unit, what: md === 'kg' ? '1RM stimato' : unit === 'kg' ? 'zavorra' : unit === 's' ? 'secondi' : 'ripetizioni', from: from, to: to, enough: pts.length >= 2,
      points: pts.map(function (p) {
        var t = unit === 'kg' ? p.b : p.l;
        return { day: p.day, id: p.id, v: md === 'kg' ? Math.round(e1rm(t[0], t[1]) * 10) / 10 : unit === 'kg' ? t[0] || 0 : t[1], set: t.slice(0, 3) };
      }) };
  }
  function muscleWeek(sessions, day, cat) {
    var from = mondayOf(day), to = addDays(from, 6), by = {}, total = 0;
    MUSCLE_IDS.forEach(function (m) { by[m] = 0; });
    live(sessions).forEach(function (s) {
      if (s.day < from || s.day > to) return;
      s.ex.forEach(function (x) {
        var n = x.s.filter(function (t) { return isDone(t) && t[2] !== 1; }).length, it = find(x.e, cat);
        total += n;
        it.m.forEach(function (m) { by[m] += n; });
        it.m2.forEach(function (m) { by[m] += n / 2; });
      });
    });
    return { key: isoKey(from), from: from, to: to, total: total, rows: MUSCLES.map(function (m) {
      var n = by[m.id];
      return { m: m.id, label: m.label, n: n, level: n <= 0 ? 0 : n < 6 ? 1 : n < 12 ? 2 : 3 };
    }) };
  }

  function weekLifts(sessions, o) {
    var from = o.from, to = o.to, today = o.today, manual = arr(o.manual).filter(function (l) { return isObj(l) && isDay(l.date); });
    var S = live(sessions).filter(function (s) { return s.day >= from && s.day <= to && s.day <= today; }), out = {};
    manual.forEach(function (l) { out[l.date] = copy(l); });
    [['panca', IDS.PANCA, function (l) { return l.pancaKg != null ? l.pancaKg * (1 + l.pancaReps / 30) : null; }],
      ['rumeno', IDS.RUMENO, function (l) { return l.rumenoKg != null ? l.rumenoKg : null; }]].forEach(function (L) {
      var weeks = {}, last = null;
      S.forEach(function (s) {
        eachSet(s, L[1], function (t) {
          if (!isDone(t) || t[2] === 1 || !num(t[0]) || t[0] < 1 || t[0] > 400) return;
          var v = L[0] === 'panca' ? e1rm(t[0], t[1]) : t[0], k = isoKey(s.day);
          if (v != null && (!weeks[k] || v > weeks[k].v + 1e-9)) weeks[k] = { v: v, t: t, day: s.day };
        });
      });

      manual.forEach(function (l) {
        var v = L[2](l), k = isoKey(l.date);
        if (v != null && l.date >= from && l.date <= to && l.date <= today && !(weeks[k] && weeks[k].man && weeks[k].day > l.date)) weeks[k] = { v: v, day: l.date, man: true };
      });
      Object.keys(weeks).sort().forEach(function (k) {
        var w = weeks[k], sun = addDays(mondayOf(w.day), 6), over = today > sun || today >= to;
        if (!w.man && !over && last != null && !(w.v > last + 1e-9)) return;
        last = w.v;
        if (w.man) return;
        var r = out[w.day] || (out[w.day] = { date: w.day, pancaKg: null, pancaReps: null, rumenoKg: null });
        if (L[0] === 'panca') { r.pancaKg = w.t[0]; r.pancaReps = w.t[1]; } else r.rumenoKg = w.t[0];
        r.auto = (r.auto || []).concat(L[0]);
      });
    });
    return Object.keys(out).sort().map(function (d) { return out[d]; });
  }
  function duration(s) {
    var end = num(s.end) ? s.end : lastConfirm(s) || s.start;
    return Math.round(Math.max(0, Math.min(LIMITS.ms, end - s.start)) / 60000);
  }
  function onDay(sessions, day) {
    var l = live(sessions).filter(function (s) { return s.day === day && doneSets(s) > 0; });
    if (!l.length) return null;
    var sets = l.reduce(function (n, s) { return n + workingSets(s); }, 0);
    return { done: sets > 0, sets: sets, min: l.reduce(function (n, s) { return n + duration(s); }, 0),
      plans: l.map(function (s) { return s.plan; }), legs: l.some(function (s) { return planBase(s.plan) === 'legs'; }), list: l };
  }
  function view(s, sessions, cat) {
    var rec = {}, R = records(s, sessions, cat), L = letters(s.ex);
    R.forEach(function (r) { rec[r.i + ':' + r.j] = true; });
    return { id: s.id, plan: s.plan, label: PLAN_LABEL[s.plan] || 'Libera', day: s.day, min: duration(s), sets: workingSets(s), records: R.length, note: s.note || '',
      rows: s.ex.map(function (x, i) {
        var it = find(x.e, cat);
        return { e: x.e, name: it.name, letter: L[i] ? L[i].letter : null, group: L[i] ? L[i].g : null, note: x.n || '',
          sets: x.s.map(function (t, j) { return { t: t, j: j }; }).filter(function (o) { return isDone(o.t); }).map(function (o) {
            return { text: setText(o.t, it), warm: o.t[2] === 1, record: rec[i + ':' + o.j] === true };
          }) };
      }) };
  }

  function noG(x) { if (x.g == null) return x; x = copy(x); delete x.g; return x; }
  function normGroups(ex) {
    var out = arr(ex).slice(), seen = {}, i = 0;
    while (i < out.length) {
      var g = out[i].g, j = i + 1;
      if (g == null) { i++; continue; }
      while (j < out.length && out[j].g === g) j++;
      var keep = j - i >= 2 && !seen[g] ? Math.min(4, j - i) : 0;
      if (keep) seen[g] = true;
      for (var k = i + keep; k < j; k++) out[k] = noG(out[k]);
      i = j;
    }
    return out;
  }
  function members(ex, i) {
    if (!ex[i]) return [];
    if (ex[i].g == null) return [i];
    var a = i, b = i, out = [];
    while (a > 0 && ex[a - 1].g === ex[i].g) a--;
    while (b < ex.length - 1 && ex[b + 1].g === ex[i].g) b++;
    for (; a <= b; a++) out.push(a);
    return out;
  }
  function group(ex, idx) {
    idx = arr(idx).filter(function (i, n, a) { return ex[i] && a.indexOf(i) === n; }).sort(function (a, b) { return a - b; });
    if (idx.length < 2 || idx.length > 4) return null;
    var sel = idx.map(function (i) { return ex[i]; }), rest = ex.filter(function (x, i) { return idx.indexOf(i) < 0; }), at = idx[0], g = 1;

    while (at > 0 && at < rest.length && rest[at].g != null && rest[at].g === rest[at - 1].g) at++;
    while (rest.some(function (x) { return x.g === g; })) g++;
    if (g > 12) return null;
    return normGroups(rest.slice(0, at).concat(sel.map(function (x) { return copy(x, { g: g }); }), rest.slice(at)));
  }
  function ungroup(ex, i) {
    var m = members(ex, i);
    return ex.map(function (x, k) { return m.indexOf(k) >= 0 ? noG(x) : x; });
  }
  function move(ex, i, dir) {
    var m = members(ex, i);
    if (!m.length) return ex.slice();
    var a = m[0], b = m[m.length - 1], near = dir < 0 ? members(ex, a - 1) : members(ex, b + 1);
    if (!near.length) return ex.slice();
    var x = ex.slice(Math.min(a, near[0]), Math.max(b, near[near.length - 1]) + 1), cut = dir < 0 ? near.length : m.length;
    return ex.slice(0, Math.min(a, near[0])).concat(x.slice(cut), x.slice(0, cut), ex.slice(Math.max(b, near[near.length - 1]) + 1));
  }
  function removeEx(ex, i) { return normGroups(ex.filter(function (x, k) { return k !== i; })); }
  function letters(ex) {
    return arr(ex).map(function (x, i) {
      if (x.g == null) return null;
      var m = members(ex, i), k = m.indexOf(i);
      return m.length < 2 ? null : { g: x.g, letter: 'ABCD'[k] || '', first: k === 0, last: k === m.length - 1, size: m.length };
    });
  }
  function restFor(e, plans, cat) {
    var r = isObj(plans) && isObj(plans.rest) && has(plans.rest, e) ? plans.rest[e] : null;
    return num(r) ? r : find(e, cat).multi ? REST_MULTI : REST_SINGLE;
  }
  function restOf(ex, i, plans, cat) {
    return members(ex, i).reduce(function (n, k) { return Math.max(n, restFor(ex[k].e, plans, cat)); }, 0);
  }
  function firstOpen(x, from) {
    for (var j = from || 0; j < x.s.length; j++) if (!isDone(x.s[j])) return j;
    return -1;
  }

  function nthWork(x, n) {
    for (var j = 0; j < x.s.length; j++) if (x.s[j][2] !== 1 && n-- === 0) return j;
    return -1;
  }
  function afterConfirm(ex, i, j, o) {
    o = isObj(o) ? o : {};
    var x = ex[i], m = members(ex, i), k, n, w;
    if (!x || !x.s[j]) return { next: null, rest: 0 };

    function outside() {
      for (var d = 0; d < ex.length; d++) {
        var p = (m[m.length - 1] + 1 + d) % ex.length;
        if (m.indexOf(p) < 0 && firstOpen(ex[p]) >= 0) return { i: p, j: firstOpen(ex[p]) };
      }
      return null;
    }
    if (m.length < 2) {
      k = firstOpen(x, j + 1);
      if (k < 0) k = firstOpen(x);
      return { next: k >= 0 ? { i: i, j: k } : outside(), rest: restFor(x.e, o.plans, o.cat) };
    }
    var max = Math.max.apply(null, m.map(function (p) { return ex[p].s.length; }));
    function round(r, from) {
      for (var d = 0; d < m.length; d++) {
        var p = m[(from + d) % m.length], q = nthWork(ex[p], r);
        if (q >= 0 && !isDone(ex[p].s[q])) return { i: p, j: q };
      }
      return null;
    }
    if (x.s[j][2] === 1) {
      k = firstOpen(x);
      if (k >= 0) return { next: { i: i, j: k }, rest: 0 };
    } else {
      for (n = 0, k = 0; k < j; k++) if (x.s[k][2] !== 1) n++;
      w = round(n, m.indexOf(i) + 1);
      if (w) return { next: w, rest: 0 };
    }
    for (n = 0; n < max; n++) if ((w = round(n, 0))) break;
    if (!w) m.some(function (p) { var q = firstOpen(ex[p]); if (q >= 0) w = { i: p, j: q }; return !!w; });
    return { next: w || outside(), rest: x.s[j][2] === 1 ? 0 : restOf(ex, i, o.plans, o.cat) };
  }

  function nextOpen(ex) {
    ex = arr(ex);
    for (var i = 0, m; i < ex.length; i += m.length) {
      m = members(ex, i);
      var j = -1, r, k, max = 0;
      if (m.length < 2) {
        j = firstOpen(ex[i]);
        if (j >= 0) return { i: i, j: j };
        continue;
      }
      for (k = 0; k < m.length; k++) {
        var s = ex[m[k]].s;
        max = Math.max(max, s.length);
        for (j = 0; j < s.length; j++) if (s[j][2] === 1 && !isDone(s[j])) return { i: m[k], j: j };
      }
      for (r = 0; r < max; r++) for (k = 0; k < m.length; k++) {
        j = nthWork(ex[m[k]], r);
        if (j >= 0 && !isDone(ex[m[k]].s[j])) return { i: m[k], j: j };
      }
    }
    return null;
  }

  function planForLabel(l) { l = norm(l); return BASES.indexOf(l) >= 0 ? l : 'libera'; }
  function planBase(p) { return String(p).replace(/2$/, ''); }
  function hasB(plans, p) { return arr(isObj(plans) ? plans[planBase(p) + '2'] : null).length > 0; }
  function planLabel(p, plans) {
    var l = PLAN_LABEL[p] || PLAN_LABEL.libera, b = p !== planBase(p);
    return BASES.indexOf(planBase(p)) >= 0 && (b || hasB(plans, p)) ? l + (b ? ' B' : ' A') : l;
  }
  function planList(plans) { return PLANS.filter(function (p) { return p === planBase(p) || hasB(plans, p); }); }

  function nextPlan(p, sessions, plans) {
    if (BASES.indexOf(p) < 0 || !hasB(plans, p)) return p;
    var l = live(sessions).filter(function (s) { return planBase(s.plan) === p && sessionDone(s); });
    return l.length && l[l.length - 1].plan === p ? p + '2' : p;
  }
  function heavy(sessions) { return arr(sessions).filter(function (s) { return !(isObj(s) && s.light === true); }); }
  function row(e, sessions, o) {
    var l = lastSets(heavy(sessions), e, o) || lastSets(sessions, e, o);
    if (l) return { e: e, s: l.s.map(function (t) { return [t[0], t[1], t[2] === 1 ? 1 : 0, 0]; }) };
    return { e: e, s: [[null, null, 0, 0]] };
  }
  function newDraft(o) {
    var plans = normPlans(o.plans), plan = PLANS.indexOf(o.plan) >= 0 ? o.plan : 'libera', ids = plan === 'libera' ? [] : arr(plans[plan]), g = {};
    arr(plans.ss[plan]).forEach(function (l, i) { l.forEach(function (id) { g[id] = i + 1; }); });
    return normDraft({ id: newId(o.now), rev: 1, day: localDay(o.now), start: Math.floor(o.now), plan: plan, ex: ids.map(function (e) {
      var r = row(e, o.sessions, { macLast: o.macLast });
      return g[e] ? { e: e, g: g[e], s: r.s } : r;
    }) }, o.cat);
  }
  function lighten(d) {
    return copy(d, { light: true, ex: d.ex.map(function (x) {
      var w = x.s.map(function (t, i) { return t[2] === 1 ? -1 : i; }).filter(function (i) { return i >= 0; }), cut = w.length >= 2 && !isDone(x.s[w[w.length - 1]]) ? w[w.length - 1] : -1;
      return cut < 0 ? x : copy(x, { s: x.s.filter(function (t, i) { return i !== cut; }) });
    }) });
  }
  function lastConfirm(d) {
    var t = 0;
    arr(d && d.ex).forEach(function (x) { arr(x.s).forEach(function (s) { if (num(s[3]) && s[3] > t) t = s[3]; }); });
    return t;
  }
  function staleDraft(d, now) {
    var t = lastConfirm(d), ref = t || d.start;
    return now - ref > STALE_MS ? { end: ref, day: d.day, empty: !t } : null;
  }
  function finish(d, now, cat) {
    if (!d || !doneSets(d)) return null;
    var st = staleDraft(d, now);
    return normSession(copy(d, { end: st ? st.end : now, ex: d.ex.map(function (x) {
      return copy(x, { s: x.s.filter(isDone).map(function (t) { return t.slice(0, 3); }) });
    }) }), cat);
  }
  function sessionPlan(s) {
    var ids = [], ss = [], ex = arr(s.ex);
    ex.forEach(function (x, i) {
      if (ids.indexOf(x.e) < 0) ids.push(x.e);
      var m = members(ex, i);
      if (x.g != null && m.length > 1 && m[0] === i) ss.push(m.map(function (k) { return ex[k].e; }));
    });
    return { ids: ids, ss: ss };
  }
  function planFrom(s, plans, rev) {
    var p = normPlans(plans), c = sessionPlan(s);
    if (CARDS.indexOf(s.plan) < 0) return p;
    p[s.plan] = c.ids;
    p.ss[s.plan] = c.ss;
    p.rev = rev;
    return normPlans(p);
  }
  function planDiffers(plans, s) {
    if (!isObj(s) || CARDS.indexOf(s.plan) < 0) return false;
    function key(p) {
      return JSON.stringify([arr(p[s.plan]).slice().sort(), arr(p.ss[s.plan]).map(function (g) { return g.slice().sort().join('+'); }).sort()]);
    }
    return key(normPlans(plans)) !== key(planFrom(s, plans, 1));
  }

  function pruneAsk(n, plans) { var p = normPlans(plans).prune; return !p.done && n >= p.asked + PRUNE_EVERY; }
  function pruneAnswer(plans, n, done, rev) { return normPlans(copy(normPlans(plans), { rev: rev, prune: { asked: n, done: done === true } })); }
  function pruneList(used, cat, plans) {
    var p = normPlans(plans), keep = {}, all = list(cat), n = 0;
    used = isObj(used) ? used : {};
    CARDS.forEach(function (k) { arr(p[k]).forEach(function (id) { keep[id] = true; }); });
    all.forEach(function (x) { if (used[x.id]) n++; });
    return { used: n, total: all.length, groups: MUSCLES.map(function (m) {
      return { m: m.id, label: m.label, items: all.filter(function (x) { return x.m[0] === m.id && !used[x.id] && !keep[x.id]; }) };
    }).filter(function (g) { return g.items.length; }) };
  }

  function emptyStore() { return { version: 1, sessions: [], cfg: { plans: null, cat: null } }; }
  function normStore(x) {
    var o = emptyStore();
    if (!isObj(x)) return o;
    var c = isObj(x.cfg) ? x.cfg : {};
    if (isObj(c.plans)) o.cfg.plans = normPlans(c.plans);
    if (isObj(c.cat)) o.cfg.cat = normCat(c.cat);
    o.sessions = mergeSessions(arr(x.sessions).map(function (s) { return normSession(s, o.cfg.cat); }).filter(Boolean), []);
    return o;
  }
  function applySession(store, s) {
    var st = isObj(store) ? store : emptyStore(), n = normSession(s, st.cfg && st.cfg.cat), old;
    if (!n) return { store: st, status: 'invalid', date: null, dates: [] };
    old = arr(st.sessions).filter(function (x) { return x.id === n.id; })[0];
    if (old && old.rev >= n.rev) return { store: st, status: old.rev === n.rev ? 'duplicate' : 'stale', date: null, dates: [] };
    var dates = [n.day, old && old.day].filter(function (d, i, a) { return d && a.indexOf(d) === i; });
    return { store: copy(st, { sessions: mergeSessions(st.sessions, [n]) }), status: 'changed', date: dates[0] || null, dates: dates };
  }
  function applyCfg(store, part, c) {
    var st = isObj(store) ? store : emptyStore(), old = isObj(st.cfg) ? st.cfg[part] : null, o = {};
    if ((part !== 'plans' && part !== 'cat') || !isObj(c) || !revOf(c.rev, 0)) return { store: st, status: 'invalid' };
    c = part === 'cat' ? normCat(c) : normPlans(c);
    if (isObj(old) && old.rev >= c.rev) return { store: st, status: old.rev === c.rev ? 'duplicate' : 'stale' };
    o[part] = c;
    return { store: copy(st, { cfg: copy(copy({ plans: null, cat: null }, st.cfg), o) }), status: 'changed' };
  }
  function briefBlock(store, o) {
    var st = isObj(store) ? store : emptyStore(), cfg = isObj(st.cfg) ? st.cfg : {}, got = {}, L = live(st.sessions), ids = [];
    newestFirst(st.sessions).slice(0, LIMITS.got).forEach(function (s) { got[s.id] = s.rev; });
    var out = { got: got, cfgRev: { plans: cfg.plans ? cfg.plans.rev : 0, cat: cfg.cat ? cfg.cat.rev : 0 } };
    if (o && o.private === true) return out;
    out.n = L.filter(sessionDone).length;
    out.plans = cfg.plans || null;
    out.cat = cfg.cat || null;
    out.last = {};
    out.best = {};

    for (var i = L.length - 1; i >= 0; i--) L[i].ex.forEach(function (x) { if (ids.indexOf(x.e) < 0 && ids.length < LIMITS.used) ids.push(x.e); });
    ids.forEach(function (e) {
      var l = lastSets(heavy(L), e) || lastSets(L, e), b = best(L, e, cfg.cat);
      if (l) out.last[e] = { d: l.day, s: l.s };
      if (b) out.best[e] = { kg: b.kg, r: b.reps, d: b.day };
    });
    out.recent = L.slice(-LIMITS.recent);
    return out;
  }
  function trimBlock(b, stage) {
    if (!isObj(b)) return b;
    if (stage >= 3) return { got: b.got, cfgRev: b.cfgRev };
    var o = copy(b), p = normPlans(b.plans), keep = {};
    if (stage >= 1) delete o.recent;
    if (stage >= 2) {
      CARDS.forEach(function (k) { arr(p[k]).forEach(function (id) { keep[id] = true; }); });
      ['last', 'best'].forEach(function (k) {
        var src = isObj(b[k]) ? b[k] : {};
        o[k] = {};
        Object.keys(src).forEach(function (id) { if (keep[id]) o[k][id] = src[id]; });
      });
    }
    return o;
  }

  var GYM = {
    IDS: IDS, START_PLANS: START_PLANS, PLANS: PLANS, PLAN_LABEL: PLAN_LABEL, PLAN_MUSCLES: PLAN_MUSCLES,
    MUSCLES: MUSCLES, MUSCLE_LABEL: MUSCLE_LABEL, EQ: EQ, LIMITS: LIMITS, MAX_BYTES: MAX_BYTES, PRUNE_EVERY: PRUNE_EVERY,
    REST_MULTI: REST_MULTI, REST_SINGLE: REST_SINGLE, STALE_MS: STALE_MS,
    localDay: localDay, isoKey: isoKey, mondayOf: mondayOf, addDays: addDays, parseKg: parseKg, parseReps: parseReps, fmtKg: fmtKg,
    stepKg: stepKg, setText: setText, utf8Len: utf8Len,
    newId: newId, idTime: idTime, nextRev: nextRev, normSession: normSession, normDraft: normDraft, normPlans: normPlans, normCat: normCat,
    tombstone: tombstone, mergeSessions: mergeSessions, live: live, newest: newest, sessionItem: sessionItem, cfgItem: cfgItem,
    packCat: packCat, pending: pending,
    find: find, list: list, norm: norm, search: search, newCustom: newCustom, setHidden: setHidden, usage: usage,
    pruneAsk: pruneAsk, pruneAnswer: pruneAnswer, pruneList: pruneList,
    workingSets: workingSets, doneSets: doneSets, sessionDone: sessionDone, e1rm: e1rm, mode: mode, lastSets: lastSets, best: best,
    records: records, trend: trend, muscleWeek: muscleWeek, weekLifts: weekLifts, onDay: onDay, view: view,
    planForLabel: planForLabel, planBase: planBase, planLabel: planLabel, planList: planList, nextPlan: nextPlan, newDraft: newDraft, lighten: lighten, row: row, lastConfirm: lastConfirm, duration: duration, staleDraft: staleDraft,
    finish: finish, planDiffers: planDiffers, planFrom: planFrom,
    normGroups: normGroups, group: group, ungroup: ungroup, move: move, removeEx: removeEx, members: members, letters: letters,
    restFor: restFor, restOf: restOf, afterConfirm: afterConfirm, nextOpen: nextOpen,
    emptyStore: emptyStore, normStore: normStore, applySession: applySession, applyCfg: applyCfg, briefBlock: briefBlock, trimBlock: trimBlock
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = GYM;
  if (root) root.GYM = GYM;
})(typeof window !== 'undefined' ? window : null,
   typeof window !== 'undefined' ? window.GYM_CATALOG : require('./gym-catalog.js'));
