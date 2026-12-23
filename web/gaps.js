

(function (root) {
  'use strict';
  var DAY = 864e5, MAX_ROWS = 3, TEXT_MAX = 140, G = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  var T_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function ok(d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d); }
  function utc(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); }
  function add(d, n) { return new Date(utc(d) + n * DAY).toISOString().slice(0, 10); }
  function diff(a, b) { return Math.round((utc(b) - utc(a)) / DAY); }
  function min(t) { var m = /^(\d{2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }
  function hhmm(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
  function dm(d) { return +d.slice(8) + '/' + +d.slice(5, 7); }
  function del(d) { return (/^(?:8|11)\//.test(dm(d)) ? 'dell\'' : 'del ') + dm(d); }
  function dal(d) { return (/^(?:8|11)\//.test(dm(d)) ? 'dall\'' : 'dal ') + dm(d); }
  function al(d) { return (/^(?:8|11)\//.test(dm(d)) ? 'all\'' : 'al ') + dm(d); }
  function dayText(d, today) { var n = diff(today, d); return n === 0 ? 'oggi' : n === 1 ? 'domani' : G[new Date(utc(d)).getUTCDay()] + ' ' + dm(d); }
  function hours(m) { return String(Math.round(m / 30) / 2).replace('.', ',') + ' h'; }
  function key(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function cut(s, n) { var c = Array.from(s); if (c.length <= n) return s; return c.slice(0, n - 1).join('').replace(/\s+\S*$/, '').replace(/[\s·,;:(—–-]+$/, '') + '…'; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function bare(s) { return s.replace(/\s*\([^)]*\)/g, '').trim() || s; }
  function dot(s) { return /[….!?]$/.test(s) ? s : s + '.'; }
  function timed(e) { return !e.allDay && e.endDate === e.date && min(e.time) != null && min(e.endTime) > min(e.time); }
  var MOVE = /\b(?:volo|aereo|flight|treno|train|frecciarossa|frecciargento|italo|intercity|bus|pullman|flixbus|traghetto|blablacar|auto|macchina|navetta|transfer)\b/;
  var LODGE = /\b(?:hotel|stay|airbnb|ostello|hostel|albergo|residence|rifugio|alloggio|casa)\b/;
  var PROMISE = /\b(?:devo|dovrei|mi devo|ricordarmi di|ricordami di|ho promesso (?:a [\wà-ù]+ )?di)\s+((?:chiamar|sentir|scriver|mandar|inviar|risponder|prenotar|comprar|pagar|portar|ritirar|chieder|iscriver|consegnar|confermar|controllar|restituir|disdir|annullar|rinnovar|spedir|stampar|firmar)[a-zà-ù]*\b[^.;!?\n]{0,80})/i;

  function unsure(t) { return String(t || '').replace(/[\s·,;—–-]*[([]?\s*(?:\b(?:orario|ora|data)\s+)?\bda confermare\b\s*[)\]]?/i, '').trim() || String(t || ''); }
  function titleKey(t) { return key(unsure(t)).slice(0, 60); }

  function slot(inp, from, to, need, taken) {
    taken = arr(taken).concat(arr(inp.made));
    need = Math.min(150, Math.max(60, Math.ceil(need / 30) * 30));

    for (var pass = 0; pass < 3; pass++) for (var d = from; d <= to; d = add(d, 1)) {
      if (inp.quiet.indexOf(d) >= 0 || inp.exams.some(function (x) { return x.date === d || add(x.date, -1) === d; })) continue;
      var day = inp.events.filter(function (e) { return e.date === d && timed(e); }), soft = pass < 2 ? [] : day.filter(function (e) { return e.soft; });
      var t = d === inp.today ? Math.max(480, (inp.hour + 1) * 60) : 480, want = pass === 0 ? need : 60, hit = null;
      day.filter(function (e) { return pass < 2 || !e.soft; }).map(function (e) { return [min(e.time), min(e.endTime)]; })
        .concat(taken.filter(function (e) { return e.start.slice(0, 10) === d; }).map(function (e) { return [min(e.start.slice(11)), min(e.end.slice(11))]; }))
        .sort(function (x, y) { return x[0] - y[0]; }).concat([[inp.late, inp.late]])
        .forEach(function (x) {
          var z = Math.min(x[0], inp.late);
          (pass < 2 ? [[t, z, null]] : soft.map(function (e) { return [Math.max(t, min(e.time)), Math.min(z, min(e.endTime)), e.name]; })).forEach(function (g) {
            var a = Math.ceil(g[0] / 30) * 30;
            if (!hit && g[1] - a >= want) hit = [a, g[1], g[2]];
          });
          t = Math.max(t, x[1]);
        });
      if (!hit) continue;
      var len = pass === 2 ? 60 : Math.min(hit[1] - hit[0], need);
      return { date: d, start: hhmm(hit[0]), end: hhmm(hit[0] + len), min: len, over: hit[2] };
    }
    return null;
  }
  function find(inp) {
    var T = inp.today, out = [], taken = [];

    function due(d) { return inp.hour >= 18 && diff(T, d) > 1 ? add(T, 1) : T; }
    function memo(q, text, d) { var t = due(d); return { ask: (q ? 'Metto «' + q + '» nelle cose ' : 'Nelle cose ') + (t === T ? 'di oggi?' : 'di domani?'), memo: { text: cut(text, 120), date: t } }; }
    function push(rule, k, o) { o.rule = rule; o.key = 'gap:' + rule + '|' + k.slice(0, 120); o.id = o.key + '@' + o.until + (o.act.cal ? '@' + o.act.cal.start : ''); o.text = o.head + ' ' + o.act.ask;

      if (Array.from(o.text).length > TEXT_MAX) o.head = o.head.replace(/(?:luned|marted|mercoled|gioved|venerd)ì (?=\d)|(?:sabato|domenica) (?=\d)/g, '');
      if (Array.from(o.head + ' ' + o.act.ask).length > TEXT_MAX) o.head = cut(o.head, TEXT_MAX - 1 - Array.from(o.act.ask).length);
      o.text = o.head + ' ' + o.act.ask;
      out.push(o);
    }

    function whenList(l) { return l.slice(0, 2).map(function (e) { return dayText(e.date, T) + ' alle ' + e.time; }).join(l.length > 2 ? ', ' : ' e ') + (l.length > 2 ? ' e altre volte' : ''); }
    function study(s, x, name) { taken.push({ start: s.date + 'T' + s.start, end: s.date + 'T' + s.end }); return { ask: 'Recupero ' + hours(s.min) + ' ' + dayText(s.date, T) + ' alle ' + s.start + (s.over ? ', al posto di ' + cut(s.over, 14) : '') + '?',
      cal: { title: '🔁 ' + name + ' — recupero · ' + dm(x.date), start: s.date + 'T' + s.start, end: s.date + 'T' + s.end } }; }

    inp.exams.forEach(function (x) {
      if (x.time || x.days < 1 || x.days > 7) return;
      var n = x.kind === 'orale' ? 'Orale di ' + x.name : 'Esame di ' + x.name;
      push('ora', key(x.name), { exam: x.name, date: x.date, until: x.date, head: n + ', ' + dayText(x.date, T) + ': manca l\'ora.', short: (x.kind === 'orale' ? 'l\'orale' : 'l\'esame') + ' di ' + x.name + ' ' + del(x.date) + ' non ha l\'ora',
        act: memo('guardare l\'ora', 'Guardare l\'ora ' + (x.kind === 'orale' ? 'dell\'orale' : 'dell\'esame') + ' di ' + x.name + ', ' + dm(x.date) + ', e metterla in calendario', x.date) });
    });
    var seen = {};
    inp.events.forEach(function (e) {
      var n = diff(T, e.date);
      if (!e.ask || n < 1 || n > 4 || !timed(e) || seen[titleKey(e.title)]) return;
      seen[titleKey(e.title)] = 1;
      var N = cut(e.name, 24), all = inp.events.filter(function (o) { return o.ask && titleKey(o.title) === titleKey(e.title) && o.date >= e.date && diff(e.date, o.date) <= 14; });
      push('ora', titleKey(e.title), { exam: null, date: e.date, until: all[all.length - 1].date, short: N + ' ' + del(e.date) + ' ha l\'orario da confermare',
        head: N + ', ' + whenList(all) + ': orario da confermare.', act: memo('chiedere l\'orario', 'Chiedere l\'orario per ' + N + ', ' + all.map(function (o) { return dm(o.date); }).join(', ').replace(/, ([^,]*)$/, ' e $1'), e.date) });
    });

    var REAL = { appuntamento: 1, esame: 1, viaggio: 1 }, g = {}, ord = [];
    inp.events.forEach(function (a) {
      if (!REAL[a.kind] || !timed(a) || a.date <= T || diff(T, a.date) > 21) return;
      inp.events.forEach(function (b) {
        if (a === b || !timed(b) || a.date !== b.date) return;
        var o = Math.min(min(a.endTime), min(b.endTime)) - Math.max(min(a.time), min(b.time)), x = null, k;
        if (o < 15) return;
        if (REAL[b.kind]) { if (String(b.id) < String(a.id) || key(a.title) === key(b.title)) return; k = titleKey(a.title) + '|' + titleKey(b.title).slice(0, 55); }
        else {
          x = b.kind === 'studio' && b.exam ? inp.exams.filter(function (y) { return y.name === b.exam; })[0] : null;
          if (!x || a.date >= x.date || diff(a.date, x.date) > 14) return;
          k = titleKey(a.title) + '|' + key(x.name).slice(0, 55);
        }
        if (!g[k]) { g[k] = { a: a, b: b, x: x, l: [], min: 0 }; ord.push(k); }
        if (g[k].l.indexOf(a) < 0) g[k].l.push(a);
        g[k].min += o;
      });
    });
    ord.forEach(function (k) {
      var r = g[k], f = r.l[0], last = r.l[r.l.length - 1], A = cut(f.name, r.x ? 18 : 26), B = cut(r.b.name.replace(/^Ripasso /, ''), r.x ? 18 : 26);
      if (diff(T, f.date) > 7) return;
      var at = whenList(r.l);
      if (!r.x) return push('insieme', k, { exam: null, date: f.date, until: last.date, short: A + ' e ' + B + ' ' + del(f.date) + ' sono alla stessa ora', head: dot(cap(at) + ' hai insieme ' + A + ' e ' + B),
        act: memo('spostarne uno', 'Spostare ' + A + ' o ' + B + ' (' + dm(f.date) + ')', f.date) });
      if (shut(inp.off || {}, { key: 'gap:insieme|' + k.slice(0, 120), rule: 'insieme', until: last.date })) return;
      var s = slot(inp, T, add(r.x.date, -2), r.min, taken);
      push('insieme', k, { exam: r.x.name, date: f.date, until: last.date, short: A + ' ' + del(f.date) + ' cade nello studio di ' + B, head: A + ' cade nello studio di ' + B + ', ' + at + '.',
        act: s ? study(s, r.x, B) : memo('decidere', 'Decidere ' + A + ' o studio di ' + B + ' (' + dm(f.date) + ')', f.date) });
    });

    inp.exams.forEach(function (x) {
      if (x.days < 3 || x.days > 21 || inp.used < 2 || inp.used * 2 < inp.planned) return;
      var k = key(x.name), off = (inp.off || {})['gap:studio|' + k] || '', miss = 0, last = null, left = 0, rec = false, nm = null;
      inp.study.forEach(function (s) {
        if (s.exam !== x.name || inp.quiet.indexOf(s.date) >= 0 || s.date <= off) return;
        var z = s.plan - s.done;
        if (z < 0) { miss += z; return; }
        z = s.done < 0.6 * s.plan ? z : Math.min(z, s.open);
        if (z >= 30 && diff(s.date, T) >= 2) { miss += z; if (!last || s.date > last) last = s.date; }
      });
      inp.events.forEach(function (e) {
        if (e.exam !== x.name || e.kind !== 'studio' || !timed(e)) return;
        nm = nm || e.name.replace(/^Ripasso /, '');
        if (e.date >= x.date || !(e.date > T || (e.date === T && min(e.time) >= inp.hour * 60))) return;
        left += min(e.endTime) - min(e.time);
        if (/\b(?:recuper\w*|saltat\w*)\b/.test(key(e.title))) rec = true;
      });
      if (miss < 120 || !last || rec) return;
      var s = slot(inp, T, add(x.date, -2), miss, taken);
      push('studio', k, { exam: x.name, date: x.date, until: last, miss: miss, left: left, short: hours(miss) + ' di ' + nm + ' da recuperare', head: nm + ': ' + hours(miss) + ' risultano saltate, ne restano ' + hours(left) + ' prima ' + del(x.date) + (s ? '.' : ' e non c\'è un buco.'),
        act: s ? study(s, x, nm) : memo('decidere cosa togliere', 'Decidere cosa togliere: ' + hours(miss) + ' di ' + nm + ' saltate', x.date) });
    });

    var trips = [];
    arr(inp.places).forEach(function (p) { if (key(p.place) !== inp.home && p.to > p.from) trips.push({ name: cut(p.place, 24), from: p.from, to: p.to, lodge: true, words: key(p.place) }); });
    inp.events.forEach(function (e) {
      if (e.kind !== 'viaggio' || !e.allDay || e.endDate <= e.date) return;
      var t = trips.filter(function (y) { return y.from <= e.endDate && y.to >= e.date; })[0], l = LODGE.test(key(e.title)), w = key(e.title + ' ' + (e.location || ''));
      if (t) { t.lodge = t.lodge || l; t.words += ' ' + w; if (e.endDate > t.to) t.to = e.endDate; if (e.date < t.from) t.from = e.date; } else trips.push({ name: cut(e.name, 24), from: e.date, to: e.endDate, lodge: l, words: w });
    });
    trips.forEach(function (t) {
      var n = diff(T, t.from), mv = inp.events.filter(function (e) { return MOVE.test(key(e.title)); });
      if (n < 1 || n > 21) return;
      var no = [];
      if (!mv.some(function (e) { return e.date >= add(t.from, -1) && e.date <= t.from; })) no.push('l\'andata');
      if (!mv.some(function (e) { return e.date >= t.to && e.date <= add(t.to, 1); })) no.push('il ritorno');
      if (!t.lodge) no.push('l\'alloggio');
      if (!no.length || arr(inp.booked).some(function (l) { return t.words.split(' ').some(function (w) { return w.length >= 5 && w !== inp.home && !MOVE.test(w) && !LODGE.test(w) && (' ' + l + ' ').indexOf(' ' + w + ' ') >= 0; }); })) return;
      push('viaggio', key(t.name) + '|' + t.from, { exam: null, date: t.from, until: t.to, short: 'manca ' + no.join(' e ') + ' («' + t.name + '», ' + dm(t.from) + ')', head: t.name + ', ' + dal(t.from) + ' ' + al(t.to) + ': nel calendario non vedo ' + no.join(' né ') + '.',
        act: memo('prenotare', 'Prenotare ' + no.join(' e ') + ' per ' + t.name + ', ' + dm(t.from), t.from) });
    });

    arr(inp.todos).forEach(function (t) {

      var x = t.exam ? inp.exams.filter(function (y) { return y.name === t.exam; })[0] : null, from = /^dal(?:l['’])?\s*\d/i.test(t.text), late = !from && x && t.late && x.days >= 2 && x.days <= 10;
      var near = t.date && (from ? t.days <= 0 && t.days >= -6 : t.days >= 0 && t.days <= 10);
      if (t.known || (!near && !late)) return;
      push('nota', key(t.text), { exam: t.exam || null, date: late ? x.date : t.date, until: late ? x.date : from ? add(t.date, 6) : (t.to || t.date), short: 'è ancora aperto «' + cut(bare(t.text), 60) + '»', head: 'Nella nota dell\'università: «' + cut(bare(t.text), 70) + '».', act: memo('', bare(t.text), late ? x.date : t.date) });
    });

    arr(inp.notes).forEach(function (n) {
      var m = PROMISE.exec(n.text || '');
      if (!m || arr(inp.memos).indexOf(key(m[1])) >= 0) return;
      push('nota', key(m[1]), { exam: null, date: T, until: add(n.date, 1), short: 'una cosa scritta ' + (n.date === T ? 'oggi' : 'ieri') + ' nella nota', head: (n.date === T ? 'Oggi' : 'Ieri') + ' hai scritto «' + cut(m[1].trim(), 70) + '».', act: memo('', cap(m[1].trim()), add(n.date, 9)) });
    });
    return out;
  }

  function shut(map, c) { return !!map[c.key] && (c.rule === 'nota' || map[c.key] >= c.until); }
  function normMap(o, today) {
    var out = {}, old = add(today, -60);
    Object.keys(isObj(o) ? o : {}).filter(function (k) { return /^gap:(?:ora|insieme|studio|viaggio|nota)\|./.test(k) && k.length <= 140 && ok(o[k]) && add(o[k], 0) === o[k] && (/^gap:nota/.test(k) || o[k] >= old); })
      .sort(function (a, b) { return o[a] < o[b] ? -1 : o[a] > o[b] ? 1 : 0; }).slice(-100).forEach(function (k) { out[k] = o[k]; });
    return out;
  }
  function norm(o, today) {
    if (!isObj(o)) return null;
    var out = { off: normMap(o.off, today), done: normMap(o.done, today), told: normMap(o.told, today), made: arr(o.made).filter(function (m) {
      return isObj(m) && T_RE.test(m.start || '') && T_RE.test(m.end || '') && m.start.slice(0, 10) === m.end.slice(0, 10) && m.end > m.start && m.start.slice(0, 10) >= today;
    }).slice(-5).map(function (m) { return { start: m.start, end: m.end }; }) };
    return ['off', 'done', 'told'].some(function (k) { return Object.keys(out[k]).length; }) || out.made.length ? out : null;
  }
  function normSettings(o) { return { on: !(isObj(o) && o.on === false), meet: !(isObj(o) && o.meet === false) }; }
  var ORDER = { ora: 0, insieme: 1, studio: 2, viaggio: 3, nota: 4 };
  function view(inp) {
    var off = inp.off || {}, T = inp.today;
    if (inp.quiet.indexOf(T) >= 0 || inp.exams.some(function (x) { return x.days === 0; })) return [];
    var near = inp.exams.filter(function (x) { return x.days >= 1 && x.days <= 3; })[0] || null;
    return find(inp).filter(function (c) {
      if (shut(off, c)) return false;
      return !near || c.exam === near.name || c.until <= near.date;
    }).map(function (c, i) { return [c, i]; }).sort(function (a, b) { return a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : ORDER[a[0].rule] - ORDER[b[0].rule] || a[1] - b[1]; })
      .map(function (x) { return x[0]; }).slice(0, inp.all ? 99 : MAX_ROWS);
  }
  function morning(rows, told) {
    var n = arr(rows).filter(function (r) { return !shut(told || {}, r); });
    if (!n.length) return null;
    return { text: 'Ti sta sfuggendo: ' + n[0].short + (n.length === 2 ? ', e un\'altra cosa' : n.length > 2 ? ', e altre ' + (n.length - 1) + ' cose' : '') + '.', keys: n.map(function (r) { return { key: r.key, until: r.until }; }) };
  }

  var OPEN = /\b(?:rest(?:a|ano)|da (?:fare|sistemare|confermare|chiarire|decidere|mandare|gestire|rivedere)|in attesa|prossim[oa])\b/i;
  function meetLines(o) {
    var who = key(o.who), got = [], seen = {}, out = [];
    arr(o.log).forEach(function (x) {
      if (!ok(x.date) || x.date < o.since || x.date > o.today) return;
      String(x.text).replace(/([.;!?])\s+(?=[A-ZÀ-Þ«\d])/g, '$1\n').split('\n').forEach(function (s) {
        s = s.replace(/[.;\s]+$/, '');
        if (s.length < 15 || !OPEN.test(s)) return;
        var mine = !!who && (' ' + key(s) + ' ').indexOf(' ' + who + ' ') >= 0;
        got.push({ s: s, n: mine ? 0 : 1, d: x.date, i: got.length });
      });
    });
    got.sort(function (a, b) { return a.n - b.n || (a.d < b.d ? 1 : a.d > b.d ? -1 : a.i - b.i); });
    got.map(function (x) { return x.s; }).concat(arr(o.todos)).forEach(function (s) {
      var k = key(s);
      if (!k || seen[k] || out.length >= MAX_ROWS) return;
      seen[k] = 1;
      out.push(cut(cap(s), 100));
    });
    return out;
  }
  var GAPS = { unsure: unsure, norm: norm, normSettings: normSettings, shut: shut, meetLines: meetLines, morning: morning, find: find, view: view, slot: slot, key: key, cut: cut, bare: bare, hours: hours, dayText: dayText, add: add, diff: diff };
  if (typeof module !== 'undefined' && module.exports) module.exports = GAPS;
  if (root) root.GAPS = GAPS;
})(typeof window !== 'undefined' ? window : null);
