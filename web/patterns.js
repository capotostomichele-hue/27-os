

(function (root) {
  'use strict';
  var DAY = 86400e3, PERM = 2000, ALPHA = 0.01, NEED = 40, GROUP = 12, SHOW = 3;

  var MIN = { dormito: 1 / 3, sonno: 4, studio: 0.75, carico: 2.5 };
  var PAIRS = [
    { id: 'schermo-sonno', n: 'schermo e sonno', y: 'dormito', unit: 'notti' },
    { id: 'letto-sonno', n: 'ora a letto e sonno', y: 'sonno', unit: 'notti' },
    { id: 'sonno-studio', n: 'sonno e studio', y: 'studio', unit: 'giorni' },
    { id: 'sonno-carico', n: 'sonno e carichi', y: 'carico', unit: 'sedute' },
    { id: 'corsa-carico', n: 'corsa e carichi', y: 'carico', unit: 'sedute', few: 'dopo una corsa' },
    { id: 'pausa-carico', n: 'pause e carichi', y: 'carico', unit: 'sedute', few: 'dopo una pausa' },
    { id: 'riposo-carico', n: 'riposo e carichi', y: 'carico', unit: 'sedute', few: 'dopo un riposo' },
    { id: 'ora-carico', n: 'ora della seduta e carichi', y: 'carico', unit: 'sedute', few: 'nel gruppo più piccolo' }
  ];
  var ONE = { notti: 'notte', giorni: 'giorno', sedute: 'seduta' };
  function utc(s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); }
  function ymd(t) { return new Date(t).toISOString().slice(0, 10); }
  function add(s, n) { return ymd(utc(s) + n * DAY); }
  function diff(a, b) { return Math.round((utc(b) - utc(a)) / DAY); }
  function median(a) { var b = a.slice().sort(function (x, y) { return x - y; }), n = b.length; return n ? (n % 2 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; }
  function at(ser, d) { if (!ser) return null; var i = diff(ser.a, d); return i >= 0 && i < ser.v.length ? ser.v[i] : null; }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function seedOf(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function lastMonthEnd(today) { return ymd(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, 0)); }

  function loads(P) {
    var by = {};
    Object.keys(P.ex || {}).forEach(function (n) {
      var e = P.ex[n];
      if (e.u !== 'kg' || !e.all) return;
      e.all.forEach(function (p, j) {
        var prev = e.all.slice(Math.max(0, j - 4), j).filter(function (q) { return q[3] > 0 && diff(q[0], p[0]) <= 120; });
        if (prev.length < 3 || !(p[3] > 0)) return;
        (by[p[0]] = by[p[0]] || []).push(Math.log(p[3] / median(prev.map(function (q) { return q[3]; }))) * 100);
      });
    });
    return Object.keys(by).sort().filter(function (d) { return by[d].length >= 2; }).map(function (d) { return [d, median(by[d])]; });
  }

  function points(P, id, upTo) {
    var s = P.s || {}, tel = P.by && P.by.schermo ? P.by.schermo.telefono : null, rows = [], cut = null, days = [], i;
    function daily(a, fx, fy) { if (!a) return; for (var d = a, k = 0; d <= upTo && k++ < 4000; d = add(d, 1)) { var x = fx(d), y = fy(d); if (x != null && y != null) rows.push({ d: d, x: x, y: y }); } }
    function split() { if (!rows.length) return; cut = median(rows.map(function (r) { return r.x; })); rows.forEach(function (r) { r.hi = r.x > cut; }); }
    if (id === 'schermo-sonno') { daily(tel && tel.a, function (d) { return at(tel, d); }, function (d) { return at(s.dormito, d); }); split(); }
    else if (id === 'letto-sonno') { daily(s.letto && s.letto.a, function (d) { return at(s.letto, d); }, function (d) { return at(s.sonno, d); }); split(); }
    else if (id === 'sonno-studio') { daily(s.studio && s.studio.a, function (d) { return at(s.dormito, add(d, -1)); }, function (d) { var v = at(s.studio, d); return v > 0 ? v : null; }); split(); }
    else {
      var L = loads(P).filter(function (l) { return l[0] <= upTo; }), gd = [], seen = {}, run = {}, hour = {};
      (P.gym || []).forEach(function (g) { if (!seen[g[0]]) { seen[g[0]] = 1; gd.push(g[0]); } if (g[3] != null && hour[g[0]] == null) hour[g[0]] = g[3]; });
      (P.runs || []).forEach(function (r) { run[r[0]] = 1; });
      L.forEach(function (l) {
        var d = l[0], k = gd.indexOf(d), rest = k > 0 ? diff(gd[k - 1], d) : null, r = { d: d, y: l[1] };
        if (id === 'sonno-carico') { r.x = at(s.dormito, add(d, -1)); if (r.x == null) return; }
        else if (id === 'corsa-carico') { if (!P.runs.length || d < P.runs[0][0]) return; r.hi = !!run[add(d, -1)]; }
        else if (id === 'pausa-carico') { if (rest == null) return; r.hi = rest >= 7; }
        else if (id === 'riposo-carico') { if (rest == null || rest > 6) return; r.hi = rest >= 2; }
        else { var h = hour[d]; if (h == null || (h >= 12 && h < 15)) return; r.hi = h >= 15; }
        rows.push(r);
      });
      if (id === 'sonno-carico') split();
    }
    return { cut: cut, rows: rows };
  }

  function test(rows, seed, weeks) {
    var hi = [], lo = [], n = rows.length, out;
    rows.forEach(function (r) { (r.hi ? hi : lo).push(r.y); });
    out = { n: n, hi: hi.length, lo: lo.length, diff: hi.length && lo.length ? median(hi) - median(lo) : null, mid: hi.length ? median(hi) : null, p: 1, same: false };
    if (!hi.length || !lo.length) return out;
    var ord = rows.map(function (r, i) { return i; }).sort(function (a, b) { return rows[a].y - rows[b].y; }), rk = [], i, j, k;
    for (i = 0; i < n; i = j) { j = i; while (j < n && rows[ord[j]].y === rows[ord[i]].y) j++; for (k = i; k < j; k++) rk[ord[k]] = (i + j + 1) / 2; }
    var lab = rows.map(function (r) { return r.hi ? 1 : 0; }), tot = rk.reduce(function (a, b) { return a + b; }, 0), nh = hi.length, nl = lo.length, g = {}, G;
    function T(l) { var a = 0; for (var q = 0; q < n; q++) if (l[q]) a += rk[q]; return a / nh - (tot - a) / nl; }
    rows.forEach(function (r, q) { var w = new Date(utc(r.d)).getUTCDay(), b = Math.floor(diff('2020-01-06', r.d) / (7 * (weeks || 4))) + (w === 0 || w === 6 ? 'w' : 'f'); (g[b] = g[b] || []).push(q); });
    G = Object.keys(g).map(function (b) { return g[b]; }).filter(function (l) { return l.length > 1; });
    var t0 = Math.abs(T(lab)) - 1e-9, R = rng(seed), c = 0;
    for (k = 0; k < PERM; k++) {
      var l = lab.slice();
      for (i = 0; i < G.length; i++) for (var q = G[i].length - 1; q > 0; q--) { j = Math.floor(R() * (q + 1)); var z = l[G[i][q]]; l[G[i][q]] = l[G[i][j]]; l[G[i][j]] = z; }
      if (Math.abs(T(l)) >= t0) c++;
    }
    out.p = (c + 1) / (PERM + 1);
    var h = n >> 1, m2 = function (part) { var a = [], b = []; part.forEach(function (r) { (r.hi ? a : b).push(r.y); }); return a.length > 2 && b.length > 2 ? median(a) - median(b) : null; }, d1 = m2(rows.slice(0, h)), d2 = m2(rows.slice(h));
    out.same = d1 != null && d2 != null && d1 * out.diff > 0 && d2 * out.diff > 0;
    return out;
  }

  function run(P, o) {
    var upTo = lastMonthEnd(o.today), done = [], out = { upTo: upTo, found: [], none: [], early: [] };
    PAIRS.forEach(function (x) {
      var pt = points(P, x.id, upTo), hi = pt.rows.filter(function (r) { return r.hi; }).length, lo = pt.rows.length - hi, g = x.id === 'pausa-carico' ? 10 : GROUP;
      if (pt.rows.length < NEED || hi < g || lo < g) { out.early.push(pt.rows.length < NEED ? { id: x.id, name: x.n, n: pt.rows.length, need: NEED, unit: x.unit } : { id: x.id, name: x.n, n: Math.min(hi, lo), need: g, unit: x.unit, few: x.few || 'nel gruppo più piccolo' }); return; }
      var t = test(pt.rows, seedOf(x.id), x.y === 'carico' ? 13 : 4);
      done.push({ x: x, t: t, cut: pt.cut, from: pt.rows[0].d, to: pt.rows[pt.rows.length - 1].d });
    });

    var pm = 0;
    done.slice().sort(function (a, b) { return a.t.p - b.t.p; }).forEach(function (r, i) { pm = Math.max(pm, Math.min(1, r.t.p * (done.length - i))); r.adj = pm; });
    done.forEach(function (r) {
      var t = r.t, ok = r.adj <= (o.alpha || ALPHA) && t.same && Math.abs(t.diff) >= MIN[r.x.y] && (r.x.id !== 'pausa-carico' || t.mid <= -MIN.carico);
      if (!ok) { out.none.push({ id: r.x.id, name: r.x.n, n: t.n, unit: r.x.unit, diff: t.diff, p: r.adj, same: t.same }); return; }
      out.found.push({ id: r.x.id, name: r.x.n, n: t.n, hi: t.hi, lo: t.lo, unit: r.x.unit, from: r.from, to: r.to, cut: r.cut, y: r.x.y, diff: t.diff, mid: t.mid, p: r.adj });
    });
    out.found.sort(function (a, b) { return a.p - b.p; });
    return out;
  }

  function hours(h) { var m = Math.round(Math.abs(h) * 60), a = Math.floor(m / 60), b = m % 60; return a && b ? a + ' h ' + b + ' min' : a || !b ? a + ' h' : b + ' min'; }
  function clock(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return (m < 600 ? '0' : '') + Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + m % 60; }
  function dm(d, today) { return +d.slice(8, 10) + '/' + +d.slice(5, 7) + (Math.abs(diff(d, today)) > 300 ? '/' + d.slice(0, 4) : ''); }
  function dal(d, t) { return (/^-(?:08|11)$/.test(d.slice(7)) ? 'dall\'' : 'dal ') + dm(d, t); }
  function al(d, t) { return (/^-(?:08|11)$/.test(d.slice(7)) ? 'all\'' : 'al ') + dm(d, t); }
  function ilN(n) { return n === 8 || n === 11 ? 'l\'' : 'il '; }
  function il(n) { return n === 8 || n === 11 || (n >= 80 && n < 90) ? 'dell\'' : 'del '; }
  function perc(x) { return Math.round(Math.abs(Math.exp(x / 100) - 1) * 100); }

  function say(f, today) {
    var up = f.diff > 0, pct = perc(f.id === 'pausa-carico' ? f.mid : f.diff), load = 'i carichi sono più ' + (up ? 'alti ' : 'bassi ') + il(pct) + pct + '%', t =
      f.id === 'schermo-sonno' ? 'Nei giorni con più di ' + hours(f.cut) + ' di telefono hai dormito ' + hours(f.diff) + ' in ' + (up ? 'più' : 'meno') + '.' :
      f.id === 'letto-sonno' ? 'Quando vai a letto dopo le ' + clock(f.cut) + ' il punteggio del sonno è più ' + (up ? 'alto' : 'basso') + ' di ' + Math.round(Math.abs(f.diff)) + ' punti.' :
      f.id === 'sonno-studio' ? 'Dopo le notti con più di ' + hours(f.cut) + ' di sonno hai studiato ' + hours(f.diff) + ' in ' + (up ? 'più' : 'meno') + '.' :
      f.id === 'sonno-carico' ? 'Dopo le notti con più di ' + hours(f.cut) + ' di sonno ' + load + '.' :
      f.id === 'corsa-carico' ? 'Il giorno dopo una corsa ' + load + '.' :
      f.id === 'riposo-carico' ? 'Con almeno un giorno di riposo prima ' + load + '.' :
      f.id === 'ora-carico' ? 'Dalle 15 in poi ' + load + ' rispetto alla mattina.' :
      'Dopo una pausa di almeno 7 giorni riparti con carichi più bassi di circa ' + ilN(pct) + pct + '%.';
    return { t: t, v: (f.id === 'pausa-carico' ? f.hi + ' riprese in ' : '') + f.n + ' ' + f.unit + ', ' + dal(f.from, today) + ' ' + al(f.to, today) };
  }

  var LEVER = /^(?:schermo-sonno|letto-sonno|sonno-studio|sonno-carico)$/, FLOOR = 1260;   // the notice for the night never moves before 21:00
  function earlier(id, N) {
    var c = LEVER.test(id) && isObj(N) && N.sonno, m = isObj(c) && c.on !== false && /^\d{2}:\d{2}$/.test(c.time || '') ? +c.time.slice(0, 2) * 60 + +c.time.slice(3) - 30 : null;
    return m == null || m < FLOOR ? null : { from: c.time, to: clock(m) };
  }

  function view(res, o) {
    var dec = isObj(o.decided) ? o.decided : {}, rows = [];
    res.found.filter(function (f) { return dec['schema:' + f.id] !== 'no'; }).slice(0, SHOW).forEach(function (f) {
      var x = say(f, o.today), k = 'schema:' + f.id, e = (/^sonno-/.test(f.id) ? f.diff > 0 : f.diff < 0) ? earlier(f.id, o.avvisi) : null;
      x.id = f.id;
      if (!dec[k] && !dec[k + ':prima']) {
        if (e) { x.key = k + ':prima'; x.ask = 'La sera te lo ricordo alle ' + e.to + ' invece che alle ' + e.from + '?'; x.yes = 'Sì'; x.no = 'No'; }
        else { x.key = k; x.ask = ''; x.yes = 'Utile'; x.no = 'Inutile'; }
      }
      rows.push(x);
    });
    if (res.none.length) rows.push({ id: 'none', t: 'Nessuna differenza chiara: ' + res.none.map(function (x) { return x.name; }).join(', ') + '.', v: '' });
    var early = res.early.filter(function (x) { return x.n > 0; }).sort(function (a, b) { return b.n / b.need - a.n / a.need; }).slice(0, 3);
    if (early.length) rows.push({ id: 'early', t: 'Presto per dirlo: ' + early.map(function (x) { return x.name + ' ' + x.n + ' ' + (x.n === 1 ? ONE[x.unit] || x.unit : x.unit) + ' su ' + x.need + (x.few ? ' ' + x.few : ''); }).join(', ') + '.', v: '' });
    return { head: 'dati fino ' + al(res.upTo, o.today), rows: rows };
  }

  function decide(state, key, yes) {
    var m = /^schema:([a-z]+-[a-z]+)(:prima)?$/.exec(key || ''), id = m && m[1], N = isObj(state) && isObj(state.settings) ? state.settings.notifications : null, e;
    if (!m || !PAIRS.some(function (p) { return p.id === id; }) || !isObj(state)) return { ok: false, said: '', log: null };
    state.proposals = isObj(state.proposals) ? state.proposals : {};
    if (state.proposals[key]) return { ok: true, said: '', log: null };
    state.proposals[key] = yes ? 'si' : 'no';
    if (!m[2]) return { ok: true, said: yes ? 'Segnato: utile' : 'Non te lo mostro più', log: { t: 'voto', a: yes ? 'utile' : 'inutile', k: 'schema|' + id } };
    e = yes ? earlier(id, N) : null;
    if (e) N.sonno.time = e.to;
    return { ok: true, said: e ? 'La sera te lo ricordo alle ' + e.to : 'L\'avviso resta com\'è', log: { t: yes ? 'si' : 'no', k: 'schema|' + id } };
  }

  function restart(res, days, today, decided) {
    var f = res.found.filter(function (x) { return x.id === 'pausa-carico'; })[0], last = days.filter(function (d) { return d <= today; }).sort().pop(), n = last ? diff(last, today) : 0, pct;
    if (!f || n < 7 || (isObj(decided) && decided['schema:pausa-carico'] === 'no')) return null;
    pct = perc(f.mid);
    return 'Prima seduta dopo ' + n + ' giorni di pausa: di solito riparti con circa ' + ilN(pct) + pct + '% in meno.';
  }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  var PAT = { PAIRS: PAIRS, MIN: MIN, loads: loads, points: points, test: test, run: run, say: say, view: view, decide: decide, restart: restart, median: median, rng: rng, lastMonthEnd: lastMonthEnd };
  if (typeof module !== 'undefined' && module.exports) module.exports = PAT;
  if (typeof window !== 'undefined') window.PAT = PAT;
})(this);
