

(function (root) {
  'use strict';
  var HOUR = 3600e3, DAY = 86400e3;

  var MIN_KM = 4;
  var SAME = 0.02;
  var VARIED = 0.12;
  var TAIL_KM = 0.4;
  var MATCH_MIN = 45;
  var KEEP = 200, WINDOW_DAYS = 60, PER_ROUND = 5, WAIT_MS = HOUR, RETRY_MS = 6 * HOUR, PHONE_ROWS = 25;
  var TYPES = ['Run', 'TrailRun', 'VirtualRun'];

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function num(x, lo, hi) { return typeof x === 'number' && isFinite(x) && x >= lo && x <= hi ? x : null; }
  function int(x, lo, hi) { var n = num(x, lo, hi); return n == null ? null : Math.round(n); }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function r6(x) { return Math.round(x * 1e6) / 1e6; }
  function idOf(x) { var t = typeof x === 'string' || typeof x === 'number' ? String(x) : ''; return /^[1-9][0-9]{0,18}$/.test(t) ? t : null; }
  function dayMs(ymd) {
    var m = typeof ymd === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd) : null;
    if (!m) return null;
    var ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return new Date(ms).toISOString().slice(0, 10) === ymd ? ms : null;
  }

  function startOf(s) {
    var m = typeof s === 'string' ? /^(\d{4}-\d{2}-\d{2})[ T]([01]\d|2[0-3]):([0-5]\d)/.exec(s) : null;
    return m && dayMs(m[1]) != null ? m[1] + ' ' + m[2] + ':' + m[3] : null;
  }
  function clock(s) {
    var m = typeof s === 'string' ? /(?:^|[ T])(\d{1,2}):(\d{2})/.exec(s) : null;
    return m ? +m[1] * 60 + +m[2] : null;
  }
  function pace(s, km) { return s != null && km > 0 && s > 0 ? s / km : null; }
  function itNum(x, dec) { return x.toFixed(dec).replace('.', ','); }

  function clean(d) {
    if (!isObj(d)) return null;
    var id = idOf(d.id), start = startOf(d.start), date = dayMs(d.date) != null ? d.date : start ? start.slice(0, 10) : null;
    if (!id || !date || TYPES.indexOf(d.type) < 0) return null;
    var splits = (Array.isArray(d.splits) ? d.splits : []).slice(0, 500).map(function (x) {
      x = isObj(x) ? x : {};
      var km = num(x.km, 0.001, 5);
      return { km: km, s: int(x.s, 1, 86400), hr: int(x.hr, 20, 250), elev: num(x.elev, -5000, 5000) };
    });

    while (splits.length && has(d.splits[splits.length - 1] || {}, 'km') && d.splits[splits.length - 1].km < 0.01) splits.pop();

    if (splits.some(function (x) { return x.km == null; })) splits = [];
    return { id: id, date: date, start: start, type: d.type, km: num(d.km, 0.01, 1000), moving_s: int(d.moving_s, 1, 864000),
      elapsed_s: int(d.elapsed_s, 1, 864000), avg_hr: int(d.avg_hr, 20, 250), max_hr: int(d.max_hr, 20, 250),
      elev_m: int(d.elev_m, 0, 20000), splits: splits };
  }

  function whole(splits) {
    return (Array.isArray(splits) ? splits : []).filter(function (x, i, a) { return x.km >= (i === a.length - 1 ? 0.98 : 0.9); });
  }

  function halves(splits) {
    var w = whole(splits), h = Math.floor(w.length / 2);
    if (w.length < MIN_KM || w.some(function (x) { return pace(x.s, x.km) == null; })) return null;
    var ps = w.map(function (x) { return pace(x.s, x.km); }), a = w.slice(0, h), b = w.slice(w.length - h);
    function sum(list, f) { return list.reduce(function (t, x) { return t + f(x); }, 0); }
    function mean(list) { return sum(list, function (x) { return x.s; }) / sum(list, function (x) { return x.km; }); }
    var lo = Math.min.apply(null, ps), hi = Math.max.apply(null, ps);
    var spread = r6((hi - lo) / lo), pd = r6(mean(b) / mean(a) - 1);
    var out = { n: w.length, spread: spread, paceDiff: pd, hr: null, hrDiff: null,
      pace: spread > VARIED ? 'variato' : Math.abs(pd) <= SAME ? 'tenuto' : pd < 0 ? 'crescita' : 'calato' };

    if (out.pace === 'variato' || a.concat(b).some(function (x) { return x.hr == null; })) return out;
    function beat(list) { return sum(list, function (x) { return x.hr * x.s; }) / sum(list, function (x) { return x.s; }); }
    out.hrDiff = r6(beat(b) / beat(a) - 1);
    out.hr = Math.abs(out.hrDiff) <= SAME ? 'stabile' : out.hrDiff > 0 ? 'salito' : 'sceso';
    return out;
  }

  function phrase(splits) {
    var h = halves(splits);
    if (!h) return '';
    if (h.pace === 'variato') return 'Ritmo variato.';
    return 'Passo ' + (h.pace === 'crescita' ? 'in crescita' : h.pace) + (h.hr ? ', battito ' + h.hr : '') + '.';
  }

  function rows(splits, max) {
    var list = Array.isArray(splits) ? splits : [], out = [];
    var step = max > 0 ? Math.max(1, Math.ceil(list.length / max)) : 1;
    for (var i = 0; i < list.length; i += step) {
      var g = list.slice(i, i + step), km = 0, s = 0, hs = 0, ht = 0, el = 0, okS = true, okE = true;
      g.forEach(function (x) {
        km += x.km;
        if (x.s == null) okS = false; else s += x.s;
        if (x.hr != null && x.s != null) { hs += x.hr * x.s; ht += x.s; }
        if (x.elev == null) okE = false; else el += x.elev;
      });
      var tail = g.length === 1 && i === list.length - 1 && km < 0.98, p = okS ? pace(s, km) : null;
      out.push({ label: tail ? itNum(km, 2) : g.length > 1 ? (i + 1) + '–' + (i + g.length) : String(i + 1),
        km: r3(km), s: okS ? s : null, pace_s: p == null ? null : Math.round(p), hr: ht ? Math.round(hs / ht) : null,
        elev: okE ? Math.round(el * 10) / 10 : null, cmp: p != null && !(tail && km < TAIL_KM) });
    }
    return out;
  }

  function same(date, start, act) {
    if (!isObj(act) || (act.date && act.date !== date)) return false;
    var a = clock(start), b = clock(act.time || act.start);
    return a == null || b == null || Math.abs(a - b) <= MATCH_MIN;
  }

  function view(detail, act, strava) {
    var d = clean(detail), s = isObj(strava) ? strava : null, a = isObj(act) ? act : null;
    if (!d && !s && !a) return null;
    var start = d ? d.start : s ? startOf(s.start) : startOf(a.start);
    var date = d ? d.date : start ? start.slice(0, 10) : a && dayMs(a.date) != null ? a.date : null;
    if (a && (d || s) && !same(date, start, a)) a = null;
    function first() { for (var i = 0; i < arguments.length; i++) if (arguments[i] != null) return arguments[i]; return null; }
    var km = first(d && d.km, s && num(s.distance_km, 0.01, 1000), a && num(a.km, 0.01, 1000));
    var mov = first(d && d.moving_s, s && num(s.moving_time_min, 1, 14400) != null ? Math.round(s.moving_time_min * 60) : null,
      a && num(a.min, 1, 2880) != null ? Math.round(a.min * 60) : null);
    var hrA = first(d && d.avg_hr, a && int(a.avgHr, 20, 250)), hrM = first(d && d.max_hr, a && int(a.maxHr, 20, 250));
    var z = a && Array.isArray(a.zonesS) && a.zonesS.length === 5 ? a.zonesS.map(function (x) { return int(x, 0, 864000) || 0; }) : null;
    var tot = z ? z.reduce(function (t, x) { return t + x; }, 0) : 0;
    if (!tot) z = null;
    var splits = d ? d.splits : [], ps = pace(mov, km), ph = phrase(splits);
    return { id: d ? d.id : s ? idOf(s.id) : null, date: date, start: start, type: d ? d.type : s && typeof s.type === 'string' ? s.type : 'Run',
      km: km, moving_s: mov, elapsed_s: d ? d.elapsed_s : null, pace_s: ps == null ? null : Math.round(ps),
      avg_hr: hrA, max_hr: hrM, elev_m: d ? d.elev_m : null, splits: splits, rows: rows(splits), zones: z,
      zonePct: z ? z.map(function (x) { return Math.round(x / tot * 100); }) : null, phrase: ph,
      why: {
        rows: splits.length ? null : d ? 'Strava non ha i km di questa corsa.' : s ? 'I km non sono ancora arrivati da Strava.' : 'La corsa non è su Strava: niente km per km.',
        hr: hrA != null ? null : 'Battito non registrato.',
        zones: z ? null : a ? 'Garmin non ha le zone di questa corsa.' : 'La corsa non è su Garmin: niente zone.',
        phrase: ph || !splits.length ? null : whole(splits).length < MIN_KM ? 'Per il confronto servono almeno ' + MIN_KM + ' km interi.' : 'Mancano i tempi di qualche km.'
      } };
  }

  function phone(v, max) {
    if (!isObj(v)) return null;
    return { date: v.date, start: v.start, km: v.km, moving_s: v.moving_s, pace_s: v.pace_s, avg_hr: v.avg_hr, max_hr: v.max_hr,
      elev_m: v.elev_m, rows: rows(v.splits, max || PHONE_ROWS), zones: v.zones, zonePct: v.zonePct, phrase: v.phrase, why: v.why };
  }

  function store(raw) {
    var o = isObj(raw) ? raw : {}, out = { version: 1, runs: {}, skip: {}, wait: num(o.wait, 0, 1e15) || 0 };
    if (isObj(o.runs)) Object.keys(o.runs).forEach(function (k) {
      var d = clean(o.runs[k]);
      if (d && d.id === k) { d.at = num(o.runs[k].at, 0, 1e15) || 0; out.runs[k] = d; }
    });
    if (isObj(o.skip)) Object.keys(o.skip).forEach(function (k) {
      var x = o.skip[k];
      if (idOf(k) && isObj(x) && !has(out.runs, k)) out.skip[k] = { at: num(x.at, 0, 1e15) || 0, error: String(x.error || '').slice(0, 40) };
    });
    return prune(out);
  }
  function newer(a, b) { var x = a.start || a.date, y = b.start || b.date; return x < y ? 1 : x > y ? -1 : 0; }

  function prune(st) {
    var ids = Object.keys(st.runs).sort(function (a, b) { return newer(st.runs[a], st.runs[b]); });
    ids.slice(KEEP).forEach(function (k) { delete st.runs[k]; });
    Object.keys(st.skip).sort(function (a, b) { return st.skip[b].at - st.skip[a].at; }).slice(KEEP).forEach(function (k) { delete st.skip[k]; });
    return st;
  }

  function fromStrava(days) {
    var out = [], seen = {};
    if (isObj(days)) Object.keys(days).forEach(function (k) {
      var acts = isObj(days[k]) && Array.isArray(days[k].activities) ? days[k].activities : [];
      acts.forEach(function (x) {
        var id = isObj(x) && TYPES.indexOf(x.type) >= 0 ? idOf(x.id) : null, st = id ? startOf(x.start) : null;
        var date = st ? st.slice(0, 10) : dayMs(k) != null ? k : null;
        if (!id || !date || has(seen, id)) return;
        seen[id] = true;
        out.push({ id: id, date: date, start: st, strava: x });
      });
    });
    return out.sort(newer);
  }

  function early(d, now) {
    var ms = d.start ? Date.parse(d.start.replace(' ', 'T') + ':00Z') : dayMs(d.date) + DAY;
    return !d.splits.length && d.at < ms + 8 * HOUR && now >= ms + 8 * HOUR;
  }

  function todo(raw, days, today, now) {
    var st = store(raw), t = dayMs(today);
    if (t == null || now < st.wait) return [];
    return fromStrava(days).filter(function (x) {
      var age = (t - dayMs(x.date)) / DAY, sk = has(st.skip, x.id) ? st.skip[x.id] : null;
      if (age < -1 || age > WINDOW_DAYS) return false;
      if (has(st.runs, x.id)) return early(st.runs[x.id], now);
      return !sk || (!gone(sk.error) && now - sk.at >= RETRY_MS);
    }).slice(0, PER_ROUND).map(function (x) { return x.id; });
  }
  function gone(err) { return err === 'not_found' || err === 'not_a_run'; }

  function note(raw, id, reply, now) {
    var st = store(raw), r = isObj(reply) ? reply : {}, body = null, k = idOf(id);
    try { body = JSON.parse(r.text); } catch (e) { body = null; }
    if (!k) return { store: st, changed: false, stop: false };
    if (r.ok === true) {
      var d = clean(body);
      if (d && d.id === k) {
        d.at = now; st.runs[k] = d; delete st.skip[k];
        return { store: prune(st), changed: true, stop: false };
      }
      st.skip[k] = { at: now, error: 'bad_reply' };
      return { store: prune(st), changed: true, stop: false };
    }
    if (r.status === 429) { st.wait = now + WAIT_MS; return { store: st, changed: true, stop: true }; }
    var err = isObj(body) && typeof body.error === 'string' ? body.error : '';
    if (gone(err) || err === 'strava_error') {
      if (!has(st.runs, k)) st.skip[k] = { at: now, error: err };
      return { store: prune(st), changed: true, stop: false };
    }
    return { store: st, changed: false, stop: true };
  }

  function list(raw, days, acts) {
    var st = store(raw), out = fromStrava(days), seen = {};

    var from = isObj(days) ? Object.keys(days).filter(function (d) { return dayMs(d) != null; }).sort()[0] : null;
    out.forEach(function (x) { seen[x.id] = true; x.detail = has(st.runs, x.id) ? st.runs[x.id] : null; });
    Object.keys(st.runs).forEach(function (k) {
      var d = st.runs[k];
      if (!has(seen, k) && !(from && d.date >= from)) out.push({ id: k, date: d.date, start: d.start, strava: null, detail: d });
    });
    var free = (Array.isArray(acts) ? acts : []).filter(function (a) {
      return isObj(a) && typeof a.type === 'string' && a.type.indexOf('running') >= 0 && dayMs(a.date) != null;
    });
    out.forEach(function (x) {
      var best = -1, bd = Infinity, t = clock(x.start);
      free.forEach(function (a, i) {
        if (!same(x.date, x.start, a)) return;
        var c = clock(a.time || a.start), dd = t == null || c == null ? MATCH_MIN : Math.abs(t - c);
        if (dd < bd) { bd = dd; best = i; }
      });
      x.act = best < 0 ? null : free.splice(best, 1)[0];
    });
    free.forEach(function (a) { out.push({ id: null, date: a.date, start: startOf(a.start), strava: null, detail: null, act: a }); });
    return out.sort(newer);
  }

  var RUN = { TYPES: TYPES, MIN_KM: MIN_KM, SAME: SAME, VARIED: VARIED, TAIL_KM: TAIL_KM, KEEP: KEEP, WINDOW_DAYS: WINDOW_DAYS,
    PER_ROUND: PER_ROUND, WAIT_MS: WAIT_MS, PHONE_ROWS: PHONE_ROWS,
    clean: clean, whole: whole, halves: halves, phrase: phrase, rows: rows, view: view, phone: phone,
    store: store, todo: todo, note: note, list: list };
  if (typeof module !== 'undefined' && module.exports) module.exports = RUN;
  if (root) root.RUN = RUN;
})(typeof window !== 'undefined' ? window : null);
