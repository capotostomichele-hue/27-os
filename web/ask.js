

(function (root) {
  'use strict';
  var ONLY = ['peso', 'vita', 'stress'];
  var DAY = 86400e3, PHONE_DAYS = 62, PHONE_APPS = 6, NEAR = 7;
  var GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  var WD = ['domenica', 'lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato'];
  var MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  var NUM = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, quattordici: 14, quindici: 15, venti: 20, trenta: 30, sessanta: 60, novanta: 90 };

  var M = {
    studio: { n: 'ore di studio', u: 'h', sum: 1, def: 'tot' },
    sonno: { n: 'punteggio del sonno', u: '', def: 'media', night: 1 },
    dormito: { n: 'ore dormite', u: 'h', def: 'media', night: 1 },
    letto: { n: 'ora a letto', u: 'ora', def: 'media', night: 1 },
    sveglia: { n: 'ora della sveglia', u: 'ora', def: 'media', night: 1 },
    hrv: { n: 'HRV', u: 'ms', def: 'media' },
    battito: { n: 'battito a riposo', u: 'bpm', def: 'media' },
    passi: { n: 'passi', u: 'passi', sum: 1, day: 1, def: 'tot' },
    vo2: { n: 'VO₂ max', u: '', def: 'ultimo' },
    stress: { n: 'stress', u: '', def: 'media' },
    peso: { n: 'peso', u: 'kg', def: 'ultimo' },
    vita: { n: 'girovita', u: 'cm', def: 'ultimo' },
    umore: { n: 'umore', u: 'su 5', def: 'media' },
    kcal: { n: 'kcal', u: 'kcal', def: 'media' },
    proteine: { n: 'proteine', u: 'g', def: 'media' },
    acqua: { n: 'acqua', u: 'l', def: 'media' },
    palestra: { n: 'sedute in palestra', u: 'sedute', sum: 1, def: 'tot' },
    carico: { n: 'carico', u: 'kg', def: 'max' },
    corsa: { n: 'corsa', u: 'km', sum: 1, def: 'tot' },
    schermo: { n: 'tempo di schermo', u: 'h', sum: 1, day: 1, def: 'tot' },
    abitudine: { n: 'giorni fatti', u: 'giorni', sum: 1, def: 'tot' },
    esame: { n: 'esame', def: 'prossimo' },
    evento: { n: 'calendario', def: 'prossimo' }
  };
  var OPS = { tot: 'totale', media: 'media', max: 'massimo', min: 'minimo', ultimo: 'ultima volta', conf: 'confronto', prossimo: 'prossimo', elenco: 'elenco' };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function utc(s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); }
  function ymd(t) { var d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function add(s, n) { return ymd(utc(s) + n * DAY); }
  function diff(a, b) { return Math.round((utc(b) - utc(a)) / DAY); }
  function wday(s) { return new Date(utc(s)).getUTCDay(); }
  function monday(s) { return add(s, -((wday(s) + 6) % 7)); }
  function real(y, m, d) { var s = y + '-' + pad(m) + '-' + pad(d); return m >= 1 && m <= 12 && d >= 1 && ymd(utc(s)) === s ? s : null; }
  function monthEnd(y, m) { return ymd(Date.UTC(y, m, 0)); }
  function dm(s) { return +s.slice(8, 10) + '/' + +s.slice(5, 7); }
  function dmy(s, today) { return dm(s) + (Math.abs(diff(s, today)) > 300 ? '/' + s.slice(0, 4) : ''); }
  function dal(s, today) { return (/^(?:8|11)\//.test(dm(s)) ? 'dall\'' : 'dal ') + dmy(s, today); }
  function al(s, today) { return (/^(?:8|11)\//.test(dm(s)) ? 'all\'' : 'al ') + dmy(s, today); }
  function longDay(s, today) { return GIORNI[wday(s)] + ' ' + dmy(s, today); }
  function flat(s) {
    return ' ' + String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\/]+/g, ' ').trim() + ' ';
  }

  function said(q, words) {
    var o = {};
    String(q).replace(/[?!.,;:«»"()]/g, ' ').split(/[\s'’]+/).forEach(function (x) { var k = flat(x).trim(); if (k && !o[k]) o[k] = x; });
    return words.map(function (w) { return o[w] || w; }).join(' ');
  }
  function toks(s) { var t = flat(s).trim(); return t ? t.split(' ') : []; }
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  function near(a, b) {
    if (a === b) return true;
    if (a.length >= 4 && b.indexOf(a) === 0) return true;
    if (a.length < 7 || b.length < 7 || Math.abs(a.length - b.length) > 1 || a.slice(0, 3) !== b.slice(0, 3)) return false;
    var i = 0, x = a.length - 1, y = b.length - 1;
    while (i < a.length && a[i] === b[i]) i++;
    while (x >= i && y >= i && a[x] === b[y]) { x--; y--; }
    return x - i <= 0 && y - i <= 0 || (x - i === 1 && y - i === 1 && a[i] === b[i + 1] && a[i + 1] === b[i]);
  }

  function per(k, from, to, label) { return { k: k, from: from, to: to, label: label }; }
  function week(d, n) { var m = add(monday(d), 7 * n); return [m, add(m, 6)]; }
  function month(d, n) { var t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + n, 1)), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1; return [real(y, m, 1), monthEnd(y, m)]; }

  function periods(c, today, future) {
    var out = [], y = +today.slice(0, 4), w = week(today, 0), mo = month(today, 0);
    function take(re, fn) {
      var m, g = 0;
      while ((m = re.exec(c.t)) && g++ < 4) {
        var p = fn(m);
        if (!p) break;
        p.i = m.index; out.push(p);
        c.t = c.t.slice(0, m.index) + ' ' + '~'.repeat(Math.max(1, m[0].length - 2)) + ' ' + c.t.slice(m.index + m[0].length);
      }
    }
    var IN = '(?: d?a?l?(?:l[ao]?)?| nel(?:l[ao]?)?| in| di| d| del(?:l[ao]?)?| al| a| questa| la| il| l| per)*';
    var D = '(\\d{1,2}) ?(?:\\/ ?(\\d{1,2})(?: ?\\/ ?(\\d{4}))?|(' + MESI.join('|') + ')(?: (\\d{4}))?)';
    function day(m, i) {
      var mm = m[i + 1] ? +m[i + 1] : MESI.indexOf(m[i + 3]) + 1, yy = m[i + 2] || m[i + 4], d;
      if (yy) return real(+yy, mm, +m[i]);
      d = real(y, mm, +m[i]);
      if (d && !future && d > today) return real(y - 1, mm, +m[i]);
      if (d && future && d < today) return real(y + 1, mm, +m[i]);
      return d;
    }
    take(new RegExp(' (?:dal|tra il|fra il) ' + D + ' (?:al|e il|fino al) ' + D + ' '), function (m) {
      var a = day(m, 1), b = day(m, 6);
      return a && b && a <= b ? per('dal:' + a, a, b, dal(a, today) + ' ' + al(b, today)) : null;
    });
    take(new RegExp(' (?:a partire )?(?:dal|da) ' + D + ' '), function (m) { var a = day(m, 1); return a ? per('dal:' + a, a, today, dal(a, today)) : null; });
    var MM = '(' + MESI.join('|') + ')(?: (\\d{4}))?';
    function mon(name, yy) { var k = MESI.indexOf(name) + 1; return real(yy ? +yy : real(y, k, 1) > today ? y - 1 : y, k, 1); }
    take(new RegExp(' (?:da|tra|fra) ' + MM + ' (?:a|ad|e|fino a|fino ad) ' + MM + ' '), function (m) {
      var a = mon(m[1], m[2]), b = mon(m[3], m[4]); if (m[0].indexOf(' e ') > 0 && / (?:confronto|differenza|confronta) /.test(' ' + c.t)) return null;
      return a < b ? per('dal:' + a, a, monthEnd(+b.slice(0, 4), +b.slice(5, 7)), 'da ' + m[1] + ' a ' + m[3]) : null;
    });
    take(new RegExp(' (?:a partire )?(?:da|dal mese di) ' + MM + '(?: (?:a|ad|fino a|fino ad) oggi| in poi)? '), function (m) { var a = mon(m[1], m[2]); return per('dal:' + a, a, today, 'da ' + m[1] + (a.slice(0, 4) !== today.slice(0, 4) ? ' ' + a.slice(0, 4) : '')); });
    take(/ (?:dal|a partire dal) (20\d\d)(?: (?:a|ad|fino a|fino ad) oggi| in poi)? /, function (m) { return +m[1] < 2015 || m[1] > today.slice(0, 4) ? null : per('dal:' + m[1] + '-01-01', m[1] + '-01-01', today, 'dal ' + m[1]); });
    take(new RegExp('(?: (?:' + WD.join('|') + '))?(?: il| del| di| al| a)? ' + D + ' '), function (m) { var a = day(m, 1); return a ? per('g:' + a, a, a, longDay(a, today)) : null; });
    take(/ (?:a |ad |da |dall |di )?(inizio|fine|meta) (gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)(?: (\d{4}))? /, function (m) {
      var mm = MESI.indexOf(m[2]) + 1, yy = m[3] ? +m[3] : real(y, mm, 1) > today ? y - 1 : y;
      var d = m[1] === 'inizio' ? real(yy, mm, 1) : m[1] === 'fine' ? monthEnd(yy, mm) : real(yy, mm, 15);
      if (/ (da|dall) /.test(m[0])) return per('dal:' + d, d, today, dal(d, today));
      var p = per('g:' + d, d, d, 'verso ' + dal(d, today).replace('dal ', 'il ').replace('dall', 'l')); p.near = true; return p;
    });
    take(/ (?:dall |da )inizio (settimana|mese|anno) /, function (m) {
      return m[1] === 'settimana' ? per('sett', w[0], today, 'questa settimana') : m[1] === 'mese' ? per('mese', mo[0], today, 'questo mese') : per('anno', y + '-01-01', today, 'quest\'anno');
    });
    take(/ (?:stanotte|questa notte|(?:la |nella )?notte scorsa|(?:la |nella )?scorsa notte|l ultima notte|ieri notte) /, function () { return per('stanotte', add(today, -1), add(today, -1), 'stanotte'); });
    take(/ (?:l altro ieri|altro ?ieri|avantieri) /, function () { return per('g:' + add(today, -2), add(today, -2), add(today, -2), longDay(add(today, -2), today)); });
    take(/ (?:di |a )?ieri(?: mattina)? /, function () { return per('ieri', add(today, -1), add(today, -1), 'ieri'); });
    take(/ (?:di )?(oggi|stamattina|stamani|stasera|questa mattina|questa sera) /, function (m) { var p = per('oggi', today, today, 'oggi'); if (m[1] !== 'oggi') p.part = m[1]; return p; });
    take(/ (?:di )?dopodomani /, function () { var d = add(today, 2); return per('g:' + d, d, d, longDay(d, today)); });
    take(/ (?:di )?domani /, function () { return per('domani', add(today, 1), add(today, 1), 'domani'); });
    take(new RegExp(IN + ' (?:settimana scorsa|scorsa settimana|settimana passata|(?:al|del|quel)?la scorsa(?= [~?]| $)) '), function () { var x = week(today, -1); return per('sett-1', x[0], x[1], 'la settimana scorsa'); });
    take(new RegExp(IN + ' (?:prossima settimana|settimana prossima) '), function () { var x = week(today, 1); return per('sett+1', x[0], x[1], 'la settimana prossima'); });
    take(new RegExp(IN + ' (?:mese scorso|scorso mese|mese passato|(?:al|del|quel)?lo scorso(?= [~?]| $)) '), function () { var x = month(today, -1); return per('mese-1', x[0], x[1], 'il mese scorso'); });
    take(new RegExp(IN + ' (?:anno scorso|scorso anno|anno passato) '), function () { return per('anno-1', (y - 1) + '-01-01', (y - 1) + '-12-31', 'nel ' + (y - 1)); });
    take(/ (?:ultimamente|di recente|recentemente|in questi giorni|in quest ultimo periodo|in questo periodo) /, function () { return per('ult:14', add(today, -13), today, 'negli ultimi 14 giorni'); });
    take(/(?: negli| nelle| gli| le| degli| delle)? (?:ultimi|ultime|scorsi|scorse|passati|passate)(?: (\d{1,3}|[a-z]+))? (giorni|notti|settimane|mesi|anni) /, function (m) {
      var n = m[1] == null ? null : /^\d/.test(m[1]) ? +m[1] : NUM[m[1]];
      if (m[1] != null && !n) return null;
      var u = { giorni: 1, notti: 1, settimane: 7, mesi: 30, anni: 365 }[m[2]], d = n == null ? (u === 1 ? 7 : 4 * u) : n * u;
      return per('ult:' + d, add(today, 1 - d), today, m[2] === 'giorni' || m[2] === 'notti' ? 'negli ultimi ' + d + ' giorni' : 'negli ultimi ' + (n || 4) + ' ' + m[2].replace('settimane', 'settimane'));
    });
    take(/(?: nell| dell| l| in| di| d| nel)*(?: ultimo| ultima| un| una) (settimana|mese|anno) /, function (m) {
      var d = { settimana: 7, mese: 30, anno: 365 }[m[1]];
      return per('ult:' + d, add(today, 1 - d), today, 'negli ultimi ' + d + ' giorni');
    });
    take(new RegExp(IN + ' (?:questa settimana|settimana in corso|settimana corrente|settimana(?= [~?]| $)|questa(?= e | o )) '), function () { return per('sett', w[0], today, 'questa settimana'); });
    take(new RegExp(IN + ' (?:questo mese|mese in corso|mese corrente|del mese) '), function () { return per('mese', mo[0], today, 'questo mese'); });
    take(new RegExp(IN + ' (?:quest anno|questo anno|anno in corso|dell anno) '), function () { return per('anno', y + '-01-01', today, 'quest\'anno'); });
    take(new RegExp('(?: nel mese di| nel| a| ad| di| in| tra| fra| e| da)? (' + MESI.join('|') + ')(?: (\\d{4})| (scorso))? '), function (m) {
      var mm = MESI.indexOf(m[1]) + 1, yy = m[2] ? +m[2] : future ? (monthEnd(y, mm) < today ? y + 1 : y) : real(y, mm, 1) > today ? y - 1 : y;
      return per('m:' + yy + '-' + pad(mm), real(yy, mm, 1), monthEnd(yy, mm), (/^[ao]/.test(m[1]) ? 'ad ' : 'a ') + m[1] + (yy !== y ? ' ' + yy : ''));
    });
    take(/(?: nel| del| nell anno| anno| dal)? (20\d\d) /, function (m) { return +m[1] < 2015 || +m[1] > y + 1 ? null : per('a:' + m[1], m[1] + '-01-01', m[1] + '-12-31', 'nel ' + m[1]); });
    take(/(?: nel| nello| questo| lo| il| lo scorso| del)? (?:scorso )?(?:weekend|week end|fine settimana)(?: scorso)? /, function () {
      var s = add(today, -((wday(today) + 1) % 7)); return per('weekend', s, add(s, 1), 'nel weekend del ' + dm(s));
    });
    take(new RegExp('(?: lo scorso| la scorsa| di| il| la| del| della| questo| questa)? (' + WD.join('|') + ')(?: scors[oa])? '), function (m) {
      var k = WD.indexOf(m[1]), d = future ? add(today, (k - wday(today) + 7) % 7 || 7) : add(today, -((wday(today) - k + 7) % 7 || 7));
      return per('g:' + d, d, d, longDay(d, today));
    });
    take(/ (?:da quando (?:uso|ho|c e|esiste|tengo) (?:l )?(?:app|27 os|dati)|da sempre|di sempre|in assoluto|in tutto|finora|dall inizio|fino a oggi|sempre|mai) /, function () { return per('sempre', null, today, 'da sempre'); });
    c.t = c.t.replace(/~+/g, ' ').replace(/ +/g, ' ');
    return out.sort(function (a, b) { return a.i - b.i; });
  }

  var STOP = toks('il lo la i gli le l un uno una d di del dello della dell dei degli delle da dal dallo dalla dall dai a ad al allo alla all ai agli alle in nel nello nella nell nei negli nelle ' +
    'con su sul sullo sulla sui sugli sulle per tra fra e ed o oppure che cosa cos quale quali qual quanto quanta quanti quante quando come com cui era erano ero sono sei sta sto stai stata stato stati state ho hai ha avevo avuto ' +
    'mi ti si ci me te mio mia miei mie tuo tua questo questa quel quella quello fatto fatta fatti fatte fare faccio facevo fai fa stando andato andati andata vado va vanno andare andando ' +
    'ore ora minuti tempo giorni giorno notte notti volte volta numero quantita valore totale totali complessivo complessiva complessivi complessive conteggio ne circa ogni segnato segnate segnati registrato registrate dimmi mostrami fammi vedere dirmi sapere app 27 os ' +
    'passato passo speso messo dedicato dedicate accumulato avere litri assunte assunto assunta assunti attuale attualmente adesso corporeo livello consumato consumata consumati consumate mangiate mangiato mangio bevuta bevuto bevo corso corsi percorso percorsi preso corpo');
  var STOPS = {}; STOP.forEach(function (w) { STOPS[w] = 1; });

  var WORDS = [
    ['esame', / (?:quanto manca|quanti giorni mancano|(?:tra|fra) quant[oi](?: giorni| tempo)?|quando (?:ho|e|c e|sara)(?: l| il| lo)?) (?=.*(?:esam|SUBJ))/, 'SUBJ'],
    ['esame', / (?:esam[ei]|appell[oi]|parzial[ei]|oral[ei]|scritt[oi]) /],
    ['letto', / (?:(?:andat[oa]|vado|andavo|andare|sono) (?:a letto|a dormire)|a letto|coricat[oa]|mi corico|addormentat[oa]|mi addormento) /],
    ['sveglia', / (?:svegliat[oa]|sveglio|svegliavo|svegliarmi|sveglia|alzat[oa] dal letto|mi alzo) /],
    ['sonno', / (?:punteggio|qualita)(?: del| di)? sonno | sonno (?=(?:[a-z0-9~]+ )*(?:punteggio|qualita) )/],
    ['dormito', / (?:ore|minuti) di sonno | durata del sonno | ronfat[oa] | dormicchiat[oa] /],
    ['peso', / (?:pesata|bilancia|pesavo|pesat[oa]|pesare) /],
    ['hrv', / (?:hrv|variabilita(?: cardiaca)?) /],
    ['battito', / (?:battit[oi](?: del cuore)?|frequenza cardiaca|bpm|pulsazioni|fc)(?: a riposo)? /],
    ['passi', / (?:passi|camminat[oa]|cammino|camminavo|a piedi) /],
    ['vo2', / vo2 ?(?:max)? /],
    ['stress', / (?:stress|stressat[oa]) /],
    ['vita', / (?:girovita|giro vita) /],
    ['umore', / (?:umore|mood|mi sentivo|mi sono sentit[oa]) /],
    ['kcal', / (?:kcal|calorie|caloria) /],
    ['proteine', / protein[ae] /],
    ['acqua', / (?:acqua(?: bevuta)?|litri d acqua|idratat[oa]) /],
    ['studio', / (?:sui libri|studi(?:o|are|at[oaei]|avo|ando)|ore di studio) /],
    ['corsa', / (?:cors[ae]|corso|corro|correre|correvo|running|(?:km|chilometri)(?: di corsa| cors[ie])?) /],
    ['schermo', / (?:tempo di schermo|tempo di utilizzo|schermo|telefono|cellulare|iphone|smartphone|mac|computer) /],
    ['palestra', / (?:palestra|gym|allenat[oa]|alleno|allenarmi|allenament[oi]|sedut[ae]|workout) /]
  ];

  var PLANS = [['push', /^push\d?$/, / push /], ['pull', /^pull\d?$/, / pull /], ['legs', /^legs\d?$/, / (?:legs|gambe|leg day) /], ['libera', /^libera$/, / liber[ae] /]];
  var HAB = { lettura: 'letto leggo leggere libro libri pagine lettura', mobilita: 'mobilita stretching', integratori: 'integratori vitamina vitamine omega', lingua: 'lingua lingue inglese francese spagnolo tedesco', diario: 'diario' };

  var MUTA = /^(?:dat[oi]$|bruciat|impiegat|pers|saltat|mancat|dimenticat|evitat|risparmiat|recuperat|programmat|promess|superat|battut|raggiunt|iniziat|cominciat|finit|spes|pagat|cost|cambiat|sbagliat|rimandat|aggiunt|tolt|ridott|mangiat|inserit|senza|non$|mai$|euro|soldi)/;

  var DOW = 'di solito in quel giorno';
  var CONSIGLIO = / (perche|come mai|come posso|come faccio|come capire|cosa posso|che posso|dovrei|dovrebbe|devo preoccuparmi|cosa devo|consigli|consigliami|suggerisci|suggerimenti|strategia|conviene|e meglio|meglio se|serve|servono|migliore per|miglior momento|giusto|normale) /;

  var APP_AMBIG = toks('note foto fotocamera mail musica mappe calendario messaggi impostazioni anteprima casa x orologio meteo libri file negozio salute borsa');
  var MUSCOLI = toks('petto bicipiti tricipiti spalle schiena dorsali addome quadricipiti femorali glutei polpacci');

  function match(list, words, strict) {
    var best = null, rare = {};
    if (strict) list.forEach(function (n) { toks(n).forEach(function (t) { rare[t] = (rare[t] || 0) + 1; }); });
    list.forEach(function (n) {
      var nt = toks(n).filter(function (t) { return !has(STOPS, t) && MUSCOLI.indexOf(t) < 0; }), hit = [], first = false;
      words.forEach(function (w) { if (w.length < 2) return; nt.forEach(function (t, i) { if (hit.indexOf(w) < 0 && near(w, t)) { hit.push(w); if (i === 0) first = true; } }); });
      if (!hit.length || (strict && !first && !nt.some(function (t) { return rare[t] <= 3 && words.some(function (w) { return near(w, t); }); }))) return;
      var r = { n: n, hit: hit, first: first, rest: nt.length - hit.length };
      if (!best || r.hit.length > best.hit.length || (r.hit.length === best.hit.length && (r.first > best.first || (r.first === best.first && r.rest < best.rest)))) best = r;
    });
    return best;
  }
  function drop(words, hit) { return words.filter(function (w) { return hit.indexOf(w) < 0; }); }

  function parse(q, P, hint) {
    var today = P.today, c = { t: flat(q).replace(/ (?:per favore|grazie|secondo te) /g, ' ') }, N = P.names || {}, r = { m: null, op: null, p: null, s: '', when: false, rest: [] };
    if (/ spes[oaie] /.test(c.t) && !/ (?:ore|tempo|minuti) /.test(c.t)) r.rest.push('speso');
    var past = / (?:ho|hai|sono|e|mi sono|era|ero) (?:[a-z]+ ){0,3}?(?:(?!(?:sabato|visita|visite|partita|partite|uscita|uscite|serata|serate|giornata|giornate|mattinata|gita|gite|data|date|rata|rate) )[a-z]{2,}(?:at|ut|it)[oaie]|fatt[oaie]|cors[oaie]|lett[oaie]|vist[oaie]|pres[oaie]|pers[oaie]|spes[oaie]|mess[oaie]|scritt[oaie]|apert[oaie]|chius[oaie]) /.test(c.t) ||
      / (?:facevo|pesavo|studiavo|dormivo|andavo|correvo|ultima volta|ultim[oa]|da quanto non|record|scors[oa]|ieri) /.test(c.t);
    var future = !past && (/ (?:domani|dopodomani|prossim[oaie]|devo|dovro|dovrei|in programma|previst[oaie]|manca|mancano) /.test(c.t) || / (?:tra|fra) quant[oi] /.test(c.t) || / (?:quando|a che ora|che|cosa) (?:ho|e|c e|vado|parto|torno|vedo|inizia|comincia|finisce) /.test(c.t));
    if (/ (?:in programma|previst[oaie]|devo|dovrei) /.test(c.t) && !/ (?:ieri|scors[oa]) /.test(c.t)) future = true;
    if (/ esam[ei] /.test(c.t) && !past) future = true;
    r.when = / (?:quando|da quanto|che giorno|quale giorno|giorno in cui|notte in cui|ultima volta|quale notte|che notte|(?:giorno|notte) (?:con|di)(?: il| la)?(?= (?:piu|meno|maggior|minor))) /.test(c.t);
    var hour = / (?:a )?che ora /.test(c.t), list = / (?:che|cosa|cos) (?:ho|devo fare|c e|ce|faccio)(?: da fare)? (?:oggi|domani|dopodomani|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|questa settimana|stasera|il |in ) ?/.test(c.t);
    if (!list && CONSIGLIO.test(c.t)) r.rest.push(CONSIGLIO.exec(c.t)[1]);

    if (!/ scors/.test(c.t)) c.t = c.t.replace(/ (?:in media |mediamente |di solito )?(?:a|alla|per|ogni) settimana /, function () { r.per = 7; return ' '; }).replace(/ (?:in media |mediamente |di solito )?(?:al|per|ogni) mese /, function () { r.per = 30.4; return ' '; });
    var habitual = new RegExp(' (?:ogni|di|i|le|tutti i|tutte le) (?:' + WD.join('|') + '|domeniche|sabati) | (?:nei|tutti i|ogni|i|di) (?:weekend|week end|fine settimana) ').test(c.t) ||
      (/ (?:di solito|solitamente|normalmente|in genere|in media|medi[oa]) /.test(c.t) && new RegExp(' (?:' + WD.join('|') + ') ').test(c.t) && !/ scors/.test(c.t));
    if (!habitual && !future && / (?:dormo|cammino|corro|mangio|bevo|uso|sveglio|alleno) /.test(c.t) && new RegExp(' (?:' + WD.join('|') + '|weekend|week end|fine settimana) ').test(c.t)) habitual = true;
    if (habitual) r.rest.push(DOW);
    var ps = periods(c, today, future), t = c.t;
    function cut(re) { var m = re.exec(t); if (!m) return null; t = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/ +/g, ' '); return m; }

    var op = r.per ? 'media' : null, better = null;
    if (future) cut(/ (?:devo|dovro|dovrei) /), cut(/ (?:in programma|previst[oaie]|pianificat[oaie]) /), cut(/ (?:il |la |i |le )?prossim[oaie] /);
    if (cut(/ (?:rispetto(?: a| al| alla)?|confronto(?: tra| fra)?|confronta|paragona|differenza(?: tra| fra)?|contro) /)) op = 'conf';
    if (cut(/ (?:sto|sono|stanno|sta) (?:migliorando|migliorato|migliorata|peggiorando|peggiorato|peggiorata|progredendo|salendo|scendendo|aumentando|calando|crescendo|diminuendo) /) || cut(/ (?:come sta andando|come stanno andando|come va|come vanno|andamento(?: del| della| dello| di)?) /)) op = 'conf';
    if (cut(/ (?:e |sono |si e |ha )?(?:sces[oaie]|salit[oaie]|aumentat[oaie]|diminuit[oaie]|cresciut[oaie]|calat[oaie]|peggiorat[oaie]|migliorat[oaie]|variat[oaie]|cambiat[oaie]|variazione|cambiamento) /)) op = 'conf';
    if (/ (?:da quanto|quanto tempo e che) (?:tempo )?non /.test(t)) { cut(/ (?:da quanto|quanto tempo e che) (?:tempo )?non /); op = 'ultimo'; r.when = true; }
    if (!op && cut(/ (?:(?:l |la |per l )?ultima volta(?: che)?|(?:l )?ultim[oa]|piu recente) /)) op = 'ultimo';
    if (!op && cut(/ (?:in media|media(?: del| della| dei| delle| di)?|medi[oae]|mediamente|di solito|solitamente|normalmente|in genere|(?:al|per) giorno|a notte|per notte|a settimana) /)) { op = 'media'; cut(/ (?:in media|media|medi[oae]|di solito|al giorno|a notte) /); }
    if (!op && cut(/ (?:in totale|totale|totali|in tutto) /)) op = 'tot';
    if (!op && cut(/ (?:record(?: personal[ei])?|massim[oaie](?: di| del)?|max|massimale|pr|miglior[ei]?|di piu|piu (?:lung[oa]|alt[oa]|tanto|pesante|veloce|bell[oa])|al massimo) /)) op = 'max';
    if (!op && cut(/ (?:minim[oa]|peggior[ei]?|di meno|piu (?:cort[oa]|bass[oa]|brutt[oa])) /)) op = 'min';
    var cmp = cut(/ (?:piu|meno|meglio|peggio)(?: di| del| della| che)? /);
    if (cmp) better = / (?:meglio|peggio)/.test(cmp[0]);
    if (cmp && !op && r.when && / (?:piu|meno) $/.test(cmp[0])) op = / piu/.test(cmp[0]) ? 'max' : 'min';
    if (!op && better && r.when && !/ d/.test(cmp[0])) op = / meglio/.test(cmp[0]) ? 'max' : 'min';
    if (cut(/ (?:dimagrit[oa]|ingrassat[oa]|dimagrendo|ingrassando) /)) { op = 'conf'; r.m = 'peso'; }
    if (cut(/ (?:perso|messo su|preso|guadagnato) /) && / (?:peso|kg|chili) /.test(t)) { op = 'conf'; r.m = 'peso'; cut(/ (?:peso|kg|chili) /); }
    var cont = / quant[ei] (?:volte|giorni|sedute|sessioni|allenamenti|uscite|corse) /.test(t);
    cut(/ (?:quant[ei] )?(?:sessioni|uscite)(?: di)? /);

    t = t.replace(/ insta /g, ' instagram ').replace(/ (?:yt|tube) /g, ' youtube ').replace(/ (?:wa|whats|wapp) /g, ' whatsapp ');
    if (cut(/ scroll(?:at[oa]|o|ando|are|avo) /)) { r.m = 'schermo'; }
    var words = t.trim().split(' ').filter(Boolean), free = words.filter(function (w) { return !has(STOPS, w); }), subj = match(N.studio || [], free);
    if (!r.m && list && !subj) { r.m = 'evento'; op = 'elenco'; t = ' '; }
    var plan0 = free.some(function (w) { return /^(?:push|pull|legs|gambe)$/.test(w); });
    var ex = !r.m && !plan0 ? match(N.carico || [], free, true) : null;
    if (!r.m && ex && !(subj && subj.hit.length >= ex.hit.length)) {
      if (free.indexOf('panca') >= 0 && ex.hit.length === 1 && (N.carico || []).indexOf('Panca piana') >= 0) ex.n = 'Panca piana';
      r.m = 'carico'; r.s = ex.n; r.hit = ex.hit;
      ex.hit.forEach(function (w) { cut(new RegExp(' ' + w + ' ')); });
      cut(/ (?:peso sollevato|sollevat[oi]|carico|caricato|peso|kg|chili|alzato|spinto|tirato|riuscito) /); cut(/ (?:sollevat[oi]|carico) /);
      MUSCOLI.forEach(function (w) { cut(new RegExp(' ' + w + ' ')); });
    }
    if (!r.m && subj && !future && / (?:studiat[oa]|studio|studiando) /.test(t)) { r.m = 'studio'; cut(/ (?:preparare|preparando|prepararmi|compiti)(?: per)? /); cut(/ (?:esame|parziale|appello|orale|scritto) /); }
    for (var i = 0; i < WORDS.length && !r.m; i++) {
      var W = WORDS[i];
      if (W[2]) { if (subj && !past && W[1].test(t.replace(new RegExp(' (' + subj.hit.join('|') + ') '), ' SUBJ '))) { r.m = 'esame'; op = 'prossimo'; cut(/ (?:manca|mancano) /); cut(/ (?:esame|parziale|appello|orale|scritto) /); } continue; }
      var hit = cut(W[1]);
      if (hit) { r.m = W[0]; if (r.m === 'schermo') r.s = /telefono|cellulare|iphone|smartphone/.test(hit[0]) ? 'telefono' : /mac|computer/.test(hit[0]) ? 'Mac' : ''; }
    }
    if (!r.m && cut(/ (?:peso|kg|chili) /)) r.m = 'peso';
    if (/ (?:dormit[oa]|dormo|dormire|dormivo|dormendo|sonno|notte|notti) /.test(t) && (!r.m || r.m === 'dormito' || r.m === 'sonno')) {
      if (!r.m) r.m = / (?:lung[oa]|cort[oa]|brev[ei]) /.test(c.t) || (/ dorm/.test(t) && !better && !/ (?:come|com) /.test(t)) ? 'dormito' : 'sonno';
      cut(/ (?:dormit[oa]|dormo|dormire|dormivo|dormendo|sonno) /); cut(/ (?:notte|notti|sonno|bene|male) /); cut(/ (?:bene|male) /);
    }
    if (r.m === 'carico' && / quant[ei] (?!kg|chili)/.test(t)) r.rest.push('quante');
    PLANS.forEach(function (x) { if ((!r.m || r.m === 'palestra') && cut(x[2])) { r.m = 'palestra'; r.s = x[0]; } });
    if (r.m) WORDS.forEach(function (W) { if (W[0] === r.m && !W[2]) while (cut(W[1])); });
    words = t.trim().split(' ').filter(function (w) { return w && !has(STOPS, w); });
    if (r.m === 'carico') words = words.filter(function (w) { return !/^(?:bilanciere|allenamento|seduta|sessione|usat[oa]|uso)$/.test(w); });
    if (r.m === 'esame') words = words.filter(function (w) { return !/^(?:manca|mancano|scade|cade|data|giorno|lontan[oa]|vicin[oa]|ancora|presto)$/.test(w); });
    if (r.m === 'letto' || r.m === 'sveglia') {
      if (words.indexOf('tardi') >= 0) { op = 'max'; words = words.filter(function (w) { return w !== 'tardi'; }); }
      else if (words.indexOf('presto') >= 0 || (words.indexOf('prima') >= 0 && r.when)) { op = 'min'; words = words.filter(function (w) { return w !== 'presto' && w !== 'prima'; }); }
    }

    if (!r.m || r.m === 'studio' || r.m === 'esame') {
      var a = match(N.studio || [], words);
      if (a) {
        r.s = a.n; words = drop(words, a.hit);
        var b = match((N.studio || []).filter(function (n) { return n !== a.n; }), words);
        if (b && r.m !== 'esame') {
          words = drop(words, b.hit); r.s2 = b.n; op = 'conf';
          if (t.indexOf(' ' + b.hit[0] + ' ') < t.indexOf(' ' + a.hit[0] + ' ')) { r.s2 = a.n; r.s = b.n; }
        }
        if (!r.m) r.m = 'studio';
      }
    }

    if (!r.m || (r.m === 'schermo' && !r.s)) {
      var al = (N.schermo || []).filter(function (n) { return r.m === 'schermo' || APP_AMBIG.indexOf(toks(n)[0]) < 0; }), ap = match(al, words);
      if (ap && ap.first) { r.m = 'schermo'; r.s = ap.n; words = drop(words, ap.hit).filter(function (w) { return !/^(?:guardat[oa]|usat[oa]|uso)$/.test(w); }); }
      else if (/ (?:quale|che|quali|l) app /.test(t)) { r.m = 'schermo'; r.s = 'app'; op = op || 'max'; words = words.filter(function (w) { return !/^us/.test(w); }); }
    }

    if ((!r.m || r.m === 'studio') && !r.s && / materi[ae] /.test(t)) { r.m = 'studio'; r.s = 'materia'; op = op === 'conf' || !op ? 'max' : op; words = words.filter(function (w) { return !/^materi[ae]$/.test(w); }); }
    if (r.m === 'schermo') words = words.filter(function (w) { return !/^(?:usando|usat[oa]|uso|social)$/.test(w); });
    if (r.m === 'corsa') words = words.filter(function (w) { return !/^(?:distanza|distanze)$/.test(w); });
    if (r.m === 'sonno') words = words.filter(function (w) { return !/^(?:punteggio|qualita)$/.test(w); });
    if (/^(?:letto|sveglia|dormito)$/.test(r.m || '')) words = words.filter(function (w) { return w !== 'sonno'; });
    if (op === 'max') words = words.filter(function (w) { return !/^aggiornat[oa]$/.test(w); });
    if (op === 'media' && r.m) words = words.filter(function (w) { return !/^(?:mensil[ei]|settimanal[ei]|giornalier[oaie]|annual[ei])$/.test(w); });
    if (r.m === 'proteine') words = words.filter(function (w) { return !/^(?:grammi|gr|g)$/.test(w); });
    if (!r.m || (r.m === 'studio' && !r.s && words.length)) {
      var hb = null, hw = r.m ? words : t.trim().split(' ').filter(Boolean);
      (N.abitudine || []).forEach(function (h) {
        var al2 = toks(HAB[h.id] || h.n).filter(function (x) { return x.length > 3 && (has(HAB, h.id) || !has(STOPS, x)); }), hit2 = hw.filter(function (w) { return al2.some(function (x) { return x === w || (w.length > 4 && near(w, x)); }); });
        if (hit2.length && !hb) hb = { h: h, hit: hit2 };
      });
      if (hb) { r.m = 'abitudine'; r.s = hb.h.n; words = drop(words, hb.hit).filter(function (w) { return !/^eserciz/.test(w); }); }
    }
    if (!r.m && !op && / (?:mangiat[oe]|mangio) /.test(t) && / quanto /.test(t)) r.m = 'kcal';
    if (!r.m && hint) {
      r.m = hint; r.odd = words.join(' '); r.guess = true;
      if (hint === 'evento') { op = 'prossimo'; r.s = r.odd; r.odd = ''; }
      words = [];
    }

    var fut = ps[0] && ps[0].from > today, plan = future && /^(?:palestra|corsa)$/.test(r.m || '') && !op;
    if (plan || (!r.m && future && (/ (?:quando|a che ora) /.test(c.t)) && words.length)) {
      if (r.m === 'palestra') words = words.concat(r.s || 'allenamento'); else if (r.m === 'corsa') words = words.concat('corsa');
      r.m = 'evento'; op = 'prossimo'; r.s = words.join(' '); words = [];
    }
    if (r.m === 'esame' && !r.s && op !== 'ultimo' && / (?:quanti|che|quali|elenco|lista|tutti gli|i miei|gli) esami /.test(c.t)) {
      op = 'elenco'; var gia = / (fatt[oi]|passat[oi]|avut[oi]) /.exec(c.t); if (gia) r.rest.push(gia[1]);
    }
    if (r.m === 'evento' && !op) op = 'prossimo';
    if (hour && r.m && !/^(?:letto|sveglia|evento|esame)$/.test(r.m)) r.rest.push('a che ora');

    if (/^(?:sonno|dormito|letto|sveglia|umore)$/.test(r.m || '')) words = words.filter(function (w) { return !/^(?:sera|mattina|mattino)$/.test(w); });
    if (ps[0] && ps[0].part && !/^(?:sonno|dormito|letto|sveglia|umore|hrv|battito|esame|evento)$/.test(r.m || '')) r.rest.push(ps[0].part);
    if (ps[0] && ps[0].k === 'stanotte' && !/^(?:sonno|dormito|letto|sveglia|hrv|battito|stress)$/.test(r.m || '')) r.rest.push('stanotte');
    if (r.m === 'corsa' && (hit = / (veloc[ei]|velocita|lent[aeo]|passo|ritmo|andatura) /.exec(c.t))) r.rest.push(hit[1]);
    if (r.m === 'studio' && future) r.plan = true;
    if (r.m === 'abitudine' && / quant[eio] (?:minuti|ore|pagine|parole|esercizi|lezioni) /.test(c.t)) r.rest.push('quante');
    if (r.per && (!r.m || !M[r.m].sum || op !== 'media' || r.m === 'abitudine')) { r.rest.push(r.per === 7 ? 'a settimana' : 'al mese'); r.per = 0; }

    if (cmp && !op) op = ps.length || r.s2 || better || !/ di$| di /.test(cmp[0]) ? 'conf' : 'max';
    if (ps.length === 2 && (op === 'max' || op === 'min') && / o /.test(c.t)) op = 'conf';
    if (op === 'conf' && r.m) {
      if (ps.length >= 2) { r.p = ps[0]; r.p2 = ps[1]; }
      else if (ps.length === 1 && /-1$/.test(ps[0].k)) { r.p2 = ps[0]; r.p = now(ps[0].k, today); }
      else if (ps.length === 1 && /^(?:ieri|stanotte)$/.test(ps[0].k) && !r.s2) {
        if (M[r.m].night) { r.p = per('stanotte', add(today, -1), add(today, -1), 'stanotte'); r.p2 = per('g:' + add(today, -2), add(today, -2), add(today, -2), 'la notte prima'); }
        else { r.p = per('oggi', today, today, 'oggi'); r.p2 = per('ieri', add(today, -1), add(today, -1), 'ieri'); }
      }
      else if (ps.length === 1) { r.p = ps[0]; if (!r.s2 && !/^(?:peso|vita)$/.test(r.m)) r.p2 = before(ps[0], today); }
      else if (r.s2) r.p = per('sempre', null, today, 'da sempre');
      else { r.p = per('ult:28', add(today, -27), today, 'nelle ultime 4 settimane'); r.p2 = per('prima', add(today, -55), add(today, -28), 'nelle 4 prima'); }
    } else if (ps.length > 1) r.rest.push('due periodi');
    r.opSaid = !!op; r.op = op || (r.m ? M[r.m].def : null);
    if (!op && !ps.length && r.m && /^(?:sonno|dormito|letto|sveglia)$/.test(r.m) && past) { r.op = 'ultimo'; r.p = per('stanotte', add(today, -1), add(today, -1), 'stanotte'); }
    if (!op && ps[0] && ps[0].k === 'stanotte' && /^(?:hrv|battito|stress)$/.test(r.m || '')) r.p = per('oggi', today, today, 'stanotte');
    if (!r.p) r.p = ps[0] || (r.op === 'prossimo' || (r.op === 'elenco' && r.m === 'esame') ? per('poi', today, null, 'da oggi') : per('sempre', null, today, 'da sempre'));
    if (r.op === 'tot' && cont) r.op = 'conta';
    r.asked = ps.length > 0;
    r.rest = r.rest.concat(words.filter(function (w) { return !/^(?:media|medi[oae]|totale)$/.test(w); }));

    if (r.m && r.rest.length === 1 && r.rest[0] !== 'stanotte' && /(?:at|ut|it|nt|rs|tt)[oaie]$/.test(r.rest[0]) && !MUTA.test(r.rest[0]) && (r.s || !/^(?:carico|schermo|abitudine)$/.test(r.m)) &&
      new RegExp(' ho (?:[a-z]+ )?' + r.rest[0] + ' ').test(flat(q))) { r.odd = r.rest[0]; r.rest = []; }
    return r;
  }
  function now(k, today) {
    var y = today.slice(0, 4);
    return k === 'sett-1' ? per('sett', monday(today), today, 'questa settimana') : k === 'mese-1' ? per('mese', today.slice(0, 8) + '01', today, 'questo mese') : per('anno', y + '-01-01', today, 'quest\'anno');
  }

  function before(p, today) {
    var n = diff(p.from, p.to) + 1, x;
    if (p.k === 'sett') return per('sett-1', add(p.from, -7), add(p.to, -7), 'negli stessi giorni della scorsa');
    if (p.k === 'mese') { x = month(today, -1); return per('mese-1', x[0], add(x[0], n - 1) > x[1] ? x[1] : add(x[0], n - 1), 'negli stessi giorni del mese scorso'); }
    return per('prima', add(p.from, -n), add(p.from, -1), 'nei ' + n + ' giorni prima');
  }

  function series(map) {
    var ds = Object.keys(map).filter(function (d) { return typeof map[d] === 'number' && isFinite(map[d]); }).sort();
    if (!ds.length) return null;
    var out = { a: ds[0], v: [] };
    for (var d = ds[0], i = 0; d <= ds[ds.length - 1] && i++ < 6000; d = add(d, 1)) out.v.push(has(map, d) && typeof map[d] === 'number' ? Math.round(map[d] * 100) / 100 : null);
    return out;
  }
  function tail(ser, from) {
    if (!ser || ser.a >= from) return ser;
    var n = diff(ser.a, from), v = ser.v.slice(n), k = 0;
    while (k < v.length && v[k] == null) k++;
    return { a: add(from, k < v.length ? k : 0), v: v.slice(k), c: 1 };
  }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  function pack(x) {
    var AB = x.AB, GYM = x.GYM, st = x.state, today = x.today, P = { v: 1, today: today, s: {}, by: { studio: {}, schermo: {}, abitudine: {} }, gym: [], runs: [], ex: {}, exams: [], events: [], since: {}, names: {} };
    function habit(id) { var h = AB.findHabit(st, id); return h && !h.private && h.type !== 'avoid' ? h : null; }
    function put(k, map) { var o = series(map); if (o) { P.s[k] = o; P.since[k] = o.a; } }
    var first = AB.firstDay(st) || today, d, i;
    function eachDay(from, fn) { for (d = from, i = 0; d <= today && i++ < 6000; d = add(d, 1)) fn(d); }

    var th = AB.timerHabit(st); th = th && !th.private ? th : null;
    [['studio', th], ['peso', habit('peso')], ['vita', habit('girovita')], ['umore', habit('umore')], ['acqua', habit('acqua')]].forEach(function (y) {
      if (!y[1]) return;
      var m = {};
      eachDay(first, function (d) { var v = AB.valueOf(st, y[1], d); if (typeof v === 'number') m[d] = v; });
      put(y[0], m);
    });

    var ev = AB.agendaEvents(x.agenda), ex = AB.examsAll(ev, typeof x.hubMd === 'string' ? AB.parseHubExams(x.hubMd, today) : []), seen = {}, mat = [];
    (isObj(st.uni) && Array.isArray(st.uni.exams) ? st.uni.exams : []).forEach(function (e) { if (e && e.date) ex.push({ name: e.name, date: e.date, time: e.time || null }); });
    ex.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (e) {
      var s = AB.subjectOf(e.name, []), k = s + e.date;
      if (!s || seen[k]) return;
      seen[k] = 1; P.exams.push([AB.oneLine(e.name, 60), e.date, e.time || '', s]);
      if (mat.indexOf(s) < 0) mat.push(s);
    });
    var log = {};
    if (th) Object.keys(isObj(st.studyLog) ? st.studyLog : {}).forEach(function (d) {
      Object.keys(st.studyLog[d]).forEach(function (s) {
        var n = AB.subjectOf(s, mat) || s, m = st.studyLog[d][s];
        if (typeof m === 'number' && m > 0) { log[n] = log[n] || {}; log[n][d] = (log[n][d] || 0) + m / 60; }
      });
    });
    Object.keys(log).forEach(function (n) { P.by.studio[n] = series(log[n]); if (mat.indexOf(n) < 0) mat.push(n); if (!P.since.materie || P.by.studio[n].a < P.since.materie) P.since.materie = P.by.studio[n].a; });
    P.names.studio = th ? mat : [];

    var g0 = AB.addDays(today, -730), g = AB.garminSeries(st, g0, today), nt = { sonno: {}, dormito: {}, letto: {}, sveglia: {}, battito: {}, passi: {} }, gh = AB.garminHealthSeries(st, g0, today), hv = {}, sr = {}, vo = {};
    g.forEach(function (n) {
      nt.sonno[n.date] = n.score; nt.dormito[n.date] = n.hours; nt.battito[n.date] = n.restingHr; nt.passi[n.date] = n.steps;
      if (n.bedMin != null) nt.letto[n.date] = n.bedMin - 720;
      if (n.wake) nt.sveglia[n.date] = +n.wake.slice(0, 2) * 60 + +n.wake.slice(3, 5);
    });
    gh.forEach(function (n) { hv[n.date] = n.hrv; sr[n.date] = n.stress; });
    AB.garminVo2Series(st, '2000-01-01', today).forEach(function (p) { vo[p.date] = p.value; });
    Object.keys(nt).forEach(function (k) { put(k, nt[k]); }); put('hrv', hv); put('stress', sr); put('vo2', vo);

    if (!AB.nutritionPrivate(st)) {
      var kc = {}, pr = {};
      eachDay(first, function (d) { var n = AB.nutritionDay(st, d); if (typeof n.kcal === 'number' && n.kcal > 0) kc[d] = n.kcal; if (typeof n.prot === 'number' && n.prot > 0) pr[d] = n.prot; });
      put('kcal', kc); put('proteine', pr);
    }

    var sc = {}, bd = { telefono: {}, Mac: {} }, ap = {}, tot = {};
    Object.keys(isObj(x.schermo) && isObj(x.schermo.days) ? x.schermo.days : {}).forEach(function (d) {
      var o = x.schermo.days[d], all = [];
      [['iphone', 'telefono'], ['mac', 'Mac'], ['insieme', '']].forEach(function (y) {
        var t = isObj(o[y[0]]) ? o[y[0]].total : null;
        if (typeof t !== 'number') return;
        all.push(t); if (y[1]) bd[y[1]][d] = t / 3600;
        if (y[1] && isObj(o[y[0]].apps)) Object.keys(o[y[0]].apps).forEach(function (id) { var n = AB.screenApp(id), s = o[y[0]].apps[id]; if (s > 0) { ap[n] = ap[n] || {}; ap[n][d] = (ap[n][d] || 0) + s / 3600; tot[n] = (tot[n] || 0) + s; } });
      });
      if (all.length) sc[d] = Math.max.apply(null, all);
    });
    Object.keys(sc).forEach(function (d) { sc[d] /= 3600; }); put('schermo', sc);
    ['telefono', 'Mac'].forEach(function (k) { var o = series(bd[k]); if (o) P.by.schermo[k] = o; });
    var apps = Object.keys(tot).sort(function (a, b) { return tot[b] - tot[a]; });
    apps.forEach(function (n) { P.by.schermo[n] = series(ap[n]); });
    P.names.schermo = apps;

    P.names.abitudine = st.habits.filter(function (h) { return !h.private && h.type !== 'avoid' && (h.type === 'check' || h.type === 'daynote') && !h.auto; }).map(function (h) {
      var m = {}; eachDay(first, function (d) { var s = AB.status(st, h, d, today); if (s === 'done') m[d] = 1; else if (s === 'missed') m[d] = 0; });
      var o = series(m); if (o) P.by.abitudine[h.name] = o;
      return { id: h.id, n: h.name };
    }).filter(function (h) { return has(P.by.abitudine, h.n); });

    var gym = habit('palestra') || !AB.findHabit(st, 'palestra') ? GYM.live(isObj(x.gym) ? x.gym.sessions : []).filter(GYM.sessionDone) : [], cat = isObj(x.gym) && x.gym.cfg ? x.gym.cfg.cat : null, us = GYM.usage(gym);
    P.gym = gym.map(function (s) { return [s.day, s.plan, GYM.duration(s) || 0, new Date(s.start).getHours()]; });
    if (P.gym.length) P.since.palestra = P.gym[0][0];
    P.names.carico = [];
    Object.keys(us).sort(function (a, b) { return us[b] - us[a]; }).forEach(function (id) {
      var t = GYM.trend(gym, id, { cat: cat, today: today, weeks: 600 }), n = GYM.find(id, cat).name;
      if (!t.points.length) return;
      var b = GYM.best(gym, id, cat); P.names.carico.push(n);
      P.ex[n] = { u: t.unit, all: t.points.map(function (p) { return [p.day, p.set[0], p.set[1], p.v]; }), best: b ? [b.day, b.kg, b.reps] : null };
    });

    var rr = isObj(x.runs) && isObj(x.runs.runs) ? x.runs.runs : {};
    if (habit('corsa') || !AB.findHabit(st, 'corsa')) P.runs = Object.keys(rr).map(function (k) { return [rr[k].date, rr[k].km, rr[k].moving_s || 0]; }).filter(function (r) { return r[1] > 0; }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
    if (P.runs.length) P.since.corsa = P.runs[0][0];

    P.events = ev.filter(function (e) { return e.endDate >= today && e.kind !== 'pasto' && e.kind !== 'routine'; }).map(function (e) {
      var c = AB.oneLine(AB.tidyTitle(e.title, 60), 60), t = AB.oneLine(e.title, 120), more = t !== c, end = e.endDate !== e.date ? e.endDate : '';
      return [e.date, e.time || '', e.endTime || '', c, e.kind].concat(end || more ? [end] : [], more ? [t] : []);
    });
    st.memos.forEach(function (y) { if (y && !y.done && y.kind === 'incombenza' && y.date && y.date >= today) P.events.push([y.date, y.time || '', '', AB.oneLine(y.text, 60), 'dafare']); });
    P.events.sort(function (a, b) { return a[0] + a[1] < b[0] + b[1] ? -1 : 1; });
    P.evTo = ev.length ? ev[ev.length - 1].date : today;
    P.from = [P.since.sonno, P.since.studio, P.since.palestra, P.since.corsa, P.since.schermo].filter(Boolean).sort()[0] || today;
    return x.phone ? phonePack(P) : P;
  }

  function forPhone(P) { var o = {}; Object.keys(P).forEach(function (k) { o[k] = P[k]; }); o.only = ONLY.slice(); return o; }

  function phonePack(P) {
    var from = add(P.today, 1 - PHONE_DAYS), o = { v: 1, today: P.today, from: from, s: {}, by: { studio: {}, schermo: {}, abitudine: {} }, since: P.since, exams: P.exams.filter(function (e) { return e[1] >= add(P.today, -60); }), names: { abitudine: P.names.abitudine }, only: ONLY.slice(), phone: 1 };
    Object.keys(P.s).forEach(function (k) { if (o.only.indexOf(k) < 0) { var t = tail(P.s[k], k === 'vo2' ? add(P.today, -400) : from); if (t) o.s[k] = t; } });
    ['studio', 'abitudine'].forEach(function (b) { Object.keys(P.by[b]).forEach(function (n) { var t = tail(P.by[b][n], from); if (t) o.by[b][n] = t; }); });
    ['telefono', 'Mac'].concat(P.names.schermo.slice(0, PHONE_APPS)).forEach(function (n) { var t = P.by.schermo[n] && tail(P.by.schermo[n], from); if (t) o.by.schermo[n] = t; });
    o.names.studio = P.names.studio;
    o.gym = P.gym.filter(function (g) { return g[0] >= from; }); o.runs = P.runs.filter(function (r) { return r[0] >= from; });

    o.evTo = add(P.today, 7);
    o.events = P.events.filter(function (e) { return e[0] <= (/^(?:appuntamento|viaggio|esame|scadenza|compleanno)$/.test(e[4]) ? add(P.today, 30) : e[4] === 'evento' ? add(P.today, 14) : o.evTo); });
    return o;
  }

  function num(v, dec) {
    var r = dec == null ? Math.round(v * 10) / 10 : +v.toFixed(dec), t = String(Math.abs(r)).split('.');
    return (r < 0 ? '−' : '') + t[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (t[1] ? ',' + t[1] : '');
  }
  function hours(h) { var m = Math.round(Math.abs(h) * 60), a = Math.floor(m / 60), b = m % 60; return (h < 0 && m ? '−' : '') + (a && b ? a + ' h ' + b + ' min' : a || !b ? a + ' h' : b + ' min'); }
  function clock(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function val(m, v) {
    var u = M[m].u;
    if (u === 'h') return hours(v);
    if (u === 'ora') return clock(v);
    if (m === 'palestra') return num(v, 0) + (Math.abs(v) === 1 ? ' seduta' : ' sedute');
    if (m === 'abitudine') return num(v, 0) + (Math.abs(v) === 1 ? ' giorno' : ' giorni');
    return num(v, /^(?:sonno|hrv|battito|stress|passi|kcal|proteine)$/.test(m) ? 0 : 1) + (u ? ' ' + u : '');
  }
  function dayText(m, d, today) { return M[m] && M[m].night ? 'notte tra ' + longDay(d, today) + ' e ' + longDay(add(d, 1), today) : longDay(d, today); }
  function ago(d, today) { var n = diff(d, today); return n === 0 ? 'oggi' : n === 1 ? 'ieri' : n > 0 ? n + ' giorni fa' : n === -1 ? 'domani' : 'tra ' + -n + ' giorni'; }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  function stat(l) {
    var o = { n: l.length, sum: 0, avg: null, max: null, min: null, first: l[0] || null, last: l[l.length - 1] || null };
    l.forEach(function (x) { o.sum += x[1]; if (!o.max || x[1] > o.max[1]) o.max = x; if (!o.min || x[1] < o.min[1]) o.min = x; });
    if (l.length) o.avg = o.sum / l.length;
    return o;
  }
  function points(ser, from, to) {
    var out = [];
    if (ser) for (var i = 0; i < ser.v.length; i++) { var d = add(ser.a, i); if (ser.v[i] != null && d >= from && d <= to) out.push([d, ser.v[i]]); }
    return out;
  }
  function planOf(id, s) { return PLANS.some(function (x) { return x[0] === s && x[1].test(id); }); }

  function keys(m, p, today) {
    var day = p.from === p.to, a = p.from, b = p.to || today;
    if (!M[m].night || !day) return [a, b];
    if (p.k === 'oggi' || p.k === 'stanotte') a = add(today, -1);
    else if (m === 'sveglia') a = add(p.from, -1);
    return [a, a];
  }

  function list(P, m, s, p) {
    var k = keys(m, p, P.today), a = k[0] || '0000-01-01', b = k[1];
    if (p.near) { a = add(a, -NEAR); b = add(b, NEAR); }
    if (m === 'palestra') return P.gym.filter(function (g) { return g[0] >= a && g[0] <= b && (!s || planOf(g[1], s)); }).map(function (g) { return [g[0], 1, g[2]]; });
    if (m === 'corsa') return P.runs.filter(function (r) { return r[0] >= a && r[0] <= b; }).map(function (r) { return [r[0], r[1], r[2]]; });
    if (m === 'carico') return (P.ex[s] ? P.ex[s].all : []).filter(function (e) { return e[0] >= a && e[0] <= b; }).map(function (e) { return [e[0], e[3], e[1], e[2]]; });
    var ser = s && P.by[m] ? P.by[m][s] : P.s[m], l = points(ser, a, b);
    if (p.near && l.length) l = [l.sort(function (x, y) { return Math.abs(diff(x[0], p.from)) - Math.abs(diff(y[0], p.from)); })[0]];
    return m === 'studio' || m === 'schermo' ? l.filter(function (x) { return x[1] > 0; }) : l;
  }
  function setText(e, kg, r) { return e.u === 's' ? r + ' s' : kg ? num(kg) + ' kg × ' + r : r + ' ripetizioni'; }
  function since(P, m, s) { return m === 'studio' && s ? P.since.materie : m === 'carico' ? (P.ex[s] && P.ex[s].all[0] ? P.ex[s].all[0][0] : P.since.palestra) : m === 'schermo' || m !== 'abitudine' ? P.since[m] : (P.by.abitudine[s] || {}).a; }
  function tips(P) {
    var mat = Object.keys(P.by.studio), last = mat.sort(function (a, b) { var x = P.by.studio[a], y = P.by.studio[b]; return add(x.a, x.v.length) < add(y.a, y.v.length) ? 1 : -1; })[0], out = [];
    out.push('quanto ho studiato ' + (last ? last + ' ' : '') + 'questa settimana?');
    if (P.ex['Panca piana']) out.push('qual è il mio record in panca?');
    if (P.s.letto) out.push('a che ora vado a letto di solito?');
    if (out.length < 3 && P.s.schermo) out.push('quanto telefono ieri?');
    if (out.length < 3) out.push('quando è il prossimo esame?');
    return out.slice(0, 3);
  }
  function no(P, q, why, text, got) { return { ok: false, q: q, why: why, got: got || '', text: text, tips: why === 'corpo' ? [] : tips(P) }; }
  var OK_OPS = { palestra: 'tot conta media ultimo conf', letto: 'media ultimo max min conf', sveglia: 'media ultimo max min conf', carico: 'max ultimo conf', esame: 'prossimo ultimo elenco', evento: 'prossimo elenco', vo2: 'media ultimo max min conf', peso: 'media ultimo max min conf', vita: 'media ultimo max min conf',
    sonno: 'media ultimo max min conf tot', umore: 'media ultimo max min conf tot', hrv: 'media ultimo max min conf tot', battito: 'media ultimo max min conf tot', stress: 'media ultimo max min conf tot' };

  function reply(P, r, q, by) {
    var today = P.today, m = r.m, D = M[m], got, A;
    if (!m) return no(P, q, 'capito', r.rest.indexOf(DOW) >= 0 ? 'Non so separare i giorni della settimana.' : CONSIGLIO.test(flat(q)) ? 'Qui rispondo solo con i numeri dei tuoi dati.' : r.rest.length ? 'Non ho capito «' + said(q, r.rest) + '».' : 'Non ho capito la domanda.');
    if (P.only && P.only.indexOf(m) >= 0) return no(P, q, 'corpo', cap(D.n) + ': resta solo sul Mac.');
    var rank = (m === 'schermo' && r.s === 'app') || (m === 'studio' && r.s === 'materia'), who = r.s, per0 = r.p.label;
    got = cap(D.n) + (who ? ' · ' + (m === 'evento' ? '«' + who + '»' : who) : '') + (r.s2 ? ' e ' + r.s2 : '') + ' · ' + (r.op === 'elenco' || m === 'esame' || m === 'evento' || (r.p.from && r.p.from === r.p.to) || r.plan ? '' : OPS[r.op === 'conta' ? 'tot' : r.op] + (r.per ? (r.per === 7 ? ' a settimana' : ' al mese') : '') + ' · ') + per0 + (r.p2 ? ' e ' + r.p2.label : '');
    if (r.rest.length) {
      var w = said(q, r.rest);
      if (r.rest.indexOf(DOW) >= 0) return no(P, q, 'capito', 'Non so separare i giorni della settimana.');
      if (CONSIGLIO.test(flat(q))) return no(P, q, 'capito', 'Qui rispondo solo con i numeri dei tuoi dati.');
      if (m === 'studio' || (m === 'esame' && r.op !== 'elenco')) return no(P, q, 'nome', 'Non ho capito «' + w + '». Le materie che conosco: ' + (P.names.studio || []).join(', ') + '.', got);
      return no(P, q, 'capito', 'Non ho capito «' + w + '».', got);
    }
    if (has(OK_OPS, m) && OK_OPS[m].split(' ').indexOf(r.op) < 0) return no(P, q, 'capito', 'Non so fare «' + (OPS[r.op] || r.op) + '» con «' + D.n + '».', got);
    function yes(head, text, x) {
      A = { ok: true, q: q, m: m, op: r.op, s: r.s || '', from: r.p.from, to: r.p.to, got: got, head: head, text: text, cover: '', rows: [], by: by || 'regole', odd: r.odd ? said(q, r.odd.split(' ')) : '', maybe: false, partial: false };
      Object.keys(x || {}).forEach(function (k) { A[k] = x[k]; });
      return A;
    }
    if (m === 'esame') return exam(P, r, yes, no, q, got);
    if (m === 'evento') return event(P, r, yes, no, q, got);
    if (r.plan && (r.p.to == null || r.p.to > today || r.p.k === 'oggi' || r.p.k === 'sett')) return planned(P, r, yes, no, q, got);
    if (r.p.from && r.p.from > today) return no(P, q, 'vuoto', 'È nel futuro: «' + D.n + '» non ce l\'ho ancora.', got);
    if (m === 'carico' && P.ex[r.s] && !P.ex[r.s].all) return light(P, r, yes, no, q, got);
    if (m === 'carico' && !P.ex[r.s]) return no(P, q, 'nome', 'Non trovo «' + r.s + '» tra gli esercizi fatti.', got);
    if (m === 'schermo' && r.s && !rank && !P.by.schermo[r.s]) return no(P, q, 'nome', 'Non trovo «' + r.s + '» tra le app usate.', got);
    var s0 = since(P, m, rank && m === 'schermo' ? '' : r.s), nt = D.night ? 'notti' : 'giorni', L, S, x = {};
    if (!s0) return m === 'studio' && r.s ? yes('0 h', 'Nessuna ora segnata su ' + r.s + '.', { cover: 'Le ore per materia si segnano col cronometro.' }) : no(P, q, 'vuoto', 'Non ho ancora dati su «' + D.n + '».', got);
    var K = keys(m, r.p, today);
    if (K[1] < s0 && !r.p.near) return no(P, q, 'vuoto', 'Non ho dati così indietro: «' + D.n + '» parte ' + dal(s0, today) + '.', got);

    var ser = r.s && !rank && P.by[m] ? P.by[m][r.s] : P.s[m], cut = P.phone && (m === 'palestra' || m === 'corsa' ? s0 < P.from : ser && ser.c === 1);
    if (cut && K[1] < P.from) return no(P, q, 'mac', 'Questo lo sa il Mac.', got);
    if (cut && (!K[0] || K[0] < P.from)) { x.partial = true; per0 = dal(P.from, today); } else if (r.p.k === 'sempre') per0 = dal(s0, today);
    x.cover = 'Dati ' + dal(x.partial ? P.from : s0, today) + '.' + (x.partial ? ' Prima di allora lo sa il Mac.' : '');

    if (P.made && P.made < today && K[1] > P.made) {
      if (K[0] && K[0] > P.made) return no(P, q, 'mac', 'Questo lo sa il Mac.', got);
      x.partial = true; x.cover += ' Arrivano ' + al(P.made, today) + '.';
    }
    if (r.op === 'conf') return versus(P, r, yes, no, q, got, x);
    if (rank) {
      var top = Object.keys(P.by[m]).filter(function (n) { return n !== 'telefono' && n !== 'Mac'; }).map(function (n) { return { n: n, S: stat(list(P, m, n, r.p)) }; }).filter(function (o) { return o.S.n; }).sort(function (a, b) { return b.S.sum - a.S.sum; });
      if (!top.length) return no(P, q, 'vuoto', 'Nessun dato ' + (m === 'studio' ? 'per materia ' : 'sulle app ') + per0 + '.', got);
      x.rows = top.slice(0, 5).map(function (o) { return { t: o.n, v: hours(o.S.sum) }; });
      return yes(top[0].n, hours(top[0].S.sum) + ' ' + per0 + '.', x);
    }
    L = list(P, m, r.s, r.p); S = stat(L);
    var one = K[0] && K[0] === K[1];
    if (!S.n) {

      var zero = D.sum && !(D.day && !stat(list(P, m, '', r.p)).n);
      if (one && (r.p.k === 'oggi' || r.p.k === 'stanotte') && !zero) {
        var lst = stat(list(P, m, r.s, { k: 'x', from: add(today, -NEAR), to: today })).last;
        if (lst) return yes(val(m, lst[1]), 'Per ' + (D.night ? 'stanotte' : 'oggi') + ' non c\'è ancora: è l\'ultimo, ' + dayText(m, lst[0], today) + '.', x);
      }
      if (m === 'carico') return no(P, q, 'vuoto', 'Nessuna serie di «' + r.s + '» ' + per0 + '.', got);
      var none = ({ studio: 'nessuna ora segnata' + (r.s ? ' su ' + r.s : ''), palestra: 'nessuna seduta', corsa: 'nessuna corsa', abitudine: 'mai', schermo: 'niente', passi: 'nessun passo' })[m];
      if (!zero || r.op === 'ultimo' || r.op === 'max' || r.op === 'min') return no(P, q, 'vuoto', (/^(?:studio|palestra|corsa)$/.test(m) ? cap(none) : 'Nessun dato') + ' ' + per0 + '.', got);
      return yes(val(m, 0), cap((r.p.k === 'sempre' ? '' : per0 + ' ') + none) + '.', x);
    }
    if (m === 'carico') {
      var e = P.ex[r.s], b = r.op === 'ultimo' ? L[L.length - 1] : r.p.k === 'sempre' && e.best ? [e.best[0], null, e.best[1], e.best[2]] : L.slice().sort(function (y, z) { return z[1] - y[1] || (y[0] < z[0] ? 1 : -1); })[0];
      x.rows = (r.hit || []).length ? P.names.carico.filter(function (n) { return n !== r.s && toks(n)[0] === toks(r.s)[0] && r.hit.every(function (w) { return toks(n).some(function (t) { return near(w, t); }); }); }).slice(0, 2).map(function (n) {
        var o = P.ex[n], y = r.op === 'ultimo' ? o.all[o.all.length - 1] : o.best || o.all[0]; return { t: n, v: setText(o, y[1], y[2]) + ', ' + dmy(y[0], today) };
      }) : [];
      var one1 = e.u === 'kg' && b[2] && b[3] > 1 && b[3] <= 12 ? ' Massimale stimato ' + num(b[2] * (1 + b[3] / 30)) + ' kg.' : '';
      x.cover = L.length + (L.length === 1 ? ' seduta' : ' sedute') + ' con chili e ripetizioni, ' + dal(L[0][0], today) + '.';
      return r.when ? yes(cap(longDay(b[0], today)), setText(e, b[2], b[3]) + ', ' + ago(b[0], today) + '.' + one1, x) : yes(setText(e, b[2], b[3]), cap(longDay(b[0], today)) + ', ' + ago(b[0], today) + '.' + one1, x);
    }
    if (one || r.op === 'ultimo') {
      var u = r.op === 'ultimo' && m === 'abitudine' ? L.filter(function (y) { return y[1] > 0; }).pop() : S.last;
      if (!u) return no(P, q, 'vuoto', 'Mai fatta ' + per0 + '.', got);
      var det = m === 'palestra' ? S.n > 1 || !r.when ? '' : '' : m === 'corsa' ? val(m, u[1]) : m === 'abitudine' ? '' : val(m, u[1]);
      if (m === 'abitudine' && one) return yes(u[1] ? 'Sì' : 'No', cap(dayText(m, u[0], today)) + '.', x);
      if (r.when || m === 'palestra' || m === 'abitudine') return yes(cap(M[m].night ? dayText(m, u[0], today) : longDay(u[0], today)), (det ? det + ', ' : '') + cap(ago(u[0], today)).replace(/^./, function (c) { return det ? c.toLowerCase() : c; }) + '.', x);
      return yes(val(m, u[1]), cap(dayText(m, u[0], today)) + (one || diff(u[0], today) < 2 ? '' : ', ' + ago(u[0], today)) + '.', x);
    }
    if (r.per) {
      var f0 = !K[0] || K[0] < s0 ? s0 : K[0], n0 = diff(cut && f0 < P.from ? P.from : f0, K[1] > today ? today : K[1]) + 1, wk = S.sum / (n0 / r.per);
      if (n0 < r.per * 2) return no(P, q, 'vuoto', 'Per una media ' + (r.per === 7 ? 'a settimana' : 'al mese') + ' servono almeno due ' + (r.per === 7 ? 'settimane' : 'mesi') + ' di dati.', got);
      return yes(m === 'palestra' ? num(wk, 1) + ' sedute' : val(m, wk), (r.per === 7 ? 'A settimana, ' : 'Al mese, ') + per0 + '. In tutto ' + val(m, S.sum) + '.', x);
    }
    if (m === 'palestra' && (r.op === 'tot' || r.op === 'conta')) {
      var mn = L.reduce(function (t, y) { return t + y[2]; }, 0);
      return yes(val(m, S.n), cap(per0) + ', ' + hours(mn / 60) + ' in tutto. L\'ultima ' + longDay(S.last[0], today) + '.', x);
    }
    if (m === 'corsa' && r.op !== 'max' && r.op !== 'min') {
      var sec = L.reduce(function (t, y) { return t + y[2]; }, 0), un = S.n + (S.n === 1 ? ' uscita' : ' uscite');
      return yes(r.op === 'conta' ? un : r.op === 'media' ? val(m, S.avg) : val(m, S.sum), cap(per0) + (r.op === 'conta' ? ', ' + val(m, S.sum) : ', ' + un) + (sec ? ', ' + hours(sec / 3600) + ' di corsa' : '') + '.', x);
    }
    if (m === 'abitudine') { var f = L.filter(function (y) { return y[1] > 0; }).length; return yes(val(m, f), 'Su ' + S.n + ' in cui era prevista, ' + per0 + '.', x); }
    if (r.op === 'max' || r.op === 'min') {
      var t = S[r.op]; return r.when ? yes(cap(dayText(m, t[0], today)), val(m, t[1]) + '. La media è ' + val(m, S.avg) + '.', x) : yes(val(m, t[1]), cap(dayText(m, t[0], today)) + '. La media è ' + val(m, S.avg) + '.', x);
    }
    if ((r.op === 'tot' || r.op === 'conta') && D.sum) return yes(val(m, S.sum), cap(per0) + ': ' + S.n + (S.n === 1 ? ' giorno segnato' : ' giorni segnati') + (S.n > 1 ? ', in media ' + val(m, S.avg) + ' al giorno' : '') + '.', x);
    if (r.op === 'tot' && /^(?:kcal|proteine|acqua|dormito)$/.test(m)) return yes(val(m, S.sum), cap(per0) + ': ' + S.n + ' ' + nt + ', in media ' + val(m, S.avg) + '.', x);
    if (m === 'studio') return yes(val(m, S.avg), 'Media ' + (S.n === 1 ? 'di 1 giorno' : 'dei ' + S.n + ' giorni') + ' con ore segnate, ' + per0 + (S.n > 1 ? ', da ' + val(m, S.min[1]) + ' a ' + val(m, S.max[1]) : '') + '.', x);
    return yes(val(m, S.avg), 'Media di ' + S.n + ' ' + (S.n === 1 ? nt.replace('notti', 'notte').replace('giorni', 'giorno') : nt) + ' ' + per0 + (S.n > 1 ? ', da ' + val(m, S.min[1]) + ' a ' + val(m, S.max[1]) : '') + '.', x);
  }
  function exam(P, r, yes, no, q, got) {
    var today = P.today, l = P.exams.filter(function (e) { return (!r.s || e[3] === r.s) && (r.op === 'ultimo' ? e[1] < today : e[1] >= today); }), e = r.op === 'ultimo' ? l[l.length - 1] : l[0];

    if (r.op === 'elenco' || (r.op === 'prossimo' && !r.s && !/^(?:sempre|poi)$/.test(r.p.k))) {
      var k = r.p.k, end = k === 'sempre' || k === 'poi' ? '9999' : k === 'sett' ? add(monday(today), 6) : k === 'mese' ? month(today, 0)[1] : k === 'anno' ? today.slice(0, 4) + '-12-31' : r.p.to || '9999', a = r.p.from && r.p.from > today ? r.p.from : k === 'sett' || k === 'mese' || k === 'anno' || !r.p.from ? today : r.p.from;
      l = P.exams.filter(function (x) { return x[1] >= a && x[1] <= end; });
      if (!l.length) return no(P, q, 'vuoto', 'Non trovo esami ' + r.p.label + '.' + (e ? ' Il prossimo è ' + e[0] + ', ' + longDay(e[1], today) + '.' : ''), got);
      if (r.op === 'prossimo' && l.length === 1) e = l[0];
      else return yes(l.length + (l.length === 1 ? ' esame' : ' esami'), (l[0][1] >= today ? 'Il primo ' + ago(l[0][1], today) : cap(r.p.label)) + '.', { cover: 'Da Università e calendario.', to: l[l.length - 1][1], rows: l.slice(0, 5).map(function (x) { return { t: x[0], v: longDay(x[1], today) + (x[2] && x[0].indexOf(x[2]) < 0 ? ', ' + x[2] : '') }; }) });
    }
    if (!e) return no(P, q, 'vuoto', r.op === 'ultimo' ? 'Non trovo esami già dati' + (r.s ? ' di ' + r.s : '') + '.' : 'Non trovo una data per l\'esame' + (r.s ? ' di ' + r.s : '') + '.', got);
    return yes(cap(longDay(e[1], today)), e[0] + (e[2] && e[0].indexOf(e[2]) < 0 ? ', alle ' + e[2] : '') + ': ' + ago(e[1], today) + '.', { cover: 'Da Università e calendario.', to: e[1] });
  }
  function event(P, r, yes, no, q, got) {
    var today = P.today, x = { cover: 'Calendario fino ' + al(P.evTo, today) + '.' };
    if (r.op === 'elenco') {
      var sett = r.p.k === 'sett', a = sett ? today : r.p.from || today, b = sett ? add(r.p.from, 6) : r.p.to || a, l = P.events.filter(function (e) { return e[0] <= b && (e[5] || e[0]) >= a; });
      if (a > P.evTo) return no(P, q, 'mac', 'Il calendario che ho qui arriva ' + al(P.evTo, today) + '.', got);
      if (!l.length) return yes('Niente', 'Nel calendario non c\'è niente ' + r.p.label + '.', x);
      x.rows = l.slice(0, 5).map(function (e) { return { t: e[3], v: (a !== b ? longDay(e[0], today).slice(0, 3) + ' ' : '') + (e[1] || 'tutto il giorno') }; });
      return yes(l.length + (l.length === 1 ? ' cosa' : ' cose'), cap(r.p.label) + (l.length > 5 ? ', le prime 5' : '') + '.', x);
    }
    var ws = toks(r.s).filter(function (w) { return !has(STOPS, w); }), f = P.events.filter(function (e) { var t = toks(e[3] + ' ' + (e[6] || '')); return ws.length && ws.every(function (w) { return t.some(function (y) { return near(w, y); }) || (e[4] === 'allenamento' && w === 'allenamento'); }) && (r.p.k === 'poi' || (e[0] >= r.p.from && e[0] <= r.p.to)); })[0];
    if (!f) return no(P, q, P.phone ? 'mac' : 'vuoto', 'Nel calendario non trovo «' + r.s + '» fino ' + al(P.evTo, today) + '.', got);
    return yes(cap(longDay(f[0], today)) + (f[1] ? ', ' + f[1] : ''), f[3] + ': ' + ago(f[0], today) + '.', x);
  }
  function planned(P, r, yes, no, q, got) {
    var today = P.today, by = {}, tot = 0, a = r.p.from || today, b = r.p.k === 'sett' ? add(monday(today), 6) : r.p.to || P.evTo;
    P.events.forEach(function (e) {
      if (e[4] !== 'studio' || e[0] < (a < today ? today : a) || e[0] > b || !e[1] || !e[2]) return;
      var h = (+e[2].slice(0, 2) * 60 + +e[2].slice(3, 5) - +e[1].slice(0, 2) * 60 - +e[1].slice(3, 5)) / 60, w = toks(e[3]), s = (P.names.studio || []).filter(function (n) { return w.some(function (y) { return near(toks(n)[0], y); }); })[0] || 'Altro';
      if (h <= 0 || (r.s && s !== r.s)) return;
      by[s] = (by[s] || 0) + h; tot += h;
    });
    var ns = Object.keys(by).sort(function (x, y) { return by[y] - by[x]; });
    return yes(hours(tot), tot ? 'In calendario ' + (r.p.k === 'sett' ? 'da oggi a domenica' : r.p.label) + '.' : 'Nel calendario non c\'è studio' + (r.s ? ' di ' + r.s : '') + ' ' + r.p.label + '.', { rows: r.s ? [] : ns.slice(0, 5).map(function (n) { return { t: n, v: hours(by[n]) }; }), cover: 'Dai blocchi del calendario.' });
  }

  function light(P, r, yes, no, q, got) {
    var e = P.ex[r.s], b = r.op === 'ultimo' ? e.last : e.best, today = P.today;
    if (r.op === 'conf' || r.p.k !== 'sempre' || !b) return no(P, q, 'mac', 'Questo lo sa il Mac.', got);
    return r.when ? yes(cap(longDay(b[0], today)), setText(e, b[1], b[2]) + ', ' + ago(b[0], today) + '.', {}) : yes(setText(e, b[1], b[2]), cap(longDay(b[0], today)) + ', ' + ago(b[0], today) + '.', {});
  }
  function versus(P, r, yes, no, q, got, x) {
    var m = r.m, D = M[m], a = stat(list(P, m, r.s, r.p)), today = P.today;
    if (r.s2) {
      var c = stat(list(P, m, r.s2, r.p)), w = a.sum >= c.sum;
      if (!a.n && !c.n) return no(P, q, 'vuoto', 'Nessun dato ' + r.p.label + '.', got);
      return yes(a.sum === c.sum ? 'Pari' : w ? r.s : r.s2, val(m, a.sum) + ' ' + r.s + ', ' + val(m, c.sum) + ' ' + r.s2 + ', ' + r.p.label + '.', x);
    }
    if (!r.p2) {
      if (a.n < 2) return no(P, q, 'vuoto', 'Servono almeno due valori ' + r.p.label + '.', got);
      var dv = a.last[1] - a.first[1];
      return yes((dv > 0 ? '+' : '') + val(m, dv), 'Da ' + val(m, a.first[1]) + ' (' + dm(a.first[0]) + ') a ' + val(m, a.last[1]) + ' (' + dm(a.last[0]) + ').', x);
    }
    var p2 = r.p2, sum = D.sum && !D.day, s0 = since(P, m, r.s) || '9';

    if (sum && /^(?:sett|mese|anno)$/.test(r.p.k) && p2.k === r.p.k + '-1' && !/stessi/.test(p2.label)) p2 = before(r.p, today);
    if (sum && s0 > p2.from) return no(P, q, 'vuoto', 'Per il confronto servono dati ' + p2.label + ', che partono ' + dal(s0, today) + '.', got);
    var b = stat(list(P, m, r.s, p2));
    if (!sum && (!a.n || !b.n)) {
      var lt = m === 'carico' ? P.ex[r.s].all[P.ex[r.s].all.length - 1] : null;
      return no(P, q, 'vuoto', lt && !a.n ? 'Non la fai da ' + diff(lt[0], today) + ' giorni: l\'ultima volta ' + setText(P.ex[r.s], lt[1], lt[2]) + ', ' + longDay(lt[0], today) + '.' : 'Non ho dati ' + (a.n ? p2.label : r.p.label) + ' per il confronto.', got);
    }
    var va = m === 'carico' ? a.max[1] : sum ? a.sum : a.avg, vb = m === 'carico' ? b.max[1] : sum ? b.sum : b.avg, dd = va - vb;
    var f = function (v) { return D.u === 'ora' ? (v < 0 ? '−' : '+') + Math.abs(Math.round(v)) + ' min' : (v > 0 ? '+' : '') + val(m, v); };
    return yes(/[1-9]/.test(f(dd)) ? f(dd) : 'Pari', val(m, va) + ' ' + r.p.label + ', ' + val(m, vb) + ' ' + p2.label + (m === 'carico' ? ' (massimale stimato)' : sum ? '' : D.day ? ' (al giorno)' : ' (medie)') + '.', x);
  }

  var MODEL = { studio: 'studio', sonno_punteggio: 'sonno', sonno_ore: 'dormito', ora_a_letto: 'letto', ora_sveglia: 'sveglia', passi: 'passi', battito: 'battito', umore: 'umore', peso: 'peso', kcal_totali: 'kcal', proteine: 'proteine',
    acqua: 'acqua', palestra_sedute: 'palestra', esercizio_carico: 'carico', corsa_km: 'corsa', schermo_tempo: 'schermo', vo2max: 'vo2', stress: 'stress', abitudine: 'abitudine', data_esame: 'esame', evento_calendario: 'evento', altro: '' };

  function needsModel(P, q) {
    var r = parse(q, P);
    return !r.m && r.rest.length > 0 && !CONSIGLIO.test(flat(q)) && !r.rest.some(function (w) { return /\d/.test(w) || MUTA.test(w); });
  }

  function fromModel(P, q, v) {
    var m = isObj(v) && v.sicuro === 'si' && has(MODEL, v.misura) ? MODEL[v.misura] : '', r, a;
    if (!m || !needsModel(P, q)) return null;
    r = parse(q, P, m);
    if ((m === 'carico' || m === 'abitudine' || m === 'evento') && !r.s) return null;
    if (has(OK_OPS, m) && OK_OPS[m].split(' ').indexOf(r.op) < 0) return null;
    a = reply(P, r, q, 'modello');
    if (a.ok) a.maybe = true;
    return a.ok || a.why === 'vuoto' || a.why === 'corpo' ? a : null;
  }

  function toMac(P, q, a) {
    if (a.ok || (a.why !== 'mac' && a.why !== 'capito')) return false;
    return a.why === 'mac' || needsModel(P, q) || parse(q, P).m === 'schermo';
  }

  function phoneData(b, GYM, today) {
    if (!isObj(b) || !isObj(b.ask) || b.ask.v !== 1) return null;
    var P = JSON.parse(JSON.stringify(b.ask)), g = isObj(b.gym) ? b.gym : {}, best = isObj(g.best) ? g.best : {}, last = isObj(g.last) ? g.last : {};
    P.made = P.today; P.today = today || P.today; P.ex = {};
    P.names.schermo = Object.keys(P.by.schermo).filter(function (n) { return n !== 'telefono' && n !== 'Mac'; });
    P.names.carico = Object.keys(best).map(function (id) {
      var it = GYM.find(id, g.cat), l = isObj(last[id]) ? last[id] : null, t = null;
      (l && Array.isArray(l.s) ? l.s : []).forEach(function (x) { if (x[2] !== 1 && x[1] != null && (!t || (x[0] || 0) * (30 + x[1]) > (t[0] || 0) * (30 + t[1]))) t = x; });
      P.ex[it.name] = { u: it.time ? 's' : it.eq === 'corpo' && !best[id].kg ? 'rip' : 'kg', best: [best[id].d, best[id].kg, best[id].r], last: t ? [l.d, t[0], t[1]] : null };
      return it.name;
    });
    return P;
  }

  function ask(P, q) { q = String(q == null ? '' : q).trim().slice(0, 300); return reply(P, parse(q, P), q, 'regole'); }

  function isQuestion(text, dati) {
    var t = String(text == null ? '' : text).trim(), P, a, found;
    if (!t || t.length > 300) return false;
    if (/^ ricorda(?:ti|mi|rmi|rti)? /.test(flat(t))) return false;
    if (/\?\s*$/.test(t)) return true;
    if (!/^ (?:quant[oaie]|quando|qual[ei]?|a che ora|che ora|come ho|com e|com era|da quanto|che|cosa) /.test(flat(t))) return false;
    if (/^ (?:quant[oaie]|quando|qual[ei]?|che|cosa) \w{2,}(?:are|ere|ire|rre) /.test(flat(t))) return false;
    P = typeof dati === 'function' ? dati() : dati;
    if (!P) return false;
    a = ask(P, t); found = a.ok;

    if (/^(?:mac|corpo|vuoto|dati)$/.test(a.why)) { a = parse(t, P); a.ok = !!a.m && !a.rest.length; }

    return a.ok && (a.m !== 'evento' || a.op === 'elenco' || (found && /^ a che ora /.test(flat(t))));
  }

  function card(a) {
    if (a.ok) return { got: (a.maybe ? 'Forse intendevi: ' : '') + a.got, head: a.head, text: a.text, rows: a.rows, unknown: false,
      cover: (a.odd && !a.maybe ? 'Non conosco «' + a.odd + '», ho letto il resto. ' : '') + a.cover };
    var lost = a.why === 'capito' || a.why === 'nome';
    return { got: lost ? '' : a.got, head: '', text: a.text + (lost && a.tips.length ? ' Prova con: ' + a.tips.map(function (t) { return '«' + t + '»'; }).join(', ') + '.' : ''), rows: [], cover: '', unknown: lost };
  }
  var ASK = { M: M, OPS: OPS, PHONE_DAYS: PHONE_DAYS, parse: parse, near: near, flat: flat, pack: pack, phonePack: phonePack, forPhone: forPhone, card: card, ask: ask, needsModel: needsModel, fromModel: fromModel, toMac: toMac, MODEL: MODEL, reply: reply, isQuestion: isQuestion, phoneData: phoneData };
  if (typeof module !== 'undefined' && module.exports) module.exports = ASK;
  if (typeof window !== 'undefined') window.ASK = ASK;
})(this);
