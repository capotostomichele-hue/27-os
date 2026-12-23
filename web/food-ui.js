

(function (root, deps) {
  'use strict';

  function F() { return deps().F; }
  function L() { return deps().L; }
  function I() { return deps().I; }
  function P() { return deps().P; }

  var MEAL_ICON = { colazione: 'pasto-colazione', pranzo: 'pasto-pranzo', cena: 'pasto-cena', spuntini: 'pasto-spuntini' };

  var CF_FIELDS = [['kcal', 'Calorie (kcal) *'], ['prot', 'Proteine (g) *'], ['carb', 'Carboidrati (g) *'], ['sugar', 'di cui zuccheri (g)'],
    ['fat', 'Grassi (g) *'], ['sat', 'di cui saturi (g)'], ['fiber', 'Fibre (g)'], ['salt', 'Sale (g)']];
  var CF_KEYS = ['kcal', 'prot', 'carb', 'sugar', 'fat', 'sat', 'fiber'];
  var NOTE_OFF = 'Open Food Facts ha dati incompleti per questo prodotto: completa i valori dall\'etichetta (verranno ricordati).';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function clamp01(x) { return Math.max(0, Math.min(1, +x || 0)); }
  function pctW(p) { return (clamp01(p) * 100).toFixed(1) + '%'; }
  function ic(name, opts) { return I().ui(name, opts || null); }
  function gi(key, opts) { return I().game(key, opts || null); }

  function nf(v, dec) {
    if (!isNum(v)) return '–';
    var neg = v < 0, s = Math.abs(v).toFixed(dec || 0), p = s.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    var out = p[1] && /[1-9]/.test(p[1]) ? p[0] + ',' + p[1].replace(/0+$/, '') : p[0];
    return (neg && out !== '0' ? '−' : '') + out;
  }

  function decOf(key) {
    var n = F().NUT && F().NUT[key];
    if (key === 'omega3') return 2;
    if (key === 'kcal' || (n && n.unit === 'mg')) return 0;
    return 1;
  }
  function unitOf(key) { var n = F().NUT && F().NUT[key]; return n ? n.unit : ''; }
  function labelOf(key) { var n = F().NUT && F().NUT[key]; return n ? n.label : key; }
  function kindOf(key) { var n = F().NUT && F().NUT[key]; return n ? n.kind : 'info'; }
  function v(key, x) { return nf(x, decOf(key)); }
  function vu(key, x) { return isNum(x) ? v(key, x) + ' ' + unitOf(key) : '–'; }

  function parseIt(s) {
    var t = String(s == null ? '' : s).trim().replace(/\s/g, '');
    if (!t) return null;
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');
    t = t.replace(',', '.');
    if (!/^\d+(\.\d+)?$|^\.\d+$/.test(t)) return NaN;
    var x = parseFloat(t);
    return isFinite(x) ? x : NaN;
  }
  function mealLabel(id) {
    var ms = F().MEALS || [];
    for (var i = 0; i < ms.length; i++) if (ms[i].id === id) return ms[i].label;
    return id;
  }
  function mealIcon(id, opts) { return gi(MEAL_ICON[id] || 'nutrizione', opts); }
  function sourceLabel(f) {
    if (!f) return '';
    if (f.source === 'off') return f.edited ? 'Open Food Facts, corretto' : 'Open Food Facts';
    if (f.source === 'custom') return 'personale';
    if (f.source === 'base') return 'USDA';
    return f.cat || '';
  }
  function scaled(food, grams) {
    try { return F().scale(food && food.n ? food.n : {}, grams) || {}; } catch (e) { return {}; }
  }
  function incomplete(food) { try { return !!F().isIncomplete(food); } catch (e) { return false; } }
  function ring(done, total, cls, center) {
    var p = total ? Math.min(1, done / total) : 0, r = 22, c = 2 * Math.PI * r, dash = (c * p).toFixed(1) + ' ' + c.toFixed(1);

    return '<div class="ring ' + (cls || '') + '"><svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="' + r + '" class="ring-bg"/>' +
      (p > 0 ? '<circle cx="28" cy="28" r="' + r + '" class="ring-edge" stroke-dasharray="' + dash + '" transform="rotate(-90 28 28)"/>' : '') +
      '<circle cx="28" cy="28" r="' + r + '" class="ring-fg" stroke-dasharray="' + dash + '" transform="rotate(-90 28 28)"/></svg>' +
      '<div class="ring-txt">' + center + '</div></div>';
  }

  function view(c) {
    var A = L(), state = c.state, d = c.date, isToday = d === c.today;
    var day = safe(function () { return A.foodDay(state, d); }, null);
    var nd = safe(function () { return A.nutritionDay(state, d); }, null) || {};
    var T = safe(function () { return A.nutritionTargets(state); }, null) || F().defaultTargets();
    var ago = A.diffDays(d, c.today), sub = isToday ? 'Oggi' : ago === 1 ? 'Ieri' : ago + ' giorni fa';
    var meals = day ? day.mealsLogged : 0;
    var html = '<div class="day-head">' +
      '<button class="btn btn-icon" data-act="nprev" data-key="nprev" aria-label="Giorno precedente" title="' + (c.canBack ? 'Giorno precedente (←)' : 'Il tracking parte da qui') + '"' + (c.canBack ? '' : ' disabled') + '>' + ic('chevL') + '</button>' +
      '<div class="day-title"><h2>' + esc(A.titleIT(d)) + '</h2><p>' + sub + ' · Nutrizione</p></div>' +
      '<button class="btn btn-icon" data-act="nnext" data-key="nnext" aria-label="Giorno successivo" title="Giorno successivo (→)"' + (isToday ? ' disabled' : '') + '>' + ic('chevR') + '</button>' +
      (isToday ? '' : '<button class="btn btn-sm" data-act="ntoday" data-key="ntoday">Torna a oggi</button>') +
      '<div class="day-kpis">' + ring(meals, 4, meals >= 3 ? 'good' : '', '<b>' + meals + '</b><span>/4</span>') +
      '<div class="kpi-mini"><div class="kpi-num">' + (day ? day.count : 0) + '</div><div class="kpi-lbl">' + ((day ? day.count : 0) === 1 ? 'alimento' : 'alimenti') + '</div></div>' +
      '<button class="btn btn-primary" data-act="f-add" data-meal="" data-key="f-add-top">' + ic('plus') + 'Aggiungi cibo</button></div></div>';
    if (c.baseErr) html += '<div class="banner warn">' + ic('alert') + '<span>' + esc(c.baseErr) + '</span></div>';
    if (P()) html += pendingCard(c) + undoLine(c);
    html += hud(c, day, nd, T);
    html += '<div class="meals">' + (F().MEALS || []).map(function (m) { return mealCard(c, day, m); }).join('') + '</div>';
    html += focusCard(c, day, T);
    html += '<p class="hint">Dati nutrizionali: USDA FoodData Central (SR Legacy e FNDDS) e Open Food Facts (ODbL). Il valore di kcal e proteine scritto a mano in Oggi vince sul diario.</p>';
    return html;
  }
  function safe(fn, dflt) { try { var x = fn(); return x === undefined ? dflt : x; } catch (e) { return dflt; } }

  function hud(c, day, nd, T) {
    var tot = day ? day.totals : {};
    var kGoal = isNum(nd.kcalGoal) ? nd.kcalGoal : T.kcal, pGoal = isNum(nd.protGoal) ? nd.protGoal : T.prot;
    var kcal = isNum(nd.kcal) ? nd.kcal : null, prot = isNum(nd.prot) ? nd.prot : null;
    var html = '<section class="nut-hud" aria-label="Obiettivi del giorno"><div class="nh-main">';

    var band = isNum(nd.kcalHi), kLo = band ? nd.kcalLo : kGoal, kHi = nd.kcalHi;
    var kMax = (band ? kHi : kGoal || 1) * 1.15, kp = kcal == null ? 0 : kcal / kMax;
    var kOk = kcal != null && kGoal && kcal >= kLo && !(band && kcal > kHi), kOver = kcal != null && kGoal && kcal > (band ? kHi : kGoal * 1.10);
    var kSub = kcal == null ? 'Niente segnato' : band ? (kOver ? nf(kcal - kHi) + ' kcal sopra la fascia' : kOk ? 'nella fascia' : 'mancano ' + nf(kLo - kcal) + ' kcal') : kOver ? 'oltre il 110%: +' + nf(kcal - kGoal) + ' kcal' : kOk ? 'giornata chiusa · +' + nf(kcal - kGoal) + ' kcal' : 'mancano ' + nf(kGoal - kcal) + ' kcal';
    html += hudBar('kcal', 'Calorie', gi('kcal'), kcal == null ? '–' : nf(kcal), (band ? L().kcalGoalText(nd) : nf(kGoal)) + ' kcal', kp, kSub,
      kcal != null && kGoal && !band ? Math.round(kcal / kGoal * 100) + '%' : '', (kOk ? ' ok' : '') + (kOver ? ' over' : ''),
      band ? '<s class="nh-band" style="left:' + pctW(kLo / kMax) + ';width:' + pctW((kHi - kLo) / kMax) + '" title="Fascia del giorno: ' + L().kcalGoalText(nd) + ' kcal"></s>' :
      '<s class="nh-band" style="left:' + pctW(0.95 / 1.15) + ';width:' + pctW(0.15 / 1.15) + '" title="Macro perfetti: 95–110%"></s><s class="nh-goal" style="left:' + pctW(1 / 1.15) + '"></s>',
      srcTag(nd.kcalSource, 'kcal', tot.kcal));
    var pp = prot == null || !pGoal ? 0 : prot / pGoal, pOk = prot != null && pGoal && prot >= pGoal;
    var pSub = prot == null ? 'Niente segnato' : pOk ? 'obiettivo raggiunto' + (prot > pGoal ? ' · +' + nf(prot - pGoal) + ' g' : '') : 'mancano ' + nf(pGoal - prot) + ' g';
    html += hudBar('prot', 'Proteine', gi('proteine'), prot == null ? '–' : nf(prot, 1), nf(pGoal) + ' g', pp, pSub,
      prot != null && pGoal ? Math.round(prot / pGoal * 100) + '%' : '', pOk ? ' ok' : '', '', srcTag(nd.protSource, 'prot', tot.prot));
    html += '</div><div class="nh-macros">';
    ['carb', 'fat', 'fiber'].forEach(function (k) { html += miniBar(k, day ? tot[k] : null, T[k], day && day.unknown ? day.unknown[k] : 0); });
    html += '</div>';
    var extra = [];
    if (day) {
      ['sugar', 'sat'].forEach(function (k) {
        extra.push('<span>' + esc(labelOf(k)) + ' <b>' + vu(k, tot[k]) + '</b>' + (isNum(T[k]) ? ' <span class="muted">/ ' + (kindOf(k) === 'max' ? '≤ ' : '') + vu(k, T[k]) + '</span>' : '') + '</span>');
      });
    }

    var mealXp = 0, macroXp = 0;
    ((c.dr && c.dr.gains) || []).forEach(function (g) { if (g.kind === 'meal') mealXp += g.xp; if (g.kind === 'macro') macroXp += g.xp; });
    var chips = '';
    if (mealXp) chips += '<span class="chip gain">' + ic('xp') + ' pasti <b>+' + mealXp + '</b></span>';
    if (macroXp || nd.macroPerfect) chips += '<span class="chip gold">' + ic('star') + ' macro perfetti' + (macroXp ? ' <b>+' + macroXp + '</b>' : '') + '</span>';
    else if (kGoal && pGoal) chips += '<span class="chip">' + ic('star') + ' Macro perfetti: ' + (band ? L().kcalGoalText(nd) : nf(kGoal * 0.95) + '–' + nf(kGoal * 1.10)) + ' kcal e proteine ≥ ' + nf(pGoal) + ' g · +10 XP</span>';
    if (nd.focusOk) chips += '<span class="chip gain">' + ic('pulse') + ' focus completo</span>';
    html += '<div class="nh-foot">' + (extra.length ? '<div class="nh-extra">' + extra.join('<span class="sep">·</span>') + '</div>' : '') +
      '<div class="xp-chips">' + chips + '</div></div></section>';
    return html;
  }
  function hudBar(kind, label, icon, val, goal, p, sub, pct, cls, marks, tag) {
    return '<div class="nh-bar ' + kind + cls + '" data-nh="' + kind + '"><span class="nh-ic">' + icon + '</span><div class="nh-col">' +
      '<div class="nh-lbl"><span>' + esc(label) + ' ' + (tag || '') + '</span><b><span class="nh-val' + (val === '–' ? ' nd' : '') + '">' + val + '</span> / ' + goal + '</b></div>' +
      '<div class="bar big nh-track" role="progressbar" aria-label="' + esc(label) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(clamp01(p) * 100) + '"><i style="width:' + pctW(p) + '"></i>' + (marks || '') + '</div>' +
      '<div class="nh-sub"><span>' + esc(sub) + '</span><span>' + esc(pct) + '</span></div></div></div>';
  }

  function srcTag(src, key, diary) {
    if (src !== 'manual') return '';
    return '<span class="tag hand" title="Scritto a mano in Oggi: vince sul diario (diario: ' + esc(vu(key, isNum(diary) ? diary : 0)) + ')">a mano</span>';
  }
  function miniBar(key, value, target, unknown) {
    var kind = kindOf(key), has = isNum(target) && target > 0, p = has && isNum(value) ? value / target : 0;
    var ok = has && isNum(value) && (kind === 'max' ? value <= target : value >= target);
    var over = kind === 'max' && has && isNum(value) && value > target;
    return '<div class="nm-row' + (ok && kind !== 'info' ? ' ok' : '') + (over ? ' over' : '') + '" data-nm="' + key + '"><div class="nm-lbl"><span>' + esc(labelOf(key)) + '</span><b' + (isNum(value) ? '>' + v(key, value) : ' class="nd">–') +
      (has ? ' <span class="muted">/ ' + (kind === 'min' ? '≥ ' : kind === 'max' ? '≤ ' : '') + v(key, target) + ' ' + esc(unitOf(key)) + '</span>' : ' ' + esc(unitOf(key))) + '</b></div>' +
      '<div class="nm-bar k-' + key + '"><i style="width:' + pctW(p) + '"></i></div>' + (unknown ? '<div class="nm-warn">⚠ dato mancante per ' + unknown + (unknown === 1 ? ' alimento' : ' alimenti') + '</div>' : '') + '</div>';
  }
  function mealCard(c, day, m) {
    var ms = day && day.meals ? day.meals[m.id] : null, items = ms && ms.items ? ms.items : [];
    var yest = L().addDays(c.date, -1), yCount = 0;
    try { yCount = (F().mealEntries(c.store, yest, m.id) || []).length; } catch (e) { yCount = 0; }
    var html = '<section class="meal-card' + (items.length ? ' has' : '') + '" data-meal="' + m.id + '"><header class="meal-head">' +
      '<span class="meal-ic">' + mealIcon(m.id) + '</span><h3>' + esc(m.label) + '</h3>' +
      (items.length ? '<span class="meal-sum"><span><b>' + nf(ms.kcal) + '</b> kcal</span><span>P <b>' + nf(ms.prot, 1) + '</b> g</span></span>' : '<span class="meal-sum muted">vuoto</span>') + '</header>';
    if (items.length) {
      html += '<ul class="meal-items">' + items.map(function (it) {
        return '<li><button class="meal-item" data-act="f-entry" data-id="' + esc(it.id) + '" data-key="f-entry:' + esc(it.id) + '" title="Modifica grammi o pasto, o elimina">' +
          '<span class="mi-n" title="' + esc(it.name) + (it.brand ? ' · ' + esc(it.brand) : '') + '">' + esc(it.name) + (it.brand ? ' <span class="muted">' + esc(it.brand) + '</span>' : '') + '</span>' +
          '<span class="mi-g">' + nf(it.grams, 1) + ' g</span><span class="mi-k">' + nf(it.kcal) + ' kcal</span></button></li>';
      }).join('') + '</ul>';
    } else html += '<p class="empty">Niente segnato.</p>';
    html += '<div class="meal-acts"><button class="btn btn-sm" data-act="f-add" data-meal="' + m.id + '" data-key="f-add:' + m.id + '">' + ic('plus') + 'Aggiungi</button>' +
      (yCount ? '<button class="btn btn-sm btn-ghost" data-act="f-repeat" data-meal="' + m.id + '" data-key="f-repeat:' + m.id + '" title="Copia ' + yCount + (yCount === 1 ? ' alimento' : ' alimenti') + ' di ' + esc(m.label.toLowerCase()) + ' di ieri">' + ic('refresh') + 'Ripeti ieri</button>' : '') + '</div></section>';
    return html;
  }

  function focusCard(c, day, T) {
    var keys = F().FOCUS_KEYS || [], ok = 0;
    var rows = keys.map(function (k) {
      var fs = day && day.focus ? day.focus[k] : null;
      var val = fs ? fs.value : (day ? day.totals[k] : 0), tgt = fs && isNum(fs.target) ? fs.target : T[k], kind = fs ? fs.kind : kindOf(k);
      var good = fs ? !!fs.ok : (kind === 'max' && day ? (val || 0) <= tgt : false);
      if (good) ok++;
      var p = isNum(tgt) && tgt > 0 ? (val || 0) / tgt : 0, unk = fs ? fs.unknown : (day && day.unknown ? day.unknown[k] || 0 : 0);
      return '<div class="fz-row' + (good ? ' ok' : '') + (kind === 'max' && p > 1 ? ' over' : '') + '" data-fz="' + k + '">' +
        '<span class="fz-l">' + esc(labelOf(k)) + (kind === 'max' ? ' <span class="tag max">max</span>' : '') + '</span>' +
        '<span class="fz-bar' + (kind === 'max' ? ' max' : '') + '"><i style="width:' + pctW(p) + '"></i></span>' +
        '<span class="fz-v">' + v(k, val || 0) + ' <span class="muted">/ ' + (kind === 'max' ? '≤ ' : '') + v(k, tgt) + ' ' + esc(unitOf(k)) + '</span></span>' +
        (unk ? '<span class="fz-warn">⚠ dato mancante per ' + unk + (unk === 1 ? ' alimento' : ' alimenti') + '</span>' : '') + '</div>';
    }).join('');
    var micro = (F().NUTRIENTS || []).filter(function (n) { return n.group === 'micro'; });
    var mrows = micro.map(function (n) {
      var val = day ? day.totals[n.key] : null, unk = day && day.unknown ? day.unknown[n.key] || 0 : 0;
      return miniBar(n.key, isNum(val) ? val : null, T[n.key], unk);
    }).join('');
    return '<section class="card focus-card"><h3>' + gi('integratori') + ' Micronutrienti <span class="muted">' + ok + '/' + keys.length + '</span>' +
      (day && day.focusOk ? ' <span class="chip gain">' + ic('star') + ' tutti ≥ 100%</span>' : '') + '</h3>' +
      '<div class="fz-list">' + rows + '</div>' +
      '<details class="micro-more" data-act="f-micro"' + (c.microOpen ? ' open' : '') + '><summary>Altri micro</summary><div class="nm-grid">' + mrows + '</div></details>' +
      (day ? '' : '<p class="hint">Nessun alimento segnato in questo giorno.</p>') + '</section>';
  }

  function sheet(c) {
    var fs = c.fs;
    if (!fs) return '';
    var body = fs.view === 'food' ? foodSheet(c) : fs.view === 'custom' ? customForm(c) : fs.view === 'entry' ? entrySheet(c) : addSheet(c);
    return '<div class="sheet-back" data-act="f-close"></div><div class="sheet-card sv-' + esc(fs.view) + '" role="dialog" aria-modal="true" aria-labelledby="fsTitle">' + body + '</div>';
  }
  function sheetHead(title, sub, back) {
    return '<header class="sheet-head">' + (back ? '<button class="btn btn-icon btn-ghost" data-act="f-back" data-key="f-back" aria-label="Indietro" title="Indietro">' + ic('chevL') + '</button>' : '') +
      '<div class="sheet-title"><h2 id="fsTitle">' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' +
      '<button class="btn btn-icon btn-ghost" data-act="f-close" data-key="f-close" aria-label="Chiudi" title="Chiudi (Esc)">' + ic('x') + '</button></header>';
  }
  function mealChips(sel, act) {
    return '<div class="meal-chips" role="radiogroup" aria-label="Pasto">' + (F().MEALS || []).map(function (m) {
      var on = m.id === sel;
      return '<button class="mchip' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-act="' + act + '" data-meal="' + m.id + '" data-key="' + act + ':' + m.id + '">' + mealIcon(m.id) + '<span>' + esc(m.label) + '</span></button>';
    }).join('') + '</div>';
  }

  function phraseBox(c) {
    var fs = c.fs, ph = fs.ph || { text: '', rows: [], skipped: [] };
    var html = '<section class="fp" aria-label="Pasto a frase"><label class="dl" for="fsP">Scrivi cosa hai mangiato</label>' +
      '<div class="fp-line"><input type="text" id="fsP" data-act="f-p" data-key="f-p" maxlength="300" value="' + esc(ph.text) + '" placeholder="es. 3 uova, 100 g di pane e una mela" autocomplete="off" spellcheck="false">' +
      '<button class="btn" data-act="f-pread" data-key="f-pread"' + (ph.busy ? ' disabled' : '') + '>' + (ph.busy ? 'Leggo…' : 'Leggi') + '</button></div>';
    if (ph.busy) html += '<p class="status-line muted" role="status">Chiedo al modello linguistico le parti che non capisco…</p>';
    if (ph.msg) html += '<p class="status-line ' + (ph.msg.kind === 'err' ? 'err' : 'muted') + '" role="status">' + esc(ph.msg.text) + '</p>';
    if (ph.rows.length) html += '<ul class="fp-rows">' + ph.rows.map(function (r, i) { return phraseRow(c, r, i, ph.open === i); }).join('') + '</ul>';
    if (ph.skipped && ph.skipped.length) html += '<p class="hint">Lasciati fuori: ' + ph.skipped.map(function (s) { return '«' + esc(s) + '»'; }).join(', ') + '.</p>';
    if (ph.rows.length) html += '<div id="fpFoot" class="fp-foot">' + phraseFoot(fs) + '</div>';
    return html + undoLine(c) + '</section>';
  }
  function phraseRow(c, r, i, open) {
    var ask = r.state === 'quale' ? 'Quale?' : r.state === 'niente' ? 'Non trovato: scegli tu.' : r.state === 'grammi' ? 'Mancano i grammi.' : '';
    var name = r.food ? esc(r.food.name) + (r.food.brand ? ' <span class="muted">' + esc(r.food.brand) + '</span>' : '') : '«' + esc(r.name) + '»';
    var said = r.raw && F().normalize(r.raw) !== F().normalize(r.food ? r.food.name : r.name) ? 'da «' + esc(r.raw) + '»' : '';
    var lbl = r.food ? r.food.name : r.name;
    var html = '<li class="fp-row' + (r.state === 'ok' ? '' : ' todo') + '"><div class="fp-n"><b>' + name + '</b>' +
      (said || ask ? '<span class="fp-s">' + (ask ? '<strong>' + ask + '</strong> ' : '') + said + '</span>' : '') + '</div>' +
      '<label class="fp-g"><input type="text" inputmode="decimal" autocomplete="off" data-act="f-pg" data-i="' + i + '" data-key="f-pg:' + i + '" value="' + (isNum(r.grams) ? esc(nf(r.grams, 1)) : '') + '" placeholder="–" aria-label="Grammi di ' + esc(lbl) + '"> g</label>' +
      '<span class="fp-k" id="fpK' + i + '">' + phraseKcal(r) + '</span><div class="fp-b">';
    if (r.alt) html += '<button class="btn btn-ghost" data-act="f-palt" data-i="' + i + '" data-key="f-palt:' + i + '" title="' + esc(r.alt.name) + '" aria-label="Usa invece ' + esc(r.alt.name) + '">' + (/\bcrud[oaie]\b/i.test(r.alt.name) ? 'crudo' : 'cotto') + '</button>';
    html += '<button class="btn btn-ghost" data-act="f-pchange" data-i="' + i + '" data-key="f-pchange:' + i + '" aria-expanded="' + !!open + '" aria-label="Cambia ' + esc(lbl) + '">cambia</button>' +
      '<button class="btn btn-ghost" data-act="f-pdel" data-i="' + i + '" data-key="f-pdel:' + i + '" aria-label="Togli ' + esc(lbl) + '">togli</button></div>';
    if (open) html += '<div class="fp-opt"><input type="text" data-act="f-psq" data-key="f-psq" value="' + esc(c.fs.ph.q || '') + '" placeholder="Cerca un altro alimento" aria-label="Cerca un altro alimento per ' + esc(lbl) + '" autocomplete="off" spellcheck="false"><div id="fpOpt">' + phraseOptions(c, i) + '</div></div>';
    else if (r.state === 'quale') html += '<div class="fp-opt">' + optList(r.options.slice(0, 4), i) + '</div>';
    return html + '</li>';
  }
  function optList(list, i) {
    return '<div class="fi-list">' + list.map(function (f) {
      return '<button class="fi" data-act="f-pset" data-i="' + i + '" data-food="' + esc(f.id) + '" data-key="f-pset:' + i + ':' + esc(f.id) + '"><span class="fi-main"><span class="fi-n">' + esc(f.name) + '</span><span class="fi-s">' +
        esc([f.brand, sourceLabel(f)].filter(Boolean).join(' · ')) + '</span></span><span class="fi-k">' + per100(f) + '<span class="muted"> /100 g</span></span></button>';
    }).join('') + '</div>';
  }

  function phraseOptions(c, i) {
    var ph = c.fs.ph, r = ph && ph.rows[i], q = String(ph && ph.q || '').trim();
    if (!r) return '';
    var list = (q ? safe(function () { return F().search(c.base, c.store, q, 12); }, []) : r.options).filter(function (f) { return !r.food || f.id !== r.food.id; });
    return list.length ? optList(list, i) : '<p class="empty">' + (q ? 'Nessun alimento trovato per «' + esc(q) + '».' : 'Nessun altro risultato: scrivi un nome qui sopra.') + '</p>';
  }
  function phraseKcal(r) {
    return (r.state !== 'ok' ? '–' : isNum(r.kcal) ? nf(r.kcal) + ' kcal' : 'kcal non note') + (r.est ? ' <span class="tag" title="I grammi sono una stima: controllali">stima</span>' : '');
  }
  function phraseFoot(fs) {
    var rows = fs.ph.rows, ok = rows.filter(function (r) { return r.state === 'ok'; }), left = rows.length - ok.length, unk = 0;
    var tot = ok.reduce(function (t, r) { if (!isNum(r.kcal)) { unk++; return t; } return t + r.kcal; }, 0);
    return '<span>' + (ok.length ? '<b>' + (unk ? 'almeno ' : '') + nf(tot) + ' kcal</b>' : '') + (left ? ' <span class="muted">' + (left === 1 ? 'Una riga incompleta: non si aggiunge.' : left + ' righe incomplete: non si aggiungono.') + '</span>' : '') + '</span>' +
      '<button class="btn btn-primary" data-act="f-padd" data-key="f-padd"' + (ok.length ? '' : ' disabled') + '>' + ic('plus') + 'Aggiungi a ' + esc(mealLabel(fs.meal).toLowerCase()) + '</button>';
  }
  function undoLine(c) {
    var u = c.undo;
    if (!u) return '';
    return '<p class="fp-undo" role="status"><span>' + (u.ids.length === 1 ? 'Aggiunto 1 alimento' : 'Aggiunti ' + u.ids.length + ' alimenti') + ' a ' + esc(mealLabel(u.meal).toLowerCase()) + (u.date === c.today ? '' : ' del ' + esc(L().shortIT(u.date))) + '.</span>' +
      '<button class="btn" data-act="f-pundo" data-key="f-pundo">Annulla</button></p>';
  }

  function pendingCard(c) {
    var list = c.pending || [];
    if (!list.length) return '';
    return '<section class="card fp-pend" data-sec="pasti-telefono"><h3>' + gi('nutrizione') + ' Dal telefono</h3><ul class="fp-rows">' + list.map(function (p) {
      var rows = P().pendingRows(p, c.base, c.store), ready = P().pendingReady(p, c.base, c.store), k = esc(p.id);
      return '<li class="fp-row"><div class="fp-n"><b>' + esc(mealLabel(p.meal)) + ', ' + dateSub(c, p.date) + '</b><span class="fp-s">' + (rows.length ? esc(P().summary(rows)) : '«' + esc(p.text) + '» non capito') + '</span></div><div class="fp-b">' +
        '<button class="btn" data-act="f-popen" data-id="' + k + '" data-key="f-popen:' + k + '">' + (ready ? 'Controlla e aggiungi' : 'Completa') + '</button>' +
        '<button class="btn btn-ghost" data-act="f-pdrop" data-id="' + k + '" data-key="f-pdrop:' + k + '">Scarta</button></div></li>';
    }).join('') + '</ul></section>';
  }
  function dateSub(c, d) { return d === c.today ? 'oggi' : esc(L().titleIT(d).toLowerCase()); }
  function addSheet(c) {
    var fs = c.fs;
    var html = sheetHead('Aggiungi a ' + esc(mealLabel(fs.meal).toLowerCase()), dateSub(c, fs.date), false);
    html += mealChips(fs.meal, 'f-meal');
    if (P()) html += phraseBox(c);
    html += '<div class="fs-search">' + ic('search') + '<input type="text" id="fsQ" data-act="f-q" data-key="f-q" value="' + esc(fs.q || '') + '" placeholder="Cerca un alimento (es. avena, petto di pollo)" aria-label="Cerca un alimento" autocomplete="off" spellcheck="false"></div>';
    html += '<div id="fsResults" class="fs-results">' + addResults(c) + '</div>';
    html += '<section class="fs-online"><h4 class="sub-h">Open Food Facts</h4>' +
      '<div class="fs-line"><button class="btn btn-sm" data-act="f-off" data-key="f-off"' + (fs.offBusy ? ' disabled' : '') + '>' + ic('link') + (fs.offBusy ? 'Cerco…' : 'Cerca online il nome scritto') + '</button>' +
      '<span class="muted">prodotti confezionati, con marca</span></div>' +
      '<div class="fs-line"><input type="text" id="fsCode" data-act="f-code" data-key="f-code" inputmode="numeric" value="' + esc(fs.code || '') + '" placeholder="Codice a barre (le cifre sotto le barre)" aria-label="Codice a barre" autocomplete="off">' +
      '<button class="btn btn-sm" data-act="f-barcode" data-key="f-barcode"' + (fs.offBusy ? ' disabled' : '') + '>Cerca codice</button></div>' +
      (fs.offMsg ? '<p class="status-line ' + (fs.offMsg.kind === 'err' ? 'err' : 'muted') + '">' + esc(fs.offMsg.text) + '</p>' : '') +
      (fs.notFound ? '<button class="btn btn-sm btn-primary" data-act="f-newcode" data-code="' + esc(fs.notFound) + '" data-key="f-newcode">' + ic('plus') + 'Crea alimento con questo codice</button>' : '') +
      '</section><div class="fs-line end"><button class="btn btn-sm btn-ghost" data-act="f-new" data-key="f-new">' + ic('plus') + 'Nuovo alimento personale</button></div>';
    return html;
  }

  function addResults(c) {
    var fs = c.fs, q = String(fs.q || '').trim(), html = '', Fd = F();
    if (q) {
      var list = safe(function () { return Fd.search(c.base, c.store, q, 30); }, []);
      html += section('Alimenti', list.length ? '<div class="fi-list">' + list.map(function (f) { return foodItem(f); }).join('') + '</div>'
        : '<p class="empty">Nessun alimento trovato per «' + esc(q) + '». Prova «Cerca online» o crea un alimento personale.</p>');
    } else {
      var rec = safe(function () { return Fd.recent(c.store, c.base, 8); }, []), fr = safe(function () { return Fd.frequent(c.store, c.base, 8); }, []);
      var mine = safe(function () { return Fd.customFoods(c.store); }, []);
      if (rec.length) html += section('Recenti', '<div class="fi-list">' + rec.map(function (r) { return quickItem(r, fs.meal); }).join('') + '</div>');
      if (fr.length) html += section('Più usati', '<div class="fi-list">' + fr.map(function (r) { return quickItem(r, fs.meal); }).join('') + '</div>');
      if (mine.length) html += section('Personali', '<div class="fi-list">' + mine.map(function (f) { return foodItem(f); }).join('') + '</div>');
      if (!rec.length && !mine.length) html += '<p class="empty">Scrivi il nome di un alimento: ' + (c.base && c.base.length ? c.base.length + ' alimenti base (USDA) con nomi italiani, ' : '') + 'i tuoi alimenti personali e, online, Open Food Facts.</p>';
    }
    if (fs.offList && fs.offList.length) {
      html += section('Open Food Facts' + (fs.offQ ? ' · «' + esc(fs.offQ) + '»' : ''), '<div class="fi-list">' + fs.offList.map(function (f) { return foodItem(f); }).join('') + '</div>');
    }
    return html;
  }
  function section(title, body) { return '<div class="fs-sec"><h4 class="sub-h">' + title + '</h4>' + body + '</div>'; }
  function per100(f) {
    var n = (f && f.n) || {};
    return (isNum(n.kcal) ? nf(n.kcal) + ' kcal' : '? kcal') + ' · P ' + (isNum(n.prot) ? nf(n.prot, 1) : '?') + ' g';
  }
  function foodItem(f) {
    var sub = [f.brand, sourceLabel(f)].filter(Boolean).join(' · ');
    return '<button class="fi" data-act="f-pick" data-food="' + esc(f.id) + '" data-key="f-pick:' + esc(f.id) + '">' +
      '<span class="fi-main"><span class="fi-n">' + esc(f.name) + '</span>' + (sub ? '<span class="fi-s">' + esc(sub) + '</span>' : '') + '</span>' +
      (incomplete(f) ? '<span class="tag warn">valori da completare</span>' : '') +
      '<span class="fi-k">' + per100(f) + '<span class="muted"> /100 g</span></span><span class="fi-go">' + ic('chevR') + '</span></button>';
  }

  function quickItem(r, meal) {
    var f = r.food, g = isNum(r.lastGrams) && r.lastGrams > 0 ? r.lastGrams : 100;
    var k = scaled(f, g).kcal;
    return '<div class="fi-row"><button class="fi quick" data-act="f-quick" data-food="' + esc(f.id) + '" data-g="' + g + '" data-key="f-quick:' + esc(f.id) + '" title="Aggiungi ' + nf(g, 1) + ' g a ' + esc(mealLabel(meal).toLowerCase()) + '">' +
      '<span class="fi-main"><span class="fi-n">' + esc(f.name) + '</span><span class="fi-s">' + esc([f.brand, r.count ? r.count + (r.count === 1 ? ' volta' : ' volte') : ''].filter(Boolean).join(' · ')) + '</span></span>' +
      '<span class="fi-k">' + (isNum(k) ? nf(k) + ' kcal' : '') + '</span><span class="fi-add">+ ' + nf(g, 1) + ' g</span></button>' +
      '<button class="btn btn-icon btn-ghost fi-more" data-act="f-pick" data-food="' + esc(f.id) + '" data-g="' + g + '" data-key="f-more:' + esc(f.id) + '" aria-label="Scegli i grammi di ' + esc(f.name) + '" title="Scegli i grammi">' + ic('chevR') + '</button></div>';
  }
  function foodSheet(c) {
    var fs = c.fs, f = fs.food || { n: {} }, n = f.n || {};
    var por = (Array.isArray(f.por) ? f.por : []).filter(function (p) { return Array.isArray(p) && isNum(p[1]) && p[1] > 0; }).concat([['100 g', 100]]);
    var html = sheetHead(esc(f.name), esc([f.brand, sourceLabel(f)].filter(Boolean).join(' · ')) + ' · ' + dateSub(c, fs.date), true);
    html += '<p class="fs-100">Per 100 g: <b>' + vu('kcal', n.kcal) + '</b> · P ' + vu('prot', n.prot) + ' · C ' + vu('carb', n.carb) + ' · G ' + vu('fat', n.fat) + '</p>';
    html += '<div class="fs-grams"><label class="dl" for="fsG">Grammi</label><input type="text" id="fsG" data-act="f-g" data-key="f-g" inputmode="decimal" autocomplete="off" value="' + esc(fs.grams == null ? '' : nf(fs.grams, 1)) + '" aria-label="Grammi">' +
      '<div class="por-chips">' + por.map(function (p) {
        return '<button class="chip por" data-act="f-por" data-g="' + p[1] + '" data-key="f-por:' + p[1] + '">' + esc(p[0]) + (p[0] === '100 g' ? '' : ' (' + nf(p[1], 1) + ' g)') + '</button>';
      }).join('') + '</div></div>';
    html += mealChips(fs.meal, 'f-meal');
    html += '<div class="fs-prev" id="fsPrev">' + preview(f, fs.grams) + '</div>';
    if (incomplete(f)) html += '<p class="status-line err">' + ic('alert') + ' Valori incompleti: premi «Modifica valori» e copiali dall\'etichetta.</p>';
    html += '<div class="fs-line end">' +
      (f.source !== 'base' ? '<button class="btn btn-sm" data-act="f-editfood" data-key="f-editfood">' + ic('note') + 'Modifica valori</button>' : '') +
      (f.source === 'custom' ? '<button class="btn btn-sm btn-danger" data-act="f-delfood" data-key="f-delfood">' + ic('trash') + (fs.armed ? 'Sicuro? Premi di nuovo' : 'Elimina alimento') + '</button>' : '') +
      '<button class="btn btn-primary" data-act="f-addentry" data-key="f-addentry">' + ic('plus') + 'Aggiungi a ' + esc(mealLabel(fs.meal).toLowerCase()) + '</button></div>';
    return html;
  }

  function preview(food, grams) {
    var g = isNum(grams) && grams > 0 ? grams : 0, s = scaled(food, g);
    var cell = function (k, lbl) { return '<div class="pv-c"><span>' + lbl + '</span><b>' + (isNum(s[k]) ? v(k, s[k]) : '–') + '</b><i>' + esc(unitOf(k)) + '</i></div>'; };
    return '<div class="pv-big"><b>' + (isNum(s.kcal) ? nf(s.kcal) : '–') + '</b> kcal<span class="muted"> · ' + nf(g, 1) + ' g</span></div><div class="pv-row">' +
      cell('prot', 'Proteine') + cell('carb', 'Carboidrati') + cell('fat', 'Grassi') + cell('fiber', 'Fibre') + '</div>';
  }
  function customForm(c) {
    var fs = c.fs, ex = fs.existing || null, n = (ex && ex.n) || {}, pre = fs.prefill || {};
    var val = function (k) {
      if (pre[k] != null) return pre[k];
      if (k === 'salt') return isNum(n.na) ? nf(Math.round(n.na / 400 * 100) / 100, 2) : '';
      return isNum(n[k]) ? nf(Math.round(n[k] * 100) / 100, 2) : '';
    };
    var por0 = ex && Array.isArray(ex.por) && ex.por[0] ? ex.por[0] : null;
    var code = (ex && ex.barcode) || fs.barcode || '';
    var html = sheetHead(ex ? 'Modifica valori' : 'Nuovo alimento', ex ? esc(ex.name) : 'personale, valori per 100 g', true);
    if (fs.note) html += '<p class="status-line warnl">' + ic('alert') + ' ' + esc(fs.note) + '</p>';
    html += '<div class="cf-grid">' +
      cfIn('cfName', 'Nome *', pre.name != null ? pre.name : (ex ? ex.name : ''), 'text', 'cf-wide') +
      cfIn('cfBrand', 'Marca (facoltativa)', pre.brand != null ? pre.brand : (ex ? ex.brand || '' : ''), 'text') +
      cfIn('cfCode', 'Codice a barre (facoltativo)', code, 'numeric', '', !!ex) + '</div>';
    html += '<h4 class="sub-h">Valori per 100 g (dall\'etichetta)</h4><div class="cf-grid">' + CF_FIELDS.map(function (x) {
      return '<label class="field"><span class="lbl">' + esc(x[1]) + '</span><input type="text" inputmode="decimal" data-cf="' + x[0] + '" data-key="cf:' + x[0] + '" value="' + esc(val(x[0])) + '" autocomplete="off"></label>';
    }).join('') + '</div>';
    html += '<h4 class="sub-h">Porzione (facoltativa)</h4><div class="cf-grid">' +
      cfIn('cfPn', 'Nome, es. 1 vasetto', pre.pn != null ? pre.pn : (por0 ? por0[0] : ''), 'text') +
      cfIn('cfPg', 'Grammi', pre.pg != null ? pre.pg : (por0 ? nf(por0[1], 1) : ''), 'decimal') + '</div>';
    if (fs.err) html += '<p class="status-line err">' + esc(fs.err) + '</p>';
    html += '<div class="fs-line end"><button class="btn btn-sm btn-ghost" data-act="f-back" data-key="f-cancel">Annulla</button>' +
      '<button class="btn btn-primary" data-act="f-cfsave" data-key="f-cfsave">' + ic('check') + (ex ? 'Salva valori' : 'Salva alimento') + '</button></div>';
    return html;
  }
  function cfIn(id, label, value, mode, cls, disabled) {
    return '<label class="field' + (cls ? ' ' + cls : '') + '"><span class="lbl">' + esc(label) + '</span><input type="text" id="' + id + '" data-key="' + id + '"' +
      (mode === 'text' ? '' : ' inputmode="' + mode + '"') + ' value="' + esc(value == null ? '' : value) + '" autocomplete="off"' + (disabled ? ' disabled' : '') + '></label>';
  }

  function readCustomForm(root) {
    var q = function (sel) { return root.querySelector(sel); };
    var get = function (id) { var el = q('#' + id); return el ? el.value : ''; };
    var vals = {}, bad = [];
    Array.prototype.forEach.call(root.querySelectorAll('[data-cf]'), function (el) {
      var k = el.getAttribute('data-cf'), x = parseIt(el.value);
      if (x === null) return;
      if (isNaN(x)) { bad.push(k); return; }
      vals[k] = x;
    });
    var pg = parseIt(get('cfPg')), pn = get('cfPn').trim();
    var prefill = { name: get('cfName'), brand: get('cfBrand'), pn: get('cfPn'), pg: get('cfPg') };
    Array.prototype.forEach.call(root.querySelectorAll('[data-cf]'), function (el) { prefill[el.getAttribute('data-cf')] = el.value; });
    return { name: get('cfName').trim(), brand: get('cfBrand').trim(), barcode: get('cfCode').replace(/\D/g, ''), vals: vals, bad: bad,
      por: pn && isNum(pg) && pg > 0 ? [pn, pg] : null, prefill: prefill,
      missing: (F().REQUIRED || ['kcal', 'prot', 'carb', 'fat']).filter(function (k) { return !isNum(vals[k]); }) };
  }

  function mergeValues(oldN, vals) {
    var n = {};
    Object.keys(oldN || {}).forEach(function (k) { n[k] = oldN[k]; });
    CF_KEYS.forEach(function (k) { if (isNum(vals[k])) n[k] = vals[k]; else delete n[k]; });
    if (isNum(vals.salt)) n.na = vals.salt * 400; else delete n.na;
    return n;
  }
  function entrySheet(c) {
    var fs = c.fs, e = fs.entry || {}, f = fs.food || { n: e.n100 || {}, por: [] };
    var food = { n: e.n100 || {}, por: f.por || [] };
    var por = (Array.isArray(food.por) ? food.por : []).filter(function (p) { return Array.isArray(p) && isNum(p[1]) && p[1] > 0; }).concat([['100 g', 100]]);
    var html = sheetHead(esc(e.name || 'Voce'), esc([e.brand, mealLabel(e.meal), e.time ? 'alle ' + e.time : ''].filter(Boolean).join(' · ')) + ' · ' + dateSub(c, e.date || fs.date), false);
    html += '<div class="fs-grams"><label class="dl" for="feG">Grammi</label><input type="text" id="feG" data-act="f-eg" data-key="f-eg" inputmode="decimal" autocomplete="off" value="' + esc(fs.grams == null ? '' : nf(fs.grams, 1)) + '" aria-label="Grammi">' +
      '<div class="por-chips">' + por.map(function (p) {
        return '<button class="chip por" data-act="f-epor" data-g="' + p[1] + '" data-key="f-epor:' + p[1] + '">' + esc(p[0]) + (p[0] === '100 g' ? '' : ' (' + nf(p[1], 1) + ' g)') + '</button>';
      }).join('') + '</div></div>';
    html += mealChips(fs.meal, 'f-emeal');
    html += '<div class="fs-prev" id="fsPrev">' + preview(food, fs.grams) + '</div>';
    if (fs.err) html += '<p class="status-line err">' + esc(fs.err) + '</p>';
    html += '<p class="hint">I valori sono quelli di quando l\'hai aggiunto: cambiare l\'alimento non cambia lo storico.</p>';
    html += '<div class="fs-line end"><button class="btn btn-sm btn-danger" data-act="f-edel" data-key="f-edel">' + ic('trash') + (fs.armed ? 'Sicuro? Premi di nuovo' : 'Elimina') + '</button>' +
      '<button class="btn btn-sm btn-ghost" data-act="f-close" data-key="f-ecancel">Annulla</button>' +
      '<button class="btn btn-primary" data-act="f-esave" data-key="f-esave">' + ic('check') + 'Salva</button></div>';
    return html;
  }

  function settings(c) {
    return targetsSection(c) + foodsSection(c) + backupSection(c);
  }
  function msgLine(m) { return m ? '<p class="status-line ' + (m.kind === 'ok' ? 'ok' : m.kind === 'muted' ? 'muted' : 'err') + '">' + esc(m.text) + '</p>' : ''; }
  function targetsSection(c) {

    var A = L(), kDay = c.today > A.OS_START ? c.today : A.OS_START;
    var T = safe(function () { return A.nutritionTargets(c.state, kDay); }, null) || F().defaultTargets(), D = F().defaultTargets();
    D.kcal = A.FASE_KCAL;
    var main = (F().MACRO_KEYS || []).concat(F().FOCUS_KEYS || []);
    var others = (F().KEYS || []).filter(function (k) { return main.indexOf(k) < 0; });
    var row = function (k) {
      var kind = kindOf(k), changedV = T[k] !== D[k];
      return '<label class="field tgt' + (changedV ? ' changed' : '') + '"><span class="lbl">' + esc(labelOf(k)) + ' <span class="muted">' + (k === 'kcal' ? '± ' + A.KCAL_BAND + ' ' : kind === 'min' ? '≥ ' : kind === 'max' ? '≤ ' : '') + esc(unitOf(k)) + '</span></span>' +
        '<input type="text" inputmode="decimal" data-act="f-target" data-k="' + k + '" data-key="f-target:' + k + '" value="' + (isNum(T[k]) ? String(Math.round(T[k] * 1000) / 1000).replace('.', ',') : '') + '" placeholder="' + (isNum(D[k]) ? String(D[k]).replace('.', ',') : 'nessuno') + '" aria-label="Obiettivo ' + esc(labelOf(k)) + '" autocomplete="off"></label>';
    };
    return '<div class="set-section" id="set-nutrizione"><h3>' + gi('nutrizione') + ' Nutrizione: obiettivi</h3><div class="card">' +
      msgLine(c.msg && c.msg.tgt) +
      '<div class="tgt-grid">' + main.map(row).join('') + '</div>' +
      '<details class="micro-more"><summary>Altri obiettivi (micro)</summary><div class="tgt-grid">' + others.map(row).join('') + '</div></details>' +
      '<div class="rowline"><button class="btn btn-sm" data-act="f-target-reset" data-key="f-target-reset">' + ic('restore') + 'Ripristina predefiniti</button></div>' +
      '<p class="hint">I predefiniti sono i valori di riferimento europei per un adulto medio, non un consiglio per te. Kcal e proteine sono anche gli obiettivi delle abitudini «Kcal» e «Proteine» (si cambiano solo qui). Le kcal sono una fascia: il numero ± ' + A.KCAL_BAND + '. Vuoto = predefinito.</p></div></div>';
  }
  function foodsSection(c) {
    var list = safe(function () { return F().customFoods(c.store); }, []);
    var html = '<div class="set-section" id="set-alimenti"><h3>' + gi('proteine') + ' Alimenti personali' +
      '<button class="btn btn-sm" data-act="f-snew" data-key="f-snew">' + ic('plus') + 'Nuovo alimento</button></h3><div class="card">' + msgLine(c.msg && c.msg.foods);
    if (!list.length) html += '<p class="empty">Nessun alimento personale. Si creano dal pannello «Aggiungi cibo» o qui.</p>';
    list.forEach(function (f) {
      var ask = c.delAsk === f.id;
      html += '<div class="rowline food-row' + (ask ? ' ask' : '') + '"><span class="grow"><b>' + esc(f.name) + '</b>' + (f.brand ? ' <span class="muted">' + esc(f.brand) + '</span>' : '') +
        ' <span class="tag">' + esc(sourceLabel(f)) + '</span>' + (f.barcode ? ' <span class="muted">' + esc(f.barcode) + '</span>' : '') +
        '<br><span class="muted">' + per100(f) + ' /100 g</span></span>' +
        (ask ? '<span>Eliminare? Le voci già segnate restano.</span><button class="btn btn-sm btn-danger" data-act="f-sdel-ok" data-food="' + esc(f.id) + '" data-key="f-sdel-ok">Sì, elimina</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="f-sdel-cancel" data-key="f-sdel-cancel">Annulla</button>'
          : '<button class="btn btn-sm" data-act="f-sedit" data-food="' + esc(f.id) + '" data-key="f-sedit:' + esc(f.id) + '">' + ic('note') + 'Modifica</button>' +
          '<button class="btn btn-sm btn-danger" data-act="f-sdel" data-food="' + esc(f.id) + '" data-key="f-sdel:' + esc(f.id) + '">' + ic('trash') + 'Elimina</button>') + '</div>';
    });
    return html + '<p class="hint">Valori per 100 g dall\'etichetta. I prodotti di Open Food Facts completati a mano restano qui come «corretti».</p></div></div>';
  }
  function backupSection(c) {
    var html = '<div class="set-section" id="set-food-backup"><h3>' + ic('backup') + ' Copie del diario</h3><div class="card">';
    if (!c.native) return html + '<p class="status-line muted">Le copie automatiche del diario (food.json) ci sono solo nell\'app Mac.</p></div></div>';
    html += msgLine(c.msg && c.msg.bak);
    var list = c.backups || [];
    if (c.backups == null) html += '<p class="empty">Carico l\'elenco…</p>';
    else if (!list.length) html += '<p class="empty">Nessuna copia ancora: la prima si fa al primo salvataggio del diario di oggi.</p>';
    list.forEach(function (b) {
      var d = b.date, lbl = d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
      if (c.restoreAsk === d) {
        html += '<div class="rowline backup-row ask"><span class="grow"><b>Ripristinare il diario del ' + lbl + '?</b> Il diario attuale resta nel file food-prima-ripristino.json.</span>' +
          '<button class="btn btn-sm btn-danger" data-act="f-restore-ok" data-date="' + esc(d) + '" data-key="f-restore-ok">Sì, ripristina</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="f-restore-cancel" data-key="f-restore-cancel">Annulla</button></div>';
      } else {
        html += '<div class="rowline backup-row"><span class="grow"><b>' + lbl + '</b>' + (d === c.today ? ' <span class="tag">oggi</span>' : '') +
          (isNum(b.size) ? ' <span class="muted">' + nf(Math.max(0.1, Math.round(b.size / 102.4) / 10), 1) + ' KB</span>' : '') + '</span>' +
          '<button class="btn btn-sm" data-act="f-restore" data-date="' + esc(d) + '" data-key="f-restore:' + esc(d) + '">' + ic('restore') + 'Ripristina</button></div>';
      }
    });
    return html + '<p class="hint">Una copia al giorno di food.json in backups/ (food-AAAA-MM-GG.json), si tengono le ultime 14.</p></div></div>';
  }

  // Last week's pace. The verdict of the phase, over two weeks, is in the phase card.
  function weightRate(weights) {
    var r = safe(function () { return F().weeklyRate(weights); }, null);
    if (!r || !isNum(r.kgPerWeek) || !isNum(r.pctPerWeek)) return '<p class="hint">Ritmo: servono almeno 8 giorni di pesate.</p>';
    var cls = Math.abs(r.pctPerWeek) <= 0.75 ? 'ok' : 'muted';
    var sign = function (x) { return (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x), 2); };
    return '<p class="status-line ' + cls + ' rate-line"><b>Ritmo ' + sign(r.kgPerWeek) + ' kg/settimana (' + sign(r.pctPerWeek) + '%)</b></p>' +
      '<p class="hint">Questo è l\'ultima settimana sola: il verdetto, su due, è nella card Fase in alto.</p>';
  }

  function weeklyCard(c) {
    var A = L(), idx = safe(function () { return A.foodOf(c.state); }, null);
    if (!idx || !idx.days || !Object.keys(idx.days).length) return '';
    var T = safe(function () { return A.nutritionTargets(c.state); }, null) || F().defaultTargets();
    var cur = A.weekRange(A.isoWeek(c.today).key).from, weeks = [];
    for (var i = 7; i >= 0; i--) {
      var k = A.isoWeek(A.addDays(cur, -7 * i)).key, r = A.weekRange(k), to = r.to < c.today ? r.to : c.today;
      var a = safe(function () { return F().rangeAverages(idx, r.from, to); }, null);
      weeks.push({ key: k, a: a, g: A.kcalOn(c.state, to) });
    }
    if (!weeks.some(function (w) { return w.a; })) return '';
    var kD = A.kcalOn(c.state, c.today), band = isNum(kD.hi), kG = kD.goal || 1, kT = band ? A.kcalGoalText(kD) : nf(kG), pG = T.prot || 1;
    var max = Math.max.apply(null, weeks.map(function (w) { return w.a ? w.a.kcal : 0; }).concat([kG * 1.15]));
    var W = c.cw && c.cw.cibo || 1096, H = 240, pl = 10, pr = 10, pt = 20, pb = 42, bw = (W - pl - pr) / weeks.length;
    var y = function (x) { return pt + (1 - x / max) * (H - pt - pb); };
    var s = '<svg class="chart" data-cw="cibo" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Calorie e proteine medie per settimana">' +
      '<defs><linearGradient id="nK" x1="0" y1="0" x2="0" y2="1" style="color:var(--a-pasto)"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity=".75"/></linearGradient>' +
      '<linearGradient id="nKok" x1="0" y1="0" x2="0" y2="1" style="color:var(--t-segno)"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity=".75"/></linearGradient></defs>' +
      '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>' +
      (band ? [kD.lo, kD.hi] : [kG]).map(function (g) { return '<line class="goal" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '"/>'; }).join('');
    weeks.forEach(function (w, i) {
      var x0 = pl + i * bw + bw * 0.2, bwi = bw * 0.6, cx = (x0 + bwi / 2).toFixed(1);
      if (w.a) {
        var okK = w.a.kcal >= (w.g.lo || 1) && !(isNum(w.g.hi) && w.a.kcal > w.g.hi), okP = w.a.prot >= pG;
        s += '<rect fill="url(#' + (okK ? 'nKok' : 'nK') + ')" x="' + x0.toFixed(1) + '" y="' + y(w.a.kcal).toFixed(1) + '" width="' + bwi.toFixed(1) + '" height="' + (y(0) - y(w.a.kcal)).toFixed(1) + '" rx="5"><title>' +
          w.key + ': media ' + nf(w.a.kcal) + ' kcal · proteine ' + nf(w.a.prot) + ' g (' + w.a.days + (w.a.days === 1 ? ' giorno' : ' giorni') + ' con diario)</title></rect>';
        s += '<text class="val" x="' + cx + '" y="' + (y(w.a.kcal) - 6).toFixed(1) + '" text-anchor="middle">' + nf(w.a.kcal) + '</text>';
        s += '<text class="prot-v' + (okP ? ' ok' : '') + '" x="' + cx + '" y="' + (H - 5) + '" text-anchor="middle">P ' + nf(w.a.prot) + '</text>';
      }
      s += '<text x="' + cx + '" y="' + (H - 21) + '" text-anchor="middle">' + w.key.slice(5) + '</text>';
    });
    s += '</svg>';
    var last = weeks[weeks.length - 1].a;
    return '<div class="card nut-week"><h3>' + gi('nutrizione') + ' Calorie e proteine per settimana</h3>' +
      '<div class="mini-tiles"><div class="mtile"><b>' + (last ? nf(last.kcal) : '–') + '</b><span>kcal medie questa settimana (obiettivo ' + kT + ')</span></div>' +
      '<div class="mtile"><b>' + (last ? nf(last.prot) + ' g' : '–') + '</b><span>proteine medie (obiettivo ' + nf(pG) + ' g)</span></div>' +
      '<div class="mtile"><b>' + (last ? last.days : 0) + '</b><span>' + ((last ? last.days : 0) === 1 ? 'giorno' : 'giorni') + ' con diario</span></div></div>' + s +
      '<p class="hint">Media dei giorni con almeno un alimento segnato. Tratteggio: ' + (band ? 'la fascia delle kcal' : 'obiettivo kcal') + '; sotto, le proteine medie (in chiaro = ≥ ' + nf(pG) + ' g); in rosso le settimane a segno con le kcal.</p></div>';
  }

  var FOODUI = {
    view: view, hud: hud, sheet: sheet, addResults: addResults, preview: preview, phraseOptions: phraseOptions, phraseKcal: phraseKcal, phraseFoot: phraseFoot,
    settings: settings,
    weightRate: weightRate, weeklyCard: weeklyCard, readCustomForm: readCustomForm, mergeValues: mergeValues,
    parseIt: parseIt, nf: nf, mealLabel: mealLabel, mealIcon: mealIcon, MEAL_ICON: MEAL_ICON, NOTE_OFF: NOTE_OFF,
    render: function (el, ctx) { if (el) el.innerHTML = view(ctx); }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = FOODUI;
  if (root) root.FOODUI = FOODUI;
})(typeof window !== 'undefined' ? window : null, function () {
  if (typeof window !== 'undefined') return { F: window.FOOD, L: window.AB, I: window.ICONS, P: window.PHRASE };
  return { F: require('./food.js'), L: require('./logic.js'), I: require('./icons.js'), P: require('./phrase.js') };
});
