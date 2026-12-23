

(function (root) {
  'use strict';
  function AB() { return (root && root.AB) || require('./logic.js'); }
  var KINDS = ['pagamento', 'consegna', 'candidatura', 'iscrizione', 'conferma', 'documenti', 'prenotazione', 'ritiro', 'restituzione', 'rinnovo', 'altro'];
  var ID = /^[0-9a-f]{12}$/, THREAD = /^[0-9a-f]{10,20}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/, KEY = /^cal:(mail|nota):([0-9a-f]{12}):(\d{8})$/;
  var ME = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
  var NOTES = 100, NOTE_DAYS = 30, AHEAD = 366, PHONE = 140, SOON = 3, NOTICE_AT = '09:00', LATE_HM = '23:00';
  var WD = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
  var SKIP = ['routine', 'pasto', 'allenamento', 'studio'];
  var MONTHS = { gen: 1, feb: 2, mar: 3, apr: 4, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, nov: 11, dic: 12 };

  var STOP = {};
  ('scadenza scadenze scade scadono deadline entro data date mail email posta oggi domani sera ore alle dalle inizio fine prossimo prossima ultimo ultima ultimi avviso promemoria reminder ' +
    'important importante urgente urgent action required azione richiesta notice conferma confermare confermato confermata confirm confirmation pagamento pagare payment consegna consegnare submission submit ' +
    'iscrizione iscrizioni iscriversi registration register candidatura candidature application applications apply prenotazione booking appuntamento documenti documento documents modulo form ritiro rinnovo ' +
    'invito aggiornamento update informazioni information nuovo nuova your please from with this that della delle degli dello dalla dalle nella nelle sulla con per the and ' +
    'esame esami exam appello appelli sessione prova corso corsi course studenti student students università university gentile dear richiesta request ' +
    'fattura fatture bolletta bollette invoice bill bills ordine order numero number pratica abbonamento subscription saldo quota importo amount account servizio servizi service cliente customer ' +
    'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre january february march april june july august september october november december ' +
    'lunedi martedi mercoledi giovedi venerdi sabato domenica monday tuesday wednesday thursday friday saturday sunday').split(' ').forEach(function (w) { STOP[w] = 1; });

  var DUE = /\bultim[oi] giorn[oi]\b|\bentro\b|\bscad(?:e|ono|enza)\b|\btermin[ei]\b|\bchiu(?:de|dono|sura)\b|\bconsegn\w+|\biscri(?:zion|vers)\w*|\bcandidatur\w+|\bregistrazion\w+|\bgiacenza\b|\britir(?:o|are)\b|\brestitu\w+|\brinnov\w+|\bpagare\b|\bconfermare\b|\binviare\b|\bdeadline\b|\bquestionari\w*|\bpassword\b/i;
  var NOT_DUE = /automatic|niente da|nessuna azione|addebit|non (?:serve|devi)|da sol[oa]\b|\brat[ae]\b|\bscont[oi]\b|\bcancellazione gratuita\b|\brecedere\b|\bmanutenzion\w+|\bcall\b|\bzoom\b|\bcena\b|\bpranzo\b|\bdiretta\b|\bincontro\b|\bvol[oi]\b|\bpresentazion\w+|\bappuntament\w+|\bignorabil\w+|\bfacoltativ\w+|\bcommercial\w+/i;

  var HEALTH = new RegExp('\\b(?:refert\\w*|analisi (?:del|sangue|cliniche)|esam[ei] del sangue|prelievo|visita specialist\\w*|ricett[ae]|\\w*terap\\w*|ospedal\\w*|pronto soccorso|\\w*clinic\\w*|medic\\w*|dottor(?!at)\\w*|psic\\w*|' +
    'dentist\\w*|dental\\w*|odontoiatr\\w*|ortodon\\w*|igienista|(?:dermat|cardi|ginec|ur|andr|neur|gastroenter|endocrin|allerg|pneum|reumat|diabet|diet|pod|onc|emat|radi)olog\\w*|oculist\\w*|ortoped\\w*|otorin\\w*|dietist\\w*|' +
    'nutrizionist\\w*|osteopat\\w*|logoped\\w*|pediatr\\w*|chirurg\\w*|ecografi\\w*|radiografi\\w*|risonanza|elettrocardiogramma|check ?-?up|vaccin\\w*|ticket sanitari\\w*|a?u?sl|a?ulss|asst|ats|asp|asm|ast|asur|asufc|asugi|asfo|apss|asuit|sabes|asrem|farmac\\w*|diagnos\\w*)\\b', 'i');

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function str(x, n) { return typeof x === 'string' ? AB().oneLine(x, n) : ''; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function de(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function dm(d) { return +d.slice(8, 10) + '/' + +d.slice(5, 7); }

  function pre(p, d) { return /^(?:8|11)\//.test(dm(d)) ? { il: 'l\'', del: 'dell\'', dal: 'dall\'' }[p] + dm(d) : p + ' ' + dm(d); }
  function long(d) { var L = AB(); return L.GIORNI[L.weekday(d)] + ' ' + dm(d); }
  function d8(d) { return d.replace(/-/g, ''); }
  function un8(s) { return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6); }

  function hex12(s) {
    function f(seed) { var h = seed >>> 0; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); }
    return (f(2166136261) + f(3339675911)).slice(0, 12);
  }
  function words(s) {
    var seen = {};
    return de(s).split(/[^a-z0-9]+/).filter(function (w) { if (w.length < 4 || /^\d+$/.test(w) || STOP[w] || seen[w]) return false; return (seen[w] = true); });
  }
  function alike(a, b) {
    return a.some(function (w) { return b.some(function (x) { return x === w || (w.length >= 5 && x.length >= 5 && (x.indexOf(w) === 0 || w.indexOf(x) === 0)); }); });
  }

  function on(state) { var m = state && isObj(state.settings) ? state.settings.mail : null; return !(isObj(m) && m.on === false); }

  function norm(o, today) {
    var L = AB(), old = L.addDays(today, -NOTE_DAYS);
    var l = arr(o && o.notes).filter(function (n) {
      return isObj(n) && ID.test(n.id || '') && L.isRealYmd(n.d) && L.isRealYmd(n.at) && typeof n.x === 'string' && n.x && (n.v === 'si' || n.v === 'no' ? n.d >= old : n.d >= today);
    }).map(function (n) {
      return { id: n.id, d: n.d, t: HM.test(n.t || '') ? n.t : null, x: str(n.x, 120), at: n.at, c: n.c === true, v: n.v === 'si' || n.v === 'no' ? n.v : null };
    });

    while (l.length > NOTES) { var i = l.findIndex(function (n) { return n.v; }); l.splice(i < 0 ? 0 : i, 1); }
    return l.length ? { notes: l } : null;
  }

  function title(text, kind) {
    var s = str(text, 300).replace(/^\s*(?:(?:re|r|fwd?|i|aw)\s*:\s*|\[[^\]]{1,40}\]\s*)+/i, '').replace(/[\p{S}\p{C}]/gu, function (c) { return '+€$%'.indexOf(c) >= 0 ? c : ''; })
      .replace(/\s+/g, ' ').replace(/^[\s\-–:.!]+|[\s\-–:.!]+$/g, '');
    if (s.length > 6 && s === s.toUpperCase()) s = s.toLowerCase();
    s = s.replace(/\bESAME\b/g, 'esame');
    var k = KINDS.indexOf(kind) >= 0 && kind !== 'altro' ? kind : '';
    if (/^scadenz\w*\b/i.test(s)) s = s.replace(/^scadenz\w*\s*:?\s*/i, '');
    if (k && de(s).indexOf(k.slice(0, 6)) >= 0) k = '';
    return cut('Scadenza' + (k ? ' ' + k : '') + (s ? ': ' + s : ''), 120);
  }
  function cut(s, n) { return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '').replace(/[\s,;:.–-]+$/, '') + '…'; }

  function link(thread, me) {
    if (!THREAD.test(thread || '')) return null;
    return 'https://mail.google.com/mail/' + (ME.test(me || '') ? '?authuser=' + encodeURIComponent(me) : 'u/0/') + '#all/' + thread;
  }

  function items(json, today) {
    var L = AB(), max = L.addDays(today, AHEAD);
    return arr(isObj(json) ? json.items : null).filter(function (m) {
      return isObj(m) && ID.test(m.id || '') && THREAD.test(m.thread || '') && L.isRealYmd(m.due) && m.due >= today && m.due <= max && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(m.at || '');
    }).slice(0, 100).map(function (m) {
      return { id: m.id, thread: m.thread, at: m.at.slice(0, 16), from: str(m.from, 80), addr: str(m.addr, 120), subject: str(m.subject, 200), due: m.due, time: HM.test(m.time || '') ? m.time : null,
        kind: KINDS.indexOf(m.kind) >= 0 ? m.kind : 'altro', check: m.check === true };
    });
  }

  function row(line, day) {
    var L = AB(), s = String(line).replace(/\*\*|__/g, '').trim(), parts = s.split(/\s[—–]\s/), head = parts[0], m, d = null, span = false, rest;
    function near(mo, g) {
      var y = +day.slice(0, 4), l = [y, y + 1, y - 1];
      for (var i = 0; i < 3; i++) { var x = l[i] + '-' + pad(mo) + '-' + pad(g); if (L.isRealYmd(x)) { var n = L.diffDays(day, x); if (n >= -60 && n <= 305) return x; } }
      return null;
    }
    if (parts.length < 2) return null;
    if ((m = /^~?\s*(\d{4})-(\d{2})-(\d{2})/.exec(head))) d = m[0].replace(/^~?\s*/, '');
    else if ((m = /^~?\s*(\d{1,2})([–-]\d{1,2})?\/(\d{1,2})(?:\/(\d{4}))?/.exec(head))) { span = !!m[2]; d = m[4] ? m[4] + '-' + pad(+m[3]) + '-' + pad(+m[1]) : near(+m[3], +m[1]); }
    else if ((m = /^~?\s*(\d{1,2})([–-]\d{1,2})?\s+([a-z]{3})[a-z]*(?:\s+(\d{4}))?/i.exec(head)) && MONTHS[de(m[3])]) { span = !!m[2]; d = m[4] ? m[4] + '-' + pad(MONTHS[de(m[3])]) + '-' + pad(+m[1]) : near(MONTHS[de(m[3])], +m[1]); }
    if (!L.isRealYmd(d)) return null;
    rest = head.slice(m[0].length); var t = /\b(\d{1,2})[:.](\d{2})\b/.exec(rest), hm = t ? pad(+t[1]) + ':' + t[2] : null;
    if (hm === '00:00') { d = L.addDays(d, -1); hm = '23:59'; }
    var x = str(parts[1], 120);
    return x ? { d: d, t: HM.test(hm || '') ? hm : null, x: x, c: span || /^~/.test(head) || /→/.test(rest) } : null;
  }

  function takeNotes(state, b, today) {
    if (!on(state) || !isObj(b)) return 0;
    var L = AB(), cur = isObj(state.mail) ? arr(state.mail.notes) : [], n = 0;
    [[b.yesterday, L.addDays(today, -1)], [b, today]].forEach(function (p) {
      if (!isObj(p[0]) || typeof p[0].text !== 'string') return;
      L.parseBriefing(p[0].text).scadenze.forEach(function (line) {
        if (!DUE.test(line) || NOT_DUE.test(line)) return;
        var r = row(line, p[1]), w = r && words(r.x);
        if (!r || r.d < today || !w.length || cur.some(function (o) { return o.d === r.d && alike(w, words(o.x)); })) return;
        cur.push({ id: hex12(r.d + '|' + w.slice().sort().join(' ')), d: r.d, t: r.t, x: r.x, at: p[1], c: r.c, v: null }); n++;
      });
    });
    if (n) state.mail = norm({ notes: cur }, today);
    return n;
  }

  function proposals(state, ctx, events, today) {
    var L = AB();
    if (!isObj(state) || !isObj(ctx) || !L.isYmd(today) || !on(state) || !isObj(ctx.agenda) || !Array.isArray(ctx.agenda.events)) return [];
    var dec = isObj(state.proposals) ? state.proposals : {}, j = isObj(ctx.mailJson) ? ctx.mailJson : null, me = j && j.me, out = [], shut = [];
    var saved = {};
    Object.keys(dec).forEach(function (k) { var m = KEY.exec(k); if (m && m[1] === 'mail') (saved[m[2]] = saved[m[2]] || []).push({ d: un8(m[3]), v: dec[k] }); });
    var its = items(j, today).sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
    var known = arr(events).filter(function (e) { return SKIP.indexOf(e.kind) < 0; });
    var vault = typeof ctx.deadlinesMd === 'string' ? L.parseDeadlineNote(ctx.deadlinesMd, today) : [], memos = arr(state.memos);
    function inCal(d, w) {
      return known.some(function (e) { return e.date <= d && (e.endDate || e.date) >= d && alike(w, words(e.title)); }) ||
        vault.some(function (v) { return v.date <= d && (v.to || v.date) >= d && alike(w, words(v.text)); }) ||
        memos.some(function (m) { return isObj(m) && m.date === d && alike(w, words(m.text)); });
    }
    function twin(d, w) { return shut.some(function (x) { return x.d === d && alike(w, x.w); }); }
    function push(o) {
      var late = !!o.time && o.time >= LATE_HM, timed = !!o.time && !late, wd = WD[L.weekday(o.d)];
      var when = long(o.d) + (o.time ? ' alle ' + o.time : ''), moved = o.was ? 'Spostata ' + pre('dal', o.was) + '. ' : '';
      var ask = moved + (o.check ? 'Data da controllare. ' : '') + 'La metto in calendario? ', safe = HEALTH.test(o.title) ? 'Scadenza di salute' : L.maskMoney(o.title);
      var end = null; if (timed) { var m = +o.time.slice(0, 2) * 60 + +o.time.slice(3) + 60; end = o.d + 'T' + pad(Math.floor(Math.min(m, 1439) / 60)) + ':' + pad(Math.min(m, 1439) % 60); }
      out.push({ key: o.key, title: o.title, start: o.d + (timed ? 'T' + o.time : ''), end: end, allDay: !timed, date: o.d, time: o.time || null, when: when,
        pill: wd + ' ' + dm(o.d) + (o.time ? ' ' + o.time : ''), desc: o.desc.replace(/[<>]/g, ''), text: ask + cut(safe, PHONE - ask.length - 3 - when.length) + ' · ' + when,
        info: o.info, link: o.link, check: o.check, was: o.was, src: o.src, at: o.at });
    }
    its.forEach(function (m) {
      var w = words(m.subject), s = saved[m.id] || [], yes = s.filter(function (x) { return x.v === 'si'; }), last = yes[yes.length - 1];
      var no = s.some(function (x) { return x.v === 'no'; }), done = yes.some(function (x) { return x.d === m.due; });
      if (no || done) { shut.push({ d: m.due, w: w }); return; }
      if (!last && inCal(m.due, w)) return;
      if (twin(m.due, w) || out.some(function (p) { return p.date === m.due && alike(w, p.w || []); })) return;
      var t = title(m.subject, m.kind), who = m.from || m.addr || 'mittente senza nome', url = link(m.thread, me), day = m.at.slice(0, 10);
      push({ key: 'cal:mail:' + m.id + ':' + d8(m.due), title: t, d: m.due, time: m.time, check: m.check, was: last ? last.d : null, src: 'gmail', at: m.at, link: url,
        info: who + (m.addr && m.addr !== who ? ' (' + m.addr + ')' : '') + ', ' + dm(day),
        desc: 'Dalla mail di ' + who + ' ' + pre('del', day) + ': «' + m.subject + '».\n' + (url ? url + '\n' : '') + (last ? 'Prima era ' + pre('il', last.d) + ': la vecchia va tolta a mano.\n' : '') + 'Messa da 27 OS dopo il tuo Sì.' });
      out[out.length - 1].w = w;
    });
    var days = {}; its.forEach(function (m) { days[m.due] = true; });
    arr(isObj(state.mail) ? state.mail.notes : null).forEach(function (n) {
      if (n.v || n.d < today) return;
      var w = words(n.x);
      if (days[n.d]) return;
      if (inCal(n.d, w) || twin(n.d, w) || its.some(function (m) { return m.due === n.d && alike(w, words(m.subject)); })) return;
      push({ key: 'cal:nota:' + n.id + ':' + d8(n.d), title: title(n.x, 'altro'), d: n.d, time: n.t, check: n.c, was: null, src: 'nota', at: n.at + 'T08:00', link: null, info: 'Riassunto della posta ' + pre('del', n.at),
        desc: 'Dalla nota della posta ' + pre('del', n.at) + ': «' + n.x + '».\nMessa da 27 OS dopo il tuo Sì.' });
    });
    out.forEach(function (p) { delete p.w; });
    return out.sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
  }

  function decided(state, key, yes, nowMs) {
    var m = KEY.exec(key || ''); if (!m) return false;
    if (m[1] === 'nota') arr(isObj(state.mail) ? state.mail.notes : null).forEach(function (n) { if (n.id === m[2]) n.v = yes ? 'si' : 'no'; });
    var B = root && root.BRAIN, now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (B && B.log) B.log(state, { t: yes ? 'si' : 'no', k: 'posta|' + m[2], d: AB().ymd(new Date(now)), at: now });
    return true;
  }

  function taken(state, list, line, day) {
    var r = on(state) ? row(line, day) : null, w = r && words(r.x);
    if (!r || !w.length) return false;
    return arr(list).some(function (p) { return p.date === r.d && alike(w, words(p.title)); }) ||
      arr(isObj(state.mail) ? state.mail.notes : null).some(function (n) { return n.v && n.d === r.d && alike(w, words(n.x)); });
  }

  function prune(props, today) {
    var L = AB(), old = d8(L.addDays(today, -60));
    Object.keys(props).forEach(function (k) { var m = KEY.exec(k); if (m && m[3] < old) delete props[k]; });
    return props;
  }

  function notice(list, today) {
    var L = AB();
    if (today < L.OS_START) return null;
    var l = arr(list).filter(function (p) {
      var a = p.at.slice(0, 10), from = p.at.slice(11, 16) < NOTICE_AT ? a : L.addDays(a, 1), day = L.addDays(p.date, -SOON);
      if (from > day) day = from;
      return (day > p.date ? p.date : day) === today;
    });
    if (!l.length) return null;
    var end = l[l.length - 1].date, w = end === today ? 'oggi' : end === L.addDays(today, 1) ? 'domani' : long(end);
    return 'Dalla posta: ' + (l.length === 1 ? 'una scadenza ' : l.length + ' scadenze entro ') + w + ', rispondi Sì o No nell\'app';
  }

  function source(j, nowMs, at) {
    var T = { auth: 'Gmail da ricollegare', api: 'Gmail: API non abilitata nel progetto Google', account: 'Gmail: account diverso da quello del calendario', rete: 'Gmail: senza rete', limite: 'Gmail: troppe richieste, riprovo' };
    if (!isObj(j)) return { state: 'stale', at: null, text: 'Gmail: primo controllo in arrivo' };
    var up = typeof j.updated === 'string' ? Date.parse(j.updated) : NaN, ms = isFinite(up) ? up : null;
    if (j.ok === false && (j.error !== 'rete' || ms == null || nowMs - ms > 2 * 3600e3)) return { state: 'err', at: ms, text: T[j.error] || 'Gmail: errore' };
    if (ms == null) return { state: 'stale', at: null, text: 'Gmail: primo controllo in arrivo' };
    if (nowMs - ms > 2 * 3600e3) return { state: 'stale', at: ms, text: 'Gmail ferma dalle ' + at(ms) };
    return { state: 'ok', at: ms, text: 'Gmail letta alle ' + at(ms) + (j.model === 'assente' ? ', solo regole' : '') };
  }

  function health(t) { return HEALTH.test(String(t || '')); }
  var MAIL = { on: on, health: health, norm: norm, title: title, link: link, items: items, row: row, words: words, alike: alike, takeNotes: takeNotes,
    proposals: proposals, decided: decided, taken: taken, prune: prune, notice: notice, source: source };
  if (typeof module !== 'undefined' && module.exports) module.exports = MAIL;
  if (root) root.MAIL = MAIL;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);
