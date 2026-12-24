

(function () {
  'use strict';
  var L = window.AB, G = window.GAME, I = window.ICONS, F = window.FOOD, FU = window.FOODUI;
  var MAIL = L.MAIL || { on: function () { return false; }, takeNotes: function () { return 0; } };
  var CFG = window.OS27, PROJ_NAME = CFG.project.name;

  var VIEWS = ['oggi', 'agenda', 'schermo', 'universita', 'progetto', 'allenamento', 'nutrizione', 'andamento', 'personaggio', 'impostazioni'];
  var TAB_ICON = { oggi: 'sun', agenda: 'cal', schermo: 'screen', universita: 'studio', progetto: 'project', allenamento: 'gym', nutrizione: 'fork', andamento: 'chart',
    personaggio: 'helmet', impostazioni: 'sliders' };

  var TAB_AC = { agenda: 'ink', schermo: 'ink', universita: 'studio', progetto: 'ink', allenamento: 'allen', nutrizione: 'pasto', andamento: 'ink', personaggio: 'ink' };
  var TYPE_NAME = { check: 'spunta', number: 'numero', rating: 'voto 1–5', avoid: 'da evitare', daynote: 'nota del giorno' };
  var NOTIF_NAME = {
    mattina: 'Mattina (pesata, ieri sera, girovita)',
    peso: 'Pesata se il peso di oggi è vuoto (la domenica anche il girovita)',
    giornata: 'Segna la giornata',
    sonno: 'Ora di andare a letto',
    mai2: 'Mai due volte di fila',
    riepilogo: 'Riepilogo della domenica',
    colazione: 'Colazione non segnata',
    pranzo: 'Pranzo non segnato',
    'glance-morning': 'A colpo d\'occhio (mattina)',
    'glance-evening': 'Controllo della sera',
    scadenze: 'Scadenze lunghe e documenti',
    schermo: 'Troppo tempo su un\'app di svago'
  };
  var NOTIF_HINT = {
    mattina: 'solo se manca qualcosa',
    giornata: 'solo se manca qualcosa · ricorda gli schermi',
    sonno: 'promemoria morbido, non conta nel punteggio',
    mai2: 'abitudini mancate ieri e non ancora fatte oggi',
    riepilogo: 'la domenica se non l\'hai ancora scritto, il lunedì alle 9:00 se è ancora vuoto (anche sul telefono)',
    colazione: 'solo se a colazione non hai segnato niente',
    pranzo: 'solo se a pranzo non hai segnato niente',
    'glance-morning': 'cose di oggi, in ritardo ed esame più vicino',
    'glance-evening': 'solo se restano incombenze di oggi',
    scadenze: 'il giorno del primo avviso, 30 giorni prima',
    schermo: 'da un\'ora in su, o mezz\'ora se è ben sopra la tua media'
  };
  var STRAVA_MS = 30 * 60e3, STRAVA_RATE_MS = 2 * 3600e3, STRAVA_DAYS = 14;
  var DEFAULT_PROJECT = '~/27-os';
  var FLAG_NAME = {
    timer4h: 'Cronometro studio acceso da oltre 4 ore',
    'girovita-su': 'Girovita a +' + L.fmtNum(CFG.waistAlert) + ' cm dal riferimento (una volta sola)',
    gioco: 'Gioco: nuovo capitolo e medaglie'
  };
  var TIER_NAME = { bronzo: 'Bronzo', argento: 'Argento', oro: 'Oro', diamante: 'Diamante' };
  var SOUND_NAMES = ['check', 'uncheck', 'xp', 'penalty', 'levelup', 'medal', 'shield', 'timer_start', 'timer_stop', 'fullday', 'round'];

  var state = null, game = null;
  var today0 = L.ymd();
  var ui = {
    tab: 'oggi', today: today0, date: today0, week: L.isoWeek(today0).key, editing: null, rowEdit: null,
    vault: { ok: null, msg: '', at: null }, vaultRoot: '', vaultExists: null, login: false,
    importPreview: null, notice: null, newer: false, fxAnchor: null, shakeRow: null, vacErr: '', lastTimerText: '',
    ieriOpen: false, vacEdit: null, vacEditErr: '', restoreAsk: null, stravaMsg: null, garminMsg: null, backupMsg: null,

    nDate: today0, fs: null, microOpen: false, foodMsg: {}, foodRestoreAsk: null, foodDelAsk: null,

    aDate: today0, aWeek: L.isoWeek(today0).key,

    aMonth: today0.slice(0, 7),

    focusOpen: false, focusReturn: null,

    fvPauses: 0,

    fvRound: { session: null, done: 0 },

    blkErr: '', blkReset: false,

    trAltPrev: null, planFrom: null,

    storyClosed: null,

    cw: {},

    glanceMin: false, glanceMore: {}, vitaAll: false, gQuickText: '', gQuickErr: '', agendaMsg: null, agendaAllBdays: false,

    ask: null, askLost: null, askTurn: 0,

    // University tab: the open form ('new' or an exam id, 'exchange'), its error, and the exam waiting for a second click to go.
    uniForm: null, uniFormErr: '', uniDel: false,

    draft: {}, goalOpen: null, goalErr: '', ppOpen: false, ppEdit: null, ppDel: null, ppMsg: null, faseMsg: null,

    brainAsk: false, factEdit: null, factUndo: null, factMsg: null, factsAll: false
  };

  var ext = { strava: null, stravaBusy: false, garminText: null, garminJson: null, garminErr: null, garminBusy: false,
    agent: null, agentBusy: false, backups: null, backupsBusy: false,

    agendaText: null, agendaJson: null, agendaErr: null, agendaBusy: false, agendaAgent: null, agendaAgentBusy: false,
    vault: null, vaultAt: 0, vaultBusy: false,

    hotkey: null, hotkeyBusy: false,

    fileAt: {},

    runs: null, runsBusy: false, runsAt: 0,
    garminRead: false };
  var saveTimer = null, vaultTimer = null, flushing = false, flushAgain = false, lastAttempt = 0;
  var vaultDirty = {};
  var renderQueued = false, pointerDown = false, renderAfterPointer = false;
  var typingTimer = null;

  var nut = { store: null, readErr: false, base: [], baseErr: null, badTxt: null, badSaved: false, timer: null, backups: null, backupsBusy: false };

  var gym = { store: null, badTxt: null, badSaved: false };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function nowToday() { return L.ymd(new Date()); }

  var skyAt = 0, skyStops = null;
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

  function skyTick(force) {
    if (typeof SKY === 'undefined') return;
    var now = Date.now();
    if (!force && now - skyAt < 5 * 60e3) return;
    skyAt = now;
    if (skyStops === null) skyStops = skyStopsRead() || false;
    var s = SKY.at(now, skyStops || undefined), html = document.documentElement;
    html.style.setProperty('--sky-top', s.top);
    html.style.setProperty('--sky-mid', s.mid);
    html.style.setProperty('--sky-bot', s.bot);
    html.setAttribute('data-sky', s.phase);
  }

  var glassSys = document.documentElement.classList.contains('opaco');
  var glassMq = window.matchMedia ? window.matchMedia('(prefers-reduced-transparency: reduce)') : null;
  function glassPref() { try { return localStorage.getItem('os27:vetro') === 'opaco' ? 'opaco' : 'pieno'; } catch (e) { return 'pieno'; } }
  function glassApply() {
    document.documentElement.classList.toggle('opaco', !!(glassSys || glassPref() === 'opaco' || (glassMq && glassMq.matches)));
  }
  function glassSystem(on) { glassSys = !!on; glassApply(); }
  if (glassMq) {
    if (glassMq.addEventListener) glassMq.addEventListener('change', glassApply);
    else if (glassMq.addListener) glassMq.addListener(glassApply);
  }
  glassApply();
  skyTick(true);
  function hhmm(d) { return L.pad(d.getHours()) + ':' + L.pad(d.getMinutes()); }
  function attr(h, d) { return ' data-id="' + esc(h.id) + '" data-date="' + d + '"'; }
  function errText(e) { return (e && e.message) || String(e); }
  function fmtInt(n) { return String(Math.abs(Math.round(n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function signed(n) { n = Math.round(n || 0); return (n < 0 ? '−' : '+') + fmtInt(n); }
  function ic(name, cls) { return I.ui(name, cls ? { cls: cls } : null); }
  function clamp01(x) { return Math.max(0, Math.min(1, +x || 0)); }
  function pctW(p) { return (clamp01(p) * 100).toFixed(1) + '%'; }
  function areaName(id) {
    for (var i = 0; i < L.AREAS.length; i++) if (L.AREAS[i].id === id) return L.AREAS[i].name;
    return 'Altro';
  }
  function habitIcon(h, cls) {
    return '<span class="hicon' + (cls ? ' ' + cls : '') + '" data-area="' + esc(h.area || 'none') + '">' + I.habit(h.icon || h.id) + '</span>';
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function longDate(d) { return (+d.slice(8, 10)) + ' ' + L.MESI[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4); }
  function rangeIT(a, b) {
    if (a.slice(0, 7) === b.slice(0, 7)) return (+a.slice(8)) + '–' + (+b.slice(8)) + ' ' + L.MESI[+a.slice(5, 7) - 1] + ' ' + a.slice(0, 4);
    return (+a.slice(8)) + ' ' + L.MESI[+a.slice(5, 7) - 1] + ' – ' + longDate(b);
  }
  function dmy(d) { return d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4); }
  function soundOn() { return !!(state && state.settings.sound && state.settings.sound.on); }
  function weekOf(d) { return L.isoWeek(d).key; }

  function startDate() { return L.startDateOf(state); }
  function beforeStart(d) { return L.beforeStart(state, d); }
  function minDay() { var s = startDate(); return s ? (s <= ui.today ? s : ui.today) : null; }
  function canGoBack(d) { var m = minDay(); return !m || d > m; }

  function parse(txt) {
    if (!txt) return null;
    try { var o = JSON.parse(txt); return o && typeof o === 'object' ? o : undefined; } catch (e) { return undefined; }
  }
  function ensureFields(s) {

    s.gameLog = s.gameLog && typeof s.gameLog === 'object' ? s.gameLog : { seeded: false, seen: {} };
    s.gameLog.seen = s.gameLog.seen || {};
    s.settings.sound = s.settings.sound || { on: true, volume: 0.4 };
    s.settings.notifications = s.settings.notifications || {};
    s.vacations = s.vacations || [];

    var st = s.settings.strava;
    if (!st || typeof st !== 'object') st = s.settings.strava = { on: true, gymTypes: (L.STRAVA_GYM_TYPES || []).slice() };
    if (!Array.isArray(st.gymTypes) || !st.gymTypes.length) st.gymTypes = (L.STRAVA_GYM_TYPES || []).slice();
    var gm = s.settings.garmin;
    if (!gm || typeof gm !== 'object') gm = s.settings.garmin = { on: null, projectDir: '' };
    if (typeof gm.projectDir !== 'string') gm.projectDir = '';

    if (!s.blockDone || typeof s.blockDone !== 'object' || Array.isArray(s.blockDone)) s.blockDone = {};
    var sc = s.settings.schedule;
    if (!sc || typeof sc !== 'object' || !Array.isArray(sc.blocks)) s.settings.schedule = L.normSchedule(sc);
    return s;
  }

  var UNREADABLE = { unreadable: true };
  function isUnreadable(e) { return /unreadable/.test(errText(e)); }
  function loadKey(key, bak) {
    return Promise.resolve(host.load(key, bak)).catch(function (e) { if (isUnreadable(e)) return UNREADABLE; throw e; });
  }
  function load() {
    return loadKey('state').then(function (txt) {
      var s = txt === UNREADABLE ? undefined : parse(txt);
      if (s !== undefined) return { raw: s, txt: txt };
      return loadKey('state', true).then(function (b) {
        var sb = b === UNREADABLE ? null : parse(b);
        if (sb) { ui.notice = { kind: 'warn', text: 'state.json era illeggibile: dati ripresi dalla copia .bak.' }; return { raw: sb, txt: b }; }
        ui.notice = { kind: 'err', text: 'state.json illeggibile e nessuna copia .bak valida: si riparte dalle abitudini predefinite.' +
          (txt === UNREADABLE ? ' Il file originale resta in state-illeggibile.json.' : '') };
        return { raw: null, txt: null };
      });
    }).then(function (r) {
      var raw = r.raw;
      if (raw && typeof raw.version === 'number' && raw.version > L.STATE_VERSION) ui.newer = true;
      return loadExternal().then(loadFood).then(loadGym).then(function () {
        state = ensureFields(L.normState(raw, ui.today));
        attachAutoNow();
        attachFoodNow();
        replay();

        if (G.seedLog(state, game, ui.today)) save();
      });
    });
  }
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 250); }
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    return Promise.resolve(host.save('state', JSON.stringify(state))).catch(function (e) {
      ui.notice = { kind: 'err', text: 'Salvataggio non riuscito: ' + errText(e) };
      renderBanner();
    });
  }

  function loadFood() {
    var base = Promise.resolve(host.foodsBase ? host.foodsBase() : null).then(function (r) {
      var arr = r && r.ok && typeof r.text === 'string' ? parse(r.text) : null;
      nut.base = Array.isArray(arr) ? F.prepareBase(arr.concat(FOODS_IT)) : [];
      nut.baseErr = nut.base.length ? null : 'Alimenti base (foods.json) non caricati: la ricerca usa solo gli alimenti personali e Open Food Facts.';
    }).catch(function () { nut.base = []; nut.baseErr = 'Alimenti base (foods.json) non caricati: la ricerca usa solo gli alimenti personali e Open Food Facts.'; });
    var store = loadKey('food').then(function (txt) {
      if (txt == null || txt === '') { nut.store = F.emptyStore(); return; }
      var o = txt === UNREADABLE ? null : parse(txt);
      if (o) { nut.store = F.normStore(o); return; }

      if (txt !== UNREADABLE) nut.badTxt = String(txt);
      return loadKey('food', true).then(function (b) {
        var ob = b === UNREADABLE ? null : parse(b);
        nut.store = ob ? F.normStore(ob) : F.emptyStore();
        ui.notice = { kind: ob ? 'warn' : 'err', text: ob ? 'food.json era illeggibile: diario ripreso dalla copia .bak (il file rotto resta in food-illeggibile.json).'
          : 'food.json illeggibile e nessuna copia .bak valida: il diario riparte vuoto (il file rotto resta in food-illeggibile.json).' };
      });
    }).then(function () { nut.readErr = false; }, function (e) {
      console.error('food.json', e); nut.store = nut.store || F.emptyStore();
      nut.readErr = true;
    });
    return Promise.all([base, store]);
  }

  function foodRetry() {
    if (!nut.readErr || nut.timer || Object.keys(nut.store.entries).length || nut.store.pending) return;
    loadFood().then(function () { if (!nut.readErr) { attachFoodNow(); changed(null, true); } });
  }

  function gymNotice(kind, text) {
    if (ui.notice && ui.notice.text) text = ui.notice.text + ' ' + text;
    ui.notice = { kind: kind, text: text };
  }
  function gymParse(txt) {
    var o = txt === UNREADABLE ? null : parse(txt);
    return o && typeof o === 'object' && Array.isArray(o.sessions) ? GYM.normStore(o) : null;
  }

  function loadGym() {
    if (typeof GYM === 'undefined') return Promise.resolve();
    return loadKey('gym').then(function (txt) {

      if (txt == null || txt === '') return loadKey('gym', true).then(function (b) {
        var ob = gymParse(b);
        gym.store = ob || GYM.emptyStore();
        if (ob && ob.sessions.length) gymNotice('warn', 'gym.json mancava o era vuoto: sedute riprese dalla copia .bak.');
      });
      var o = gymParse(txt);
      if (o) { gym.store = o; return null; }
      if (txt !== UNREADABLE) gym.badTxt = String(txt);
      return loadKey('gym', true).then(function (b) {
        var ob = gymParse(b);
        gym.store = ob || GYM.emptyStore();
        gymNotice(ob ? 'warn' : 'err', ob ? 'gym.json era illeggibile: sedute riprese dalla copia .bak (il file rotto resta in gym-illeggibile.json).'
          : 'gym.json illeggibile e nessuna copia .bak valida: le sedute ripartono da quelle del telefono (il file rotto resta in gym-illeggibile.json).');
      });
    }).catch(function (e) { console.error('gym.json', e); });
  }

  function saveGym(store) {
    var first = Promise.resolve();
    if (gym.badTxt != null && !gym.badSaved) first = Promise.resolve(host.save('gym-illeggibile', gym.badTxt)).then(function () { gym.badSaved = true; });
    return first.then(function () { return host.save('gym', JSON.stringify(store)); });
  }
  function buildFoodIndex() {
    try { return F.buildIndex(nut.store || F.emptyStore(), L.nutritionTargets(state)); }
    catch (e) { console.error('FOOD.buildIndex', e); return null; }
  }
  function attachFoodNow() { if (state) L.attachFood(state, buildFoodIndex()); }
  function saveFood() { clearTimeout(nut.timer); nut.timer = setTimeout(saveFoodNow, 250); }

  function saveFoodNow(opts) {
    clearTimeout(nut.timer); nut.timer = null;
    if (!nut.store) return Promise.resolve();
    var first = Promise.resolve();

    if (nut.badTxt != null && !nut.badSaved) first = Promise.resolve(host.save('food-illeggibile', nut.badTxt)).then(function () { nut.badSaved = true; });
    return first.then(function () { return host.save('food', JSON.stringify(nut.store)); }).catch(function (e) {
      ui.notice = { kind: 'err', text: 'Salvataggio del diario non riuscito: ' + errText(e) };
      renderBanner();
      if (opts && opts.rethrow) throw e;
    });
  }
  function uuid() {
    try { if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID(); } catch (e) {  }
    return undefined;
  }
  function nutDay(d) { try { return L.nutritionDay(state, d) || {}; } catch (e) { return {}; } }

  function foodChanged(opts) {
    opts = opts || {};
    var t = ui.today, before = nutDay(t), prev = L.foodOf(state), next = buildFoodIndex();
    L.attachFood(state, next);
    saveFood();
    ui.fxAnchor = opts.anchor || null;
    changed(null);
    var dates = [];
    try { dates = F.changedDates(prev, next) || []; } catch (e) { console.error('FOOD.changedDates', e); }
    dates.forEach(function (d) { if (d <= t) scheduleVault(d); });
    var after = nutDay(t);
    if (opts.sound) playSound(opts.sound);
    if (!before.proteinOk && after.proteinOk) goalFx('prot');
    if (!before.kcalOk && after.kcalOk) goalFx('kcal');
    renderSheet();
  }

  function goalFx(kind) {
    var prot = kind === 'prot';
    playSound(prot ? 'medal' : 'fullday');
    setTimeout(function () {
      var el = document.querySelector('.nh-bar.' + kind) || document.querySelector('[data-row="' + (prot ? 'proteine' : 'kcal') + '"]');
      var p = el && el.offsetParent !== null ? anchorFrom(el, null) : hudPoint('#hdrStat');
      if (el) { el.classList.remove('goal-hit'); void el.offsetWidth; el.classList.add('goal-hit'); }
      var nd = nutDay(ui.today), band = !prot && typeof nd.kcalHi === 'number';
      floatText(p.x, p.y + 4, prot ? 'Proteine: obiettivo!' : band ? 'Kcal nella fascia!' : 'Kcal: giornata chiusa!', 'gain big');
      toast({ kind: 'gold', icon: I.ui(prot ? 'protein' : 'kcal'), title: prot ? 'Obiettivo proteine raggiunto' : band ? 'Kcal nella fascia' : 'Giornata kcal chiusa',
        body: prot ? 'Proteine ≥ ' + fmtInt(nd.protGoal) + ' g oggi.' : band ? 'Fascia di oggi: ' + L.kcalGoalText(nd) + ' kcal.' : 'Kcal ≥ ' + fmtInt(nd.kcalGoal) + ' oggi.' });
    }, 60);
  }

  function loadExternal() {
    var a = Promise.resolve(host.load('strava')).then(function (t) { var o = parse(t); ext.strava = o || null; }).catch(function () { ext.strava = null; });
    var b = readGarmin().catch(function () {});

    var c = typeof RUN === 'undefined' ? null : Promise.resolve(host.load('runs')).then(function (t) { ext.runs = RUN.store(parse(t)); }).catch(function () { ext.runs = RUN.store(null); });
    return Promise.all([a, b, c]);
  }

  function fileAt(id, r) {
    if (!ext.fileAt) ext.fileAt = {};
    ext.fileAt[id] = r && r.exists && typeof r.mtimeMs === 'number' && isFinite(r.mtimeMs) && r.mtimeMs > 0 ? r.mtimeMs : null;
  }

  function readGarmin() {
    if (!host.garminLoad) { ext.garminRead = true; return Promise.resolve(false); }
    return Promise.resolve(host.garminLoad()).then(function (r) {
      var text = r && r.exists && typeof r.text === 'string' ? r.text : null;
      fileAt('garmin', r);
      if (text === ext.garminText) return false;
      ext.garminText = text;
      if (text == null) { ext.garminJson = null; ext.garminErr = null; return true; }
      var o = parse(text);
      if (!o) { ext.garminErr = 'garmin.json illeggibile: tengo i dati di prima'; return false; }
      ext.garminJson = o; ext.garminErr = null;
      return true;
    }).then(function (x) { ext.garminRead = true; return x; }, function (e) { ext.garminRead = true; throw e; });
  }
  function buildAutoNow() {
    try { return L.buildAuto(ext.strava, ext.garminJson, state.settings, gym.store); }
    catch (e) { console.error('AB.buildAuto', e); return { strava: null, garmin: null }; }
  }
  function attachAutoNow() { L.attachAuto(state, buildAutoNow()); }

  function reattach(force) {
    if (!state) return;
    var prev = L.autoOf(state), next = buildAutoNow(), dates = [];
    try { dates = L.autoChangedDates(state, prev, next) || []; } catch (e) { console.error('AB.autoChangedDates', e); }
    L.attachAuto(state, next);
    if (dates.length || force) {
      changed(null, true);
      dates.forEach(function (d) { if (d <= ui.today) scheduleVault(d); });
    } else softRender();
  }
  function stravaOn() { return !!(state && state.settings.strava && state.settings.strava.on !== false); }

  function stravaFetch(force) {
    if (!state || !stravaOn() || ext.stravaBusy || !host.stravaDays) return Promise.resolve();
    var st = ext.strava, wait = st && st.error === 'rate_limited' ? STRAVA_RATE_MS : STRAVA_MS;
    if (!force && st && typeof st.fetchedAt === 'number' && Date.now() - st.fetchedAt < wait) return Promise.resolve();
    var to = ui.today, from = L.addDays(to, -(STRAVA_DAYS - 1));
    ext.stravaBusy = true;
    return Promise.resolve(host.stravaDays(from, to)).catch(function () {
      return { ok: false, status: 0, text: null, error: 'network' };
    }).then(function (reply) {
      ext.stravaBusy = false;
      if (reply && reply.error === 'no_native' && !host.isNative) { ui.stravaMsg = null; softRender(); return; }

      if (reply && reply.error === 'busy') return;
      ext.strava = L.stravaStore(ext.strava, reply || {}, from, to, Date.now());
      Promise.resolve(host.save('strava', JSON.stringify(ext.strava))).catch(function () {});
      reattach(false);
      runsFetch(true);
    }, function (e) { ext.stravaBusy = false; console.error('Strava', e); });
  }

  function runsFetch(force) {
    if (!state || typeof RUN === 'undefined' || !stravaOn() || ext.runsBusy || !host.stravaRun || !ext.strava) return Promise.resolve();
    if (!force && Date.now() - ext.runsAt < STRAVA_MS) return Promise.resolve();
    ext.runsAt = Date.now();
    var ids = RUN.todo(ext.runs, ext.strava.days, ui.today, Date.now()), dirty = false, stop = false;
    if (!ids.length) return Promise.resolve();
    ext.runsBusy = true;
    return ids.reduce(function (p, id) {
      return p.then(function () {
        if (stop) return null;
        return Promise.resolve(host.stravaRun(id)).catch(function () { return { ok: false, status: 0, text: null, error: 'bridge' }; }).then(function (r) {
          var n = RUN.note(ext.runs, id, r, Date.now());
          ext.runs = n.store; stop = n.stop; dirty = dirty || n.changed;
        });
      });
    }, Promise.resolve()).then(function () {
      return dirty ? Promise.resolve(host.save('runs', JSON.stringify(ext.runs))).catch(function (e) { console.error('runs.json', errText(e)); }) : null;
    }, function (e) { console.error('Corse', errText(e)); }).then(function () {
      ext.runsBusy = false;
      if (dirty) { softRender(); phoneQueue(false); }
    });
  }
  function garminPoll() {
    if (!state || ext.garminBusy) return;
    ext.garminBusy = true;
    readGarmin().then(function (changedText) {
      ext.garminBusy = false;
      if (changedText) reattach(false);
    }, function (e) { ext.garminBusy = false; console.error('Garmin', e); });
  }
  function stravaInfo() {
    try { return L.stravaStatus(ext.strava, Date.now(), state.settings); } catch (e) { return { state: 'error', text: 'Strava: ' + errText(e) }; }
  }
  function garminInfo() {
    try { return L.garminStatus(ext.garminJson, Date.now(), state.settings); } catch (e) { return { state: 'error', text: 'Garmin: ' + errText(e), updated: null }; }
  }
  // Folder with garmin/ and agenda/: the one typed in settings, else the one the Mac app was built from.
  function projectDir() {
    var g = state.settings.garmin, st = [ext.agent, ext.agendaAgent].filter(function (a) { return a && typeof a.projectDir === 'string' && a.projectDir; })[0];
    return (g && g.projectDir) || (st && st.projectDir) || DEFAULT_PROJECT;
  }

  function shQuote(t) { return "'" + String(t).replace(/'/g, "'\\''") + "'"; }

  function keyCmd() {
    var dir = String(projectDir()), cd;
    if (dir === '~') cd = '~';
    else if (dir.indexOf('~/') === 0) cd = dir.length > 2 ? '~/' + shQuote(dir.slice(2)) : '~';
    else cd = shQuote(dir);
    return 'cd ' + cd + ' && garmin/.venv/bin/python garmin/garmin_key.py';
  }

  function garminKeyWarnText() {
    try {
      if (state.settings.garmin && state.settings.garmin.on === false) return null;
      var a = L.autoOf(state), g = a && a.garmin ? a.garmin : ext.garminJson;
      return L.garminKeyWarn(g, ui.today) || null;
    } catch (e) { return null; }
  }

  function garminAgentStartup() {
    if (!host.isNative || !host.garminAgent) return;
    var g = state.settings.garmin;
    ext.agentBusy = true;
    Promise.resolve(host.garminAgent()).then(function (st) {
      ext.agent = st || null;
      if (!st) return;
      if (g.on === null && st.tokens) {
        return Promise.resolve(host.garminAgent({ on: true, projectDir: projectDir() })).then(function (r) {
          ext.agent = r || ext.agent;
          if (r && r.ok) { g.on = true; save(); reattach(true); } else ui.garminMsg = { kind: 'err', text: agentErr(r) };
        });
      }
      if (g.on === true && !st.loaded) {
        return Promise.resolve(host.garminAgent({ on: true, projectDir: projectDir() })).then(function (r) {
          ext.agent = r || ext.agent;
          if (r && !r.ok) ui.garminMsg = { kind: 'err', text: agentErr(r) };
        });
      }
      if (g.on === false && st.installed) {
        return Promise.resolve(host.garminAgent({ on: false })).then(function (r) { ext.agent = r || ext.agent; });
      }
    }).catch(function (e) { console.error('garminAgent', e); }).then(function () { ext.agentBusy = false; softRender(); });
  }
  function agentErr(r) {
    var e = r && r.error ? String(r.error) : 'errore sconosciuto';
    if (e === 'project_not_found') return 'Cartella del progetto non trovata (serve garmin/.venv/bin/python e garmin/garmin_sync.py).';
    if (e === 'no_native') return 'Disponibile solo nell\'app Mac.';
    if (e === 'not_implemented') return 'Funzione non ancora disponibile in questa versione dell\'app.';
    return 'Errore: ' + e;
  }
  function setGarminAgent(on) {
    var g = state.settings.garmin;
    g.on = on; save(); reattach(true);
    if (!host.isNative) return;
    ext.agentBusy = true; ui.garminMsg = null; softRender();
    Promise.resolve(host.garminAgent(on ? { on: true, projectDir: projectDir() } : { on: false })).then(function (r) {
      ext.agent = r || ext.agent;
      ui.garminMsg = r && r.ok ? { kind: 'ok', text: on ? 'Sincronizzazione attiva: ogni 30 minuti e all\'avvio.' : 'Sincronizzazione spenta.' } : { kind: 'err', text: agentErr(r) };
    }).catch(function (e) { ui.garminMsg = { kind: 'err', text: errText(e) }; })
      .then(function () { ext.agentBusy = false; softRender(); });
  }

  function readAgenda() {
    if (!host.agendaLoad) return Promise.resolve(false);
    return Promise.resolve(host.agendaLoad()).then(function (r) {
      var text = r && r.exists && typeof r.text === 'string' ? r.text : null;
      fileAt('agenda', r);
      if (text === ext.agendaText) return false;
      ext.agendaText = text;
      if (text == null) { ext.agendaJson = null; ext.agendaErr = null; return true; }
      var o = parse(text);
      if (!o) { ext.agendaErr = 'agenda.json illeggibile: tengo i dati di prima'; return false; }
      ext.agendaJson = o; ext.agendaErr = null;
      return true;
    });
  }

  function readCand() {
    return Promise.resolve(loadKey('candidature')).then(function (txt) {
      if (txt === ext.candTxt) return false;
      ext.candTxt = txt;
      ext.cand = typeof txt === 'string' && txt ? parse(txt) || null : null;
      return true;
    }).catch(function () { ext.cand = null; return false; });
  }

  function readScreen() {
    return Promise.resolve(loadKey('schermo')).then(function (txt) {
      if (txt === ext.screenTxt) return false;
      ext.screenTxt = txt;
      ext.screen = typeof txt === 'string' && txt ? parse(txt) || null : null;
      return true;
    }).catch(function () { ext.screen = null; return false; });
  }

  function readMail() {
    return Promise.resolve(loadKey('mail')).then(function (txt) {
      if (txt === ext.mailTxt) return false;
      ext.mailTxt = txt;
      ext.mailJson = typeof txt === 'string' && txt ? parse(txt) || null : null;
      return true;
    }).catch(function () { ext.mailJson = null; return false; });
  }

  function mailAgent(on) {
    if (on === false) state.settings.mail = { on: false }; else if (on) delete state.settings.mail;
    if (on !== null) save();
    if (!host.isNative || !host.mailAgent) { softRender(); return Promise.resolve(); }
    var want = MAIL.on(state);
    ext.mailBusy = true; ui.mailMsg = null;
    return Promise.resolve(host.mailAgent()).then(function (st) {
      ext.mailAgent = st || null;
      if (!st || !(want ? st.token && !st.loaded : st.installed)) return null;
      return Promise.resolve(host.mailAgent(want ? { on: true, projectDir: projectDir() } : { on: false })).then(function (r) {
        ext.mailAgent = r || ext.mailAgent;
        if (!r || !r.ok) ui.mailMsg = { kind: 'err', text: agendaErr(r) };
        else if (want) setTimeout(agendaPoll, 60e3);
      });
    }).catch(function (e) { ui.mailMsg = { kind: 'err', text: errText(e) }; }).then(function () { ext.mailBusy = false; softRender(); });
  }

  function mailAuth() {
    Promise.resolve(host.mailAuth()).then(function (r) {
      if (r && r.ok) { delete state.settings.mail; save(); ui.mailWait = Date.now() + 36e5; ui.mailAuthTxt = ext.mailTxt; toast({ icon: ic('cal'), title: (ext.mailAgent || {}).token ? 'Ricollega Gmail' : 'Collega Gmail', body: 'Segui le istruzioni nel Terminale: poi 27 OS continua da sola.' }); }
      else toast({ icon: ic('alert'), title: 'Non riesco ad aprire il Terminale', body: esc(calErrText(r && r.error)) });
      softRender();
    });
  }
  function mailWaiting() { if (ui.mailWait > Date.now() && !ext.mailBusy && !(ext.mailAgent || {}).loaded) mailAgent(null); }
  function mailUnlink() {
    ui.mailWait = 0;
    Promise.resolve(host.mailUnlink()).then(function (r) {
      if (!r || !r.ok) { ui.mailMsg = { kind: 'err', text: agendaErr(r) }; softRender(); return; }
      state.settings.mail = { on: false }; ext.mailTxt = ext.mailJson = null; ext.mailAgent = null;
      ui.mailMsg = { kind: 'ok', text: 'Gmail scollegata: ho cancellato la chiave su questo Mac e le scadenze trovate. Il permesso dato a Google si toglie da myaccount.google.com/connections.' };
      changed(null);
    });
  }
  function mailDown() { return !!(MAIL.on(state) && ext.mailJson && ext.mailJson.ok === false && ext.mailJson.error === 'auth' && ui.mailAuthTxt !== ext.mailTxt); }
  function agendaPoll() {
    if (!state || ext.agendaBusy) return;
    ext.agendaBusy = true;
    Promise.all([readAgenda(), readCand(), readScreen(), readMail()]).then(function (r) {
      var c = r[0] || r[1] || r[2] || r[3];
      ext.agendaBusy = false;
      if (c) { refreshBar(); softRender(); if (state.settings.vault.on) scheduleVault(ui.today); }
      ctxLoaded('agendaRead');
    }, function (e) { ext.agendaBusy = false; console.error('Agenda', e); ctxLoaded('agendaRead'); });
  }
  function agendaErr(r) {
    var e = r && r.error ? String(r.error) : 'errore sconosciuto';
    if (e === 'project_not_found') return 'Cartella del progetto non trovata (serve agenda/.venv/bin/python e agenda/agenda_sync.py).';
    if (e === 'no_native') return 'Disponibile solo nell\'app Mac.';
    if (e === 'bridge') return 'L\'app Mac non ha risposto.';
    return 'Errore: ' + e;
  }

  function agendaAgentStartup() {
    if (!host.isNative || !host.agendaAgent) return;
    var g = state.settings.agenda;
    ext.agendaAgentBusy = true;
    Promise.resolve(host.agendaAgent()).then(function (st) {
      ext.agendaAgent = st || null;
      if (!st) return;
      if ((g.on === null && st.config) || (g.on === true && !st.loaded)) {
        return Promise.resolve(host.agendaAgent({ on: true, projectDir: projectDir() })).then(function (r) {
          ext.agendaAgent = r || ext.agendaAgent;
          if (r && r.ok) { if (g.on !== true) { g.on = true; save(); } } else ui.agendaMsg = { kind: 'err', text: agendaErr(r) };
        });
      }
      if (g.on === false && st.installed) {
        return Promise.resolve(host.agendaAgent({ on: false })).then(function (r) { ext.agendaAgent = r || ext.agendaAgent; });
      }
    }).catch(function (e) { console.error('agendaAgent', e); }).then(function () { ext.agendaAgentBusy = false; softRender(); });
  }
  function setAgendaAgent(on) {
    var g = state.settings.agenda;
    g.on = on; save();
    if (!host.isNative) { softRender(); return; }
    ext.agendaAgentBusy = true; ui.agendaMsg = null; softRender();
    Promise.resolve(host.agendaAgent(on ? { on: true, projectDir: projectDir() } : { on: false })).then(function (r) {
      ext.agendaAgent = r || ext.agendaAgent;
      ui.agendaMsg = r && r.ok ? { kind: 'ok', text: on ? 'Agenda attiva: ogni 30 minuti e all\'avvio.' : 'Agenda spenta.' } : { kind: 'err', text: agendaErr(r) };
      if (on && r && r.ok) { setTimeout(agendaPoll, 20e3); setTimeout(agendaPoll, 60e3); }
    }).catch(function (e) { ui.agendaMsg = { kind: 'err', text: errText(e) }; })
      .then(function () { ext.agendaAgentBusy = false; softRender(); });
  }

  function agendaInfo() {
    try {
      var j = ext.agendaJson;
      if (!j) return { state: 'none', text: 'Agenda: ancora nessun dato' };
      if (j.ok === false) return { state: 'error', text: 'Agenda: ' + (j.error || 'errore') };
      var up = typeof j.updated === 'string' ? j.updated : '', txt = 'Agenda aggiornata';
      if (L.isYmd(up.slice(0, 10))) txt += up.slice(0, 10) === ui.today ? ' alle ' + up.slice(11, 16) : ' il ' + dmy(up.slice(0, 10));
      var cals = Array.isArray(j.calendars) ? j.calendars : [], evs = Array.isArray(j.events) ? j.events : [];
      txt += ' · ' + plural(evs.length, 'evento', 'eventi') + ' da ' + plural(cals.length, 'calendario', 'calendari');
      var failed = cals.filter(function (c) { return c && c.ok === false && c.name; }).map(function (c) { return String(c.name); });
      if (failed.length) txt += ' · non raggiunti: ' + failed.join(', ');
      return { state: 'ok', text: txt };
    } catch (e) { return { state: 'error', text: 'Agenda: ' + errText(e) }; }
  }

  function cdProject() {
    var dir = String(projectDir());
    if (dir === '~') return 'cd ~';
    if (dir.indexOf('~/') === 0) return dir.length > 2 ? 'cd ~/' + shQuote(dir.slice(2)) : 'cd ~';
    return 'cd ' + shQuote(dir);
  }
  function agendaCmd() { return cdProject() + ' && agenda/.venv/bin/python agenda/agenda_setup.py'; }

  var VAULT_HUB = CFG.vault.university, VAULT_DEADLINES = CFG.vault.deadlines, VAULT_PROJ = CFG.vault.project, VAULT_TRIP = CFG.vault.trip;

  var NO_VAULT = 'Si leggono da una nota di Obsidian: il vault si collega in Impostazioni.';

  function vaultLive() { return !!(host.isNative || host.vaultFake); }

  function vaultFile(p) {
    return Promise.resolve().then(function () { return host.vaultRead(p); }).then(function (r) {
      var ok = !!(r && r.exists && typeof r.text === 'string');
      return { text: ok ? r.text : null, mtimeMs: ok && typeof r.mtimeMs === 'number' && isFinite(r.mtimeMs) && r.mtimeMs > 0 ? r.mtimeMs : null };
    }, function () { return { text: null, mtimeMs: null }; });
  }
  function readVaultCtx(force) {
    if (!state || !vaultLive() || ext.vaultBusy || (!force && Date.now() - (ext.vaultAt || 0) < 10 * 60e3)) return;
    ext.vaultAt = Date.now(); ext.vaultBusy = true;
    var t = ui.today, y = L.addDays(t, -1);
    var paths = [VAULT_HUB, VAULT_DEADLINES, L.briefingPath(t), L.briefingPath(y), VAULT_PROJ, VAULT_TRIP], texts = [], p = Promise.resolve();
    var mtimes = {};
    paths.forEach(function (path) {
      p = p.then(function () { return vaultFile(path); }).then(function (x) { texts.push(x.text); if (x.mtimeMs != null) mtimes[path] = x.mtimeMs; });
    });
    p.then(function () {
      var v = { hubMd: texts[0], deadlinesMd: texts[1], projHubMd: texts[4], tripMd: texts[5],
        briefings: { date: t, text: texts[2], yesterday: { date: y, text: texts[3] } }, mtimes: mtimes };
      if (typeof MAIL !== 'undefined' && MAIL.takeNotes(state, v.briefings, t)) save();
      if (JSON.stringify(v) !== JSON.stringify(ext.vault || null)) { ext.vault = v; refreshBar(); softRender(); }
    }).catch(function (e) { console.error('vault ctx', e); }).then(function () { ext.vaultBusy = false; ctxLoaded('vaultRead'); setTimeout(vaultCalSync, 0); });
  }

  function ctxReady() { return !!ext.agendaRead && (!!ext.vaultRead || !host.isNative); }
  function readyDue(due) {
    return ctxReady() ? due : due.filter(function (n) { return !/^(glance-|scadenze$)/.test(String(n && n.id)); });
  }

  function ctxLoaded(which) {
    var was = ctxReady();
    ext[which] = true;
    if (!was && ctxReady()) setTimeout(tick, 0);
  }

  // Without an Obsidian vault its deadlines are none, not unread.
  function noVault() { return !host.vaultFake && !(state.settings.vault.on && state.settings.vault.root); }
  function glanceCtx() {
    var v = ext.vault || {};
    return { agenda: L.BRAIN.overlay(ext.agendaJson, state), hubMd: v.hubMd, deadlinesMd: v.deadlinesMd == null && noVault() ? '' : v.deadlinesMd, briefings: v.briefings, projHubMd: v.projHubMd,
      tripMd: v.tripMd, garmin: ext.garminJson, candidature: ext.cand, schermo: ext.screen, mailJson: ext.mailJson, calendarNeedsAuth: ui.calNeedsAuth === true };
  }

  var glanceSig = null;
  function glanceLines() {
    try { return L.glanceVaultLines(L.glance(state, glanceCtx(), ui.today, Date.now())); } catch (e) { console.error('glanceVaultLines', e); return []; }
  }
  function withGlance(out, lines) {
    if (!out || !lines.length) return out;
    var at = out.text.indexOf(L.START + '\n');
    if (at < 0) return out;
    at += L.START.length + 1;
    out.text = out.text.slice(0, at) + '### A colpo d\'occhio\n' + lines.join('\n') + '\n\n' + out.text.slice(at);
    return out;
  }
  function glanceVaultCheck() {
    if (!state || !vaultOn() || !ctxReady()) return;
    var sig = ui.today + '|' + JSON.stringify(glanceLines());
    if (sig === glanceSig) return;
    glanceSig = sig;
    scheduleVault(ui.today);
  }

  function overdueCount() { try { return L.overdueMemos(state, ui.today).length; } catch (e) { return 0; } }
  function emptyGame() {
    var lv = G.levelFromXp(0), areas = {};
    L.AREAS.forEach(function (a) { areas[a.id] = { id: a.id, name: a.name, xp: 0, level: 1, levelStart: 0, levelNext: 1, progress: 0 }; });
    return { today: ui.today, xp: 0, level: 1, levelName: G.levelName(1), levelStart: 0, levelNext: lv.next, xpInLevel: 0, xpSpan: lv.span,
      chapter: 1, inChapter: 1, hero: 'sisifo', label: G.levelLabel(1), mult: 1, nextMult: 1, streakStart: 0, chapterStart: 0,
      progress: 0, shields: 0, shieldsMax: 3, streak: 0, bestStreak: 0, comebacks: 0, areas: areas,
      medals: (G.MEDALS || []).map(function (m) { return { id: m.id, name: m.name, desc: m.desc, tier: m.tier, earned: null, cur: 0, target: m.target }; }),
      days: {}, events: [] };
  }
  function replay() {
    try { game = G.replay(state, ui.today); }
    catch (e) {
      console.error('GAME.replay', e);
      game = game || emptyGame();
      ui.notice = { kind: 'err', text: 'Calcolo del gioco non riuscito: ' + errText(e) };
    }
  }
  function barOpts() {
    var ms = L.timerElapsedMs(state, Date.now());
    return { ms: ms, text: { streak: game.streak, level: game.level, shields: game.shields, timerMs: ms } };
  }
  function refreshBar() {
    if (!state || !game) return;
    var o = barOpts();
    ui.lastTimerText = state.timer ? L.timerText(o.ms) : '';
    try {
      var evs = adessoEvents(), was = L.menuBarText(state, ui.today, o.text);
      var bar = L.adessoText(state, evs, Date.now(), Object.assign({ updated: ext.agendaJson && ext.agendaJson.updated }, o.text));

      host.status(bar, L.askOn(state, 'on', ui.today) ? L.ASK_HINT : 'Cattura: «dentista venerdì alle 10», «comprare latte»…');

      if (host.panel && agendaSeen()) host.panel(L.panelView(state, evs, Date.now(), ext.meet));
      var gi = garminInfo(), mo = { timerMs: o.ms, vaultError: ui.vault.ok === false,
        game: { level: game.level, levelName: game.levelName, inChapter: game.inChapter, shields: game.shields } };
      if (gi.state === 'login' || gi.state === 'error') mo.garminError = gi.text;
      var kw = garminKeyWarnText();
      if (kw) mo.garminKeyWarn = kw;
      var items = L.menuSections(state, ui.today, mo), late = overdueCount();

      if (late > 0) items.unshift({ kind: 'open', id: 'glance', symbol: 'exclamationmark.circle', title: 'In ritardo: ' + late }, { kind: 'sep' });
      host.menu(adessoMenu(evs, bar === was ? '' : was).concat(items));
    } catch (e) { console.error('barra dei menu', e); }
  }

  function adessoEvents() { return L.agendaEvents(L.BRAIN.overlay(ext.agendaJson, state)); }
  function agendaSeen() { return !!(ext.agendaJson || ext.agendaRead); }
  function adessoOn(k) { return ((state.settings || {}).adesso || {})[k] !== false; }

  function adessoMenu(evs, was) {
    if (!ext.agendaJson) return [];
    var nb = L.nowBlock(evs, Date.now()), c = nb.cur, n = nb.next, out = [], at = function (ms) { return hhmm(new Date(ms)); };
    if (c || n) out.push({ kind: 'open', id: 'adesso:now', symbol: 'clock', title: c ? c.subject + ' fino alle ' + at(c.endMs) : 'Pausa, poi ' + n.subject + ' alle ' + at(n.startMs) });
    if (c && c.folder) out.push({ kind: 'open', id: 'adesso:folder:' + c.id, symbol: 'folder', title: 'Apri la cartella' });
    out.push({ kind: 'check', id: 'adesso:panel', checked: adessoOn('panel'), title: 'Pannello Adesso' });
    was = was.replace(/^(?:⏱|⏸)\S*\s*/, '');
    if (was) out.push({ kind: 'info', id: 'adesso:score', title: was });
    return out.concat([{ kind: 'sep' }]);
  }
  function setAdesso(k, on) {
    if (['bar', 'start', 'ask', 'panel'].indexOf(k) < 0) return;
    state.settings.adesso = Object.assign({}, state.settings.adesso);
    state.settings.adesso[k] = !!on;
    if (k === 'panel' && on && host.panel) host.panel(null, true);
    save(); refreshBar();
    if (k === 'start') phonePlanSync();
  }

  function adessoNotices() {
    var list = [];
    try { list = L.blockNotices(state, L.BRAIN.forNotices(state, adessoEvents(), Date.now()), Date.now()); } catch (e) { console.error('blockNotices', e); }
    list.forEach(function (n) {
      host.notify(n.title, n.body, { id: n.id, actions: n.actions });
      L.noticeSent(state, ui.today, n);
      if (n.id.indexOf('blk:') === 0) phoneStartNotice(n.id);
    });
    return list.length;
  }

  function openFolder(path, front) {
    return Promise.resolve(host.openFolder(path)).then(function (r) {
      if (r && r.ok) return true;
      if (front) host.show();
      toast({ icon: ic('alert'), title: 'Cartella non aperta', body: esc(path) + (r && r.error === 'bad_path' ? ': percorso non valido' : ': non trovata') });
      return false;
    });
  }
  function blockAnswered(b, answer) {
    if (!L.BRAIN.answered(state, b, answer, Date.now(), adessoEvents()) && !L.blockAnswer(state, b, answer, Date.now())) return false;
    saveNow(); refreshBar(); softRender();
    return true;
  }

  function adessoAct(noticeId, action) {
    var answer = action === 'done' ? 'done' : action === 'open-task' ? 'open' : null;
    return (agendaSeen() ? Promise.resolve() : readAgenda().catch(function () {})).then(function () {
      var b = (answer && L.askedBlock(state, noticeId)) || L.noticeBlock(adessoEvents(), noticeId, action);
      if (b && answer && blockAnswered(b, answer)) return null;
      if (b && !answer && b.folder) return openFolder(b.folder, true);
      showToday(); host.show();
      if (!b) toast({ icon: ic('alert'), title: 'Blocco non trovato', body: 'L\'agenda è cambiata: quel blocco non c\'è più.' });
      return null;
    });
  }

  function panelClick(action, blockId) {
    if (!state) return;
    if (action === 'open') adessoAct('blk:' + blockId, 'open');
    else if (action === 'done' || action === 'open-task') adessoAct('ask:' + blockId, action);
  }

  function resumeCard() {
    return oSec('riprendere', 'Da riprendere', L.blocksOpen(state, ui.today).map(function (b) {
      var i = esc(b.id), ago = L.diffDays(b.date, ui.today), name = esc(b.title || b.subject);
      return oRow(oT(b.title || b.subject) + oAside(ago === 0 ? 'oggi' : ago === 1 ? 'ieri' : dm(b.date)) +
        (b.folder ? '<button class="btn btn-sm" data-act="resume-open" data-id="' + i + '" data-key="resume-open:' + i + '" aria-label="Apri la cartella: ' + name + '">Apri</button>' : '') +
        '<button class="btn btn-sm" data-act="resume-done" data-id="' + i + '" data-key="resume-done:' + i + '" aria-label="Fatto: ' + name + '">Fatto</button>');
    }));
  }
  function resumeAct(id, act) {
    var b = L.blocksOpen(state, ui.today).filter(function (x) { return x.id === id; })[0];
    if (!b) return;
    if (act === 'resume-done') blockAnswered(b, 'done');
    else if (b.folder) openFolder(b.folder);
  }

  function gapsCard(rows) {
    return oSec('sfugge', 'Ti sta sfuggendo', (rows || []).map(function (r) {
      return oRow(oT(r.text) + (ui.calBusy === r.id ? oAside('scrivo…') : oYesNo('gap-yes', 'gap-no', r.id, r.text)));
    }));
  }
  function gapDo(id, yes) {
    if (ui.calBusy) return;
    var r = L.gapDecide(state, glanceCtx(), id, yes, Date.now());
    if (!r.calendar) {
      if (r.ok) changed(null); else render();
      if (yes || !r.ok) toast({ icon: ic(r.ok ? 'check' : 'alert'), title: r.ok ? 'Fatto' : 'Non fatto', body: esc(r.said) });
      return;
    }
    ui.calBusy = id; render();
    gapWrite(r.calendar).then(function () { ui.calBusy = null; changed(null); });
  }

  var calGoing = {};
  function calWrite(p) {
    return calGoing[p.key] || (calGoing[p.key] = Promise.resolve().then(function () {
      return host.calendarCreate({ title: p.title, start: p.start, end: p.end || undefined, allDay: p.allDay === true, desc: p.desc });
    }).then(null, function (e) { return { ok: false, error: errText(e) }; }).then(function (r) { delete calGoing[p.key]; return r; }));
  }

  function gapWrite(p) {
    return calWrite(p).then(function (r) {
      var a = L.applyCalendarResult(state, p.key, r);
      if (a && a.ok) {
        if (!((((state.gaps || {}).done || {})[p.gap.key]) >= p.gap.until)) L.gapClose(state, p.gap, true, Date.now());
        if (host.agendaKick) host.agendaKick();
        toast({ icon: ic('cal'), title: 'In calendario', body: esc(p.title) });
        return true;
      }
      if (a && a.needAuth) ui.calNeedsAuth = true;
      toast({ icon: ic('alert'), title: a && a.needAuth ? 'Google Calendar da ricollegare' : 'Non scritto nel calendario', body: esc(calErrText(a && a.error)) });
      return false;
    });
  }
  function gapsSection() {
    var g = (state.settings || {}).gaps || {}, n = Object.keys(((state.gaps || {}).off) || {}).length;
    return '<div class="set-section" id="set-sfugge"><h3>' + ic('bell') + ' Ti sta sfuggendo</h3><div class="card">' +
      [['on', 'Dimmi che cosa mi sta sfuggendo', 'esami senza ora, impegni sovrapposti, studio da recuperare, viaggi, cose scritte e mai fatte'],
        ['meet', 'Scheda prima di un incontro', 'le cose in sospeso sotto l\'incontro di oggi e nel pannello']].map(function (x) {
        return '<div class="rowline"><label class="grow" for="gp-' + x[0] + '">' + x[1] + '<small>' + x[2] + '</small></label>' +
          '<input type="checkbox" class="switch" id="gp-' + x[0] + '" data-act="gaps-on" data-id="' + x[0] + '" data-key="gaps-on:' + x[0] + '"' + (g[x[0]] !== false ? ' checked' : '') + '></div>';
      }).join('') + (n ? '<div class="rowline"><span class="grow">Chiuse: ' + n + '</span><button class="btn btn-sm" data-act="gap-reopen" data-key="gap-reopen">Riapri</button></div>' : '') + startHint() + '</div></div>';
  }
  var ADESSO_NAME = [['bar', 'Blocco nella barra dei menu', 'che cosa fai, quanto manca, che cosa viene dopo'],
    ['start', 'Avviso quando comincia un blocco', 'studio ed esami, anche sul telefono'],
    ['ask', 'Domanda «finito?» a fine studio', 'una volta sola per blocco, solo sul Mac'],
    ['panel', 'Pannello sempre in vista', 'tutto il giorno, anche a schermo intero']];
  function adessoSection() {
    return '<div class="set-section" id="set-adesso"><h3>' + ic('cal') + ' Adesso</h3><div class="card">' + ADESSO_NAME.map(function (x) {
      return '<div class="rowline"><label class="grow" for="ad-' + x[0] + '">' + x[1] + '<small>' + x[2] + '</small></label>' +
        '<input type="checkbox" class="switch" id="ad-' + x[0] + '" data-act="adesso-on" data-id="' + x[0] + '" data-key="adesso-on:' + x[0] + '"' + (adessoOn(x[0]) ? ' checked' : '') + '></div>';
    }).join('') + '<p class="hint">I blocchi arrivano dal calendario. In vacanza avvisi e pannello tacciono.</p></div></div>';
  }

  var BRAIN_NAME = [['plan', 'Proposte', 'al massimo due modifiche al giorno, con il motivo'],
    ['learn', 'Impara dalle risposte', 'le ore fatte, gli avvisi ignorati, i tuoi Sì e i tuoi No'],
    ['facts', 'Cosa so di te', 'i ricordi che cambiano le proposte: li trovi in Personaggio'],
    ['quiet', 'Meno avvisi', 'due messaggi al posto di undici']];
  function startHint() { return ui.today < L.OS_START ? '<p class="hint">Parte ' + L.dayLong(L.OS_START) + '.</p>' : ''; }
  function brainSection() {
    return '<div class="set-section" id="set-cervello"><h3>' + ic('area-mente') + ' Il cervello</h3><div class="card">' + BRAIN_NAME.map(function (x) {
      return '<div class="rowline"><label class="grow" for="br-' + x[0] + '">' + x[1] + '<small>' + x[2] + '</small></label>' +
        '<input type="checkbox" class="switch" id="br-' + x[0] + '" data-act="brain-on" data-id="' + x[0] + '" data-key="brain-on:' + x[0] + '"' + (L.BRAIN.on(state, x[0]) ? ' checked' : '') + '></div>';
    }).join('') + '<div class="rowline"><span class="grow">' + (ui.brainAsk ? 'Tolgo ricordi, risposte e proposte? Non si torna indietro.' : 'Ricordi, risposte e proposte') + '</span>' + (ui.brainAsk
      ? '<button class="btn btn-sm btn-danger" data-act="brain-forget-ok" data-key="brain-forget-ok">Sì, dimentica</button><button class="btn btn-sm btn-ghost" data-act="brain-forget-cancel" data-key="brain-forget-cancel">Annulla</button>'
      : '<button class="btn btn-sm" data-act="brain-forget" data-key="brain-forget">Dimentica tutto</button>') + '</div>' + (ui.today < L.OS_START ? '<p class="hint">Proposte e messaggi partono ' + L.dayLong(L.OS_START) + '. Per ora raccoglie le ore e i ricordi.</p>' : '') + '</div></div>';
  }

  function brainHint() {
    var B = L.BRAIN;
    if (!B.on(state, 'quiet')) return '';
    return (ui.today < L.OS_START ? 'Dal ' + dm(L.OS_START) + ' arrivano' : 'Arrivano') + (B.muted(state, 'giornata') ? ' in un messaggio solo, la mattina. ' : ' in due messaggi: mattina e ' + B.eveningTime(state) + '. ');
  }

  function changed(date, quiet) {
    var prev = game;
    replay();
    if (ui.fxAnchor && !quiet) ui.hold = ui.fxAnchor.key; // keepPlace: the control just used stays under the pointer
    feedback(prev, game, date);
    fireEvents();
    save(); refreshBar();
    if (date) scheduleVault(date);
    updateHud(); renderHeader(); renderFocus();
    if (quiet) softRender(); else queueRender();
    phoneQueue(false);
  }
  function anchorFrom(el, row) {
    if (!el || !el.getBoundingClientRect) return null;
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top, row: row || null, key: el.getAttribute('data-key') };
  }

  function setVal(date, id, v) {
    if (date > ui.today || beforeStart(date)) return;
    var e = state.entries[date] || {};
    if (v == null) delete e[id]; else e[id] = v;
    if (Object.keys(e).length) state.entries[date] = e; else delete state.entries[date];
    if (v != null) L.setSkip(state, date, id, null);
    changed(date);
  }
  function effOf(h, date) {
    try { return L.effectiveValue(state, h, date) || {}; } catch (e) { return { value: L.value(state, date, h.id), manual: L.value(state, date, h.id) }; }
  }

  function toggle(date, id) {
    var h = L.findHabit(state, id); if (!h) return;
    var on = L.valueOf(state, h, date) !== true;
    if (on) setVal(date, id, true);
    else setVal(date, id, effOf(h, date).autoValue === true ? false : null);
    playSound(on ? 'check' : 'uncheck');
  }

  function setYesNo(date, id, yes) {
    var h = L.findHabit(state, id); if (!h) return;
    var cur = L.value(state, date, id);
    if (cur === yes) { setVal(date, id, null); playSound('uncheck'); return; }
    setVal(date, id, yes);
    playSound(yes ? 'check' : 'uncheck');
  }
  function useAuto(date, id) {
    var h = L.habitOn(state, L.findHabit(state, id), date); if (!h) return;
    var before = L.isDone(h, L.valueOf(state, h, date));
    setVal(date, id, null);
    var after = L.isDone(h, L.valueOf(state, h, date));
    if (after !== before) playSound(after ? 'check' : 'uncheck');
  }
  function clampAuto(h, v) { return h.auto === 'garminSleep' ? Math.min(100, v) : v; }
  function roundTo(h, v) {
    var f = Math.pow(10, h.decimals != null ? h.decimals : 2);
    return Math.round(v * f) / f;
  }
  function setNumber(date, h, v) {
    h = L.habitOn(state, h, date);
    var before = L.isDone(h, L.valueOf(state, h, date));
    setVal(date, h.id, v);
    var after = L.isDone(h, L.valueOf(state, h, date));
    if (!before && after) playSound(h.goal != null ? 'xp' : 'check');
    else if (before && !after) playSound('uncheck');
  }
  function step(date, id, dir) {
    var h = L.findHabit(state, id); if (!h) return;
    var cur = L.value(state, date, id), v;
    if (typeof cur !== 'number') {
      var av = effOf(h, date).autoValue;
      if (typeof av === 'number') cur = av;
    }
    if (typeof cur !== 'number') {
      var last = L.lastValue(state, id, date);
      if (h.goal == null && last != null) v = last;
      else if (dir > 0) v = h.step; else return;
    } else v = Math.max(0, cur + dir * h.step);
    if (v <= 0 && h.auto) { setNumber(date, h, null); return; }
    setNumber(date, h, roundTo(h, clampAuto(h, v)));
  }
  function numChange(t) {
    var id = t.getAttribute('data-id'), d = t.getAttribute('data-date'), h = L.findHabit(state, id);
    if (!h) return;
    var raw = t.value.trim();
    ui.fxAnchor = anchorFrom(t, id);
    if (raw === '') { setNumber(d, h, null); return; }
    var v = L.parseHabitNum ? L.parseHabitNum(h, raw) : L.parseNum(raw);
    if (v == null || v < 0 || (h.auto === 'garminSleep' && v > 100)) { t.classList.add('bad'); return; }
    t.classList.remove('bad');
    setNumber(d, h, roundTo(h, v));
  }

  function timerToggle(anchor) {
    if (state.timer) {
      var r = L.timerStop(state, Date.now());
      ui.fvPauses = 0;
      ui.fvRound = { session: null, done: 0 };
      playSound('timer_stop');
      focusSay('fermato');
      if (r && r.addedHours > 0) {
        var h = L.findHabit(state, r.habitId);
        ui.fxAnchor = anchor;
        toast({ kind: 'gain', icon: ic('timer'), title: 'Studio: +' + L.fmtNum(r.addedHours) + ' h' + (r.subject ? ' · ' + r.subject : ''),
          body: (r.date === ui.today ? 'Aggiunte a oggi' : 'Aggiunte a ' + L.shortIT(r.date)) + ' · totale ' + L.fmtNum(r.after) + ' ' + esc((h && h.unit) || 'h') });
      } else if (r) {
        toast({ icon: ic('timer'), title: 'Cronometro fermato', body: 'Meno di 8 minuti: nessuna ora aggiunta.' });
      }
      changed(r ? r.date : null);
    } else {
      var th = L.timerHabit(state);
      if (!th) return;

      var pick = anchor && anchor.getAttribute && anchor.getAttribute('data-subject');
      if (pick) ui.subject = pick;
      L.timerStart(state, Date.now(), th.id, pick || subjectChoice(todaySubjectList()) || undefined);
      ui.fvPauses = 0;
      playSound('timer_start');
      focusSay('avviato');
      save(); refreshBar(); renderHeader(); renderFocus(); queueRender();
    }
  }
  function updateTimers() {
    if (!state) return;
    var ms = L.timerElapsedMs(state, Date.now());
    var txt = state.timer ? L.timerText(ms) : '';
    Array.prototype.forEach.call(document.querySelectorAll('[data-timer-text]'), function (el) { el.textContent = txt; });
    if (txt !== ui.lastTimerText) refreshBar();
    if (state.timer) {
      var fr = null;
      try { fr = L.focusView(state, ui.today, Date.now()); } catch (e) { fr = null; }
      fvRoundCheck(fr);
    }
    updateFocus();
    updateGiornata();
  }

  function fvRoundCheck(f) {
    if (!f || !f.rounds || !state || !state.timer) return;
    var s = state.timer.startMs, done = f.rounds.done, r = ui.fvRound;
    if (!r || r.session !== s) { ui.fvRound = { session: s, done: done }; return; }
    if (done <= r.done) return;
    r.done = done;
    if (f.mode !== 'running' || !ui.focusOpen) return;
    playSound('round');
    toast({ icon: ic('timer'), title: 'Round ' + L.roman(done) + ' chiuso' + (f.status === 'vacation' ? '' : ' · +' + G.RULES.roundXp + ' XP' + (game && game.mult > 1 ? ' ×' + L.fmtNum(game.mult) : '') + ' alla fermata') });
  }

  var fvShown = null;
  var fvLineShown = null;

  function timerPauseToggle() {
    if (!state || !state.timer) return;
    var now = Date.now();
    if (L.timerPaused(state)) { L.timerResume(state, now); playSound('timer_start'); focusSay('avviato'); }
    else { L.timerPause(state, now); ui.fvPauses = (ui.fvPauses || 0) + 1; playSound('uncheck'); focusSay('in pausa'); }
    save(); refreshBar(); renderHeader(); renderFocus(); softRender();
  }
  function focusSay(text) { var el = $('fvLive'); if (el) el.textContent = text; }
  function fvInert(on) {

    [document.querySelector('.hdr'), $('side'), $('main'), $('sheet')].forEach(function (el) { if (el) el.inert = on; });
  }
  function openFocus() {
    if (!state) return;
    if (typeof MOTION !== 'undefined') MOTION.cancel();
    if (!ui.focusOpen) {
      var a = document.activeElement;
      ui.focusReturn = { el: a && a !== document.body ? a : null, key: activeKey() };
      ui.focusOpen = true;
    }
    renderFocus();
    setTimeout(function () { var b = document.querySelector('#focusView [data-key="fv-main"]'); if (b) b.focus(); }, 0);
  }
  function closeFocus() {
    if (!ui.focusOpen) return;
    ui.focusOpen = false;
    renderFocus();
    var r = ui.focusReturn; ui.focusReturn = null;
    if (!r) return;
    if (r.el && document.body.contains(r.el) && r.el.focus) r.el.focus({ preventScroll: true });
    else restoreFocus(r.key);
  }
  function fvKey(f) { return f ? f.mode + '|' + f.reached + '|' + f.date + '|' + (f.habit ? f.habit.id : '') + '|' + (f.rounds ? f.rounds.total : 0) : ''; }

  function fvDay(d) {
    if (d === ui.today) return 'oggi';
    if (d === L.addDays(ui.today, -1)) return 'ieri';
    return (+d.slice(8, 10)) + ' ' + L.MESI[+d.slice(5, 7) - 1];
  }
  function fvTotal(f) {
    var day = fvDay(f.date);
    return day.charAt(0).toUpperCase() + day.slice(1) + ' ' + f.totalText + (f.goalText ? ' su ' + f.goalText : '');
  }
  function fvLeft(f) {
    if (f.goal == null) return '';
    if (!f.reached) return 'Mancano ' + L.timerText(Math.ceil(f.remainingMs / 60000) * 60000);
    var over = f.overMs >= 60000 ? '+' + L.timerText(f.overMs) + ' oltre l\'obiettivo' : 'Obiettivo raggiunto';
    return f.mode === 'idle' ? over : over + ' · Ferma per segnare le ore';
  }
  function fvPreview(f) {
    var unit = (f.habit && f.habit.unit) || 'h';
    if (f.mode === 'idle') return 'Segnate ' + fvDay(f.date) + ': ' + L.fmtNum(f.recorded) + ' ' + unit;
    if (!f.preview || !(f.preview.addedHours > 0)) return 'Meno di 8 minuti: fermando non si aggiunge niente';
    return 'Fermando: +' + L.fmtNum(f.preview.addedHours) + ' ' + unit + ' a ' + fvDay(f.date);
  }
  function fvChips(f) {
    var out = [];
    if (f.otherDay) out.push('Le ore vanno a ' + (f.date === L.addDays(ui.today, -1) ? 'ieri, ' : '') + (+f.date.slice(8, 10)) + ' ' + L.MESI[+f.date.slice(5, 7) - 1]);
    var oggi = f.otherDay ? 'quel giorno' : 'oggi';
    if (f.status === 'vacation') out.push('In vacanza' + (f.vacation ? ' (' + f.vacation + ')' : '') + ': facoltativa, a obiettivo raggiunto +' + L.VAC_BONUS_XP + ' XP extra');
    else if (f.status === 'skipped') out.push('Saltata: fermando, le ore la tolgono da saltata');
    else if (f.status === 'notRequired') out.push(f.otherDay ? 'Quel giorno non è richiesta' : 'Oggi non è richiesta');
    return out.length ? '<div class="fv-chips">' + out.map(function (c) { return '<span class="chip fv-chip">' + esc(c) + '</span>'; }).join('') + '</div>' : '';
  }

  function fvButtons(f, pick) {
    if (f.mode === 'idle') return (pick || '') + '<button class="btn btn-primary fv-btn" data-act="timer" data-key="fv-main">' + ic('play') + '<span>Avvia</span></button>';
    return '<button class="btn btn-primary fv-btn" data-act="timer-pause" data-key="fv-main">' +
      (f.mode === 'paused' ? ic('play') + '<span>Riprendi</span>' : ic('pause') + '<span>Pausa</span>') + '</button>' +
      '<button class="btn fv-btn" data-act="timer" data-key="fv-stop">' + ic('stop') + '<span>Ferma e segna</span></button>';
  }

  function fvNext() {
    try { return gdNextText(L.scheduleNow(L.dayBlocks(state, ui.today, ui.today), nowMin()).next); } catch (e) { return ''; }
  }

  function fvWhen(f) {
    if (f.mode === 'idle') return 'idle';
    if (f.mode === 'paused') return 'pause';
    if (f.reached) return f.overMs < 60000 ? 'goal' : 'over';
    return ui.fvPauses > 0 ? 'resume' : 'run';
  }

  function fvExtra(f) {
    var x = { mult: 1, streakStart: 0, xpToday: null, line: null, picker: '' };
    if (!f || !f.habit) return x;
    if (f.mode === 'idle') x.picker = subjectPicker(todaySubjectList(), 'fv-subject');
    else if (state.timer && state.timer.subject) x.subject = state.timer.subject;
    if (game) {
      x.mult = typeof game.mult === 'number' ? game.mult : 1;
      x.streakStart = game.streakStart || 0;
      var dr = G.dayResult(game, f.date);
      x.xpToday = dr && typeof dr.xpGain === 'number' ? dr.xpGain : null;
    }
    try {
      var H = window.HEROES, when = fvWhen(f);
      var pairs = (H && H.lines && Array.isArray(H.lines.focus) ? H.lines.focus : []).filter(function (p) { return p && p.when === when; });

      var quotes = [], ch = game ? game.chapter || 1 : 1;
      (H && Array.isArray(H.chapters) ? H.chapters : []).forEach(function (c) {
        if (!c || !(c.n <= ch) || !Array.isArray(c.quotes)) return;
        c.quotes.forEach(function (q) {
          if (q && typeof q.it === 'string') quotes.push({ strike: '', line: q.it, author: q.author, work: q.work });
        });
      });
      var nq = Math.min(quotes.length, Math.floor(pairs.length / 3)), off = +f.date.slice(8, 10) || 0, pool = pairs.slice();
      for (var i = 0; i < nq; i++) pool.push(quotes[(off + i) % quotes.length]);
      x.line = L.focusLine(pool, [f.date, f.habit.id, f.rounds.done, when, ui.fvPauses].join('|'));
    } catch (e) { x.line = null; }
    return x;
  }

  function fvHead(f, x) {
    if (!x) return '';
    if (x.streakStart > 0) return ' · Giorno ' + (x.streakStart + 1) + ' di fila · ×' + L.fmtNum(x.mult) + ' XP';
    return ' · ×' + L.fmtNum(x.mult != null ? x.mult : 1) + ' XP';
  }

  function fvRounds(f) {
    var r = f.rounds;
    if (f.goal == null || !r || !r.total) return '';
    var out = '<div class="fv-rounds" data-fv="rounds">';
    for (var i = 1; i <= r.total; i++) out += '<span class="fv-r ' + (i <= r.done ? 'done' : i === r.current ? 'cur' : 'todo') + '" data-r="' + i + '">' + L.roman(i) + '</span>';
    out += '</div><div class="fv-track" aria-hidden="true">';
    for (var h = 0; h <= Math.floor(f.goal); h++) out += '<i class="fv-tick" style="left:' + pctW(h / f.goal) + '"></i>';
    if (f.goal % 1) out += '<i class="fv-tick" style="left:100.0%"></i>';
    return out + '<i class="fv-bar-rec" data-fv="barRec" style="width:' + pctW(f.recordedFrac) + '"></i>' +
      '<i class="fv-bar-run" data-fv="barRun" style="left:' + pctW(f.recordedFrac) + ';width:' + pctW(f.progress - f.recordedFrac) + '"></i></div>';
  }

  function fvCaption(f, x) {
    var out = [], r = f.rounds;
    if (f.goal != null && r) {
      if (!f.reached) { if (r.current) out.push('Ancora ' + Math.ceil(r.toNextMs / 60000) + ' min al round ' + L.roman(r.current)); }
      else if (f.overMs >= 60000) out.push('+' + L.timerText(f.overMs) + ' oltre');
      else out.push(f.mode === 'idle' ? 'Obiettivo raggiunto' : 'Obiettivo raggiunto · Ferma per segnare le ore');
    }
    if (x && x.xpToday != null) out.push(signed(x.xpToday) + ' XP ' + fvDay(f.date));
    return out.join(' · ');
  }
  function focusHtml(f, next, x) {
    var close = '<button class="btn btn-ghost fv-x" data-act="focus-close" data-key="fv-close">' + ic('x') + '<span>Esci (Esc)</span></button>';
    if (!f || !f.habit) {
      return '<div class="fv-top"><h2 id="fvTitle" class="fv-title">' + ic('timer') + '<span>Focus</span></h2>' + close + '</div>' +
        '<div class="fv-main"><p class="fv-empty">Nessuna abitudine con il cronometro. Attivalo in Impostazioni.</p>' +
        (f && f.mode !== 'idle' ? '<div class="fv-btns">' + fvButtons(f) + '</div>' : '') + '</div>';
    }
    var h = f.habit;
    var since = f.mode === 'idle' ? '' : 'Iniziato alle ' + f.startedAt + (x && x.subject ? ' · ' + x.subject : '') + (f.pausedAt ? ' · in pausa dalle ' + f.pausedAt : '');

    var ln = x && x.line, line = '';
    if (ln) {
      line = '<p class="fv-strike" data-fv="strike">' + esc(ln.strike) + '</p>' +
        '<p class="fv-line" data-fv="line">' + esc(ln.line) + '</p>' +
        '<p class="fv-by" data-fv="by">' + esc(ln.author ? ln.author + (ln.work ? ' · ' + ln.work : '') : '') + '</p>';
    }
    return '<div class="fv-top"><h2 id="fvTitle" class="fv-title">' + habitIcon(h, 'fv-icon') + '<span>' + esc(h.name) + '</span>' +
      '<span class="fv-head" data-fv="head">' + esc(fvHead(f, x)) + '</span></h2>' + close + '</div>' +
      '<div class="fv-main">' + fvChips(f) +
      line +
      '<b class="fv-clock" data-fv="clock">' + esc(f.clock) + '</b>' +
      fvRounds(f) +
      '<p class="fv-caption" data-fv="caption">' + esc(fvCaption(f, x)) + '</p>' +
      '<p class="fv-meta"><span class="fv-total" data-fv="total">' + esc(fvTotal(f)) + '</span>' +
      '<span class="fv-left" data-fv="left">' + esc(fvLeft(f)) + '</span>' +
      '<span class="fv-preview" data-fv="preview">' + esc(fvPreview(f)) + '</span></p>' +
      '<div class="fv-btns">' + fvButtons(f, x && x.picker) + '</div>' +
      '<p class="fv-since">' + esc(since) + '<span data-fv="next">' + esc((since && next ? ' · ' : '') + (next || '')) + '</span></p></div>';
  }

  function artError(e) {
    var t = e && e.target;
    if (!t || t.tagName !== 'IMG' || !t.closest) return;
    var box = t.closest('[data-art]');
    if (box) box.hidden = true;
  }

  function renderFocus() {
    var el = $('focusView'), body = $('fvBody');
    if (!el || !body) return;
    if (!ui.focusOpen || !state) {
      if (!el.hidden) { el.hidden = true; body.innerHTML = ''; fvInert(false); }
      fvShown = null;
      return;
    }
    var key = el.contains(document.activeElement) ? activeKey() : null, f = null;
    try { f = L.focusView(state, ui.today, Date.now()); } catch (e) { console.error('focus', e); }
    var x = fvExtra(f);
    body.innerHTML = focusHtml(f, fvNext(), x);
    fvLineShown = x.line ? JSON.stringify(x.line) : null;
    el.className = 'fv' + (f && f.mode === 'paused' ? ' paused' : '') + (f && f.mode === 'running' ? ' run' : '') + (f && f.reached ? ' full' : '');
    fvShown = fvKey(f);
    if (el.hidden) { el.hidden = false; fvInert(true); }
    if (key) {
      var b = el.querySelector('[data-key="' + key + '"]') || el.querySelector('[data-key="fv-main"]');
      if (b) b.focus({ preventScroll: true });
    }
  }
  function fvSet(name, text) {
    var el = document.querySelector('#focusView [data-fv="' + name + '"]');
    if (el && el.textContent !== text) el.textContent = text;
  }

  function fvBar(name, a, b) {
    var el = document.querySelector('#focusView [data-fv="' + name + '"]');
    if (!el) return;
    var l = pctW(a), w = pctW(b - a);
    if (el.style.left !== l) el.style.left = l;
    if (el.style.width !== w) el.style.width = w;
  }

  function fvRoundsSet(r) {
    if (!r) return;
    Array.prototype.forEach.call(document.querySelectorAll('#focusView [data-r]'), function (el) {
      var i = +el.getAttribute('data-r'), c = 'fv-r ' + (i <= r.done ? 'done' : i === r.current ? 'cur' : 'todo');
      if (el.className !== c) el.className = c;
    });
  }

  function updateFocus() {
    if (!ui.focusOpen || !state) return;
    var f;
    try { f = L.focusView(state, ui.today, Date.now()); } catch (e) { return; }
    if (fvKey(f) !== fvShown) { renderFocus(); return; }
    if (!f || !f.habit) return;
    var x = fvExtra(f), ln = x.line ? JSON.stringify(x.line) : null;
    if (ln !== fvLineShown) {

      if (!ln || !fvLineShown) { renderFocus(); return; }
      fvSet('strike', x.line.strike); fvSet('line', x.line.line);
      fvSet('by', x.line.author ? x.line.author + (x.line.work ? ' · ' + x.line.work : '') : '');
      fvLineShown = ln;
    }
    fvSet('clock', f.clock); fvSet('total', fvTotal(f)); fvSet('left', fvLeft(f)); fvSet('preview', fvPreview(f));
    fvSet('caption', fvCaption(f, x)); fvSet('head', fvHead(f, x));
    fvBar('barRec', 0, f.recordedFrac); fvBar('barRun', f.recordedFrac, f.progress);
    fvRoundsSet(f.rounds);
    var nx = fvNext();
    fvSet('next', (f.mode !== 'idle' && nx ? ' · ' : '') + nx);
  }

  // sounds: at most two at once, always through host.sound, never an <audio> of the page (see web/host.js)
  var playing = [], lastPlay = {};
  function playSound(name) {
    if (!soundOn() || SOUND_NAMES.indexOf(name) < 0) return;
    var now = Date.now();
    if (lastPlay[name] && now - lastPlay[name] < 300) return;
    playing = playing.filter(function (a) { return !a._done; });
    if (playing.length >= 2) return;
    var a = {}, vol = state.settings.sound.volume;
    lastPlay[name] = now;
    playing.push(a);
    host.sound(name, typeof vol === 'number' ? clamp01(vol) : 0.4).then(function () { a._done = true; });
  }

  function floatText(x, y, text, kind) {
    var fx = $('fx'); if (!fx) return;
    var el = document.createElement('div');
    el.className = 'float ' + (kind || 'gain');
    el.textContent = text;
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
    fx.appendChild(el);
    setTimeout(function () { el.remove(); }, 1600);
  }
  function hudPoint(sel) {
    var el = document.querySelector(sel) || $('hdrStat');
    if (!el || el.offsetParent === null) el = $('hdrStat');
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + 4 };
  }
  function shake(el) {
    if (!el) return;
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    setTimeout(function () { el.classList.remove('shake'); }, 700);
  }
  function feedback(prev, cur, date) {
    var a = ui.fxAnchor; ui.fxAnchor = null;
    if (!prev || !cur || !a) return;
    var dx = cur.xp - prev.xp;

    var pd = date && G.dayResult(prev, date), cd = date && G.dayResult(cur, date);
    var hurt = !!(pd && cd && cd.xpLoss < pd.xpLoss);
    if (dx) floatText(a.x, a.y, signed(dx) + ' XP', dx > 0 ? 'gain' : 'loss');
    if (hurt) { ui.shakeRow = a.row; shake($('hud')); shake($('hdrStat')); }
    else if (dx > 0) { var b = document.querySelector('#hud .bar-xp'); if (b) { b.classList.remove('glow'); void b.offsetWidth; b.classList.add('glow'); } }
  }

  function toast(o) {
    var box = $('toasts'); if (!box) return;
    while (box.children.length >= 4) box.firstChild.remove();
    var el = document.createElement('div');
    el.className = 'toast ' + (o.kind || '');
    el.innerHTML = '<div class="toast-ic">' + (o.icon || '') + '</div><div class="toast-txt"><b>' + esc(o.title) + '</b>' +
      (o.body ? '<span>' + o.body + '</span>' : '') + '</div>';
    box.appendChild(el);
    setTimeout(function () { el.classList.add('out'); }, o.ms || 4200);
    setTimeout(function () { el.remove(); }, (o.ms || 4200) + 400);
  }
  var overlayQueue = [], overlayOpen = false, overlayTimer = null, overlayReturn = null, overlayCur = null;
  function showOverlay(o) { overlayQueue.push(o); if (!overlayOpen) nextOverlay(); }

  function levelQuote(d) {
    try {
      var H = window.HEROES, c = +d.chapter, n = +d.level, q;
      if (!H || !(c >= 1 && c <= G.CHAPTERS.length) || !(n >= 1)) return null;
      if (c === G.CHAPTERS.length) {
        var ls = H.lines.levelup;
        q = ls[n % ls.length];
        return q && q.line ? { text: String(q.line) } : null;
      }
      var qs = H.chapters[c - 1].quotes;
      q = qs[n % qs.length];
      return q && q.it ? { text: String(q.it), author: q.author || '', work: q.work || '' } : null;
    } catch (e) { return null; }
  }

  function chapterOverlay(c) {
    c = Math.max(1, Math.min(G.CHAPTERS.length, Math.floor(+c) || 1));
    var o = { type: 'chapter', chapter: c, name: G.CHAPTERS[c - 1].full, art: '', pos: '', episode: '', sources: [], line: '' };
    try {
      var H = window.HEROES, h = H && H.chapters && H.chapters[c - 1];
      if (h && h.n === c) {
        if (h.full) o.name = String(h.full);
        o.art = h.art ? String(h.art) : '';
        o.pos = h.pos ? String(h.pos) : '';
        o.episode = h.episode && h.episode.text ? String(h.episode.text) : '';
        o.sources = h.episode && h.episode.sources && h.episode.sources.length ? h.episode.sources.map(String) : [];
        if (c === G.CHAPTERS.length && H.lines && H.lines.chapterTu && H.lines.chapterTu[0]) o.line = String(H.lines.chapterTu[0].line || '');
      }
    } catch (e) {  }
    return o;
  }

  function overlayHtml(o) {
    var html, btn = 'Continua', act = 'ov-close';
    if (o.type === 'chapter') {

      html = (o.art ? '<div class="ch-art" data-art><img src="' + esc(o.art) + '" alt=""' + (o.pos ? ' style="object-position:' + esc(o.pos) + '"' : '') + '></div>' : '') +
        '<div class="ov-back"></div><div class="ov-card ch-card" role="dialog" aria-modal="true" aria-labelledby="ovTitle">' +
        '<div class="ov-kicker ch-kicker">Capitolo ' + L.roman(o.chapter) + '</div>' +
        '<h2 id="ovTitle" class="ch-name">' + esc(o.name) + '</h2>' +
        (o.episode ? '<p class="ch-episode">' + esc(o.episode) + '</p>' : '') +
        (o.line ? '<p class="ch-line">' + esc(o.line) + '</p>' : '') +
        (o.sources && o.sources.length ? '<p class="ch-src">Fonti: ' + o.sources.map(function (s) { return esc(String(s).replace(/^https?:\/\//, '')); }).join(' · ') + '</p>' : '');
      act = 'overlay-continue';
    } else {
      html = '<div class="ov-back" data-act="ov-close"></div><div class="ov-card" role="dialog" aria-modal="true" aria-labelledby="ovTitle">';
      if (o.type === 'levelup') {
        var q = o.compact ? null : o.quote;
        html += '<div class="ov-crest">' + I.level(o.level, { size: 150, current: true }) + '</div>' +
          '<h2 id="ovTitle" class="ov-title"><b class="ov-roman">' + L.roman(o.inChapter) + '</b></h2>' +
          '<div class="ov-name">' + esc(o.label) + '</div>' +
          (q && q.text ? '<blockquote class="ov-quote">' + esc(q.text) +
            (q.author ? '<cite>' + esc(q.author) + (q.work ? ' · ' + esc(q.work) : '') + '</cite>' : '') + '</blockquote>' : '');
      } else if (o.type === 'medal') {
        html += '<div class="ov-crest medal-pop">' + I.medal(o.id, o.tier, true, { size: 150 }) + '</div>' +
          '<div class="ov-kicker">Medaglia ' + esc(TIER_NAME[o.tier] || '') + '</div><h2 id="ovTitle" class="ov-title sm">' + esc(o.name) + '</h2>' +
          (o.body ? '<p class="ov-body">' + esc(o.body) + '</p>' : '');
      } else if (o.type === 'fullday') {
        html += '<div class="ov-crest">' + I.ui('sparkle', { size: 120 }) + '</div>' +
          '<h2 id="ovTitle" class="ov-title sm">Giornata piena!</h2><p class="ov-body">' + esc(o.body || 'Tutte le abitudini richieste fatte.') + '</p>';
      }
    }
    return html + '<button class="btn btn-primary ov-btn" data-act="' + act + '" data-key="ov-close">' + btn + '</button></div>';
  }
  function nextOverlay() {
    var ov = $('overlay'), o = overlayQueue.shift();
    clearTimeout(overlayTimer); overlayTimer = null;
    if (!o) {
      overlayOpen = false; overlayCur = null; ov.hidden = true; ov.innerHTML = ''; ov.className = 'overlay';
      if (overlayReturn && overlayReturn.focus) try { overlayReturn.focus(); } catch (e) {  }
      overlayReturn = null;
      return;
    }
    if (!overlayOpen) overlayReturn = document.activeElement;
    overlayOpen = true; overlayCur = o;
    ov.className = 'overlay ov-' + o.type;
    ov.innerHTML = overlayHtml(o);
    ov.hidden = false;
    var b = ov.querySelector('.ov-btn'); if (b) setTimeout(function () { b.focus(); }, 30);

    var ms = o.type === 'levelup' ? 3500 : o.type === 'chapter' ? null : o.type === 'fullday' ? 3800 : 7000;
    if (ms) overlayTimer = setTimeout(nextOverlay, ms);
  }

  function levelupQueued(date) {
    var all = overlayQueue.concat(overlayOpen && overlayCur ? [overlayCur] : []);
    for (var i = 0; i < all.length; i++) if (all[i].type === 'levelup' && all[i].date === date) return true;
    return false;
  }
  function medalInfo(id) {
    var ms = (game && game.medals) || [];
    for (var i = 0; i < ms.length; i++) if (ms[i].id === id) return ms[i];
    return null;
  }
  function animate(e) {
    var parts = String(e.key || '').split(':');
    switch (e.type) {
      case 'levelup':
        var ld = e.data || {}, lv = ld.level || +parts[1] || game.level;
        if (!ld.level) ld = { level: lv, chapter: G.chapterOf(lv), inChapter: G.inChapter(lv) };
        showOverlay({ type: 'levelup', level: lv, label: G.levelLabel(lv), inChapter: ld.inChapter, chapter: ld.chapter,
          quote: levelQuote(ld), compact: levelupQueued(e.date), date: e.date });
        break;
      case 'chapter': showOverlay(chapterOverlay((e.data && e.data.chapter) || +parts[1])); break;
      case 'mult': toast({ kind: 'mult', icon: ic('flame'), title: e.title }); break;
      case 'medal':
        var m = medalInfo(parts[1]) || { id: parts[1], tier: 'bronzo', name: e.title };
        showOverlay({ type: 'medal', id: m.id, tier: m.tier, name: m.name, body: m.desc || e.body });
        break;
      case 'fullday':
        if (e.date === ui.today) showOverlay({ type: 'fullday', body: e.body });
        else toast({ kind: 'gold', icon: ic('sparkle'), title: e.title, body: esc(e.body || L.shortIT(e.date)) });
        break;
      case 'penalty':
        var p = hudPoint('#hud .bar-xp');
        floatText(p.x, p.y, e.title, 'loss big');
        shake($('hud')); shake($('hdrStat'));
        document.body.classList.remove('hurt'); void document.body.offsetWidth; document.body.classList.add('hurt');
        setTimeout(function () { document.body.classList.remove('hurt'); }, 900);
        toast({ kind: 'loss', icon: ic('alert'), title: 'Penalità ' + (e.date === ui.today ? 'di oggi' : 'del ' + L.shortIT(e.date)), body: esc(e.title) + (e.body ? ' · ' + esc(e.body) : '') });
        break;
      case 'shieldEarned': toast({ kind: 'shield', icon: ic('shield'), title: e.title || 'Nuovo scudo', body: esc(e.body || '7 giorni buoni di fila') }); break;
      case 'shieldUsed': toast({ kind: 'shield', icon: ic('shield'), title: e.title || 'Scudo usato', body: esc(e.body || 'Niente penalità e la serie resta') }); break;
      case 'areaLevelup':
        toast({ kind: 'area', icon: '<span class="hicon" data-area="' + esc(parts[1]) + '">' + I.area(parts[1]) + '</span>', title: e.title, body: esc(e.body || '') });
        break;
      default: if (e.title) toast({ title: e.title, body: esc(e.body || '') });
    }
  }
  function fireEvents() {
    var evs;
    try { evs = G.unseenEvents(state, game, ui.today) || []; } catch (e) { console.error(e); return; }
    if (!evs.length) return;
    var gioco = state.settings.notifications.gioco, notifyOn = !gioco || gioco.on !== false;
    var penalties = evs.filter(function (e) { return e.type === 'penalty'; });
    evs.forEach(function (e) {

      if (e.notify && notifyOn && e.type !== 'levelup') host.notify(e.title, e.body || '', { id: 'game:' + e.key, silent: soundOn() });
      if (e.type === 'penalty' && e !== penalties[penalties.length - 1]) return;
      if (e.sound) playSound(e.sound);
      animate(e);
    });
    G.markSeen(state, evs, ui.today);
  }

  function vaultOn() { return host.isNative && !noVault(); } // on, and with a folder chosen
  function scheduleVault(date) {
    if (noVault() || !date) return;
    if (date > ui.today || beforeStart(date)) return;
    if (state.vaultPending.indexOf(date) < 0) state.vaultPending.push(date);
    if (flushing) vaultDirty[date] = true;
    clearTimeout(vaultTimer);
    vaultTimer = setTimeout(flushVault, 5000);
  }

  function vaultAgenda(d, today) {
    var j = ext.agendaJson;
    if (!j || !Array.isArray(j.events) || d < L.addDays(today, -7)) return undefined;
    return L.agendaEvents(j);
  }
  function writeJob(j) {
    return host.vaultRead(j.path).then(function (r) {
      var existing = r && r.exists ? r.text : null;
      var out = j.build(existing);
      if (!out) throw new Error('marcatori del blocco abitudini non validi, nota non toccata');
      var done = function () {
        if (!j.date) return;
        if (Object.keys(out.owned || {}).length) state.vaultOwned[j.date] = out.owned;
        else delete state.vaultOwned[j.date];
      };
      if (existing !== null && out.text === existing) { done(); return; }
      return host.vaultWrite(j.path, out.text).then(done);
    });
  }
  function flushVault() {
    clearTimeout(vaultTimer); vaultTimer = null;
    if (!state || !vaultOn()) return Promise.resolve();
    if (flushing) { flushAgain = true; return Promise.resolve(); }

    state.vaultPending = state.vaultPending.filter(function (d) { return !beforeStart(d); });
    var dates = state.vaultPending.slice().sort();
    if (!dates.length) return Promise.resolve();
    flushing = true; lastAttempt = Date.now(); vaultDirty = {};
    var today = ui.today, weeks = [], errors = [], okDaily = {}, okWeek = {};
    dates.forEach(function (d) { var k = weekOf(d); if (weeks.indexOf(k) < 0) weeks.push(k); });

    var pub = game;
    try { if (G.publicReplay) pub = G.publicReplay(state, today); } catch (e) { console.error('GAME.publicReplay', e); }
    var jobs = dates.map(function (d) {
      return { path: L.dailyPath(d), date: d, build: function (t) {
        var out = L.dailyNote(t, state, d, { xp: G.dayXp(pub, d), today: today, agenda: vaultAgenda(d, today) });
        return d === today ? withGlance(out, glanceLines()) : out;
      } };
    }).concat(weeks.map(function (k) {
      return { path: L.weeklyPath(k), date: null, week: k, build: function (t) {
        return L.weeklyNote(t, state, k, today, { xp: G.weekXp(pub, k), level: game.level, levelName: game.levelName, inChapter: game.inChapter });
      } };
    }));
    var p = Promise.resolve();
    jobs.forEach(function (j) {
      p = p.then(function () {
        return writeJob(j).then(function () {
          if (j.week) okWeek[j.week] = true; else okDaily[j.date] = true;
        }).catch(function (e) { errors.push(j.path.split('/').pop() + ': ' + errText(e)); });
      });
    });
    return p.then(function () {
      flushing = false;

      var dirty = vaultDirty; vaultDirty = {};
      var written = dates.filter(function (d) { return okDaily[d] && okWeek[weekOf(d)] && !dirty[d]; });
      state.vaultPending = state.vaultPending.filter(function (d) { return written.indexOf(d) < 0; });
      if (!errors.length) ui.vault = { ok: true, msg: '', at: new Date() };
      else ui.vault = { ok: false, msg: errors.join(' · '), at: written.length ? new Date() : ui.vault.at };
      if (Object.keys(dirty).length) flushAgain = true;
      save(); refreshBar(); softRender();
      if (flushAgain) { flushAgain = false; clearTimeout(vaultTimer); vaultTimer = setTimeout(flushVault, 5000); }
    });
  }

  function applyVaultRoot(r) {
    if (!r) return;
    ui.vaultRoot = r.path || ''; ui.vaultExists = !!r.exists;
    if (state.settings.vault.root !== ui.vaultRoot) { state.settings.vault.root = ui.vaultRoot; save(); }
    softRender();
  }

  function activeKey() { var a = document.activeElement; return a && a.getAttribute ? a.getAttribute('data-key') : null; }
  function restoreFocus(key, caret) {
    if (!key) return;
    var el = document.querySelector('[data-key="' + key.replace(/"/g, '') + '"]');
    if (el) el.focus({ preventScroll: true });
    if (el && caret != null && el.type === 'text') try { el.setSelectionRange(caret, caret); } catch (e) {  }
  }

  var moTab = null, moUntil = 0, moTimer = null;
  function motionOn() { try { return localStorage.getItem('os27:animazioni') !== 'no'; } catch (e) { return true; } }
  function motionEnter() {
    if (moTab === ui.tab) return;
    moTab = ui.tab; moUntil = 0;
    if (typeof MOTION === 'undefined' || ui.focusOpen || ui.fs || overlayOpen) return;
    if (MOTION.enter($('view-' + ui.tab), { on: motionOn() })) moUntil = Date.now() + MOTION.PRESET.mac.total + 50;
  }
  function queueRender() {
    if (pointerDown) { renderAfterPointer = true; return; }
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(function () { renderQueued = false; render(); }, 0);
  }

  function softRender() {
    var a = document.activeElement;

    if (moUntil > Date.now()) {
      if (!moTimer) moTimer = setTimeout(function () { moTimer = null; moUntil = 0; softRender(); }, moUntil - Date.now());
      renderHeader(); updateHud(); return;
    }
    if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) { renderHeader(); updateHud(); return; }
    render();
  }
  function render() {
    if (!state || !game) return;
    var key = activeKey(), ae = document.activeElement, caret = ae && ae.tagName === 'INPUT' && ae.type === 'text' ? ae.selectionStart : null;

    if (VIEWS.indexOf(ui.tab) < 0) ui.tab = /^(mese|anno|settimana)$/.test(ui.tab) ? 'andamento' : 'oggi';
    renderHeader(); renderBanner();
    VIEWS.forEach(function (v) { $('view-' + v).hidden = v !== ui.tab; });

    $('hud').hidden = true;
    updateHud();
    var fn = { oggi: renderOggi, agenda: renderAgenda, universita: renderUniversita, progetto: renderProgetto, nutrizione: renderNutrizione,
      allenamento: renderAllenamento, andamento: renderAndamento, schermo: renderSchermo, personaggio: renderPersonaggio, impostazioni: renderImpostazioni }[ui.tab];
    var box = $('view-' + ui.tab);
    function draw() {
      var html;
      try { html = fn(); } catch (e) { console.error(e); html = '<div class="banner err">' + ic('alert') + '<span>Errore nel disegnare la schermata: ' + esc(errText(e)) + '</span></div>'; }
      box.innerHTML = html;
    }
    keepPlace(function () { draw(); if (chartsFit()) draw(); });
    box.querySelectorAll('input[type=date],input[type=time]').forEach(markEmpty);
    if (ui.tab === 'oggi') afterOggi();
    restoreFocus(key, caret);
    motionEnter();
    if (ui.shakeRow) {
      var row = document.querySelector('[data-row="' + String(ui.shakeRow).replace(/"/g, '') + '"]');
      ui.shakeRow = null;
      if (row) { row.classList.add('shake', 'hurt-row'); setTimeout(function () { row.classList.remove('shake', 'hurt-row'); }, 800); }
    }
  }

  // Rewriting the tab must not move the page. WebKit first lays the page out without the content of container queries (@container in
  // styles.css): for that moment it is shorter and the scroll position would go up, so the page keeps its old height until the real
  // layout is done. Scroll anchoring is off: it would hold on to elements that were just replaced. If something above changes size, the
  // control just used (ui.hold) stays where it was, so you can tick one habit after another.
  function keepPlace(write) {
    var root = document.documentElement, key = ui.hold, was = midY(key);
    ui.hold = null;
    root.style.minHeight = root.scrollHeight + 'px'; root.style.overflowAnchor = 'none';
    try { write(); void root.offsetHeight; } finally { root.style.minHeight = root.style.overflowAnchor = ''; }
    var now = midY(key);
    if (was != null && now != null && Math.abs(now - was) >= 1) window.scrollBy(0, now - was);
  }
  // the middle of a control: the tick grows in with a scale, which moves its edges but not its middle. The top of a note: if you made it
  // taller by hand, the redraw gives it its normal height back
  function midY(key) {
    var el = key && document.querySelector('[data-key="' + key.replace(/"/g, '') + '"]'), r = el && el.getBoundingClientRect();
    return r ? r.top + (el.tagName === 'TEXTAREA' ? 0 : r.height / 2) : null;
  }
  function chartsFit() {
    var changed = false;
    document.querySelectorAll('#view-' + ui.tab + ' svg.chart[data-cw]').forEach(function (s) {
      var k = s.getAttribute('data-cw'), w = Math.round(s.getBoundingClientRect().width);
      if (w && w !== s.viewBox.baseVal.width) { ui.cw[k] = w; changed = true; }
    });
    return changed;
  }
  function cw(k, w) { return ui.cw[k] || w; }

  function markEmpty(el) { el.classList.toggle('nd', !el.value); }
  function renderHeader() {
    if (!state || !game) return;

    var paused = L.timerPaused(state);
    var timer = state.timer ? '<span class="timer-pill' + (paused ? ' paused' : '') + '">' +
      '<button class="tp-time" data-act="focus-open" data-key="hdr-focus" title="Apri il focus (f)">' + (paused ? ic('pause') : '<span class="rec"></span>' + ic('timer')) +
      '<span data-timer-text>' + L.timerText(L.timerElapsedMs(state, Date.now())) + '</span></button>' +
      '<button class="tp-stop" data-act="timer" data-key="hdr-timer" title="Ferma il cronometro">Ferma</button></span>' : '';
    $('hdrStat').innerHTML = timer +

      '<span class="hs hs-lv" title="Livello ' + game.level + ' · ' + esc(game.label) + '">' + I.level(game.level, { size: 26, current: true }) +
      '<b>' + L.roman(game.inChapter) + (game.inChapter <= 10 ? '/X' : '') + '</b></span>' +
      '<span class="hs hs-fl" title="Serie di giorni buoni">' + ic('flame') + '<b>' + game.streak + '</b></span>' +
      (game.shields > 0 ? '<span class="hs hs-sh" title="Scudi">' + ic('shield') + '<b>' + game.shields + '</b></span>' : '') +
      (ui.vault.ok === false ? '<span class="hs hs-err" title="Vault non scritto">' + ic('alert') + '</span>' : '');

    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      if (b.getAttribute('data-tab') === ui.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      if (b.getAttribute('data-tab') === 'schermo') b.classList.toggle('warn', L.screenOver(ext.screen, ui.today).length > 0);
    });
  }
  function renderBanner() {
    var html = '';
    if (ui.newer) html += '<div class="banner warn">' + ic('alert') + '<span>Questi dati vengono da una versione più nuova di 27 OS: alcune informazioni potrebbero non essere mostrate. Aggiorna l\'app.</span></div>';
    if (ui.importPreview) {
      var p = ui.importPreview;
      html += '<div class="banner warn">' + ic('alert') + '<span>Importare <b>' + p.habits + '</b> abitudini e <b>' + p.days +
        '</b> giorni registrati da «' + esc(p.name) + '»? I dati attuali verranno sostituiti (resta la copia .bak). Le cartelle del progetto e del vault restano quelle di questo Mac.</span>' +
        '<span><button class="btn btn-sm btn-primary" data-act="import-ok">Sostituisci i dati</button> ' +
        '<button class="btn btn-sm" data-act="import-cancel">Annulla</button></span></div>';
    }
    if (ui.notice) {
      html += '<div class="banner ' + (ui.notice.kind === 'ok' ? 'ok' : ui.notice.kind === 'warn' ? 'warn' : 'err') + '">' + ic(ui.notice.kind === 'ok' ? 'check' : 'alert') + '<span>' +
        esc(ui.notice.text) + '</span><button class="btn btn-sm btn-ghost" data-act="dismiss">Chiudi</button></div>';
    }
    $('banner').innerHTML = html;
  }

  var hudLast = null;
  function hudShell() {
    return '<div class="hud-main">' +
      '<div class="hud-crest" data-h="crest"></div>' +
      '<div class="hud-lv"><div class="hud-title"><b data-h="lvl"></b><span data-h="lvname"></span></div>' +
      '<div class="bar bar-xp" role="progressbar" aria-label="XP del livello" aria-valuemin="0" aria-valuemax="100" data-h="xpbar"><i data-h="xpfill"></i></div>' +
      '<div class="hud-sub"><span data-h="xptext"></span><span class="hud-day" data-h="daytext"></span></div></div></div>' +
      '<div class="hud-stats">' +
      '<div class="hud-stat sh" title="Scudi: ognuno copre un giorno mancato"><div class="hud-col"><div class="hud-lbl">Scudi</div><div class="shields" data-h="shields"></div></div></div>' +
      '<div class="hud-stat fl" title="Serie di giorni buoni e moltiplicatore degli XP"><span class="hud-ic flame">' + ic('flame') + '</span><div class="hud-col"><b class="hud-big" data-h="streak"></b><div class="hud-lbl">serie</div><div class="hud-mult" data-h="mult"></div></div></div>' +
      '</div>';
  }
  function hq(name) { return document.querySelector('#hud [data-h="' + name + '"]'); }
  function updateHud() {
    var el = $('hud'); if (!el || !game) return;
    if (!el.firstChild) { el.innerHTML = hudShell(); hudLast = null; }
    var g = game, last = hudLast;

    if (!last || last.level !== g.level) hq('crest').innerHTML = I.level(g.level, { size: 64, current: true });
    hq('lvl').textContent = g.label;
    hq('lvname').textContent = 'Capitolo ' + L.roman(g.chapter);
    hq('xptext').textContent = fmtInt(g.xpInLevel) + ' / ' + fmtInt(g.xpSpan) + ' XP al ' + L.roman(G.inChapter(g.level + 1)) + ' · totale ' + fmtInt(g.xp);
    var dx = G.dayXp(g, ui.today);
    var dt = hq('daytext');
    dt.textContent = dx == null ? '' : signed(dx) + ' XP oggi';
    dt.className = 'hud-day ' + (dx > 0 ? 'gain' : dx < 0 ? 'loss' : '');
    var fill = hq('xpfill'), target = pctW(g.progress);
    hq('xpbar').setAttribute('aria-valuenow', Math.round(clamp01(g.progress) * 100));
    if (last && g.level > last.level) {
      fill.style.width = '100%';
      setTimeout(function () { fill.style.transition = 'none'; fill.style.width = '0%'; void fill.offsetWidth; fill.style.transition = ''; fill.style.width = target; }, 650);
    } else fill.style.width = target;
    var sh = '';
    for (var i = 0; i < (g.shieldsMax || 3); i++) sh += '<span class="shield' + (i < g.shields ? ' on' : '') + '">' + ic(i < g.shields ? 'shield' : 'shieldEmpty') + '</span>';
    hq('shields').innerHTML = sh;
    hq('shields').setAttribute('aria-label', g.shields + ' scudi su ' + (g.shieldsMax || 3));
    hq('streak').textContent = g.streak;

    var up = g.nextMult > g.mult;
    hq('mult').textContent = up ? 'domani ×' + L.fmtNum(g.nextMult) : '×' + L.fmtNum(g.mult || 1) + ' oggi';
    hq('mult').classList.toggle('up', up);
    hudLast = { level: g.level, xp: g.xp };
  }

  function foodCtx(extra) {
    var c = { state: state, store: nut.store || F.emptyStore(), base: nut.base, baseErr: nut.baseErr, today: ui.today,
      date: ui.nDate, native: !!host.isNative, microOpen: ui.microOpen,
      pending: phrasePending(), undo: ui.phUndo, cw: ui.cw };
    if (extra) Object.keys(extra).forEach(function (k) { c[k] = extra[k]; });
    return c;
  }
  function renderNutrizione() {
    var sd = startDate();
    if (ui.nDate > ui.today) ui.nDate = ui.today;
    if (sd && ui.nDate < sd) ui.nDate = sd <= ui.today ? sd : ui.today;
    return nutritionTabHead() + FU.view(foodCtx({ canBack: canGoBack(ui.nDate), dr: G.dayResult(game, ui.nDate) }));
  }

  function nutritionTabHead() {
    var n = L.nutritionHead(state, ui.today);
    function g(x, u) { return x == null ? '' : 'su ' + fmtInt(x) + u; }
    return tabHead('Nutrizione', 'pasto', [
      { value: n.kcal == null ? null : fmtInt(n.kcal), label: 'kcal oggi',
        sub: n.kcalHi == null ? g(n.kcalGoal, ' kcal') : 'su ' + L.kcalGoalText(n) + ' kcal' },
      { value: n.prot == null ? null : fmtInt(n.prot) + ' g', label: 'proteine oggi', sub: g(n.protGoal, ' g') },
      { value: n.avgKcal == null ? null : fmtInt(n.avgKcal), label: 'kcal in media, 7 giorni',
        sub: n.avgKcal == null ? 'niente segnato' : n.avgDays < 7 ? 'su ' + n.avgDays + (n.avgDays === 1 ? ' giorno segnato' : ' giorni segnati') : 'ieri e i 6 giorni prima' }],
      L.verdictNutrition(n));
  }

  var sheetReturn = null;
  function renderSheet() {
    var el = $('sheet'); if (!el) return;
    if (!ui.fs) {
      if (!el.hidden) { el.hidden = true; el.innerHTML = ''; document.body.classList.remove('sheet-open'); if (sheetReturn && sheetReturn.focus) try { sheetReturn.focus(); } catch (e) {  } sheetReturn = null; }
      return;
    }
    var opening = el.hidden;
    if (opening) { sheetReturn = document.activeElement; if (typeof MOTION !== 'undefined') MOTION.cancel(); }
    var key = activeKey(), a = document.activeElement, caret = a && a.tagName === 'INPUT' && el.contains(a) ? a.selectionStart : null;
    var html;
    try { html = FU.sheet(foodCtx({ fs: ui.fs, date: ui.fs.date })); } catch (e) { console.error(e); html = '<div class="sheet-card"><p class="status-line err">Errore nel pannello: ' + esc(errText(e)) + '</p><button class="btn" data-act="f-close">Chiudi</button></div>'; }
    el.innerHTML = html; el.hidden = false; document.body.classList.add('sheet-open');
    if (opening) { el.classList.add('opening'); setTimeout(function () { el.classList.remove('opening'); }, 400); }
    var f = key && el.querySelector('[data-key="' + key.replace(/"/g, '') + '"]');
    if (!f) f = el.querySelector(ui.fs.view === 'add' ? (ui.fs.ph && ui.fs.ph.pid ? '#fsP' : '#fsQ') : ui.fs.view === 'food' ? '#fsG' : ui.fs.view === 'entry' ? '#feG' : '#cfName');
    if (f) {
      try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); }
      if (f.tagName === 'INPUT' && f.type === 'text') { var n = caret != null ? caret : f.value.length; try { f.setSelectionRange(n, n); } catch (e) {  } }
    }
  }
  function closeSheet() { ui.fs = null; renderSheet(); }
  function sheetBase(meal, date) {
    var d = date || ui.nDate;
    return { view: 'add', meal: F.MEAL_IDS.indexOf(meal) >= 0 ? meal : (d === ui.today ? F.guessMeal(new Date().getHours()) : 'pranzo'), date: d,
      q: '', offList: null, offQ: '', offMsg: null, offBusy: false, code: '', notFound: null };
  }
  function openAdd(meal, date) { ui.fs = sheetBase(meal, date); renderSheet(); }

  function backToAdd() {
    var p = ui.fs && ui.fs.parent;
    ui.fs = p || sheetBase(ui.fs && ui.fs.meal, ui.fs && ui.fs.date);
    renderSheet();
  }
  function addFs() { return ui.fs && ui.fs.view === 'add' ? ui.fs : (ui.fs && ui.fs.parent) || null; }

  function foodById(id) {
    var f = null;
    try { f = F.findFood(nut.base, nut.store, id); } catch (e) { f = null; }
    if (f) return f;
    var a = addFs(), list = (a && a.offList) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    if (ui.fs && ui.fs.food && ui.fs.food.id === id) return ui.fs.food;
    return null;
  }
  function openFood(food, grams) {
    if (!food) return;
    var parent = addFs();

    if (food.source === 'off' && F.isIncomplete(food)) { openCustom(food, '', FU.NOTE_OFF); return; }
    var g = typeof grams === 'number' && grams > 0 ? grams : (food.por && food.por[0] && food.por[0][1] > 0 ? food.por[0][1] : 100);
    ui.fs = { view: 'food', food: food, grams: g, meal: parent ? parent.meal : sheetBase().meal, date: parent ? parent.date : ui.nDate, parent: parent, armed: false };
    renderSheet();
  }
  function openCustom(existing, barcode, note) {
    var parent = addFs(), from = ui.fs && ui.fs.view !== 'add' ? ui.fs : null;
    ui.fs = { view: 'custom', existing: existing || null, barcode: barcode || '', note: note || '', err: '', parent: parent,
      from: from && from.view === 'food' ? from : null, meal: parent ? parent.meal : sheetBase().meal, date: parent ? parent.date : ui.nDate,
      fromSettings: !parent && ui.tab === 'impostazioni' };
    renderSheet();
  }
  function openEntry(id) {
    var r = null;
    try { r = F.findEntry(nut.store, id); } catch (e) { r = null; }
    if (!r || !r.entry) return;
    var e = r.entry, food = foodById(e.foodId);
    ui.fs = { view: 'entry', entry: e, entryId: e.id, food: food, grams: e.grams, meal: e.meal, date: r.date || e.date, armed: false, err: '' };
    renderSheet();
  }
  function addEntryNow(food, grams, meal, date, anchor) {
    if (!food || !(grams > 0) || grams > 5000) return null;
    if (date > ui.today) return null;
    var now = Date.now(), dt = new Date(now);
    var e = F.addEntry(nut.store, { date: date, meal: meal, food: food, grams: grams, time: date === ui.today ? hhmm(dt) : null }, now, uuid());
    if (!e) { toast({ kind: 'loss', icon: ic('alert'), title: 'Alimento non aggiunto', body: 'Valori o grammi non validi.' }); return null; }
    foodChanged({ anchor: anchor, sound: 'xp' });
    toast({ kind: 'gain', icon: FU.mealIcon(meal), title: 'Aggiunto a ' + FU.mealLabel(meal).toLowerCase(), body: esc(e.name) + ' · ' + FU.nf(e.grams, 1) + ' g' });
    return e;
  }

  function phrasePending() {
    return typeof PHRASE === 'undefined' || !nut.store ? [] : PHRASE.normPending(nut.store.pending, Date.now()).reverse();
  }
  function phraseState() {
    var fs = ui.fs;
    if (!fs || fs.view !== 'add') return null;
    if (!fs.ph) fs.ph = { text: '', read: null, rows: [], skipped: [], busy: false, seq: 0, touched: false, open: -1, q: '', msg: null, pid: null };
    return fs.ph;
  }
  function phraseRead() {
    var ph = phraseState(), inp = $('fsP');
    if (!ph) return;
    if (inp) ph.text = inp.value;
    var text = ph.text.trim();
    if (!text) { ph.msg = { kind: 'err', text: 'Scrivi prima cosa hai mangiato.' }; renderSheet(); return; }
    if (text === ph.read && ph.rows.length) return;
    var r = PHRASE.resolve(text, nut.base, nut.store), seq = ++ph.seq;
    ph.read = text; ph.rows = r.rows; ph.skipped = r.skipped; ph.open = -1; ph.q = ''; ph.touched = false; ph.busy = false;
    ph.msg = r.rows.length || r.needsLlm ? null : { kind: 'muted', text: 'Nessun alimento in questa frase.' };
    if (!r.needsLlm || !host.llmExtract || !phoneSettings().llm) { renderSheet(); return; }
    ph.busy = true; renderSheet();
    Promise.resolve(host.llmExtract(PHRASE.prompt(text))).catch(function () { return null; }).then(function (x) {
      if (seq !== ph.seq) return;
      ph.busy = false;
      var good = x && x.ok && typeof x.text === 'string' && PHRASE.parseLlm(x.text);
      if (good && !ph.touched) { var n = PHRASE.resolve(text, nut.base, nut.store, x.text); ph.rows = n.rows; ph.skipped = n.skipped; ph.open = -1; }
      else if (!good) ph.msg = { kind: 'muted', text: (llmOff(x) ? 'Completa' : 'Il modello linguistico non ha risposto: completa') + ' a mano le righe che mancano.' };
      if (ui.fs) { rememberSheetInputs(); renderSheet(); }
    });
  }
  // The model is an extra: without its two files the app says nothing about it.
  function llmOff(r) { return !!r && /^no_(?:native|config|key)$/.test(String(r.error)); }
  function phraseSet(i, row) {
    var ph = phraseState();
    if (!ph || !ph.rows[i]) return null;
    ph.rows[i] = row; ph.touched = true;
    return ph;
  }
  function phraseAdd(anchor) {
    var ph = phraseState(), fs = ui.fs;
    if (!ph || fs.date > ui.today) return;
    var ok = ph.rows.filter(function (r) { return r.state === 'ok'; }), rest = ph.rows.filter(function (r) { return r.state !== 'ok'; });
    if (!ok.length) return;
    var now = Date.now(), before = { text: ph.text, rows: ph.rows, pid: ph.pid }, pend = ph.pid ? PHRASE.getPending(phrasePending(), ph.pid) : null;
    if (ph.pid && !pend) {
      ph.rows = []; ph.pid = null; ph.seq++; ph.msg = { kind: 'err', text: 'Questo pasto è già stato deciso dal telefono.' };
      renderSheet(); return;
    }
    var ids = PHRASE.addAll(nut.store, ok, { date: fs.date, meal: fs.meal, time: fs.date === ui.today ? hhmm(new Date(now)) : null }, now, uuid);
    if (!ids.length) { toast({ kind: 'loss', icon: ic('alert'), title: 'Pasto non aggiunto', body: 'Valori o grammi non validi.' }); return; }
    if (pend) {
      if (rest.length) nut.store.pending = PHRASE.addPending(nut.store.pending, PHRASE.newPending({ id: pend.id, date: pend.date, meal: pend.meal, text: pend.text, rows: rest }, pend.at), now);
      else { L.mealClose(nut.store, pend.id, now); ph.pid = null; }
    }
    ph.rows = rest; ph.seq++;
    ui.phUndo = { ids: ids, meal: fs.meal, date: fs.date, pend: pend, ph: ph, seq: ph.seq, before: before }; ph.busy = false; ph.open = -1; ph.skipped = [];
    ph.msg = rest.length ? { kind: 'muted', text: rest.length === 1 ? 'Una riga è rimasta da completare.' : rest.length + ' righe sono rimaste da completare.' } : null;
    if (!rest.length) { ph.text = ''; ph.read = null; }
    foodChanged({ anchor: anchor, sound: 'xp' });
    toast({ kind: 'gain', icon: FU.mealIcon(fs.meal), title: 'Aggiunto a ' + FU.mealLabel(fs.meal).toLowerCase(), body: plural(ids.length, 'alimento', 'alimenti') });
  }

  function phraseUndo() {
    var u = ui.phUndo;
    if (!u) return;
    ui.phUndo = null;
    var n = PHRASE.undo(nut.store, u.ids);
    if (u.pend) {
      nut.store.pending = PHRASE.addPending(nut.store.pending, u.pend, Date.now());
      if (nut.store.mealDone) delete nut.store.mealDone[u.pend.id];
    }

    var ph = ui.fs && ui.fs.view === 'add' ? ui.fs.ph : null, same = ph && ph === u.ph && ph.seq === u.seq;
    if (same || (ph && u.pend && ph.pid === u.pend.id)) {
      ph.text = u.before.text; ph.read = u.before.text.trim(); ph.pid = u.before.pid; ph.msg = null; ph.open = -1; ph.seq++; ph.busy = false;
      ph.rows = same ? u.before.rows : PHRASE.pendingRows(u.pend, nut.base, nut.store);
    }
    foodChanged({ sound: 'uncheck' });
    toast({ icon: ic('trash'), title: 'Pasto annullato', body: n === 1 ? '1 alimento tolto' : n + ' alimenti tolti' });
  }

  function phraseOpen(pid) {
    var p = PHRASE.getPending(phrasePending(), pid);
    if (!p) { render(); return; }
    ui.fs = sheetBase(p.meal, p.date);
    var ph = phraseState();
    ph.text = p.text; ph.pid = pid; ph.rows = PHRASE.pendingRows(p, nut.base, nut.store); ph.read = ph.rows.length ? p.text.trim() : null;
    renderSheet();
  }
  function phraseDrop(pid) {
    L.mealClose(nut.store, pid, Date.now());
    saveFood(); render(); phoneQueue(false);
  }

  function phraseGrams(t) {
    var i = +t.getAttribute('data-i'), ph = phraseState(), g = L.parseNum(t.value);
    if (!ph || !ph.rows[i]) return;
    phraseSet(i, PHRASE.setGrams(ph.rows[i], typeof g === 'number' ? g : null));
    t.classList.toggle('bad', t.value.trim() !== '' && ph.rows[i].grams === null);
    var k = $('fpK' + i), f = $('fpFoot');
    if (k) k.innerHTML = FU.phraseKcal(ph.rows[i]);
    if (f) f.innerHTML = FU.phraseFoot(ui.fs);
  }
  function gramsFrom(id) { var el = $(id); var g = el ? L.parseNum(el.value) : null; return typeof g === 'number' && g > 0 && g <= 5000 ? g : null; }

  function offErr(r) {
    var e = r && r.error;
    if (e === 'no_native') return 'Ricerca online solo nell\'app Mac.';
    if (e === 'network' || e === 'timeout') return 'Open Food Facts non raggiungibile.';
    if (e === 'bad_query') return 'Scrivi da 1 a 100 caratteri.';
    if (e === 'bad_code') return 'Codice non valido: servono da 6 a 14 cifre.';
    if (e === 'too_big') return 'Risposta di Open Food Facts troppo grande.';
    if (e === 'not_implemented') return 'Funzione non ancora disponibile in questa versione dell\'app.';
    if (e === 'http') return 'Open Food Facts non raggiungibile (errore ' + (r.status || '?') + ').';
    return 'Errore: ' + (e || 'sconosciuto');
  }
  function offSearch() {
    var fs = addFs(); if (!fs || fs.offBusy) return;
    var inp = $('fsQ'), q = ((inp ? inp.value : fs.q) || '').trim();
    fs.q = inp ? inp.value : fs.q;
    if (!q) { fs.offMsg = { kind: 'err', text: 'Scrivi prima il nome da cercare.' }; renderSheet(); return; }
    fs.offBusy = true; fs.offMsg = { kind: 'muted', text: 'Cerco «' + q + '» su Open Food Facts…' }; fs.notFound = null; renderSheet();
    var call = function (src) { return Promise.resolve(host.offSearch(q, src)).catch(function () { return { ok: false, error: 'network' }; }); };
    call().then(function (r) {
      if (r && r.error === 'busy') return { busy: true };
      var list = r && r.ok ? F.parseOffSearch(r.text, Date.now()) : [];

      if (r && r.ok && !list.length && (r.source || 'search') === 'search') {
        return call('cgi').then(function (r2) { return { r: r2, list: r2 && r2.ok ? F.parseOffSearch(r2.text, Date.now()) : [] }; });
      }
      return { r: r, list: list };
    }).then(function (o) {
      fs.offBusy = false;
      if (o.busy) { fs.offMsg = null; renderSheet(); return; }
      if (!o.r || !o.r.ok) { fs.offMsg = { kind: 'err', text: offErr(o.r) }; renderSheet(); return; }
      fs.offList = o.list; fs.offQ = q;
      fs.offMsg = o.list.length ? { kind: 'muted', text: o.list.length + (o.list.length === 1 ? ' prodotto trovato.' : ' prodotti trovati.') } : { kind: 'err', text: 'Nessun prodotto trovato per «' + q + '».' };
      renderSheet();
    });
  }
  function offBarcode() {
    var fs = addFs(); if (!fs || fs.offBusy) return;
    var inp = $('fsCode'), raw = inp ? inp.value : fs.code, code = F.cleanBarcode(raw);
    fs.code = raw || '';
    if (!code) { fs.offMsg = { kind: 'err', text: 'Codice non valido: servono da 6 a 14 cifre.' }; fs.notFound = null; renderSheet(); return; }

    var known = null;
    try { known = F.findFood(nut.base, nut.store, 'off:' + code); } catch (e) { known = null; }
    if (known) { fs.offMsg = null; openFood(known); return; }
    fs.offBusy = true; fs.notFound = null; fs.offMsg = { kind: 'muted', text: 'Cerco il codice ' + code + '…' }; renderSheet();
    Promise.resolve(host.offBarcode(code)).catch(function () { return { ok: false, error: 'network' }; }).then(function (r) {
      fs.offBusy = false;
      if (r && r.error === 'busy') { fs.offMsg = null; renderSheet(); return; }
      var notFound = r && ((r.ok && !F.parseOffProduct(r.text, code, Date.now())) || (r.error === 'http' && r.status === 404));
      if (notFound) { fs.offMsg = { kind: 'err', text: 'Prodotto ' + code + ' non trovato su Open Food Facts.' }; fs.notFound = code; renderSheet(); return; }
      if (!r || !r.ok) { fs.offMsg = { kind: 'err', text: offErr(r) }; renderSheet(); return; }
      fs.offMsg = null;
      openFood(F.parseOffProduct(r.text, code, Date.now()));
    });
  }

  function saveCustom() {
    var fs = ui.fs, box = $('sheet');
    if (!fs || fs.view !== 'custom' || !box) return;
    var r = FU.readCustomForm(box), now = Date.now(), ex = fs.existing;
    fs.prefill = r.prefill;
    if (!r.name || r.missing.length) { fs.err = 'Compila nome, calorie, proteine, carboidrati e grassi.'; renderSheet(); return; }
    if (r.bad.length) { fs.err = 'Valori non validi: ' + r.bad.map(function (k) { return k === 'salt' ? 'sale' : (F.NUT[k] ? F.NUT[k].label.toLowerCase() : k); }).join(', ') + '.'; renderSheet(); return; }
    var food;
    if (ex) {
      var por0 = ex.por && ex.por[0];
      var por = r.por ? [r.por].concat((ex.por || []).slice(1)) : (ex.por || []).filter(function (p) { return !por0 || p[0] !== por0[0]; });
      var copy = {};
      Object.keys(ex).forEach(function (k) { copy[k] = ex[k]; });
      copy.name = r.name; copy.brand = r.brand; copy.n = FU.mergeValues(ex.n, r.vals); copy.por = por; copy.edited = true;
      food = F.saveFood(nut.store, copy, now);
    } else {
      var nfood = F.newCustomFood({ name: r.name, brand: r.brand, barcode: r.barcode || null, n: FU.mergeValues({}, r.vals), por: r.por ? [r.por] : [] }, now, uuid());
      food = nfood ? F.saveFood(nut.store, nfood, now) : null;
    }
    if (!food) { fs.err = 'Alimento non salvato: controlla nome e valori.'; renderSheet(); return; }
    saveFood();
    toast({ kind: 'gain', icon: I.ui('fork'), title: ex ? 'Valori salvati' : 'Alimento salvato', body: esc(food.name) });
    if (fs.fromSettings) { ui.fs = null; renderSheet(); queueRender(); return; }
    ui.fs = fs.parent || null;
    if (!ui.fs) ui.fs = sheetBase(fs.meal, fs.date);
    openFood(food, fs.from && fs.from.grams);
    queueRender();
  }
  function repeatYesterday(meal, anchor) {
    var d = ui.nDate, y = L.addDays(d, -1);
    if (d > ui.today) return;
    var out = [];
    try { out = F.repeatMeal(nut.store, y, d, meal, Date.now(), uuid() ? uuid : undefined) || []; } catch (e) { console.error('FOOD.repeatMeal', e); }
    if (!out.length) return;
    foodChanged({ anchor: anchor, sound: 'xp' });
    toast({ kind: 'gain', icon: FU.mealIcon(meal), title: FU.mealLabel(meal) + ' di ieri ripetuta', body: plural(out.length, 'alimento', 'alimenti') + ' aggiunti' });
  }

  function kcalDay() { return ui.today > L.OS_START ? ui.today : L.OS_START; }
  function targetDefaults() { return Object.assign({}, F.defaultTargets(), { kcal: L.FASE_KCAL }); }

  function setTarget(key, raw, el) {
    var x = FU.parseIt(raw), val = x === null ? null : x;
    if (val !== null && (isNaN(val) || !(val > 0))) { if (el) el.classList.add('bad'); ui.foodMsg.tgt = { kind: 'err', text: 'Valore non valido per ' + (F.NUT[key] ? F.NUT[key].label : key) + '.' }; softRender(); return; }
    var d = kcalDay(), cur = L.nutritionTargets(state, d)[key];
    if (val === cur || (val === null && cur === targetDefaults()[key])) return;
    if (!L.setNutritionTarget(state, key, val, ui.today)) { ui.foodMsg.tgt = { kind: 'err', text: 'Obiettivo non salvato.' }; softRender(); return; }
    ui.foodMsg.tgt = { kind: 'ok', text: 'Obiettivo salvato: ' + (F.NUT[key] ? F.NUT[key].label : key) + ' ' + FU.nf(L.nutritionTargets(state, d)[key], 2) + ' ' + (F.NUT[key] ? F.NUT[key].unit : '') + (key === 'kcal' && d > ui.today ? ' dal ' + L.shortIT(d) : '') + '.' };
    targetsChanged([key]);
  }
  function targetsChanged(keys) {
    var prev = L.foodOf(state), next = buildFoodIndex();
    L.attachFood(state, next);
    changed(null, true);
    var dates = [];
    try { dates = F.changedDates(prev, next) || []; } catch (e) { dates = []; }
    dates.forEach(function (d) { if (d <= ui.today) scheduleVault(d); });

    if (keys.indexOf('kcal') >= 0 || keys.indexOf('prot') >= 0) {
      state.habits.forEach(function (h) { if (h.auto && L.DIARY_AUTO && L.DIARY_AUTO[h.auto]) touchHabitDays(h.id); });
    }
  }
  function resetTargets() {
    var D = targetDefaults(), T = L.nutritionTargets(state, kcalDay()), keys = [];
    F.KEYS.forEach(function (k) { if (T[k] !== D[k] && L.setNutritionTarget(state, k, null, ui.today)) keys.push(k); });
    ui.foodMsg.tgt = { kind: 'ok', text: keys.length ? 'Obiettivi predefiniti ripristinati.' : 'Gli obiettivi sono già quelli predefiniti.' };
    if (keys.length) targetsChanged(keys); else softRender();
  }


  function loadFoodBackups() {
    if (!host.listBackups) { nut.backups = []; return; }
    nut.backupsBusy = true;
    Promise.resolve(host.listBackups('food')).catch(function () { return []; }).then(function (l) {
      nut.backups = (Array.isArray(l) ? l : []).filter(function (b) { return b && L.isYmd(b.date); });
    }).catch(function () { nut.backups = []; }).then(function () { nut.backupsBusy = false; if (ui.tab === 'impostazioni') softRender(); });
  }
  function restoreFood(date) {
    ui.foodRestoreAsk = null;
    var label = 'del ' + dmy(date);
    Promise.resolve(host.readBackup(date, 'food')).then(function (t) {
      var o = parse(t);
      if (!o || (o.kind !== 'food' && !o.entries)) { ui.foodMsg.bak = { kind: 'err', text: 'Copia ' + label + ' illeggibile: nulla è cambiato.' }; render(); return; }

      return Promise.resolve(host.save('food-prima-ripristino', JSON.stringify(nut.store))).then(function () {
        var prev = L.foodOf(state), prevStore = nut.store, pending = nut.timer != null;
        nut.store = F.normStore(o);
        var next = buildFoodIndex();
        L.attachFood(state, next);
        return saveFoodNow({ rethrow: true }).catch(function (e) {

          nut.store = prevStore;
          L.attachFood(state, prev);
          if (pending) saveFood();
          throw e;
        }).then(function () {
          changed(null, true);
          try { (F.changedDates(prev, next) || []).forEach(function (d) { if (d <= ui.today) scheduleVault(d); }); } catch (e) {  }
          nut.backups = null;
          ui.foodMsg.bak = { kind: 'ok', text: 'Diario ' + label + ' ripristinato. Quello di prima è in food-prima-ripristino.json.' };
          render();
        });
      });
    }).catch(function (e) { ui.foodMsg.bak = { kind: 'err', text: 'Ripristino non riuscito: ' + errText(e) + '. Nulla è cambiato.' }; render(); });
  }

  function rememberSheetInputs() {
    if (!ui.fs) return;
    var gid = ui.fs.view === 'food' ? 'fsG' : ui.fs.view === 'entry' ? 'feG' : null;
    if (gid && $(gid)) { var g = L.parseNum($(gid).value); ui.fs.grams = typeof g === 'number' ? g : ui.fs.grams; }
    if (ui.fs.view === 'add') { if ($('fsQ')) ui.fs.q = $('fsQ').value; if ($('fsCode')) ui.fs.code = $('fsCode').value; if ($('fsP') && ui.fs.ph) ui.fs.ph.text = $('fsP').value; }
  }
  function updatePreview() {
    var fs = ui.fs, el = $('fsPrev');
    if (!fs || !el) return;
    var food = fs.view === 'entry' ? { n: (fs.entry && fs.entry.n100) || {} } : fs.food;
    el.innerHTML = FU.preview(food, fs.grams);
  }
  function sheetBack() {
    var fs = ui.fs;
    if (!fs) return;
    if (fs.view === 'custom') {
      if (fs.from) { ui.fs = fs.from; renderSheet(); return; }
      if (fs.parent) { backToAdd(); return; }
      closeSheet(); return;
    }
    if (fs.view === 'food') { backToAdd(); return; }
    closeSheet();
  }
  function saveEntryEdit(anchor) {
    var fs = ui.fs;
    if (!fs || fs.view !== 'entry') return;
    var g = gramsFrom('feG');
    if (!g) { var gi = $('feG'); if (gi) { gi.classList.add('bad'); gi.focus(); } return; }
    var e = F.updateEntry(nut.store, fs.entryId, { grams: g, meal: fs.meal }, Date.now());
    ui.fs = null;
    if (!e) { closeSheet(); return; }
    foodChanged({ anchor: anchor });
    toast({ icon: FU.mealIcon(e.meal), title: 'Voce aggiornata', body: esc(e.name) + ' · ' + FU.nf(e.grams, 1) + ' g · ' + esc(FU.mealLabel(e.meal).toLowerCase()) });
  }
  function openNutrizione(add, meal) {
    ui.tab = 'nutrizione'; ui.nDate = ui.today; ui.rowEdit = null;
    render(); window.scrollTo(0, 0);
    if (add) openAdd(meal || F.guessMeal(new Date().getHours()), ui.today);
  }

  function dayHabitXp(dr, id) {
    var o = { gain: 0, loss: 0 };
    if (!dr) return o;
    (dr.gains || []).forEach(function (x) { if (x.habitId === id) o.gain += x.xp; });
    (dr.penalties || []).forEach(function (x) { if (x.habitId === id) o.loss += x.xp; });
    return o;
  }

  var GAIN_NAME = { habit: 'abitudini', half: 'a metà', clean: 'da evitare', mood: 'umore', comeback: 'riprese', full: 'giornata piena', streakMult: 'serie', round: 'round', review: 'riepilogo', meal: 'pasti', macro: 'macro perfetti', vacation: 'extra in vacanza' };
  var PEN_NAME = { miss: 'mancate', double: 'due di fila', relapse: 'sgarro', lowday: 'giorno sotto il 50%' };
  function xpBreakdown(dr) {
    if (!dr) return '';
    var g = {}, p = {}, order = [], porder = [];
    (dr.gains || []).forEach(function (x) { if (!(x.kind in g)) { g[x.kind] = 0; order.push(x.kind); } g[x.kind] += x.xp; });
    (dr.penalties || []).forEach(function (x) { if (!(x.kind in p)) { p[x.kind] = 0; porder.push(x.kind); } p[x.kind] += x.xp; });
    if (!order.length && !porder.length) return '';
    var html = '<div class="xp-chips" aria-label="Punti del giorno">';
    order.forEach(function (k) {
      var name = k === 'streakMult' ? 'serie ×' + L.fmtNum(dr.mult) : GAIN_NAME[k] || k;
      html += '<span class="chip gain">' + esc(name) + ' <b>' + signed(g[k]) + '</b></span>';
    });
    porder.forEach(function (k) { html += '<span class="chip loss' + (dr.shieldUsed && k !== 'relapse' ? ' waived' : '') + '">' + esc(PEN_NAME[k] || k) + ' <b>' + signed(p[k]) + '</b></span>'; });
    if (dr.shieldUsed) html += '<span class="chip shield">' + ic('shield') + ' scudo usato: penalità annullate</span>';
    if (dr.shieldEarned) html += '<span class="chip shield">' + ic('shield') + ' nuovo scudo</span>';
    var capped = dr.penalties && dr.penalties.length && dr.xpLoss > dr.penalties.reduce(function (a, x) { return a + x.xp; }, 0);
    if (capped && !dr.shieldUsed) html += '<span class="chip muted">tetto penalità: ' + signed(dr.xpLoss) + ' XP</span>';
    return html + '</div>';
  }
  function scoreRing(sc, good, full, center, noTip) {
    var p = sc.total ? sc.done / sc.total : 0, r = 22, c = 2 * Math.PI * r, dash = (c * p).toFixed(1) + ' ' + c.toFixed(1);

    return '<div class="ring' + (full ? ' full' : good ? ' good' : '') + '"' + (noTip ? '' : ' title="' + sc.done + ' su ' + sc.total + '"') + '>' +
      '<svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="' + r + '" class="ring-bg"/>' +
      (p > 0 ? '<circle cx="28" cy="28" r="' + r + '" class="ring-edge" stroke-dasharray="' + dash + '" transform="rotate(-90 28 28)"/>' : '') +
      '<circle cx="28" cy="28" r="' + r + '" class="ring-fg" stroke-dasharray="' + dash + '" transform="rotate(-90 28 28)"/></svg>' +
      '<div class="ring-txt">' + (center || '<b>' + sc.done + '</b><span>/' + sc.total + '</span>') + '</div></div>';
  }

  function odCount(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function odChips(x, isToday) {
    var out = '', wait = x.pending - x.tonight;

    function chip(cls, inner, k) { return '<button class="chip od-chip' + cls + '" data-act="od-list" data-area="' + (x.id || 'none') + '"' + (k === 'stasera' ? ' data-v="stasera"' : '') + ' data-key="od-list:' + (x.id || 'none') + ':' + k + '" title="Apri le abitudini">' + inner + '</button>'; }
    if (x.tonight) out += chip('', ic('moon') + x.tonight + ' stasera', 'stasera');

    if (wait > 0 && !isToday) out += chip(' wait', wait + ' in attesa', 'attesa');
    if (x.skipped) out += chip('', ic('skip') + odCount(x.skipped, 'saltata', 'saltate'), 'saltate');
    return out ? '<span class="od-chips">' + out + '</span>' : '';
  }
  function odAreaRow(x, isToday, timerArea) {
    var aid = x.id || 'none', name = x.id ? x.name : 'Altro';
    var html = '<div class="od-area' + (x.total && x.done === x.total ? ' all' : '') + '" data-area="' + aid + '" data-act="od-area">' +
      '<button class="od-name" data-act="od-area" data-area="' + aid + '" data-key="od-area:' + aid + '" title="Apri ' + esc(L.GO.name[L.GO.area[aid]] || 'le abitudini') + '">' +
      '<span class="hicon sm" data-area="' + aid + '">' + (x.id ? I.area(x.id) : I.game('xp')) + '</span><span>' + esc(name) + '</span></button>';
    if (x.total) {
      html += '<div class="bar bar-area od-bar" role="img" aria-label="' + esc(name) + ': ' + x.done + ' su ' + x.total + ' fatte">' +
        '<i class="od-part" style="width:' + pctW(x.partial / x.total) + '"></i><i style="width:' + pctW(x.pct) + '"></i></div>' +
        '<span class="od-n">' + x.done + '/' + x.total + '</span><span class="od-pct">' + L.pctText(x.pct) + '</span>';
    } else if (x.extra) {

      html += '<div class="bar bar-area od-bar extra" role="img" aria-label="' + esc(name) + ': ' + x.extra + ' fatte in più"><i style="width:100%"></i></div>' +
        '<span class="od-n">' + x.extra + '</span><span class="od-pct">' + (x.extra === 1 ? 'fatta' : 'fatte') + '</span>';
    } else {
      html += '<div class="bar bar-area od-bar off" aria-hidden="true"></div><span class="od-n none">–</span><span class="od-pct"></span>';
    }

    var timer = isToday && timerArea === x.id && state.timer
      ? '<button class="od-timer" data-act="focus-open" data-key="od-focus" title="Apri il focus">' + ic(L.timerPaused(state) ? 'pause' : 'timer') +
        '<span data-timer-text>' + L.timerText(L.timerElapsedMs(state, Date.now())) + '</span></button>' : '';
    var chips = odChips(x, isToday);
    if (timer || chips) html += '<div class="od-extra">' + timer + chips + '</div>';
    return html + '</div>';
  }
  function odDay(c, t) {
    var off = c.kind === 'future' || c.kind === 'before';
    var wait = c.date < t && !c.final && c.kind !== 'before';
    var what = c.kind === 'day' ? c.done + ' su ' + c.total
      : c.kind === 'vacation' ? 'in vacanza'
      : c.kind === 'future' ? 'futuro: ' + (c.vacation ? 'in vacanza' : c.total + ' da fare')
      : c.kind === 'before' ? 'prima dell\'inizio' : 'niente di richiesto';
    var label = c.label + ' ' + c.n + ': ' + what + (wait ? ', in attesa' : '');
    var cls = 'od-day k-' + c.kind + (c.selected ? ' sel' : '') + (c.today ? ' today' : '') + (wait ? ' wait' : '');
    var ring = scoreRing({ done: c.kind === 'day' ? c.done : 0, total: c.total }, c.good, c.full, c.vacation ? ic('palm') : ' ', true);
    return '<button class="' + cls + '" data-act="' + (off ? 'noop' : 'yday') + '" data-date="' + c.date + '" data-key="od-day:' + c.date + '"' +
      (off ? ' disabled' : '') + (c.selected ? ' aria-current="date"' : '') + ' aria-label="' + esc(label) + '" title="' + esc(wait ? 'in attesa' : label) + '">' +
      '<span class="od-wd">' + c.short + '</span>' + ring + '<span class="od-dn">' + c.n + '</span></button>';
  }
  function dashCard(d, t) {
    try {
      var x = L.dayAreas(state, d, t), ws = L.weekStrip(state, d, t), isToday = d === t;
      if (!x || x.before || !ws) return '';
      var center, cap;
      if (x.vacation) { center = ic('palm'); cap = L.vacationWord(L.vacationOn(state, d)) + ': giorno neutro'; }
      else if (!x.total) { center = '<b>–</b>'; cap = 'Niente di richiesto ' + (isToday ? 'oggi' : 'in questo giorno'); }
      else {
        center = '<b>' + L.pctText(x.pct) + '</b><span>' + x.done + ' su ' + x.total + '</span>';
        cap = x.full ? 'Piena' : x.good ? 'Buona' : 'Mancano ' + (x.total - x.done);
      }
      var th = state.timer && L.findHabit(state, state.timer.habitId);
      var timerArea = th ? th.area || null : null;
      var html = '<section class="card od' + (x.vacation ? ' vac' : '') + '" data-key="od" aria-labelledby="odTitle">' +
        '<h3 id="odTitle" class="od-h">' + ic('cal') + '<span>Il giorno</span></h3><div class="od-top">' +
        '<div class="od-ring">' + scoreRing(x, x.good && !x.vacation, x.full && !x.vacation, center) +
        (/^Mancano /.test(cap) ? '<button class="od-cap od-capb" data-act="od-list" data-key="od-list" title="Apri le abitudini">' + esc(cap) + '</button>'
          : '<span class="od-cap' + (x.vacation ? ' vac' : x.full ? ' full' : x.good ? ' good' : '') + '">' + esc(cap) + '</span>') + '</div>' +
        '<div class="od-areas">' + x.areas.map(function (a) { return odAreaRow(a, isToday, timerArea); }).join('') + '</div></div>' +
        '<div class="od-week" role="group" aria-label="Settimana">' + ws.days.map(function (c) { return odDay(c, t); }).join('') + '</div></section>';
      return html;
    } catch (e) { return ''; }
  }

  var GD_R = [70, 57];
  var gdLastMin = null;
  function nowMin() { var n = new Date(); return n.getHours() * 60 + n.getMinutes(); }
  function gdTime(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return Math.floor(m / 60) + ':' + L.pad(m % 60); }
  function gdSpan(x) { return x.end > x.start ? gdTime(x.start) + '–' + gdTime(x.end) : gdTime(x.start); }
  function gdNextText(x) { return x ? 'Poi: ' + gdTime(x.start) + ' ' + x.block.name : ''; }
  function gdNowText(sn) { return sn.current ? 'Adesso: ' + sn.current.block.name : gdNextText(sn.next); }

  function gdPt(m, r) { var a = m / 1440 * 2 * Math.PI; return (84 + r * Math.sin(a)).toFixed(2) + ' ' + (84 - r * Math.cos(a)).toFixed(2); }
  function gdPath(a0, a1, r) {
    if (a1 - a0 >= 1440) a1 = a0 + 1439.5;
    return 'M' + gdPt(a0, r) + 'A' + r + ' ' + r + ' 0 ' + (a1 - a0 > 720 ? 1 : 0) + ' 1 ' + gdPt(a1, r);
  }
  function daySvg(items, isToday, now) {
    var byId = {}, arcs = L.ringArcs(items), svg = '<svg viewBox="0 0 168 168" aria-hidden="true">' +
      '<circle cx="84" cy="84" r="' + GD_R[0] + '" class="gd-track"/>';
    items.forEach(function (x) { byId[x.id] = x; });
    [0, 360, 720, 1080].forEach(function (m) { svg += '<path class="gd-tick" d="M' + gdPt(m, 78) + 'L' + gdPt(m, 83) + '"/>'; });
    var done = {};
    arcs.forEach(function (a) {
      var x = byId[a.id], r = GD_R[a.lane] || GD_R[0];
      if (!x) return;
      var part = x.kind === 'number' && x.status !== 'done' && x.progress > 0;
      svg += '<path class="gd-arc ' + esc(x.status) + '" data-area="' + esc(x.area || 'none') + '" d="' + gdPath(a.a0, a.a1, r) + '"/>';
      if (!part) return;
      if (!done[x.id]) done[x.id] = { left: Math.max(10, Math.min(1440, x.end - x.start)) * x.progress };
      var len = Math.min(a.a1 - a.a0, done[x.id].left);
      if (len <= 0) return;
      done[x.id].left -= len;
      svg += '<path class="gd-arc done" data-area="' + esc(x.area || 'none') + '" d="' + gdPath(a.a0, a.a0 + len, r) + '"/>';
    });

    if (isToday) svg += '<line class="gd-hand" data-gd="hand" x1="84" y1="' + (arcs.some(function (a) { return a.lane; }) ? 34 : 22) + '" x2="84" y2="6" transform="rotate(' + (now / 4) + ' 84 84)"/>';
    return svg + '</svg>';
  }
  function gdIcon(x) {
    if (x.habit) return habitIcon(x.habit, 'sm');
    var g = I.has('ui', x.icon) ? ic(x.icon) : I.has('habit', x.icon) ? I.habit(x.icon) : ic('timer');
    return '<span class="hicon sm" data-area="' + esc(x.area || 'none') + '">' + g + '</span>';
  }
  function blockRow(x, d, t, isNow) {
    var h = x.habit, st = x.status, ctl = '', meta = [], badge = '';

    var lab = x.label && x.name.slice(-x.label.length) !== x.label ? ' · ' + x.label : '';
    if (x.kind === 'check') {
      var eff = h.auto ? effOf(h, d) : null;
      if (eff && eff.source !== 'manual') badge = autoBadge(eff);
      ctl = '<button class="tick" data-act="toggle"' + attr(h, d) + ' data-key="gd-toggle:' + esc(h.id) + '" aria-pressed="' + (st === 'done') + '" aria-label="' + esc(x.name) + '">' + I.ui('check', { sw: 3 }) + '</button>';
    } else if (x.kind === 'number') {
      var v = L.valueOf(state, h, d), th = h.timer && L.timerHabit(state) && L.timerHabit(state).id === h.id && d === t;
      var running = th && state.timer && state.timer.habitId === h.id, paused = running && L.timerPaused(state);
      var txt = L.fmtNum(typeof v === 'number' ? v : 0, h.decimals) + (h.goal != null ? ' / ' + L.fmtNum(h.goal) : '') + (h.unit ? ' ' + esc(h.unit) : '');
      ctl = '<span class="gd-num"><span class="bar bar-area gd-bar"><i style="width:' + pctW(x.progress) + '"></i></span><span>' + txt + '</span></span>' +
        (th ? '<button class="btn btn-sm timer-btn' + (running ? ' on' : '') + (paused ? ' paused' : '') + '" data-act="timer" data-key="gd-timer">' +
          (running ? ic(paused ? 'pause' : 'stop') + '<span data-timer-text>' + L.timerText(L.timerElapsedMs(state, Date.now())) + '</span>' : ic('play') + '<span>Avvia</span>') + '</button>' +
          '<button class="btn btn-sm" data-act="focus-open" data-key="gd-focus" title="Apri il focus (f)">' + ic('expand') + '<span>Focus</span></button>' : '');
    } else {
      if (x.detail) badge = '<span class="tag auto garmin" title="Valore automatico da Garmin">' + esc(x.detail) + '</span>';
      ctl = '<button class="tick" data-act="blk-toggle" data-id="' + esc(x.id) + '" data-date="' + d + '" data-key="blk-toggle:' + esc(x.id) + '" aria-pressed="' + (st === 'done') + '" aria-label="' + esc(x.name) + '">' + I.ui('check', { sw: 3 }) + '</button>';
    }
    if (st === 'pending' && d < t && ((h && h.logNextMorning) || (!h && x.block.auto === 'garminBed'))) meta.push('<span class="pend-txt">in attesa: si segna domattina</span>');
    if (st === 'skipped') meta.push('<span class="skip-txt">' + ic('skip') + ' Saltata</span>');
    if (!h) meta.push('<span class="muted">niente XP</span>');
    return '<li class="gd-blk st-' + esc(st) + (isNow ? ' now' : '') + '" data-blk="' + esc(x.id) + '" data-area="' + esc(x.area || 'none') + '">' +
      '<span class="gd-time">' + gdSpan(x) + '</span>' + gdIcon(x) +
      '<div class="gd-info"><div class="gd-name">' + esc(x.name) + esc(lab) + (badge ? ' ' + badge : '') + '</div>' +
      (x.block && x.block.note ? '<div class="gd-note muted" title="' + esc(x.block.note) + '">' + esc(x.block.note) + '</div>' : '') +
      (meta.length ? '<div class="hmeta">' + meta.join('<span class="sep">·</span>') + '</div>' : '') + '</div>' +
      '<div class="gd-ctl">' + ctl + '</div></li>';
  }
  function giornataCard(d) {
    try {
      var t = ui.today, items = L.dayBlocks(state, d, t);
      if (!items.length) return '';
      var isToday = d === t, now = nowMin(), sn = isToday ? L.scheduleNow(items, now) : { current: null, next: null };
      var counted = items.filter(function (x) { return x.status !== 'skipped'; });
      var done = counted.filter(function (x) { return x.status === 'done'; }).length;
      if (isToday) gdLastMin = now;
      return '<section class="card gd" data-key="gd" aria-labelledby="gdTitle"><h3 id="gdTitle" class="gd-h">' + ic('timer') + '<span>Giornata</span></h3><div class="gd-top">' +
        '<div class="gd-24">' + daySvg(items, isToday, now) + '<div class="gd-center"><b>' + done + '/' + counted.length + '</b>' +
        (isToday ? '<span data-gd="now">' + esc(gdNowText(sn)) + '</span>' : '') + '</div></div>' +
        '<ul class="gd-list">' + items.map(function (x) { return blockRow(x, d, t, !!sn.current && sn.current.id === x.id); }).join('') + '</ul></div></section>';
    } catch (e) { return ''; }
  }

  function updateGiornata() {
    var box = document.querySelector('#view-oggi .gd');
    if (!box || !state || ui.date !== ui.today) return;
    var now = nowMin();
    if (now === gdLastMin) return;
    gdLastMin = now;
    var hand = box.querySelector('[data-gd="hand"]');
    if (hand) hand.setAttribute('transform', 'rotate(' + (now / 4) + ' 84 84)');
    var sn;
    try { sn = L.scheduleNow(L.dayBlocks(state, ui.today, ui.today), now); } catch (e) { return; }
    var el = box.querySelector('[data-gd="now"]'), txt = gdNowText(sn);
    if (el && el.textContent !== txt) el.textContent = txt;
    Array.prototype.forEach.call(box.querySelectorAll('.gd-blk[data-blk]'), function (li) {
      li.classList.toggle('now', !!sn.current && sn.current.id === li.getAttribute('data-blk'));
    });
  }

  function blkStatus(d, id) {
    var st = null;
    L.dayBlocks(state, d, ui.today).forEach(function (x) { if (x.id === id && x.kind === 'free') st = x.status; });
    return st;
  }
  function blkToggle(d, id) {
    if (!d || d > ui.today || beforeStart(d)) return;
    var st = blkStatus(d, id);
    if (st == null) return;
    var on = st !== 'done';
    L.setBlockDone(state, d, id, null);
    if (on || blkStatus(d, id) === 'done') L.setBlockDone(state, d, id, on);
    playSound(on ? 'check' : 'uncheck');
    save(); refreshBar(); queueRender();
  }

  function giornataSection() {
    var sc = state.settings.schedule || { on: true, blocks: [] }, blocks = sc.blocks || [];
    var opts = state.habits.filter(function (h) { return !!L.linkableHabit(state, h.id); });
    var html = '<div class="set-section" id="set-giornata"><h3>' + ic('timer') + ' Giornata</h3><div class="card">' +
      '<div class="rowline"><label class="check grow"><input type="checkbox" data-act="blk-on" data-key="blk-on"' + (sc.on !== false ? ' checked' : '') + '>Mostra la giornata nella scheda Oggi</label></div>';
    blocks.forEach(function (b) { html += blkSetRow(b, opts); });
    if (!blocks.length) html += '<p class="empty">Nessun blocco.</p>';
    html += (ui.blkErr ? '<p class="status-line err">' + esc(ui.blkErr) + '</p>' : '') +
      '<div class="addrow"><button class="btn btn-sm" data-act="blk-add" data-key="blk-add"' + (blocks.length >= 24 ? ' disabled' : '') + '>' + ic('plus') + 'Aggiungi blocco</button>' +
      (ui.blkReset
        ? '<span class="muted">Tornano i 5 blocchi predefiniti. Le spunte restano.</span>' +
          '<button class="btn btn-sm btn-danger" data-act="blk-reset" data-ok="1" data-key="blk-reset-ok">Ripristina</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="blk-reset-no" data-key="blk-reset-no">Annulla</button>'
        : '<button class="btn btn-sm" data-act="blk-reset" data-key="blk-reset">' + ic('restore') + 'Ripristina i blocchi predefiniti</button>') + '</div>' +
      '<p class="hint">Un blocco collegato è la stessa abitudine: spuntarlo qui o nella lista è uguale. I blocchi liberi (es. Letto) non danno XP e non contano nel punteggio.</p></div></div>';
    return html;
  }
  function blkSetRow(b, opts) {
    var id = esc(b.id), k = 'blk:' + id + ':', f = ' data-act="blk-field" data-id="' + id + '"';
    var missing = b.habitId != null && !L.linkableHabit(state, b.habitId);
    var sel = '<option value="">Nessuna</option>' + opts.map(function (h) {
      return '<option value="' + esc(h.id) + '"' + (h.id === b.habitId ? ' selected' : '') + '>' + esc(h.name) + '</option>';
    }).join('') + (missing ? '<option value="' + esc(b.habitId) + '" selected>Non trovata</option>' : '');
    var html = '<div class="gd-set" data-blk="' + id + '"><div class="rowline">' +
      '<input type="time"' + f + ' data-f="start" data-key="' + k + 'start" value="' + esc(b.start) + '" aria-label="Ora di inizio: ' + esc(b.name) + '">' +
      '<label class="dl"><input type="number" min="0" max="1440" step="5"' + f + ' data-f="min" data-key="' + k + 'min" value="' + b.min + '" aria-label="Durata in minuti: ' + esc(b.name) + '">min</label>' +
      '<input type="text" class="grow" maxlength="40"' + f + ' data-f="name" data-key="' + k + 'name" value="' + esc(b.name) + '" aria-label="Nome del blocco">' +
      '<label class="dl">Nota <input type="text" class="gd-note-in" maxlength="60"' + f + ' data-f="note" data-key="' + k + 'note" value="' + esc(b.note || '') + '" placeholder="facoltativa" aria-label="Nota sotto il nome: ' + esc(b.name) + '"></label>' +
      '<label class="dl">Abitudine <select' + f + ' data-f="habitId" data-key="' + k + 'habit" aria-label="Abitudine collegata: ' + esc(b.name) + '">' + sel + '</select></label>' +
      '<button class="btn btn-sm btn-danger" data-act="blk-del" data-id="' + id + '" data-key="blk-del:' + id + '">' + ic('trash') + 'Rimuovi</button></div>';
    if (missing) html += '<p class="status-line err">abitudine non trovata: il blocco non si vede</p>';
    if (b.habitId == null) {
      html += '<div class="field"><span class="lbl">Giorni</span><div class="daypick">';
      [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
        var on = b.days.indexOf(d) >= 0;
        html += '<label class="' + (on ? 'on' : '') + '" title="' + L.GIORNI[d] + '"><input type="checkbox"' + f + ' data-f="day" data-day="' + d + '" data-key="' + k + 'day:' + d + '"' + (on ? ' checked' : '') + '>' + L.GIORNI_BREVI[d] + '</label>';
      });
      html += '</div></div>';
    }
    var nAt = Object.keys(b.at || {}).length;
    html += '<details class="gd-at"' + (nAt ? ' open' : '') + '><summary>Orario diverso in alcuni giorni</summary><div class="rowline">';
    [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      html += '<label class="dl">' + L.GIORNI_BREVI[d] + ' <input type="time"' + f + ' data-f="at" data-wd="' + d + '" data-key="' + k + 'at:' + d + '" value="' + esc((b.at || {})[d] || '') + '" aria-label="Orario di ' + L.GIORNI[d] + ': ' + esc(b.name) + '"></label>';
    });
    return html + '</div></details></div>';
  }
  function blkField(t) {
    var id = t.getAttribute('data-id'), f = t.getAttribute('data-f'), b = null, patch = {};
    ((state.settings.schedule || {}).blocks || []).forEach(function (x) { if (x.id === id) b = x; });
    if (!b) return;
    switch (f) {
      case 'start': patch.start = t.value; break;
      case 'min': patch.min = L.parseNum(t.value); break;
      case 'name': patch.name = t.value; break;
      case 'note': patch.note = t.value; break;
      case 'habitId': patch.habitId = t.value || null; break;
      case 'day':
        var wd = +t.getAttribute('data-day');
        patch.days = b.days.filter(function (x) { return x !== wd; }).concat(t.checked ? [wd] : []);
        break;
      case 'at':
        var at = Object.assign({}, b.at), w = t.getAttribute('data-wd');
        if (t.value) at[w] = t.value; else delete at[w];
        patch.at = at;
        break;
      default: return;
    }

    var typing = (f === 'start' || f === 'at') && document.activeElement === t;
    if (typing && t.value && L.hm(t.value) == null) return;
    if (typing && f === 'start' && !t.value) return;
    var r = L.updateBlock(state, id, patch);
    if (typing) {
      if (r.ok) { ui.blkErr = ''; save(); }
      softRender();
      return;
    }
    ui.blkErr = r.ok ? '' : b.name + ': ' + r.error;
    if (r.ok) save();
    queueRender();
  }
  function blkAdd() {
    var b = L.addBlock(state, {});
    if (!b) { ui.blkErr = 'Al massimo 24 blocchi.'; render(); return; }
    ui.blkErr = ''; save(); render(); focusKey('blk:' + b.id + ':name');
  }
  function blkOn(on) {
    if (!state.settings.schedule || !Array.isArray(state.settings.schedule.blocks)) state.settings.schedule = L.normSchedule(state.settings.schedule);
    state.settings.schedule.on = !!on;
    save(); queueRender();
  }

  function storyPool(heroes, chapter) {
    try {
      var cs = heroes.chapters, c = +chapter || 1, out = [];
      if (!Array.isArray(cs)) return [];
      cs.forEach(function (h) {
        if (!h || !(h.n <= c)) return;
        (h.stories || []).forEach(function (x) { out.push({ hero: h.id, kind: 'story', text: x.text, source: x.source }); });
        (h.quotes || []).forEach(function (q) { out.push({ hero: h.id, kind: 'quote', text: q.it, source: q.source, author: q.author, work: q.work }); });
      });
      return out;
    } catch (e) { return []; }
  }

  function srcName(s) {
    s = String(s == null ? '' : s);
    var m = /https?:\/\/([^\/\s?#:]+)/i.exec(s);
    return m ? m[1].replace(/^www\./i, '') : s.trim();
  }

  function patronArt(area, cls) {
    try {
      var H = window.HEROES, id = area && H && H.patrons && Object.prototype.hasOwnProperty.call(H.patrons, area) ? H.patrons[area] : null, art = '', pos = '';
      if (!id) return '';
      (H.chapters || []).forEach(function (h) { if (h && h.id === id && !art) { art = h.art ? String(h.art) : ''; pos = h.pos ? String(h.pos) : ''; } });
      if (!art) return '';
      return '<span class="' + esc(cls) + '" data-art aria-hidden="true"><img src="' + esc(art) + '" alt=""' + (pos ? ' style="object-position:' + esc(pos) + '"' : '') + '></span>';
    } catch (e) { return ''; }
  }

  function gTick(m, label, kp) {
    var id = esc(m.id);
    return '<button class="g-tick" data-act="memo-toggle" data-id="' + id + '" data-key="' + (kp || '') + 'memo-toggle:' + id + '" aria-pressed="' + (m.done ? 'true' : 'false') +
      '" aria-label="Fatto: ' + esc(label == null ? m.text : label) + '">' + (m.done ? I.ui('check', { sw: 3 }) : '') + '</button>';
  }

  function vTick(o, label, kp) {
    var k = esc(o.date + '|' + o.text);
    return '<button class="g-tick" data-act="vault-tick" data-id="' + k + '" data-key="' + (kp || '') + 'vault-tick:' + k +
      '" aria-pressed="false" aria-label="Fatto: ' + esc(label == null ? o.text : label) + ' (si spunta in ' + esc(L.NOTE_DL) + ' nel vault)" title="Spunta in ' + esc(L.NOTE_DL) + ' nel vault"></button>';
  }

  function gRows(sec, rows) {
    var all = !!(ui.glanceMore && ui.glanceMore[sec]), shown = all ? rows : rows.slice(0, 5), more = rows.length - shown.length;
    if (all && justNow(ui.moreJust, sec)) shown = shown.map(function (r, i) { return i < 5 ? r : r.replace('<li class="', '<li class="o-reveal '); });
    return shown.join('') + (more > 0 ? '<li class="g-more"><button class="btn-link" data-act="g-more" data-id="' + esc(sec) + '" data-key="g-more:' + esc(sec) + '">altri ' + more + '</button></li>' : '');
  }

  function bdayText(t) { return /^\s*(compleanno|birthday)\b/i.test(t) ? t : 'Compleanno: ' + t; }

  function oRow(inner, cls) { return '<li class="o-row' + (cls ? ' ' + cls : '') + '">' + inner + '</li>'; }
  function oIc(name) { return ic(name || 'calendario', 'o-ic'); }

  function oT(text, full, icon) {
    return '<span class="o-t" title="' + esc(full == null ? text : full) + '">' + (icon ? oIc(icon) : '') + esc(text) + '</span>';
  }
  function oTime(t) { return '<span class="o-time">' + esc(t || '') + '</span>'; }

  function oTi(title, kind, full) { return oT(L.rowTitle(title), full || title, L.titleIcon(L.tidyTitle(title), kind) || 'calendario'); }

  function oYesNo(actYes, actNo, id, label) {
    var i = esc(id);
    return '<span class="yesno o-yn" role="group" aria-label="' + esc(label) + '"><button class="yn yes" data-act="' + actYes + '" data-id="' + i + '" data-key="' + actYes + ':' + i + '" aria-label="Sì" title="Sì">' +
      I.ui('check', { sw: 3 }) + '</button><button class="yn no" data-act="' + actNo + '" data-id="' + i + '" data-key="' + actNo + ':' + i + '" aria-label="No" title="No">' + ic('x') + '</button></span>';
  }
  function oAside(html) { return '<span class="o-aside">' + html + '</span>'; }

  function oPill(text, cls, title) {
    return '<span class="o-pill' + (cls ? ' o-pill-' + cls : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</span>';
  }

  function oBar(key, p, label) {
    var w = pctW(p), prev = ui.barPrev && ui.barPrev[key];
    return '<span class="o-bar" role="img" aria-label="' + esc(label) + '"><i data-bar="' + esc(key) + '" data-w="' + w + '" style="width:' + (prev || w) + '"></i></span>';
  }
  function oNum(v, goal, unit) {
    return '<span class="o-n">' + esc(v) + (goal != null && goal !== '' ? '<small> / ' + esc(goal) + (unit || '') + '</small>' : '') + '</span>';
  }
  function signedH(h) { return (h < 0 ? '−' : '+') + L.fmtNum(Math.abs(h), 1) + ' h'; }

  function goTitle(sec, title) {
    var to = ui.tab === 'oggi' && Object.prototype.hasOwnProperty.call(L.GO.sec, sec) ? L.GO.sec[sec] : null;
    return to ? '<button class="o-go" data-act="go" data-go="' + to + '" data-key="go:' + esc(sec) + '" title="Apri ' + L.GO.name[to] + '">' + esc(title) + '</button>' : '<span>' + esc(title) + '</span>';
  }

  function goRow(html, to, key) {
    return to ? '<button class="o-go o-go-r" data-act="go" data-go="' + to + '" data-key="go:' + esc(key) + '" aria-description="Apri ' + L.GO.name[to] + '">' + html + '</button>' : html;
  }
  function goTo(to) {
    var inAnd = to === 'sonno' || to === 'peso';
    if (!L.GO.name[to]) return;
    ui.tab = inAnd ? 'andamento' : to; ui.rowEdit = null;
    if (to === 'nutrizione') ui.nDate = ui.today;
    render(); window.scrollTo(0, 0);
    if (inAnd) scrollToSec(to);
  }

  function goHabits(area, tonight) {
    var today = !!document.querySelector('.o-habits');
    if (today && !ui.habitsFull) { ui.habitsFull = true; render(); }
    var el = (tonight && document.querySelector('.stasera')) || (area && document.querySelector('.o-area[data-area="' + area + '"], .area-group[data-area="' + area + '"]')) ||
      document.querySelector('.o-habits, .area-group');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }

  function secIc(sec) {
    var n = { agenda: 'calendario', dafare: 'fare', allenamento: 'palestra', mangiare: 'nutrizione', settimana: 'calendario', esami: 'esami',
      persone: 'persone', proposte: 'campanella', energia: 'sonno', posta: 'posta', 'esami-uni': 'studio', exchange: 'aereo',
      'scadenze-uni': 'scadenze', 'proj-todo': 'fare', 'proj-scadenze': 'scadenze', 'proj-eventi': 'calendario', 'proj-stato': 'info',
      'proj-log': 'diario', 'proj-link': 'collega', studio: 'studio', 'studio-sett': 'cronometro', voti: 'andamento',
      abitudini: 'giornata-piena', revisione: 'nota', riprendere: 'studio', sfugge: 'campanella', cervello: 'area-mente' }[sec];
    return n ? ic(n) : '';
  }

  function oSec(sec, title, rows, opts) {
    opts = opts || {};
    if (!rows.length && !opts.empty) return '';
    var list = rows.length ? '<ul class="o-list">' + gRows(sec, rows) + '</ul>' : '<p class="o-empty">' + esc(opts.empty) + '</p>';
    return '<section class="o-sec" data-sec="' + esc(sec) + '"><h3 class="o-h">' + secIc(sec) + goTitle(sec, title) + (opts.head || '') + '</h3>' + list + '</section>';
  }

  function oBlock(sec, title, inner, head) {
    return inner ? '<section class="o-sec" data-sec="' + esc(sec) + '"><h3 class="o-h">' + secIc(sec) + '<span>' + esc(title) + '</span>' + (head || '') + '</h3>' + inner + '</section>' : '';
  }

  function tlPct(m, tl) { return ((Math.max(tl.from, Math.min(tl.to, m)) - tl.from) / (tl.to - tl.from) * 100).toFixed(2) + '%'; }
  function lineCaption(tl) {
    if (tl.cur) return '<b class="ol-name">' + oIc(L.titleIcon(tl.cur.title, tl.cur.kind) || 'calendario') + esc(tl.cur.title) + '</b>' +
      '<span class="ol-left">' + esc(tl.cur.leftText) + '</span>' + lineStudyBtn(tl.cur) +
      (tl.next ? '<span class="ol-next">poi ' + esc(tl.next.title) + ' <time>' + esc(tl.next.time) + '</time></span>' : '');
    if (tl.free) return '<b class="ol-name">Libero fino alle ' + esc(tl.free.until) + '</b><span class="ol-next">poi ' + esc(tl.next.title) + '</span>' +
      lineStudyBtn(tl.next && tl.next.kind === 'studio' ? tl.next : null);
    if (tl.now == null) return '';
    if (tl.done) return '<b class="ol-name">Giornata finita</b>';
    return '<b class="ol-name">Libero</b>' + (tl.bed ? '<span class="ol-next">letto alle ' + esc(tl.bed) + '</span>' : '');
  }

  function lineStudyBtn(cur) {
    if (!L.timerHabit(state)) return '';
    if (state.timer) return '<button class="btn btn-sm ol-btn on" data-act="timer" data-key="ol-timer">' + ic('stop') +
      '<span>' + esc(state.timer.subject || 'Studio') + ' <b data-timer-text>' + L.timerText(L.timerElapsedMs(state, Date.now())) + '</b></span></button>';
    if (!cur || cur.kind !== 'studio') return '<button class="btn btn-sm ol-btn" data-act="timer" data-key="ol-timer">' + ic('play') + '<span>Avvia studio</span></button>';
    return '<button class="btn btn-sm btn-primary ol-btn" data-act="timer" data-subject="' + esc(cur.title) + '" data-key="ol-timer">' +
      ic('play') + '<span>Studia ' + esc(cur.title) + '</span></button>';
  }
  function lineNow(tl) { return tl.now != null && tl.now >= tl.from && tl.now <= tl.to; }
  function oggiLine(g) {
    var tl = g.timeline;
    if (!tl || !tl.segs.length) return '';
    var draw = ui.lineDrawn !== ui.today, span = tl.to - tl.from, step = span > 14 * 60 ? 180 : 120, scale = '';
    ui.lineDrawn = ui.today;
    var segs = tl.segs.map(function (s, i) {
      var a = Math.max(s.a, tl.from), b = Math.min(Math.max(s.b, s.a + 1), tl.to);
      var tip = s.time + (s.endTime && s.endTime !== s.time ? '–' + s.endTime : '') + ' ' + s.title;

      var mid = ((a + b) / 2 - tl.from) / span, side = mid > 0.75 ? ' ol-tip-r' : mid < 0.25 ? ' ol-tip-l' : '';
      return '<button type="button" class="ol-seg t-' + s.tint + '" style="left:' + tlPct(a, tl) + ';width:max(4px,calc(' + ((b - a) / span * 100).toFixed(2) + '% - 2px))" data-key="ol:' + i + '"' +
        ' aria-label="' + esc(tip) + '"><span class="ol-tip' + side + '" aria-hidden="true"><time>' + esc(s.time + (s.endTime && s.endTime !== s.time ? '–' + s.endTime : '')) + '</time>' + esc(s.title) + '</span></button>';
    }).join('');
    for (var m = Math.ceil(tl.from / step) * step; m <= tl.to; m += step) {
      var x = (m - tl.from) / span;
      scale += '<span' + (x > 0.97 ? ' class="end"' : x < 0.03 ? ' class="start"' : '') + ' style="left:' + tlPct(m, tl) + '">' + (m / 60) + ':00</span>';
    }
    var on = lineNow(tl);

    return '<div class="ol-wrap">' +
      '<section class="o-line' + (draw ? ' o-draw' : '') + '" data-sec="linea" data-bed="' + esc(tl.bed || '') + '" aria-label="La linea del giorno">' +
      '<div class="ol-track">' + segs +
      '<span class="ol-past' + (tl.now >= tl.to ? ' full' : '') + '" style="width:' + (tl.now == null ? '0%' : tlPct(tl.now, tl)) + '" aria-hidden="true"></span>' +
      '<span class="ol-now" style="left:' + (on ? tlPct(tl.now, tl) : '0%') + '"' + (on ? '' : ' hidden') + ' aria-hidden="true"></span></div>' +
      '<div class="ol-scale" aria-hidden="true">' + scale + '</div>' +
      '<p class="ol-cap">' + lineCaption(tl) + '</p></section></div>';
  }

  function lineTick() {
    if (!state || ui.tab !== 'oggi' || ui.date !== ui.today) return;

    if (ui.lastGlance && document.querySelector('.v-card[data-sec="oggi-fare"]')) {
      var vo = null;
      try { vo = L.vitaOggi(state, glanceCtx(), ui.today, Date.now(), { g: ui.lastGlance }); } catch (e) { vo = null; }
      if (vo && vitaFareSig(vo) !== ui.vitaFareSig) { softRender(); return; }

      var ve = null;
      try { ve = L.vitaVedere(state, glanceCtx(), ui.today, Date.now(), { g: ui.lastGlance }); } catch (e) { ve = null; }
      if (ve && vitaVedereSig(ve) !== ui.vitaVedereSig) { softRender(); return; }

      var vb = null;
      try { vb = L.vitaObiettivi(state, glanceCtx(), ui.today, Date.now()); } catch (e) { vb = null; }
      if (vb && vitaGoalSig(vb) !== ui.vitaGoalSig) { softRender(); return; }
    }
    var el = document.querySelector('.o-line');
    if (!el) return;
    var tl = null;
    try { tl = L.timelineModel(L.agendaEvents(glanceCtx().agenda), ui.today, Date.now(), el.getAttribute('data-bed') || null); } catch (e) { tl = null; }
    if (!tl || !tl.segs.length) return;
    var now = el.querySelector('.ol-now'), past = el.querySelector('.ol-past'), cap = el.querySelector('.ol-cap'), on = lineNow(tl);
    if (now) { now.hidden = !on; if (on) now.style.left = tlPct(tl.now, tl); }
    if (past) { past.style.width = tl.now == null ? '0%' : tlPct(tl.now, tl); past.classList.toggle('full', tl.now >= tl.to); }
    var h = lineCaption(tl);
    if (cap && cap.getAttribute('data-h') !== h) { cap.innerHTML = h; cap.setAttribute('data-h', h); }
  }

  function afterOggi() {
    ui.barPrev = ui.barPrev || {};
    var bars = document.querySelectorAll('#view-oggi .o-bar i[data-bar]');
    if (!bars.length) return;
    requestAnimationFrame(function () {
      Array.prototype.forEach.call(bars, function (b) { var w = b.getAttribute('data-w'); b.style.width = w; ui.barPrev[b.getAttribute('data-bar')] = w; });
    });
  }

  function justNow(j, id) { return !!j && j.id === id && Date.now() - j.at < 700; }

  function oggiFocus(g) {
    var f = g.focus || {}, html = '';
    if (f.priorities && f.priorities.length) {
      html += '<ol class="o-focus" aria-label="Priorità della settimana">' + f.priorities.map(function (p, i) {
        return '<li title="' + esc(p) + '"><b>' + (i + 1) + '</b>' + esc(L.tidyTitle(p, 30)) + '</li>';
      }).join('') + '</ol>';
    }
    var w = g.where || {}, tags = '';
    if (w.place && !w.atHome) tags += oPill('A ' + w.place, 'tag');
    if (g.neutral && g.neutral.text) tags += oPill(g.neutral.text, 'tag');
    if (tags) html += '<p class="o-where">' + tags + '</p>';
    return html ? '<div class="o-top">' + html + '</div>' : '';
  }

  function maskFn(opts) { return opts && opts.mask ? function (t) { return t == null ? t : L.maskMoney(t); } : function (t) { return t; }; }

  function oggiAgenda(g, opts) {
    var td = g.today || {}, rows = [], mk = maskFn(opts);
    var list = (td.events || []).map(function (e) { return { ev: e, time: e.time || '' }; })
      .concat((td.exams || []).map(function (x) { return { ex: x, time: x.time || '' }; }));
    list.sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
    list.forEach(function (it) {
      if (it.ev) rows.push(oRow(oTime(it.ev.time) + oTi(mk(it.ev.title), it.ev.kind, mk(it.ev.title) + (it.ev.location ? '\n' + mk(it.ev.location) : ''))));
      else rows.push(oRow(oTime(it.ex.time) + oT('Esame ' + L.rowTitle(mk(it.ex.name)), 'Esame: ' + mk(it.ex.name), 'studio'), 'o-exam'));
    });
    (td.birthdays || []).forEach(function (b) { rows.push(oRow(oTime('') + oT(L.rowTitle(bdayText(mk(b.text))), bdayText(mk(b.text)), 'compleanno'))); });
    return oSec('agenda', 'Agenda di oggi', rows);
  }

  function moveBtn(m, to) {
    var id = esc(m.id), word = to === 'tomorrow' ? 'domani' : 'oggi';
    return '<span class="o-btns"><button class="btn btn-sm btn-ghost o-mv" data-act="memo-move" data-id="' + id + '" data-to="' + to +
      '" data-key="memo-move:' + id + ':' + to + '" aria-label="Sposta ' + esc(m.text) + ' a ' + word + '" title="Sposta a ' + word + '">' +
      (to === 'tomorrow' ? 'Domani' : 'Oggi') + '</button></span>';
  }

  function oggiTodo(g, opts) {
    var memos = (g.today && g.today.memos) || [], late = g.overdue || [], rows = [], mk = maskFn(opts);
    var lateMv = late.filter(function (o) { return o.movable && o.id; }).length;
    function just(m) { return m.id != null && justNow(ui.justTicked, String(m.id)) ? ' o-just' : ''; }

    memos.forEach(function (m) {
      if (!m.done || just(m)) rows.push(oRow(gTick(m, mk(m.text)) + (m.time ? oTime(m.time) : '') + oT(L.rowTitle(mk(m.text)), mk(m.text)) +
        (m.movable && !m.done ? moveBtn({ id: m.id, text: mk(m.text) }, 'tomorrow') : ''), ((m.done ? 'done' : '') + just(m)).trim()));
    });
    late.forEach(function (o) {
      rows.push(oRow((o.id ? gTick(o, mk(o.text)) : o.src === L.SRC_DL && vaultLive() ? vTick(o, mk(o.text)) : '<span class="o-vault" title="Si spunta nel vault">vault</span>') + oT(L.rowTitle(mk(o.text)), mk(o.text)) +
        oPill((o.daysLate || '') + ' g', 'late', o.lateText) + (o.movable && o.id ? moveBtn({ id: o.id, text: mk(o.text) }, 'today') : ''), 'late' + just(o)));
    });
    memos.forEach(function (m) { if (m.done && !just(m)) rows.push(oRow(gTick(m, mk(m.text)) + (m.time ? oTime(m.time) : '') + oT(L.rowTitle(mk(m.text)), mk(m.text)), 'done')); });

    L.vaultCalendarAdded(state, ui.today).forEach(function (a) {
      rows.push(oRow('<span class="o-vault" title="Messa nel calendario da 27 OS">cal</span>' + oT(L.rowTitle(mk(a.text)), mk(a.text))));
    });
    return oSec('dafare', 'Da fare', rows, { empty: 'Niente da fare oggi',
      head: (late.length ? '<span class="o-count o-late">' + late.length + ' in ritardo</span>' : '') +
        (lateMv >= 2 ? '<button class="btn btn-sm btn-ghost o-more o-mv" data-act="memo-move-all" data-key="memo-move-all" aria-label="Sposta a oggi le ' + lateMv +
          ' cose in ritardo">Tutte a oggi</button>' : '') });
  }

  function subjectOptions(subjects) {
    var opts = (subjects || []).slice();
    if (opts.indexOf('Altro') < 0) opts.push('Altro');
    return opts;
  }
  function subjectChoice(subjects) {
    subjects = subjects || [];
    if (ui.subject && subjectOptions(subjects).indexOf(ui.subject) >= 0) return ui.subject;
    return subjects.length ? subjects[0] : null;
  }
  function subjectPicker(subjects, key) {
    if (!subjects || !subjects.length) return '';
    var choice = subjectChoice(subjects);
    return '<label class="subj"><span>Materia</span><select data-act="subject" data-key="' + esc(key) + '" aria-label="Materia da studiare">' +
      subjectOptions(subjects).map(function (v) { return '<option value="' + esc(v) + '"' + (v === choice ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') +
      '</select></label>';
  }

  function todaySubjectList() {
    try {
      var v = ext.vault || {}, plan = typeof v.hubMd === 'string' ? L.parseStudyPlan(v.hubMd, ui.today) : null;
      return L.todaySubjects(plan, adessoEvents(), ui.today) || [];
    } catch (e) { return []; }
  }

  function oggiStudy(g) {
    var s = g.study;
    if (!s) return '';
    var rows = [], gaps = {};
    ((s.gap && s.gap.subjects) || []).forEach(function (x) { gaps[L.normKey(x.name)] = x.gap; });
    L.studyBars(s.blocks, state.studyLog && state.studyLog[ui.today]).forEach(function (b) {
      var k = L.normKey(b.subject), gp = gaps[k], p = b.planMin ? b.doneMin / b.planMin : b.doneMin ? 1 : 0;
      rows.push(oRow(oTime(b.time) + oT(L.tidyTitle(b.subject, 22), b.subject, L.titleIcon(b.subject, 'studio') || 'studio') +
        oBar('studio:' + k, p, b.subject + ': ' + L.timerText(b.doneMin * 60000) + (b.planMin ? ' su ' + L.timerText(b.planMin * 60000) : '')) +
        oNum(L.timerText(b.doneMin * 60000), b.planMin ? L.timerText(b.planMin * 60000) : '') +
        (typeof gp === 'number' && gp !== 0 ? '<span class="o-gap" title="Scarto sulla settimana: ore fatte meno previste">' + signedH(gp) + '</span>' : '<span class="o-gap"></span>'),
        'o-barrow' + (b.planMin && b.doneMin >= b.planMin ? ' o-ok' : '')));
    });
    (s.items || []).forEach(function (it) { rows.push(oRow(oTime('') + oTi(it, 'studio'))); });
    var ctl = '';
    if (state.timer) {
      ctl = '<div class="o-ctl"><span class="o-run"><span class="rec" aria-hidden="true"></span>' + esc(state.timer.subject || 'Studio') +
        ' <b data-timer-text>' + L.timerText(L.timerElapsedMs(state, Date.now())) + '</b></span>' +
        '<button class="btn btn-sm" data-act="timer" data-key="o-timer">' + ic('stop') + '<span>Ferma</span></button>' +
        '<button class="btn btn-sm btn-ghost" data-act="focus-open" data-key="o-focus">Focus</button></div>';
    } else if (L.timerHabit(state)) {
      ctl = '<div class="o-ctl">' + subjectPicker(s.subjects || [], 'o-subject') +
        '<button class="btn btn-sm" data-act="timer" data-key="o-timer">' + ic('play') + '<span>Avvia</span></button>' +
        '<button class="btn btn-sm btn-ghost" data-act="focus-open" data-key="o-focus">Focus</button></div>';
    }
    return '<section class="o-sec" data-sec="studio"><h3 class="o-h">' + secIc('studio') + goTitle('studio', 'Studio') +
      (s.hours ? '<span class="o-count" title="' + (s.hours.goalMs == null ? 'Ore fatte oggi' : 'Ore fatte oggi su previste') + '">' + esc(s.hours.text) + '</span>' : '') +
      (s.gap && s.gap.planned ? '<span class="o-count o-wgap" title="Scarto della settimana: ore fatte meno previste">settimana ' + signedH(s.gap.gap) + '</span>' : '') + '</h3>' +
      (rows.length ? '<ul class="o-list">' + gRows('studio', rows) + '</ul>' : '') + ctl + '</section>';
  }

  function compactHabitRow(h, d) {
    if (h.type === 'daynote') return '';
    h = L.habitOn(state, h, d);
    var st = shownStatus(h, d), v = L.valueOf(state, h, d), lab = L.habitLabel(state, h, d), ctl = '', right = '';
    var dot = '<span class="g-tick o-dot" aria-hidden="true">' + (st === 'done' ? I.ui('check', { sw: 3 }) : '') + '</span>';
    if (h.type === 'check') {
      ctl = '<button class="g-tick" data-act="toggle"' + attr(h, d) + ' data-key="toggle:' + esc(h.id) + '" aria-pressed="' + (st === 'done') + '" aria-label="' + esc(h.name) + '">' +
        (st === 'done' ? I.ui('check', { sw: 3 }) : '') + '</button>';
      var streak = L.habitStreak(state, h, d);
      right = streak > 0 ? oAside(streak + ' di fila') : '';
    } else if (h.type === 'number') {
      ctl = dot;
      var th = L.timerHabit(state);
      if (th && th.id === h.id) {
        right = oAside((typeof v === 'number' ? esc(L.fmtNum(v)) : '0') + (h.goal != null ? ' / ' + esc(L.fmtNum(h.goal)) : '') + ' ' + esc(h.unit || 'h'));
      } else {
        var eff = h.auto ? effOf(h, d) : null, manual = eff ? eff.manual : v;
        var ph = eff && typeof eff.autoValue === 'number' ? numFieldText(h, eff.autoValue) : '–';
        right = '<span class="o-num"><input type="text" inputmode="decimal" autocomplete="off" data-act="num"' + attr(h, d) + ' data-key="num:' + esc(h.id) + '" value="' +
          (typeof manual === 'number' ? esc(numFieldText(h, manual)) : '') + '" placeholder="' + esc(ph) + '" aria-label="' + esc(h.name) + (h.unit ? ' in ' + esc(h.unit) : '') + '">' +
          '<span class="unit">' + esc(h.unit || '') + '</span></span>';
      }
    } else if (h.type === 'rating') {
      ctl = dot;
      right = '<span class="o-rate" role="group" aria-label="' + esc(h.name) + '">';
      for (var i = 1; i <= 5; i++) {
        right += '<button class="o-r' + (v === i ? ' on' : '') + '" data-act="rate" data-v="' + i + '"' + attr(h, d) + ' data-key="rate:' + esc(h.id) + ':' + i + '" aria-pressed="' + (v === i) +
          '" aria-label="' + esc(h.name) + ' ' + i + ' su 5">' + i + '</button>';
      }
      right += '</span>';
    } else if (h.type === 'avoid') {
      ctl = '<span class="g-tick o-dot" aria-hidden="true"></span>';
      var clean = L.habitStreak(state, h, d);
      right = oAside(clean + (clean === 1 ? ' giorno di fila' : ' giorni di fila')) + (st === 'missed'
        ? '<button class="btn btn-sm" data-act="unslip"' + attr(h, d) + ' data-key="unslip:' + esc(h.id) + '">Annulla</button>'
        : '<button class="btn btn-sm btn-ghost" data-act="slip"' + attr(h, d) + ' data-key="slip:' + esc(h.id) + '">Sgarro</button>');
    }

    return '<li class="o-row o-hab st-' + esc(st) + (st === 'done' && h.type !== 'avoid' ? ' done' : '') + '" data-row="' + esc(h.id) + '">' + ctl +
      '<span class="o-t">' + esc(h.name) + (lab ? ' <span class="o-lab">' + esc(lab) + '</span>' : '') + '</span>' + right + '</li>';
  }

  function oggiHabits(req, d, dr, nmt, noMood) {
    var habits = req.filter(function (h) { return h.type !== 'daynote' && !(noMood && h.id === 'umore'); }), done = 0, total = 0;
    if (!habits.length) return '';
    habits.forEach(function (h) {
      if (!L.isScored(h)) return;
      var st = shownStatus(h, d);
      if (st === 'skipped' || st === 'vacation' || st === 'notRequired') return;
      total++; if (st === 'done') done++;
    });
    var html = '<section class="o-sec o-habits' + (ui.habitsFull ? ' full' : '') + '" data-sec="abitudini"><h3 class="o-h">' + secIc('abitudini') + '<span>Abitudini</span>' +
      (total ? '<span class="o-count">' + done + '/' + total + '</span>' : '') +
      '<button class="btn btn-sm btn-ghost o-more" data-act="habits-full" data-key="habits-full" aria-expanded="' + !!ui.habitsFull + '">' + (ui.habitsFull ? 'Compatta' : 'Dettagli') + '</button></h3>';

    var cap = ui.habitsFull || (ui.glanceMore && ui.glanceMore.abitudini) ? Infinity : 5, shown = 0, hidden = 0;
    L.AREA_IDS.concat([null]).forEach(function (a) {
      var hs = habits.filter(function (h) { return (h.area || null) === a; });
      if (!hs.length) return;
      var vis = hs.slice(0, Math.max(0, cap - shown));
      hidden += hs.length - vis.length; shown += vis.length;
      if (!vis.length) return;
      html += '<h4 class="o-area" data-area="' + (a || 'none') + '">' + esc(a ? areaName(a) : 'Altro') + '</h4>' + (ui.habitsFull
        ? '<ul class="habits" data-area="' + (a || 'none') + '">' + vis.map(function (h) { return habitRow(h, d, dr, nmt[h.id]); }).join('') + '</ul>'
        : '<ul class="o-list" data-area="' + (a || 'none') + '">' + vis.map(function (h) { return compactHabitRow(h, d); }).join('') + '</ul>');
    });
    if (hidden > 0) html += '<ul class="o-list"><li class="g-more"><button class="btn-link" data-act="g-more" data-id="abitudini" data-key="g-more:abitudini">altri ' + hidden + '</button></li></ul>';
    return html + '</section>';
  }

  function oggiAnswer() {
    var a = ui.ask;
    if (!a) return '';
    if (a.wait) return '<div class="o-answer" role="status"><p class="an-got">Un momento…</p></div>';
    return '<div class="o-answer" role="status"><button class="btn-x" data-act="ask-x" data-key="ask-x" aria-label="Chiudi la risposta" title="Chiudi">×</button>' +
      (a.got ? '<p class="an-got">' + esc(a.got) + '</p>' : '') +
      '<p class="an-txt">' + (a.head ? '<b>' + esc(a.head) + '</b> ' : '') + esc(a.text) + '</p>' +
      (a.rows.length ? '<ul class="an-rows">' + a.rows.map(function (r) { return '<li><span>' + esc(r.t) + '</span><span>' + esc(r.v) + '</span></li>'; }).join('') + '</ul>' : '') +
      (a.cover || a.unknown ? '<p class="an-cover">' + (a.unknown ? 'Invio di nuovo: la salvo in Da fare.' : esc(a.cover)) + '</p>' : '') + '</div>';
  }
  function oggiQuick() {
    return '<div class="o-quick"><input type="text" id="gQuick" data-key="g-quick" autocomplete="off" spellcheck="false" maxlength="300" value="' + esc(ui.gQuickText || '') +
      '" placeholder="' + (L.askOn(state, 'on', ui.today) ? L.ASK_HINT : 'Aggiungi: «pagare la bolletta entro 16/12»') + '" title="Per esempio: pagare la bolletta entro 16/12, sentire Giada entro venerdì, passaporto scade 10/2029" aria-label="Inserimento rapido"></div>' +
      (ui.gQuickErr ? '<p class="status-line err o-err">' + esc(ui.gQuickErr) + '</p>' : '') + oggiAnswer();
  }

  function oggiTraining(g, one) {
    var t = g.training, rows = [];
    if (!t) return '';
    var st = [];
    if (t.gym && t.gym.required) st.push(t.gym.status);
    if (t.run && t.run.session) st.push(t.run.status);
    var done = st.filter(function (x) { return x === 'done'; }).length, pill = '';
    if (st.length) pill = done === st.length ? oPill('fatto', 'ok') : st.indexOf('missed') >= 0 ? oPill('mancato') : done ? oPill(done + ' di ' + st.length) : oPill('da fare');
    var bl = t.blocks || [], same = bl.filter(function (b) { return L.normKey(b.title) === L.normKey(t.text); })[0] || null;
    var rd = t.ready, rdText = rd && rd.pending && rd.text ? rd.text : rd && rd.level ? 'Recupero: ' + rd.level : '';
    rows.push(oRow(oTime(same ? same.time : '') + oT(L.rowTitle(t.text), t.text + (t.statusText ? '\n' + t.statusText : '') + (one && rdText ? '\n' + rdText : ''),
      L.titleIcon(t.text, 'allenamento') || 'palestra') + pill, t.done ? 'done' : ''));
    var rip = schemaHint(ui.today, t.gym);
    if (rip) rows.push(oRow('<span class="sc-t">' + esc(rip) + '</span>', 'muted'));
    if (one) return oSec('allenamento', 'Allenamento', rows);

    var r = t.ready;
    if (r && r.pending && r.text) rows.push(oRow(oTime('') + oT(r.text, null, 'pulse'), 'muted'));
    else if (r && r.level) {
      var why = [r.text, r.tip].filter(Boolean).join('\n');
      rows.push(oRow(oTime('') + oT('Recupero: ' + r.level, 'Recupero: ' + r.level + (why ? '\n' + why : ''), 'pulse') +
        (r.warnings && r.warnings.length ? oAside(esc(r.warnings[0])) : '')));
    }
    bl.forEach(function (b) { if (b !== same) rows.push(oRow(oTime(b.time) + oTi(b.title, 'allenamento'))); });
    return oSec('allenamento', 'Allenamento', rows);
  }

  function oggiFood(g) {
    var f = g.food;
    if (!f || f.private) return '';
    function row(key, icon, label, v, goal, unit) {
      var fmt = key === 'kcal' ? L.fmtThousands : function (x) { return L.fmtNum(Math.round(x)); };

      var band = key === 'kcal' && typeof f.kcalHi === 'number', gt = goal ? (band ? L.kcalGoalText(f) : fmt(goal)) : '';
      var gap = band ? L.kcalGap(v || 0, f) : null, lo = band ? f.kcalLo : goal;
      return oRow('<span class="o-t o-lbl">' + oIc(icon) + label + '</span>' + oBar('food:' + key, goal ? v / lo : 0, label + ': ' + fmt(v) + (goal ? ' su ' + gt : '')) +
        oNum(fmt(Math.round(v || 0)), gt, unit), 'o-barrow' + (goal && v >= lo && !(gap && gap.over) ? ' o-ok' : '')) +
        (gap && v ? oRow(oT(gap.over ? fmt(gap.over) + ' kcal sopra la fascia' : gap.left ? 'mancano ' + fmt(gap.left) + ' kcal' : 'nella fascia'), 'muted o-kgap') : '');
    }
    return oSec('mangiare', 'Mangiare', [row('kcal', 'kcal', 'Kcal', f.kcal, f.kcalGoal, ''), row('prot', 'proteine', 'Proteine', f.prot, f.protGoal, ' g')]);
  }

  function initials(name) {
    var w = String(name || '').trim().split(/\s+/).filter(Boolean);
    return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
  }

  function oggiPeople(g) {
    var rows = (g.people || []).map(function (p) {
      var due = p.days == null ? '' : p.days < 0 ? oPill(-p.days + ' g', 'late', p.text) : oPill(p.days === 0 ? 'oggi' : p.days === 1 ? 'domani' : 'tra ' + p.days + ' g', '', p.text);
      return oRow('<span class="o-av" aria-hidden="true">' + esc(initials(p.name)) + '</span>' + oT(p.name, p.name + (p.why ? ': ' + p.why : '')) + due + ppBtns(p.id, ''));
    });
    return oBlock('persone', 'Persone', (rows.length ? '<ul class="o-list">' + gRows('persone', rows) + '</ul>' : '') + peopleForm('ag'));
  }

  function ppBtns(pid, kp) {
    var id = esc(pid || '');
    return pid ? '<span class="o-btns"><button class="btn btn-sm" data-act="person-touch" data-id="' + id + '" data-key="' + kp + 'person-touch:' + id + '">Sentito</button>' +
      '<button class="btn btn-sm btn-ghost" data-act="person-later" data-id="' + id + '" data-key="' + kp + 'person-later:' + id + '" title="Rimanda di 7 giorni">+7 g</button></span>'
      : '<span class="o-vault" title="Si spunta nel vault">vault</span>';
  }

  function oggiWeek(g) {
    return oSec('settimana', 'Prossimi 7 giorni', L.weekChips(g.week, 2).map(function (day) {
      return oRow('<span class="o-day">' + esc(day.label) + '</span><span class="o-chips">' + day.chips.map(function (c) {

        return '<span class="o-chip' + (c.trip ? ' o-trip' : '') + (c.text.length <= 14 ? ' o-fix' : '') + '" title="' + esc(c.full) + '">' + (c.time ? '<time>' + esc(c.time) + '</time>' : '') + oIc(c.icon) +
          '<span>' + esc(c.text) + '</span></span>';
      }).join('') + (day.more ? '<span class="o-more-n" title="' + esc(day.rest.join('\n')) + '">+' + day.more + '</span>' : '') + '</span>', 'o-wk');
    }));
  }

  function oggiDeadlines(g) {
    var ex = g.exams || [], rows = [], tiles = '';
    if (ex.length) tiles = '<div class="o-tiles">' + ex.slice(0, 4).map(function (e) {
      return '<div class="o-tile' + (e.review ? ' soon' : '') + '" title="' + esc('Esame ' + e.name + ' il ' + L.shortIT(e.date) + (e.time ? ' alle ' + e.time : '')) + '">' +
        '<b>' + (e.days === 0 ? 'oggi' : e.days) + '</b><small>' + (e.days === 0 ? '&nbsp;' : e.days === 1 ? 'giorno' : 'giorni') + '</small><span>' + esc(L.tidyTitle(e.name, 18)) + '</span></div>';
    }).join('') + '</div>';
    (g.travelWarn || []).forEach(function (w) {
      rows.push(oRow('<span class="o-warn">' + ic('alert') + '</span>' + oT(L.rowTitle(w.doc.text + ' per ' + w.trip.name), w.text) + oPill('scade ' + L.shortIT(w.doc.date), 'late'), 'late'));
    });
    (g.longDeadlines || []).forEach(function (x) {
      var when = x.late ? (x.kind === 'documento' ? 'scaduto' : 'passata') : x.days === 0 ? 'oggi' : x.days === 1 ? 'domani' : 'tra ' + x.days + ' g';
      rows.push(oRow(oT(L.rowTitle(x.text.charAt(0).toUpperCase() + x.text.slice(1)), x.line, x.kind === 'documento' ? 'diario' : 'calendario') +
        oPill(when, x.late ? 'late' : x.days <= 7 ? 'soon' : '', x.line)));
    });
    var inner = tiles + (rows.length ? '<ul class="o-list">' + gRows('esami', rows) + '</ul>' : '');
    return oBlock('esami', 'Esami e scadenze', inner);
  }
  function oggiProposals(g) {
    var rows = [];
    if (g.calendarReconnect) rows.push(oRow(oT('Google Calendar non risponde', null, 'calendario') + '<button class="btn btn-sm" data-act="cal-auth" data-key="cal-auth">' + ic('refresh') + '<span>Ricollega</span></button>', 'late'));
    (g.calendarProposals || []).forEach(function (c) {
      rows.push(oRow(oT(L.rowTitle(c.title), 'Lo metto in calendario? ' + c.title, 'calendario') + oPill(L.shortIT(c.start.slice(0, 10)) + (c.allDay ? '' : ' ' + c.start.slice(11, 16)), 'tag') +
        (ui.calBusy === c.key ? oAside('Scrivo…') : oYesNo('cal-yes', 'cal-no', c.key, 'Metto in calendario ' + c.title + '?'))));
    });
    (g.proposals || []).forEach(function (p) {
      rows.push(oRow(oT(L.rowTitle(p.name), (p.kind === 'esame' ? 'Esame: ' : 'Vacanza: ') + p.name + (p.why ? '\n' + p.why : ''), p.kind === 'esame' ? 'studio' : 'vacanza') +
        oPill(L.shortIT(p.from) + (p.to !== p.from ? '–' + L.shortIT(p.to) : ''), 'tag') + oYesNo('prop-yes', 'prop-no', p.key, (p.kind === 'esame' ? 'Esame ' : 'Vacanza ') + p.name + '?')));
    });
    return oSec('proposte', 'Proposte', rows);
  }

  function oggiEnergy(g) {
    var e = g.energy, rows = [];
    if (!e) return '';
    if (e.tip) rows.push(oRow(oT(e.tip, null, 'sonno')));
    if (schemiOn(ui.today)) return oSec('energia', 'Energia', rows);
    if (e.text && e.good != null && e.bad != null) {
      rows.push(oRow('<span class="o-stat" title="' + esc(e.text) + '"><b>' + esc(L.fmtNum(e.good, 1)) + ' h</b> dopo una notte buona</span>' +
        '<span class="o-stat"><b>' + esc(L.fmtNum(e.bad, 1)) + ' h</b> dopo una corta</span>', 'o-stats'));
    } else if (e.text) rows.push(oRow(oT(e.text)));
    return oSec('energia', 'Energia', rows);
  }
  function oggiMail(g) {
    var m = g.mail, rows = [];

    if (mailDown()) rows.push(oRow(oT('Gmail da ricollegare', null, 'posta') + '<button class="btn btn-sm" data-act="mail-auth" data-key="mail-auth">' + ic('refresh') + '<span>Ricollega</span></button>', 'late'));
    (g.mailProposals || []).forEach(function (p) {
      var ext = host.isNative ? '' : ' target="_blank"';
      rows.push(oRow('<span class="o-t o-t2" title="' + esc(p.text) + '">' + oIc('posta') + esc(L.rowTitle(p.title).replace(/^Scadenza:? ?(?=.)/, '').replace(/^./, function (c) { return c.toUpperCase(); })) +
        '<small>' + (p.was ? 'spostata, prima ' + L.shortIT(p.was) + ' · ' : p.check ? 'data da controllare · ' : '') + esc(p.info) +
        (p.link ? ' · <a class="o-link" href="' + esc(p.link) + '"' + ext + ' rel="noopener noreferrer">Apri la mail</a>' : '') + '</small></span>' + oPill(p.pill, 'tag') +
        (ui.calBusy === p.key ? oAside('Scrivo…') : oYesNo('cal-yes', 'cal-no', p.key, 'Metto in calendario ' + p.title + '?'))));
    });
    if (m) (m.items || []).forEach(function (x) { rows.push(oRow(oT(L.rowTitle(x), x, 'diario'))); });
    return oSec('posta', 'Posta' + (m && m.old && !(g.mailProposals || []).length ? ' di ' + L.shortIT(m.date) : ''), rows);
  }

  function oggiRight(g) {
    return '<div class="o-col o-right" aria-label="Stato">' + oggiQuick() + oggiAgendaLink(g) + oggiReview(g.review) + oggiTraining(g, true) + oggiFood(g) + '</div>';
  }

  function oggiAgendaLink(g) {

    var a = L.agendaAlerts(g, { money: false, people: ui.today < L.OS_START });
    if (!a.count) return '';
    return '<p class="o-alink"><button class="btn-link more" data-act="tab" data-tab="agenda" data-key="o-alink" title="' + esc(a.items.join('\n')) + '">' +
      ic('cal') + '<span>' + esc(a.text) + '</span></button></p>';
  }

  function oggiReview(r) {
    if (!r) return '';
    var key = esc(r.key), sug = r.suggested || {}, sc = sug.closed || [], ss = sug.slipped || [], pr = r.priorities || [];
    function field(f, label, value, ph) {
      return '<label class="o-field"><span>' + label + '</span><textarea rows="2" data-act="rv" data-f="' + f + '" data-week="' + key + '" data-key="rv:' + f + '" placeholder="' + esc(ph) + '">' + esc(value || '') + '</textarea></label>';
    }
    var html = '<section class="card o-review" data-key="review-box" id="review" aria-labelledby="rvTitle"><h3 class="o-h" id="rvTitle">' + secIc('revisione') + '<span>Revisione della settimana</span></h3>' +
      field('closed', 'Cosa hai chiuso', r.closed, sc.length ? sc.join(', ') : 'Le cose fatte questa settimana') +
      field('slipped', 'Cosa è slittato', r.slipped, ss.length ? ss.join(', ') : 'Niente in ritardo') +
      field('why', 'Perché', r.why, 'Una riga basta') + '<div class="o-prio"><span>Le 3 priorità della settimana prossima</span>';
    for (var i = 0; i < 3; i++) {
      html += '<input type="text" data-act="rv-p" data-i="' + i + '" data-week="' + key + '" data-key="rv-p:' + i + '" maxlength="120" value="' + esc(pr[i] || '') +
        '" placeholder="Priorità ' + (i + 1) + '" aria-label="Priorità ' + (i + 1) + '">';
    }
    html += '</div>';
    if (sc.length || ss.length) html += '<button class="btn btn-sm btn-ghost" data-act="rv-fill" data-week="' + key + '" data-key="rv-fill">Usa le proposte</button>';
    return html + '</section>';
  }

  function storyLine(d) {
    if (d !== ui.today || ui.storyClosed === ui.today) return '';
    try {
      var it = L.storyOfDay(storyPool(window.HEROES, game.chapter), d);
      if (!it || !it.text) return '';
      var src = it.kind === 'quote' ? [it.author, it.work].filter(Boolean).join(' · ') : '';
      if (!src) src = srcName(it.source);
      return '<p class="o-story"><span class="o-story-t">' + esc(it.text) + '</span>' + (src ? ' <span class="o-story-src">' + esc(src) + '</span>' : '') +
        '<button class="btn-x" data-act="story-close" data-key="story-close" aria-label="Chiudi per oggi" title="Chiudi per oggi">×</button></p>';
    } catch (e) { return ''; }
  }

  function vitaOf(g, d) {
    try { return L.vita(state, glanceCtx(), d, Date.now(), { g: g, streak: game ? game.streak : null }); } catch (e) { console.error('AB.vita', e); return null; }
  }

  function vitaMood(vt) {
    return !!(vt && vt.sto && (vt.sto.rows || []).some(function (r) { return r && r.act === 'mood'; }));
  }

  function sleepRing(rows) {
    var m = /^Sonno (\d{1,3})\b/.exec(rows && rows[0] && rows[0].text || ''), c = 2 * Math.PI * 34, v = m ? Math.min(100, +m[1]) : 0;
    return !v ? '' : '<span class="sl-ring" role="img" aria-label="Sonno ' + v + ' su 100"><svg viewBox="0 0 76 76" aria-hidden="true"><circle class="sl-bg" cx="38" cy="38" r="34"/><circle class="sl-fg" cx="38" cy="38" r="34" stroke-dasharray="' +
      (c * v / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 38 38)"/></svg><b>' + v + '</b></span>';
  }
  function vCard(sec, title, verdict, rows, foot, side) {
    var icon = { sto: 'sonno', 'oggi-fare': 'fare', vedere: 'persone', obiettivi: 'obiettivi', scade: 'scadenze' };
    return '<section class="v-card" data-sec="' + sec + '" aria-labelledby="v-h-' + sec + '"><h3 class="o-h" id="v-h-' + sec + '">' + I.habit(icon[sec] || 'fare') + goTitle(sec, title) + '</h3>' +
      (side ? '<div class="v-sto">' + side : '') + '<p class="v-verdict">' + esc(verdict) + '</p>' + (side ? '</div>' : '') + (rows.length ? '<ul class="o-list">' + rows.join('') + '</ul>' : '') + (foot || '') + '</section>';
  }

  function vCardSto(s, d) {
    var hu = L.findHabit(state, 'umore');

    var rows = (s.rows || []).map(function (r, i, all) {
      var rate = '', to = i === all.length - 1 ? 'personaggio' : i === 0 ? 'sonno' : 'universita';
      if (r.act === 'mood' && hu) {
        rate = '<span class="o-rate" role="group" aria-label="' + esc(hu.name) + ' di oggi">';
        for (var n = 1; n <= 5; n++) {
          rate += '<button class="o-r o-face" data-act="rate" data-v="' + n + '"' + attr(hu, d) + ' data-key="v-rate:' + esc(hu.id) + ':' + n + '" aria-pressed="false" aria-label="' +
            esc(hu.name) + ' ' + n + ' su 5" title="' + n + ' su 5">' + I.habit('umore-' + n) + '</button>';
        }
        rate += '</span>';
      }
      return oRow(goRow(oT(r.text, r.title || r.text, i === all.length - 1 ? 'serie' : i === 0 ? 'sonno' : 'umore'), to, 'sto:' + to) + rate, rate ? 'v-mood' : '');
    });
    return vCard('sto', 'Come sto', s.text, rows, '', sleepRing(s.rows));
  }

  function vitaFareSig(o) { return o ? JSON.stringify([o.text, (o.rows || []).map(function (r) { return r && r.text; }), o.n].concat(o.habits && o.habits.length ? [o.habits] : [])) : ''; }

  function vHabits(o, d) {
    var hs = o.habits || [], html = '', at = function (x) { return ' data-id="' + esc(x.id) + '" data-date="' + d + '"'; };
    if (hs.some(function (x) { return !x.done; })) {
      html += '<div class="v-habs" role="group" aria-label="Abitudini di oggi">' + hs.map(function (x) {
        if (x.unit === undefined) return '<button class="btn btn-sm v-hab' + (x.done ? ' on' : '') + '" data-act="toggle"' + at(x) + ' data-key="vh:' + esc(x.id) + '" aria-pressed="' + x.done + '">' +
          '<span class="g-tick o-dot" aria-hidden="true">' + (x.done ? I.ui('check', { sw: 3 }) : '') + '</span>' + esc(x.name) + '</button>';
        return '<label class="v-hab v-hab-n' + (x.done ? ' on' : '') + '"><span>' + esc(x.name) + '</span><span class="o-num"><input type="text" inputmode="decimal" autocomplete="off" data-act="num"' + at(x) +
          ' data-key="vh:' + esc(x.id) + '" value="' + (x.value != null ? esc(L.fmtNum(x.value)) : '') + '" placeholder="' + (x.last != null ? esc(L.fmtNum(x.last)) : '–') + '"><span class="unit">' + esc(x.unit) + '</span></span></label>';
      }).join('') + '</div>';
    }
    var r = d === ui.today ? L.habitReturn(state, d) : null;
    if (r) html += '<p class="v-back"><span>' + esc(r.text) + '</span><button class="btn btn-sm" data-act="hab-yes" data-id="' + esc(r.key) + '" data-key="hab-yes">Sì</button>' +
      '<button class="btn btn-sm btn-ghost" data-act="hab-no" data-id="' + esc(r.key) + '" data-key="hab-no">No</button></p>';
    return html;
  }
  function habAnswer(key, yes) {
    var r = L.habitDecide(state, key, yes, ui.today);
    changed(null);
    toast({ icon: ic(r.ok ? 'sparkle' : 'alert'), title: r.said, body: yes || !r.ok ? '' : 'Te lo richiedo tra due settimane.' });
    focusKey('v-all');
  }
  function vCardFare(o, g, d) {
    ui.vitaFareSig = vitaFareSig(o);

    if (d >= L.OS_START && g.today) g = Object.assign({}, g, { today: Object.assign({}, g.today, L.agendaOggi(state, glanceCtx(), d, g)) });
    var late = g.overdue || [], li = 0, open = !!ui.vitaAll, n = (o.n || 0) + (o.late || 0);
    var rows = (o.rows || []).map(function (r) {
      if (r.kind === 'late') {
        var src = late[typeof r.i === 'number' ? r.i : li++] || {}, same = typeof src.text === 'string' && L.maskMoney(src.text) === r.text;
        var tick = r.id != null ? gTick({ id: r.id, done: false }, r.text, 'v-') : same && src.src === L.SRC_DL && vaultLive() ? vTick(src, r.text, 'v-') : '';
        return oRow(tick + oT(L.rowTitle(r.text), r.text) + (r.pill ? oPill(r.pill, 'late') : ''), 'late');
      }
      if (r.kind === 'timed') return oRow(oTime(r.time) + goRow(oTi(r.text, r.sub, r.title || r.text), L.GO.kind[r.sub] || 'agenda', 'fare:' + r.time + r.text));
      return oRow((r.id != null ? gTick({ id: r.id, done: false }, r.text, 'v-') : '') + (r.time ? oTime(r.time) : '') + oT(L.rowTitle(r.text), r.text));
    });
    var pu = L.pushOf(state, d);
    var foot = (pu ? pushLine(pu, 'Oggi spingi su') : '') + vHabits(o, d) + '<p class="v-foot"><button class="btn-link" data-act="v-all" data-key="v-all" aria-expanded="' + open + '">' +
      (open ? 'Mostra meno' : 'Mostra tutto (' + n + ')') + '</button></p>' +
      (open ? '<div class="v-full">' + oggiAgenda(g, { mask: true }) + oggiTodo(g, { mask: true }) + '</div>' : '');
    return vCard('oggi-fare', 'Cosa devo fare oggi', o.text, rows, foot);
  }

  function vCardScade(sc) {
    var rows = (sc.rows || []).map(function (r) {
      if (!r.date) return oRow(oT(r.text, r.title || r.text, 'diario'), 'muted');
      return oRow('<span class="o-time">' + esc(dm(r.date)) + '</span>' + goRow(oT(L.rowTitle(r.text), r.text, L.titleIcon(L.tidyTitle(r.text), r.kind) || 'calendario'), L.GO.kind[r.kind] || 'agenda', 'scade:' + r.date + r.text) +
        oPill(r.days === 1 ? 'domani' : r.days + ' g', r.days <= 7 ? 'soon' : ''));
    });
    var foot = sc.more > 0 ? '<p class="v-foot"><button class="btn-link more" data-act="v-scade" data-key="v-scade">Altre ' + sc.more + ' in Agenda</button></p>' : '';
    return vCard('scade', 'Cosa scade', sc.text, rows, foot);
  }

  function draftOf(k, v) { return Object.prototype.hasOwnProperty.call(ui.draft, k) ? ui.draft[k] : v; }
  function draftDrop(pre) { Object.keys(ui.draft).forEach(function (k) { if (k.indexOf(pre) === 0) delete ui.draft[k]; }); }

  function dIn(k, act, v, label, o) {
    o = o || {};
    return '<input type="' + (o.type || 'text') + '"' + (o.mode ? ' inputmode="' + o.mode + '"' : '') + (o.cls ? ' class="' + o.cls + '"' : '') + ' autocomplete="off" spellcheck="false" data-draft="' + esc(k) + '" data-act="' + act +
      '"' + (o.vw ? ' data-v="' + o.vw + '"' : '') + ' data-key="' + esc(o.key || 'd:' + k) + '"' + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') +
      ' value="' + esc(draftOf(k, v == null ? '' : v)) + '" aria-label="' + esc(label) + '">';
  }

  var PP_FREQ = [[7, 'settimana', 'ogni settimana'], [14, '2 settimane', 'ogni 2 settimane'], [30, 'mese', 'ogni mese'], [90, '3 mesi', 'ogni 3 mesi']];
  function ppEvery(n) {
    var f = PP_FREQ.filter(function (x) { return x[0] === n; })[0];
    return f ? f[2] : n ? (n === 1 ? 'ogni giorno' : 'ogni ' + n + ' giorni') : 'senza frequenza';
  }
  function ppFreq(act, vw, id, on) {
    return PP_FREQ.map(function (f) {
      return '<button class="btn btn-sm' + (on === f[0] ? ' on' : '') + '" data-act="' + act + '" data-n="' + f[0] + '" data-v="' + vw + '"' + (id ? ' data-id="' + esc(id) + '" aria-pressed="' + (on === f[0]) + '"' : '') +
        ' data-key="' + act + ':' + vw + ':' + f[0] + '" title="' + (id ? 'Sentirla ' : 'Salva: da sentire ') + f[2] + '">' + f[1] + '</button>';
    }).join('');
  }

  function peopleForm(vw) {
    var m = ui.ppMsg;
    return '<div class="pp"><div class="pp-add">' + dIn('pp', 'pp-name', '', 'Nome della persona da sentire', { key: 'pp-name:' + vw, vw: vw, max: 60, ph: 'Nome' }) +
      '<span class="pp-fr" role="group" aria-label="Ogni quanto sentirla: il clic salva">' + ppFreq('pp-add', vw) + '</span></div>' +
      '<p class="pp-msg' + (m && m.kind === 'err' ? ' err' : '') + '" role="status">' + esc(m ? m.text : 'Scrivi il nome e scegli ogni quanto: il clic salva.') + '</p>' + peopleList(vw) + '</div>';
  }
  function peopleList(vw) {
    var list = (Array.isArray(state.people) ? state.people : []).filter(Boolean).map(function (p) { return { p: p, next: p.next || (p.last && p.every ? L.addDays(p.last, p.every) : null) }; });
    list.sort(function (a, b) { var x = a.next || '9', y = b.next || '9'; return x < y ? -1 : x > y ? 1 : String(a.p.name).localeCompare(String(b.p.name), 'it'); });
    if (!list.length) return '';
    return '<ul class="o-list pp-list">' + gRows('pp-' + vw, list.map(function (x) {
      var p = x.p, id = esc(p.id), k = vw + ':' + id, nm = '<span class="o-t pp-n" title="' + esc(p.name + (p.why ? ': ' + p.why : '')) + '">' + esc(p.name) + '</span>';
      if (ui.ppEdit === p.id) return oRow(nm + '<span class="pp-fr" role="group" aria-label="Ogni quanto sentire ' + esc(p.name) + '">' + ppFreq('pp-set', vw, p.id, p.every) + '</span>', 'pp-edit');
      return oRow(nm + '<span class="pp-w"><span class="pp-ev">' + ppEvery(p.every) + '</span><span class="pp-nx">' + (x.next ? (x.next < ui.today ? 'dal ' : 'prossima ') + dm(x.next) : '') + '</span></span>' +
        '<span class="o-btns"><button class="btn btn-sm btn-ghost" data-act="pp-edit" data-id="' + id + '" data-key="pp-edit:' + k + '" aria-label="Cambia ogni quanto sentire ' + esc(p.name) + '">cambia</button>' +
        '<button class="btn btn-sm btn-ghost" data-act="pp-del" data-id="' + id + '" data-key="pp-del:' + k + '" aria-label="' + (ui.ppDel === p.id ? 'Conferma: togli ' : 'Togli ') + esc(p.name) + '">' + (ui.ppDel === p.id ? 'sicuro?' : 'togli') + '</button></span>');
    })) + '</ul>';
  }
  function ppAdd(every, vw) {
    var name = L.oneLine(String(draftOf('pp', '')).replace(/\s+/g, ' '), 60), n = Array.isArray(state.people) ? state.people.length : 0;
    var p = name ? L.addContact(state, { name: name, every: every }, ui.today) : null;
    ui.ppDel = ui.ppEdit = null;
    if (!p) ui.ppMsg = { kind: 'err', text: name ? 'Non riesco ad aggiungerla.' : 'Prima scrivi il nome.' };
    else {
      delete ui.draft.pp;
      ui.ppMsg = { kind: 'ok', text: (state.people.length > n ? 'Aggiunta: ' : 'C\'era già, aggiornata: ') + p.name + ', ' + ppEvery(p.every) + (p.next ? ', prossima ' + dm(p.next) : '') + '.' };
    }
    if (p) changed(null); else render();
    focusKey('pp-name:' + vw);
  }
  function ppSet(id, every, vw) {
    var p = (state.people || []).filter(function (x) { return x && x.id === id; })[0];
    ui.ppEdit = null;
    if (!p) { render(); return; }
    p = L.addContact(state, { name: p.name, every: every }, ui.today) || p;
    ui.ppMsg = { kind: 'ok', text: p.name + ': ' + ppEvery(p.every) + (p.next ? ', prossima ' + dm(p.next) : '') + '.' };
    changed(null); focusKey('pp-edit:' + vw + ':' + id);
  }

  function ppDel(id, vw) {
    if (ui.ppDel !== id) { ui.ppDel = id; ui.ppEdit = null; render(); return; }
    var p = (state.people || []).filter(function (x) { return x && x.id === id; })[0];
    ui.ppDel = null;
    if (p && removePerson(id)) { ui.ppMsg = { kind: 'ok', text: 'Tolta: ' + p.name + '.' }; changed(null); } else render();
    focusKey('pp-name:' + vw);
  }

  function ppEsc() {
    var k = (ui.ppEdit ? 'pp-edit:' : 'pp-del:') + ppView() + ':' + (ui.ppEdit || ui.ppDel);
    ui.ppEdit = ui.ppDel = null; render(); focusKey(k);
  }
  function ppView() { return ui.tab === 'agenda' ? 'ag' : 'v'; }

  function vitaVedereSig(v) { return v ? JSON.stringify([v.text, (v.rows || []).map(function (r) { return [r.date, r.time, r.text, r.late, r.card]; }), v.more]) : ''; }

  function vWhen(r) {
    return r.days === 0 ? oTime(r.time || 'oggi') : '<span class="o-time v-day">' + L.GIORNI[L.weekday(r.date)].slice(0, 3) + ' ' + +r.date.slice(8) + '</span>' + (r.time ? oTime(r.time) : '');
  }
  function vCardVedere(v) {
    ui.vitaVedereSig = vitaVedereSig(v);
    var open = !!ui.ppOpen, rows = (v.rows || []).map(function (r) {
      if (r.kind === 'person') return oRow('<span class="o-av" aria-hidden="true">' + esc(initials(r.text)) + '</span>' + oT(r.text, r.text + (r.why ? ': ' + r.why : '')) +
        (r.late ? oPill(-r.days + ' g', 'late', r.late) : r.days === 0 ? oPill('oggi') : '') + ppBtns(r.id, 'v-'));
      if (r.kind === 'birthday') return oRow(vWhen(r) + oT(bdayText(r.text), null, 'compleanno'));
      return oRow(vWhen(r) + oTi(r.text, 'appuntamento') + (r.pill ? oPill(r.pill) : '')) +
        (r.card || []).map(function (x) { return oRow(oT(x), 'v-say'); }).join('');
    });
    var foot = '<p class="v-foot"><button class="btn-link" data-act="pp-open" data-key="pp-open" aria-expanded="' + open + '">' + (open ? 'Chiudi' : 'Aggiungi persone') + '</button>' +
      (v.more > 0 ? '<button class="btn-link more" data-act="tab" data-tab="agenda" data-key="v-vedere">Altre ' + v.more + ' in Agenda</button>' : '') + '</p>' + (open ? peopleForm('v') : '');
    return vCard('vedere', 'Chi devo vedere', v.text, rows, foot);
  }

  function vitaGoalSig(o) { return o ? JSON.stringify([o.text, (o.rows || []).map(function (r) { return [r.text, r.next]; })]) : ''; }

  function vCardObiettivi(o) {
    ui.vitaGoalSig = vitaGoalSig(o);
    var rows = ui.goalOpen === 'all' ? [] : (o.rows || []).map(function (r) {
      var go = ' data-act="goal-go" data-id="' + esc(r.go) + '"', id = esc(r.id);
      if (r.id === 'progetti' && ui.goalOpen === 'progetti') return oRow('<span class="v-goal-t">' + esc(r.title) + '</span><span class="v-goal-x v-goal-ed">' +
        dIn('g.pr', 'goal-text', L.normGoals(state.goals).progetti.text, r.title + ': il tuo obiettivo', { max: 200, ph: 'Il tuo obiettivo, una riga' }) +
        '<button class="btn btn-sm" data-act="goal-save" data-key="goal-save">Salva</button></span>', 'v-goal');

      return oRow((r.go ? '<button class="v-goal-t"' + go + ' data-key="goal:' + id + '">' + esc(r.title) + '</button>' : '<span class="v-goal-t">' + esc(r.title) + '</span>') + '<span class="v-goal-x"><span class="v-goal-s">' + esc(r.text) + '</span>' +
        (r.next && r.id !== 'progetti' ? '<button class="v-goal-n more"' + go + ' data-key="goal-n:' + id + '">' + esc(r.next) + '</button>' : '') + '</span>' +
        (r.act === 'sent' ? '<button class="btn btn-sm" data-act="goal-sent" data-key="goal-sent" title="La candidatura è partita oggi">Inviata</button>' : '') +
        (r.next && r.id === 'progetti' ? '<button class="btn btn-sm"' + go + ' data-key="goal-write">' + esc(r.next) + '</button>' : ''), 'v-goal v-goal-' + esc(r.tone));
    });
    var foot = ui.goalOpen === 'all' ? goalsForm() : '<p class="v-foot"><button class="btn-link" data-act="goals-edit" data-key="goals-edit">Modifica</button></p>';
    return vCard('obiettivi', 'I miei obiettivi', o.text, rows, foot);
  }
  function refText(x) { return x == null ? '' : L.fmtNum(x); }
  function goalsForm() {
    var G = L.normGoals(state.goals), f = G.fisico, dests = [];
    try { dests = L.uniView(state, glanceCtx(), ui.today).exchange.destinations.map(function (d) { return d.name; }); } catch (e) { dests = []; }
    var dest = draftOf('g.dest', G.exchange.dest);
    if (dest && dests.indexOf(dest) < 0) dests.unshift(dest);
    function inp(k, v, label, o) { return dIn('g.' + k, 'goal-text', v, label, o); }
    function row(label, inner) { return '<div class="v-gf"><span class="v-gf-l">' + label + '</span><span class="v-gf-i">' + inner + '</span></div>'; }
    var kg = { mode: 'decimal', cls: 'n', max: 6 };
    return '<div class="v-gform"><h4>Fisico</h4>' + row('Nome', inp('tf', f.title, 'Nome del primo obiettivo', { max: 60 })) +
      row('Fase', '<select data-draft="g.kind" data-key="d:g.kind" aria-label="A cosa serve la fase">' + Object.keys(L.PHASES).map(function (k) {
        return '<option value="' + k + '"' + (k === draftOf('g.kind', f.kind) ? ' selected' : '') + '>' + k + '</option>';
      }).join('') + '</select>') +
      row('Dal', inp('from', f.from, 'Inizio della fase', { type: 'date' }) + '<span>al</span>' + inp('to', f.to, 'Fine della fase', { type: 'date' })) +
      row('Girovita', inp('waist', L.fmtNum(-f.waist), 'Centimetri di girovita da perdere', kg) + '<span>cm da perdere, solo in definizione</span>') +
      row('Panca', inp('pkg', refText(f.refs.pancaKg), 'Panca di riferimento, chili', kg) + '<span>kg ×</span>' + inp('prep', refText(f.refs.pancaReps), 'Panca di riferimento, ripetizioni', { mode: 'numeric', cls: 'n', max: 2 })) +
      row('Rumeno', inp('rkg', refText(f.refs.rumenoKg), 'Stacco rumeno di riferimento, chili', kg) + '<span>kg. Vuoto: conta il primo carico della fase</span>') +
      (!L.exchangeOn(state) ? '' : '<h4>Exchange</h4>' + row('Nome', inp('te', G.exchange.title, 'Nome del secondo obiettivo', { max: 60 })) +
      row('Meta', dests.length ? '<select data-draft="g.dest" data-key="d:g.dest" aria-label="Meta dell\'exchange">' + [''].concat(dests).map(function (n) {
        return '<option value="' + esc(n) + '"' + (n === dest ? ' selected' : '') + '>' + (esc(n) || 'da scegliere') + '</option>';
      }).join('') + '</select>' : '<span>le mete si aggiungono in Università</span>') +
      (G.exchange.sent ? row('Inviata il', inp('sent', G.exchange.sent, 'Candidatura inviata il (vuoto = non inviata)', { type: 'date' })) : '')) +
      '<h4>Progetti</h4>' + row('Nome', inp('tp', G.progetti.title, 'Nome del terzo obiettivo', { max: 60 })) + row('Obiettivo', inp('pr', G.progetti.text, 'Il tuo obiettivo, una riga', { max: 200, ph: 'Da decidere' })) +
      '<h4>Persone</h4>' + row('Nome', inp('ts', G.persone.title, 'Nome del quarto obiettivo', { max: 60 })) +
      (ui.goalErr ? '<p class="pp-msg err" role="alert">' + esc(ui.goalErr) + '</p>' : '') +
      '<p class="v-gf-b"><button class="btn btn-sm" data-act="goal-save" data-key="goal-save">Salva</button><button class="btn btn-sm btn-ghost" data-act="goal-close" data-key="goal-close">Annulla</button></p></div>';
  }

  function goalOpen(what) {
    var pr = what === 'all' && ui.goalOpen === 'progetti' ? draftOf('g.pr', null) : null;
    ui.goalOpen = what; ui.goalErr = ''; draftDrop('g.');
    if (pr != null) ui.draft['g.pr'] = pr;
    render(); focusKey(what === 'all' ? 'd:g.tf' : 'd:g.pr');
  }
  function goalClose() { var w = ui.goalOpen; ui.goalOpen = null; ui.goalErr = ''; draftDrop('g.'); render(); focusKey(w === 'all' ? 'goals-edit' : 'goal:progetti'); }

  function goalSave() {
    var G = L.normGoals(state.goals), f = G.fisico, err = '', all = ui.goalOpen === 'all';
    if (all) {
      f.title = draftOf('g.tf', f.title); G.exchange.title = draftOf('g.te', G.exchange.title); G.progetti.title = draftOf('g.tp', G.progetti.title); G.persone.title = draftOf('g.ts', G.persone.title);
      f.kind = draftOf('g.kind', f.kind); f.from = draftOf('g.from', f.from); f.to = draftOf('g.to', f.to);
      var w = L.parseNum(draftOf('g.waist', -f.waist));
      f.waist = w == null ? null : -Math.abs(w);
      f.refs = { pancaKg: L.parseNum(draftOf('g.pkg', f.refs.pancaKg)), pancaReps: L.parseNum(draftOf('g.prep', f.refs.pancaReps)), rumenoKg: L.parseNum(draftOf('g.rkg', f.refs.rumenoKg)) };
      G.exchange.dest = draftOf('g.dest', G.exchange.dest);
      if (G.exchange.sent) G.exchange.sent = draftOf('g.sent', G.exchange.sent) || null;
    }
    G.progetti.text = draftOf('g.pr', G.progetti.text);
    var n = L.normGoals(G), m = n.fisico;
    if (m.from !== f.from) err = 'Dal: una data dal ' + dmy(L.OS_START) + ' in poi.';
    else if (m.to !== f.to) err = 'Al: almeno 28 giorni dopo l\'inizio.';
    else if (m.waist !== f.waist) err = 'Girovita: da 0,5 a 15 cm.';
    else if (['pancaKg', 'pancaReps', 'rumenoKg'].some(function (k) { return m.refs[k] !== f.refs[k]; })) err = 'Panca e rumeno: da 1 a 400 kg, ripetizioni intere da 1 a 30. Per la panca servono chili e ripetizioni.';
    else if (n.exchange.sent !== G.exchange.sent) err = 'Inviata il: la data non è valida.';
    if (err) { ui.goalErr = err; render(); return; }
    state.goals = n; ui.goalOpen = null; ui.goalErr = ''; draftDrop('g.');
    changed(null); focusKey(all ? 'goals-edit' : 'goal:progetti');
  }
  function goalSent() {
    var G = L.normGoals(state.goals);
    G.exchange.sent = ui.today; state.goals = G;
    changed(null); focusKey('goal:exchange');
    toast({ icon: ic('check'), title: 'Candidatura inviata', body: 'Segnata oggi. Si corregge da «Modifica».' });
  }
  function goalGo(id) {
    if (id === 'progetti') { goalOpen('progetti'); return; }
    if (id === 'persone') { ui.ppOpen = true; render(); focusKey('pp-name:v'); return; }
    ui.tab = id === 'universita' ? 'universita' : 'andamento'; ui.rowEdit = null; render(); window.scrollTo(0, 0);
  }

  function oggiVita(vt, g, d) {
    if (!vt || !vt.sto || !vt.oggi || !vt.scade || !vt.vedere || !vt.obiettivi) return '';

    var vuote = (vt.vedere.rows || []).length ? '' : (vt.obiettivi.rows || []).length ? 'una' : 'due';
    return '<section class="vita"' + (vuote ? ' data-vuote="' + vuote + '"' : '') + ' aria-label="Come sto, cosa devo fare oggi, chi devo vedere, i miei obiettivi, cosa scade">' +
      vCardSto(vt.sto, d) + vCardFare(vt.oggi, g, d) + vCardVedere(vt.vedere) + vCardObiettivi(vt.obiettivi) + vCardScade(vt.scade) + '</section>';
  }

  function brainCard() {
    var c = L.BRAIN.card(state, glanceCtx(), Date.now());
    if (!c) return '';
    function b(act, text) {
      return '<button class="btn btn-sm" data-act="brain-' + act + '" data-id="' + esc(c.key) + '" data-key="brain-' + act + ':' + esc(c.key) + '" aria-label="' + text + ': ' + esc(c.title) + '">' + text + '</button>';
    }
    return oSec('cervello', 'Il cervello', [oRow('<span class="o-t o-t2">' + oIc(c.icon) + esc(c.title) + '<small>' + esc(c.why) + '</small></span>' +
      (c.state === 'ask' ? oYesNo('brain-yes', 'brain-no', c.key, c.title) : c.state === 'on' ? b('undo', 'Annulla') : c.state === 'vote' ? b('utile', 'Utile') + b('inutile', 'Inutile') : ''))]);
  }

  function oggiToday(d, dr, req, nmt, x) {
    x = x || {};
    var g;
    try { g = L.glance(state, glanceCtx(), d, Date.now()); } catch (e) { console.error('glance', e); g = null; }
    if (!g) return '';
    ui.glanceMore = ui.glanceMore || {};
    ui.lastGlance = g;

    var top = '', ieri = x.ieriPending ? '<button class="btn-link" data-act="ieri-go" data-key="ieri-go">Ieri sera: da segnare</button>' : '';
    if (g.evening && g.evening.show && g.evening.text) {

      top += '<p class="o-evening">' + ic('moon') + '<span title="' + esc(g.evening.text) + '">' + (g.evening.bed ? 'Letto alle ' + esc(g.evening.bed) : 'Stasera') + '</span>' +
        (g.evening.left ? oPill(g.evening.left === 1 ? 'resta 1 cosa' : 'restano ' + g.evening.left + ' cose') : '') + (ieri ? '<span class="o-ieri">' + ieri + '</span>' : '') + '</p>';
      ieri = '';
    }

    var vt = vitaOf(g, d);
    return '<div class="glance oggi" id="glance" data-key="glance">' + brainCard() + gapsCard(g.gaps) + oggiVita(vt, g, d) + oggiLine(g) +
      '<div class="o-grid"><div class="o-col o-left" aria-label="Adesso">' + top + oggiFocus(g) +
      (ieri ? '<p class="o-ieri">' + ic('moon') + ieri + '</p>' : '') +
      resumeCard() + oggiStudy(g) + oggiHabits(req, d, dr, nmt, vitaMood(vt)) +
      (x.tonight && x.tonight.length ? staseraLine(x.tonight, d) : '') + '</div>' + oggiRight(g) + '</div></div>';
  }

  function oggiTodayPage(d, t, dr, req, nmt, tonight, vacBox) {
    var ev = null;
    try { ev = L.eveningReview(state, t); } catch (e) { ev = null; }
    var pending = !!(ev && ev.pending && ev.habits && ev.habits.length && !beforeStart(ev.date));
    var html = oggiToday(d, dr, req, nmt, { tonight: tonight, ieriPending: pending });
    html += '<div class="o-below">' + ieriSeraBox(t) + vacBox + giornataCard(d) + dayNoteCard(d) + dashCard(d, t) + xpBreakdown(dr);
    var sched = L.scheduledHabits(state, d).filter(function (h) { return req.indexOf(h) < 0 && tonight.indexOf(h) < 0; });
    if (sched.length) html += '<p class="notreq">' + ic('palm') + '<span>In vacanza non richieste: ' + sched.map(function (h) { return esc(h.name); }).join(', ') + '</span></p>';
    var rest = state.habits.filter(function (h) {
      return !L.isRequired(h, d) && !L.habitPaused(h, d) && req.indexOf(h) < 0 && tonight.indexOf(h) < 0 && (!h.archived || d < h.archived) && (!h.start || d >= h.start) && (!h.end || d <= h.end);
    });
    if (rest.length) html += '<p class="notreq">Non richieste oggi: ' + rest.map(function (h) { return esc(h.name); }).join(', ') + '</p>';
    return html + '</div>' + storyLine(d);
  }
  function dm(d) { return (+d.slice(8, 10)) + '/' + (+d.slice(5, 7)); }

  function quickText(x, type) {
    if (type === 'place') return 'Luogo: ' + x.place + ' · ' + (x.from === x.to ? dm(x.from) : dm(x.from) + ' – ' + dm(x.to));
    if (type === 'lifts') return 'Carichi: ' + L.liftText(x);
    if (type === 'person') return 'Persona: ' + x.name + (x.next ? ' · entro il ' + dm(x.next) : x.every ? ' · ogni ' + x.every + ' giorni' : '');
    if (type === 'touch') return 'Sentito: ' + x.name + (x.next ? ' · prossima volta ' + dm(x.next) : '');
    if (x.kind === 'compleanno') return 'Compleanno: ' + x.text + ' · ' + dm(x.date) + ' (ogni anno)';
    if (x.kind === 'documento') return 'Documento: ' + x.text + ' · scade il ' + L.shortIT(x.date) + '/' + x.date.slice(0, 4);
    if (x.kind === 'scadenza') return 'Scadenza: ' + x.text + ' · ' + dm(x.date) + (x.yearly ? ' (ogni anno)' : '');
    return 'Da fare: ' + x.text + (x.date ? ' · ' + dm(x.date) + (x.time ? ' alle ' + x.time : '') : ' · senza data');
  }
  function focusQuick() { setTimeout(function () { var el = $('gQuick'); if (el) el.focus(); }, 0); }

  function quickApply(text) {
    var t = String(text || '');
    if (!t.trim()) return { ok: false, error: 'Testo vuoto.' };
    if (L.BRAIN.isRemember(t)) {
      var m = L.BRAIN.remember(state, glanceCtx(), t, Date.now());
      if (m.ok) changed(null);
      return m.ok ? { ok: true, said: m.said, type: 'fact', kind: null } : { ok: false, error: m.error };
    }
    var r = L.parseQuickEntry(t, ui.today, (state.settings.agenda || {}).home), added = null;
    if (!r) return { ok: false, error: 'Non ho capito. Prova: «pagare la bolletta entro 16/12», «sentire Giada entro venerdì», «passaporto scade 10/2029».' };
    if (r.type === 'place') added = L.addPlace(state, r);
    else if (r.type === 'lifts') added = L.addLifts(state, r, ui.today);
    else if (r.type === 'person') added = L.addContact(state, { name: r.name, every: r.every, next: r.next }, ui.today);
    else if (r.type === 'touch') {
      added = L.touchPerson(state, r.name, ui.today);
      if (!added) return { ok: false, error: 'Non trovo ' + r.name + ' tra le persone.' };
    } else added = L.addMemo(state, r);
    if (!added) return { ok: false, error: 'Non riesco ad aggiungerlo: controlla le date.' };
    changed(null);
    return { ok: true, said: quickText(added, r.type), type: r.type, kind: r.kind || null };
  }
  function quickToast(res) {
    toast({ icon: ic(res.type === 'place' ? 'cal' : res.kind === 'compleanno' ? 'compleanno' : 'note'), title: 'Aggiunto', body: esc(res.said) });
  }

  function quickAdd(text) {
    text = String(text || '');
    if (!text.trim()) { if (ui.ask) askClose(); return; }
    ui.gQuickText = text; ui.ask = null; ui.askTurn++;
    var q = askNow(text);
    if (q) { askShow(q); return; }
    var res = quickApply(text);
    if (!res.ok) { ui.gQuickErr = res.error; render(); focusQuick(); return; }
    ui.gQuickErr = ''; ui.gQuickText = '';
    quickToast(res); render(); focusQuick();
  }

  function capture(text) {
    if (!state) return { ok: false, error: 'App non ancora pronta' };
    try {
      var q = askNow(text);
      if (q) return q.then(function (c) { return { ok: true, answer: c }; });
      var res = quickApply(String(text == null ? '' : text));
      if (res.ok) quickToast(res);
      return res.ok ? { ok: true, said: res.said } : { ok: false, error: res.error };
    } catch (e) { return { ok: false, error: errText(e) }; }
  }

  function askData() {
    var c = glanceCtx();
    return ASK.pack({ AB: L, GYM: GYM, state: state, today: ui.today, schermo: c.schermo, agenda: c.agenda, hubMd: c.hubMd, gym: gym.store, runs: ext.runs });
  }

  function askNow(text) {
    var t = String(text || '').trim(), P = null;
    function data() { return P || (P = askData()); }
    if (!t || !L.askOn(state, 'on', ui.today)) return null;
    if (ui.askLost && ui.askLost.t === t && Date.now() - ui.askLost.at < 120e3) { ui.askLost = null; return null; }
    try {
      if (!ASK.isQuestion(t, data)) return null;
      return askAnswer(data(), t).then(function (c) { ui.askLost = c.unknown ? { t: t, at: Date.now() } : null; return c; });
    } catch (e) { console.error('chiedi', e); return null; }
  }

  function askAnswer(P, t) {
    var a = ASK.ask(P, t);
    if (a.ok || !L.askOn(state, 'model', ui.today) || !host.localModel || !ASK.needsModel(P, t)) return Promise.resolve(ASK.card(a));
    return Promise.resolve(host.localModel({ kind: 'ask', text: t })).then(function (r) { return ASK.card(r && r.ok && ASK.fromModel(P, t, r.value) || a); })
      .catch(function () { return ASK.card(a); });
  }

  function askShow(q) {
    var n = ui.askTurn, t = ui.gQuickText;
    ui.gQuickErr = '';
    setTimeout(function () { if (n === ui.askTurn && !ui.ask) { ui.ask = { wait: true }; render(); } }, 0);
    q.then(function (c) {
      if (n !== ui.askTurn) return;
      ui.ask = c;
      if (ui.tab === 'oggi') render();
      var el = $('gQuick');
      if (el && el === document.activeElement && ui.gQuickText === t) el.select();
    });
  }
  function askClose() { ui.ask = null; ui.askTurn++; render(); focusQuick(); }

  function schemiOn(day) { return L.askOn(state, 'patterns', day) && !(L.BRAIN && L.BRAIN.muted && L.BRAIN.muted(state, 'schema')); }

  var schemiMem = null;
  function schemi() {
    function n(o) { return o && typeof o === 'object' ? Object.keys(o).length : 0; }
    var key = [ui.today, n((gym.store || {}).sessions), n((ext.garminJson || {}).nights), n((ext.screen || {}).days), n((ext.runs || {}).runs)].join('|');
    if (!schemiMem || schemiMem.key !== key) {
      var P = askData();
      schemiMem = { key: key, res: PAT.run(P, { today: ui.today }), days: P.gym.map(function (g) { return g[0]; }) };
    }
    return schemiMem;
  }

  function schemiView() {
    if (!schemiOn(ui.today)) return null;
    try {
      var m = ((state.brain || {}).mute || {}).giornata || {};
      return PAT.view(schemi().res, { today: ui.today, decided: state.proposals, avvisi: m.time || m.off ? null : state.settings.notifications });
    } catch (e) { console.error('schemi', e); return null; }
  }

  function schemaHint(day, g) {
    if (!g || !g.required || g.status === 'done' || g.status === 'skipped' || !schemiOn(day)) return null;
    try { return PAT.restart(schemi().res, schemi().days, day, state.proposals); } catch (e) { console.error('schemi', e); return null; }
  }

  function schemiCard() {
    var v = schemiView();
    if (!v || !v.rows.length) return '';
    return '<div class="card" data-sec="schemi"><h3>' + ic('link') + ' Schemi <span class="muted">' + esc(v.head) + '</span></h3><ul class="o-list">' + v.rows.map(function (r) {
      function b(act, text) {
        return '<button class="btn btn-sm" data-act="schema-' + act + '" data-id="' + esc(r.key) + '" data-key="schema-' + act + ':' + esc(r.key) + '" aria-label="' + esc(text + ': ' + (r.ask || r.t)) + '">' + esc(text) + '</button>';
      }
      return oRow('<span class="sc-t">' + esc(r.t) + (r.v ? '<small>' + esc(r.v) + '</small>' : '') + (r.ask ? '<span>' + esc(r.ask) + '</span>' : '') + '</span>' +
        (r.key ? '<span class="o-btns">' + b('yes', r.yes) + b('no', r.no) + '</span>' : ''), r.v ? '' : 'muted');
    }).join('') + '</ul></div>';
  }
  function schemaDecide(key, yes) {
    var r = PAT.decide(state, key, yes);
    if (!r.ok) return;
    if (r.log && L.BRAIN && L.BRAIN.log) L.BRAIN.log(state, Object.assign({ d: ui.today, at: Date.now() }, r.log));
    changed(null);
    if (r.said) toast({ icon: ic('link'), title: 'Schemi', body: esc(r.said) });
  }
  var ASK_NAME = [['on', 'Chiedi a 27 OS', 'scrivi una domanda dove scrivi le cose da fare'],
    ['model', 'Se non capisco, prova il modello del Mac', 'vede solo la domanda, che non esce dal Mac'],
    ['patterns', 'Schemi nel tempo', 'una card al mese in Andamento']];
  function askSection() {
    var a = L.normAsk(state.settings.ask);
    return '<div class="set-section" id="set-chiedi"><h3>' + ic('question') + ' Chiedi e schemi</h3><div class="card">' + ASK_NAME.map(function (x) {
      return '<div class="rowline"><label class="grow" for="ak-' + x[0] + '">' + x[1] + '<small>' + x[2] + '</small></label>' +
        '<input type="checkbox" class="switch" id="ak-' + x[0] + '" data-act="ask-on" data-id="' + x[0] + '" data-key="ask-on:' + x[0] + '"' + (a[x[0]] ? ' checked' : '') + '></div>';
    }).join('') + (ui.today < L.ASK_FROM ? '<p class="hint">Partono ' + L.dayLong(L.ASK_FROM) + '.</p>' : '') + '</div></div>';
  }

  function setAsk(k, on) {
    var a = L.normAsk(state.settings.ask);
    if (!(k in a)) return;
    a[k] = !!on;
    if (a.on && a.model && a.patterns) delete state.settings.ask; else state.settings.ask = a;
    ui.ask = null; ui.askTurn++;
    save(); refreshBar();
    phone.sentSig = null; phoneQueue(false);
  }

  function glanceItem(id) {
    var g = ui.lastGlance, lists = g ? [(g.today && g.today.memos) || [], g.overdue || []] : [];
    for (var i = 0; i < lists.length; i++) for (var j = 0; j < lists[i].length; j++) if (String(lists[i][j].id) === String(id)) return lists[i][j];
    return null;
  }

  function vaultTick(key) {

    var it = ((ui.lastGlance && ui.lastGlance.overdue) || []).concat((ui.lastUni && ui.lastUni.deadlines) || [], (ui.lastProj && ui.lastProj.deadlines) || [])
      .filter(function (o) { return o.src === L.SRC_DL && o.date + '|' + o.text === String(key); })[0];
    if (!it || !vaultLive()) return;
    host.vaultRead(VAULT_DEADLINES).then(function (r) {
      if (!r || !r.exists || typeof r.text !== 'string') throw new Error(L.NOTE_DL + ' non trovata nel vault');
      var t = L.tickDeadlineNote(r.text, it, ui.today);
      if (t == null) throw new Error('riga non trovata in ' + L.NOTE_DL + ' (forse è già spuntata o è cambiata)');
      return host.vaultWrite(VAULT_DEADLINES, t);
    }).then(function () {
      toast({ icon: ic('check'), title: 'Fatto: ' + L.tidyTitle(it.text), body: 'Spuntata in ' + esc(L.NOTE_DL) });
      readVaultCtx(true);
    }).catch(function (e) {
      toast({ icon: ic('alert'), title: 'Non spuntata nel vault', body: esc(errText(e)) });
      readVaultCtx(true);
    });
  }
  function memoToggle(id) {
    if (String(id).indexOf('ag:') === 0) {
      var it = glanceItem(id);
      if (it && L.toggleAgendaMemo(state, it, ui.today)) changed(null);
      return;
    }
    if (L.toggleMemo(state, id, ui.today)) changed(null);
  }

  function memoMove(id, to) {
    var it = glanceItem(id), date = to === 'tomorrow' ? L.addDays(ui.today, 1) : ui.today;
    if (!it || !it.movable) return;
    var near = to === 'tomorrow' ? todoKeys(id) : null;
    var m = L.moveMemo(state, String(id), date, ui.today);
    if (!m) return;
    changed(null);
    touchRange(ui.today, ui.today);
    toast({ icon: ic('cal'), title: to === 'tomorrow' ? 'Spostata a domani' : 'Spostata a oggi', body: esc(L.tidyTitle(m.text)) });
    if (to !== 'tomorrow') focusKey('memo-toggle:' + m.id);
    else focusTodoAfter(near);
  }

  function todoKeys(id) {
    var keys = [].map.call(document.querySelectorAll('[data-sec="dafare"] [data-key^="memo-toggle:"]'), function (el) { return el.getAttribute('data-key'); });
    var i = id == null ? -1 : keys.indexOf('memo-toggle:' + id);
    return i < 0 ? keys : keys.slice(i + 1).concat(keys.slice(0, i).reverse());
  }
  function focusTodoAfter(keys) {
    setTimeout(function () {
      for (var i = 0; i < keys.length; i++) {
        var el = document.querySelector('[data-key="' + keys[i].replace(/"/g, '') + '"]');
        if (el) { el.focus({ preventScroll: true }); return; }
      }
      var h = document.querySelector('[data-sec="dafare"] .o-h');
      if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    }, 0);
  }
  function memoMoveAll() {
    var near = todoKeys(null);
    var n = L.moveOverdueMemos(state, ui.today);
    if (!n) return;
    changed(null);
    touchRange(ui.today, ui.today);
    toast({ icon: ic('cal'), title: n === 1 ? 'Spostata a oggi' : n + ' spostate a oggi' });
    focusTodoAfter(near);
  }

  function personTouch(id) {
    var p = L.touchPerson(state, id, ui.today);
    if (!p) return;
    changed(null);
    toast({ icon: ic('check'), title: 'Sentito: ' + p.name, body: p.next ? 'Prossima volta il ' + esc(L.shortIT(p.next)) : 'Segnato oggi' });
  }
  function personLater(id) {
    var p = L.postponePerson(state, id, ui.today, 7);
    if (!p) return;
    changed(null);
    toast({ icon: ic('cal'), title: p.name, body: 'Rimandato al ' + esc(L.shortIT(p.next)) });
  }

  function calFind(key) {
    var g = ui.lastGlance || {}, list = (g.calendarProposals || []).concat(g.mailProposals || []);
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function calErrText(e) { return e === 'no_native' ? 'Disponibile solo nell\'app Mac.' : e === 'bridge' ? 'L\'app Mac non ha risposto.' : !e ? 'Non è andata a buon fine.' : /^[a-z_]+$/.test(e) ? 'Non è andata a buon fine (codice ' + e + ').' : e; }
  function calDecide(key, yes) {
    var p = calFind(key);
    if (!p) { softRender(); return; }
    if (!yes) { L.decideCalendar(state, key, false); changed(null); return; }
    if (ui.calBusy) return;
    ui.calBusy = key; render();
    calWrite(p).then(function (r) {
      ui.calBusy = null;
      var a = L.applyCalendarResult(state, key, r);
      if (a && a.ok) { ui.calNeedsAuth = false; changed(null); toast({ icon: ic('cal'), title: 'In calendario', body: esc(p.title) }); return; }
      if (a && a.needAuth) ui.calNeedsAuth = true;
      render();
      toast({ icon: ic('alert'), title: a && a.needAuth ? 'Google Calendar da ricollegare' : 'Non scritto nel calendario', body: esc(calErrText(a && a.error)) });
    });
  }

  function vaultCalSync() {
    if (!state || !state.settings.vault.calendar || !vaultLive() || !host.calendarCreate || !ctxReady() || ui.vcalBusy || ui.calNeedsAuth || Date.now() < (ui.vcalRetryAt || 0)) return;
    var v = ext.vault || {}, todo = [];
    try { todo = L.vaultCalendarTodo(state, { deadlinesMd: v.deadlinesMd, agenda: ext.agendaJson }, ui.today).slice(0, 5); } catch (e) { console.error('vault calendar', e); }
    if (!todo.length) return;
    ui.vcalBusy = true;
    var added = [], stop = false, p = Promise.resolve();
    todo.forEach(function (it) {
      p = p.then(function () {
        if (stop) return null;
        return Promise.resolve(host.calendarCreate({ title: it.title, start: it.start, end: it.end || undefined, allDay: it.allDay === true, desc: it.desc }))
          .then(null, function (e) { return { ok: false, error: errText(e) }; })
          .then(function (r) {
            if (typeof r === 'string') { try { r = JSON.parse(r); } catch (e) { r = null; } }
            if (r && r.ok === true) { L.noteVaultCalendar(state, it, ui.today); added.push(it); return; }
            var err = r && typeof r.error === 'string' ? r.error : 'errore sconosciuto';
            if (/^auth\b/i.test(err)) ui.calNeedsAuth = true;
            stop = true; ui.vcalRetryAt = Date.now() + 30 * 60e3;
            console.error('vault calendar', err);
            toast({ icon: ic('alert'), title: /^auth\b/i.test(err) ? 'Google Calendar da ricollegare' : 'Scadenze del vault non messe in calendario',
              body: esc(it.title + ': ' + calErrText(err)) + ' · riprovo tra 30 minuti' });
          });
      });
    });
    p.then(null, function (e) { console.error('vault calendar', e); }).then(function () {
      ui.vcalBusy = false;
      if (!added.length) { softRender(); return; }
      ui.calNeedsAuth = false;
      changed(null);
      toast({ icon: ic('cal'), title: added.length === 1 ? 'In calendario dal vault' : added.length + ' scadenze in calendario dal vault',
        body: esc(added.map(function (x) { return x.text; }).join(' · ')) });
      if (host.agendaKick) Promise.resolve(host.agendaKick()).then(null, function () { return null; });
    });
  }
  function calAuth() {
    Promise.resolve().then(function () { return host.calendarAuth(); }).then(function (r) {
      if (r && r.ok) { ui.calNeedsAuth = false; toast({ icon: ic('cal'), title: 'Ricollega Google Calendar', body: 'Segui le istruzioni nel Terminale, poi riprova.' }); }
      else toast({ icon: ic('alert'), title: 'Non riesco ad aprire il Terminale', body: esc(calErrText(r && r.error)) });
      softRender();
    }, function (e) { toast({ icon: ic('alert'), title: 'Errore', body: esc(errText(e)) }); });
  }

  function reviewDay(week) { var r = L.weekRange(week), to = r ? r.to : ui.today; return to < ui.today ? to : ui.today; }
  function reviewSave(week, field, value) {
    var data = {};
    data[field] = String(value || '');
    L.saveReview(state, week, data, ui.today);
    save(); scheduleVault(reviewDay(week));
  }
  function reviewPriority(week) {
    var list = Array.prototype.filter.call(document.querySelectorAll('[data-act="rv-p"]'), function (n) { return n.getAttribute('data-week') === week; })
      .sort(function (a, b) { return (+a.getAttribute('data-i') || 0) - (+b.getAttribute('data-i') || 0); })
      .map(function (n) { return n.value.trim(); }).filter(Boolean);
    L.saveReview(state, week, { priorities: list }, ui.today);
    save(); scheduleVault(reviewDay(week));
  }
  function reviewFill(week) {
    var m = L.reviewModel(state, ui.today, Date.now()), data = {};
    if (!m) return;
    if (!m.closed && m.suggested.closed.length) data.closed = m.suggested.closed.join(' · ');
    if (!m.slipped && m.suggested.slipped.length) data.slipped = m.suggested.slipped.join(' · ');
    if (Object.keys(data).length) { L.saveReview(state, week, data, ui.today); changed(null); }
  }

  function decideProp(key, yes) {
    var ps = L.glance(state, glanceCtx(), ui.today, Date.now()).proposals || [], p = null;
    ps.forEach(function (x) { if (x.key === key && !p) p = x; });
    if (!p) { softRender(); return; }
    var r = L.decideProposal(state, p, yes);
    if (!r) return;
    if (yes && r.vacation) touchRange(r.vacation.from, r.vacation.to);
    changed(null);
    var when = dmy(p.from) + (p.to !== p.from ? ' – ' + dmy(p.to) : '');
    if (yes) toast({ kind: 'vac', icon: ic('palm'), title: p.kind === 'esame' ? 'Esame segnato' : 'Vacanza segnata', body: esc(p.name + ' · ' + when + (r.vacation ? '' : ' (date già occupate)')) });
    else toast({ icon: ic('x'), title: 'Proposta scartata', body: esc(p.name + ' · ' + when) });
  }

  function importVcard(file) {
    if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
      var list = L.parseVcardBirthdays(String(rd.result)), n = L.importBirthdays(state, list);
      ui.agendaMsg = list.length ? { kind: 'ok', text: 'Compleanni importati: ' + n + ' nuovi su ' + list.length + ' nel file.' }
        : { kind: 'err', text: 'Nessun compleanno trovato nel file (servono FN e BDAY).' };
      if (n) changed(null); else softRender();
    };
    rd.onerror = function () { ui.agendaMsg = { kind: 'err', text: 'File non leggibile.' }; softRender(); };
    rd.readAsText(file);
  }
  function setAgendaHome(v) {
    var a = state.settings.agenda, h = L.oneLine(String(v || ''), 60) || L.AGENDA_HOME;
    if (h !== a.home) { a.home = h; changed(null); }
    ui.agendaMsg = { kind: 'ok', text: 'Città di casa: ' + h + '.' }; softRender();
  }

  function tabHead(title, accent, kpis, sub) {
    var k = (kpis || []).map(function (x) {
      var v = x.value == null || x.value === '' ? '—' : String(x.value);
      return '<div class="th-k"' + (x.title ? ' title="' + esc(x.title) + '"' : '') + '><b' + (v === '—' ? ' class="nd"' : '') + '>' + esc(v) + '</b><span>' + esc(x.label) + '</span>' +
        (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + '</div>';
    }).join('');
    return '<header class="th"' + (accent ? ' data-ac="' + esc(accent) + '"' : '') + '><h2 class="th-title on-sky">' + (typeof TAB_ICON !== 'undefined' && TAB_ICON[ui.tab] ? ic(TAB_ICON[ui.tab]) : '<span class="th-dot" aria-hidden="true"></span>') + esc(title) + '</h2>' +
      (sub ? '<p class="th-sub on-sky">' + esc(sub) + '</p>' : '') + (k ? '<div class="th-kpis">' + k + '</div>' : '') + '</header>';
  }
  function glanceNow() {
    var g = null;
    try { g = L.glance(state, glanceCtx(), ui.today, Date.now()); } catch (e) { console.error('glance', e); g = null; }
    if (g) ui.lastGlance = g;
    return g;
  }

  function screenNames(l) { return l.map(function (a) { return a.name; }).join(', ').replace(/, ([^,]*)$/, ' e $1'); }
  function screenAlert(over, when) {
    if (!over.length) return '';
    return '<section class="card sc-alert" role="note" aria-label="Troppo tempo ' + when + '"><h3>' + I.ui('troppo') + ' Troppo ' + when + '</h3><div class="sc-chips">' + over.map(function (a) {
      var more = a.avg == null ? 0 : a.s - a.avg;
      return '<div class="sc-chip">' + I.ui(L.screenIcon(a.name), { cls: 'ic-sym' }) + '<span><b>' + esc(a.name) + '</b><small>' + (more >= 300 ? '+' + L.screenTime(more) + ' sulla media' : 'oltre un\'ora') + '</small></span><strong>' + L.screenTime(a.s) + '</strong></div>';
    }).join('') + '</div></section>';
  }
  function renderSchermo() {
    var t = ui.today, v = L.screenView(ext.screen, t), T = L.screenTime;
    if (!v) return tabHead('Schermo', 'ink', [], '—') + '<p class="empty">Ancora nessun dato. Il lettore del tempo di utilizzo si installa a parte, con ./setup.sh nella cartella del progetto, poi legge ogni ora, al minuto 10.</p>';
    function flag(bad) { return bad ? I.ui('troppo', { title: 'Troppo' }) : ''; }

    function day(x) {
      var o = L.screenOver(ext.screen, x.date);
      return '<div class="sc-d' + (o.length ? ' bad' : '') + '" data-tip="' + esc(dm(x.date) + ': iPhone ' + T(x.iphone) + ' · Mac ' + T(x.mac) + (o.length ? ' · troppo: ' + screenNames(o) : '')) + '">' +
        '<span class="sc-b">' + flag(o.length) + '<b>' + T(x.total) + '</b><i data-mo="bar" data-mo-dir="y" style="--h:' + (max ? (x.total || 0) / max : 0).toFixed(3) + '"></i></span>' +
        '<span class="sc-l">' + (x.date === t ? 'Oggi' : L.GIORNI[L.weekday(x.date)].slice(0, 3) + ' <small>' + dm(x.date) + '</small>') + '</span></div>';
    }
    function app(a, bad) {
      return '<div class="rn-r row' + (bad ? ' bad' : '') + '"><span>' + I.ui(L.screenIcon(a.name), { cls: 'ic-sym' }) + esc(a.name) + '</span><span class="rn-bar"><i data-mo="bar" style="width:' + pctW(top ? a.s / top : 0) + '"></i></span>' +
        '<span class="sc-flag">' + flag(bad) + '</span><b>' + T(a.s) + '</b></div>';
    }

    var d = v.today.total >= 1800 || v.yesterday.total == null ? v.today : v.yesterday, isToday = d === v.today, when = isToday ? 'oggi' : 'ieri';
    var max = Math.max.apply(null, v.week.map(function (x) { return x.total || 0; })), top = d.apps.length ? d.apps[0].s : 0;
    function at(s) { return s ? (s.slice(0, 10) === t ? 'alle ' : 'il ' + dm(s.slice(0, 10)) + ' alle ') + s.slice(11, 16).replace(/^0/, '') : 'mai'; }
    var over = L.screenOver(ext.screen, d.date), before = isToday ? L.screenOver(ext.screen, v.yesterday.date) : [];
    var html = tabHead('Schermo', 'ink', [
      { value: T(v.today.total), label: 'oggi' }, { value: T(v.today.iphone), label: 'iPhone oggi' }, { value: T(v.today.mac), label: 'Mac oggi' },
      { value: T(v.avg), label: v.avgDays === 7 ? 'media degli ultimi 7 giorni' : 'media di ' + plural(v.avgDays, 'giorno', 'giorni') }],
      over.length ? (isToday ? 'Oggi' : 'Ieri') + ' troppo tempo su ' + screenNames(over) + '.' : 'Tutto nella norma ' + when + '.');
    if (v.failed.length) html += '<p class="status-line err">' + ic('alert') + 'Non riesco a leggere ' + v.failed.map(function (k) { return k === 'mac' ? 'il Mac' : 'l\'iPhone'; }).join(' e ') + ': controlla l\'accesso completo al disco di «27 OS Schermo».</p>';
    html += screenAlert(over, when) + screenAlert(before, 'ieri');
    var bad = over.map(function (a) { return a.name; });
    return html + '<div class="cols sc"><section class="card" aria-labelledby="scDays"><h3 id="scDays">' + ic('cal') + ' Giorno per giorno</h3><div class="sc-days" data-tips role="group" aria-label="Ore di schermo al giorno">' + v.week.map(day).join('') + '</div></section><section class="card" aria-labelledby="scApps"><h3 id="scApps">' + I.ui('iphone') + ' Le app di ' + when + '</h3>' +
      (d.apps.map(function (a) { return app(a, bad.indexOf(a.name) >= 0); }).join('') || '<p class="empty">Ancora nessuna.</p>') + '</section></div>' +
      '<p class="hint">Mac e iPhone usati insieme contano una volta nel totale. Telefonate escluse. Dati: iPhone ' + at(v.last.iphone) + ', Mac ' + at(v.last.mac) + '.</p>';
  }

  function renderAgenda() {
    var g = glanceNow();
    if (!g) return tabHead('Agenda', 'ink', [], '—') + '<p class="empty">L\'agenda non è pronta.</p>';
    var k = L.agendaSummary(g, glanceCtx(), ui.today);
    var head = tabHead('Agenda', 'ink', [
      { value: k.events, label: k.events === 1 ? 'evento nei prossimi 7 giorni' : 'eventi nei prossimi 7 giorni', title: k.events == null ? 'Calendario non letto' : '' },
      { value: k.deadlines, label: k.deadlines === 1 ? 'scadenza entro 30 giorni' : 'scadenze entro 30 giorni', title: k.deadlinesPartial ? 'Nota ' + L.NOTE_DL + ' non letta: mancano le sue scadenze' : '' },
      { value: k.people, label: k.people === 1 ? 'persona da sentire' : 'persone da sentire', sub: k.peopleLate ? k.peopleLate + ' in ritardo' : '' },
      { value: k.proposals, label: k.proposals === 1 ? 'proposta aperta' : 'proposte aperte' }],
      L.verdictAgenda(k, L.agendaAlerts(g)));
    var left = oggiWeek(g) + oggiDeadlines(g) + oggiProposals(g) + oggiMail(g), right = oggiPeople(g) + oggiEnergy(g);
    if (!left) left = '<section class="o-sec"><p class="o-empty">Niente in vista nei prossimi giorni.</p></section>';
    return head + '<div class="glance oggi agenda" id="agenda-tab" data-key="agenda-tab"><div class="o-grid">' +
      '<div class="o-col o-left" aria-label="Prossimi giorni">' + left + '</div>' +
      '<div class="o-col o-right" aria-label="Persone e il resto">' + right + '</div></div></div>';
  }

  function uf(x, dec) { return x == null ? '—' : L.fmtNum(x, dec == null ? 2 : dec); }
  function uniMin(x) { return String(x).replace('.', ','); }
  var UNI_ST = { todo: 'da dare', done: 'dato', registered: 'registrato' };
  function uniGradeText(e) { return e.grade == null ? '' : e.grade + (e.lode ? 'L' : ''); }

  function uniWith(given) {
    if (given.length !== 1) return 'con gli esami dati';
    return 'con ' + given[0].name.split(' (')[0].trim();
  }
  function uniDays(n) { return n == null ? '' : n === 0 ? 'oggi' : n === 1 ? 'domani' : n < 0 ? 'passato' : 'tra ' + n + ' g'; }

  function uniDue(o) { return o.days != null && o.days < 0 && !o.late ? 'in corso' : uniDays(o.days); }

  function uniBadVal(key, val) { return ui.uniBad && ui.uniBad.key === key ? ui.uniBad.value : val; }
  function uniBadAttr(key) { return ui.uniBad && ui.uniBad.key === key ? ' aria-invalid="true"' : ''; }
  function uniErrLine(where) {
    return ui.uniErr && (ui.uniErrAt || 'voti') === where ? '<p class="status-line err o-err" role="alert">' + esc(ui.uniErr) + '</p>' : '';
  }
  function renderUniversita() {
    var v = null;
    try { v = L.uniView(state, glanceCtx(), ui.today); } catch (e) { console.error('uniView', e); v = null; }
    ui.lastUni = v;
    if (!v) return tabHead('Università', 'studio', [], '—') + '<p class="empty">La scheda non è pronta.</p>';
    var a = v.avg, s = v.score, nx = v.next, given = v.given, xc = L.exchangeOn(state);
    var gCfu = 0;
    given.forEach(function (e) { if (e.cfu) gCfu += e.cfu; });

    var ug = ui.lastGlance && ui.lastGlance.date === ui.today ? ui.lastGlance : glanceNow();
    var head = tabHead('Università', 'studio', [
      { value: a.now ? uf(a.now.avg) : null, label: 'media ponderata', sub: a.given && given.length ? uniWith(given) + ' ' + uf(a.given.avg) : '',
        title: 'Media di carriera (lode 30) degli esami registrati' },
      { value: a.now ? uf(a.now.cfu, 0) : null, label: 'CFU registrati', sub: gCfu ? '+' + L.fmtNum(gCfu) + ' in registrazione' : '' },
      xc ? { value: s.now ? uf(s.now.score) : null, label: 'punteggio exchange', sub: s.projected && v.rem.exams ? 'previsto ' + uf(s.projected.score) : '',
        title: 'Punteggio = media' + (s.lode === 31 ? ' (30 e lode vale 31)' : '') + (s.k ? ' + ' + uniK(s.k) + ' × (CFU − ' + L.fmtNum(s.base) + ')' : '') } : null,
      { value: nx ? (nx.days === 0 ? 'oggi' : nx.days) : null, label: nx ? (nx.days === 1 ? 'giorno a ' : nx.days === 0 ? '' : 'giorni a ') + L.tidyTitle(nx.name, 22) : 'prossimo esame',
        sub: nx ? L.shortIT(nx.date) + (nx.time ? ' alle ' + nx.time : '') : '' }].filter(Boolean),
      L.verdictUni(v, ug && ug.study ? ug.study.gap : null));
    var left = uniExams(v) + uniExchange(v), right = uniGrades(v) + uniStudy() + uniDeadlines(v);
    return head + '<div class="glance oggi uni" id="uni-tab" data-key="uni-tab"><div class="o-grid">' +
      '<div class="o-col o-left" aria-label="Esami ed exchange">' + left + '</div>' +
      '<div class="o-col o-right" aria-label="Voti, studio e scadenze">' + right + '</div></div></div>';
  }

  function uniK(k) { return String(Math.round(k * 1e4) / 1e4).replace('.', ','); }

  // The two forms of the tab: an exam (new or existing) and the exchange. Drafts start with "ux.".
  function ufRow(label, inner) { return '<div class="v-gf"><span class="v-gf-l">' + label + '</span><span class="v-gf-i">' + inner + '</span></div>'; }
  function ufFoot(act, more) {
    return (ui.uniFormErr ? '<p class="pp-msg err" role="alert">' + esc(ui.uniFormErr) + '</p>' : '') +
      '<p class="v-gf-b"><button class="btn btn-sm" data-act="' + act + '" data-key="' + act + '">Salva</button>' +
      '<button class="btn btn-sm btn-ghost" data-act="uni-form-close" data-key="uni-form-close">Annulla</button>' + (more || '') + '</p>';
  }
  function uniFormExam() { return ui.uniForm === 'new' ? {} : ((ui.lastUni && ui.lastUni.exams) || []).filter(function (e) { return e.id === ui.uniForm; })[0] || null; }
  function uniExamForm() {
    var e = uniFormExam(), isNew = ui.uniForm === 'new';
    if (!e || ui.uniForm === 'exchange') return '';
    function inp(k, val, label, o) { return dIn('ux.' + k, 'uni-ex-text', val, label, o); }
    return '<div class="v-gform uni-form"><h4>' + (isNew ? 'Nuovo esame' : 'Modifica esame') + '</h4>' +
      ufRow('Nome', inp('name', e.name, 'Nome dell\'esame', { max: 80 })) +
      ufRow('Data', inp('date', e.date, 'Data dell\'esame', { type: 'date' }) + '<span>ore</span>' + inp('time', e.time, 'Ora dell\'esame', { type: 'time' })) +
      ufRow('CFU', inp('cfu', e.cfu == null ? '' : L.fmtNum(e.cfu), 'CFU dell\'esame', { mode: 'decimal', cls: 'n', max: 5 })) +
      ufRow('Tipo', inp('kind', e.kind, 'Tipo di prova', { max: 20, ph: 'scritto, orale, parziale' })) +
      ufRow('Nota', inp('note', e.note, 'Nota sull\'esame', { max: 200 })) +
      ufFoot('uni-ex-save', isNew ? '' : ui.uniDel
        ? '<button class="btn btn-sm btn-danger" data-act="uni-ex-del-ok" data-key="uni-ex-del-ok">Sì, elimina l\'esame</button>'
        : '<button class="btn btn-sm btn-ghost" data-act="uni-ex-del" data-key="uni-ex-del">Elimina</button>') + '</div>';
  }
  function uniFormOpen(what) {
    ui.uniForm = what; ui.uniFormErr = ''; ui.uniDel = false; draftDrop('ux.');
    render(); focusKey(what === 'exchange' ? 'd:ux.year' : 'd:ux.name');
  }
  function uniFormClose(key) {
    var was = ui.uniForm;
    ui.uniForm = null; ui.uniFormErr = ''; ui.uniDel = false; draftDrop('ux.');
    render(); focusKey(key || (was === 'exchange' ? 'uni-xc-edit' : was === 'new' ? 'uni-ex-new' : 'uni-ex-edit:' + was));
  }
  function uniFormFail(msg) { ui.uniFormErr = msg; render(); return false; }
  function uxVal(k, v) { return String(draftOf('ux.' + k, v == null ? '' : v)).trim(); }
  function uniExamSave() {
    var e = uniFormExam(), id = ui.uniForm;
    if (!e) return uniFormFail('Questo esame non c\'è più.');
    var ct = uxVal('cfu', e.cfu == null ? '' : L.fmtNum(e.cfu)), cfu = ct ? L.parseNum(ct) : null;
    var x = { name: uxVal('name', e.name), date: uxVal('date', e.date) || null, time: uxVal('time', e.time) || null, cfu: cfu, kind: uxVal('kind', e.kind), note: uxVal('note', e.note) };
    if (!x.name) return uniFormFail('Scrivi il nome dell\'esame.');
    if (ct && !(cfu >= 0.5 && cfu <= 30)) return uniFormFail('CFU non validi: un numero tra 0,5 e 30.');
    if (!(id === 'new' ? L.uniAddExam(state, x) : L.uniSetExam(state, id, x, e))) return uniFormFail('Data o ora non valida.');
    changed(null); uniFormClose('uni-ex-new');
  }
  function uniExamDelete() {
    if (!L.uniRemoveExam(state, ui.uniForm)) return uniFormFail('Questo esame sta solo nella nota del vault: si toglie lì.');
    changed(null); uniFormClose('uni-ex-new');
  }

  function uniExams(v) {
    var foot = ui.uniForm && ui.uniForm !== 'exchange' ? uniExamForm()
      : '<p class="v-foot"><button class="btn-link" data-act="uni-ex-new" data-key="uni-ex-new">Aggiungi un esame</button></p>';
    if (!v.exams.length) return oBlock('esami-uni', 'Esami', '<p class="o-empty">Nessun esame. Aggiungilo qui, oppure nella tabella «Semestre corrente» della nota ' + esc(L.noteName(VAULT_HUB)) + ' nel vault.</p>' + foot);
    var rows = v.exams.map(function (e) {
      var id = esc(e.id), nm = e.name + (e.code ? ' (' + e.code + ')' : '') + (e.kind ? ' · ' + e.kind : '');
      var info = [nm];
      if (e.vault) info.push('Data dal vault (' + e.vault.from + ')' + (e.vault.was ? ': nell\'app era ' + L.shortIT(e.vault.was) : ''));
      if (e.src === 'hub') info.push('Solo nella nota del vault: alla prima modifica entra nell\'app');
      if (e.note) info.push(e.note);
      var when = e.date ? L.shortIT(e.date) + (e.time ? ' ' + e.time : '') : '—';
      var pill = e.status === 'todo' && e.days != null ? oPill(uniDays(e.days), e.days <= 7 ? 'soon' : '') : '';
      var st = '<select data-act="uni-st" data-id="' + id + '" data-key="uni-st:' + id + '" aria-label="Stato di ' + esc(e.name) + '">' +
        ['todo', 'done', 'registered'].map(function (k) { return '<option value="' + k + '"' + (e.status === k ? ' selected' : '') + '>' + UNI_ST[k] + '</option>'; }).join('') + '</select>';
      return '<tr class="uni-ex st-' + e.status + '">' +
        '<td><span class="uni-name" title="' + esc(info.join('\n')) + '">' + esc(L.tidyTitle(e.name, 34)) + (e.vault ? ' <small class="uni-tag">vault</small>' : '') + '</span>' +
          (e.note ? '<small class="uni-note">' + esc(e.note) + '</small>' : '') + '</td>' +
        '<td class="uni-when">' + esc(when) + (pill ? '<br>' + pill : '') + '</td>' +
        '<td><input class="uni-in" type="text" inputmode="decimal" autocomplete="off" data-act="uni-cfu" data-id="' + id + '" data-key="uni-cfu:' + id + '" value="' +
          esc(uniBadVal('uni-cfu:' + e.id, e.cfu != null ? L.fmtNum(e.cfu) : '')) + '" aria-label="CFU di ' + esc(e.name) + '"' + uniBadAttr('uni-cfu:' + e.id) + '></td>' +
        '<td>' + st + '</td>' +

        '<td><input class="uni-in" type="text" autocomplete="off" data-act="uni-grade" data-id="' + id + '" data-key="uni-grade:' + id + '" value="' +
          esc(uniBadVal('uni-grade:' + e.id, e.status === 'todo' ? '' : uniGradeText(e))) + '" placeholder="' + (e.status === 'todo' && e.grade != null ? 'era ' + esc(uniGradeText(e)) : 'voto') +
          '" aria-label="Voto di ' + esc(e.name) + ' (18–30, 30L per la lode)"' + uniBadAttr('uni-grade:' + e.id) + ' title="18–30, 30L per la lode"></td>' +
        '<td class="uni-ed"><button class="btn btn-sm btn-ghost btn-icon" data-act="uni-ex-edit" data-id="' + id + '" data-key="uni-ex-edit:' + id + '" aria-label="Modifica ' + esc(e.name) + '" title="Modifica">' + ic('note') + '</button></td></tr>';
    }).join('');
    return oBlock('esami-uni', 'Esami', '<div class="tbl-wrap"><table class="tbl uni-tbl"><thead><tr><th>Esame</th><th>Data</th><th>CFU</th><th>Stato</th><th>Voto</th><th><span class="sr-only">Modifica</span></th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' + uniErrLine('esami') + foot, v.next ? '<span class="o-count">prossimo ' + esc(uniDays(v.next.days)) + '</span>' : '');
  }

  function uniGrades(v) {
    var c = v.career, a = v.avg, rows = [], part = v.partial;
    if (c.grades.length) {
      c.grades.forEach(function (g, i) {
        rows.push(oRow(oT(g.name || 'Esame ' + (i + 1), null, 'studio') + oAside(L.fmtNum(g.cfu) + ' CFU') + '<span class="o-n">' + esc(g.grade + (g.lode ? 'L' : '')) + '</span>' +
          '<button class="btn btn-sm btn-ghost btn-icon" data-act="uni-g-del" data-id="' + i + '" data-key="uni-g-del:' + i + '" aria-label="Togli il voto di ' + esc(g.name || 'esame ' + (i + 1)) + '" title="Togli">' + ic('x') + '</button>'));
      });
    }

    if (!c.grades.length || part) {
      rows.push(oRow('<span class="o-t" title="Totali di carriera: si possono sostituire con i voti singoli qui sotto">' + oIc('studio') + 'Carriera</span>' +
        '<label class="uni-lbl">esami <input class="uni-in" type="text" inputmode="numeric" data-act="uni-car" data-f="exams" data-key="uni-car:exams" value="' + esc(c.exams == null ? '' : String(c.exams)) + '" aria-label="Esami in carriera"></label>' +
        '<label class="uni-lbl">CFU <input class="uni-in" type="text" inputmode="decimal" data-act="uni-car" data-f="cfu" data-key="uni-car:cfu" value="' + esc(c.cfu == null ? '' : L.fmtNum(c.cfu)) + '" aria-label="CFU in carriera"></label>' +
        '<label class="uni-lbl">media <input class="uni-in" type="text" inputmode="decimal" data-act="uni-car" data-f="avg" data-key="uni-car:avg" value="' + esc(c.avg == null ? '' : L.fmtNum(c.avg)) + '" aria-label="Media ponderata di carriera"></label>', 'uni-car'));
    }
    v.given.forEach(function (e) {
      rows.push(oRow(oT(L.rowTitle(e.name), e.name + (e.note ? '\n' + e.note : ''), 'esami') + oAside((e.cfu != null ? L.fmtNum(e.cfu) + ' CFU · ' : '') + 'in registrazione') + '<span class="o-n">' + esc(e.grade == null ? '—' : e.grade === 30 && e.lode ? '30 e lode' : String(e.grade)) + '</span>'));
    });
    var two = L.exchangeOn(state) && v.score.lode === 31;
    function avgs(x, rank) {
      return '<span class="o-stat"' + (two ? ' title="30 e lode vale 30"' : '') + '><b>' + uf(x && x.avg) + '</b>' + (two ? 'di carriera' : 'ponderata') + '</span>' +
        (two ? '<span class="o-stat" title="Per il punteggio dell\'exchange: 30 e lode vale 31"><b>' + uf(rank && rank.avg) + '</b>per l\'exchange</span>' : '');
    }
    rows.push(oRow(oT('Media attuale', 'Esami registrati') + avgs(a.now, a.nowRank), 'o-stats'));
    if (v.given.length) rows.push(oRow(oT(uniWith(v.given).replace(/^c/, 'C') + (v.given.length === 1 ? ' registrato' : ' registrati')) + avgs(a.given, a.givenRank), 'o-stats'));
    var add = '<div class="o-ctl uni-add" role="group" aria-label="Aggiungi un voto singolo">' +
      '<input class="uni-in uni-in-name" type="text" id="uniGName" data-key="uni-g-name" placeholder="Esame" aria-label="Nome dell\'esame">' +
      '<input class="uni-in" type="text" inputmode="decimal" id="uniGCfu" data-key="uni-g-cfu" placeholder="CFU" aria-label="CFU">' +
      '<input class="uni-in" type="text" id="uniGGrade" data-key="uni-g-grade" placeholder="voto" aria-label="Voto (18–30, 30L)">' +
      '<button class="btn btn-sm" data-act="uni-g-add" data-key="uni-g-add">' + ic('plus') + '<span>Voto singolo</span></button>' +
      (part ? '<span class="hint" style="margin:0">voti singoli: ' + esc(L.fmtNum(part.cfu)) + '/' + esc(L.fmtNum(c.cfu)) + ' CFU, uso l\'aggregato finché non ci sono tutti</span>' :
        c.grades.length ? '' : '<span class="hint" style="margin:0">i voti singoli sostituiscono l\'aggregato (quando ci sono tutti)</span>') + '</div>' +
      uniErrLine('voti');
    return '<section class="o-sec" data-sec="voti"><h3 class="o-h">' + secIc('voti') + '<span>Voti e media</span></h3><ul class="o-list">' + rows.join('') + '</ul>' + add + '</section>';
  }

  function uniExchangeForm(v) {
    var x = v.exchange, s = v.score;
    function inp(k, val, label, o) { return dIn('ux.' + k, 'uni-xc-text', val, label, o); }
    return '<div class="v-gform uni-form">' +
      ufRow('Anno', inp('year', x.year, 'Anno accademico dell\'exchange', { max: 20, ph: 'anno accademico' })) +
      ufRow('Esami entro', inp('cutoff', x.cutoff, 'Data entro cui gli esami devono essere registrati', { type: 'date' })) +
      ufRow('Domande', inp('from', x.applyFrom, 'Inizio delle candidature', { type: 'date' }) + '<span>al</span>' + inp('to', x.applyTo, 'Fine delle candidature', { type: 'date' })) +
      ufRow('Punteggio', '<span>media +</span>' + inp('k', s.k ? uniK(s.k) : '', 'Punti per ogni CFU oltre la soglia', { mode: 'decimal', cls: 'n', max: 6, ph: '0' }) +
        '<span>× (CFU −</span>' + inp('base', s.base ? L.fmtNum(s.base) : '', 'Soglia di CFU', { mode: 'decimal', cls: 'n', max: 6, ph: '0' }) + '<span>)</span>') +
      ufRow('30 e lode', '<span>vale</span><select data-draft="ux.lode" data-key="d:ux.lode" aria-label="Quanto vale 30 e lode nel punteggio">' + ['30', '31'].map(function (n) {
        return '<option' + (n === String(draftOf('ux.lode', s.lode)) ? ' selected' : '') + '>' + n + '</option>';
      }).join('') + '</select>') +
      ufRow('Nota', inp('note', x.note, 'Nota sull\'exchange', { max: 400 })) +
      '<h4>Mete</h4>' + x.destinations.map(function (d) {
        return '<div class="v-gf"><span class="v-gf-i"><span class="uni-dn">' + esc(d.name) + '</span><span>da ' + esc(uniMin(d.min)) + '</span></span>' +
          '<button class="btn btn-sm btn-ghost btn-icon" data-act="uni-xc-del" data-id="' + esc(d.name) + '" data-key="uni-xc-del:' + esc(d.name) + '" aria-label="Togli ' + esc(d.name) + '" title="Togli">' + ic('x') + '</button></div>';
      }).join('') +
      '<div class="v-gf"><span class="v-gf-i">' + dIn('ux.dn', 'uni-xc-new', '', 'Nome della meta', { max: 60, ph: 'Università' }) +
        dIn('ux.dm', 'uni-xc-new', '', 'Punteggio minimo dell\'ultima graduatoria', { mode: 'decimal', cls: 'n', max: 5, ph: 'minimo' }) + '</span>' +
        '<button class="btn btn-sm" data-act="uni-xc-add" data-key="uni-xc-add">' + ic('plus') + 'Aggiungi</button></div>' +
      ufFoot('uni-xc-save') + '</div>';
  }
  function uniExchangeSave() {
    var v = ui.lastUni, x = v && v.exchange, s = v && v.score;
    if (!x) return false;
    var kt = uxVal('k', s.k ? uniK(s.k) : ''), bt = uxVal('base', s.base ? L.fmtNum(s.base) : ''), k = kt ? L.parseNum(kt) : 0, b = bt ? L.parseNum(bt) : 0;
    if (k == null || k < 0 || k > 1 || b == null || b < 0 || b > 400) return uniFormFail('Punteggio: i punti per CFU vanno da 0 a 1, la soglia da 0 a 400 CFU.');
    var ok = L.uniSetExchange(state, { year: uxVal('year', x.year), cutoff: uxVal('cutoff', x.cutoff) || null, applyFrom: uxVal('from', x.applyFrom) || null,
      applyTo: uxVal('to', x.applyTo) || null, note: uxVal('note', x.note), k: k, base: b, lode: +uxVal('lode', s.lode) });
    if (!ok) return uniFormFail('Date non valide: la fine delle candidature viene dopo l\'inizio.');
    changed(null); uniFormClose();
  }
  function uniExchangeAdd() {
    var name = uxVal('dn', ''), min = L.parseNum(uxVal('dm', ''));
    if (!name || min == null || !L.uniSetExchange(state, { add: { name: name, min: min } })) return uniFormFail('Per una meta servono nome e punteggio minimo.');
    ui.uniFormErr = ''; draftDrop('ux.dn'); draftDrop('ux.dm');
    changed(null); focusKey('d:ux.dn');
  }

  function uniExchange(v) {
    var s = v.score, x = v.exchange, r = v.rem, rows = [];
    if (ui.uniForm === 'exchange') return oBlock('exchange', 'Exchange', uniExchangeForm(v));
    if (!L.exchangeOn(state)) return oBlock('exchange', 'Exchange', '<p class="o-empty">Con la data entro cui gli esami contano e le mete, qui compaiono punteggio, margini e voti che servono.</p>' +
      '<p class="v-foot"><button class="btn-link" data-act="uni-xc-edit" data-key="uni-xc-edit">Imposta l\'exchange</button></p>');
    rows.push(oRow(oT('Punteggio oggi', 'Esami registrati') + '<span class="o-stat"><b>' + uf(s.now && s.now.score) + '</b>' + (s.now ? esc(L.fmtNum(s.now.cfu)) + ' CFU' : '') + '</span>' +
      (v.given.length ? '<span class="o-stat" title="Con gli esami dati e non ancora registrati"><b>' + uf(s.given && s.given.score) + '</b>con quelli dati</span>' : ''), 'o-stats'));
    if (r.exams) rows.push(oRow(oT('Punteggio previsto', 'Con tutti gli esami in programma registrati in tempo e un voto uguale alla media attuale (' + uf(s.projected && s.projected.assume) + ')') +
      '<span class="o-stat"><b>' + uf(s.projected && s.projected.score) + '</b>' + (s.projected ? esc(L.fmtNum(s.projected.cfu)) + ' CFU' : '') + '</span>' +
      '<span class="o-stat">alla media ' + uf(s.projected && s.projected.assume) + '</span>', 'o-stats'));
    if (x.cutoff) rows.push(oRow(oT('Esami entro il ' + L.shortIT(x.cutoff) + '/' + x.cutoff.slice(0, 4), 'Contano solo gli esami registrati entro questa data', 'calendario') +
      oPill(uniDays(x.cutoffDays), x.cutoffDays != null && x.cutoffDays <= 14 ? 'soon' : '') +
      (x.applyFrom ? oAside('candidature ' + esc(L.shortIT(x.applyFrom)) + (x.applyTo ? '–' + esc(L.shortIT(x.applyTo)) : '')) : '')));

    function needText(n) {
      if (n && n.need != null) return n.easy ? 'basta passare' : !n.possible ? 'non basta' + (s.lode === 31 ? ' il 30L' : ' il 30') : uf(n.need);
      return n && n.reached ? 'già dentro' : n ? 'non basta' : '—';
    }
    var dest = x.destinations.map(function (d) {
      var n = d.need, need = needText(n);
      var cls = d.margin == null ? '' : d.margin >= 0 ? 'uni-pos' : 'uni-neg';
      return '<tr' + (d.rank == null ? ' class="uni-other"' : '') + '><td>' + (d.rank != null ? '<span class="uni-rank">' + d.rank + '</span>' : '') + esc(d.name) + '</td><td>' + esc(uniMin(d.min)) + '</td>' +
        '<td class="' + cls + '" title="Punteggio previsto meno il minimo' + (d.marginNow != null ? '; oggi ' + uf(d.marginNow) : '') + '">' + (d.margin == null ? '—' : (d.margin >= 0 ? '+' : '−') + uf(Math.abs(d.margin))) + '</td>' +
        '<td' + (n && n.need != null && !n.easy ? ' title="Media sugli esami rimasti (' + esc(L.fmtNum(n.cfu)) + ' CFU)"' : '') + '>' + esc(need) + '</td></tr>';
    }).join('');
    var cutText = x.cutoff ? esc(+x.cutoff.slice(8) + '/' + +x.cutoff.slice(5, 7)) : 'termine';
    var notes = '<p class="uni-hint">' + ic('alert') + '<span>' + (s.k ? 'Ogni esame non registrato entro il ' + cutText + ' costa ' + uniK(s.k) + ' a CFU.' : 'Contano solo gli esami registrati entro il ' + cutText + '.') +
      (r.noCfu.length ? ' ' + r.noCfu.length + (r.noCfu.length === 1 ? ' esame senza CFU non conta.' : ' esami senza CFU non contano.') : '') + '</span></p>' +
      (x.note ? '<p class="uni-hint uni-muted">' + esc(x.note) + '</p>' : '');

    var tg = x.targets, aims = '';
    if (tg && tg.exams && tg.list.length) {
      var gRow = function (label, k, title) {
        return '<tr title="' + esc(title) + '"><td>' + esc(label) + '</td>' + tg.list.map(function (t) { return '<td><b>' + esc(L.uniGradeText(t[k])) + '</b></td>'; }).join('') + '</tr>';
      };
      aims = '<h4 class="uni-aim-h">Voti che servono</h4><div class="tbl-wrap"><table class="tbl uni-tbl uni-aim"><thead><tr><th>' + (tg.exams === 1 ? 'Nell\'esame che resta' : 'In ognuno dei ' + tg.exams + ' esami') + '</th>' +
        tg.list.map(function (t) { return '<th>' + esc(t.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        gRow('Minimo', 'grade', 'Con i minimi scritti per le mete') +
        (tg.skip ? gRow('Minimo se ' + tg.skip + ' non entra', 'gradeSkip', 'Negli altri esami, se questo non è registrato in tempo') : '') + '</tbody></table></div>';
    }
    var tbl = dest ? '<div class="tbl-wrap"><table class="tbl uni-tbl uni-dest"><thead><tr><th>Meta</th><th>Minimo</th><th>Margine</th>' +
      '<th title="Media che serve negli esami ancora da dare in tempo">Media che serve</th></tr></thead><tbody>' + dest + '</tbody></table></div>' : '';

    return oBlock('exchange', 'Exchange' + (x.year ? ' ' + x.year : ''), '<div class="uni-xc"><div>' + aims + '<ul class="o-list">' + rows.join('') + '</ul>' + notes +
      '<p class="v-foot"><button class="btn-link" data-act="uni-xc-edit" data-key="uni-xc-edit">Modifica</button></p></div>' + (tbl ? '<div>' + tbl + '</div>' : '') + '</div>');
  }

  function uniStudy() {
    var g = ui.lastGlance && ui.lastGlance.date === ui.today ? ui.lastGlance : glanceNow();
    var gp = g && g.study && g.study.gap, rows = [];
    if (gp) gp.subjects.forEach(function (x) {
      var p = x.planned ? x.done / x.planned : x.done ? 1 : 0;
      rows.push(oRow(oT(L.tidyTitle(x.name, 22), x.name, L.titleIcon(x.name, 'studio') || 'studio') +
        oBar('uni-studio:' + L.normKey(x.name), p, x.name + ': ' + L.fmtNum(x.done, 1) + ' h su ' + L.fmtNum(x.planned, 1) + ' h') +
        oNum(L.fmtNum(x.done, 1) + ' h', x.planned ? L.fmtNum(x.planned, 1) : '', ' h') +
        (x.gap ? '<span class="o-gap" title="Scarto sulla settimana">' + signedH(x.gap) + '</span>' : '<span class="o-gap"></span>'), 'o-barrow' + (x.planned && x.done >= x.planned ? ' o-ok' : '')));
    });
    var ctl = '<div class="o-ctl"><button class="btn btn-sm" data-act="focus-open" data-key="uni-focus">' + ic('play') + '<span>Focus</span></button>' +
      (gp && gp.text ? '<span class="hint" style="margin:0">' + esc(gp.text) + '</span>' : '') + '</div>';
    return '<section class="o-sec" data-sec="studio-sett"><h3 class="o-h">' + secIc('studio-sett') + '<span>Studio della settimana</span>' +
      (gp ? '<span class="o-count" title="Ore fatte su previste da lunedì">' + esc(L.fmtNum(gp.done, 1) + ' / ' + L.fmtNum(gp.planned, 1) + ' h') + '</span>' : '') + '</h3>' +
      (rows.length ? '<ul class="o-list">' + gRows('studio-sett', rows) + '</ul>' : '<p class="o-empty">Niente studio segnato questa settimana.</p>') + ctl + '</section>';
  }

  function uniDeadlines(v) {
    var rows = v.deadlines.map(function (o) {
      return oRow((vaultLive() ? vTick(o) : '<span class="o-vault" title="Si spunta nel vault">vault</span>') + oT(L.rowTitle(o.text), o.text) +
        oPill(o.late ? 'passata' : L.shortIT(o.date) + (o.to ? '–' + L.shortIT(o.to) : '') + (o.time ? ' ' + o.time : ''), o.late ? 'late' : o.days != null && o.days <= 7 ? 'soon' : 'tag', uniDue(o)), o.late ? 'late' : '');
    });
    return oSec('scadenze-uni', 'Scadenze', rows, { empty: noVault() ? NO_VAULT : v.vault.deadlines ? 'Nessuna scadenza dell\'università nella nota ' + L.NOTE_DL + '.' : 'Nota ' + L.NOTE_DL + ' non letta.' });
  }

  function uniExamChange(t, f) {
    var id = t.getAttribute('data-id'), val = t.value, patch = {};
    ui.uniErrAt = 'esami';
    ui.uniBad = f === 'status' ? null : { key: 'uni-' + (f === 'cfu' ? 'cfu' : 'grade') + ':' + id, value: val };
    var seed = ((ui.lastUni && ui.lastUni.exams) || []).filter(function (e) { return e.id === id; })[0] || null;
    if (f === 'cfu') { var c = val.trim() === '' ? null : L.parseNum(val); if (c === null && val.trim() !== '') return uniFail('CFU non validi: un numero tra 0,5 e 30.'); patch.cfu = c; }
    else if (f === 'status') patch.status = val;
    else {
      var g = L.uniParseGrade(val);
      if (g === undefined) return uniFail('Voto non valido: da 18 a 30, «30L» per la lode.');
      patch.grade = g;
    }
    if (!L.uniSetExam(state, id, patch, seed)) return uniFail(f === 'cfu' ? 'CFU non validi: un numero tra 0,5 e 30.' : 'Modifica non valida.');
    ui.uniErr = ''; ui.uniBad = null; changed(null);
  }
  function uniCareerChange(t) {
    var f = t.getAttribute('data-f'), n = L.parseNum(t.value), patch = {};
    ui.uniErrAt = 'voti'; ui.uniBad = null;
    if (n == null) return uniFail('Scrivi un numero.');
    patch[f] = n;
    if (!L.uniSetCareer(state, patch)) return uniFail(f === 'avg' ? 'Media non valida: tra 18 e 31.' : f === 'exams' ? 'Esami: un numero intero.' : 'CFU non validi.');
    ui.uniErr = ''; changed(null);
  }
  function uniGradeAdd() {
    ui.uniErrAt = 'voti'; ui.uniBad = null;
    var name = ($('uniGName') || {}).value || '', cfu = L.parseNum(($('uniGCfu') || {}).value || ''), g = L.uniParseGrade(($('uniGGrade') || {}).value || '');
    if (!g || cfu == null || !L.uniSetCareer(state, { add: { name: name, cfu: cfu, grade: g.grade, lode: g.lode } })) {
      return uniFail('Per un voto singolo servono CFU (0,5–30) e voto (18–30 o 30L).');
    }
    ui.uniErr = ''; changed(null); focusKey('uni-g-name');
  }
  function uniFail(msg) { ui.uniErr = msg; render(); return false; }

  function projWhen(x) {
    if (x.late) return 'passata';
    return L.shortIT(x.date) + (x.to && x.to !== x.date ? '–' + L.shortIT(x.to) : '') + (x.time ? ' ' + x.time : '');
  }

  // Name of the vault note an open item comes from.
  function projNote(src) { return (src === 'hub' ? VAULT_PROJ : VAULT_TRIP).replace(/^.*\//, '').replace(/\.md$/, ''); }
  function projTodoTick(o) {
    var k = esc(o.key), note = projNote(o.src);
    return '<button class="g-tick" data-act="proj-tick" data-id="' + k + '" data-key="proj-tick:' + k + '" aria-pressed="false" aria-label="Fatto: ' + esc(o.text) +
      ' (si spunta in ' + esc(note) + ' nel vault)" title="Spunta in ' + esc(note) + ' nel vault"></button>';
  }
  function projTick(key) {
    var it = ((ui.lastProj && ui.lastProj.todos) || []).filter(function (o) { return o.key === String(key); })[0];
    if (!it || !vaultLive()) return;
    var path = it.src === 'hub' ? VAULT_PROJ : VAULT_TRIP, name = projNote(it.src);
    host.vaultRead(path).then(function (r) {
      if (!r || !r.exists || typeof r.text !== 'string') throw new Error(name + ' non trovata nel vault');
      var t = L.tickVaultTodo(r.text, it);
      if (t == null) throw new Error('riga non trovata in ' + name + ' (forse è già spuntata o è cambiata)');
      return host.vaultWrite(path, t);
    }).then(function () {
      toast({ icon: ic('check'), title: 'Fatto: ' + L.tidyTitle(it.text), body: 'Spuntata in ' + esc(name) });
      readVaultCtx(true);
    }).catch(function (e) {
      toast({ icon: ic('alert'), title: 'Non spuntata nel vault', body: esc(errText(e)) });
      readVaultCtx(true);
    });
  }
  function renderProgetto() {
    var v = null;
    try { v = L.projView(glanceCtx(), ui.today); } catch (e) { console.error('projView', e); v = null; }
    ui.lastProj = v;
    if (!v) return tabHead(PROJ_NAME, 'ink', [], '—') + '<p class="empty">La scheda non è pronta.</p>';
    var nx = v.next;
    var head = tabHead(PROJ_NAME, 'ink', [
      { value: nx ? (nx.days === 0 ? 'oggi' : nx.days) : null, label: nx ? (nx.days === 0 ? L.tidyTitle(nx.title, 26) : (nx.days === 1 ? 'giorno a ' : 'giorni a ') + L.tidyTitle(nx.title, 22)) : 'prossimo evento o scadenza',
        sub: nx ? L.shortIT(nx.date) + (nx.time ? ' alle ' + nx.time : '') : '', title: nx ? nx.title : '' },
      { value: v.open, label: v.open === 1 ? 'cosa aperta' : 'cose aperte', sub: v.late ? v.late + ' in ritardo' : '', title: v.open == null ? 'Note del vault non lette' : 'Cose da fare nelle note del progetto e scadenze in ' + L.NOTE_DL },
      { value: v.events30, label: v.events30 === 1 ? 'evento nei prossimi 30 giorni' : 'eventi nei prossimi 30 giorni', title: v.events30 == null ? 'Calendario non letto' : '' }],
      L.verdictProj(v));
    if (!v.vault.hub && !v.vault.trip && !v.vault.deadlines && v.events == null) {
      return head + '<p class="empty">' + (vaultLive() ? 'Nota del progetto non trovata nel vault (' + esc(VAULT_PROJ) + ').' : 'Le note del progetto si leggono dal vault nell\'app Mac.') + '</p>';
    }
    var left = projTodos(v) + projDeadlines(v) + projEvents(v), right = projStatus(v) + projLogSec(v) + projLinksSec(v);
    return head + '<div class="glance oggi proj" id="proj-tab" data-key="proj-tab"><div class="o-grid">' +
      '<div class="o-col o-left" aria-label="Da fare e in arrivo">' + left + '</div>' +
      '<div class="o-col o-right" aria-label="Stato del progetto">' + right + '</div></div></div>';
  }

  function projTodos(v) {
    var live = vaultLive(), rows = v.todos.map(function (o) {
      var src = projNote(o.src);
      return oRow((live ? projTodoTick(o) : '<span class="o-vault" title="Si spunta nel vault">vault</span>') + oT(L.rowTitle(o.text), o.text + '\n(' + src + ')') +
        (o.date ? oPill(o.late ? 'passata' : uniDue(o), o.late ? 'late' : o.days <= 7 ? 'soon' : 'tag', projWhen(o)) : oAside(esc(src))), o.late ? 'late' : '');
    });
    return oSec('proj-todo', 'Da fare', rows, { empty: v.vault.trip || v.vault.hub ? 'Niente di aperto nelle note del progetto.' : noVault() ? NO_VAULT : 'Note del progetto non lette.',
      head: rows.length ? '<span class="o-count">' + rows.length + '</span>' : '' });
  }

  function projDeadlines(v) {
    var live = vaultLive(), rows = v.deadlines.map(function (o) {
      return oRow((live ? vTick(o) : '<span class="o-vault" title="Si spunta nel vault">vault</span>') + oT(L.rowTitle(o.text), o.text) +
        oPill(o.late ? 'passata' : projWhen(o), o.late ? 'late' : o.days != null && o.days <= 7 ? 'soon' : 'tag', uniDue(o)), o.late ? 'late' : '');
    });
    return oSec('proj-scadenze', 'Scadenze', rows, { empty: noVault() ? NO_VAULT : v.vault.deadlines ? 'Nessuna scadenza del progetto nella nota ' + L.NOTE_DL + '.' : 'Nota ' + L.NOTE_DL + ' non letta.' });
  }

  function projEvents(v) {
    var rows = (v.events || []).map(function (e) {
      var when = L.shortIT(e.date) + (e.endDate !== e.date ? '–' + L.shortIT(e.endDate) : '');
      return oRow(oTime(e.time || '') + oTi(e.title, e.kind, e.title + (e.location ? '\n' + e.location : '')) +
        oPill(e.now ? 'in corso' : uniDays(e.days), e.now || e.days <= 7 ? 'soon' : 'tag', when) + oAside(esc(when)));
    });
    return oSec('proj-eventi', 'Prossimi 30 giorni', rows, { empty: v.events == null ? 'Calendario non letto.' : 'Nessun evento del progetto nei prossimi 30 giorni.' });
  }

  function projStatus(v) {
    var rows = [], t = v.trip;
    if (t && t.date) {
      var when = L.shortIT(t.date) + (t.to ? '–' + L.shortIT(t.to) : '');
      rows.push(oRow(oT(L.rowTitle(t.title), t.title, 'vacanza') + oPill(t.now ? 'in corso' : t.past ? 'passato' : uniDays(t.days), !t.past && t.days != null && t.days <= 7 ? 'soon' : 'tag', when) + oAside(esc(when))));
    }

    if (t && t.folder) {
      rows.push(oRow('<span class="o-t" title="' + esc(t.folder) + '">' + oIc('folder') + esc(t.folder.replace(/^.*\//, '')) + '</span>' +
        '<button class="btn btn-sm" data-act="proj-folder" data-key="proj-folder"' + (host.isNative ? '' : ' disabled title="Solo nell\'app Mac"') + '>' + ic('folder') + 'Apri cartella</button>'));
    }
    v.stato.forEach(function (s) { rows.push(oRow(oT(s, s))); });
    return oSec('proj-stato', 'Stato', rows, { empty: v.vault.hub ? 'Nessuna riga in «Stato attuale».' : noVault() ? NO_VAULT : 'Nota del progetto non letta.' });
  }

  function projLogSec(v) {
    var rows = v.log.map(function (x) {
      return oRow((x.date ? '<span class="o-time o-date">' + esc(L.shortIT(x.date)) + '</span>' : '<span class="o-time"></span>') + oT(x.text, x.text));
    });
    return oSec('proj-log', 'Ultime novità', rows, { empty: v.vault.hub ? 'Log vuoto.' : '',
      head: v.logTotal > v.log.length ? '<span class="o-count" title="Voci nel Log della nota">' + v.logTotal + ' voci</span>' : '' });
  }

  function projLinksSec(v) {
    var ext = host.isNative ? '' : ' target="_blank"';
    var rows = v.links.map(function (l) {
      return oRow('<span class="o-t" title="' + esc(l.label + (l.note ? '\n' + l.note : '') + '\n' + l.url) + '">' + oIc('link') +
        '<a class="o-link" href="' + esc(l.url) + '"' + ext + ' rel="noopener noreferrer">' + esc(l.label) + '</a></span>' + oAside(esc(l.host)));
    });
    return oSec('proj-link', 'Link utili', rows, { empty: v.vault.hub ? 'Nessun link in «Link utili».' : '' });
  }
  function renderOggi() {
    var sd = startDate();
    if (sd && ui.date < sd && ui.today >= sd) ui.date = sd;
    if (sd && ui.date < sd) return renderPreStart(ui.date, sd);
    var d = ui.date, t = ui.today, isToday = d === t;
    var ago = L.diffDays(d, t);
    var vac = L.vacationOn(state, d), dr = G.dayResult(game, d), dx = G.dayXp(game, d);
    var sub = isToday ? 'Oggi' : ago === 1 ? 'Ieri' : ago + ' giorni fa';

    var html = '<div class="day-head"><div class="day-nav">' +
      '<button class="btn btn-icon" data-act="prev" data-key="prev" aria-label="Giorno precedente" title="' + (canGoBack(d) ? 'Giorno precedente (←)' : 'Il tracking parte da qui') + '"' + (canGoBack(d) ? '' : ' disabled') + '>' + ic('chevL') + '</button>' +
      '<div class="day-title on-sky"><h2>' + esc(L.titleIT(d)) + '</h2></div>' +
      '<button class="btn btn-icon" data-act="next" data-key="next" aria-label="Giorno successivo" title="Giorno successivo (→)"' + (isToday ? ' disabled' : '') + '>' + ic('chevR') + '</button></div>' +
      '<div class="day-sub"><p class="on-sky">' + sub + (vac ? ' · <span class="vac-txt">' + ic('palm') + ' ' + esc((vac.type === 'esame' ? 'Esame: ' : '') + vac.name) + '</span>' : '') + '</p>' +
      (isToday ? '' : '<button class="btn btn-sm" data-act="today" data-key="today">Torna a oggi</button>') +

      '<div class="day-kpis">' +
      '<div class="kpi-mini"><div class="kpi-num ' + (dx > 0 ? 'gain' : dx < 0 ? 'loss' : '') + '">' + (dx == null ? '–' : signed(dx)) + '</div><div class="kpi-lbl">XP ' + (isToday ? 'di oggi' : 'del giorno') + '</div></div>' +
      '</div></div></div>';

    var vacBox = '';
    if (vac && vac.type === 'esame') vacBox = '<div class="vac-banner">' + ic('palm') + '<div><b>Esame: ' + esc(vac.name) + '</b> (' + L.shortIT(vac.from) + (vac.to !== vac.from ? ' – ' + L.shortIT(vac.to) : '') + ')<br><span>Esame: giorno neutro. Niente richiesto, niente penalità, la serie resta e le notifiche tacciono.</span></div></div>';
    else if (vac) vacBox = '<div class="vac-banner">' + ic('palm') + '<div><b>In vacanza: ' + esc(vac.name) + '</b> (' + L.shortIT(vac.from) + ' – ' + L.shortIT(vac.to) + ')<br><span>Le abitudini senza «vale anche in vacanza» non sono richieste: niente penalità e la serie resta. Restano segnabili: se le fai, +' + L.VAC_BONUS_XP + ' XP extra ciascuna (le kcal si segnano ma non danno XP).</span></div></div>';
    var nmt = {};
    try { L.neverMissTwice(state, d, t).forEach(function (x) { if (!x.done) nmt[x.habit.id] = x; }); } catch (e) {  }
    var req = L.requiredHabits(state, d);

    if (vac) req = state.habits.filter(function (h) { return req.indexOf(h) >= 0 || L.vacationOptional(state, h, d); });

    var tonight = isToday ? req.filter(function (h) { return h.logNextMorning === true; }) : [];
    if (tonight.length) req = req.filter(function (h) { return tonight.indexOf(h) < 0; });
    var groups = L.AREA_IDS.concat([null]), hasDaynote = req.some(function (h) { return h.type === 'daynote'; });
    if (isToday) return html + oggiTodayPage(d, t, dr, req, nmt, tonight, vacBox);
    html += vacBox + dashCard(d, t) + xpBreakdown(dr) + giornataCard(d);
    groups.forEach(function (a) {
      var hs = req.filter(function (h) { return (h.area || null) === a; });
      if (!hs.length) return;
      var done = 0, tot = 0;
      hs.forEach(function (h) {
        if (!L.isScored(h)) return;
        var st = L.status(state, h, d, t);
        if (st === 'skipped' || st === 'vacation' || st === 'notRequired') return;
        tot++; if (st === 'done') done++;
      });
      var ar = a && game.areas && game.areas[a];
      html += '<section class="area-group" data-area="' + (a || 'none') + '"><header class="area-head">' +
        '<span class="hicon area-ic" data-area="' + (a || 'none') + '">' + (a ? I.area(a) : I.game('xp')) + '</span>' +
        '<h3>' + esc(a ? areaName(a) : 'Altro') + '</h3>' +
        (ar ? '<span class="area-lv">' + L.roman(ar.level) + '<i style="width:' + pctW(ar.progress) + '"></i></span>' : '') +
        (tot ? '<span class="area-count' + (done === tot ? ' all' : '') + '">' + done + '/' + tot + '</span>' : '') +
        '</header><ul class="habits">' + hs.map(function (h) { return habitRow(h, d, dr, nmt[h.id]); }).join('') + '</ul></section>';
    });
    if (!req.length && !tonight.length) html += '<p class="empty">Nessuna abitudine richiesta in questo giorno.</p>';
    if (tonight.length) html += staseraLine(tonight, d);
    if (!hasDaynote) html += dayNoteCard(d);

    var sched = L.scheduledHabits(state, d).filter(function (h) { return req.indexOf(h) < 0 && tonight.indexOf(h) < 0; });
    if (sched.length) html += '<p class="notreq">' + ic('palm') + '<span>In vacanza non richieste: ' + sched.map(function (h) { return esc(h.name); }).join(', ') + '</span></p>';
    var rest = state.habits.filter(function (h) {
      return !L.isRequired(h, d) && !L.habitPaused(h, d) && req.indexOf(h) < 0 && tonight.indexOf(h) < 0 && (!h.archived || d < h.archived) && (!h.start || d >= h.start) && (!h.end || d <= h.end);
    });
    if (rest.length) html += '<p class="notreq">Non richieste ' + (isToday ? 'oggi' : 'in questo giorno') + ': ' +
      rest.map(function (h) { return esc(h.name); }).join(', ') + '</p>';
    return html;
  }

  function fmtH(x) { return typeof x === 'string' ? x.replace(/^0(\d):/, '$1:') : ''; }

  function nightStats(n, y) {
    if (!n) return '';
    var cells = [];
    if (n.bed) cells.push(['A letto', fmtH(n.bed)]);
    if (n.wake) cells.push(['Sveglia', fmtH(n.wake)]);
    if (typeof n.hours === 'number') cells.push(['Ore', L.fmtNum(n.hours, 1) + ' h']);
    if (typeof n.score === 'number') cells.push(['Punteggio', '<span class="' + (n.score >= 80 ? 'gain' : 'loss') + '">' + n.score + '</span>']);
    if (L.isYmd(y)) {
      var sl = null, hv = null;
      try { sl = L.garminSleep(state, y); hv = L.garminHealth(state, L.isYmd(n.wakeDate) ? n.wakeDate : L.addDays(y, 1)); } catch (e) { sl = hv = null; }
      if (sl && typeof sl.deepMin === 'number') cells.push(['Profondo', esc(L.durText(sl.deepMin))]);
      if (sl && typeof sl.remMin === 'number') cells.push(['REM', esc(L.durText(sl.remMin))]);
      if (hv && typeof hv.hrv === 'number') {
        var w = L.hrvWord(hv);
        cells.push(['HRV', Math.round(hv.hrv) + ' ms' + (w && w !== 'nella norma' ? ' <small class="muted">' + esc(w) + '</small>' : '')]);
      }
    }
    if (!cells.length) return '';
    return '<div class="night">' + cells.map(function (c) { return '<div class="night-c"><span>' + c[0] + '</span><b>' + c[1] + '</b></div>'; }).join('') + '</div>';
  }
  function autoBadge(eff) {
    if (!eff || !eff.badge) return '';
    var src = eff.badge.source === 'strava' ? 'strava' : eff.badge.source === 'diario' ? 'diario' : eff.badge.source === 'palestra' ? 'palestra' : 'garmin';
    var tip = src === 'diario' ? 'Totale del diario di Nutrizione (si apre con un clic)' : src === 'palestra' ? 'Seduta segnata sul telefono' : 'Valore automatico da ' + (eff.badge.label || src);
    var txt = esc(eff.badge.text || eff.badge.label || '');

    if (src === 'diario') return '<button class="tag auto diario" data-act="n-open" data-date="' + esc(eff.detail && eff.detail.date || '') + '" title="' + esc(tip) + '">' + txt + '</button>';
    return '<span class="tag auto ' + src + '" title="' + esc(tip) + '">' + txt + '</span>';
  }
  function autoSrcName(h) { return h.auto === 'stravaGym' || h.auto === 'stravaRun' ? 'Strava' : L.DIARY_AUTO && L.DIARY_AUTO[h.auto] ? 'Diario' : 'Garmin'; }

  function autoHint(h, d, eff) {
    if (!eff || eff.source !== 'manual' || eff.autoValue === undefined) return '';
    var src = eff.autoSource === 'palestra' ? 'Palestra' : autoSrcName(h);
    var txt = typeof eff.autoValue === 'boolean' ? (eff.autoValue ? 'fatta' : 'non fatta') : src === 'Diario' ? L.valueText(h, eff.autoValue) : L.fmtNum(eff.autoValue);
    return '<span class="auto-hint">' + src + ': ' + esc(txt) + ' <button class="btn-x" data-act="use-auto"' + attr(h, d) + ' data-key="use-auto:' + esc(h.id) + ':' + d + '" title="Usa il valore di ' + src + '" aria-label="Usa il valore di ' + src + '">×</button></span>';
  }
  function ieriSeraBox(t) {
    var ev;
    try { ev = L.eveningReview(state, t); } catch (e) { return ''; }
    if (!ev || !ev.habits || !ev.habits.length || beforeStart(ev.date)) return '';
    var y = ev.date, open = ev.pending || ui.ieriOpen;
    var parts = ev.habits.map(function (x) {
      var h = x.habit, eff = x.eff || effOf(h, y), v = eff.value;
      var sym = x.status === 'done' ? '✓' : x.status === 'missed' ? '✗' : x.status === 'pending' ? '…' : '–';
      var val = h.type === 'number' ? (typeof v === 'number' ? ': ' + L.fmtNum(v, h.decimals) : ': in attesa') : '';
      return '<span class="ieri-sum st-' + esc(x.status) + '">' + sym + ' ' + esc(h.name) + val + (eff.source === 'garmin' ? ' · Garmin' : '') + '</span>';
    });
    var head = '<header class="ieri-head"><span class="hicon area-ic" data-area="disciplina">' + ic('moon') + '</span>' +
      '<div class="ieri-title"><h3>Ieri sera</h3><span>' + esc(L.titleIT(y)) + (ev.pending ? ' · da segnare' : ' · segnata') + '</span></div>' +
      (ev.pending ? '<span class="chip pend">in attesa</span>' : '<button class="btn btn-sm btn-ghost" data-act="ieri-open" data-key="ieri-open" aria-expanded="' + !!ui.ieriOpen + '">' + (ui.ieriOpen ? 'Chiudi' : 'Modifica') + '</button>') + '</header>';
    if (!open) {
      return '<section class="card ieri collapsed" data-key="ieri">' + head + '<div class="ieri-line">' + parts.join('<span class="sep">·</span>') + '</div></section>';
    }
    var rows = ev.habits.map(function (x) { return ieriRow(x, y); }).join('');
    var night = ev.night ? nightStats(ev.night, y) : '';
    var foot = night ? '<div class="ieri-night"><span class="ieri-src">' + ic('moon') + ' Garmin</span>' + night + '</div>'
      : (L.findHabit(state, 'sonno') && ev.habits.some(function (x) { return x.habit.auto === 'garminSleep'; })
        ? '<p class="hint">Nessun dato Garmin per questa notte (ancora). Il punteggio si può scrivere a mano.</p>' : '');
    return '<section class="card ieri' + (ev.pending ? ' pending' : '') + '" data-key="ieri">' + head + '<ul class="ieri-rows">' + rows + '</ul>' + foot + '</section>';
  }
  function ieriRow(x, y) {
    var h = x.habit, st = x.status, eff = x.eff || effOf(h, y);
    var ctl = '', meta = [];
    if (st === 'pending') meta.push('<span class="pend-txt">in attesa</span>');
    if (h.type === 'check') {
      var m = L.value(state, y, h.id);
      ctl = '<div class="yesno" role="group" aria-label="' + esc(h.name) + '">' +
        '<button class="yn yes" data-act="ieri-yes"' + attr(h, y) + ' data-key="ieri-yes:' + esc(h.id) + '" aria-pressed="' + (st === 'done') + '">' + I.ui('check', { sw: 3 }) + '<span>Sì</span></button>' +
        '<button class="yn no" data-act="ieri-no"' + attr(h, y) + ' data-key="ieri-no:' + esc(h.id) + '" aria-pressed="' + (m === false || st === 'missed') + '">' + ic('x') + '<span>No</span></button></div>';
    } else if (h.type === 'number') {
      var man = eff.manual, av = eff.autoValue;
      ctl = '<div class="numbox' + (st === 'done' ? ' done' : '') + '">' +
        '<button class="btn btn-icon" data-act="dec"' + attr(h, y) + ' data-key="ieri-dec:' + esc(h.id) + '" aria-label="Meno ' + esc(h.name) + '">−</button>' +
        '<input type="text" inputmode="numeric" autocomplete="off" data-act="num"' + attr(h, y) + ' data-key="ieri-num:' + esc(h.id) + '" value="' +
        (typeof man === 'number' ? numFieldText(h, man) : '') + '" placeholder="' + (typeof av === 'number' ? numFieldText(h, av) : '–') + '" aria-label="' + esc(h.name) + (h.auto === 'garminSleep' ? ', punteggio da 0 a 100' : '') + '">' +
        '<span class="unit">' + esc(h.unit || '') + '</span>' +
        '<button class="btn btn-icon" data-act="inc"' + attr(h, y) + ' data-key="ieri-inc:' + esc(h.id) + '" aria-label="Più ' + esc(h.name) + '">+</button></div>';
      if (h.goal != null) meta.push('obiettivo ' + (h.dir === '<=' ? '≤ ' : '≥ ') + L.fmtNum(h.goal));
      if (eff.source === 'garmin') meta.push('dal Garmin: si può correggere a mano');
    }
    var hint = autoHint(h, y, eff);
    if (hint) meta.push(hint);
    var badge = autoBadge(eff);
    return '<li class="hrow ieri-row st-' + esc(st) + '" data-row="ieri:' + esc(h.id) + '">' + habitIcon(h) +
      '<div class="hinfo"><div class="hname"><span>' + esc(h.name) + '</span>' + (badge ? ' ' + badge : '') + '</div><div class="hmeta">' + meta.join('<span class="sep">·</span>') + '</div></div>' +
      '<div class="hctl">' + ctl + '</div></li>';
  }

  function staseraLine(hs, d) {
    return '<section class="stasera" aria-label="Stasera"><span class="stasera-lbl">' + ic('moon') + ' Stasera</span>' + hs.map(function (h) {
      if (h.type === 'check') {
        var on = shownStatus(h, d) === 'done';
        return '<button class="st-pill' + (on ? ' on' : '') + '" data-act="toggle"' + attr(h, d) + ' data-key="toggle:' + esc(h.id) + '" aria-pressed="' + on + '">' +
          '<span class="st-box">' + (on ? I.ui('check', { sw: 3 }) : '') + '</span>' + esc(h.name) + '</button>';
      }

      return '<span class="st-note" title="' + (h.auto === 'garminSleep' ? 'Il punteggio arriva domattina dal Garmin' : 'Si segna domattina') + '">' + esc(h.name) + ' <small>domattina</small></span>';
    }).join('') + '</section>';
  }

  function renderPreStart(d, sd) {
    var days = L.diffDays(d, sd);
    var when = days === 1 ? 'domani' : 'tra ' + days + ' giorni';
    var html = '<div class="day-head"><div class="day-nav">' +
      '<button class="btn btn-icon" data-act="prev" data-key="prev" aria-label="Giorno precedente" disabled>' + ic('chevL') + '</button>' +
      '<div class="day-title on-sky"><h2>' + esc(L.titleIT(d)) + '</h2></div>' +
      '<button class="btn btn-icon" data-act="next" data-key="next" aria-label="Giorno successivo" disabled>' + ic('chevR') + '</button></div>' +
      '<div class="day-sub"><p class="on-sky">Oggi · prima dell\'inizio</p></div></div>';
    html += '<section class="card start-card"><div class="start-ic">' + I.game('calendario') + '</div><div class="start-txt">' +
      '<h3>Si parte ' + when + ': ' + esc(L.titleIT(sd).toLowerCase()) + '</h3>' +
      '<p>Fino ad allora niente è richiesto: nessuna penalità, nessuna notifica, niente nel vault. XP, scudi e medaglie partono da zero quel giorno.</p>' +
      '<p class="muted">La data di inizio si cambia in Impostazioni.</p></div></section>';
    var req = L.requiredHabits(state, sd);
    L.AREA_IDS.concat([null]).forEach(function (a) {
      var hs = req.filter(function (h) { return (h.area || null) === a; });
      if (!hs.length) return;
      html += '<section class="area-group preview" data-area="' + (a || 'none') + '"><header class="area-head">' +
        '<span class="hicon area-ic" data-area="' + (a || 'none') + '">' + (a ? I.area(a) : I.game('xp')) + '</span>' +
        '<h3>' + esc(a ? areaName(a) : 'Altro') + '</h3><span class="area-count">' + hs.length + '</span></header><ul class="habits">' +
        hs.map(function (h) {
          var lab = L.dayLabel(h, sd);
          return '<li class="hrow st-preview">' + habitIcon(h) + '<div class="hinfo"><div class="hname">' + esc(h.name) +
            (lab ? ' <span class="tag">' + esc(lab) + '</span>' : '') + (h.private ? ' <span class="tag priv">privata</span>' : '') + '</div></div></li>';
        }).join('') + '</ul></section>';
    });
    return html;
  }
  function dayNoteCard(d) {
    return '<section class="card daynote-card"><h3>' + ic('note') + ' Nota del giorno</h3>' +
      '<textarea class="daynote" rows="3" data-act="daynote" data-date="' + d + '" data-key="daynote" placeholder="Com\'è andata? Una riga basta." aria-label="Nota del giorno">' +
      esc(L.dayNoteOf(state, d)) + '</textarea>' + pushUnder(d) + '</section>';
  }

  var pushRun = { busy: null, failSig: null, failAt: 0 };
  function pushLine(p, lead) {
    return '<p class="v-push"><span>' + lead + ' </span>' + goRow('<b>' + esc(p.label) + '</b>', p.go, 'push:' + p.id) + (p.step ? '<span class="v-push-s">' + esc(p.step) + '</span>' : '') + '</p>';
  }

  function pushUnder(d) {
    if (d !== ui.today && d !== L.addDays(ui.today, -1)) return '';
    var to = L.addDays(d, 1), p = L.pushOf(state, to), sig = L.noteSig(L.dayNoteOf(state, d));
    if (p) return pushLine(p, d === ui.today ? 'Domani spingi su' : 'Oggi spingi su') + (p.why ? '<p class="hint">' + esc(p.why) + '</p>' : '');
    if (pushRun.busy === sig) return '<p class="hint" role="status">Leggo la nota…</p>';
    if (pushRun.failSig === sig) return '<p class="hint" role="status">Il modello linguistico non risponde: riprovo tra 10 minuti.</p>';
    return '';
  }

  function pushTick() {
    if (!host.llmExtract || !host.isNative || pushRun.busy || Date.now() - (pushRun.offAt || 0) < 3600e3) return;
    var el = document.activeElement;
    if (el && el.getAttribute && el.getAttribute('data-act') === 'daynote') return;
    var x = L.pushTodo(state, ui.today);
    if (!x || (pushRun.failSig === x.sig && Date.now() - pushRun.failAt < 10 * 60e3)) return;
    var q = L.pushPrompt(state, glanceCtx(), x.note, x.date);
    pushRun.busy = x.sig;
    softRender();
    Promise.resolve(host.llmExtract({ system: q.system, user: q.user })).then(function (r) {
      if (llmOff(r)) pushRun.offAt = Date.now();
      return r && r.ok ? L.parsePush(r.text, q.opts, x.sig) : null;
    }, function () { return null; }).then(function (p) {
      pushRun.busy = null;
      if (!p && pushRun.offAt && Date.now() - pushRun.offAt < 60e3) { softRender(); return; }
      if (!p) { pushRun.failSig = x.sig; pushRun.failAt = Date.now(); softRender(); return; }
      pushRun.failSig = null;
      state.pushes = state.pushes || {};
      state.pushes[x.date] = p;
      changed(null, true); softRender();
    });
  }
  function xpChip(h, dr, st) {
    var x = dayHabitXp(dr, h.id);
    if (x.loss && dr && dr.shieldUsed && st !== 'missed') x.loss = 0;
    if (x.loss) return '<span class="xpchip loss' + (dr && dr.shieldUsed && h.type !== 'avoid' ? ' waived' : '') + '" title="Penalità">' + signed(x.loss) + '</span>';
    if (x.gain) return '<span class="xpchip gain" title="XP guadagnati">' + signed(x.gain) + '</span>';
    return '';
  }

  function numShown(h, v, eff) {
    if (eff) v = eff.manual;
    return typeof v === 'number' ? numFieldText(h, v) : '';
  }

  function numFieldText(h, v) { return h.unit === 'kcal' ? L.fmtThousands(v) : L.fmtNum(v, h.decimals); }

  function shownStatus(h, d) {
    h = L.habitOn(state, h, d);
    var st = L.status(state, h, d, ui.today);
    if ((st === 'vacation' || st === 'notRequired') && d <= ui.today && L.vacationOptional(state, h, d) && L.isDone(h, L.valueOf(state, h, d))) return 'done';
    return st;
  }
  function habitRow(h, d, dr, nmt) {
    h = L.habitOn(state, h, d);
    var t = ui.today, st = shownStatus(h, d), opt = L.vacationOptional(state, h, d), v = L.valueOf(state, h, d), lab = L.habitLabel(state, h, d);
    var skip = L.skipOf(state, d, h.id), note = L.noteOf(state, d, h.id);
    var edit = ui.rowEdit && ui.rowEdit.id === h.id && ui.rowEdit.date === d ? ui.rowEdit.kind : null;
    var cls = 'hrow st-' + st + (nmt ? ' nmt' : '') + (h.type === 'daynote' ? ' wide' : '');

    var streak = h.type === 'avoid' || h.type === 'rating' ? 0 : L.habitStreak(state, h, d);
    var eff = h.auto ? effOf(h, d) : null;
    var name = '<div class="hname"><span>' + esc(h.name) + '</span>' + (lab ? ' <span class="tag">' + esc(lab) + '</span>' : '') +
      (h.private ? ' <span class="tag priv">privata</span>' : '') + (eff && eff.source !== 'manual' ? ' ' + autoBadge(eff) : '') + '</div>';
    var meta = [];
    if (eff && eff.source === 'manual' && eff.autoValue !== undefined) meta.push(autoHint(h, d, eff));
    if (h.logNextMorning && st === 'pending' && d < t) meta.push('<span class="pend-txt">in attesa: si segna la mattina dopo</span>');
    if (nmt) meta.push('<span class="nmt-txt">' + ic('alert') + ' Ieri mancata: oggi non saltarla due volte</span>');
    if (opt) meta.push('<span class="vac-txt">' + ic('palm') + (L.noVacationXp(h) ? ' in vacanza: si segna, niente XP' : ' facoltativa in vacanza · +' + L.VAC_BONUS_XP + ' XP se fatta') + '</span>');
    if (st === 'skipped') meta.push('<span class="skip-txt">' + ic('skip') + ' Saltata' + (skip && skip.reason ? ': ' + esc(skip.reason) : '') + '</span>');
    if (h.type === 'rating') meta.push('da 1 a 5 · non conta nel punteggio');
    else if (h.type !== 'avoid' && streak) meta.push('<span class="streak-txt">' + ic('flame') + ' ' + streak + '</span>');
    if (h.type === 'number' && h.goal != null) meta.push('obiettivo ' + (typeof h.hi === 'number' ? L.kcalGoalText(h) : (h.dir === '<=' ? '≤ ' : '≥ ') + (h.unit === 'kcal' ? fmtInt(h.goal) : L.fmtNum(h.goal))) + (h.unit ? ' ' + esc(h.unit) : ''));

    if (h.type === 'number' && eff && eff.source === 'diario' && typeof eff.value === 'number') meta.unshift('<span class="diary-txt">' + esc(L.valueText(h, eff.value)) + ' dal diario</span>');
    if (h.type === 'number' && L.DIARY_AUTO && L.DIARY_AUTO[h.auto] && (!eff || eff.source !== 'diario') && !(eff && eff.source === 'manual')) meta.push('<button class="link-btn more" data-act="n-open" data-date="' + d + '">Segna nel diario</button>');
    if (h.type === 'number' && h.goal == null) {
      var last = L.lastValue(state, h.id, d);
      if (last != null) meta.push('ultima ' + L.fmtNum(last, h.decimals) + (h.unit ? ' ' + esc(h.unit) : ''));
    }
    if (note) meta.push('<span class="note-txt">' + ic('note') + ' ' + esc(note) + '</span>');
    var ctl = '';
    if (h.type === 'check') {
      ctl = '<button class="tick" data-act="toggle"' + attr(h, d) + ' data-key="toggle:' + esc(h.id) + '" aria-pressed="' + (st === 'done') + '" aria-label="' + esc(h.name) + '">' + I.ui('check', { sw: 3 }) + '</button>';
    } else if (h.type === 'number') {
      var th = h.timer && L.timerHabit(state) && L.timerHabit(state).id === h.id && d === t;
      var running = state.timer && state.timer.habitId === h.id, paused = running && L.timerPaused(state);
      var prog = L.progress(h, v);
      ctl = (th ? '<button class="btn timer-btn' + (running ? ' on' : '') + (paused ? ' paused' : '') + '" data-act="timer" data-key="timer" title="' + (running ? 'Ferma il cronometro' : 'Avvia il cronometro dello studio') + '">' +
        (running ? ic(paused ? 'pause' : 'stop') + '<span data-timer-text>' + L.timerText(L.timerElapsedMs(state, Date.now())) + '</span>' : ic('play') + '<span>Avvia</span>') + '</button>' +
        '<button class="btn fv-open" data-act="focus-open" data-key="focus-open" title="Apri il focus (f)">' + ic('expand') + '<span>Focus</span></button>' : '') +
        '<div class="numbox' + (st === 'done' ? ' done' : '') + '">' +
        '<button class="btn btn-icon" data-act="dec"' + attr(h, d) + ' data-key="dec:' + esc(h.id) + '" aria-label="Meno ' + esc(h.name) + '">−</button>' +
        '<input type="text" inputmode="decimal" autocomplete="off" data-act="num"' + attr(h, d) + ' data-key="num:' + esc(h.id) + '" value="' +
        numShown(h, v, eff) + '" placeholder="' + (eff && typeof eff.autoValue === 'number' ? numFieldText(h, eff.autoValue) : '–') + '" aria-label="' + esc(h.name) + (h.unit ? ' in ' + esc(h.unit) : '') + '">' +
        '<span class="unit">' + esc(h.unit || '') + '</span>' +
        '<button class="btn btn-icon" data-act="inc"' + attr(h, d) + ' data-key="inc:' + esc(h.id) + '" aria-label="Più ' + esc(h.name) + '">+</button>' +
        '</div>';
      if (h.goal != null) name += '<div class="mini-bar' + (prog >= 1 ? ' full' : prog >= 0.5 && h.half !== false ? ' half' : '') + '"><i style="width:' + pctW(prog) + '"></i></div>';
    } else if (h.type === 'rating') {
      ctl = '<div class="moods" role="group" aria-label="' + esc(h.name) + '">';
      for (var i = 1; i <= 5; i++) {
        ctl += '<button class="mood m' + i + (v === i ? ' on' : '') + '" data-act="rate" data-v="' + i + '"' + attr(h, d) +
          ' data-key="rate:' + esc(h.id) + ':' + i + '" aria-label="' + esc(h.name) + ' ' + i + ' su 5" aria-pressed="' + (v === i) + '">' + I.mood(i) + '</button>';
      }
      ctl += '</div>';
    } else if (h.type === 'avoid') {
      var clean = L.habitStreak(state, h, d), slipped = st === 'missed';
      ctl = '<div class="avoid"><div class="clean"><b>' + clean + '</b><span>' + (clean === 1 ? 'giorno di fila' : 'giorni di fila') + '</span></div>' +
        (slipped ? '<button class="btn btn-sm" data-act="unslip"' + attr(h, d) + ' data-key="unslip:' + esc(h.id) + '">Annulla sgarro</button>'
          : '<button class="btn btn-sm btn-danger" data-act="slip"' + attr(h, d) + ' data-key="slip:' + esc(h.id) + '">' + (d === t ? 'Sgarro oggi' : 'Sgarro') + '</button>') + '</div>';
      meta.unshift(slipped ? '<span class="loss">Sgarro segnato: si riparte da zero</span>' : 'Va bene finché non segni uno sgarro');
    }
    var acts = '';
    if (h.type !== 'rating' && h.type !== 'avoid' && L.isScored(h) && !opt) {
      acts += st === 'skipped'
        ? '<button class="btn btn-act on" data-act="unskip"' + attr(h, d) + ' data-key="unskip:' + esc(h.id) + '" title="Annulla il salto">' + ic('skip') + '<span>Annulla</span></button>'
        : '<button class="btn btn-act' + (edit === 'skip' ? ' open' : '') + '" data-act="skip-open"' + attr(h, d) + ' data-key="skip:' + esc(h.id) + '" title="Segna come saltata (non rompe la serie)"' + (st === 'done' ? ' disabled' : '') + '>' + ic('skip') + '<span>Salta</span></button>';
    }
    if (h.type !== 'daynote') acts += '<button class="btn btn-act' + (note ? ' has' : '') + (edit === 'note' ? ' open' : '') + '" data-act="note-open"' + attr(h, d) + ' data-key="note:' + esc(h.id) + '" title="Nota su questa abitudine">' + ic('note') + '<span>Nota</span></button>';
    var body = '';
    if (h.type === 'daynote') {
      body = '<textarea class="daynote" rows="3" data-act="daynote" data-date="' + d + '" data-key="daynote" placeholder="Com\'è andata oggi? Basta una riga." aria-label="Diario, nota del giorno">' + esc(L.dayNoteOf(state, d)) + '</textarea>';
    }
    if (edit === 'skip') {
      body += '<div class="row-edit"><input type="text" data-act="skip-reason" data-key="skip-reason"' + attr(h, d) + ' placeholder="Motivo (facoltativo), es. febbre, viaggio" aria-label="Motivo del salto" maxlength="120">' +
        '<button class="btn btn-sm" data-act="skip-save"' + attr(h, d) + ' data-key="skip-save">Segna saltata</button>' +
        '<button class="btn btn-sm btn-ghost" data-act="edit-cancel" data-key="edit-cancel">Annulla</button>' +
        '<span class="hint">Saltata: niente penalità, non conta nelle percentuali e non rompe la serie.</span></div>';
    } else if (edit === 'note') {
      body += '<div class="row-edit"><input type="text" data-act="note-text" data-key="note-text"' + attr(h, d) + ' value="' + esc(note) + '" placeholder="Nota di una riga" aria-label="Nota su ' + esc(h.name) + '" maxlength="200">' +
        '<button class="btn btn-sm" data-act="note-save"' + attr(h, d) + ' data-key="note-save">Salva nota</button>' +
        (note ? '<button class="btn btn-sm btn-ghost" data-act="note-del"' + attr(h, d) + ' data-key="note-del">Cancella</button>' : '') +
        '<button class="btn btn-sm btn-ghost" data-act="edit-cancel" data-key="edit-cancel">Annulla</button></div>';
    }
    return '<li class="' + cls + '" data-row="' + esc(h.id) + '">' + habitIcon(h) +
      '<div class="hinfo">' + name + '<div class="hmeta">' + meta.join('<span class="sep">·</span>') + '</div></div>' +
      xpChip(h, dr, st) + '<div class="hctl">' + ctl + '</div><div class="hacts">' + acts + '</div>' + (body ? '<div class="hbody">' + body + '</div>' : '') + '</li>';
  }

  var TR_GYM_AT = '18:00', TR_RUN_AT = '18:00';
  var TR_ALT_NOTE = 'alternativa: camminata o bici';
  var TR_ST = { done: 'fatta', missed: 'mancata', skipped: 'saltata', vacation: 'in vacanza', notRequired: 'non richiesta', pending: 'da fare' };
  var TR_WARN = { legs: 'Corsa nel giorno Legs: il piano dice di no.', fast: 'Ritmo sotto ' + (L.RUN_PACE.floor || 'il minimo') + ': troppo veloce per il piano.', hard: (L.TR_WARN && L.TR_WARN.hard) || 'Corsa facile finita in zona 4-5: rallenta, il piano la vuole facile.' };
  function trDayName(d) { var g = L.GIORNI[L.weekday(d)]; return g.charAt(0).toUpperCase() + g.slice(1, 3); }
  function trDM(d) { return (+d.slice(8, 10)) + '/' + (+d.slice(5, 7)); }
  function trKm(km) { return L.fmtNum(km || 0, 1) + ' km'; }
  // The paces of web/config.js, if any: a pace depends on the person, so there is no default.
  function trPaces() { var p = L.RUN_PACE; return [p.easy && 'facile ' + p.easy, p.steady && 'comodo-sostenuto ' + p.steady, p.floor && 'mai sotto ' + p.floor].filter(Boolean).join(' · '); }
  function trActualText(a) { return a.min + ' min' + (a.km > 0 ? ' · ' + trKm(a.km) : '') + (a.pace ? ' · ' + a.pace : ''); }

  function trShowRun(s, st) { return !!s && !(s.phase === 'prima' && (st === 'notRequired' || !st)); }
  function trWeekTag(w) {
    if (!w || !w.phase) return '';
    if (w.phase === 'piano') return '<span class="tag">Settimana ' + w.n + ' di ' + w.of + '</span>' + (w.deload ? ' <span class="tag tr-deload">scarico</span>' : '');
    if (w.phase === 'mantenimento') return '<span class="tag">Mantenimento</span>';
    return '<span class="tag">Piano non ancora partito</span>';
  }

  function setADate(d) {
    var m = minDay();
    if (!L.isYmd(d) || d > ui.today || (m && d < m)) return;
    ui.aDate = d; ui.aWeek = weekOf(d); ui.aMonth = d.slice(0, 7);
  }
  function renderAllenamento() {
    var t = ui.today, sd = startDate();
    if (ui.aDate > t) ui.aDate = t;
    if (sd && ui.aDate < sd) ui.aDate = sd <= t ? sd : t;
    if (!L.weekRange(ui.aWeek)) ui.aWeek = weekOf(ui.aDate);
    if (!trMonthOk(ui.aMonth)) ui.aMonth = ui.aDate.slice(0, 7);
    return trainingTabHead(t) + trDayCard(ui.aDate, t) + gymCard(t) + runCard(t) +

      '<div class="tr-grid">' + trWeekCard(ui.aWeek, t) + trMonthCard(ui.aMonth, t) + trPlanCard(t) + trEventCard(t) + trRulesCard() + '</div>';
  }

  function trainingTabHead(t) {
    var k = L.trainingHead(state, t, Date.now()), mese = L.MESI[+t.slice(5, 7) - 1];
    var rd = k.ready ? k.ready.charAt(0).toUpperCase() + k.ready.slice(1) : null;

    var fromG = k.setsDays - (k.setsGym || 0), nS = k.setsDays + (k.setsDays === 1 ? ' seduta' : ' sedute');
    return tabHead('Allenamento', 'allen', [
      { value: k.sessions, label: (k.sessions === 1 ? 'allenamento' : 'allenamenti') + ' a ' + mese,
        sub: k.planned ? 'su ' + k.planned + (k.planned === 1 ? ' previsto' : ' previsti') : '' },
      { value: k.activeDays, label: k.activeDays === 1 ? 'giorno attivo' : 'giorni attivi', sub: k.activeDays == null ? '' : 'a ' + mese },
      { value: k.sets, label: 'serie questa settimana', sub: k.sets == null ? 'nessuna seduta' : !k.setsGym ? 'da Garmin, ' + nS : nS + (fromG ? ', ' + fromG + ' da Garmin' : ' dal telefono'),
        title: k.sets == null ? 'Nessuna seduta segnata sul telefono, né serie viste da Garmin, da lunedì' : '' },
      { value: rd, label: 'recupero di oggi', sub: k.pending ? 'Garmin non ha ancora la notte' : '', title: k.readyText || '' }],
      L.verdictTraining(k, L.trainingDay(state, t, t)));
  }

  function trMonthOk(ym) {
    var lo = minDay();
    return typeof ym === 'string' && /^\d{4}-\d\d$/.test(ym) && L.isYmd(ym + '-01') && ym <= ui.today.slice(0, 7) && !(lo && ym < lo.slice(0, 7));
  }

  function trAt(d, id, fb) {
    var at = null;
    try { L.dayBlocks(state, d, ui.today).forEach(function (x) { if (!at && x.habit && x.habit.id === id) at = gdTime(x.start); }); } catch (e) { at = null; }
    return at || fb;
  }
  function trDayCard(d, t) {
    var td = L.trainingDay(state, d, t), g = td.gym, r = td.run, s = r.session, isToday = d === t;
    var parts = [];
    var runAt = trAt(d, r.habitId, TR_RUN_AT);
    if (g && g.required) parts.push(esc(g.label) + ' ' + trAt(d, g.habitId, TR_GYM_AT));
    if (trShowRun(s, r.status)) parts.push((s.phase === 'prima' ? '' : 'Corsa ') + esc(s.text) + (runAt ? ' ' + runAt : ''));
    var title = trDayName(d) + ' ' + trDM(d) + ': ' + (parts.length ? parts.join(' · ') : 'Riposo');
    var pt = patronArt('forza', 'pt-band');
    var html = '<section class="card tr-day" data-key="tr-day"><div class="tr-head' + (pt ? ' pt-head' : '') + '">' + pt +
      '<button class="btn btn-icon" data-act="a-day" data-date="' + L.addDays(d, -1) + '" data-key="a-prev" aria-label="Giorno precedente" title="Giorno precedente (←)"' + (canGoBack(d) ? '' : ' disabled') + '>' + ic('chevL') + '</button>' +
      '<div class="tr-title"><h2>' + title + '</h2><p>' + (isToday ? 'Oggi' : esc(L.titleIT(d))) + ' ' + trWeekTag(L.runWeek(state, d)) + '</p></div>' +
      '<button class="btn btn-icon" data-act="a-day" data-date="' + L.addDays(d, 1) + '" data-key="a-next" aria-label="Giorno successivo" title="Giorno successivo (→)"' + (isToday ? ' disabled' : '') + '>' + ic('chevR') + '</button>' +
      (isToday ? '' : '<button class="btn btn-sm" data-act="a-day" data-date="' + t + '" data-key="a-today">Torna a oggi</button>') + '</div>';
    var warn = [];
    if (td.vacation) warn.push('<span class="tr-warn vac">' + ic('palm') + 'In vacanza: niente allenamento richiesto. Se ti alleni, +' + L.VAC_BONUS_XP + ' XP extra.</span>');
    td.warnings.forEach(function (w) { warn.push('<span class="tr-warn">' + ic('alert') + esc(TR_WARN[w] || w) + '</span>'); });
    if (r.extra && r.actual) warn.push('<span class="tr-warn extra" title="Non conta nel piano">Corsa extra: ' + r.actual.min + ' min · ' + trKm(r.actual.km) + '</span>');
    if (s && state.settings.strava && state.settings.strava.on === false) warn.push('<span class="tr-warn">Strava spento: segna la corsa a mano.</span>');
    if (warn.length) html += '<div class="tr-warns">' + warn.join('') + '</div>';

    var rd = null;
    try { rd = L.trainingReadiness(state, d, Date.now()); } catch (e) { rd = null; }
    if (rd && (rd.pending || rd.level)) {
      html += '<p class="tr-ready' + (rd.pending ? ' muted' : '') + '">' + ic('pulse') + '<span><b>' + esc(L.readyText(rd)) + '</b>' +
        (rd.tip ? '<span class="muted">' + esc(rd.tip) + '</span>' : '') + '</span></p>';
    }
    html += '<div class="tr-cards">' + trGymCard(td, d, t) + trRunCard(td, d, t) + '</div>';
    return html + '</section>';
  }
  function trTick(h, d, st) {
    return '<button class="tick" data-act="toggle"' + attr(h, d) + ' data-key="tr-toggle:' + esc(h.id) + '" aria-pressed="' + (st === 'done') + '" aria-label="' + esc(h.name) + '">' + I.ui('check', { sw: 3 }) + '</button>';
  }
  function trGymCard(td, d, t) {
    var g = td.gym, h = g && L.findHabit(state, g.habitId);
    if (!g || !h) return '<div class="tr-card tr-gym" data-area="forza"><div class="tr-card-h"><span class="hicon">' + ic('gym') + '</span><div class="tr-card-t"><h4>Palestra</h4><b>—</b></div></div><p class="muted">Nessuna abitudine palestra.</p></div>';
    var st = g.status, can = g.required && d <= t && !beforeStart(d);
    var meta = ['<span class="tr-st st-' + esc(st) + '">' + esc(TR_ST[st] || st) + '</span>'];
    if (g.eff && (g.eff.source === 'strava' || g.eff.source === 'palestra')) meta.push(autoBadge(g.eff));
    var hint = autoHint(h, d, g.eff);
    if (hint) meta.push(hint);
    if (st === 'skipped') { var sk = L.skipOf(state, d, h.id); if (sk && sk.reason) meta.push('<span class="skip-txt">' + ic('skip') + ' ' + esc(sk.reason) + '</span>'); }
    var html = '<div class="tr-card tr-gym st-' + esc(st) + '" data-area="' + esc(h.area || 'none') + '"><div class="tr-card-h">' + habitIcon(h) +
      '<div class="tr-card-t"><h4>Palestra</h4><b>' + esc(g.label) + (g.required ? ' <span class="muted">' + trAt(d, g.habitId, TR_GYM_AT) + '</span>' : '') + '</b></div>' +
      (can && st !== 'skipped' ? trTick(h, d, st) : '') + '</div><div class="tr-meta">' + meta.join('<span class="sep">·</span>') + '</div>';

    var gt = g.garmin ? L.garminGymText(g.garmin) : null;
    if (gt) html += '<p class="tr-garmin">' + ic('pulse') + '<span>' + esc(gt).replace(/ · /g, '&nbsp;· ') + '</span></p>';
    return html + '</div>';
  }

  function gymCard(t) {
    if (typeof GYM === 'undefined') return '';
    var head = '<section class="card gy" data-sec="palestra" data-key="gy-card" aria-labelledby="gyTitle"><h3 id="gyTitle">' + ic('gym') + ' Palestra</h3>';
    if (!gym.store) return head + '<p class="empty">gym.json non si legge: riprovo al prossimo ritiro dal telefono.</p></section>';
    var cat = gym.store.cfg.cat, list = GYM.live(gym.store.sessions).filter(GYM.sessionDone);
    if (!list.length) return head + '<p class="empty">Nessuna seduta. Si segna dal telefono, in Allenamento, e arriva qui da sola.</p></section>';
    return head + gymLast(list, cat, t) + '<div class="gy-cols">' + gymMuscles(list, cat, t) + gymTrend(list, cat, t) + '</div></section>';
  }

  function gymLast(list, cat, t) {
    var v = GYM.view(list[list.length - 1], list, cat), L1 = GYM.letters(list[list.length - 1].ex);
    var p = [L.GIORNI[L.weekday(v.day)] + ' ' + dm(v.day) + (v.day.slice(0, 4) !== t.slice(0, 4) ? '/' + v.day.slice(0, 4) : '')];
    if (v.min > 0) p.push(v.min + ' min');
    p.push(v.sets + ' serie', plural(v.records, 'record', 'record'));
    var warm = v.rows.some(function (r) { return r.sets.some(function (s) { return s.warm; }); });
    var html = '<div class="gy-last" data-mo="skip"><h4 class="gy-h">Ultima seduta</h4><p class="gy-sum"><b>' + esc(GYM.planLabel(v.plan, gym.store.cfg.plans)) + '</b> · ' + p.map(esc).join(' · ') + '</p>';
    if (v.note) html += '<p class="gy-note">' + esc(v.note) + '</p>';
    html += '<ul class="gy-ex">' + v.rows.map(function (r, i) {
      var g = L1[i];
      return '<li class="gy-row' + (g ? ' ss' + (g.first ? ' first' : '') + (g.last ? ' last' : '') : '') + '">' +
        '<span class="gy-let">' + (g ? '<span class="gy-sr">Superserie </span>' + g.letter : '') + '</span>' +
        '<span class="gy-n">' + esc(r.name) + (r.note ? '<small>' + esc(r.note) + '</small>' : '') + '</span>' +
        '<span class="gy-sets">' + r.sets.map(function (s) {
          return '<span class="gy-s' + (s.warm ? ' warm' : '') + '">' + (s.warm ? '<i title="Riscaldamento">R</i> ' : '') + esc(s.text) + (s.record ? ' <b>record</b>' : '') + '</span>';
        }).join('') + '</span></li>';
    }).join('') + '</ul>';
    return html + '<p class="hint">Chili × ripetizioni' + (warm ? ', R è il riscaldamento' : '') + (L1.some(Boolean) ? ', le lettere sono le superserie' : '') + '. Si corregge dal telefono.</p></div>';
  }

  var GYM_BODY = 'M60 22L54.6 24L54.6 34C54.2 38.6 48.6 41 42 42.6C36 44 32 45.6 29.6 48.4C24.6 54 23.2 64 22 74C21 83 18.6 92 17 100C15.2 108.6 13.6 116.4 12.4 123C11.6 127.6 9.8 132.4 9.3 137.6C8.8 143.4 10.6 147.6 13.4 147.6C16.2 147.6 18 143.6 18.7 139C19.3 135 19.8 131.2 21 127C23.4 119 25.8 110.4 28 102C30.2 94 32.2 86.8 33.4 80.6C33.8 78.8 34.8 78.8 35.2 80.6C36.4 86.6 37.4 94 38.4 101C39.2 107 39.6 113 38.8 118.6C35.8 131 34.2 151 37 170C37.6 174.6 38.8 179.6 38.8 184C38.8 188.4 37 194.4 37.2 201.4C37.4 212 41 222 42 231C42.2 234.4 41 236.6 39.2 238.8C36.4 242.2 37.2 245.6 41 245.6L48.4 245.6C51.4 245.6 52.8 243.8 52.6 240.8L52.2 232C54 212 54 196 53 184L57 150L60 130Z';
  var GYM_ARM = { spalle: 'M37 47C29 48 25 55 25 64C29 66 33 63 36 57C38 53 39 50 37 47Z', up: 'M25 67C22 74 21 82 22 90C26 92 29 88 31 80C33 73 33 68 33 63C30 67 28 68 25 67Z', avambracci: 'M20 94C16 104 14 114 14 124L18 126C23 116 27 106 28 94C25 96 22 96 20 94Z' };
  var GYM_FRONT = { half: [['petto', 'M59 50C50 47 42 49 38 54C37 62 40 69 47 71C53 72 58 69 59 66Z'], ['spalle', GYM_ARM.spalle], ['bicipiti', GYM_ARM.up], ['avambracci', GYM_ARM.avambracci],
    ['quadricipiti', 'M40 124C36 138 36 156 40 172C45 176 50 172 52 164C54 150 53 136 49 126C46 122 42 121 40 124Z'], ['adduttori', 'M53 127C56 138 56 150 55 160C58 152 59 140 59 131C58 129 55 127 53 127Z']],
    mid: [['addome', 'M50 75C56 77 64 77 70 75L71 92C71 106 66 116 60 120C54 116 49 106 49 92Z']] };
  var GYM_BACK = { half: [['spalle', GYM_ARM.spalle], ['alta_schiena', 'M59 36C54 40 47 44 41 47C46 56 52 66 59 76Z'], ['dorsali', 'M40 55C37 68 39 82 45 94C51 96 56 92 59 86L59 79C51 72 45 64 40 55Z'], ['tricipiti', GYM_ARM.up], ['avambracci', GYM_ARM.avambracci],
    ['glutei', 'M59 118C50 114 42 116 40 122C37 132 41 141 49 142C55 142 59 138 59 134Z'], ['femorali', 'M39 145C37 156 38 168 41 178C46 180 51 178 53 170C56 160 57 150 57 144C51 148 44 148 39 145Z'], ['polpacci', 'M40 186C36 198 38 210 43 220C48 220 52 212 53 202C54 194 53 188 51 184C47 187 43 188 40 186Z']],
    mid: [['lombari', 'M60 89C55 95 50 98 47 99L48 111C55 115 65 115 72 111L73 99C70 98 65 95 60 89Z']] };
  function gymFigure(fig, by, label) {
    function paths(l) { return l.map(function (x) { return '<path class="gm l' + by[x[0]].level + '" data-m="' + x[0] + '" d="' + x[1] + '"/>'; }).join(''); }

    var body = '<path d="' + GYM_BODY + '"/>', half = paths(fig.half), flip = '<g transform="matrix(-1 0 0 1 120 0)">';
    return '<figure><svg viewBox="0 0 120 250" aria-hidden="true"><g class="gm-body"><ellipse cx="60" cy="17" rx="10" ry="13"/>' + body + flip + body + '</g></g>' +
      half + flip + half + '</g>' + paths(fig.mid) + '</svg><figcaption>' + label + '</figcaption></figure>';
  }

  function gymMuscles(list, cat, t) {
    var cur = GYM.mondayOf(t), min = GYM.mondayOf(list[0].day), day = L.isYmd(ui.gWeek) ? GYM.mondayOf(ui.gWeek) : cur;
    if (min > cur) min = cur;
    day = day > cur ? cur : day < min ? min : day;
    var w = GYM.muscleWeek(list, day, cat), by = {};
    w.rows.forEach(function (r) { by[r.m] = r; });
    function arrow(to, key, icon, label, on) {
      return '<button class="btn btn-icon" data-act="g-week" data-date="' + to + '" data-key="' + key + '" aria-label="' + label + '"' + (on ? '' : ' disabled') + '>' + ic(icon) + '</button>';
    }
    var html = '<div class="gy-mus"><div class="gy-wk">' + arrow(L.addDays(day, -7), 'g-wprev', 'chevL', 'Serie per muscolo: settimana precedente', day > min) +
      '<div><h4 class="gy-h">Serie per muscolo</h4><p class="gy-sum">' + esc(rangeIT(w.from, w.to)) + ' · ' + w.total + ' serie</p></div>' +
      arrow(L.addDays(day, 7), 'g-wnext', 'chevR', 'Serie per muscolo: settimana successiva', day < cur) + '</div>';
    html += '<div class="gy-body"><div class="gy-fig">' + gymFigure(GYM_FRONT, by, 'Davanti') + gymFigure(GYM_BACK, by, 'Dietro') + '</div>' +
      '<ul class="gy-list">' + w.rows.map(function (r) { return '<li><i class="gy-k l' + r.level + '" aria-hidden="true"></i><span>' + esc(r.label) + '</span><b>' + L.fmtNum(r.n) + '</b></li>'; }).join('') + '</ul></div>';
    return html + '<p class="gy-leg" aria-hidden="true">' + ['0', '1–5', '6–11', '12 o più'].map(function (x, i) { return '<span><i class="gy-k l' + i + '"></i>' + x + '</span>'; }).join('') + '</p>' +
      '<p class="hint">Il muscolo principale vale 1, i secondari 0,5. Senza riscaldamento.</p></div>';
  }

  function gymTrend(list, cat, t) {
    var used = GYM.usage(list), ids = Object.keys(used).map(function (id) { return { id: id, n: used[id], name: GYM.find(id, cat).name }; });
    ids.sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name, 'it'); });
    var sel = ids.some(function (x) { return x.id === ui.gEx; }) ? ui.gEx : used[GYM.IDS.PANCA] ? GYM.IDS.PANCA : ids[0].id;
    var T = GYM.trend(list, sel, { today: t, weeks: 12, cat: cat }), it = GYM.find(sel, cat), what = T.what.charAt(0).toUpperCase() + T.what.slice(1);
    function val(v) { return GYM.fmtKg(v) + (T.unit === 'kg' ? ' kg' : T.unit === 's' ? ' s' : ' rip.'); }
    var html = '<div class="gy-tr"><h4 class="gy-h">Andamento</h4><select data-act="g-ex" data-key="g-ex" aria-label="Esercizio dell\'andamento">' + ids.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (x.id === sel ? ' selected' : '') + '>' + esc(x.name) + '</option>';
    }).join('') + '</select>';
    if (!T.enough) return html + '<p class="empty">Dati insufficienti: ' + (T.points.length ? 'una seduta' : 'nessuna seduta') + ' nelle ultime 12 settimane, ne servono 2.</p></div>';
    var P = T.points, a = P[0], z = P[P.length - 1], vals = P.map(function (p) { return p.v; }), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (hi - lo < 2) { lo -= 1; hi += 1; }
    var W = cw('gym', 493), H = 288, pl = 46, pr = 10, pt = 14, pb = 26, span = L.diffDays(T.from, T.to);
    var x = function (d) { return pl + L.diffDays(T.from, d) / span * (W - pl - pr); }, y = function (v) { return pt + (hi - v) / (hi - lo) * (H - pt - pb); };
    html += '<div class="stat-row gy-now"><span><b>' + val(z.v) + '</b> il ' + dm(z.day) + ' (' + esc(GYM.setText(z.set, it)) + ')</span><span><b>' + (z.v > a.v ? '+' : '') + val(Math.round((z.v - a.v) * 10) / 10) + '</b> dal ' + dm(a.day) + '</span></div>';
    html += '<svg class="chart" data-cw="gym" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(it.name + ', ' + T.what + ' per seduta nelle ultime 12 settimane: da ' + val(a.v) + ' il ' + dm(a.day) + ' a ' + val(z.v) + ' il ' + dm(z.day)) + '">';
    [lo, (lo + hi) / 2, hi].forEach(function (g) {
      html += '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '"/><text x="' + (pl - 6) + '" y="' + (y(g) + 4).toFixed(1) + '" text-anchor="end">' + L.fmtNum(g, 1) + '</text>';
    });
    html += linePath(P.map(function (p) { return [x(p.day), y(p.v)]; }), 'line corpo', ['gyF', '--a-allen'], H - pb);
    P.forEach(function (p) { html += '<circle class="gy-pt" cx="' + x(p.day).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="3.4"><title>' + esc(val(p.v) + ' · ' + dm(p.day) + ' · ' + GYM.setText(p.set, it)) + '</title></circle>'; });
    html += '<text x="' + pl + '" y="' + (H - 6) + '" text-anchor="start">' + dm(T.from) + '</text><text x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">' + dm(T.to) + '</text></svg>';
    return html + '<p class="hint">' + esc(what) + ', la serie migliore di ogni seduta.</p></div>';
  }

  function runClock(s) {
    if (s == null) return '—';
    s = Math.round(s);
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = L.pad(s % 60);
    return h ? h + ':' + L.pad(m) + ':' + x : m + ':' + x;
  }
  function runCard(t) {
    if (typeof RUN === 'undefined') return '';
    var list = L.runList(state, ext.runs, t), off = !stravaOn();
    if (!list.length) return '<section class="card rn" data-sec="corsa" aria-labelledby="rnTitle"><h3 id="rnTitle">' + I.habit('corsa') + ' Ultima corsa</h3><p class="empty">Nessuna corsa vista da ' + (off ? 'Garmin. Strava è spento.' : 'Strava o Garmin.') + '</p></section>';
    function key(x) { return x.id || x.date + ' ' + x.start; }
    var i = 0;
    list.forEach(function (x, n) { if (key(x) === ui.rKey) i = n; });
    var v = L.runView(list[i]), why = v.why;
    function arrow(to, k, icon, label) {
      return '<button class="btn btn-icon rn-arr" data-act="run-go"' + (list[to] ? ' data-run="' + esc(key(list[to])) + '"' : ' disabled') + ' data-key="' + k + '" aria-label="' + label + '" title="' + label + '">' + ic(icon) + '</button>';
    }
    function stat(lbl, val, unit, reason, anim) {
      return '<div class="rn-s"' + (val === '—' && reason ? ' title="' + esc(reason) + '"' : '') + '><b' + (anim && val !== '—' ? ' data-mo="num"' : '') + '>' + esc(val + (val === '—' || !unit ? '' : ' ' + unit)) + '</b><span>' + lbl + '</span></div>';
    }
    var when = L.GIORNI[L.weekday(v.date)] + ' ' + dm(v.date) + (v.date.slice(0, 4) !== t.slice(0, 4) ? '/' + v.date.slice(0, 4) : '') + (v.start ? ' alle ' + v.start.slice(11).replace(/^0/, '') : '');
    var html = '<section class="card rn" data-sec="corsa" data-key="rn-card" aria-labelledby="rnTitle"><div class="rn-head">' + arrow(i + 1, 'rn-prev', 'chevL', 'Corsa precedente') +
      '<div><h3 id="rnTitle">' + I.habit('corsa') + (i ? ' Corsa del ' + dm(v.date) : ' Ultima corsa') + '</h3><p class="gy-sum">' + esc(when) + '</p></div>' + arrow(i - 1, 'rn-next', 'chevR', 'Corsa successiva') + '</div>';
    html += '<div class="rn-stats">' + stat('distanza', v.km == null ? '—' : L.fmtNum(v.km, 2), 'km', 'Distanza non registrata.', true) + stat('tempo', runClock(v.moving_s), '', 'Tempo non registrato.') +
      stat('passo medio', runClock(v.pace_s), '/km', 'Passo non calcolabile.') + stat('battito medio', v.avg_hr == null ? '—' : String(v.avg_hr), 'bpm', why.hr, true) +
      stat('battito massimo', v.max_hr == null ? '—' : String(v.max_hr), 'bpm', why.hr, true) + '</div>';
    if (v.phrase) html += '<p class="rn-phrase">' + esc(v.phrase) + '</p>';
    else if (why.phrase) html += '<p class="hint">' + esc(why.phrase) + '</p>';
    html += '<div class="rn-cols"><div><h4 class="gy-h">Km per km</h4>';
    if (v.rows.length) {

      var ps = v.rows.filter(function (r) { return r.cmp; }).map(function (r) { return r.pace_s; }), lo = Math.min.apply(null, ps), hi = Math.max.apply(null, ps), span = Math.max(hi - lo, lo * RUN.VARIED);
      html += '<div class="rn-km" data-tips role="group" aria-label="Passo e battito km per km"><div class="rn-r rn-hd"><span>km</span><span></span><span>passo</span><span>bpm</span></div>' + v.rows.map(function (r) {
        var w = !r.cmp ? 0.2 : 1 - 0.65 * (r.pace_s - lo) / span;
        var tip = (r.label.indexOf(',') > 0 ? 'Ultimi ' + r.label + ' km' : 'Km ' + r.label) + ': ' + (r.pace_s == null ? 'passo non registrato' : runClock(r.pace_s) + ' /km') + (r.hr == null ? '' : ' · ' + r.hr + ' bpm') + ' · ' + dm(v.date);
        return '<div class="rn-r' + (r.cmp ? '' : ' tail') + '" data-tip="' + esc(tip) + '"><span>' + esc(r.label) + '</span><span class="rn-bar"><i data-mo="bar" style="width:' + pctW(w) + '"></i></span><b>' + runClock(r.pace_s) + '</b><span>' + (r.hr == null ? '—' : r.hr) + '</span></div>';
      }).join('') + '</div><p class="hint">Barra più lunga, km più veloce.' + (v.rows.some(function (r) { return !r.cmp; }) ? ' L\'ultimo pezzo corto non entra nei confronti.' : '') + '</p>';
    } else html += '<p class="empty">— ' + esc(off && list[i].strava == null ? 'Strava è spento: niente km per km.' : why.rows) + '</p>';
    html += '</div><div><h4 class="gy-h">Tempo nelle zone</h4>';
    if (v.zones) {
      html += '<div class="rn-zn" data-tips role="group" aria-label="Tempo nelle zone di battito">' + v.zones.map(function (s, z) {
        return '<div class="rn-r" data-tip="' + esc('Zona ' + (z + 1) + ': ' + runClock(s) + ' · ' + v.zonePct[z] + '% · ' + dm(v.date)) + '"><span>Z' + (z + 1) + '</span><span class="rn-bar"><i data-mo="bar" style="width:' + v.zonePct[z] + '%"></i></span><b>' + runClock(s) + '</b><span>' + v.zonePct[z] + '%</span></div>';
      }).join('') + '</div><p class="hint">Zone di battito da Garmin.</p>';
    } else html += '<p class="empty">— ' + esc(why.zones) + '</p>';
    return html + '</div></div></section>';
  }
  function trRunCard(td, d, t) {
    var r = td.run, s = r.session, h = r.habitId ? L.findHabit(state, r.habitId) : null;
    var runAt = trAt(d, r.habitId, TR_RUN_AT);
    var st = r.status, can = !!h && d <= t && !beforeStart(d) && (st === 'done' || st === 'missed' || st === 'pending');
    var eff = h ? effOf(h, d) : null;
    var meta = [];
    if (h && st) meta.push('<span class="tr-st st-' + esc(st) + '">' + esc(TR_ST[st] || st) + '</span>');
    if (eff && eff.source === 'strava') meta.push(autoBadge(eff));
    var hint = h ? autoHint(h, d, eff) : '';
    if (hint) meta.push(hint);
    var note = h ? L.noteOf(state, d, h.id) : '';
    if (note) meta.push('<span class="note-txt">' + ic('note') + ' ' + esc(note) + '</span>');
    var html = '<div class="tr-card tr-run st-' + esc(st || 'none') + '" data-area="' + esc(h ? h.area || 'none' : 'forza') + '"><div class="tr-card-h">' +
      (h ? habitIcon(h) : '<span class="hicon">' + I.habit('corsa') + '</span>') +
      '<div class="tr-card-t"><h4>Corsa</h4><b>' + (s ? esc(s.text) + (runAt ? ' <span class="muted">' + runAt + '</span>' : '') : (d === t ? 'Niente corsa oggi' : 'Niente corsa in questo giorno')) + '</b></div>' +
      (can ? trTick(h, d, st) : '') + '</div>';
    if (s && trPaces()) html += '<p class="tr-pace">' + esc(trPaces()).replace(/ · /g, '&nbsp;· ') + '</p>';
    if (r.actual && !r.extra) html += '<p class="tr-actual">' + ic('gym') + '<b>' + esc(trActualText(r.actual)) + '</b>' + (r.actual.count > 1 ? ' <span class="muted">(' + r.actual.count + ' corse)</span>' : '') + '</p>';

    var gr = r.garmin, grT = gr ? L.garminRunText(gr) : null, grZ = gr ? L.garminZonesText(gr) : null, grP = gr && !r.actual ? L.garminPlainRun(gr) : null;
    if (grP || grT || grZ) {
      html += '<div class="tr-garmin">' + ic('pulse') + '<span>' + (grP ? '<span class="muted">' + esc(grP) + '</span>' : '') +
        (grT ? '<span>' + esc(grT).replace(/ · /g, '&nbsp;· ') + '</span>' : '') + (grZ ? '<span class="muted">' + esc(grZ).replace(/ · /g, '&nbsp;· ') + '</span>' : '') + '</span></div>';
    }
    if (meta.length) html += '<div class="tr-meta">' + meta.join('<span class="sep">·</span>') + '</div>';
    if (!h) html += '<p class="hint">Qui solo il piano: l\'abitudine Corsa non è attiva.</p>';

    if (r.alt && can && st !== 'skipped' && (!note || note === TR_ALT_NOTE)) {
      var on = note === TR_ALT_NOTE;
      html += '<button class="btn btn-sm tr-alt' + (on ? ' on' : '') + '" data-act="a-alt"' + attr(h, d) + ' data-key="a-alt" aria-pressed="' + on + '">Gambe stanche: 30\' di camminata o bici</button>';
    }
    return html + '</div>';
  }

  function trMonthWord(st, d, t) { return st === 'pending' && d > t ? 'prevista' : TR_ST[st] || st; }
  function trMonthLabel(x, t) {
    var d = x.date, g = x.gym, r = x.run, s = r.session, p = [];
    var head = L.GIORNI[L.weekday(d)].slice(0, 3) + ' ' + (+d.slice(8, 10));
    if (x.st === 'off') return head + ': prima dell\'inizio';
    if (g && g.required) p.push('palestra ' + g.label + ' ' + trMonthWord(g.status, d, t));
    else if (g && d <= t && g.eff && g.eff.value === true) p.push('palestra fatta');
    if (x.runPrivate) {  }
    else if (s && r.status && r.status !== 'notRequired') p.push('corsa ' + s.short + ' ' + trMonthWord(r.status, d, t));
    else if (r.actual && d <= t) p.push('corsa ' + (r.extra ? 'extra ' : '') + r.actual.min + '\' fatta');

    if (x.vacation && !p.some(function (q) { return / in vacanza$/.test(q); })) p.push('in vacanza');
    return head + ': ' + (p.length ? p.join(', ') : 'riposo');
  }
  function trMonthCard(ym, t) {
    var tm = L.trainingMonth(state, ym, t);
    if (!tm) return '';
    var prevM = L.addMonths(ym, -1), nextM = L.addMonths(ym, 1);
    var canPrev = trMonthOk(prevM), canNext = trMonthOk(nextM);
    var html = '<section class="card tr-month" data-key="tr-month"><div class="tr-head">' +
      '<button class="btn btn-icon" data-act="a-month" data-month="' + prevM + '" data-key="a-mprev" aria-label="Mese precedente"' + (canPrev ? '' : ' disabled') + '>' + ic('chevL') + '</button>' +
      '<div class="tr-title"><h3>' + ic('cal') + 'Mese · ' + esc(L.monthIT(ym)) + '</h3></div>' +
      '<button class="btn btn-icon" data-act="a-month" data-month="' + nextM + '" data-key="a-mnext" aria-label="Mese successivo"' + (canNext ? '' : ' disabled') + '>' + ic('chevR') + '</button></div>';
    var cells = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(function (w) { return '<span class="tm-wd" aria-hidden="true">' + w + '</span>'; });
    for (var i = 0; i < tm.first; i++) cells.push('<span class="tm-pad" aria-hidden="true"></span>');
    tm.days.forEach(function (x) {
      var dd = x.date, off = x.st === 'off' || dd > t, lbl = trMonthLabel(x, t);
      cells.push('<button class="tm-day st-' + x.st + (dd === t ? ' today' : '') + (dd === ui.aDate ? ' sel' : '') + '" data-act="' + (off ? 'noop' : 'a-day') +
        '" data-date="' + dd + '" data-key="a-mcell:' + dd + '"' + (off ? ' disabled' : '') + (dd === ui.aDate ? ' aria-current="date"' : '') +
        ' aria-label="' + esc(lbl) + '" title="' + esc(lbl) + '"><span class="tm-c">' + (+dd.slice(8, 10)) + '</span></button>');
    });
    html += '<div class="tm-grid" role="group" aria-label="Giorni di ' + esc(L.monthIT(ym)) + '">' + cells.join('') + '</div>';
    html += '<div class="tm-leg" aria-hidden="true">' + [['done', 'Fatto'], ['part', 'Metà'], ['missed', 'Mancato'], ['planned', 'Previsto']].map(function (k) {
      return '<span><i class="tm-k st-' + k[0] + '"></i>' + k[1] + '</span>';
    }).join('') + '</div>';
    var sum = [tm.sessions + (tm.sessions === 1 ? ' allenamento' : ' allenamenti') + (tm.planned ? ' su ' + tm.planned + (tm.planned === 1 ? ' previsto' : ' previsti') : '')];
    sum.push(tm.activeDays + (tm.activeDays === 1 ? ' giorno attivo' : ' giorni attivi'));
    if (tm.minutesOk && tm.minutes > 0) sum.push(L.durText(tm.minutes));
    if (tm.prev && tm.prev.tracked) {
      var pm = L.MESI[+tm.prev.ym.slice(5, 7) - 1], sp = tm.prev.samePeriod;
      var cmp = ' rispetto ' + (sp ? 'allo stesso periodo di ' : 'a ') + pm;
      sum.push(tm.delta > 0 ? '+' + tm.delta + cmp : tm.delta < 0 ? '−' + (-tm.delta) + cmp : 'come ' + (sp ? 'lo stesso periodo di ' : '') + pm);
    }
    html += '<p class="tr-sum tm-sum">' + sum.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('<span class="sep" aria-hidden="true">·</span>') + '</p>';
    return html + '</section>';
  }
  function trWeekCard(key, t) {
    var tw = L.trainingWeek(state, key, t);
    if (!tw.from) return '';
    var lo = minDay(), hiKey = weekOf(t), endKey = weekOf(L.addDays(L.trainingPlanStart(state), 7 * L.RUN_PLAN.length - 1));
    if (endKey > hiKey) hiKey = endKey;
    var prevK = weekOf(L.addDays(tw.from, -7)), nextK = weekOf(L.addDays(tw.from, 7));
    var canPrev = !lo || L.addDays(tw.from, -1) >= lo, canNext = nextK <= hiKey;
    var html = '<section class="card tr-week" data-key="tr-week"><div class="tr-head">' +
      '<button class="btn btn-icon" data-act="a-week" data-week="' + prevK + '" data-key="a-wprev" aria-label="Settimana precedente"' + (canPrev ? '' : ' disabled') + '>' + ic('chevL') + '</button>' +
      '<div class="tr-title"><h3>' + I.game('fare') + 'Settimana ' + esc(rangeIT(tw.from, tw.to)) + '</h3><p>' + trWeekTag(tw.week) + '</p></div>' +
      '<button class="btn btn-icon" data-act="a-week" data-week="' + nextK + '" data-key="a-wnext" aria-label="Settimana successiva"' + (canNext ? '' : ' disabled') + '>' + ic('chevR') + '</button></div>';
    html += '<div class="tr-days" role="group" aria-label="Giorni della settimana">' + tw.days.map(function (x) {
      var dd = x.date, off = dd > t || (lo && dd < lo), g = x.gym, s = x.run.session;
      var ppl = g && g.required ? g.label : '—', run = trShowRun(s, x.run.status) ? s.short : '—';
      var gs = g ? g.status : 'notRequired', rs = x.run.status || 'none';
      var lbl = L.GIORNI[L.weekday(dd)] + ' ' + (+dd.slice(8, 10)) + ': palestra ' + (g && g.required ? g.label + ' ' + (TR_ST[gs] || gs) : 'riposo') +
        ', corsa ' + (s ? s.short + (x.run.status ? ' ' + (TR_ST[rs] || rs) : '') : 'no');
      return '<button class="tr-cell' + (dd === ui.aDate ? ' sel' : '') + (dd === t ? ' today' : '') + (x.vacation ? ' vac' : '') + '" data-act="' + (off ? 'noop' : 'a-day') + '" data-date="' + dd + '" data-key="a-cell:' + dd + '"' +
        (off ? ' disabled' : '') + ' aria-label="' + esc(lbl) + '" title="' + esc(lbl) + '">' +
        '<span class="tr-wd">' + L.GIORNI_BREVI[L.weekday(dd)] + ' ' + (+dd.slice(8, 10)) + '</span><span class="tr-ppl">' + esc(ppl) + '</span>' +
        '<span class="tr-crun">' + esc(run) + '</span><span class="tr-dots"><i class="tr-dot st-' + esc(g && g.required ? gs : 'none') + '"></i><i class="tr-dot st-' + esc(s ? rs : 'none') + '"></i></span></button>';
    }).join('') + '</div>';
    var x = tw.run;
    var runLine = !x.planned && !x.done ? 'Corsa: niente in programma' : 'Corsa: ' + L.runWeekText(x);
    html += '<div class="tr-sum"><span>' + esc(runLine) + '</span><span>Palestra: ' + tw.gym.done + '/' + tw.gym.req + '</span>' +
      '<button class="btn btn-sm" data-act="a-open" data-date="' + ui.aDate + '" data-key="a-open">Apri in Oggi</button></div>';

    var gs2 = [], upTo = tw.to > t ? t : tw.to;
    try {
      var imT = L.intensityText(L.intensityWeek(state, key)), ldT = L.loadText(L.trainingLoad(state, upTo)), zw = L.runZonesWeek(state, key);
      if (imT) gs2.push(imT);
      if (ldT) gs2.push(ldT);
      if (zw && typeof zw.easyPct === 'number') gs2.push('Corse: ' + zw.easyPct + '% del tempo in zona 1-2 (facile)');
    } catch (e) { gs2 = []; }
    if (gs2.length) html += '<div class="tr-sum tr-sum-g">' + gs2.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</div>';
    return html + '</section>';
  }
  function trPlanCard(t) {
    var pp = L.runPlanProgress(state, t), n = L.RUN_PLAN.length;
    var html = '<section class="card tr-plan" data-key="tr-plan"><h3>' + I.habit('corsa') + ' Piano di corsa</h3>';
    if (pp.phase === 'piano') {
      html += '<div class="tr-prog"><b>Settimana ' + pp.current + ' di ' + n + '</b>' + (pp.weeks[pp.current - 1].deload ? ' <span class="tag tr-deload">scarico</span>' : '') +
        '<div class="bar bar-area tr-bar" data-area="forza" role="progressbar" aria-label="Piano di corsa" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + pp.current + '"><i style="width:' + pctW(pp.current / n) + '"></i></div></div>';
    } else if (pp.phase === 'prima') {
      var dd = L.diffDays(t, pp.planStart);
      html += '<p class="tr-prog"><b>Parte ' + (dd === 1 ? 'domani' : 'lunedì ' + trDM(pp.planStart) + ' (tra ' + dd + ' giorni)') + '</b></p>';
    } else {
      html += '<p class="tr-prog"><b>Mantenimento</b> <span class="muted">dal ' + dmy(L.addDays(pp.planStart, 7 * n)) + '</span></p>';
      var rows = '';
      for (var i = 3; i >= 0; i--) {
        var w = L.trainingWeek(state, weekOf(L.addDays(t, -7 * i)), t);

        rows += '<li>' + esc(rangeIT(w.from, w.to)) + ': ' + esc(L.runWeekText(w.run)) + '</li>';
      }
      html += '<ul class="tr-maint">' + rows + '</ul>';
    }
    html += '<table class="tr-table"><thead><tr><th>Sett.</th><th>Date</th><th>Mar</th><th>Gio</th><th>Dom</th><th>Minuti</th></tr></thead><tbody>' +
      pp.weeks.map(function (w) {
        return '<tr class="' + (w.n === pp.current ? 'cur' : '') + '"><td>' + w.n + (w.deload ? ' <span class="tag tr-deload">scarico</span>' : '') + '</td>' +
          '<td>' + L.shortIT(w.from) + '–' + L.shortIT(w.to) + '</td>' + w.cells.map(function (c) {
            var sym = c.status === 'done' ? '✓' : c.status === 'missed' ? '✗' : '·';
            return '<td class="tr-pc st-' + esc(c.status || 'none') + '" title="' + esc(L.shortIT(c.date) + (c.session ? ': ' + c.session.text : '')) + '"><b>' + sym + '</b> ' + esc(c.session ? c.session.short : '') + '</td>';
          }).join('') + '<td class="tr-min">' + w.doneMin + '/' + w.plannedMin + '\'</td></tr>';
      }).join('') + '</tbody></table>';
    var tt = pp.totals;
    html += '<p class="tr-tot">Fino a oggi: ' + tt.runsDone + '/' + tt.runsPlanned + ' uscite · ' + tt.doneMin + '\' su ' + tt.plannedMin + '\' · ' + esc(trKm(tt.km)) + '</p>';
    return html + '</section>';
  }
  function trEventCard(t) {
    var ev = L.nextTrainingEvent(state, t);
    if (!ev) return '';
    var dd = L.diffDays(t, ev.date), when = dd === 0 ? 'oggi' : dd === 1 ? 'domani' : 'tra ' + dd + ' giorni';
    var extra = ev.replaces ? 'al posto di ' + ev.replaces : '';
    return '<section class="card tr-event" data-key="tr-event"><h3>' + ic('trophy') + ' Prossimo evento</h3><p><b>' + esc(ev.title) + '</b> · ' +
      L.GIORNI[L.weekday(ev.date)].slice(0, 3) + ' ' + trDM(ev.date) + ' · ' + when + (extra ? ' <span class="muted">(' + esc(extra) + ')</span>' : '') + '</p></section>';
  }
  function trRulesCard() {
    return '<details class="card tr-rules"><summary>Regole</summary><ul>' +
      (trPaces() ? '<li>Ritmi: ' + esc(trPaces()) + '.</li>' : '') +
      '<li>Mai corsa nel giorno Legs.</li>' +
      '<li>Con le gambe molto doloranti: 30\' di camminata veloce o bici al posto della corsa.</li>' +
      '<li>Qualsiasi corsa su Strava (' + esc((L.STRAVA_RUN_TYPES || []).join(', ')) + ') nel giorno spunta la Corsa. Camminata e bici no.</li></ul></details>';
  }

  function trAlt(d, id, anchor) {
    var h = L.findHabit(state, id); if (!h || !L.isYmd(d) || d > ui.today || beforeStart(d)) return;
    var note = L.noteOf(state, d, id), key = d + '|' + id;
    if (note && note !== TR_ALT_NOTE) return;
    ui.fxAnchor = anchor;
    if (note === TR_ALT_NOTE) {

      var prev = ui.trAltPrev && ui.trAltPrev.key === key ? ui.trAltPrev.v : null;
      ui.trAltPrev = null;
      L.setNote(state, d, id, null);
      setVal(d, id, prev == null ? null : prev);
      playSound('uncheck');
      return;
    }
    var v = L.value(state, d, id);
    ui.trAltPrev = { key: key, v: v === undefined ? null : v };
    L.setNote(state, d, id, TR_ALT_NOTE);
    setVal(d, id, true);
    playSound('check');
  }

  function setPlanStart(v, el) {
    var typing = !!el && document.activeElement === el;
    if (L.isRealYmd(v)) {
      var old = L.trainingPlanStart(state);
      state.settings.training = { planStart: v };
      var nv = L.trainingPlanStart(state);
      state.settings.training.planStart = nv;
      if (nv !== old) { if (ui.planFrom == null) ui.planFrom = old; save(); }
    }
    if (!typing) commitPlanStart();
  }
  function commitPlanStart() {
    var old = ui.planFrom, nv = L.trainingPlanStart(state);
    ui.planFrom = null;
    if (old == null || nv === old) { queueRender(); return; }
    changed(null);
    var from = nv < old ? nv : old;
    for (var d = ui.today, i = 0; d >= from && i < TOUCH_MAX; d = L.addDays(d, -1), i++) scheduleVault(d);
  }
  function trainingSection() {
    var ps = L.trainingPlanStart(state), n = L.RUN_PLAN.length;
    return '<div class="set-section" id="set-allenamento"><h3>' + ic('gym') + ' Allenamento</h3><div class="card"><div class="rowline">' +
      '<label class="grow" for="setPlan">Inizio del piano di corsa<small>' + n + ' settimane, poi mantenimento dal ' + dmy(L.addDays(ps, 7 * n)) + '</small></label>' +
      '<input type="date" id="setPlan" data-act="plan-start" data-key="plan-start" value="' + esc(ps) + '" aria-label="Inizio del piano di corsa"></div>' +
      '<p class="hint">La data va al lunedì della sua settimana. Il piano è un esempio generico: qui si sposta solo l\'inizio, le settimane si cambiano in web/logic.js (RUN_PLAN). I giorni sono quelli dell\'abitudine Corsa: l\'ultimo della settimana è il lungo.</p></div></div>';
  }

  function smoothPath(pts, lo, hi) {
    var cl = function (v) { return lo == null ? v : Math.max(lo, Math.min(hi, v)); };
    if (pts.length < 2) return '';
    var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      var c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
      var mn = Math.min(p1[1], p2[1]), mx = Math.max(p1[1], p2[1]);
      c1y = Math.max(mn, Math.min(mx, c1y)); c2y = Math.max(mn, Math.min(mx, c2y));
      d += 'C' + c1x.toFixed(1) + ' ' + cl(c1y).toFixed(1) + ' ' + c2x.toFixed(1) + ' ' + cl(c2y).toFixed(1) + ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
    }
    return d;
  }
  function tile(num, lbl, icon, cls) {
    return '<div class="kpi' + (cls ? ' ' + cls : '') + '">' + (icon ? '<span class="kpi-ic">' + ic(icon) + '</span>' : '') + '<div><div class="kpi-num">' + num + '</div><div class="kpi-lbl">' + lbl + '</div></div></div>';
  }

  function renderAndamento() {
    var t = ui.today, ym = t.slice(0, 7), md = L.monthDays(ym);
    var active = state.habits.filter(function (h) { return !h.archived && (!h.end || h.end >= L.addDays(t, -29)); });
    var skippedMonth = 0, d30 = 0, r30 = 0;
    active.forEach(function (h) {
      if (!L.isScored(h)) return;
      var c = L.countRange(state, h, md[0], md[md.length - 1], t);
      skippedMonth += c.skipped || 0;
      var c30 = L.countRange(state, h, L.addDays(t, -29), t, t);
      d30 += c30.done; r30 += c30.req;
    });
    var full = L.fullDays(state, md[0], md[md.length - 1], t);
    var html = reviewTabHead(t) + faseCard(t) + '<div class="tiles">' +
      tile(game.streak, 'serie attuale · migliore ' + game.bestStreak, 'flame', 'fl') +
      tile(full.full, (full.full === 1 ? 'giornata piena in ' : 'giornate piene in ') + esc(L.MESI[+ym.slice(5) - 1]), 'star', 'gold') +
      tile(r30 ? Math.round(d30 / r30 * 100) + '%' : '–', 'fatto negli ultimi 30 giorni', 'chart') +
      tile(skippedMonth, (skippedMonth === 1 ? 'saltata' : 'saltate') + ' questo mese', 'skip') +
      tile(game.comebacks, 'riprese «mai due volte»', 'comeback') + '</div>';
    html += weekReviewCard();
    html += schemiCard();

    html += '<div class="card"><h3>' + ic('flame') + ' Serie e percentuali</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Abitudine</th><th>Serie</th><th>Migliore</th><th>Ultimi 7 giorni</th><th>Ultimi 30 giorni</th></tr></thead><tbody>';
    active.forEach(function (h) {
      if (h.type === 'rating') {
        var a7 = L.avgRange(state, h.id, L.addDays(t, -6), t), a30 = L.avgRange(state, h.id, L.addDays(t, -29), t);
        html += '<tr><td><span class="hn-in">' + habitIcon(h, 'sm') + esc(h.name) + ' <span class="muted">(media)</span></span></td><td>–</td><td>–</td><td>' +
          (a7.n ? L.fmtNum(Math.round(a7.avg * 10) / 10) + '/5' : '–') + '</td><td>' + (a30.n ? L.fmtNum(Math.round(a30.avg * 10) / 10) + '/5' : '–') + '</td></tr>';
        return;
      }
      var c7 = L.countRange(state, h, L.addDays(t, -6), t, t), c30 = L.countRange(state, h, L.addDays(t, -29), t, t);
      var cur = L.habitStreak(state, h, t), best = L.bestStreak(state, h, t);
      html += '<tr class="' + hueOf(h) + '"><td><span class="hn-in">' + habitIcon(h, 'sm') + esc(h.name) + (h.type === 'avoid' ? ' <span class="muted">(da evitare)</span>' : '') + '</span></td>' +
        '<td>' + (cur ? '<span class="streak-txt">' + ic('flame') + cur + '</span>' : '0') + '</td><td>' + best + '</td>' +
        '<td>' + pctCell(c7) + '</td><td>' + pctCell(c30) + '</td></tr>';
    });
    html += '</tbody></table></div></div>';

    html += autoBlocks();

    var sv = stravaCard();
    html += '<div class="cols">' + sv + '<div class="card"><h3>' + iconFor('studio', 'h') + ' Ore di studio per settimana</h3>' + studyChart(!sv) + '</div></div>';
    html += '<div class="cols">';
    html += '<div class="card" data-sec="peso"><h3>' + iconFor('peso', 'kg') + ' Peso</h3>' + weightChart() + '</div>';
    html += '<div class="an-col"><div class="card"><h3>' + iconFor('girovita', 'cm') + ' Girovita</h3>' + waistBlock() + '</div>';
    html += '<div class="card"><h3>' + ic('star') + ' Giornate piene</h3>' + fullDaysBlock() + '</div></div>';
    html += '</div>';
    var nw = '';
    try { nw = FU.weeklyCard(foodCtx()); } catch (e) { console.error('Nutrizione in Andamento', e); }
    if (nw) html += nw;
    html += '<div class="card"><h3>' + ic('troppo') + ' Quando cedi</h3><p class="hint" style="margin-top:-4px">Riuscita per giorno della settimana negli ultimi 90 giorni (solo i giorni richiesti; saltati e vacanze esclusi).</p><div class="wd-grid">' + weekdayCards() + '</div></div>';
    html += medalStrip();
    return html;
  }

  function faseCard(t) {
    var v, p, G = L.normGoals(state.goals).fisico;
    try { v = L.faseView(state, t); p = L.faseProposal(state, t); } catch (e) { console.error('AB.faseView', e); return ''; }
    function sn(x, dec) { return (x < 0 ? '−' : x > 0 ? '+' : '') + L.fmtNum(Math.abs(x), dec); }
    var head = '<h3 id="faseTitle" tabindex="-1" data-key="fase-title">' + I.game('obiettivi') + '<span>Fase, ' + v.kind + '</span><span class="fa-when">' + dm(v.from) + ' – ' + dm(v.to) + (v.started && !v.closed ? ', giorno ' + v.giorno : '') + '</span></h3>';
    var html = '<section class="card fase" id="fase" data-sec="fase" aria-labelledby="faseTitle">' + head + '<p class="v-verdict">' + esc(v.verdetto.text) + '</p>';
    if (!v.started) return html + '<p class="fa-first">Quel giorno pesati e misura il girovita.</p></section>';
    if (v.closed && !p.key && !p.reason) return html + '</section>';
    function row(label, val, note, inner) {
      return '<div class="fa-row"><span class="fa-l">' + label + '</span><span class="fa-v"><b>' + esc(val) + '</b>' + (note ? '<span>' + esc(note) + '</span>' : '') + '</span>' + (inner ? '<span class="fa-in">' + inner + '</span>' : '') + '</div>';
    }
    var W = v.girovita, P = v.peso, F0 = v.forza, S = v.sedute, B = v.bilancio, wh = L.waistHabit(state), can = !!wh && !wh.private, save = function (act, label) {
      return '<button class="btn btn-sm" data-act="' + act + '" data-key="' + act + '" aria-label="' + label + '">Salva</button>';
    };

    function faseLiftText(p, r, p2, r2) {
      function one(a, b) {
        var x = [a ? { t: L.liftText({ pancaKg: a.pancaKg, pancaReps: a.pancaReps, rumenoKg: null }), d: a.date } : null,
          b ? { t: L.liftText({ pancaKg: null, rumenoKg: b.rumenoKg }), d: b.date } : null].filter(Boolean);
        if (x.length === 2 && x[0].d === x[1].d) return x[0].t + ', ' + x[1].t + ' il ' + dm(x[0].d);
        return x.map(function (y) { return y.t + ' il ' + dm(y.d); }).join(', ');
      }
      var first = one(p, r), last = p2 || r2 ? one(p2, r2) : first;
      return first === last ? first : first + ', poi ' + last;
    }
    var goalW = v.target == null ? '' : ', obiettivo ' + sn(v.target) + ' cm entro il ' + dm(G.to);
    html += '<div class="fa-rows">' + row('Girovita', W.lastDate == null ? '—' : W.state === 'base' && !W.delta ? L.fmtNum(W.base) + ' cm' : sn(W.delta) + ' cm',
      !can ? 'l\'abitudine Girovita non c\'è o è privata' : W.perso ? 'una misura sola, non si confronta con l\'inizio della fase' : W.lastDate == null ? 'nessuna misura dal ' + dm(G.from) + goalW
        : (W.state === 'base' ? 'base presa il ' + dm(W.baseDate) : W.state === 'indietro' ? 'indietro, oggi sarebbero ' + sn(W.atteso, 1) : (v.target == null ? '' : 'in tempo, ') + 'ultima il ' + dm(W.lastDate)) + goalW,
      can && !W.perso ? dIn('fa.waist', 'fase-waist', '', 'Girovita di oggi in cm', { mode: 'decimal', cls: 'n', max: 5, ph: 'cm' }) + save('fase-waist', 'Salva il girovita di oggi') : '');
    if (B) html += row('Peso', B.peso == null ? '—' : sn(B.peso) + ' kg', B.peso == null ? 'mancano le pesate della prima o dell\'ultima settimana' : 'dalla prima all\'ultima settimana') +
      row('Forza', B.forza || '—', faseLiftText(B.panca && B.panca.a, B.rumeno && B.rumeno.a, B.panca && B.panca.b, B.rumeno && B.rumeno.b) || 'nessun carico scritto') +
      row('Sedute', B.sedute == null ? '—' : L.fmtNum(Math.round(B.sedute * 10) / 10) + ' a settimana', 'in media, obiettivo ' + S.goal);
    else {
      html += row('Peso', P.ritmo == null ? (P.media == null ? '—' : L.fmtNum(P.media, 1) + ' kg') : sn(P.ritmo, 2) + ' kg a settimana',
        (P.media == null ? (t < L.addDays(G.from, 6) ? 'prima media il ' + dm(L.addDays(G.from, 6)) + ' con almeno 3 pesate' : (P.n === 1 ? '1 pesata' : P.n + ' pesate') + ' negli ultimi 7 giorni, ne servono 3') :
          P.ritmo == null ? 'media di 7 giorni, ' + (t < P.dal ? 'il ritmo dal ' + dm(P.dal) : 'manca quella di due settimane fa') : 'media di 7 giorni ' + L.fmtNum(P.media, 1) + ' kg') + ', obiettivo ' + L.PHASES[v.kind].aim);

      var refs = [G.refs.pancaKg == null ? '' : refText(G.refs.pancaKg) + '×' + refText(G.refs.pancaReps), refText(G.refs.rumenoKg)].filter(Boolean).join(' e ');
      html += row('Forza', F0.state === 'calo' ? 'in calo' : F0.state || '—', (faseLiftText(F0.pancaLast, F0.rumenoLast) || 'nessun carico scritto') +
        (refs ? ', riferimento ' + refs : '') + (F0.ask ? '. Da scrivere adesso' : ''),
        '<span class="fa-lift">panca' + dIn('fa.pkg', 'fase-lift', '', 'Panca, chili', { mode: 'decimal', cls: 'n', max: 6, ph: 'kg' }) + '×' + dIn('fa.prep', 'fase-lift', '', 'Panca, ripetizioni', { mode: 'numeric', cls: 'n sm', max: 2, ph: 'rip' }) + '</span>' +
        '<span class="fa-lift">rumeno' + dIn('fa.rkg', 'fase-lift', '', 'Stacco rumeno, chili', { mode: 'decimal', cls: 'n', max: 6, ph: 'kg' }) + '</span>' + save('fase-lift', 'Salva i carichi di oggi'));
      html += row('Sedute', S.last ? S.last.done + ' su ' + S.goal : S.now ? S.now.done + ' in questa settimana' : '—',
        !S.now ? 'l\'abitudine palestra non c\'è o è privata' : S.last ? 'la settimana scorsa, ' + (S.last.legs ? 'con Legs' : 'senza Legs') + (S.state === 'sotto' ? ', sotto il minimo di ' + S.last.min : '') + '; ' + S.now.done + ' in questa'
          : 'la prima settimana che conta è quella del ' + dm(L.addDays(G.from, 6 - (L.weekday(L.addDays(G.from, 6)) + 6) % 7)));
      var kt = L.kcalGoalText(L.kcalOn(state, t)), kn = L.kcalGoalText(L.kcalOn(state, L.addDays(t, 1)));
      if (!L.nutritionPrivate(state)) html += row('Kcal', kt, (kn !== kt ? 'da domani ' + kn : 'al giorno') + (p.reason && kn === kt ? ', nessuna proposta: ' + p.reason : ''));
    }
    if (B && p.reason) html += row('Fine fase', '—', p.reason);
    html += '</div>';
    if (ui.faseMsg) html += '<p class="pp-msg' + (ui.faseMsg.kind === 'err' ? ' err' : '') + '" role="status">' + esc(ui.faseMsg.text) + '</p>';
    if (p.key) html += '<div class="fa-ask"><span>' + esc(p.text) + '</span>' + ['Sì', 'No'].map(function (x, i) {
      return '<button class="btn btn-sm' + (i ? ' btn-ghost' : '') + '" data-act="' + (i ? 'fase-no' : 'fase-yes') + '" data-id="' + esc(p.key) + '" data-key="' + (i ? 'fase-no' : 'fase-yes') + '">' + x + '</button>';
    }).join('') + '</div>';
    return html + '</section>';
  }
  function faseErr(text) { ui.faseMsg = { kind: 'err', text: text }; render(); }

  function faseWaist() {
    var h = L.waistHabit(state), raw = String(draftOf('fa.waist', '')).trim(), x = L.parseNum(raw);
    if (!h || h.private) return;
    if (x == null || x < 40 || x > 200) { faseErr(raw ? 'Girovita: un numero in cm, da 40 a 200.' : 'Scrivi prima il girovita in cm.'); return; }
    x = roundTo(h, x);
    draftDrop('fa.waist'); ui.faseMsg = { kind: 'ok', text: 'Girovita di oggi: ' + L.fmtNum(x) + ' cm.' };
    setVal(ui.today, h.id, x); playSound('check');
  }
  function faseLifts() {
    function num(k) { var r = String(draftOf('fa.' + k, '')).trim(); return r ? { v: L.parseNum(r) } : null; }
    var a = num('pkg'), b = num('prep'), c = num('rkg');
    if (!a && !b && !c) { faseErr('Scrivi la panca (chili e ripetizioni) o il rumeno.'); return; }
    if (!a !== !b) { faseErr('Per la panca servono chili e ripetizioni.'); return; }
    var x = { pancaKg: a && a.v, pancaReps: b && b.v, rumenoKg: c && c.v }, o = L.normGoals({ fisico: { lifts: [Object.assign({ date: ui.today }, x)] } }).fisico.lifts[0];
    if (!o || (a && (o.pancaKg !== x.pancaKg || o.pancaReps !== x.pancaReps)) || (c && o.rumenoKg !== x.rumenoKg)) { faseErr('Carichi: da 1 a 400 kg, ripetizioni intere da 1 a 30.'); return; }
    var l = L.addLifts(state, x, ui.today);
    if (!l) return;
    ['fa.pkg', 'fa.prep', 'fa.rkg'].forEach(draftDrop);
    ui.faseMsg = { kind: 'ok', text: 'Carichi di oggi: ' + L.liftText(l) + '.' };
    changed(null); playSound('check');
  }
  function faseAnswer(key, yes) {
    var r = L.faseDecide(state, key, yes, ui.today);
    ui.faseMsg = { kind: r.ok ? 'ok' : 'err', text: r.said + '.' };
    if (r.ok) changed(null); else render();
    focusKey('fase-title');
  }

  function reviewTabHead(t) {
    var curK = weekOf(t), wxp = G.weekXp(game, curK), ws = L.weekSummary(state, curK, t), rt = L.reviewTarget(state, t);
    var head = tabHead('Andamento', 'ink', [
      { value: signed(wxp), label: 'XP questa settimana', sub: L.pctText(ws.totals.pct) + ' fatto' },
      { value: game.streak, label: game.streak === 1 ? 'giorno di serie' : 'giorni di serie', sub: 'migliore ' + game.bestStreak },
      { value: rt.done ? 'Sì' : 'No', label: rt.last ? 'riepilogo della settimana scorsa' : 'riepilogo della settimana',
        sub: rt.done ? 'scritto' : rt.last ? 'ancora vuoto' : 'domenica +20 XP' }],
      L.verdictReview(rt, ws, game.streak));
    if (rt.done) return head;
    return head + '<p class="th-act"><button class="btn btn-sm btn-primary" data-act="rv-open" data-week="' + esc(rt.key) + '" data-key="rv-open">' +
      ic('note') + (rt.last ? 'Scrivi il riepilogo della settimana scorsa' : 'Scrivi il riepilogo') + '</button></p>';
  }

  function weekReviewCard() {
    var t = ui.today, curK = weekOf(t), k = L.weekRange(ui.week) && ui.week <= curK ? ui.week : (ui.week = curK);
    var r = L.weekRange(k), prevK = weekOf(L.addDays(r.from, -7)), nextK = weekOf(L.addDays(r.from, 7));
    var rv = (state.reviews && state.reviews[k]) || {}, ws = L.weekSummary(state, k, t), wxp = G.weekXp(game, k), tp = ws.totals.pct;
    var cur = k === curK ? L.reviewModel(state, t, Date.now()) : null, sug = (cur && cur.suggested) || {}, sc = sug.closed || [], ss = sug.slipped || [];
    var pr = Array.isArray(rv.priorities) ? rv.priorities : [];
    function field(f, label, value, ph) {
      return '<label class="o-field"><span>' + label + '</span><textarea rows="2" data-act="rv" data-f="' + f + '" data-week="' + k + '" data-key="wr:' + f + '" placeholder="' + esc(ph) + '">' + esc(value || '') + '</textarea></label>';
    }
    var html = '<section class="card wr-card" id="week-review" aria-labelledby="wrTitle"><div class="wr-head">' +
      '<button class="btn btn-icon" data-act="prevw" data-week="' + prevK + '" data-key="prevw" aria-label="Settimana precedente">' + ic('chevL') + '</button>' +
      '<div class="wr-title"><h3 id="wrTitle">Revisione della settimana</h3><p>' + esc(rangeIT(r.from, r.to)) + (k === curK ? ', in corso' : '') + '</p></div>' +
      '<button class="btn btn-icon" data-act="nextw" data-week="' + nextK + '" data-key="nextw" aria-label="Settimana successiva"' + (k >= curK ? ' disabled' : '') + '>' + ic('chevR') + '</button>' +
      (k !== curK ? '<button class="btn btn-sm btn-ghost" data-act="thisw" data-key="thisw">Questa settimana</button>' : '') +
      '<p class="wr-stats"><span><b>' + L.pctText(tp) + '</b> fatto</span><span><b>' + ws.fullDays.full + '</b> ' + (ws.fullDays.full === 1 ? 'giornata piena' : 'giornate piene') + '</span>' +
      '<span><b class="' + (wxp > 0 ? 'gain' : wxp < 0 ? 'loss' : '') + '">' + signed(wxp) + '</b> XP</span></p></div>' +
      '<div class="wr-grid"><label class="o-field wr-answer"><span>Cosa cambi la prossima settimana?</span>' +
      '<textarea class="review" rows="3" data-act="review" data-week="' + k + '" data-key="review" placeholder="Una cosa concreta: per esempio «preparo lo zaino la sera prima»." aria-label="Cosa cambi la prossima settimana?">' + esc(rv.answer || '') + '</textarea>' +
      '<small class="hint">' + (rv.answer ? ic('check') + ' Salvata. ' : '') + 'Vale +20 XP la domenica e va nella nota settimanale del vault.</small></label>' +
      field('closed', 'Cosa hai chiuso', rv.closed, sc.length ? sc.join(', ') : 'Le cose fatte') +
      field('slipped', 'Cosa è slittato', rv.slipped, ss.length ? ss.join(', ') : 'Niente in ritardo') +
      field('why', 'Perché', rv.why, 'Una riga basta') +
      '<div class="o-prio"><span>Le 3 priorità della settimana dopo</span>';
    for (var i = 0; i < 3; i++) {
      html += '<input type="text" data-act="rv-p" data-i="' + i + '" data-week="' + k + '" data-key="wr-p:' + i + '" maxlength="120" value="' + esc(pr[i] || '') +
        '" placeholder="Priorità ' + (i + 1) + '" aria-label="Priorità ' + (i + 1) + '">';
    }
    html += '</div></div>';
    if (cur && (sc.length || ss.length)) html += '<button class="btn btn-sm btn-ghost" data-act="rv-fill" data-week="' + k + '" data-key="wr-fill">Usa le proposte</button>';
    return html + '</section>';
  }

  function autoBlocks() {
    var a = L.autoOf(state) || {}, html = '';
    var series = [];
    if (a.garmin) { try { series = trimLead(garminSeries30(), garminHas, 14); } catch (e) { series = []; } }

    if (a.garmin) html += longevityCard();
    if (series.length) html += sleepBlock(series);

    var body = '';
    if (series.length) {
      body = bodyCard('pulse', 'FC a riposo', series, 'restingHr', 'line', 'bpm') +
        bodyCard('steps', 'Passi', series, 'steps', 'bar', '') + bodyCard('battery', 'Body Battery', series, 'bb', 'range', '');
    }

    if (a.garmin) {
      try { body += hrvCard(series) + imCard() + vo2Card(); } catch (e) { console.error('Andamento Garmin', e); }
    }
    if (body) html += '<div class="cols cols3">' + body + '</div>';
    return html;
  }

  function garminSeries30() {
    var from = L.addDays(ui.today, -29), ser = L.garminSeries(state, from, ui.today) || [], hs = L.garminHealthSeries(state, from, ui.today) || [], vo = {};
    (L.garminVo2Series(state, from, ui.today) || []).forEach(function (p) { vo[p.date] = p.value; });
    return ser.map(function (p, i) {
      var h = hs[i] && hs[i].date === p.date ? hs[i] : {}, o = {};
      for (var k in p) o[k] = p[k];
      o.hrv = typeof h.hrv === 'number' ? h.hrv : null; o.hrvLow = typeof h.hrvLow === 'number' ? h.hrvLow : null;
      o.hrvHigh = typeof h.hrvHigh === 'number' ? h.hrvHigh : null; o.imMod = typeof h.imMod === 'number' ? h.imMod : null;
      o.vo2 = typeof vo[p.date] === 'number' ? vo[p.date] : null;
      return o;
    });
  }

  function longTile(lbl, num, note) {
    return '<div class="mtile"><span>' + esc(lbl) + '</span><b>' + esc(num) + '</b>' + (note ? '<span>' + esc(note) + '</span>' : '') + '</div>';
  }
  function signedNum(x) { return (x < 0 ? '−' : '+') + L.fmtNum(Math.abs(x), 1); }
  function longevityCard() {
    var m;
    try { m = L.longevityModel(state, ui.today); } catch (e) { m = null; }
    if (!m || !m.show) return '';
    var tiles = [], tip = '';
    if (m.vo2) tiles.push(longTile('VO2max (corsa)', L.fmtNum(m.vo2.value, 1),
      m.vo2.delta != null ? m.vo2.word + ': ' + signedNum(m.vo2.delta) + ' in 90 giorni' : m.vo2.word + (m.vo2.source === 'corsa' ? ' (dall\'ultima corsa)' : '')));
    if (m.fitness) {
      tiles.push(longTile('Età fitness', L.fmtNum(m.fitness.age, 1), typeof m.fitness.chrono === 'number' ? 'hai ' + Math.round(m.fitness.chrono) + ' anni' : ''));
      if (m.fitness.tip) tip = m.fitness.tip;
    }
    if (m.rhr) tiles.push(longTile('FC a riposo', String(m.rhr.avg7), 'media 7 giorni' + (m.rhr.word ? ' · ' + m.rhr.word + ' rispetto al mese' : '')));
    if (m.hrv) {
      var band = typeof m.hrv.low === 'number' && typeof m.hrv.high === 'number' ? Math.round(m.hrv.low) + '–' + Math.round(m.hrv.high) : '';
      tiles.push(longTile('HRV notturna', Math.round(m.hrv.value) + ' ms', m.hrv.word ? m.hrv.word + (band ? ' (' + band + ')' : '') : band ? 'fascia normale ' + band : ''));
    }
    if (m.im) tiles.push(longTile('Minuti intensi', m.im.total + '/' + m.im.goal, 'questa settimana · OMS 150–300, i vigorosi contano doppio'));

    if (m.sleep) tiles.push(longTile('Sonno ' + (m.sleep.word || 'regolare'), '±' + m.sleep.sdBed + ' min',
      'orario di letto, ' + m.sleep.n + ' notti' + (typeof m.sleep.meanHours === 'number' ? ' · ' + L.fmtNum(m.sleep.meanHours, 1) + ' h di media' : '')));
    return '<div class="card auto-card garmin longevita" data-key="longevita"><h3>' + ic('pulse') + ' Longevità <span class="tag auto garmin">Garmin</span></h3>' +
      '<p class="hint lg-hint">Pochi numeri che contano a lungo termine. Dati Garmin.</p><div class="mini-tiles">' + tiles.join('') + '</div>' +
      (tip ? '<p class="hint">' + esc(tip) + '</p>' : '') + '</div>';
  }

  function hrvCard(ser) {
    var got = ser.filter(function (p) { return typeof p.hrv === 'number'; });
    if (!got.length) return '';
    var W = cw('hrv', 331), H = 124, pl = 6, pr = 6, pt = 10, pb = 20, n = ser.length, bw = (W - pl - pr) / n;
    var all = [];
    ser.forEach(function (p) { ['hrv', 'hrvLow', 'hrvHigh'].forEach(function (k) { if (typeof p[k] === 'number') all.push(p[k]); }); });
    var lo = Math.min.apply(null, all) - 5, hi = Math.max.apply(null, all) + 5;
    var y = function (v) { return pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb); };
    var s = '<svg class="chart mini" data-cw="hrv" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="HRV notturna degli ultimi ' + n + ' giorni, con la fascia normale">';
    ser.forEach(function (p, i) {
      if (typeof p.hrvLow === 'number' && typeof p.hrvHigh === 'number' && p.hrvHigh >= p.hrvLow) {
        s += '<rect class="hrvband" x="' + (pl + i * bw).toFixed(1) + '" y="' + y(p.hrvHigh).toFixed(1) + '" width="' + (bw + 0.4).toFixed(1) + '" height="' + Math.max(1, y(p.hrvLow) - y(p.hrvHigh)).toFixed(1) + '"/>';
      }
    });
    s += linePath(ser.map(function (p, i) { return typeof p.hrv === 'number' ? [pl + (i + 0.5) * bw, y(p.hrv)] : null; }), 'line hr');
    ser.forEach(function (p, i) {
      if (typeof p.hrv === 'number') s += '<circle class="pt-hr" cx="' + (pl + (i + 0.5) * bw).toFixed(1) + '" cy="' + y(p.hrv).toFixed(1) + '" r="2.2"><title>' + L.shortIT(p.date) + ': ' + Math.round(p.hrv) + ' ms' +
        (typeof p.hrvLow === 'number' && typeof p.hrvHigh === 'number' ? ' (norma ' + Math.round(p.hrvLow) + '–' + Math.round(p.hrvHigh) + ')' : '') + '</title></circle>';
    });
    s += axisDates(ser, W, H, pl, pr) + '</svg>';
    var last = got[got.length - 1], a7 = avgOf(ser.slice(-7).map(function (p) { return p.hrv; })), w = L.hrvWord(last);
    return '<div class="card auto-card body c-sonno"><h3>' + ic('moon') + ' HRV notturna</h3><div class="body-num"><b>' + Math.round(last.hrv) + '</b><span>ms · ' + L.shortIT(last.date) + (w ? ' · ' + esc(w) : '') + '</span></div>' + s +
      '<p class="hint">Banda: la tua fascia normale' + (a7 == null ? '' : ' · media 7 giorni ' + Math.round(a7) + ' ms') + '</p></div>';
  }

  function imCard() {
    var cur = L.weekRange(weekOf(ui.today)).from, weeks = [], any = false;
    for (var i = 7; i >= 0; i--) {
      var k = weekOf(L.addDays(cur, -7 * i)), w = null;
      try { w = L.intensityWeek(state, k); } catch (e) { w = null; }
      if (w) any = true;
      weeks.push({ key: k, w: w });
    }
    if (!any) return '';
    var ref = L.IM_WEEK && L.IM_WEEK.min || 150, W = cw('im', 331), H = 124, pl = 6, pr = 26, pt = 14, pb = 20, bw = (W - pl - pr) / weeks.length;
    var max = Math.max.apply(null, weeks.map(function (x) { return x.w ? x.w.total : 0; }).concat([ref * 1.2]));
    var y = function (v) { return pt + (1 - v / max) * (H - pt - pb); };
    var s = '<svg class="chart mini" data-cw="im" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Minuti intensi per settimana, ultime 8 settimane; riferimento ' + ref + '">';
    weeks.forEach(function (x, i) {
      var x0 = pl + i * bw + bw * 0.2, bwi = bw * 0.6, cx = (x0 + bwi / 2).toFixed(1), v = x.w ? x.w.total : 0;
      if (v > 0) s += '<rect class="bbar" x="' + x0.toFixed(1) + '" y="' + y(v).toFixed(1) + '" width="' + bwi.toFixed(1) + '" height="' + (y(0) - y(v)).toFixed(1) + '" rx="2"><title>' +
        x.key + ': ' + x.w.mod + ' moderati + ' + x.w.vig + ' vigorosi (×2) = ' + v + '</title></rect>';
      s += '<text x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle">' + x.key.slice(5) + '</text>';
    });
    s += '<line class="ref" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(ref).toFixed(1) + '" y2="' + y(ref).toFixed(1) + '"/><text x="' + (W - pr + 4) + '" y="' + (y(ref) + 4).toFixed(1) + '">' + ref + '</text></svg>';
    var now = weeks[weeks.length - 1].w;
    return '<div class="card auto-card body"><h3>' + ic('pulse') + ' Minuti intensi</h3><div class="body-num"><b>' + (now ? now.total : 0) + '</b><span>questa settimana · obiettivo ' + ref + '</span></div>' + s +
      '<p class="hint">Settimane ISO; i vigorosi contano doppio. Tratteggio: ' + ref + ' (OMS 150–300).</p></div>';
  }

  function vo2Card() {
    var from = L.addDays(ui.today, -364), pts = L.garminVo2Series(state, from, ui.today) || [];
    if (!pts.length) return '';
    var W = cw('vo2', 331), H = 124, pl = 6, pr = 6, pt = 10, pb = 20, span = 364;
    var vals = pts.map(function (p) { return p.value; }), lo = Math.min.apply(null, vals) - 1, hi = Math.max.apply(null, vals) + 1;
    var x = function (d) { return pl + L.diffDays(from, d) / span * (W - pl - pr); };
    var y = function (v) { return pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb); };
    var s = '<svg class="chart mini" data-cw="vo2" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="VO2max di corsa dell\'ultimo anno">';
    s += linePath(pts.map(function (p) { return [x(p.date), y(p.value)]; }), 'line hr', ['voF', '--a-gente'], H - pb);

    pts.forEach(function (p) { s += '<circle class="pt-hr" cx="' + x(p.date).toFixed(1) + '" cy="' + y(p.value).toFixed(1) + '" r="2.2"><title>' + L.shortIT(p.date) + (p.date.slice(0, 4) !== ui.today.slice(0, 4) ? '/' + p.date.slice(0, 4) : '') + ': ' + L.fmtNum(p.value, 1) + '</title></circle>'; });
    s += '<text x="' + pl + '" y="' + (H - 6) + '" text-anchor="start">un anno fa</text><text x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">oggi</text></svg>';
    var last = pts[pts.length - 1];
    return '<div class="card auto-card body"><h3>' + ic('pulse') + ' VO2max</h3><div class="body-num"><b>' + L.fmtNum(last.value, 1) + '</b><span>corsa · ' + L.shortIT(last.date) + '</span></div>' + s +
      '<p class="hint">Stima di Garmin dalle corse all\'aperto con GPS, ultimi 12 mesi.</p></div>';
  }
  function stravaCard() {
    var a = L.autoOf(state) || {};
    return a.strava && a.strava.days && Object.keys(a.strava.days).length ? stravaBlock() : '';
  }
  function stravaBlock() {
    var cur = L.weekRange(weekOf(ui.today)).from, weeks = [];
    for (var i = 7; i >= 0; i--) {
      var k = weekOf(L.addDays(cur, -7 * i)), w;
      try { w = L.stravaWeek(state, k) || {}; } catch (e) { w = {}; }
      weeks.push({ key: k, gymMin: w.gymMin || 0, gymDays: w.gymDays || 0, runKm: w.runKm || 0, runs: w.runs || 0 });
    }
    var now = weeks[weeks.length - 1];
    var anyRun = weeks.some(function (w) { return w.runs > 0; });
    var max = Math.max.apply(null, weeks.map(function (w) { return w.gymMin; }).concat([60]));
    var W = cw('strava', 522), H = anyRun ? 178 : 164, pl = 10, pr = 10, pt = 20, pb = anyRun ? 38 : 24, bw = (W - pl - pr) / weeks.length;
    var y = function (v) { return pt + (1 - v / max) * (H - pt - pb); };
    var s = '<svg class="chart" data-cw="strava" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Minuti di pesi per settimana (Strava)">' +
      '<defs><linearGradient id="gF" x1="0" y1="0" x2="0" y2="1" style="color:var(--a-allen)"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity=".75"/></linearGradient></defs>' +
      '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    weeks.forEach(function (w, i) {
      var x0 = pl + i * bw + bw * 0.2, bwi = bw * 0.6, cx = (x0 + bwi / 2).toFixed(1);
      if (w.gymMin > 0) s += '<rect fill="url(#gF)" x="' + x0.toFixed(1) + '" y="' + y(w.gymMin).toFixed(1) + '" width="' + bwi.toFixed(1) + '" height="' + (y(0) - y(w.gymMin)).toFixed(1) + '" rx="5"><title>' +
        w.key + ': ' + w.gymMin + ' min di pesi in ' + plural(w.gymDays, 'giorno', 'giorni') + (w.runs ? ' · corsa ' + L.fmtNum(w.runKm, 1) + ' km' : '') + '</title></rect>';
      s += '<text class="val" x="' + cx + '" y="' + (y(w.gymMin) - 6).toFixed(1) + '" text-anchor="middle">' + (w.gymMin ? w.gymMin : '') + '</text>';
      s += '<text x="' + cx + '" y="' + (H - (anyRun ? 20 : 6)) + '" text-anchor="middle">' + w.key.slice(5) + '</text>';
      if (w.runs) s += '<text class="run-km" x="' + cx + '" y="' + (H - 5) + '" text-anchor="middle">' + L.fmtNum(w.runKm, 1) + ' km</text>';
    });
    s += '</svg>';
    return '<div class="card auto-card strava"><h3>' + ic('gym') + ' Allenamenti <span class="tag auto strava">Strava</span></h3>' +
      '<div class="mini-tiles">' + miniTile(now.gymMin + ' min', 'pesi questa settimana') + miniTile(now.gymDays, now.gymDays === 1 ? 'giorno di pesi' : 'giorni di pesi') +
      (anyRun ? miniTile(L.fmtNum(now.runKm, 1) + ' km', plural(now.runs, 'corsa', 'corse') + ' questa settimana') : '') + '</div>' + s +
      '<p class="hint">Minuti di pesi per settimana (attività di tipo ' + esc(gymTypes().join(', ')) + ')' + (anyRun ? '; sotto, i km di corsa.' : '.') + '</p></div>';
  }
  function miniTile(num, lbl) { return '<div class="mtile"><b>' + num + '</b><span>' + lbl + '</span></div>'; }
  function avgOf(arr) { var v = arr.filter(function (x) { return typeof x === 'number' && isFinite(x); }); return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null; }
  function bedText(m) { var t = (m + 720) % 1440; return Math.floor(t / 60) + ':' + L.pad(Math.round(t % 60)); }
  // The bed time to aim at is the hour of the evening notice (Impostazioni, Notifiche), in minutes after noon. null: the notice is off.
  function bedGoal() {
    var n = (state.settings.notifications || {}).sonno || {}, m = n.on === false ? null : L.hmMin(n.time);
    return m == null ? null : (m + 720) % 1440;
  }
  function sleepBlock(ser) {
    var has = ser.some(function (p) { return typeof p.score === 'number' || typeof p.hours === 'number' || typeof p.bedMin === 'number'; });
    if (!has) return '';
    var h = L.findHabit(state, 'sonno'), goal = h && h.goal != null ? h.goal : 80;
    var n = ser.length, W = cw('sonno', 528), H = 184, pl = 44, pr = 44, pt = 12, pb = 24, bw = (W - pl - pr) / n;
    var ys = function (v) { return pt + (1 - v / 100) * (H - pt - pb); };
    var yh = function (v) { return pt + (1 - Math.min(10, v) / 10) * (H - pt - pb); };
    var s = '<svg class="chart" data-cw="sonno" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Punteggio e ore di sonno degli ultimi ' + n + ' giorni">' +
      '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + ys(0) + '" y2="' + ys(0) + '"/>' +
      '<line class="goal" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + ys(goal) + '" y2="' + ys(goal) + '"/>' +
      '<text x="' + (pl - 5) + '" y="' + (ys(goal) + 4) + '" text-anchor="end">' + goal + '</text>' +
      '<text x="' + (W - pr + 5) + '" y="' + (yh(8) + 4) + '">8 h</text>' + (goal === 80 ? '' : '<line class="gridline dash" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yh(8) + '" y2="' + yh(8) + '"/>');
    var pts = [];
    ser.forEach(function (p, i) {
      var x0 = pl + i * bw + bw * 0.16, bwi = bw * 0.68, cx = x0 + bwi / 2;
      var tip = L.shortIT(p.date) + (typeof p.score === 'number' ? ': punteggio ' + p.score : '') + (typeof p.hours === 'number' ? ' · ' + L.fmtNum(p.hours, 1) + ' h' : '') +
        (p.bed ? ' · a letto ' + fmtH(p.bed) : '') + (p.wake ? ' · sveglia ' + fmtH(p.wake) : '');
      if (typeof p.score === 'number') s += '<rect class="sbar ' + (p.score >= goal ? 'ok' : 'ko') + '" x="' + x0.toFixed(1) + '" y="' + ys(p.score).toFixed(1) + '" width="' + bwi.toFixed(1) + '" height="' + (ys(0) - ys(p.score)).toFixed(1) + '" rx="3"><title>' + esc(tip) + '</title></rect>';
      if (typeof p.hours === 'number') pts.push([cx, yh(p.hours), tip]); else if (pts.length) { pts.push(null); }
    });
    s += linePath(pts, 'line hours');
    pts.forEach(function (q) { if (q) s += '<circle class="pt-h" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="2.4"><title>' + esc(q[2]) + '</title></circle>'; });
    s += axisDates(ser, W, H, pl, pr) + '</svg>';

    var bm = ser.filter(function (p) { return typeof p.bedMin === 'number'; });
    var bedSvg = '', target = bedGoal();
    if (bm.length) {
      var bs = bm.map(function (p) { return p.bedMin; }).concat(target == null ? [] : [target - 30, target + 60]), lo = Math.min.apply(null, bs), hi = Math.max(lo + 60, Math.max.apply(null, bs));
      lo = Math.floor(lo / 30) * 30; hi = Math.ceil(hi / 30) * 30;
      var H2 = 160, yb = function (v) { return pt + (v - lo) / (hi - lo) * (H2 - pt - pb); };
      bedSvg = '<svg class="chart" data-cw="sonno" viewBox="0 0 ' + W + ' ' + H2 + '" role="img" aria-label="Orario di letto degli ultimi ' + n + ' giorni">';
      for (var g = lo; g <= hi; g += (hi - lo > 240 ? 120 : 60)) bedSvg += '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yb(g).toFixed(1) + '" y2="' + yb(g).toFixed(1) + '"/><text x="' + (pl - 5) + '" y="' + (yb(g) + 4).toFixed(1) + '" text-anchor="end">' + bedText(g) + '</text>';
      if (target != null) bedSvg += '<line class="goal" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yb(target).toFixed(1) + '" y2="' + yb(target).toFixed(1) + '"/><text x="' + (W - pr + 4) + '" y="' + (yb(target) + 4).toFixed(1) + '">' + bedText(target) + '</text>';
      var bp = ser.map(function (p, i) { return typeof p.bedMin === 'number' ? [pl + (i + 0.5) * bw, yb(p.bedMin), L.shortIT(p.date) + ': a letto ' + bedText(p.bedMin)] : null; });
      bedSvg += linePath(bp, 'line bed', ['bdF', '--a-sonno'], H2 - pb);
      bp.forEach(function (q) { if (q) bedSvg += '<circle class="pt-bed" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="3.4"><title>' + esc(q[2]) + '</title></circle>'; });
      bedSvg += axisDates(ser, W, H2, pl, pr) + '</svg>';
    }
    var last7 = ser.slice(-7), nights = ser.filter(function (p) { return typeof p.score === 'number'; });
    var okN = nights.filter(function (p) { return p.score >= goal; }).length;
    var aS = avgOf(last7.map(function (p) { return p.score; })), aH = avgOf(last7.map(function (p) { return p.hours; })), aB = avgOf(last7.map(function (p) { return p.bedMin; }));
    return '<div class="card auto-card garmin" data-sec="sonno"><h3>' + ic('moon') + ' Sonno <span class="tag auto garmin">Garmin</span></h3>' +
      '<div class="mini-tiles">' + miniTile(aS == null ? '–' : Math.round(aS), 'punteggio medio 7 giorni') + miniTile(aH == null ? '–' : L.fmtNum(Math.round(aH * 10) / 10, 1) + ' h', 'ore medie 7 giorni') +
      miniTile(aB == null ? '–' : bedText(Math.round(aB)), 'a letto in media') + miniTile(okN + '/' + nights.length, 'notti ≥ ' + goal + ' in 30 giorni') + '</div>' +
      '<div class="sl-two"><div>' + s + '<p class="hint">Barre: punteggio (chiare ≥ ' + goal + ') · linea: ore di sonno (scala 0–10 h).</p></div>' +
      (bedSvg ? '<div><h4 class="sub-h">Orario di letto</h4>' + bedSvg + '<p class="hint">' + (target == null ? '' : 'Tratteggio: ' + bedText(target) + ', l\'ora dell\'avviso per andare a letto. ') + 'Ogni punto è una sera.</p></div>' : '') + '</div></div>';
  }

  function linePath(pts, cls, fill, base) {
    var out = fill ? areaFill(fill[0], fill[1]) : '', seg = [];
    var flushSeg = function () {
      if (seg.length > 1) {
        var d = seg.map(function (q, i) { return (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join('');
        if (fill) out += '<path fill="url(#' + fill[0] + ')" d="' + d + 'L' + seg[seg.length - 1][0].toFixed(1) + ' ' + base + 'L' + seg[0][0].toFixed(1) + ' ' + base + 'Z"/>';
        out += '<path class="' + cls + '" d="' + d + '"/>';
      }
      seg = [];
    };
    pts.forEach(function (q) { if (q) seg.push(q); else flushSeg(); });
    flushSeg();
    return out;
  }
  function areaFill(id, color) {
    return '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1" style="color:var(' + color + ')"><stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>';
  }

  function trimLead(ser, has, minN) {
    var i = 0, max = Math.max(0, ser.length - minN);
    while (i < max && !has(ser[i])) i++;
    return i ? ser.slice(i) : ser;
  }
  function garminHas(p) {
    return ['score', 'hours', 'bedMin', 'restingHr', 'steps', 'bbMax', 'hrv', 'imMod', 'vo2'].some(function (k) { return typeof p[k] === 'number'; });
  }
  function axisDates(ser, W, H, pl, pr) {
    var n = ser.length; if (!n) return '';
    var bw = (W - pl - pr) / n, idx = n > 2 ? [0, Math.floor(n / 2), n - 1] : [0, n - 1];
    return idx.map(function (i, j) {
      return '<text x="' + (pl + (i + 0.5) * bw).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (j === 0 ? 'start' : j === idx.length - 1 ? 'end' : 'middle') + '">' + L.shortIT(ser[i].date) + '</text>';
    }).join('');
  }
  function bodyCard(icon, title, ser, key, kind, unit) {
    var vals = ser.map(function (p) { return key === 'bb' ? (typeof p.bbMax === 'number' ? p.bbMax : null) : (typeof p[key] === 'number' ? p[key] : null); });
    var got = vals.filter(function (v) { return v != null; });
    if (!got.length) return '';
    var W = cw(key, 331), H = 124, pl = 6, pr = 6, pt = 10, pb = 20, n = ser.length, bw = (W - pl - pr) / n;
    var lo = kind === 'line' ? Math.min.apply(null, got) - 3 : 0, hi = kind === 'range' ? 100 : Math.max.apply(null, got) * (kind === 'line' ? 1 : 1.1) + (kind === 'line' ? 3 : 0);
    if (hi <= lo) hi = lo + 1;
    var y = function (v) { return pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb); };
    var s = '<svg class="chart mini" data-cw="' + key + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(title) + ' degli ultimi ' + n + ' giorni">';
    var lastI = -1;
    ser.forEach(function (p, i) {
      var v = vals[i]; if (v == null) return; lastI = i;
      var x0 = pl + i * bw + bw * 0.18, bwi = bw * 0.64, tip = L.shortIT(p.date) + ': ';
      if (kind === 'bar') s += '<rect class="bbar" x="' + x0.toFixed(1) + '" y="' + y(v).toFixed(1) + '" width="' + bwi.toFixed(1) + '" height="' + (y(lo) - y(v)).toFixed(1) + '" rx="2"><title>' + tip + fmtInt(v) + ' passi</title></rect>';
      if (kind === 'range') {
        var mn = typeof p.bbMin === 'number' ? p.bbMin : v;
        s += '<rect class="bbrange" x="' + x0.toFixed(1) + '" y="' + y(v).toFixed(1) + '" width="' + bwi.toFixed(1) + '" height="' + Math.max(2, y(mn) - y(v)).toFixed(1) + '" rx="2"><title>' + tip + 'max ' + v + ' · min ' + mn + '</title></rect>';
      }
    });
    if (kind === 'line') {
      s += linePath(ser.map(function (p, i) { return vals[i] == null ? null : [pl + (i + 0.5) * bw, y(vals[i])]; }), 'line hr', ['hrF', '--a-gente'], H - pb);
      ser.forEach(function (p, i) { if (vals[i] != null) s += '<circle class="pt-hr" cx="' + (pl + (i + 0.5) * bw).toFixed(1) + '" cy="' + y(vals[i]).toFixed(1) + '" r="2.2"><title>' + L.shortIT(p.date) + ': ' + vals[i] + ' bpm</title></circle>'; });
    }
    s += axisDates(ser, W, H, pl, pr) + '</svg>';
    var last = ser[lastI], a7 = avgOf(vals.slice(-7));
    var big = key === 'bb' ? last.bbMax + (typeof last.bbMin === 'number' ? ' / ' + last.bbMin : '') : key === 'steps' ? fmtInt(last.steps) : String(last[key]);
    var sub = key === 'bb' ? 'max / min (' + L.shortIT(last.date) + ')' : (unit ? unit + ' · ' : '') + L.shortIT(last.date);
    var avg = a7 == null ? '' : 'media 7 giorni ' + (key === 'steps' ? fmtInt(a7) : key === 'bb' ? Math.round(a7) + ' (max)' : Math.round(a7) + (unit ? ' ' + unit : ''));
    if (key === 'steps') avg += (avg ? ' · ' : '') + 'riferimento 8.000';
    return '<div class="card auto-card body' + (key === 'bb' ? ' c-pasto' : '') + '"><h3>' + ic(icon) + ' ' + esc(title) + '</h3><div class="body-num"><b>' + big + '</b><span>' + sub + '</span></div>' + s +
      (avg ? '<p class="hint">' + avg + '</p>' : '') + '</div>';
  }
  function gymTypes() {
    var g = state.settings.strava && state.settings.strava.gymTypes;
    return Array.isArray(g) && g.length ? g : (L.STRAVA_GYM_TYPES || []);
  }
  function iconFor(id, unit) { var h = unitHabit(id, unit); return h ? habitIcon(h, 'sm') : ''; }

  function hueOf(h) { var k = h.icon || h.id; return 'gi-' + (I.has('habit', k) ? k : 'xp'); }
  function pctCell(c, noCount) {
    return '<span class="pbar"><i style="width:' + pctW(c.pct) + '" class="' + (c.pct >= 0.8 ? 'ok' : c.pct != null && c.pct < 0.5 ? 'bad' : '') + '"></i></span>' +
      '<b>' + L.pctText(c.pct) + '</b>' + (noCount ? '' : ' <span class="muted">' + c.done + '/' + c.req + '</span>');
  }
  function unitHabit(id, unit) {
    return L.findHabit(state, id) || state.habits.filter(function (h) { return h.type === 'number' && h.unit === unit; })[0] || null;
  }
  function weightChart() {
    var h = unitHabit('peso', 'kg');
    if (!h) return '<p class="empty">Nessuna abitudine di peso.</p>';
    var to = ui.today, from = L.addDays(to, -89);

    var wl = weightList(h), first = wl.length ? wl[0].date : null;
    if (first && first > from) from = first < L.addDays(to, -13) ? first : L.addDays(to, -13);
    var ser = L.movingAvg(state, h.id, from, to), nd = ser.length;
    var vals = ser.filter(function (p) { return p.value != null; });
    if (!vals.length) return '<p class="empty">Nessuna pesata negli ultimi 90 giorni.</p>';
    var all = vals.map(function (p) { return p.value; });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    if (hi - lo < 1) { var m = (hi + lo) / 2; lo = m - 0.5; hi = m + 0.5; }
    var padv = (hi - lo) * 0.12; lo -= padv; hi += padv;
    var W = cw('peso', 522), H = 270, pl = 44, pr = 10, pt = 10, pb = 24;
    var x = function (i) { return pl + i * (W - pl - pr) / (ser.length - 1); };
    var y = function (v) { return pt + (hi - v) / (hi - lo) * (H - pt - pb); };
    var s = '<svg class="chart" data-cw="peso" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Peso degli ultimi ' + nd + ' giorni">' + areaFill('wF', '--a-allen');
    for (var g = 0; g <= 3; g++) {
      var gv = lo + (hi - lo) * g / 3;
      s += '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(gv) + '" y2="' + y(gv) + '"/><text x="' + (pl - 6) + '" y="' + (y(gv) + 4) + '" text-anchor="end">' + L.fmtNum(gv, 1) + '</text>';
    }
    var seg = [], paths = [];
    ser.forEach(function (p, i) {
      if (p.avg != null) seg.push([x(i), y(p.avg)]);
      else if (seg.length) { paths.push(seg); seg = []; }
      if (p.value != null) s += '<circle class="pt2" cx="' + x(i).toFixed(1) + '" cy="' + y(p.value).toFixed(1) + '" r="2.8"><title>' + L.shortIT(p.date) + ': ' + L.fmtNum(p.value, h.decimals) + ' kg</title></circle>';
    });
    if (seg.length) paths.push(seg);
    paths.forEach(function (p, i) {
      if (p.length > 1) {
        var dp = smoothPath(p), e = p[p.length - 1];
        s += '<path d="' + dp + 'L' + e[0].toFixed(1) + ' ' + (H - pb) + 'L' + p[0][0].toFixed(1) + ' ' + (H - pb) + 'Z" fill="url(#wF)"/>';
        s += '<path class="line corpo" d="' + dp + '"/>';
        if (i === paths.length - 1) s += '<circle class="pt-end" cx="' + e[0].toFixed(1) + '" cy="' + e[1].toFixed(1) + '" r="4.5"/>';
      }
    });
    [0, Math.floor((nd - 1) / 2), nd - 1].forEach(function (i, j) { s += '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="' + (j === 0 ? 'start' : j === 2 ? 'end' : 'middle') + '">' + L.shortIT(ser[i].date) + '</text>'; });
    s += '</svg>';
    var lastP = vals[vals.length - 1], lastAvg = ser[ser.length - 1].avg;
    s += '<div class="stat-row"><span><b>' + L.fmtNum(lastP.value, h.decimals) + ' kg</b> ultima (' + L.shortIT(lastP.date) + ')</span>' +
      (lastAvg != null ? '<span><b>' + L.fmtNum(lastAvg, 2) + ' kg</b> media 7 giorni</span>' : '') + '<span><b>' + vals.length + '</b> pesate in ' + nd + ' giorni</span></div>' +
      '<p class="hint">Punti: pesate · linea: media mobile 7 giorni.</p>';

    try { s += FU.weightRate(weightList(h)); } catch (e) { console.error('FOOD.weeklyRate', e); }
    return s;
  }

  function weightList(h) {
    var out = [];
    Object.keys(state.entries || {}).sort().forEach(function (d) {
      var x = L.value(state, d, h.id);
      if (L.isYmd(d) && typeof x === 'number' && x > 0) out.push({ date: d, kg: x });
    });
    return out;
  }
  function waistBlock() {
    var w = null;
    try { w = L.waistInfo(state, ui.today); } catch (e) { w = null; }
    if (!w) return '<p class="empty">Nessun girovita segnato. La prima misura diventa il riferimento della fase.</p>';
    var h = L.findHabit(state, w.habitId), dec = h ? h.decimals : 1;
    var lim = CFG.waistAlert > 0 ? CFG.waistAlert : 5, cm = L.fmtNum(lim), p = clamp01((w.diff + lim) / (2 * lim));
    var html = '<div class="waist' + (w.alert ? ' alert' : CFG.waistAlert > 0 && w.diff >= lim * 0.6 ? ' warn' : '') + '">' +
      '<div class="waist-big"><b>' + (w.diff > 0 ? '+' : w.diff < 0 ? '−' : '') + L.fmtNum(Math.abs(w.diff), 1) + ' cm</b><span>dal riferimento</span></div>' +
      '<div class="gauge"><div class="gauge-track"><i class="gauge-zero"></i>' + (CFG.waistAlert > 0 ? '<i class="gauge-lim" title="+' + cm + ' cm"></i>' : '') + '<i class="gauge-pin" style="left:' + pctW(p) + '"></i></div>' +
      '<div class="gauge-lbl"><span>−' + cm + '</span><span>0</span><span>+' + cm + ' cm</span></div></div></div>' +
      '<div class="stat-row"><span><b>' + L.fmtNum(w.ref, dec) + ' cm</b> riferimento (' + L.shortIT(w.refDate) + ')</span><span><b>' + L.fmtNum(w.last, dec) + ' cm</b> ultimo (' + L.shortIT(w.lastDate) + ')</span></div>';
    if (w.alert) html += '<p class="status-line err">' + ic('alert') + ' Girovita a +' + cm + ' cm o più dal riferimento.</p>';
    else if (CFG.waistAlert > 0) html += '<p class="hint">Avviso (anche con notifica, una volta) quando arriva a +' + cm + ' cm.</p>';
    return html;
  }
  function studyChart(wide) {
    var h = unitHabit('studio', 'h');
    if (!h) return '<p class="empty">Nessuna abitudine di studio.</p>';
    var cur = L.weekRange(weekOf(ui.today)).from, weeks = [];
    for (var i = 9; i >= 0; i--) {
      var mon = L.addDays(cur, -7 * i), k = weekOf(mon), r = L.weekRange(k), reqDays = 0;
      for (var d = r.from; d <= r.to; d = L.addDays(d, 1)) if (L.isRequiredOn(state, h, d)) reqDays++;
      weeks.push({ key: k, sum: L.sumRange(state, h.id, r.from, r.to), goal: h.goal != null ? h.goal * reqDays : null });
    }
    var max = Math.max.apply(null, weeks.map(function (w) { return Math.max(w.sum, w.goal || 0); }).concat([1]));
    var W = cw('studio', wide ? 1096 : 522), H = 212, pl = 10, pr = 10, pt = 20, pb = 24, bw = (W - pl - pr) / weeks.length;
    var y = function (v) { return pt + (1 - v / max) * (H - pt - pb); };
    var s = '<svg class="chart" data-cw="studio" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Ore di studio per settimana">' +
      '<defs><linearGradient id="sB" x1="0" y1="0" x2="0" y2="1" style="color:var(--a-studio)"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity=".75"/></linearGradient>' +
      '<linearGradient id="sOk" x1="0" y1="0" x2="0" y2="1" style="color:var(--t-segno)"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity=".75"/></linearGradient></defs>';
    s += '<line class="gridline" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    weeks.forEach(function (w, i) {
      var x0 = pl + i * bw + bw * 0.18, bwi = bw * 0.64, ok = w.goal != null && w.goal > 0 && w.sum >= w.goal;
      if (w.sum > 0) s += '<rect fill="url(#' + (ok ? 'sOk' : 'sB') + ')" x="' + x0.toFixed(1) + '" y="' + y(w.sum).toFixed(1) + '" width="' + bwi.toFixed(1) + '" height="' + (y(0) - y(w.sum)).toFixed(1) + '" rx="5"><title>' + w.key + ': ' + L.fmtNum(w.sum) + ' h</title></rect>';
      if (w.goal) s += '<line class="goal" x1="' + (x0 - 3).toFixed(1) + '" x2="' + (x0 + bwi + 3).toFixed(1) + '" y1="' + y(w.goal).toFixed(1) + '" y2="' + y(w.goal).toFixed(1) + '"/>';
      s += '<text class="val" x="' + (x0 + bwi / 2).toFixed(1) + '" y="' + (y(w.sum) - 6).toFixed(1) + '" text-anchor="middle">' + (w.sum ? L.fmtNum(w.sum) : '') + '</text>';
      s += '<text x="' + (x0 + bwi / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + w.key.slice(5) + '</text>';
    });
    s += '</svg><p class="hint">Rosso: obiettivo della settimana raggiunto (tratteggio = ' + (h.goal != null ? L.fmtNum(h.goal) + ' h × giorni richiesti' : 'nessun obiettivo') + ').</p>';
    return s;
  }
  function fullDaysBlock() {
    var t = ui.today, ym = t.slice(0, 7);
    var html = '<table class="tbl"><thead><tr><th>Mese</th><th>Piene</th><th>Buone</th><th>Giorni contati</th></tr></thead><tbody>';
    for (var i = 0; i < 6; i++) {
      var m = L.addMonths(ym, -i), days = L.monthDays(m), r = L.fullDays(state, days[0], days[days.length - 1], t);
      if (!r.days && i > 0) continue;
      html += '<tr><td>' + esc(L.monthIT(m)) + '</td><td><b class="gold-txt">' + r.full + '</b></td><td>' + r.good + '</td><td>' + r.days + '</td></tr>';
    }
    return html + '</tbody></table><p class="hint">Piena = tutte le abitudini richieste fatte; buona = almeno l\'80%. Vacanze escluse.</p>';
  }
  function weekdayCards() {
    var t = ui.today, html = '', n = 0;
    state.habits.forEach(function (h) {
      if (!L.isScored(h) || h.archived) return;
      var ws;
      try { ws = L.weekdayStats(state, h, t, 90); } catch (e) { return; }
      var withReq = ws.days.filter(function (x) { return x.req > 0; });
      if (!withReq.length) return;
      n++;
      var bars = ws.days.map(function (x) {
        var worst = ws.worst && ws.worst.wd === x.wd, hgt = x.req ? Math.max(4, Math.round(clamp01(x.pct) * 56)) : 0;
        return '<div class="wd' + (worst ? ' worst' : '') + (x.req ? '' : ' none') + '" title="' + esc(x.label) + ': ' + (x.req ? L.pctText(x.pct) + ' (' + x.done + '/' + x.req + ')' : 'mai richiesta') + '">' +
          '<span class="wd-bar"><i style="height:' + hgt + 'px"></i></span><span class="wd-l">' + esc(x.short) + '</span></div>';
      }).join('');
      html += '<div class="wd-card ' + hueOf(h) + '"><div class="wd-head">' + habitIcon(h, 'sm') + '<b>' + esc(h.name) + '</b></div><div class="wd-bars">' + bars + '</div>' +
        '<div class="wd-sent' + (ws.sentence ? '' : ' muted') + '">' + (ws.sentence ? esc(ws.sentence) : 'Nessun giorno peggiore') + '</div></div>';
    });
    return n ? html : '<p class="empty">Servono un po\' di giorni registrati.</p>';
  }

  function medalStrip() {
    var ms = game.medals || [], got = ms.filter(function (m) { return m.earned; });
    var html = '<div class="card"><h3>' + ic('trophy') + ' Medaglie <span class="muted">' + got.length + '/' + ms.length + '</span></h3><div class="medal-board compact">';
    ms.forEach(function (m) { html += medalCard(m, 52); });
    return html + '</div><button class="btn btn-sm" data-act="tab" data-tab="personaggio" data-key="to-pg">Bacheca completa nel Personaggio</button></div>';
  }
  function medalCard(m, size) {
    var p = m.target ? clamp01(m.cur / m.target) : 0;
    return '<div class="medal-card ' + (m.earned ? 'earned' : 'locked') + ' tier-' + esc(m.tier) + '">' +
      '<div class="medal-art">' + I.medal(m.id, m.tier, !!m.earned, { size: size, title: m.name }) + '</div>' +
      '<div class="medal-name">' + esc(m.name).replace(/ · (.+)$/, '<span class="sr-only"> · </span><span class="medal-goal">$1</span>') + '</div><div class="medal-tier">' + esc(TIER_NAME[m.tier] || m.tier) + '</div>' +
      '<div class="medal-desc">' + esc(m.desc) + '</div>' +
      (m.earned ? '<div class="medal-foot">Conquistata il ' + dmy(m.earned) + '</div>'
        : '<div class="medal-foot"><span class="pbar"><i style="width:' + pctW(p) + '"></i></span><span>' + fmtInt(Math.min(m.cur || 0, m.target)) + '/' + fmtInt(m.target) + '</span></div>') +
      '</div>';
  }

  function factsCard() {
    var k = L.BRAIN.know(state, glanceCtx(), Date.now()), on = L.BRAIN.on(state, 'facts'), u = ui.factUndo;
    function b(act, i, text, label, cls) { return '<button class="btn btn-sm' + (cls || '') + '" data-act="' + act + '" data-id="' + esc(i) + '" data-key="' + act + ':' + esc(i) + '" aria-label="' + text + ': ' + esc(label) + '">' + text + '</button>'; }
    var rows = k.rows.map(function (r) {
      if (ui.factEdit === r.id) return oRow(dIn('fact:' + r.id, 'fact-text', r.text, 'Correggi il ricordo', { max: 120, key: 'fact-text' }) + b('fact-save', r.id, 'Salva', r.text) + b('fact-cancel', r.id, 'Annulla', r.text, ' btn-ghost'), 'fact-ed');
      return oRow('<span class="o-t o-t2"><button class="o-link" data-act="fact-edit" data-id="' + esc(r.id) + '" data-key="fact-edit:' + esc(r.id) + '" title="Correggi">' + esc(r.text) + '</button><small>' + esc(r.effect) + ' · ' + esc(r.src) + '</small></span>' + b('fact-del', r.id, 'Togli', r.text));
    }).concat(k.off.map(function (r) { return oRow('<span class="o-t o-t2">' + esc(r.text) + '</span>' + b('fact-back', r.id, 'Rimetti', r.text)); }));
    var shown = ui.factsAll ? rows : rows.slice(0, 5);
    return '<div class="card facts-card"><h3>' + ic('area-mente') + ' Cosa so di te</h3>' +
      (on ? '<div class="addrow">' + dIn('fact', 'fact-new', '', 'Che cosa devo ricordare', { max: 120, ph: 'Ricorda che…' }) + '<button class="btn" data-act="fact-add" data-key="fact-add">Aggiungi</button></div>'
        : '<p class="hint">È spento: i ricordi restano, ma non cambiano niente. Si riaccende in Impostazioni.</p>') + msgLine(ui.factMsg) +
      (u ? '<p class="fp-undo" role="status"><span>Dimenticato: ' + esc(u.text) + '</span><button class="btn btn-sm" data-act="fact-undo" data-key="fact-undo">Annulla</button></p>' : '') +
      (rows.length ? '<ul class="o-list">' + shown.join('') + '</ul>' : on ? '<p class="hint">Per esempio: «dopo le 22 non studio», «in treno lavoro meglio».</p>' : '') +
      (rows.length > shown.length ? '<p class="v-foot"><button class="btn-link" data-act="facts-all" data-key="facts-all">Mostra tutto</button></p>' : '') +
      (k.nums.length ? '<p class="hint">' + esc(k.nums.join(' · ')) + '</p>' : '') + '</div>';
  }

  function factAct(act, id) {
    var B = L.BRAIN, now = Date.now(), k = 'fact:' + id, u = ui.factUndo, r = null;
    ui.factMsg = null;
    if (act === 'fact-save' && !Object.prototype.hasOwnProperty.call(ui.draft, k)) act = 'fact-cancel';
    if (act === 'fact-edit' || act === 'fact-cancel') {
      ui.factEdit = act === 'fact-edit' ? id : null; delete ui.draft[k];
      render(); focusKey(act === 'fact-edit' ? 'fact-text' : 'fact-edit:' + id);
      return;
    }
    if (act === 'fact-add' && B.dated(draftOf('fact', ''), now)) {
      r = quickApply(draftOf('fact', ''));
      if (r.ok) r.said += '. È un impegno: lo trovi in Oggi';
    } else if (act === 'fact-add') r = B.remember(state, glanceCtx(), draftOf('fact', ''), now);
    else if (act === 'fact-save') r = B.factEdit(state, glanceCtx(), id, ui.draft[k], now);
    else if (act === 'fact-back') r = B.unmute(state, id, now);
    else if (act === 'fact-del') r = B.factDel(state, id);
    else if (u) r = B.factPut(state, u) ? { ok: true } : { ok: false, error: 'Non riesco a rimetterlo.' };
    if (!r) return;
    if (r.ok) {
      ui.factUndo = act === 'fact-del' ? r.fact : null; ui.factEdit = null;
      delete ui.draft[act === 'fact-add' ? 'fact' : k];
      changed(null); phonePlanSync();
      if (act !== 'fact-del' && r.said) toast({ icon: ic('note'), title: act === 'fact-back' ? 'Fatto' : act === 'fact-add' ? 'Aggiunto' : 'Corretto', body: esc(r.said) });
    } else { ui.factMsg = { kind: 'err', text: r.error || r.said }; render(); }
    focusKey(act === 'fact-add' ? 'd:fact' : act === 'fact-save' ? (r.ok ? 'fact-edit:' + r.fact.id : 'fact-text') : act === 'fact-del' ? 'fact-undo' : '');
  }

  function renderPersonaggio() {
    var g = game, c = Math.max(1, Math.min(G.CHAPTERS.length, +g.chapter || 1)), art = '', pos = '';
    try {
      var hero = window.HEROES && window.HEROES.chapters && window.HEROES.chapters[c - 1];
      if (hero && hero.n === c) { art = hero.art ? String(hero.art) : ''; pos = hero.pos ? String(hero.pos) : ''; }
    } catch (e) { art = ''; pos = ''; }

    var html = tabHead('Personaggio', 'ink', [
      { value: g.level, label: 'livello', sub: g.label },
      { value: fmtInt(g.xp), label: 'XP in totale', sub: fmtInt(g.xpInLevel) + ' / ' + fmtInt(g.xpSpan) + ' al ' + L.roman(G.inChapter(g.level + 1)) },
      { value: L.roman(c), label: 'capitolo', sub: G.CHAPTERS[c - 1].full }], L.verdictCharacter(g)) + '<div class="pg-hero card">' +
      (art ? '<div class="pg-band" data-art aria-hidden="true"><img src="' + esc(art) + '" alt=""' + (pos ? ' style="object-position:' + esc(pos) + '"' : '') + '></div>' : '') +
      '<div class="pg-crest">' + I.level(g.level, { size: 132, current: true }) + '</div>' +
      '<div class="pg-main"><div class="pg-kicker">Capitolo ' + L.roman(c) + ' · ' + esc(G.CHAPTERS[c - 1].full) + '</div>' +
      '<h2 class="pg-title">' + esc(g.label) + '</h2>' +
      '<div class="bar bar-xp big"><i style="width:' + pctW(g.progress) + '"></i></div>' +
      '<div class="pg-sub">' + fmtInt(g.xpInLevel) + ' / ' + fmtInt(g.xpSpan) + ' XP al ' + L.roman(G.inChapter(g.level + 1)) + ' (' + esc(G.levelName(g.level + 1)) + ') · livello ' + g.level + ' · ' + fmtInt(g.xp) + ' XP in totale</div>' +
      '<div class="pg-stats">' +
      pgStat('shield', g.shields + '/' + (g.shieldsMax || 3), 'scudi', 'sh') +
      pgStat('flame', g.streak, 'serie · migliore ' + g.bestStreak, 'fl') +
      pgStat('comeback', g.comebacks, 'riprese', 'ok') +
      '</div></div></div>';
    html += factsCard();
    html += '<div class="card ch-road-card"><h3>' + I.game('diario') + ' Strada dei capitoli</h3>' + chapterRoad(c) + '</div>';
    html += '<div class="cols pg-cols"><div class="card"><h3>' + ic('shield') + ' Aree</h3><div class="areas">';
    L.AREAS.forEach(function (a) {
      var ar = (g.areas && g.areas[a.id]) || { level: 1, progress: 0, xp: 0 };
      html += '<div class="area-row" data-area="' + a.id + '"><span class="ar-av">' + patronArt(a.id, 'pt-medal') + '<span class="hicon lg" data-area="' + a.id + '">' + I.area(a.id) + '</span></span>' +
        '<div class="area-info"><div class="area-top"><b>' + esc(a.name) + '</b><span class="area-lvl">' + L.roman(ar.level) + '</span></div>' +
        '<div class="bar bar-area"><i style="width:' + pctW(ar.progress) + '"></i></div>' +
        '<div class="area-sub">' + fmtInt(ar.xp) + ' XP · ' + habitsOf(a.id) + '</div></div></div>';
    });
    html += '</div></div><div class="card radar-card"><h3>' + ic('chart') + ' Radar</h3>' + radarSvg() + '</div></div>';
    html += '<div class="card"><h3>' + ic('trophy') + ' Bacheca delle medaglie <span class="muted">' + (g.medals || []).filter(function (m) { return m.earned; }).length + '/' + (g.medals || []).length + '</span></h3><div class="medal-board">';
    (g.medals || []).forEach(function (m) { html += medalCard(m, 84); });
    html += '</div></div>';
    return html;
  }

  function chapterRoad(cur) {
    var hs = null;
    try { hs = window.HEROES && window.HEROES.chapters; } catch (e) { hs = null; }
    var html = '<ol class="ch-road">';
    G.CHAPTERS.forEach(function (ch) {
      var r = L.roman(ch.n);
      if (ch.n > cur) { html += '<li class="ch-stop locked" title="Capitolo ' + r + ' · ancora da raggiungere"><span class="ch-num">' + r + '</span></li>'; return; }
      var art = '', pos = '';
      try {
        var h = hs && hs[ch.n - 1];
        if (h && h.n === ch.n) { art = h.art ? String(h.art) : ''; pos = h.pos ? String(h.pos) : ''; }
      } catch (e) { art = ''; pos = ''; }
      html += '<li class="ch-stop' + (ch.n === cur ? ' current' : '') + '">' +
        '<button class="ch-go" data-act="chapter-open" data-ch="' + ch.n + '" data-key="ch-' + ch.n + '" title="Rivedi il capitolo ' + r + ' · ' + esc(ch.full) + '">' +
        (art ? '<span class="ch-thumb" data-art><img src="' + esc(art) + '" alt=""' + (pos ? ' style="object-position:' + esc(pos) + '"' : '') + '></span>' : '') +
        '<span class="ch-num">' + r + '</span><span class="ch-nm">' + esc(ch.full) + '</span></button></li>';
    });
    return html + '</ol>';
  }
  function habitsOf(area) {
    var hs = state.habits.filter(function (h) { return h.area === area && !h.archived; }).map(function (h) { return h.name; });
    return hs.length ? esc(hs.slice(0, 4).join(', ') + (hs.length > 4 ? '…' : '')) : 'nessuna abitudine';
  }
  function pgStat(icon, num, lbl, cls) {
    return '<div class="pg-stat ' + cls + '">' + ic(icon) + '<div><b>' + num + '</b><span>' + lbl + '</span></div></div>';
  }
  function radarSvg() {
    var g = game, cx = 170, cy = 165, R = 105;
    var axes = [{ id: 'forza', a: -90 }, { id: 'mente', a: 0 }, { id: 'disciplina', a: 90 }, { id: 'corpo', a: 180 }];
    var vals = axes.map(function (x) { var ar = g.areas && g.areas[x.id]; return ar ? ar.level + clamp01(ar.progress) : 1; });
    var max = Math.max(5, Math.ceil(Math.max.apply(null, vals)) + 1);
    var pt = function (a, r) { var rad = a * Math.PI / 180; return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]; };
    var s = '<svg class="radar" viewBox="0 0 340 335" role="img" aria-label="Radar delle aree: ' + axes.map(function (x, i) { return areaName(x.id) + ' ' + Math.floor(vals[i]); }).join(', ') + '">' +
      '<defs><radialGradient id="radF" cx=".5" cy=".5" r=".6" style="color:var(--a-gioco)"><stop offset="0" stop-color="currentColor" stop-opacity=".42"/><stop offset="1" stop-color="currentColor" stop-opacity=".16"/></radialGradient></defs>';
    for (var k = 1; k <= 4; k++) {
      var rr = R * k / 4;
      s += '<polygon class="rad-ring" points="' + axes.map(function (x) { return pt(x.a, rr).map(function (v) { return v.toFixed(1); }).join(','); }).join(' ') + '"/>';
    }
    axes.forEach(function (x) { var p = pt(x.a, R); s += '<line class="rad-axis" x1="' + cx + '" y1="' + cy + '" x2="' + p[0].toFixed(1) + '" y2="' + p[1].toFixed(1) + '"/>'; });
    var poly = axes.map(function (x, i) { return pt(x.a, R * vals[i] / max).map(function (v) { return v.toFixed(1); }).join(','); }).join(' ');
    s += '<polygon class="rad-shape" points="' + poly + '" fill="url(#radF)"/>';
    axes.forEach(function (x, i) {
      var p = pt(x.a, R * vals[i] / max), lp = pt(x.a, R + 26);
      s += '<circle class="rad-dot" data-area="' + x.id + '" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="5"/>';
      s += '<g class="rad-lbl" data-area="' + x.id + '" transform="translate(' + (lp[0] - 12).toFixed(1) + ' ' + (lp[1] - 20).toFixed(1) + ')">' +

        I.area(x.id, { size: 24 }).replace(/^<svg class="ic /, '<svg class="') + '<text x="12" y="38" text-anchor="middle">' + esc(areaName(x.id)) + ' ' + Math.floor(vals[i]) + '</text></g>';
    });
    s += '<text class="rad-scale" x="' + (cx + R * 0.72 + 6) + '" y="' + (cy - R * 0.72) + '">liv. max ' + max + '</text></svg>';
    return s;
  }

  var PHONE_PULL_MS = 2 * 60e3, PHONE_GAP_MS = 2 * 60e3, PHONE_WAIT_MS = 30e3, PHONE_QR_MS = 2 * 60e3, PHONE_CHECK_MS = 10 * 60e3;
  var phone = { paired: null, config: false, lastSync: 0, lastPull: 0, sentSig: null, timer: null,
    pushing: false, pulling: false, err: null, msg: null, qr: null, qrTimer: null, qrBusy: false, resetAsk: false,
    whenSent: null, reviewSent: null, reviewFail: null, reviewRetryAt: 0, checkAt: 0,
    planSig: null, planKey: null, planAt: 0, planFail: null, planRetryAt: 0, planOff: false, planRun: null,  evening: null, startedAt: Date.now(),
    asks: []  };
  var ASK_KEEP_MS = 24 * 3600e3;
  function phoneOn() { return host.isNative && phone.paired === true && typeof PHC !== 'undefined'; }
  function phoneSettings() { return L.normPhoneSettings(state && state.settings && state.settings.phone); }
  function phoneErrText(r) {
    var e = r && r.error, st = r && r.status;
    if (st === 401) return 'Il Worker non riconosce il Mac: rifai il collegamento.';
    if (st === 429) return 'Troppe richieste al Worker: riprovo tra poco.';
    if (st === 503) return 'Il Worker non è pronto. Se continua, lancia di nuovo phone/setup.sh.';
    if (e === 'no_config' || e === 'bad_config') return 'Collegamento non configurato.';
    if (e === 'network') return 'Il Worker non risponde.';
    if (e === 'bridge') return 'L\'app Mac non ha risposto.';
    return 'Errore del Worker' + (st ? ' (' + st + ')' : '') + '.';
  }
  function phoneStatusLoad() {
    if (!host.isNative || !host.phoneStatus) return Promise.resolve();
    return Promise.resolve(host.phoneStatus()).then(function (r) {
      var was = phone.paired;
      phone.paired = !!(r && r.paired);
      phone.config = !!(r && r.config);
      if (phone.paired && was !== true) { phone.sentSig = null; phone.planSig = null; phoneQueue(false); phonePull(); }
      softRender();
    }, function () {});
  }

  function phoneKey() {
    return Promise.resolve(host.phoneKey()).then(function (r) {
      if (!r || !r.ok || typeof r.key !== 'string') throw new Error(r && r.error || 'no_key');
      phone.keyId = L.noteSig(r.key);
      return PHC.importKey(r.key);
    });
  }

  function phoneBrief() {
    var streak = null;
    try { if (G.publicReplay) streak = G.publicReplay(state, ui.today).streak; } catch (e) { console.error('GAME.publicReplay', e); }
    var q = phoneAsk();
    return L.phoneBriefing(state, glanceCtx(), ui.today, Date.now(), { streak: streak,
      food: nut.readErr ? null : { store: nut.store, base: nut.base }, runs: ext.runs,
      ask: q.ask, asks: q.asks, schemi: q.schemi, hint: q.hint });
  }

  function phoneAsk() {
    var out = { hint: {} };
    try {
      if (L.askOn(state, 'on', ui.today)) {
        out.ask = ASK.phonePack(askData());
        out.asks = phone.asks.filter(function (x) { return Date.now() - x.at < ASK_KEEP_MS; });
      }
      out.schemi = schemiView();
      [ui.today, L.addDays(ui.today, 1)].forEach(function (d) { out.hint[d] = schemaHint(d, L.trainingDay(state, d, ui.today).gym); });
    } catch (e) { console.error('chiedi, telefono', e); }
    return out;
  }

  function phoneSig(b) { var c = {}; Object.keys(b).forEach(function (k) { if (k !== 'generated' && k !== 'ask') c[k] = b[k]; }); return JSON.stringify(c); }

  function phonePush(force, notify) {
    if (!phoneOn() || !state) return Promise.resolve(false);
    if (phone.pushing) { if (force || notify) phoneQueue(notify); return Promise.resolve(false); }

    if (!ctxReady() && Date.now() - phone.startedAt < 3 * 60e3) { phoneQueue(notify); return Promise.resolve(false); }
    var b;
    try { b = phoneBrief(); } catch (e) { console.error('phoneBriefing', e); return Promise.resolve(false); }
    if (!b) return Promise.resolve(false);
    var sig = phoneSig(b);
    var kid = null;
    phone.pushing = true;
    return phoneKey().then(function (k) {
      kid = phone.keyId;
      if (!force && !notify && sig === phone.sentSig && kid === phone.sentKey) return null;
      return PHC.briefingEnvelope(k, b, Date.now(), notify === true);
    }).then(function (env) { return env && host.phoneSync(env); })
      .then(function (r) {
        if (r === null) return false;
        if (r && r.ok) { phone.sentSig = sig; phone.sentKey = kid; phone.lastSync = Date.now(); phone.err = null; return true; }
        phone.err = phoneErrText(r);
        return false;
      }, function (e) { phone.err = 'Briefing non cifrato: ' + errText(e); return false; })
      .then(function (ok) { phone.pushing = false; if (ui.tab === 'impostazioni') softRender(); return ok; });
  }

  function phoneNotify(id, title, body, again) {
    if (!phoneOn() || id === 'riepilogo' || !host.phoneNotify) return Promise.resolve(false);
    return phoneKey().then(function (k) { return PHC.encrypt(k, { id: id, title: title, body: oneLineCut(body, 600), at: Date.now() }); })
      .then(function (env) { return host.phoneNotify(env); })
      .then(function (r) {
        if (r && r.ok) return true;
        if (!again) setTimeout(function () { phoneNotify(id, title, body, true); }, 60e3);
        else phone.err = phoneErrText(r);
        return false;
      }, function (e) { phone.err = 'Notifica non cifrata: ' + errText(e); return false; });
  }
  function oneLineCut(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  var phoneNotifyPending = false;
  function phoneQueue(notify) {
    if (!phoneOn()) return;
    if (notify) phoneNotifyPending = true;
    if (phone.timer) return;
    var wait = Math.max(PHONE_WAIT_MS, phone.lastSync + PHONE_GAP_MS - Date.now());
    phone.timer = setTimeout(function () {
      phone.timer = null;
      var n = phoneNotifyPending;
      phoneNotifyPending = false;
      phonePush(false, n);
    }, notify ? Math.max(1000, phone.lastSync + PHONE_GAP_MS - Date.now()) : wait);
  }
  function phoneWhenSync() {
    var w = phoneSettings().when;
    if (!phoneOn() || phone.whenSent === w) return;
    var hm = L.hm(w);
    if (hm == null) return;
    phone.whenSent = w;
    Promise.resolve(host.phoneWhen(Math.floor(hm / 60), hm % 60)).then(function (r) {
      if (!r || !r.ok) { phone.whenSent = null; phone.err = phoneErrText(r); }
    }, function () { phone.whenSent = null; });
  }

  var REVIEW_RETRY_MS = 5 * 60e3, REVIEW_RETRY_4XX_MS = 30 * 60e3;
  function phoneReviewSync() {
    if (!phoneOn() || !state || !host.phoneReview) return;
    var sig = null, weeks = null, now = Date.now();
    try { weeks = L.reviewSignal(state, ui.today); sig = JSON.stringify(weeks); } catch (e) { return; }
    if (!weeks.length || phone.reviewSent === sig) return;
    if (phone.reviewFail === sig && now < (phone.reviewRetryAt || 0)) return;
    phone.reviewSent = sig;
    Promise.resolve(host.phoneReview(weeks)).then(function (r) {
      if (r && r.ok) { phone.reviewFail = null; phone.reviewRetryAt = 0; return; }
      var st = r && typeof r.status === 'number' ? r.status : 0;
      phone.reviewSent = null; phone.reviewFail = sig;
      phone.reviewRetryAt = Date.now() + (st >= 400 && st < 500 ? REVIEW_RETRY_4XX_MS : REVIEW_RETRY_MS);
      if (st !== 404) phone.err = phoneErrText(r);
    }, function () { phone.reviewSent = null; phone.reviewFail = sig; phone.reviewRetryAt = Date.now() + REVIEW_RETRY_MS; });
  }

  var PLAN_EVERY_MS = 12 * 3600e3;
  function phonePlanSync() {
    if (!phoneOn() || !state || !ext.agendaJson || !host.phonePlan) return Promise.resolve();
    if (phone.planRun) return phone.planRun;
    var now = Date.now(), items, sig, kid = null;
    try { items = L.blockPlan(state, L.BRAIN.forNotices(state, adessoEvents()), now); sig = JSON.stringify(items); } catch (e) { console.error('blockPlan', e); return Promise.resolve(); }
    if (phone.planSig === sig && phone.planKey === phone.keyId && now - phone.planAt < PLAN_EVERY_MS) return Promise.resolve();
    if (phone.planFail === sig && now < phone.planRetryAt) return Promise.resolve();
    phone.planRun = phoneKey().then(function (k) {
      kid = phone.keyId;
      return Promise.all(items.map(function (x) {
        return PHC.encrypt(k, { id: x.id, title: x.title, body: oneLineCut(x.body, 600), at: x.at }).then(function (e) { return { at: x.at, iv: e.iv, ct: e.ct }; });
      }));
    }).then(function (list) { return host.phonePlan(list); }).catch(function (e) { return { ok: false, status: 0, error: errText(e) }; }).then(function (r) {
      phone.planRun = null;
      if (r && r.ok) { phone.planSig = sig; phone.planKey = kid; phone.planAt = Date.now(); phone.planFail = null; phone.planOff = false; return; }
      var st = r && typeof r.status === 'number' ? r.status : 0, no = st === 404 || st === 400 || st === 413 || !!(r && r.error === 'bad_request');
      if (no) phone.planOff = true;
      phone.planFail = sig; phone.planRetryAt = Date.now() + (no ? REVIEW_RETRY_4XX_MS : REVIEW_RETRY_MS);
      if (st !== 404) phone.err = phoneErrText(r);
    });
    return phone.planRun;
  }

  function phoneStartNotice(id) {
    return phonePlanSync().then(function () {
      if (!phone.planOff) return false;
      var x = L.blockPlan(state, L.BRAIN.forNotices(state, adessoEvents()), Date.now()).filter(function (p) { return p.id === id; })[0];
      return x ? phoneNotify(x.id, x.title, x.body) : false;
    });
  }

  function phoneLlmFor(item) {

    if (item && (item.t === 'capture' ? /\?|^\s*(?:quant|quand|qual|come |perch|cosa |cos['’]|che |chi |dove |a che ora|da quanto|dimmi |mostrami )/i : /\?\s*$/).test(String(item.text || ''))) return Promise.resolve(undefined);

    if (item && item.t === 'meal' && phoneSettings().llm && host.llmExtract && L.mealNeedsLlm(item, { store: nut.store, base: nut.base })) {
      return Promise.resolve(host.llmExtract(PHRASE.prompt(item.text))).then(function (r) { return r && r.ok && typeof r.text === 'string' ? r.text : null; }, function () { return null; });
    }
    if (!item || item.t !== 'capture' || !phoneSettings().llm || !host.llmExtract) return Promise.resolve(undefined);
    var home = (state.settings.agenda || {}).home, day = L.phoneItemDay(item, ui.today);
    if (!L.phoneCaptureNeedsLlm(item.text, day, home)) return Promise.resolve(undefined);
    return Promise.resolve(host.llmExtract(L.phoneLlmPrompt(item.text, day))).then(function (r) {
      return r && r.ok && typeof r.text === 'string' ? L.parsePhoneLlm(r.text, day) : null;
    }, function () { return null; });
  }

  function phoneCalendar(p) {
    if (p.gap) return gapWrite(p);
    return calWrite(p).then(function (r) {
      var a = L.applyCalendarResult(state, p.key, r);
      if (a && a.needAuth) ui.calNeedsAuth = true;
      if (a && a.ok) toast({ icon: ic('cal'), title: 'In calendario dal telefono', body: esc(p.title) });
      else toast({ icon: ic('alert'), title: 'Non scritto nel calendario', body: esc(calErrText(a && a.error)) });
      return !!(a && a.ok);
    });
  }
  function phoneDecrypt(items) {
    return phoneKey().then(function (k) {
      return Promise.all(items.map(function (it) {
        return PHC.decrypt(k, it).then(function (o) { return { id: it.id, item: o }; }, function () { return { id: it.id, item: null }; });
      }));
    });
  }

  function phoneMealsSave(store) {
    var prev = L.foodOf(state), next = buildFoodIndex();
    L.attachFood(state, next);
    (F.changedDates(prev, next) || []).forEach(function (d) { touchRange(d, d); });
    return saveFoodNow({ rethrow: true }).then(function () { if (nut.store !== store) throw new Error('il diario è cambiato durante il salvataggio'); });
  }

  function phonePull() {
    if (!phoneOn() || phone.pulling || !state) return Promise.resolve();
    phone.pulling = true;
    var readIds = [], changedAny = false, notify = false;
    var mealStore = null;
    var got = [], gotMeal = false;
    var asks = [];
    var gymNext = null, gymDates = [], hold = null;

    return Promise.resolve(gym.store ? null : loadGym().then(function () { if (gym.store) attachAutoNow(); })).then(function () {
      return host.phonePull();
    }).then(function (r) {
      if (!r || !r.ok) { phone.err = phoneErrText(r); return null; }
      phone.lastPull = Date.now(); phone.err = null;
      var o = parse(r.text), items = o && Array.isArray(o.items) ? o.items.filter(function (x) { return x && /^\d{13}-\d{4}$/.test(x.id); }) : [];
      if (!items.length) return null;
      items.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
      return phoneDecrypt(items).then(function (list) {

        if (!list.some(function (x) { return !x.item; })) return list;
        return phoneDecrypt(items);
      }).then(function (list) {
        return list.reduce(function (p, x) {
          return p.then(function () {
            readIds.push(x.id);
            if (!x.item) return null;
            if (x.item.t === 'ask') { asks.push(x.item); return null; }
            var meal = L.isMealItem(x.item);
            if (meal && nut.readErr) { hold = 'Pasti in attesa: food.json non si legge.'; return null; }
            return phoneLlmFor(x.item).then(function (llm) {
              var res = L.applyPhoneItem(state, x.item, Date.now(), { ctx: glanceCtx(), llm: llm, gym: gymNext || gym.store,
                food: meal ? { store: nut.store, base: nut.base } : null });
              var line = L.phoneGot(state, x.item, res);
              if (line && !res.calendar) { got.push(line); if (meal) gotMeal = true; }
              if (res.meal && res.ok) {
                mealStore = nut.store; changedAny = true;
                if (res.said) toast({ icon: ic('fork'), title: 'Dal telefono', body: esc(res.said) });
              }
              if (res.retry) { hold = 'Sedute in attesa: gym.json non si legge.'; return null; }
              if (res.gymChanged) gymNext = res.gym;
              if (res.dates) { gymDates = gymDates.concat(res.dates); return null; }
              if (res.ok && !res.dup) changedAny = true;
              if (res.notify) notify = true;
              if (res.vacation) touchRange(res.vacation.from, res.vacation.to);
              if (res.date && res.applied) touchRange(res.date, res.date);

              if (res.calendar) return phoneCalendar(res.calendar).then(function (ok) { if (line || !ok) got.push(ok ? line : 'Non scritto nel calendario: ' + L.cutWord(res.calendar.title, 80)); });
              return null;
            });
          });
        }, Promise.resolve());
      });
    }).then(function () {
      if (!readIds.length) return null;

      return (mealStore ? phoneMealsSave(mealStore) : Promise.resolve()).catch(function (e) {
        hold = 'Pasti non salvati sul Mac, riprovo tra poco: ' + errText(e);
      }).then(function () { return gymNext ? saveGym(gymNext) : null; }).then(function () {
        if (gymNext) { gym.store = gymNext; attachAutoNow(); changedAny = true; }
        gymDates.forEach(function (d) { touchRange(d, d); });
      }, function (e) {
        hold = 'Sedute non salvate sul Mac, restano sul telefono: ' + errText(e);
        ui.notice = { kind: 'err', text: hold };
      }).then(function () {
        if (changedAny) changed(null, true);

        return saveNow();
      }).then(function () {
        return hold ? null : host.phoneAck(readIds[readIds.length - 1], readIds);
      }).then(function (r) {
        if (hold) { phone.err = hold; renderBanner(); }
        else if (!r || !r.ok) phone.err = phoneErrText(r);
        else if (asks.length) phoneAnswer(asks);

        var n = hold ? null : L.phoneGotNotice(got, gotMeal);
        if (n) host.notify(L.notifTitle(n), n.body, { id: n.id });
        if (changedAny) phoneQueue(notify);
        return null;
      });
    }).catch(function (e) { phone.err = 'Ritiro non riuscito: ' + errText(e); })
      .then(function () { phone.pulling = false; if (ui.tab === 'impostazioni') softRender(); });
  }

  function phoneAnswer(list) {
    if (!L.askOn(state, 'on', ui.today)) return Promise.resolve();
    var said = [];
    return Promise.resolve().then(function () {
      var P = ASK.forPhone(askData());
      return list.reduce(function (p, x) {
        return p.then(function () {
          var q = String(x.text || '').trim().slice(0, 300);
          if (!q || !(Date.now() - x.at < ASK_KEEP_MS) || phone.asks.some(function (a) { return a.at === x.at; })) return null;
          return askAnswer(P, q).then(function (c) {
            phone.asks = phone.asks.concat([{ at: x.at, q: q, a: c }]).slice(-Math.min(20, Math.max(5, list.length)));
            said.push(c.unknown ? null : { title: c.head || q, body: c.text });
          });
        });
      }, Promise.resolve());
    }).then(function () { return said.length ? phonePush(true) : null; }).then(function () {
      said.forEach(function (s) { if (s) phoneNotify('chiedi', s.title, s.body); });
    }).catch(function (e) { console.error('chiedi, telefono', e); });
  }

  function phoneTick() {
    if (!phoneOn()) return;
    var now = Date.now();
    if (now - phone.lastPull >= PHONE_PULL_MS) phonePull();
    var d = new Date(now), at21 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 21, 0).getTime();
    if (now >= at21 && phone.lastSync < at21 && phone.evening !== ui.today) { phone.evening = ui.today; phonePush(true); }
    else if (now - (phone.resetAt || 0) < 10 * 60e3) phonePush(false);
    else if (now - phone.checkAt >= PHONE_CHECK_MS) { phone.checkAt = now; phoneQueue(false); }
    phoneWhenSync();
    phoneReviewSync();
    phonePlanSync();
  }
  function phoneStart() {
    if (!host.isNative) return;
    phoneStatusLoad().then(function () { phoneWhenSync(); phoneReviewSync(); phonePlanSync(); });
  }

  function phoneQrHide() {
    clearTimeout(phone.qrTimer); phone.qrTimer = null;
    if (!phone.qr) return;
    phone.qr = null; softRender();
  }
  function phoneQrShow() {
    if (!host.isNative) { phone.msg = { kind: 'muted', text: 'Il collegamento col telefono c\'è solo nell\'app Mac.' }; softRender(); return; }
    if (phone.qrBusy) return;
    phone.qrBusy = true; phone.msg = null; softRender();
    Promise.resolve(host.phoneSetup()).then(function (r) {
      if (r && r.ok && typeof r.link === 'string') {
        phone.qr = QR.svg(r.link, { ecl: 'M', margin: 4, dark: '#111111', light: '#ffffff', title: 'QR per collegare il telefono' });
        clearTimeout(phone.qrTimer);
        phone.qrTimer = setTimeout(phoneQrHide, PHONE_QR_MS);
        phoneStatusLoad().then(function () { phonePush(false); });
      } else if (r && r.error === 'setup_terminal') {
        phone.msg = { kind: 'muted', text: 'Si è aperto il Terminale: completa la configurazione, poi premi di nuovo «Mostra il QR».' };
      } else phone.msg = { kind: 'err', text: r && r.error === 'project_not_found' ? 'Non trovo phone/setup.sh nella cartella del progetto.' : 'Non riesco ad aprire il Terminale.' };
    }, function (e) { phone.msg = { kind: 'err', text: errText(e) }; }).then(function () { phone.qrBusy = false; softRender(); });
  }
  function phoneReset() {
    phone.resetAsk = false; phoneQrHide();
    Promise.resolve(host.phoneReset()).then(function (r) {
      phone.resetAt = Date.now(); phone.whenSent = null; phone.reviewSent = null; phone.reviewFail = null; phone.reviewRetryAt = 0; phone.planSig = null; phone.planFail = null;
      phone.msg = r && r.ok ? { kind: 'muted', text: 'Si è aperto il Terminale con il nuovo collegamento. Quando ha finito, mostra il QR, inquadralo con l\'iPhone, apri il link in Safari e aggiungi di nuovo la pagina alla schermata Home. Poi togli l\'icona vecchia.' }
        : { kind: 'err', text: r && r.error === 'project_not_found' ? 'Non trovo phone/setup.sh nella cartella del progetto.' : 'Non riesco ad aprire il Terminale.' };
      softRender();
    }, function (e) { phone.msg = { kind: 'err', text: errText(e) }; softRender(); });
  }
  function phoneSection() {
    var ps = phoneSettings(), html = '<div class="set-section" id="set-phone"><h3>' + ic('iphone') + ' Telefono</h3><div class="card">';
    if (!host.isNative) html += '<p class="status-line muted">Il collegamento col telefono c\'è solo nell\'app Mac.</p>';
    else {
      var st = phone.paired ? 'Collegato' : phone.config ? 'Configurazione non valida' : 'Non collegato';
      var parts = [st];
      if (phone.paired) parts.push(phone.lastSync ? 'ultimo invio alle ' + hhmm(new Date(phone.lastSync)) : 'nessun invio');
      if (phone.paired) parts.push(phone.lastPull ? 'ultimo ritiro alle ' + hhmm(new Date(phone.lastPull)) : 'nessun ritiro');
      html += '<p class="status-line ' + (phone.paired && !phone.err ? 'ok' : 'muted') + '">' + esc(parts.join(' · ')) + '</p>';
      if (phone.err) html += '<p class="status-line err">' + esc(phone.err) + '</p>';
    }
    html += msgLine(phone.msg);
    html += '<div class="rowline">' + (phone.qr
      ? '<button class="btn btn-sm" data-act="phone-qr-hide" data-key="phone-qr-hide">Nascondi il QR</button>'
      : '<button class="btn btn-sm" data-act="phone-qr" data-key="phone-qr"' + (host.isNative && !phone.qrBusy ? '' : ' disabled') + '>Mostra il QR</button>') +
      (phone.resetAsk
        ? '<button class="btn btn-sm btn-danger" data-act="phone-reset-ok" data-key="phone-reset-ok">Sì, nuovo collegamento</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="phone-reset-cancel" data-key="phone-reset-cancel">Annulla</button>'
        : '<button class="btn btn-sm" data-act="phone-reset" data-key="phone-reset"' + (host.isNative ? '' : ' disabled') + '>Nuovo collegamento</button>') + '</div>';
    if (phone.resetAsk) html += '<p class="status-line muted">Il telefono di adesso smette di funzionare e l\'icona va rifatta col nuovo QR. Prima apri la pagina sul telefono con la rete: sotto il titolo non deve esserci niente «in attesa» e nelle sue impostazioni «Sedute non ancora sul Mac» deve essere 0. Quello che manca non può più arrivare.</p>';
    if (phone.qr) html += '<div class="phone-qr">' + phone.qr + '</div><p class="hint">Inquadra con la fotocamera dell\'iPhone e apri il link in Safari. Il QR contiene la chiave: non mostrarlo ad altri. Sparisce tra 2 minuti.</p>';
    html += '<div class="rowline"><label class="check grow"><input type="checkbox" data-act="phone-llm" data-key="phone-llm"' + (ps.llm ? ' checked' : '') + '>Capire le frasi lunghe con il modello linguistico</label></div>' +
      '<div class="rowline"><label class="check grow"><input type="checkbox" data-act="note-llm" data-key="note-llm"' + (ps.note !== false ? ' checked' : '') + '>Leggere la nota del giorno e dire su cosa spingere domani</label></div>' +
      '<div class="rowline"><label class="grow" for="phoneWhen">Notifica del briefing al mattino</label><input type="time" id="phoneWhen" data-act="phone-when" data-key="phone-when" value="' + esc(ps.when) + '" aria-label="Ora della notifica del briefing"></div>' +
      '<p class="hint">Sul telefono vanno agenda, cose da fare, studio, allenamento, mangiare, esami, persone, proposte, ricordi e, per rispondere alle domande, gli ultimi 62 giorni delle tue misure e delle abitudini, senza peso, girovita, stress e abitudini private. Tutto cifrato. Al modello linguistico che scegli tu (vedi README) vanno il testo di una cattura o di un pasto (anche scritto qui) che le regole non capiscono e la nota del giorno, con i prossimi esami e la seduta di domani. Una nota che nomina un\'abitudine privata non parte.</p></div></div>';
    return html;
  }

  function sourcesInfo() {
    var v = ext.vault, b = v && v.briefings || {};
    return { garmin: ext.garminJson, strava: ext.strava, agenda: ext.agendaJson, calNeedsAuth: ui.calNeedsAuth === true,
      vault: v ? { mtimes: v.mtimes || {} } : null,
      mail: typeof b.text === 'string' || typeof (b.yesterday || {}).text === 'string' ? { date: b.date, old: b.date !== ui.today || typeof b.text !== 'string' } : null,
      gmail: typeof MAIL !== 'undefined' && MAIL.on(state) && (ext.mailJson || (ext.mailAgent || {}).token) ? ext.mailJson || null : undefined,
      phone: { paired: phone.paired === true, lastSync: phone.lastSync, lastPull: phone.lastPull, err: phone.err || null },
      settings: state.settings };
  }

  function srcHM(ms) {
    var d = new Date(ms), day = L.ymd(d);
    return d.getHours() + ':' + L.pad(d.getMinutes()) + (day === ui.today ? '' : ' del ' + L.shortIT(day));
  }

  function fontiSection() {
    var v = { verdict: '—', rows: [] }, fa = ext.fileAt || {};
    try { v = L.sourcesView(sourcesInfo(), Date.now()); } catch (e) { console.error('sourcesView', e); }
    var html = '<div class="set-section" id="set-fonti"><h3>' + ic('link') + ' Fonti</h3><div class="card">' +
      '<p class="set-verdict">' + esc(v.verdict) + '</p>';
    v.rows.forEach(function (r) {
      var ms = fa[r.id], title = [r.title || '', typeof ms === 'number' && ms > 0 ? 'file scritto alle ' + srcHM(ms) : ''].filter(Boolean).join(', ');
      html += '<div class="row src">' + statusLine(r, ['ok'], { title: title, feeds: r.feeds ? 'Alimenta: ' + r.feeds : '' }) + '</div>';
    });
    return html + '</div></div>';
  }
  function renderImpostazioni() {
    var html = fontiSection() + '<div class="set-section" id="set-abitudini"><h3>' + ic('sun') + ' Abitudini</h3>';
    state.habits.forEach(function (h, i) { html += habitCard(h, i); });
    html += '<div class="addrow"><input type="text" id="newName" data-key="newName" placeholder="Nome della nuova abitudine" aria-label="Nome della nuova abitudine">' +
      '<select id="newType" data-key="newType" aria-label="Tipo"><option value="check">Spunta</option><option value="number">Numero</option><option value="rating">Voto 1–5</option><option value="avoid">Da evitare</option><option value="daynote">Nota del giorno</option></select>' +
      '<select id="newArea" data-key="newArea" aria-label="Area">' + areaOptions(null) + '</select>' +
      '<button class="btn" data-act="add" data-key="add">' + ic('plus') + 'Aggiungi</button></div>' +
      '<p class="hint">Le abitudini non si cancellano: archiviandole spariscono da quel giorno in poi e lo storico resta.</p></div>';

    var sd = startDate();
    html += '<div class="set-section" id="set-inizio"><h3>' + ic('cal') + ' Inizio del tracking</h3><div class="card"><div class="rowline">' +
      '<label class="grow" for="setStart">Data di inizio<small>' + (sd ? (sd > ui.today ? 'parte ' + (L.addDays(ui.today, 1) === sd ? 'domani' : 'il ' + dmy(sd)) : 'attivo dal ' + dmy(sd)) : 'nessun limite') + '</small></label>' +
      '<input type="date" id="setStart" data-act="start-date" data-key="start-date" value="' + esc(sd || '') + '" aria-label="Data di inizio del tracking"></div>' +
      '<p class="hint">Prima di questa data niente è richiesto: niente mancate, penalità, notifiche o scritture nel vault. Serie, percentuali e gioco (XP, scudi, livelli, medaglie) partono da qui.</p></div></div>';

    html += '<div class="set-section" id="set-vacanze"><h3>' + ic('palm') + ' Vacanze</h3><div class="card">';
    var vs = (state.vacations || []).slice().sort(function (a, b) { return a.from < b.from ? -1 : 1; });
    if (vs.length) {
      vs.forEach(function (v) {
        var past = v.to < ui.today, now = v.from <= ui.today && v.to >= ui.today;
        if (ui.vacEdit === v.id) {
          html += '<div class="rowline vac-row editing"><span class="vac-ic">' + ic('palm') + '</span>' +
            '<input type="text" id="vacEditName" data-key="vacEditName" value="' + esc(v.name) + '" aria-label="Nome della vacanza" maxlength="60">' +
            '<label class="dl">dal <input type="date" id="vacEditFrom" data-key="vacEditFrom" value="' + esc(v.from) + '" aria-label="Primo giorno"></label>' +
            '<label class="dl">al <input type="date" id="vacEditTo" data-key="vacEditTo" value="' + esc(v.to) + '" aria-label="Ultimo giorno (incluso)"></label>' +
            '<button class="btn btn-sm" data-act="vac-save" data-id="' + esc(v.id) + '" data-key="vac-save">Salva</button>' +
            '<button class="btn btn-sm btn-ghost" data-act="vac-cancel" data-key="vac-cancel">Annulla</button></div>' +
            (ui.vacEditErr ? '<p class="status-line err">' + esc(ui.vacEditErr) + '</p>' : '');
          return;
        }
        html += '<div class="rowline vac-row"><span class="vac-ic">' + ic('palm') + '</span><span class="grow"><b>' + esc((v.type === 'esame' ? 'Esame: ' : '') + v.name) + '</b> <span class="muted">' + dmy(v.from) + ' – ' + dmy(v.to) +
          ' · ' + plural(L.diffDays(v.from, v.to) + 1, 'giorno', 'giorni') + (now ? ' · in corso' : past ? ' · passata' : '') + '</span></span>' +
          '<button class="btn btn-sm" data-act="vac-edit" data-id="' + esc(v.id) + '" data-key="vac-edit:' + esc(v.id) + '">' + ic('note') + 'Modifica</button>' +
          '<button class="btn btn-sm btn-danger" data-act="vac-del" data-id="' + esc(v.id) + '" data-key="vac-del:' + esc(v.id) + '">' + ic('trash') + 'Rimuovi</button></div>';
      });
    } else html += '<p class="empty">Nessuna vacanza.</p>';
    html += '<div class="addrow"><input type="text" id="vacName" data-key="vacName" placeholder="Nome, es. Montagna" aria-label="Nome della vacanza" maxlength="60">' +
      '<label class="dl">dal <input type="date" id="vacFrom" data-key="vacFrom" aria-label="Primo giorno"></label>' +
      '<label class="dl">al <input type="date" id="vacTo" data-key="vacTo" aria-label="Ultimo giorno (incluso)"></label>' +
      '<button class="btn" data-act="vac-add" data-key="vac-add">' + ic('plus') + 'Aggiungi vacanza</button></div>' +
      (ui.vacErr ? '<p class="status-line err">' + esc(ui.vacErr) + '</p>' : '') +
      '<p class="hint">In vacanza le abitudini senza «vale anche in vacanza» non sono richieste: niente penalità e la serie non si rompe. Restano segnabili: fatte danno +' + L.VAC_BONUS_XP + ' XP extra (kcal escluse).</p></div></div>';
    html += agendaSection();
    html += mailSection();
    html += captureSection();
    html += phoneSection();
    html += giornataSection();

    html += '<div class="set-section" id="set-notifiche"><h3>' + ic('bell') + ' Notifiche</h3><div class="card">';
    var N = state.settings.notifications;
    (L.NOTIF_IDS || []).forEach(function (id) {
      var c = N[id] || { on: true, time: '' };
      var until = L.NOTIF_UNTIL && L.NOTIF_UNTIL[id];
      var sub = [NOTIF_HINT[id], until ? 'fino alle ' + until : ''].filter(Boolean).join(' · ');
      html += '<div class="rowline"><label class="grow" for="nf-' + id + '">' + esc(NOTIF_NAME[id] || id) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</label>' +
        '<input type="time" data-act="notif-time" data-id="' + id + '" data-key="notif-time:' + id + '" value="' + esc(c.time || '') + '" aria-label="Orario: ' + esc(NOTIF_NAME[id] || id) + '">' +
        '<input type="checkbox" class="switch" id="nf-' + id + '" data-act="notif-on" data-id="' + id + '" data-key="notif-on:' + id + '"' + (c.on ? ' checked' : '') + '></div>';
    });
    (L.NOTIF_FLAGS || []).forEach(function (id) {
      if (id === 'girovita-su' && !(CFG.waistAlert > 0)) return;
      var c = N[id] || { on: true };
      html += '<div class="rowline"><label class="grow" for="nf-' + id + '">' + esc(FLAG_NAME[id] || id) + '<small>quando succede</small></label>' +
        '<input type="checkbox" class="switch" id="nf-' + id + '" data-act="notif-on" data-id="' + id + '" data-key="notif-on:' + id + '"' + (c.on !== false ? ' checked' : '') + '></div>';
    });
    html += '<p class="hint">' + brainHint() + 'Ogni notifica parte al massimo una volta al giorno. Se il Mac era spento all\'orario, la notifica della mattina arriva appena lo accendi (fino alle 12:00); le altre si recuperano solo entro 2 ore, o fino all\'ora scritta sotto il nome.</p></div></div>';
    html += adessoSection() + brainSection() + gapsSection();
    html += askSection();
    html += foodSettings() + trainingSection() + stravaSection() + garminSection() + backupSection();

    var snd = state.settings.sound || { on: true, volume: 0.4 };
    var vol = typeof snd.volume === 'number' ? snd.volume : 0.4;
    html += '<div class="set-section" id="set-suoni"><h3>' + ic(snd.on ? 'sound' : 'soundOff') + ' Suoni</h3><div class="card"><div class="rowline">' +
      '<label class="check grow"><input type="checkbox" data-act="sound-on" data-key="sound-on"' + (snd.on ? ' checked' : '') + '>Suoni del gioco (spunta, XP, penalità, livello, medaglia…)</label></div>' +
      '<div class="rowline"><label class="grow" for="setVol">Volume</label><input type="range" id="setVol" min="0" max="1" step="0.05" data-act="sound-vol" data-key="sound-vol" value="' + vol + '" style="--v:' + vol + '" aria-label="Volume"' + (snd.on ? '' : ' disabled') + '>' +
      '<button class="btn btn-sm" data-act="sound-test" data-key="sound-test"' + (snd.on ? '' : ' disabled') + '>' + ic('play') + 'Prova</button></div>' +
      '<p class="hint">Volume basso, al massimo due suoni insieme.</p></div></div>';

    var vetro = glassPref(), forced = glassSys || !!(glassMq && glassMq.matches);
    html += '<div class="set-section" id="set-vetro"><h3>' + ic('vetro') + ' Vetro</h3><div class="card"><div class="rowline"><span class="grow">Vetro delle schede</span>' +
      '<div class="seg" role="group" aria-label="Vetro delle schede">' + ['pieno', 'opaco'].map(function (v) {
        return '<button data-act="vetro" data-v="' + v + '" data-key="vetro:' + v + '" aria-pressed="' + (vetro === v) + '">' + (v === 'pieno' ? 'Pieno' : 'Opaco') + '</button>';
      }).join('') + '</div></div>' +
      '<p class="hint">' + (forced && vetro === 'pieno' ? 'Il sistema chiede meno trasparenza: il vetro resta opaco.' : 'Opaco: schede su un fondo pieno, senza trasparenza. Il cielo resta.') + '</p></div></div>';

    html += '<div class="set-section" id="set-animazioni"><h3>' + ic('animazioni') + ' Animazioni</h3><div class="card"><div class="rowline">' +
      '<label class="check grow"><input type="checkbox" data-act="motion" data-key="motion"' + (motionOn() ? ' checked' : '') + '>Animazioni quando si apre una scheda</label></div>' +
      '<p class="hint">Card, numeri, anelli, barre e linee entrano in un secondo. Con «Riduci movimento» del Mac restano ferme.</p></div></div>';

    html += '<div class="set-section" id="set-vault"><h3>' + ic('folder') + ' Vault Obsidian</h3><div class="card">';
    if (!host.isNative) html += '<p class="status-line">La scrittura nel vault è disponibile solo nell\'app Mac.</p>';
    html += '<div class="rowline"><label class="check grow"><input type="checkbox" data-act="vault-on" data-key="vault-on"' + (state.settings.vault.on ? ' checked' : '') + '>Scrivi nelle note giornaliere e settimanali del vault</label></div>';
    html += '<div class="rowline"><input type="text" id="vaultPath" data-key="vaultPath" value="' + esc(ui.vaultRoot || state.settings.vault.root) + '" aria-label="Cartella del vault">' +
      '<button class="btn btn-sm" data-act="vault-pick" data-key="vault-pick"' + (host.isNative ? '' : ' disabled') + '>Scegli…</button>' +
      '<button class="btn btn-sm" data-act="vault-apply" data-key="vault-apply"' + (host.isNative ? '' : ' disabled') + '>Usa questo percorso</button></div>';
    var st;
    if (host.isNative && noVault()) st = '<p class="status-line muted">' + (state.settings.vault.root ? 'Scrittura spenta.' : 'Nessuna cartella scelta: il vault è spento.') + '</p>';
    else if (host.isNative && ui.vaultExists === false) st = '<p class="status-line err">Cartella del vault non trovata.</p>';
    if (ui.vault.ok === false) st = (st || '') + '<p class="status-line err">Vault non scritto: ' + esc(ui.vault.msg) + '. I dati restano salvati nell\'app e la scrittura verrà ritentata.</p>';
    else if (ui.vault.ok === true) st = (st || '') + '<p class="status-line ok">Vault scritto alle ' + hhmm(ui.vault.at) + '.</p>';
    else if (!st) st = '<p class="status-line muted">Nessuna scrittura in questa sessione.</p>';
    html += st;
    if (state.vaultPending.length) html += '<p class="status-line muted">In attesa di scrittura: ' + state.vaultPending.slice().sort().map(L.shortIT).join(', ') + '</p>';
    html += '<div class="rowline"><button class="btn btn-sm" data-act="vault-now" data-key="vault-now"' + (vaultOn() ? '' : ' disabled') + '>Scrivi ora</button></div>' +
      '<div class="rowline"><label class="check grow"><input type="checkbox" data-act="vault-cal" data-key="vault-cal"' + (state.settings.vault.calendar ? ' checked' : '') + '>Metti da sola in Google Calendar le scadenze della nota ' + esc(L.NOTE_DL) + '</label></div>' +
      '<p class="hint">Spento: le scadenze del vault restano solo qui. Acceso: ogni scadenza che manca dal calendario viene aggiunta senza chiedere, fino a 5 per volta.</p>' +
      '<p class="hint">Che cosa scrive l\'app nel vault: il riepilogo tra <code>' + esc(L.START) + '</code> e <code>' + esc(L.END) +
      '</code>, sotto «## Abitudini», nelle note del giorno e della settimana (la nota si crea se manca); i campi allenamento, studio_ore ed energia in testa alla nota del giorno, se sono vuoti o mancano; la spunta delle caselle che chiudi da qui, nelle note ' + esc(L.NOTE_DL) + ', ' + esc(projNote('hub')) + ' e ' + esc(projNote('trip')) + '. Le abitudini private non vengono mai scritte.</p>';
    html += '</div></div>';

    html += '<div class="set-section" id="set-avvio"><h3>' + ic('mac') + ' Avvio</h3><div class="card"><div class="rowline">' +
      '<label class="check grow"><input type="checkbox" data-act="login" data-key="login"' + (ui.login ? ' checked' : '') + (host.isNative ? '' : ' disabled') + '>Apri 27 OS al login (nascosta, resta nella barra dei menu)</label></div></div></div>';

    html += '<div class="set-section" id="set-dati"><h3>' + ic('data') + ' Dati</h3><div class="card"><div class="rowline">' +
      '<button class="btn btn-sm" data-act="export" data-key="export">' + ic('download') + 'Esporta JSON</button>' +
      '<button class="btn btn-sm" data-act="import" data-key="import">' + ic('upload') + 'Importa JSON…</button>' +
      '<button class="btn btn-sm" data-act="reveal" data-key="reveal"' + (host.isNative ? '' : ' disabled') + '>' + ic('folder') + 'Mostra cartella dati</button></div>' +
      '<div class="rowline"><button class="btn btn-sm" data-act="export-summary" data-key="export-summary">' + ic('download') + 'Esporta riepilogo</button></div>' +
      '<p class="hint">Il riepilogo è un JSON con XP per giorno e mancate per abitudine, senza le abitudini private: serve per tarare penalità e livelli.</p>' +
      '<p class="hint">I dati stanno in ~/Library/Application Support/OS27/state.json (con copia state.bak.json); il diario alimentare in food.json (con food.bak.json); le sedute di Palestra in gym.json (con gym.bak.json); Strava in strava.json e runs.json (i km delle corse), Garmin in garmin.json.</p>' +
      '<p class="hint">Scorciatoie: 1–9 cambiano scheda, 0 apre Schermo, ← → cambiano giorno, f apre il focus, Esc chiude.</p></div></div>';

    html += '<div class="set-section" id="set-info"><h3>' + ic('question') + ' Info</h3><div class="card">' +
      '<p class="credits">Icone: Ionicons, licenza MIT; l\'omino della corsa è di MingCute (Apache 2.0), le faccine sono di Fluent UI System Icons (MIT), i loghi e poche altre di Phosphor Icons (MIT). Capitoli e trofeo d\'alloro: game-icons.net, di Lorc e Delapouite, CC BY 3.0. Le licenze sono in web/icons.</p>' +
      '<p class="credits">Alimenti: USDA FoodData Central, pubblico dominio. Ricerca in rete: Open Food Facts, licenza ODbL.</p>' +
      '<p class="credits">Opere: pubblico dominio e CC0, da Wikimedia Commons; Ercole e Alessandro sono disegni dell\'app (elenco in art/README.md)</p></div></div>';

    return '<header class="th"><h2 class="th-title on-sky">' + ic(TAB_ICON.impostazioni) + 'Impostazioni</h2></header><div class="set-lanes">' + html + '</div>';
  }

  function foodSettings() {
    if (host.isNative && nut.backups == null && !nut.backupsBusy) loadFoodBackups();
    return FU.settings(foodCtx({ msg: ui.foodMsg, backups: host.isNative ? nut.backups : [], restoreAsk: ui.foodRestoreAsk, delAsk: ui.foodDelAsk }));
  }

  function statusLine(info, okStates, extra) {
    var st = info.state, x = extra || {};
    var cls = okStates.indexOf(st) >= 0 ? 'ok' : st === 'none' || st === 'off' || st === 'wait' || st === 'stale' ? 'muted' : 'err';
    return '<p class="status-line ' + cls + '"' + (x.title ? ' title="' + esc(x.title) + '"' : '') + '><span class="dot"></span>' + esc(info.text) + '</p>' +
      (x.feeds ? '<p class="status-feeds">' + esc(x.feeds) + '</p>' : '');
  }
  function msgLine(m) { return m ? '<p class="status-line ' + (m.kind === 'ok' ? 'ok' : m.kind === 'muted' ? 'muted' : 'err') + '">' + esc(m.text) + '</p>' : ''; }
  function stravaSection() {
    var st = state.settings.strava || {}, on = st.on !== false, info = stravaInfo();
    var html = '<div class="set-section" id="set-strava"><h3>' + ic('gym') + ' Strava' +
      '<button class="btn btn-sm" data-act="strava-now" data-key="strava-now"' + (on && !ext.stravaBusy ? '' : ' disabled') + '>' + ic('refresh') + (ext.stravaBusy ? 'Aggiorno…' : 'Aggiorna ora') + '</button></h3><div class="card">';
    html += '<div class="rowline">' + statusLine(info, ['ok']) +
      '<button class="btn btn-sm" data-act="strava-auth" data-key="strava-auth"' + (host.isNative ? '' : ' disabled') + '>' + ic('link') + 'Ricollega Strava</button></div>';
    html += msgLine(ui.stravaMsg);
    html += '<div class="rowline"><label class="check grow"><input type="checkbox" data-act="strava-on" data-key="strava-on"' + (on ? ' checked' : '') + '>Palestra e corsa automatiche da Strava (controllo ogni 30 minuti, ultimi 14 giorni)</label></div>';
    var types = gymTypes();
    html += '<div class="rowline"><span class="grow">Tipi che contano come palestra</span><span class="type-chips">' + types.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('') + '</span></div>';
    html += '<div class="rowline"><input type="text" id="gymTypes" data-act="gym-types" data-key="gym-types" value="' + esc(types.join(', ')) + '" aria-label="Tipi di attività che contano come palestra, separati da virgola" spellcheck="false">' +
      '<button class="btn btn-sm" data-act="gym-types-save" data-key="gym-types-save">Salva tipi</button>' +
      '<button class="btn btn-sm btn-ghost" data-act="gym-types-reset" data-key="gym-types-reset">Predefiniti</button></div>';
    var seen = stravaSeenTypes();
    if (seen.length) html += '<p class="hint">Tipi visti negli ultimi giorni: ' + seen.map(function (x) { return esc(x.type) + ' (' + x.n + ')'; }).join(', ') + '.</p>';
    html += '<p class="hint">La corsa conta con attività di tipo ' + esc((L.STRAVA_RUN_TYPES || []).join(', ')) + '.</p>';
    html += '<p class="hint">Separati da virgola, come li scrive Strava (maiuscole comprese); vuoto = predefiniti (' + esc((L.STRAVA_GYM_TYPES || []).join(', ')) + '). Un\'attività di questi tipi segna la palestra come fatta, con il badge «Strava». Un valore messo a mano vince sempre (anche «non fatta»). La chiave resta nel Mac: «Ricollega Strava» apre il browser.</p>';
    return html + '</div></div>';
  }
  function stravaSeenTypes() {
    var days = ext.strava && ext.strava.days, cnt = {}, out = [];
    if (!days || typeof days !== 'object') return out;
    Object.keys(days).forEach(function (d) {
      (days[d] && Array.isArray(days[d].activities) ? days[d].activities : []).forEach(function (a) {
        if (a && typeof a.type === 'string') cnt[a.type] = (cnt[a.type] || 0) + 1;
      });
    });
    Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).forEach(function (k) { out.push({ type: k, n: cnt[k] }); });
    return out.slice(0, 12);
  }
  function parseGymTypes(text) {
    var out = [];
    String(text || '').split(',').forEach(function (x) {
      x = x.trim();
      if (x && x.length <= 40 && out.indexOf(x) < 0 && out.length < 20) out.push(x);
    });
    return out.length ? out : (L.STRAVA_GYM_TYPES || []).slice();
  }
  function setGymTypes(list) {
    var st = state.settings.strava;
    if (JSON.stringify(st.gymTypes) === JSON.stringify(list)) { queueRender(); return; }
    st.gymTypes = list; save();
    ui.stravaMsg = { kind: 'ok', text: 'Tipi salvati: ' + list.join(', ') + '.' };
    reattach(true);
  }
  function garminSection() {
    var g = state.settings.garmin || {}, info = garminInfo(), ag = ext.agent;
    var html = '<div class="set-section" id="set-garmin"><h3>' + ic('moon') + ' Garmin' +
      '<button class="btn btn-sm" data-act="garmin-kick" data-key="garmin-kick"' + (host.isNative && g.on === true ? '' : ' disabled') + '>' + ic('refresh') + 'Aggiorna ora</button></h3><div class="card">';
    html += statusLine(info, ['ok']);
    if (ext.garminErr) html += '<p class="status-line err">' + esc(ext.garminErr) + '</p>';

    var needKey = info.state === 'login' || (ag && ag.tokens === false);
    if (needKey) {
      var expired = info.state === 'login' && !(ag && ag.tokens === false) && /scaduta|revocata/.test(info.text || '');
      html += '<div class="cmd-box"><p><b>' + (expired ? 'Chiave Garmin scaduta o revocata.' : 'Manca la chiave Garmin.') + '</b> ' + (expired ? 'Creane una nuova' : 'Creala') +
        ' su connect.garmin.com → Impostazioni → Token API personale (scegli 1 anno), poi lancia nel Terminale:</p>' +
        '<code class="cmd" data-key="garmin-cmd" tabindex="0">' + esc(keyCmd()) + '</code>' +
        '<button class="btn btn-sm" data-act="copy-cmd" data-key="copy-cmd">' + ic('copy') + 'Copia comando</button></div>';
    } else if (ag && ag.tokens) {
      var ix = L.autoOf(state), ke = ix && ix.garmin && ix.garmin.keyExpires ? ix.garmin.keyExpires : ext.garminJson && L.isYmd(ext.garminJson.key_expires) ? ext.garminJson.key_expires : null;
      html += '<p class="status-line muted">Chiave Garmin trovata · ' + (ke ? 'scade il ' + (+ke.slice(8, 10)) + '/' + (+ke.slice(5, 7)) + '/' + ke.slice(0, 4)
        : 'scadenza non indicata: nel Terminale, dalla cartella del progetto, lancia <code>garmin/.venv/bin/python garmin/garmin_key.py --scadenza AAAA-MM-GG</code>') + '</p>';
    }
    var kwS = garminKeyWarnText();
    if (kwS) html += '<p class="status-line warnl">' + esc(kwS) + '</p>';
    html += msgLine(ui.garminMsg);
    if (!host.isNative) html += '<p class="status-line muted">La sincronizzazione con Garmin (agente ogni 30 minuti) si gestisce solo nell\'app Mac.</p>';
    html += '<div class="rowline"><label class="check grow"><input type="checkbox" data-act="garmin-on" data-key="garmin-on"' + (g.on === true ? ' checked' : '') + (ext.agentBusy ? ' disabled' : '') + '><span>Sincronizza Garmin (ogni 30 minuti e all\'avvio del Mac)' +
      (g.on === null ? '<small>non ancora deciso</small>' : '') + '</span></label></div>';
    html += '<div class="rowline"><label for="garminDir">Cartella del progetto</label><input type="text" id="garminDir" data-key="garminDir" value="' + esc(projectDir()) + '" aria-label="Cartella del progetto" spellcheck="false">' +
      '<button class="btn btn-sm" data-act="garmin-dir" data-key="garmin-dir">Usa questa cartella</button></div>';
    if (ag) {
      var bits = [];
      bits.push(ag.loaded ? 'agente attivo' : ag.installed ? 'agente installato ma non caricato' : 'agente non installato');
      if (ag.projectOk === false) bits.push('cartella del progetto non valida');
      bits.push(ag.tokens ? 'chiave trovata' : 'chiave da creare');
      html += '<p class="status-line ' + (ag.loaded && ag.tokens && ag.projectOk !== false ? 'ok' : 'muted') + '">' + esc(bits.join(' · ')) + '</p>';
      if (ag.log) html += '<p class="hint">Log: <code>' + esc(ag.log) + '</code></p>';
    }
    html += '<p class="hint">Lo script <code>garmin/garmin_sync.py</code> usa l\'API personale ufficiale di Garmin e scrive garmin.json ogni 30 minuti; la chiave resta in <code>~/.config/os27</code> e l\'app non la legge mai. Il punteggio del sonno si può sempre scrivere a mano: il manuale vince.</p>';
    return html + '</div></div>';
  }

  function mailSection() {
    var on = MAIL.on(state), ag = ext.mailAgent, linked = !!(ag && ag.token);
    return '<div class="set-section" id="set-posta"><h3>' + secIc('posta') + ' Posta</h3><div class="card">' + msgLine(ui.mailMsg) +
      '<div class="rowline"><label class="grow" for="mailOn">Cerca le scadenze nella posta<small>Gmail in sola lettura, ogni 30 minuti, e le note del briefing. Il testo delle mail non si salva e non esce dal Mac</small></label>' +
      '<input type="checkbox" class="switch" id="mailOn" data-act="mail-on" data-key="mail-on"' + (on ? ' checked' : '') + (ext.mailBusy ? ' disabled' : '') + '></div>' +
      '<div class="rowline"><span class="grow">Gmail<small>' + (linked ? 'collegata' : 'non collegata') + '</small></span>' +
      '<button class="btn btn-sm" data-act="mail-auth" data-key="mail-auth-set"' + (host.isNative ? '' : ' disabled') + '>' + ic('refresh') + (linked ? 'Ricollega' : 'Collega') + '</button>' +
      (linked ? '<button class="btn btn-sm btn-danger" data-act="mail-unlink" data-key="mail-unlink">' + ic('trash') + 'Scollega</button>' : '') + '</div></div></div>';
  }

  function agendaSection() {
    var g = state.settings.agenda || {}, ag = ext.agendaAgent;
    var html = '<div class="set-section" id="set-agenda"><h3>' + ic('cal') + ' Agenda e memoria' +
      '<button class="btn btn-sm" data-act="agenda-kick" data-key="agenda-kick"' + (host.isNative && g.on === true ? '' : ' disabled') + '>' + ic('refresh') + 'Aggiorna ora</button></h3><div class="card">';
    html += statusLine(agendaInfo(), ['ok']);
    if (ext.agendaErr) html += '<p class="status-line err">' + esc(ext.agendaErr) + '</p>';
    html += '<div class="cmd-box"><p><b>' + (ag && ag.config ? 'Per aggiungere un calendario' : 'Collega Google Calendar una volta nel Terminale') +
      '</b>: incolla il link segreto iCal (Google Calendar → Impostazioni → il calendario → «Indirizzo segreto in formato iCal»). Si può ripetere per ogni calendario.</p>' +
      '<code class="cmd" data-key="agenda-cmd" tabindex="0">' + esc(agendaCmd()) + '</code>' +
      '<button class="btn btn-sm" data-act="agenda-copy" data-key="agenda-copy">' + ic('copy') + 'Copia comando</button></div>';
    html += msgLine(ui.agendaMsg);
    if (!host.isNative) html += '<p class="status-line muted">L\'agenda (agente ogni 30 minuti) si gestisce solo nell\'app Mac.</p>';
    html += '<div class="rowline"><label class="check grow"><input type="checkbox" data-act="agenda-on" data-key="agenda-on"' + (g.on === true ? ' checked' : '') + (ext.agendaAgentBusy ? ' disabled' : '') +
      '><span>Sincronizza l\'agenda (ogni 30 minuti e all\'avvio del Mac)' + (g.on === null ? '<small>non ancora deciso</small>' : '') + '</span></label></div>';
    if (ag) {
      var bits = [ag.loaded ? 'agente attivo' : ag.installed ? 'agente installato ma non caricato' : 'agente non installato'];
      if (ag.projectOk === false) bits.push('cartella del progetto non valida');
      bits.push(ag.config ? 'calendari configurati' : 'nessun calendario configurato');
      html += '<p class="status-line ' + (ag.loaded && ag.config && ag.projectOk !== false ? 'ok' : 'muted') + '">' + esc(bits.join(' · ')) + '</p>';
      if (ag.log) html += '<p class="hint">Log: <code>' + esc(ag.log) + '</code></p>';
    }
    html += '<div class="rowline"><label for="agendaHome">Città di casa</label><input type="text" id="agendaHome" data-key="agendaHome" maxlength="60" value="' + esc(g.home || '') +
      '" aria-label="Città di casa" spellcheck="false"><button class="btn btn-sm" data-act="agenda-home" data-key="agenda-home">Usa questa città</button></div>' +
      '<p class="hint">Un luogo diverso da casa per 2 giorni o più diventa una proposta di vacanza da confermare.</p>';
    html += '<div class="rowline"><button class="btn btn-sm" data-act="vcf-pick" data-key="vcf-pick">' + ic('upload') + 'Importa compleanni da vCard…</button>' +
      '<input type="file" id="vcfFile" accept=".vcf,text/vcard" hidden></div><p class="hint">Google Contatti → Esporta → vCard. Il file si legge qui e non va da nessuna parte.</p>';
    function del(act, x) {
      return '<button class="btn btn-sm btn-danger" data-act="' + act + '" data-id="' + esc(x.id) + '" data-key="' + act + ':' + esc(x.id) + '">' + ic('trash') + 'Rimuovi</button>';
    }
    function row(name, meta, button) { return '<div class="rowline ag-row"><span class="grow"><b>' + esc(name) + '</b> <span class="muted">' + esc(meta) + '</span></span>' + button + '</div>'; }
    function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

    html += '<h4 class="sub-h">Dove sarò</h4>';
    var places = (state.places || []).slice().sort(function (a, b) { return cmp(a.from, b.from); });
    if (places.length) places.forEach(function (p) {
      html += row(p.place, dmy(p.from) + (p.to !== p.from ? ' – ' + dmy(p.to) : '') + (p.note ? ' · ' + p.note : '') + (p.to < ui.today ? ' · passato' : ''), del('place-del', p));
    });
    else html += '<p class="empty">Nessun luogo. Scrivilo in Oggi: «dal 10/8 al 17/8 sarò a Torino».</p>';

    html += '<h4 class="sub-h">Da ricordare</h4>';
    var memos = (state.memos || []).filter(function (m) { return m.kind !== 'compleanno' && m.kind !== 'scadenza' && m.kind !== 'documento'; }).sort(function (a, b) {
      return a.date && b.date ? cmp(a.date, b.date) : a.date ? -1 : b.date ? 1 : 0;
    });
    if (memos.length) memos.forEach(function (m) {
      html += row(m.text, (m.date ? dmy(m.date) : 'senza data') + (m.done ? ' · fatto' : '') + (m.kind === 'ricorda' ? ' · promemoria' : ''), del('memo-del', m));
    });
    else html += '<p class="empty">Niente da ricordare.</p>';

    html += '<h4 class="sub-h">Compleanni</h4>';
    var bd = (state.memos || []).filter(function (m) { return m.kind === 'compleanno' && m.date; }).sort(function (a, b) { return cmp(a.date.slice(5), b.date.slice(5)); });
    if (bd.length) {
      (ui.agendaAllBdays ? bd : bd.slice(0, 8)).forEach(function (m) { html += row(m.text, dm(m.date), del('memo-del', m)); });
      if (!ui.agendaAllBdays && bd.length > 8) html += '<button class="btn btn-sm btn-ghost" data-act="bdays-all" data-key="bdays-all">Mostra tutti (' + bd.length + ')</button>';
    } else html += '<p class="empty">Nessun compleanno.</p>';
    html += '<p class="hint">Lo script <code>agenda/agenda_sync.py</code> legge i calendari dal link iCal (sola lettura) e scrive agenda.json; la scrittura nel calendario (agenda/calendar_write.py, permesso calendar.events) avviene solo dopo un tuo «Sì», o da sola per le scadenze della nota ' + esc(L.NOTE_DL) + ' se lo accendi in Vault Obsidian. Le note del vault si leggono e basta: l\'app non ne tiene una copia.</p>';
    return html + '</div></div>';
  }

  var HOTKEY_NAMES = { 'opt-space': '⌥Spazio', 'ctrl-opt-space': '⌃⌥Spazio', 'cmd-shift-k': '⌘⇧K' };

  function hotkeyLoad() {
    if (!host.isNative || typeof host.hotkey !== 'function') return;
    Promise.resolve(host.hotkey()).then(function (r) { ext.hotkey = r && r.combo ? { combo: r.combo } : null; softRender(); }, function () {});
  }
  function setHotkey(combo) {
    if (!HOTKEY_NAMES.hasOwnProperty(combo)) return;
    if (!host.isNative) { ui.hotkeyMsg = { kind: 'muted', text: 'La scorciatoia globale c\'è solo nell\'app Mac.' }; softRender(); return; }
    ext.hotkeyBusy = true; softRender();
    Promise.resolve(host.hotkey(combo)).then(function (r) {
      if (r && r.ok) {
        ext.hotkey = { combo: r.combo };
        ui.hotkeyMsg = { kind: 'ok', text: 'Cattura con ' + (HOTKEY_NAMES[r.combo] || r.combo) + '.' };
      } else {
        ui.hotkeyMsg = { kind: 'err', text: r && r.error === 'busy' ? HOTKEY_NAMES[combo] + ' è già usata da un\'altra app: scegline un\'altra.'
          : 'Non riesco a usare ' + HOTKEY_NAMES[combo] + (r && r.error ? ' (' + r.error + ')' : '') + '.' };
        if (r && r.combo) ext.hotkey = { combo: r.combo };
      }
    }, function (e) { ui.hotkeyMsg = { kind: 'err', text: errText(e) }; }).then(function () { ext.hotkeyBusy = false; softRender(); });
  }
  function removePerson(id) {
    var list = Array.isArray(state.people) ? state.people : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) { list.splice(i, 1); return true; }
    return false;
  }
  function addPersonForm() {
    var name = L.oneLine(($('personName') || {}).value || '', 60), why = ($('personWhy') || {}).value || '';
    var raw = String(($('personEvery') || {}).value || '').trim(), every = parseInt(raw, 10);
    if (!name) { ui.peopleMsg = { kind: 'err', text: 'Scrivi un nome.' }; softRender(); return; }
    if (raw && (!/^\d+$/.test(raw) || every < 1 || every > 365)) { ui.peopleMsg = { kind: 'err', text: 'Ogni quanti giorni: un numero da 1 a 365.' }; softRender(); return; }
    var p = L.addContact(state, { name: name, why: why, every: raw ? every : null }, ui.today);
    ui.peopleMsg = p ? { kind: 'ok', text: 'Aggiunta: ' + p.name + '.' } : { kind: 'err', text: 'Non riesco ad aggiungerla.' };
    changed(null);
  }
  function captureSection() {
    function row(name, meta, act, id) {
      return '<div class="rowline"><span class="grow"><b>' + esc(name) + '</b> <span class="muted">' + esc(meta) + '</span></span>' +
        '<button class="btn btn-sm btn-danger" data-act="' + act + '" data-id="' + esc(id) + '" data-key="' + act + ':' + esc(id) + '">' + ic('trash') + 'Rimuovi</button></div>';
    }
    var cur = (ext.hotkey && ext.hotkey.combo) || 'opt-space';
    var html = '<div class="set-section" id="set-cattura"><h3>' + ic('note') + ' Cattura, persone e scadenze</h3><div class="card">';
    html += '<h4 class="sub-h">Cattura veloce</h4><div class="rowline"><label class="grow" for="hotkeyCombo">Scorciatoia</label>' +
      '<select id="hotkeyCombo" data-key="hotkeyCombo"' + (host.isNative && !ext.hotkeyBusy ? '' : ' disabled') + '>' +
      Object.keys(HOTKEY_NAMES).map(function (k) { return '<option value="' + esc(k) + '"' + (k === cur ? ' selected' : '') + '>' + esc(HOTKEY_NAMES[k]) + '</option>'; }).join('') +
      '</select><button class="btn btn-sm" data-act="hotkey-set" data-key="hotkey-set"' + (host.isNative ? '' : ' disabled') + '>Usa questa</button></div>' + msgLine(ui.hotkeyMsg) +
      '<p class="hint">Apre un piccolo pannello sopra le altre finestre: scrivi come nel campo di Oggi e premi Invio. Anche dal menu della barra: «Cattura…».</p>' +
      (host.isNative ? '' : '<p class="status-line muted">La scorciatoia globale c\'è solo nell\'app Mac.</p>');
    html += '<h4 class="sub-h">Persone da ricontattare</h4>';
    var people = (Array.isArray(state.people) ? state.people : []).slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'it'); });
    if (people.length) people.forEach(function (p) {
      html += row(p.name, [p.why, p.every ? 'ogni ' + p.every + ' giorni' : '', p.next ? 'entro il ' + dmy(p.next) : '', p.last ? 'sentita il ' + dmy(p.last) : '']
        .filter(Boolean).join(' · '), 'person-del', p.id);
    });
    else html += '<p class="empty">Nessuna persona. Scrivi in Oggi: «sentire Giada entro venerdì» o «sentire Elio ogni 7 giorni».</p>';
    html += '<div class="addrow"><input type="text" id="personName" data-key="personName" maxlength="60" placeholder="Nome" aria-label="Nome">' +
      '<input type="text" id="personWhy" data-key="personWhy" maxlength="120" placeholder="Perché (facoltativo)" aria-label="Perché">' +
      '<input type="text" inputmode="numeric" id="personEvery" data-key="personEvery" maxlength="3" placeholder="Ogni N giorni" aria-label="Ogni quanti giorni">' +
      '<button class="btn" data-act="person-add" data-key="person-add">' + ic('plus') + 'Aggiungi</button></div>' + msgLine(ui.peopleMsg) +
      '<p class="hint">Dal vault si leggono anche le righe «- [ ] … #ricontattare» (nota ' + esc(L.NOTE_DL) + ' e nota del progetto): quelle si spuntano nel vault.</p>';
    html += '<h4 class="sub-h">Scadenze lunghe e documenti</h4>';
    var dl = (state.memos || []).filter(function (m) { return m && (m.kind === 'scadenza' || m.kind === 'documento') && m.date; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    if (dl.length) dl.forEach(function (m) {
      html += row(m.text, (m.kind === 'documento' ? 'documento · scade il ' : 'scadenza · ') + dmy(m.date) + (m.yearly ? ' · ogni anno' : '') + (m.done ? ' · fatta' : ''), 'memo-del', m.id);
    });
    else html += '<p class="empty">Nessuna scadenza. Scrivi in Oggi: «passaporto scade 10/2029», «assicurazione 1/6 ogni anno».</p>';
    html += '<p class="hint">Avvisi in Oggi a 30, 7 e 1 giorno; prima di un viaggio all\'estero l\'app controlla che passaporto e carta d\'identità valgano 6 mesi oltre il ritorno.</p>';
    return html + '</div></div>';
  }
  function backupSection() {
    var html = '<div class="set-section" id="set-backup"><h3>' + ic('backup') + ' Copie di sicurezza' +
      (host.isNative ? '<button class="btn btn-sm" data-act="backup-now" data-key="backup-now">' + ic('backup') + 'Copia adesso</button>' : '') + '</h3><div class="card">';
    if (!host.isNative) return html + '<p class="status-line muted">Le copie automatiche ci sono solo nell\'app Mac.</p></div></div>';
    if (ext.backups == null && !ext.backupsBusy) loadBackups();
    html += msgLine(ui.backupMsg);
    var list = ext.backups || [];
    if (ext.backups == null) html += '<p class="empty">Carico l\'elenco…</p>';
    else if (!list.length) html += '<p class="empty">Nessuna copia ancora: la prima si fa al primo salvataggio di oggi.</p>';
    list.forEach(function (b) {
      var d = b.date, isPre = d === PRE_ID, name = isPre ? 'prima del ripristino' : 'del ' + dmy(d);
      if (ui.restoreAsk === d) {
        html += '<div class="rowline backup-row ask"><span class="grow"><b>Ripristinare la copia ' + name + '?</b> Lo stato attuale resta nella copia «prima del ripristino».</span>' +
          '<button class="btn btn-sm btn-danger" data-act="restore-ok" data-date="' + esc(d) + '" data-key="restore-ok">Sì, ripristina</button>' +
          '<button class="btn btn-sm btn-ghost" data-act="restore-cancel" data-key="restore-cancel">Annulla</button></div>';
      } else {
        html += '<div class="rowline backup-row"><span class="grow"><b>' + (isPre ? 'Prima del ripristino' : dmy(d)) + '</b>' +
          (isPre && b.at ? ' <span class="muted">' + esc(b.at) + '</span>' : '') + (d === ui.today ? ' <span class="tag">oggi</span>' : '') +
          (typeof b.size === 'number' ? ' <span class="muted">' + L.fmtNum(Math.max(0.1, Math.round(b.size / 102.4) / 10), 1) + ' KB</span>' : '') + '</span>' +
          '<button class="btn btn-sm" data-act="restore" data-date="' + esc(d) + '" data-key="restore:' + esc(d) + '">' + ic('restore') + 'Ripristina</button></div>';
      }
    });
    return html + '<p class="hint">Una copia al giorno di state.json in backups/, si tengono le ultime 14.</p></div></div>';
  }
  function loadBackups() {
    if (!host.listBackups) { ext.backups = []; return; }
    ext.backupsBusy = true;
    Promise.all([Promise.resolve(host.listBackups()).catch(function () { return []; }), loadPreRestore()]).then(function (r) {
      var l = r[0], pre = r[1];
      ext.backups = (Array.isArray(l) ? l : []).filter(function (b) { return b && L.isYmd(b.date); });
      if (pre) {
        var t = typeof pre.savedAt === 'string' ? new Date(pre.savedAt) : null, at = '';
        if (t && !isNaN(t.getTime())) at = dmy(L.ymd(t)) + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
        ext.backups.unshift({ date: PRE_ID, at: at, size: null });
      }
    }).catch(function () { ext.backups = []; }).then(function () { ext.backupsBusy = false; if (ui.tab === 'impostazioni') softRender(); });
  }

  var PRE_KEY = 'state-prima-ripristino', PRE_ID = 'prerestore';
  function loadPreRestore() {
    return Promise.resolve(host.load(PRE_KEY)).then(function (t) {
      var o = parse(t);
      return o && o.kind === 'prima-del-ripristino' && o.state && Array.isArray(o.state.habits) ? o : null;
    }).catch(function () { return null; });
  }

  function restoreDates(a, b) {
    var out = {}, maps = ['entries', 'skips', 'notes', 'dayNotes'];
    var same = function (x, y) { return JSON.stringify(x === undefined ? null : x) === JSON.stringify(y === undefined ? null : y); };
    var all = !same(a.habits, b.habits) || !same(a.vacations, b.vacations) || !same(a.settings && a.settings.startDate, b.settings && b.settings.startDate);
    maps.forEach(function (k) {
      var x = a[k] || {}, y = b[k] || {};
      Object.keys(x).concat(Object.keys(y)).forEach(function (d) {
        if (L.isYmd(d) && (all || !same(x[d], y[d]))) out[d] = true;
      });
    });
    if (all) {
      var lo = L.firstDay(b) || ui.today;
      for (var d = ui.today, i = 0; d >= lo && i < TOUCH_MAX; d = L.addDays(d, -1), i++) out[d] = true;
    }
    return Object.keys(out).sort();
  }
  function restoreBackup(date) {
    ui.restoreAsk = null;
    var pre = date === PRE_ID;
    var read = pre ? loadPreRestore().then(function (o) { return o ? o.state : null; })
      : Promise.resolve(host.readBackup(date)).then(parse);
    var label = pre ? 'prima del ripristino' : 'del ' + dmy(date);
    read.then(function (o) {
      if (!o || !Array.isArray(o.habits)) { ui.backupMsg = { kind: 'err', text: 'Copia ' + label + ' illeggibile: nulla è cambiato.' }; render(); return; }
      var old = state;
      var copy = { kind: 'prima-del-ripristino', savedAt: new Date().toISOString(), restoredFrom: pre ? null : date, state: old };

      return Promise.resolve(host.save(PRE_KEY, JSON.stringify(copy))).then(function () {
        state = ensureFields(L.normState(o, ui.today));

        state.vaultOwned = old.vaultOwned || {};
        state.vaultPending = (old.vaultPending || []).slice();
        attachAutoNow();
        attachFoodNow();
        replay();
        G.markSeen(state, game.events, ui.today);
        state.gameLog.seeded = true;
        hudLast = null;
        try { restoreDates(old, state).forEach(scheduleVault); } catch (e) { console.error('vault dopo il ripristino', e); }
        ext.backups = null;
        ui.backupMsg = { kind: 'ok', text: 'Copia ' + label + ' ripristinata. Lo stato di prima è nella copia «prima del ripristino».' };
        return saveNow().then(function () { refreshBar(); render(); });
      });
    }).catch(function (e) { ui.backupMsg = { kind: 'err', text: 'Ripristino non riuscito: ' + errText(e) + '. Nulla è cambiato.' }; render(); });
  }
  function backupNow() {
    Promise.resolve(saveNow()).then(function () { return host.backupNow(); }).then(function (r) {
      ui.backupMsg = r && r.ok ? { kind: 'ok', text: 'Copia del ' + dmy(r.date || ui.today) + ' fatta (' + plural(r.count || 1, 'copia', 'copie') + ' in tutto).' } : { kind: 'err', text: agentErr(r) };
      ext.backups = null; render();
    }).catch(function (e) { ui.backupMsg = { kind: 'err', text: errText(e) }; render(); });
  }
  function areaOptions(sel) {
    return '<option value=""' + (!sel ? ' selected' : '') + '>Nessuna area</option>' + L.AREAS.map(function (a) {
      return '<option value="' + a.id + '"' + (sel === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>';
    }).join('');
  }
  function habitCard(h, i) {
    var open = ui.editing === h.id;
    var tags = [TYPE_NAME[h.type], h.area ? areaName(h.area) : '', h.private ? 'privata' : '', h.vacation ? 'vale in vacanza' : '', h.timer ? 'cronometro' : '',
      h.archived ? 'archiviata dal ' + L.shortIT(h.archived) : '', L.openPause(h) ? 'in pausa dal ' + L.shortIT(L.openPause(h).from) : '', h.card ? 'in Oggi' : '',
      h.end ? 'fino al ' + L.shortIT(h.end) : '', h.start && h.start > ui.today ? 'dal ' + L.shortIT(h.start) : ''].filter(Boolean).join(' · ');
    var html = '<div class="hcard' + (h.archived ? ' arch' : '') + (open ? ' open' : '') + '"><div class="hcard-head">' + habitIcon(h) + '<div class="hname">' + esc(h.name) + '<small>' + esc(tags) + '</small></div>' +
      '<button class="btn btn-sm btn-icon" data-act="up" data-id="' + esc(h.id) + '" data-key="up:' + esc(h.id) + '" aria-label="Sposta su ' + esc(h.name) + '"' + (i === 0 ? ' disabled' : '') + '>' + ic('up') + '</button>' +
      '<button class="btn btn-sm btn-icon" data-act="down" data-id="' + esc(h.id) + '" data-key="down:' + esc(h.id) + '" aria-label="Sposta giù ' + esc(h.name) + '"' + (i === state.habits.length - 1 ? ' disabled' : '') + '>' + ic('down') + '</button>' +
      '<button class="btn btn-sm btn-ghost" data-act="edit" data-id="' + esc(h.id) + '" data-key="edit:' + esc(h.id) + '" aria-expanded="' + open + '">' + (open ? 'Chiudi' : 'Modifica') + '</button></div>';
    if (!open) return html + '</div>';
    var f = function (field, extra) { return ' data-field="' + field + '" data-id="' + esc(h.id) + '" data-key="f:' + esc(h.id) + ':' + field + (extra || '') + '"'; };
    html += '<div class="hcard-body">';
    html += '<div class="field"><label>Nome</label><input type="text"' + f('name') + ' value="' + esc(h.name) + '"></div>';
    html += '<div class="field"><label>Area</label><select' + f('area') + '>' + areaOptions(h.area) + '</select></div>';

    var cur = I.has('habit', h.icon) ? h.icon : I.has('habit', h.id) ? h.id : null;
    html += '<div class="field field-wide"><span class="lbl">Icona</span><div class="icon-grid" role="radiogroup" aria-label="Icona di ' + esc(h.name) + '" data-area="' + esc(h.area || 'none') + '">' +
      I.habitKeys().map(function (k) {
        var nm = k.replace(/-/g, ' ');
        return '<button type="button" class="icon-opt' + (cur === k ? ' on' : '') + '" role="radio" aria-checked="' + (cur === k) + '" data-act="pick-icon" data-id="' + esc(h.id) + '" data-v="' + k + '" data-key="icon:' + esc(h.id) + ':' + k + '" title="' + esc(nm) + '" aria-label="' + esc(nm) + '">' + I.game(k) + '</button>';
      }).join('') + '</div></div>';
    html += '<div class="field"><span class="lbl">Giorni attivi</span><div class="daypick">';
    [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      var on = h.days.indexOf(d) >= 0;
      html += '<label class="' + (on ? 'on' : '') + '" title="' + L.GIORNI[d] + '"><input type="checkbox"' + f('day', ':' + d) + ' data-day="' + d + '"' + (on ? ' checked' : '') + '>' + L.GIORNI_BREVI[d] + '</label>';
    });
    html += '</div></div>';
    html += '<div class="field"><label>Dal (opzionale)</label><input type="date"' + f('start') + ' value="' + (h.start || '') + '"></div>';
    html += '<div class="field"><label>Fino al (opzionale, incluso)</label><input type="date"' + f('end') + ' value="' + (h.end || '') + '"></div>';
    if (h.type === 'number') {
      html += '<div class="field"><label>Unità</label><input type="text"' + f('unit') + ' value="' + esc(h.unit) + '"></div>';
      if (L.DIARY_AUTO && L.DIARY_AUTO[h.auto]) {

        var ho = L.habitOn(state, h, ui.today);
        html += '<div class="field"><span class="lbl">Obiettivo</span><div class="goal-link"><b>' + (typeof ho.hi === 'number' ? L.kcalGoalText(ho) : '≥ ' + (h.unit === 'kcal' ? fmtInt(ho.goal) : L.fmtNum(ho.goal))) + ' ' + esc(h.unit || '') + '</b>' +
          '<button class="btn btn-sm" data-act="to-targets" data-key="to-targets:' + esc(h.id) + '">Obiettivo in Nutrizione</button></div></div>';
      } else {
        html += '<div class="field"><label>Obiettivo (vuoto = basta inserire un valore)</label><input type="text" inputmode="decimal"' + f('goal') + ' value="' + (h.goal != null ? L.fmtNum(h.goal) : '') + '"></div>';
        html += '<div class="field"><label>Verso</label><select' + f('dir') + '><option value=">="' + (h.dir !== '<=' ? ' selected' : '') + '>almeno (≥)</option><option value="<="' + (h.dir === '<=' ? ' selected' : '') + '>al massimo (≤)</option></select></div>';
      }
      html += '<div class="field"><label>Passo dei pulsanti − +</label><input type="text" inputmode="decimal"' + f('step') + ' value="' + L.fmtNum(h.step) + '"></div>';
      html += '<div class="field"><label>Decimali</label><select' + f('decimals') + '>' + [['', 'automatici'], ['0', '0'], ['1', '1'], ['2', '2']].map(function (o) {
        return '<option value="' + o[0] + '"' + (String(h.decimals == null ? '' : h.decimals) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>';
    }
    if (L.DIARY_AUTO && L.DIARY_AUTO[h.auto]) html += '<div class="field"><span class="lbl">Valore</span><p class="hint" style="margin:0">Automatico dal diario di Nutrizione (badge «Diario»); un valore scritto a mano in Oggi vince.</p></div>';
    html += '<div class="field"><label>Campo del frontmatter (opzionale)</label><input type="text"' + f('fm') + ' value="' + esc(h.fm || '') + '" placeholder="es. studio_ore"></div>';
    html += '<div class="field"><span class="lbl">Opzioni</span>' +
      '<label class="check"><input type="checkbox"' + f('vacation') + (h.vacation ? ' checked' : '') + '>Vale anche in vacanza</label>' +
      '<label class="check"><input type="checkbox"' + f('private') + (h.private ? ' checked' : '') + '>Privata (mai nel vault)</label>' +
      (h.type === 'number' ? '<label class="check"><input type="checkbox"' + f('timer') + (h.timer ? ' checked' : '') + '>Cronometro (somma le ore)</label>' : '') +
      (h.type === 'check' || h.type === 'number' ? '<label class="check"><input type="checkbox"' + f('card') + (h.card ? ' checked' : '') + '>Da spuntare in «Cosa devo fare oggi»</label>' : '') +
      '<label class="check"><input type="checkbox"' + f('pause') + (L.openPause(h) ? ' checked' : '') + '>In pausa (non richiesta, niente penalità)</label>' +
      '<label class="check"><input type="checkbox"' + f('archived') + (h.archived ? ' checked' : '') + '>Archiviata</label></div>';
    if (h.type === 'check') {
      html += '<div class="field wide"><span class="lbl">Etichetta per giorno (opzionale, es. sessioni Push / Pull / Legs)</span><div class="labels">';
      [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
        html += '<input type="text"' + f('label', ':' + d) + ' data-day="' + d + '" value="' + esc(h.labels[d] || '') + '" placeholder="' + L.GIORNI[d].slice(0, 3) + '" aria-label="Etichetta ' + L.GIORNI[d] + '">';
      });
      html += '</div></div>';
    }
    return html + '</div></div>';
  }
  function habitField(t) {
    var h = L.findHabit(state, t.getAttribute('data-id')); if (!h) return;
    var f = t.getAttribute('data-field'), val = t.value, n;
    switch (f) {
      case 'name': if (val.trim()) h.name = val.trim(); break;
      case 'area': h.area = L.AREA_IDS.indexOf(val) >= 0 ? val : null; break;
      case 'icon': if (/^[a-z0-9_-]{1,32}$/.test(val)) h.icon = val; break;
      case 'day':
        var d = +t.getAttribute('data-day');
        if (t.checked) { if (h.days.indexOf(d) < 0) h.days.push(d); } else h.days = h.days.filter(function (x) { return x !== d; });
        h.days.sort(); break;
      case 'start': h.start = L.isYmd(val) ? val : null; break;
      case 'end': h.end = L.isYmd(val) ? val : null; break;
      case 'unit': h.unit = val.trim(); break;
      case 'goal': n = L.parseNum(val); h.goal = val.trim() === '' ? null : (n == null ? h.goal : n); break;
      case 'dir': h.dir = val === '<=' ? '<=' : '>='; break;
      case 'step': n = L.parseNum(val); if (n && n > 0) h.step = n; break;
      case 'decimals': h.decimals = val === '' ? null : +val; break;
      case 'fm': n = val.trim(); if (/^[A-Za-z0-9_]+$/.test(n)) h.fm = n; else delete h.fm; break;
      case 'private':
        var wasPrivate = h.private;
        h.private = t.checked;
        if (h.private && !wasPrivate) touchHabitDays(h.id);
        break;
      case 'vacation': h.vacation = t.checked; break;
      case 'timer':
        if (t.checked) state.habits.forEach(function (x) { if (x !== h) x.timer = false; });
        h.timer = t.checked; break;
      case 'card': if (t.checked) h.card = true; else delete h.card; break;
      case 'pause': L.setHabitPause(h, t.checked, ui.today); break;
      case 'archived': h.archived = t.checked ? ui.today : null; break;
      case 'label':
        var k = t.getAttribute('data-day');
        if (val.trim()) h.labels[k] = val.trim(); else delete h.labels[k];
        break;
    }
    changed(null);
  }
  function genId(name) {
    var base = String(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'abitudine';
    if (base === 'vault' || base === 'timer' || base === 'game') base = base + '-1';
    var id = base, i = 2;
    while (L.findHabit(state, id)) id = base + '-' + (i++);
    return id;
  }
  function addHabit() {
    var inp = $('newName'), name = inp ? inp.value.trim() : '';
    if (!name) { if (inp) inp.focus(); return; }
    var type = $('newType').value, area = $('newArea').value || null;
    var id = genId(name);
    var h = L.normHabit({ id: id, name: name, type: type, start: ui.today, unit: '', step: 1, area: area,
      private: type === 'avoid',
      icon: I.has('habit', id) ? id : 'xp' });
    state.habits.push(h);
    ui.editing = h.id;
    changed(null);
  }
  function move(id, dir) {
    var i = state.habits.findIndex(function (h) { return h.id === id; }), j = i + dir;
    if (i < 0 || j < 0 || j >= state.habits.length) return;
    var tmp = state.habits[i]; state.habits[i] = state.habits[j]; state.habits[j] = tmp;
    save(); refreshBar(); queueRender();
  }
  function addVacation() {
    var name = ($('vacName') || {}).value || '', from = ($('vacFrom') || {}).value || '', to = ($('vacTo') || {}).value || '';
    if (!L.isYmd(from) || !L.isYmd(to)) { ui.vacErr = 'Scegli il primo e l\'ultimo giorno.'; queueRender(); return; }
    if (from > to) { ui.vacErr = 'L\'ultimo giorno viene prima del primo.'; queueRender(); return; }
    var v = L.addVacation(state, { name: name, from: from, to: to });
    if (!v) { ui.vacErr = 'Date non valide.'; queueRender(); return; }
    ui.vacErr = '';
    touchRange(v.from, v.to);
    changed(null);
    toast({ kind: 'vac', icon: ic('palm'), title: 'Vacanza aggiunta', body: esc(v.name) + ' · ' + dmy(v.from) + ' – ' + dmy(v.to) });
  }

  function saveVacation(id) {
    var v = (state.vacations || []).filter(function (x) { return x.id === id; })[0];
    if (!v) { ui.vacEdit = null; render(); return; }
    var name = (($('vacEditName') || {}).value || '').trim() || 'Vacanza', from = ($('vacEditFrom') || {}).value || '', to = ($('vacEditTo') || {}).value || '';
    if (!L.isYmd(from) || !L.isYmd(to)) { ui.vacEditErr = 'Scegli il primo e l\'ultimo giorno.'; render(); return; }
    if (from > to) { ui.vacEditErr = 'L\'ultimo giorno viene prima del primo.'; render(); return; }
    var oldFrom = v.from, oldTo = v.to;
    v.name = name.slice(0, 60); v.from = from; v.to = to;
    ui.vacEdit = null; ui.vacEditErr = '';
    touchRange(oldFrom, oldTo); touchRange(from, to);
    changed(null);
    toast({ kind: 'vac', icon: ic('palm'), title: 'Vacanza aggiornata', body: esc(v.name) + ' · ' + dmy(v.from) + ' – ' + dmy(v.to) });
  }
  function setProjectDir(val) {
    var g = state.settings.garmin, v = String(val || '').trim();
    if (v === g.projectDir && !(g.on === true && host.isNative)) { queueRender(); return; }
    g.projectDir = v; save();
    if (host.isNative && g.on === true) setGarminAgent(true);
    else if (host.isNative) {
      Promise.resolve(host.garminAgent({ projectDir: v })).then(function (r) { ext.agent = r || ext.agent; softRender(); }).catch(function () {});
      ui.garminMsg = { kind: 'ok', text: 'Cartella salvata.' }; softRender();
    } else { ui.garminMsg = { kind: 'ok', text: 'Cartella salvata.' }; softRender(); }
  }
  function copyText(txt) {
    var ok = function () { toast({ icon: ic('copy'), title: 'Comando copiato', body: 'Incollalo nel Terminale.' }); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).then(ok, fallback); return; }
    } catch (e) {  }
    fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var done = false;
      try { done = document.execCommand('copy'); } catch (e) { done = false; }
      ta.remove();
      if (done) ok();
      else { var el = document.querySelector('[data-key="garmin-cmd"]'); if (el) { var r = document.createRange(); r.selectNodeContents(el); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); } }
    }
  }

  function setStartDate(v) {
    if (!L.isYmd(v)) { queueRender(); return; }
    var old = startDate();
    if (v === old) return;
    state.settings.startDate = v;
    if (ui.date < v && v <= ui.today) ui.date = v;
    changed(null);
    if (old && v < old) {
      for (var d = v, i = 0; d < old && d <= ui.today && i < 60; d = L.addDays(d, 1), i++) if (L.hasDayData(state, d)) scheduleVault(d);
    }
  }

  function dayNeedsNote(d) {
    var has = function (o) { return !!(o && o[d] && (typeof o[d] !== 'object' || Object.keys(o[d]).length)); };
    if (has(state.entries) || has(state.skips) || has(state.notes) || has(state.dayNotes)) return true;
    return state.habits.some(function (h) { return h.logNextMorning && L.isRequiredOn(state, h, d); });
  }
  function scheduleClosingDays(t) {
    [L.addDays(t, -2), L.addDays(t, -1)].forEach(function (d) { if (dayNeedsNote(d)) scheduleVault(d); });
  }
  function touchRange(from, to) {
    for (var d = from, i = 0; d <= to && d <= ui.today && i < 60; d = L.addDays(d, 1), i++) scheduleVault(d);
  }

  var TOUCH_MAX = 4000;
  function touchHabitDays(id) {
    var h = L.findHabit(state, id);
    if (!h) return;
    var lo = L.firstDay(state) || ui.today;
    for (var d = ui.today, i = 0; d >= lo && i < TOUCH_MAX; d = L.addDays(d, -1), i++) {
      if (L.isRequired(h, d) || L.value(state, d, id) !== undefined || L.noteOf(state, d, id) || L.skipOf(state, d, id)) scheduleVault(d);
    }
  }

  function exportJSON() { download(JSON.stringify(state, null, 2), '27os-' + ui.today + '.json'); }

  function exportSummary() {
    var o;
    try { o = G.exportSummary(state, game, ui.today); } catch (e) { ui.notice = { kind: 'err', text: 'Riepilogo non riuscito: ' + errText(e) }; renderBanner(); return; }
    download(JSON.stringify(o, null, 2), '27os-riepilogo-' + ui.today + '.json');
    toast({ icon: ic('download'), title: 'Riepilogo esportato', body: '27os-riepilogo-' + ui.today + '.json' });
  }
  function download(text, name) {
    var blob = new Blob([text], { type: 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function importFile(file) {
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      var o = parse(String(r.result));
      if (!o || !Array.isArray(o.habits) || (o.entries && typeof o.entries !== 'object')) {
        ui.notice = { kind: 'err', text: 'File non valido: serve un JSON esportato da 27 OS.' };
      } else {
        var s = ensureFields(L.normState(o, ui.today));
        ui.importPreview = { state: s, name: file.name, habits: s.habits.length, days: Object.keys(s.entries).length };
      }
      renderBanner(); window.scrollTo(0, 0);
    };
    r.readAsText(file);
  }

  function commitText(t, full) {
    var act = t.getAttribute('data-act'), d = t.getAttribute('data-date');
    if (act === 'daynote') {
      var q = full && L.BRAIN.fromNote(state, glanceCtx(), d, t.value, Date.now());
      if (L.dayNoteOf(state, d) === t.value || beforeStart(d)) { if (q) changed(null, true); return; }
      if (full) ui.fxAnchor = anchorFrom(t, null);
      L.setDayNote(state, d, t.value);
      changed(d, !full);
      if (full) setTimeout(pushTick, 50);
    } else if (act === 'review') {
      var k = t.getAttribute('data-week');
      if (L.reviewOf(state, k) === t.value.trim()) return;
      L.setReview(state, k, t.value, ui.today);
      var to = L.weekRange(k).to;
      changed(to < ui.today ? to : ui.today, !full);
    }
  }

  document.addEventListener('error', artError, true);
  Array.prototype.forEach.call(document.querySelectorAll('[data-art] img'), function (img) {
    if (img.complete && !img.naturalWidth) artError({ target: img });
  });

  ['click', 'keydown', 'input'].forEach(function (n) { document.addEventListener(n, function () { moUntil = 0; }, true); });
  document.addEventListener('mousedown', function () { pointerDown = true; }, true);
  document.addEventListener('mouseup', function () {
    pointerDown = false;
    if (renderAfterPointer) { renderAfterPointer = false; setTimeout(queueRender, 0); }
  }, true);
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!t || t.disabled || !state) return;
    var act = t.getAttribute('data-act'), id = t.getAttribute('data-id'), d = t.getAttribute('data-date') || ui.date;
    if (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'button')) return;
    ui.hold = ui.fxAnchor = null; // another control is used: the field just left, saved at mousedown, does not hold the page any more
    var row = t.closest('[data-row]');
    var anchor = anchorFrom(t, row ? row.getAttribute('data-row') : id);
    switch (act) {
      case 'noop': break;
      case 'tab':
        ui.tab = t.getAttribute('data-tab'); ui.rowEdit = null;
        if (ui.tab === 'impostazioni') { ext.backups = null; ui.restoreAsk = null; nut.backups = null; ui.foodRestoreAsk = null; ui.foodDelAsk = null; }
        ui.brainAsk = ui.factsAll = false; ui.factEdit = ui.factUndo = ui.factMsg = null;
        render(); window.scrollTo(0, 0); break;

      case 'nprev': if (canGoBack(ui.nDate)) ui.nDate = L.addDays(ui.nDate, -1); render(); break;
      case 'nnext': if (ui.nDate < ui.today) ui.nDate = L.addDays(ui.nDate, 1); render(); break;
      case 'ntoday': ui.nDate = ui.today; render(); break;
      case 'n-open':
        ui.tab = 'nutrizione'; ui.nDate = L.isYmd(d) && d <= ui.today ? d : ui.today; ui.rowEdit = null;
        render(); window.scrollTo(0, 0); break;
      case 'to-targets': ui.tab = 'impostazioni'; render(); scrollToId('set-nutrizione'); break;
      case 'f-add': openAdd(t.getAttribute('data-meal') || null, ui.nDate); break;
      case 'f-repeat': repeatYesterday(t.getAttribute('data-meal'), anchor); break;
      case 'f-entry': openEntry(id); break;
      case 'f-close': closeSheet(); break;
      case 'f-back': sheetBack(); break;
      case 'f-meal': case 'f-emeal':
        if (ui.fs) {
          ui.fs.meal = t.getAttribute('data-meal');
          if (ui.fs.parent) ui.fs.parent.meal = ui.fs.meal;
          rememberSheetInputs(); renderSheet();
        }
        break;
      case 'f-pick': openFood(foodById(t.getAttribute('data-food')), +t.getAttribute('data-g') || null); break;
      case 'f-quick':
        var qf = addFs();
        if (qf) addEntryNow(foodById(t.getAttribute('data-food')), +t.getAttribute('data-g'), qf.meal, qf.date, anchor);
        break;

      case 'f-pread': phraseRead(); break;
      case 'f-padd': phraseAdd(anchor); break;
      case 'f-pundo': phraseUndo(); break;
      case 'f-popen': phraseOpen(id); break;
      case 'f-pdrop': phraseDrop(id); break;
      case 'f-pdel': case 'f-pchange': case 'f-pset': case 'f-palt':
        var ph = phraseState(), pi = +t.getAttribute('data-i');
        if (!ph || !ph.rows[pi]) break;
        rememberSheetInputs();
        if (act === 'f-pdel') { ph.rows.splice(pi, 1); ph.touched = true; ph.open = -1; }
        else if (act === 'f-pchange') { ph.open = ph.open === pi ? -1 : pi; ph.q = ''; }
        else {
          var pf = act === 'f-palt' ? ph.rows[pi].alt : foodById(t.getAttribute('data-food'));
          if (pf) phraseSet(pi, PHRASE.setFood(ph.rows[pi], pf, nut.base, nut.store));
          ph.open = -1; ph.q = '';
        }
        renderSheet();
        if (act === 'f-pchange' && ph.open === pi) focusKey('f-psq');
        else if (act === 'f-pset') focusKey('f-pg:' + pi);
        break;
      case 'f-off': offSearch(); break;
      case 'f-barcode': offBarcode(); break;
      case 'f-newcode': openCustom(null, t.getAttribute('data-code') || '', ''); break;
      case 'f-new': case 'f-snew': openCustom(null, '', ''); break;
      case 'f-por': case 'f-epor':
        if (ui.fs) {
          var pg = +t.getAttribute('data-g'), gin = $(act === 'f-por' ? 'fsG' : 'feG');
          ui.fs.grams = pg; if (gin) { gin.value = FU.nf(pg, 1); gin.classList.remove('bad'); }
          updatePreview();
        }
        break;
      case 'f-addentry':
        if (ui.fs && ui.fs.view === 'food') {
          var fsF = ui.fs, g1 = gramsFrom('fsG');
          if (!g1) { var gi1 = $('fsG'); if (gi1) { gi1.classList.add('bad'); gi1.focus(); } break; }
          if (addEntryNow(fsF.food, g1, fsF.meal, fsF.date, anchor)) {
            var par = fsF.parent || sheetBase(fsF.meal, fsF.date);
            par.meal = fsF.meal; par.q = ''; par.offMsg = null; par.notFound = null;
            ui.fs = par; renderSheet();
          }
        }
        break;
      case 'f-editfood': if (ui.fs && ui.fs.food) openCustom(ui.fs.food, '', ''); break;
      case 'f-delfood':
        if (ui.fs && ui.fs.food) {
          if (!ui.fs.armed) { ui.fs.armed = true; rememberSheetInputs(); renderSheet(); break; }
          var dn = ui.fs.food.name;
          if (F.deleteFood(nut.store, ui.fs.food.id)) { saveFood(); toast({ icon: ic('trash'), title: 'Alimento eliminato', body: esc(dn) + ' · le voci già segnate restano' }); }
          backToAdd(); queueRender();
        }
        break;
      case 'f-cfsave': saveCustom(); break;
      case 'f-esave': saveEntryEdit(anchor); break;
      case 'f-edel':
        if (ui.fs && ui.fs.view === 'entry') {
          if (!ui.fs.armed) { ui.fs.armed = true; rememberSheetInputs(); renderSheet(); break; }
          var en = ui.fs.entry && ui.fs.entry.name;
          if (F.deleteEntry(nut.store, ui.fs.entryId)) {
            ui.fs = null;
            foodChanged({ sound: 'uncheck' });
            toast({ icon: ic('trash'), title: 'Voce eliminata', body: esc(en || '') });
          } else closeSheet();
        }
        break;
      case 'f-target-reset': resetTargets(); break;
      case 'f-sedit': openCustom(foodById(t.getAttribute('data-food')), '', ''); break;
      case 'f-sdel': ui.foodDelAsk = t.getAttribute('data-food'); render(); focusKey('f-sdel-cancel'); break;
      case 'f-sdel-cancel': ui.foodDelAsk = null; render(); break;
      case 'f-sdel-ok':
        var sf = foodById(t.getAttribute('data-food'));
        ui.foodDelAsk = null;
        if (sf && F.deleteFood(nut.store, sf.id)) { saveFood(); ui.foodMsg.foods = { kind: 'ok', text: 'Eliminato: ' + sf.name + ' (le voci già segnate restano).' }; }
        render(); break;
      case 'f-restore': ui.foodRestoreAsk = d; ui.foodMsg.bak = null; render(); focusKey('f-restore-cancel'); break;
      case 'f-restore-cancel': ui.foodRestoreAsk = null; render(); break;
      case 'f-restore-ok': restoreFood(d); break;
      case 'prev': if (canGoBack(ui.date)) ui.date = L.addDays(ui.date, -1); ui.rowEdit = null; render(); break;
      case 'next': if (ui.date < ui.today) ui.date = L.addDays(ui.date, 1); ui.rowEdit = null; render(); break;
      case 'today': ui.date = ui.today; render(); break;
      case 'story-close': ui.storyClosed = ui.today; render(); break;
      case 'toggle': ui.fxAnchor = anchor; toggle(d, id); if (/^vh:/.test(t.getAttribute('data-key') || '') && !document.querySelector('.v-habs')) focusKey('v-all'); break;
      case 'hab-yes': habAnswer(id, true); break;
      case 'hab-no': habAnswer(id, false); break;
      case 'ieri-yes': ui.fxAnchor = anchor; setYesNo(d, id, true); break;
      case 'ieri-no': ui.fxAnchor = anchor; setYesNo(d, id, false); break;
      case 'ieri-open': ui.ieriOpen = !ui.ieriOpen; render(); focusKey('ieri-open'); break;
      case 'use-auto': ui.fxAnchor = anchor; useAuto(d, id); break;
      case 'inc': ui.fxAnchor = anchor; step(d, id, 1); break;
      case 'dec': ui.fxAnchor = anchor; step(d, id, -1); break;
      case 'rate':
        var v = +t.getAttribute('data-v'), on = L.value(state, d, id) !== v;
        ui.fxAnchor = anchor; setVal(d, id, on ? v : null); playSound(on ? 'check' : 'uncheck'); break;
      case 'slip': ui.fxAnchor = anchor; setVal(d, id, { slip: true }); playSound('penalty'); break;
      case 'unslip': ui.fxAnchor = anchor; setVal(d, id, null); playSound('uncheck'); break;
      case 'timer': timerToggle(anchor); break;

      case 'focus-open': openFocus(); break;
      case 'focus-close': closeFocus(); break;
      case 'timer-pause': timerPauseToggle(); break;
      case 'skip-open': ui.rowEdit = { id: id, date: d, kind: 'skip' }; render(); focusKey('skip-reason'); break;
      case 'note-open':
        ui.rowEdit = ui.rowEdit && ui.rowEdit.id === id && ui.rowEdit.kind === 'note' ? null : { id: id, date: d, kind: 'note' };
        render(); focusKey('note-text'); break;
      case 'edit-cancel': ui.rowEdit = null; render(); focusKey('skip:' + (id || '')); break;
      case 'skip-save':
        var rin = document.querySelector('[data-key="skip-reason"]');
        ui.rowEdit = null; ui.fxAnchor = anchor; anchor.key = 'note:' + id; // this button goes away: «Nota» holds the row
        L.setSkip(state, d, id, rin ? rin.value.trim() : '');
        changed(d); focusKey('unskip:' + id); break;
      case 'unskip': ui.fxAnchor = anchor; anchor.key = 'note:' + id; L.setSkip(state, d, id, null); changed(d); break;
      case 'note-save':
        var nin = document.querySelector('[data-key="note-text"]');
        ui.rowEdit = null; L.setNote(state, d, id, nin ? nin.value : null); changed(d); focusKey('note:' + id); break;
      case 'note-del': ui.rowEdit = null; L.setNote(state, d, id, null); changed(d); break;
      case 'yday': openDay(d); break;

      case 'a-day': setADate(d); ui.rowEdit = null; render(); break;
      case 'a-month': if (trMonthOk(t.getAttribute('data-month'))) ui.aMonth = t.getAttribute('data-month'); render(); break;
      case 'run-go': ui.rKey = t.getAttribute('data-run'); render(); break;
      case 'g-week': if (L.isYmd(d) && d <= ui.today) ui.gWeek = d; render(); break;
      case 'a-week': if (L.weekRange(t.getAttribute('data-week'))) ui.aWeek = t.getAttribute('data-week'); render(); break;
      case 'a-open': openDay(d); break;
      case 'a-alt': trAlt(d, id, anchor); break;

      case 'blk-toggle': blkToggle(d, id); break;
      case 'blk-add': blkAdd(); break;
      case 'blk-del': if (L.removeBlock(state, id)) { ui.blkErr = ''; save(); render(); focusKey('blk-add'); } break;
      case 'blk-reset':
        if (t.getAttribute('data-ok')) { L.resetSchedule(state); ui.blkReset = false; ui.blkErr = ''; save(); render(); focusKey('blk-reset'); }
        else { ui.blkReset = true; render(); focusKey('blk-reset-no'); }
        break;
      case 'blk-reset-no': ui.blkReset = false; render(); focusKey('blk-reset'); break;
      case 'od-area':

        var oa = t.getAttribute('data-area');
        if (L.GO.area[oa]) goTo(L.GO.area[oa]); else goHabits('none');
        break;
      case 'od-list': goHabits(t.getAttribute('data-area'), t.getAttribute('data-v') === 'stasera'); break;
      case 'go': goTo(t.getAttribute('data-go')); break;
      case 'prevw': case 'nextw': ui.week = t.getAttribute('data-week'); render(); break;
      case 'thisw': ui.week = weekOf(ui.today); render(); break;

      case 'rv-open':
        ui.week = t.getAttribute('data-week') || weekOf(ui.today); render(); scrollToId('week-review');
        setTimeout(function () { var el = document.querySelector('[data-key="review"]'); if (el) el.focus(); }, 60);
        break;
      case 'edit': ui.editing = ui.editing === id ? null : id; render(); break;
      case 'pick-icon':
        var hi = L.findHabit(state, id), k = t.getAttribute('data-v');
        if (hi && I.has('habit', k) && hi.icon !== k) { hi.icon = k; changed(null); }
        break;
      case 'up': move(id, -1); break;
      case 'down': move(id, 1); break;
      case 'add': addHabit(); break;
      case 'vac-add': addVacation(); break;
      case 'vac-edit': ui.vacEdit = id; ui.vacEditErr = ''; render(); focusKey('vacEditName'); break;
      case 'vac-cancel': ui.vacEdit = null; ui.vacEditErr = ''; render(); break;
      case 'vac-save': saveVacation(id); break;
      case 'strava-now': ui.stravaMsg = null; stravaFetch(true); softRender(); break;
      case 'strava-auth':
        Promise.resolve(host.stravaAuth()).then(function (r) {
          ui.stravaMsg = r && r.ok ? { kind: 'ok', text: 'Si è aperto il browser: autorizza Strava, poi torna qui e premi «Aggiorna ora».' }
            : { kind: 'err', text: r && r.error === 'no_key' ? 'Strava non è configurato: serve ~/.config/os27/strava.json (vedi README).' : agentErr(r) };
          softRender();
        }).catch(function (e) { ui.stravaMsg = { kind: 'err', text: errText(e) }; softRender(); });
        break;
      case 'gym-types-save': setGymTypes(parseGymTypes(($('gymTypes') || {}).value)); break;
      case 'gym-types-reset': setGymTypes((L.STRAVA_GYM_TYPES || []).slice()); break;
      case 'garmin-dir': setProjectDir(($('garminDir') || {}).value); break;
      case 'garmin-kick':
        ui.garminMsg = { kind: 'muted', text: 'Aggiornamento Garmin avviato…' }; softRender();
        Promise.resolve(host.garminKick()).then(function (r) {
          ui.garminMsg = r && r.ok ? { kind: 'ok', text: 'Aggiornamento avviato: i dati arrivano entro un minuto.' } : { kind: 'err', text: agentErr(r) };
          softRender();
          setTimeout(garminPoll, 20e3); setTimeout(garminPoll, 60e3);
        }).catch(function (e) { ui.garminMsg = { kind: 'err', text: errText(e) }; softRender(); });
        break;
      case 'copy-cmd': copyText(keyCmd()); break;

      case 'g-more': ui.glanceMore = ui.glanceMore || {}; ui.glanceMore[id] = true; ui.moreJust = { id: String(id), at: Date.now() }; render(); break;
      case 'memo-toggle': ui.justTicked = { id: String(id), at: Date.now() }; memoToggle(id); break;
      case 'memo-move': memoMove(id, t.getAttribute('data-to')); break;
      case 'memo-move-all': memoMoveAll(); break;
      case 'vault-tick': vaultTick(id); break;
      case 'proj-tick': projTick(id); break;
      case 'uni-ex-new': uniFormOpen('new'); break;
      case 'uni-ex-edit': uniFormOpen(id); break;
      case 'uni-ex-save': uniExamSave(); break;
      case 'uni-ex-del': ui.uniDel = true; render(); focusKey('uni-ex-del-ok'); break;
      case 'uni-ex-del-ok': uniExamDelete(); break;
      case 'uni-xc-edit': uniFormOpen('exchange'); break;
      case 'uni-xc-save': uniExchangeSave(); break;
      case 'uni-xc-add': uniExchangeAdd(); break;
      case 'uni-xc-del': if (L.uniSetExchange(state, { remove: id })) { changed(null); focusKey('d:ux.dn'); } break;
      case 'uni-form-close': uniFormClose(); break;
      case 'uni-g-add': uniGradeAdd(); break;
      case 'uni-g-del': if (L.uniSetCareer(state, { remove: +id })) { ui.uniErr = ''; changed(null); } break;

      case 'habits-full': ui.habitsFull = !ui.habitsFull; render(); focusKey('habits-full'); break;

      case 'v-all': ui.vitaAll = !ui.vitaAll; render(); focusKey('v-all'); break;

      case 'pp-open': ui.ppOpen = !ui.ppOpen; ui.ppMsg = ui.ppEdit = ui.ppDel = null; if (!ui.ppOpen) draftDrop('pp'); render(); focusKey(ui.ppOpen ? 'pp-name:v' : 'pp-open'); break;
      case 'pp-add': ppAdd(+t.getAttribute('data-n'), t.getAttribute('data-v')); break;
      case 'pp-edit': ui.ppEdit = id; ui.ppDel = null; render(); focusKey('pp-set:' + ppView() + ':' + PP_FREQ[0][0]); break;
      case 'pp-set': ppSet(id, +t.getAttribute('data-n'), t.getAttribute('data-v')); break;
      case 'pp-del': ppDel(id, ppView()); break;
      case 'goal-go': goalGo(id); break;
      case 'goals-edit': goalOpen('all'); break;
      case 'goal-save': goalSave(); break;
      case 'goal-close': goalClose(); break;
      case 'goal-sent': goalSent(); break;
      case 'fase-waist': faseWaist(); break;
      case 'fase-lift': faseLifts(); break;
      case 'fase-yes': faseAnswer(id, true); break;
      case 'fase-no': faseAnswer(id, false); break;
      case 'v-scade': ui.tab = 'agenda'; render(); scrollToSec('esami'); break;
      case 'ieri-go':
        ui.ieriOpen = true; render();
        setTimeout(function () { var el = document.querySelector('[data-key="ieri"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }, 30);
        break;
      case 'person-touch': personTouch(id); break;
      case 'person-later': personLater(id); break;
      case 'person-del': if (removePerson(id)) changed(null); break;
      case 'person-add': addPersonForm(); break;

      case 'brain-yes': case 'brain-no': case 'brain-undo': case 'brain-utile': case 'brain-inutile': brainAct(act.slice(6), id); break;
      case 'brain-forget': ui.brainAsk = true; render(); focusKey('brain-forget-cancel'); break;
      case 'brain-forget-cancel': ui.brainAsk = false; render(); focusKey('brain-forget'); break;
      case 'brain-forget-ok': brainForget(); break;
      case 'fact-add': case 'fact-edit': case 'fact-save': case 'fact-cancel': case 'fact-del': case 'fact-undo': case 'fact-back': factAct(act, id); break;
      case 'facts-all': ui.factsAll = true; render(); break;
      case 'gap-yes': gapDo(id, true); break;
      case 'gap-no': gapDo(id, false); break;
      case 'gap-reopen': L.gapsReopen(state); changed(null); break;
      case 'cal-yes': calDecide(id, true); break;
      case 'cal-no': calDecide(id, false); break;
      case 'cal-auth': calAuth(); break;
      case 'mail-auth': mailAuth(); break;
      case 'mail-unlink': mailUnlink(); break;
      case 'rv-fill': reviewFill(t.getAttribute('data-week')); break;
      case 'hotkey-set': setHotkey(($('hotkeyCombo') || {}).value); break;

      case 'phone-qr': phoneQrShow(); break;
      case 'phone-qr-hide': phoneQrHide(); break;
      case 'phone-reset': phone.resetAsk = true; render(); focusKey('phone-reset-cancel'); break;
      case 'phone-reset-cancel': phone.resetAsk = false; render(); break;
      case 'phone-reset-ok': phoneReset(); break;
      case 'prop-yes': decideProp(id, true); break;
      case 'prop-no': decideProp(id, false); break;
      case 'agenda-copy': copyText(agendaCmd()); break;
      case 'agenda-home': setAgendaHome(($('agendaHome') || {}).value); break;
      case 'agenda-kick':
        ui.agendaMsg = { kind: 'muted', text: 'Aggiornamento dell\'agenda avviato…' }; softRender();
        Promise.resolve(host.agendaKick()).then(function (r) {
          ui.agendaMsg = r && r.ok ? { kind: 'ok', text: 'Aggiornamento avviato: i dati arrivano entro un minuto.' } : { kind: 'err', text: agendaErr(r) };
          softRender();
          setTimeout(agendaPoll, 20e3); setTimeout(agendaPoll, 60e3);
        });
        break;
      case 'vcf-pick': if ($('vcfFile')) $('vcfFile').click(); break;
      case 'place-del': if (L.removePlace(state, id)) changed(null); break;
      case 'memo-del': if (L.removeMemo(state, id)) changed(null); break;
      case 'bdays-all': ui.agendaAllBdays = true; render(); break;
      case 'restore': ui.restoreAsk = d; ui.backupMsg = null; render(); focusKey('restore-cancel'); break;
      case 'restore-cancel': ui.restoreAsk = null; render(); break;
      case 'restore-ok': restoreBackup(d); break;
      case 'backup-now': backupNow(); break;
      case 'export-summary': exportSummary(); break;
      case 'vac-del':
        var vac = (state.vacations || []).filter(function (x) { return x.id === id; })[0];
        if (vac && L.removeVacation(state, id)) { touchRange(vac.from, vac.to); changed(null); }
        break;
      case 'sound-test': playSound('levelup'); break;
      case 'vetro':
        try { localStorage.setItem('os27:vetro', t.getAttribute('data-v') === 'opaco' ? 'opaco' : 'pieno'); } catch (e) {  }
        glassApply(); render();
        break;
      case 'vault-pick': host.vaultPick().then(applyVaultRoot).catch(function () {}); break;
      case 'vault-apply':
        var p = ($('vaultPath') || {}).value || '';
        if (p.trim()) host.vaultRoot(p.trim()).then(applyVaultRoot);
        break;
      case 'vault-now':
        [ui.today, ui.date].forEach(function (x) { if (state.vaultPending.indexOf(x) < 0) state.vaultPending.push(x); });
        flushVault();
        break;
      case 'export': exportJSON(); break;
      case 'import': $('importFile').click(); break;
      case 'reveal': host.reveal(); break;
      case 'proj-folder':
        var fo = ui.lastProj && ui.lastProj.trip && ui.lastProj.trip.folder;
        if (fo) host.openFolder(fo).then(function (r) {
          if (!r || !r.ok) toast({ icon: ic('alert'), title: 'Cartella non aperta', body: esc(fo) + (r && r.error === 'bad_path' ? ': percorso non valido' : ': non trovata') });
        });
        break;
      case 'resume-open': case 'resume-done': resumeAct(id, act); break;
      case 'ask-x': askClose(); break;
      case 'schema-yes': case 'schema-no': schemaDecide(id, act === 'schema-yes'); break;
      case 'import-ok':
        if (ui.importPreview) {
          var mine = state.settings;
          state = ui.importPreview.state; ui.importPreview = null;
          // The file may come from somebody else: it must not choose which folder runs in the background or where notes are written.
          state.settings.garmin = mine.garmin; state.settings.vault.root = mine.vault.root;
          attachAutoNow();
          attachFoodNow();
          replay();
          G.seedLog(state, game, ui.today);
          ui.notice = { kind: 'ok', text: 'Dati importati.' };
          hudLast = null; saveNow(); refreshBar(); render(); renderFocus();
        }
        break;
      case 'import-cancel': ui.importPreview = null; renderBanner(); break;
      case 'dismiss': ui.notice = null; renderBanner(); break;
      case 'ov-close': nextOverlay(); break;
      case 'overlay-continue': nextOverlay(); break;
      case 'chapter-open':
        var chn = +t.getAttribute('data-ch');
        if (chn >= 1 && chn <= game.chapter) showOverlay(chapterOverlay(chn));
        break;
    }
  });
  function focusKey(k) { setTimeout(function () { var el = document.querySelector('[data-key="' + k + '"]'); if (el) el.focus(); }, 0); }
  function openDay(d) {
    if (!d || d > ui.today || beforeStart(d)) return;
    ui.date = d; ui.tab = 'oggi'; ui.rowEdit = null;
    render(); window.scrollTo(0, 0);
  }

  document.addEventListener('focusout', function (ev) {
    var t = ev.target;
    if (!state || !t || !t.getAttribute || t.isConnected === false) return;
    var act = t.getAttribute('data-act'), f = t.getAttribute('data-f');
    if (act === 'plan-start') commitPlanStart();
    else if (act === 'blk-field' && (f === 'start' || f === 'at')) blkField(t);
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!state || !t.getAttribute) return;
    if (t.id === 'importFile') { importFile(t.files && t.files[0]); t.value = ''; return; }
    if (t.id === 'vcfFile') { importVcard(t.files && t.files[0]); t.value = ''; return; }
    if (t.getAttribute('data-act') === 'f-target') { setTarget(t.getAttribute('data-k'), t.value, t); return; }
    if (t.hasAttribute('data-field')) { habitField(t); return; }
    var act = t.getAttribute('data-act'), id = t.getAttribute('data-id');
    var N = state.settings.notifications;
    switch (act) {
      case 'num': numChange(t); break;
      case 'subject': ui.subject = t.value; break;

      case 'uni-cfu': uniExamChange(t, 'cfu'); break;
      case 'uni-st': uniExamChange(t, 'status'); break;
      case 'uni-grade': uniExamChange(t, 'grade'); break;
      case 'uni-car': uniCareerChange(t); break;
      case 'rv': reviewSave(t.getAttribute('data-week'), t.getAttribute('data-f'), t.value); break;
      case 'rv-p': reviewPriority(t.getAttribute('data-week')); break;
      case 'daynote': case 'review': clearTimeout(typingTimer); commitText(t, true); break;
      case 'start-date': setStartDate(t.value); break;
      case 'motion':
        try { localStorage.setItem('os27:animazioni', t.checked ? 'si' : 'no'); } catch (e) {  }
        if (!t.checked && typeof MOTION !== 'undefined') MOTION.cancel();
        break;
      case 'g-ex': ui.gEx = t.value; render(); break;
      case 'plan-start': setPlanStart(t.value, t); break;
      case 'blk-field': blkField(t); break;
      case 'blk-on': blkOn(t.checked); break;
      case 'notif-on': N[id] = N[id] || {}; N[id].on = t.checked; save(); break;
      case 'adesso-on': setAdesso(id, t.checked); break;
      case 'brain-on': L.BRAIN.turn(state, id, t.checked); changed(null); phonePlanSync(); break;
      case 'gaps-on': state.settings.gaps = Object.assign({ on: true, meet: true }, state.settings.gaps); state.settings.gaps[id] = t.checked; changed(null, true); break;
      case 'ask-on': setAsk(id, t.checked); break;
      case 'notif-time': if (L.hm(t.value) != null) { N[id] = N[id] || { on: true }; N[id].time = t.value; save(); } break;
      case 'sound-on': state.settings.sound.on = t.checked; save(); queueRender(); if (t.checked) playSound('check'); break;
      case 'sound-vol': state.settings.sound.volume = Math.round(clamp01(t.value) * 100) / 100; save(); playSound('check'); break;
      case 'vault-on':
        state.settings.vault.on = t.checked; save(); queueRender();
        if (t.checked && state.vaultPending.length) vaultTimer = setTimeout(flushVault, 5000);
        break;
      case 'vault-cal': state.settings.vault.calendar = t.checked; save(); queueRender(); if (t.checked) vaultCalSync(); break;
      case 'login': host.login(t.checked).then(function (on) { ui.login = !!on; queueRender(); }); break;
      case 'strava-on':
        state.settings.strava.on = t.checked; save(); ui.stravaMsg = null;
        reattach(true);
        if (t.checked) stravaFetch(false);
        break;
      case 'garmin-on': setGarminAgent(t.checked); break;
      case 'agenda-on': setAgendaAgent(t.checked); break;
      case 'mail-on': mailAgent(t.checked); break;
      case 'note-llm': state.settings.phone = L.normPhoneSettings(state.settings.phone); if (t.checked) delete state.settings.phone.note; else state.settings.phone.note = false; save(); break;
      case 'phone-llm': state.settings.phone = L.normPhoneSettings(state.settings.phone); state.settings.phone.llm = t.checked; save(); break;
      case 'phone-when':
        if (L.hm(t.value) != null) { state.settings.phone = L.normPhoneSettings(state.settings.phone); state.settings.phone.when = t.value; save(); phoneWhenSync(); }
        break;
    }
  });
  document.addEventListener('input', function (ev) {
    var t = ev.target, act = t.getAttribute && t.getAttribute('data-act');
    if (state && ui.fs && sheetInput(t, act)) return;
    if (act === 'sound-vol') t.style.setProperty('--v', t.value);
    if (state && t.hasAttribute && t.hasAttribute('data-draft')) { ui.draft[t.getAttribute('data-draft')] = t.value; return; }
    if (state && t.id === 'gQuick') { ui.gQuickText = t.value; return; }
    if (state && act === 'rv') {
      clearTimeout(typingTimer);
      typingTimer = setTimeout(function () { reviewSave(t.getAttribute('data-week'), t.getAttribute('data-f'), t.value); }, 1200);
      return;
    }
    if (!state || (act !== 'daynote' && act !== 'review')) return;
    clearTimeout(typingTimer);
    typingTimer = setTimeout(function () { commitText(t, false); }, 1200);
  });

  function sheetInput(t, act) {
    var fs = ui.fs;
    if (act === 'f-q' && fs.view === 'add') {
      fs.q = t.value;
      var box = $('fsResults');
      if (box) { try { box.innerHTML = FU.addResults(foodCtx({ fs: fs, date: fs.date })); } catch (e) { console.error(e); } }
      return true;
    }

    if (act === 'f-p') { var ph = phraseState(); if (ph) ph.text = t.value; return true; }
    if (act === 'f-pg') { phraseGrams(t); return true; }
    if (act === 'f-psq' && fs.ph) {
      fs.ph.q = t.value;
      var po = $('fpOpt');
      if (po) po.innerHTML = FU.phraseOptions(foodCtx({ fs: fs, date: fs.date }), fs.ph.open);
      return true;
    }
    if (act === 'f-code') { fs.code = t.value; return true; }
    if (act === 'f-g' || act === 'f-eg') {
      var g = L.parseNum(t.value);
      fs.grams = typeof g === 'number' && g >= 0 ? g : null;
      t.classList.toggle('bad', t.value.trim() !== '' && !(g > 0 && g <= 5000));
      updatePreview();
      return true;
    }
    return false;
  }

  document.addEventListener('toggle', function (ev) {
    var t = ev.target;
    if (t && t.getAttribute && t.getAttribute('data-act') === 'f-micro') ui.microOpen = !!t.open;
  }, true);
  document.addEventListener('keydown', function (ev) {
    var t = ev.target;
    if (ev.key === 'Escape') {
      if (overlayOpen) { nextOverlay(); ev.preventDefault(); return; }
      if (ui.focusOpen) { closeFocus(); ev.preventDefault(); return; }
      if (ui.fs) { if (ui.fs.view === 'add' || ui.fs.view === 'entry') closeSheet(); else sheetBack(); ev.preventDefault(); return; }
      if (ui.rowEdit) { var rid = ui.rowEdit.id; ui.rowEdit = null; render(); focusKey('skip:' + rid); return; }

      var dk = t && t.getAttribute ? t.getAttribute('data-draft') : null, field = /^(INPUT|SELECT|TEXTAREA)$/.test(t && t.tagName);
      var inGoal = !!(t && t.closest && t.closest('.v-gform, .v-goal-ed'));
      if (ui.goalOpen && ui.tab === 'oggi' && inGoal) { goalClose(); return; }
      if ((ui.ppEdit || ui.ppDel) && (ui.tab === 'oggi' || ui.tab === 'agenda')) { ppEsc(); return; }
      if (ui.goalOpen && ui.tab === 'oggi' && !field && !Object.keys(ui.draft).some(function (k) { return k.indexOf('g.') === 0; })) { goalClose(); return; }
      if (ui.uniForm && ui.tab === 'universita') { uniFormClose(); return; }
      if (ui.factEdit && ui.tab === 'personaggio') { factAct('fact-cancel', ui.factEdit); return; }
      if (dk === 'pp') { ui.ppOpen = false; ui.ppMsg = null; draftDrop('pp'); render(); focusKey('pp-open'); return; }
      if (ui.vacEdit || ui.restoreAsk) { ui.vacEdit = null; ui.restoreAsk = null; render(); return; }
    }
    if (overlayOpen) return;

    if (ui.focusOpen) {
      if (ev.key === ' ' && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !(t && /^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(t.tagName))) {
        if (state.timer) timerPauseToggle(); else timerToggle(null);
        ev.preventDefault();
      }
      return;
    }
    if (t && t.tagName === 'INPUT' && ev.key === 'Enter' && ui.fs && $('sheet') && $('sheet').contains(t)) { sheetEnter(t); ev.preventDefault(); return; }
    if (ui.fs) return;
    if (t && t.tagName === 'INPUT' && ev.key === 'Enter') {
      var a = t.getAttribute('data-act');
      if (t.id === 'newName') { addHabit(); return; }
      if (t.id === 'vacName') { addVacation(); return; }
      if (t.id === 'vacEditName' || t.id === 'vacEditFrom' || t.id === 'vacEditTo') { saveVacation(ui.vacEdit); return; }
      if (t.id === 'gymTypes') { setGymTypes(parseGymTypes(t.value)); return; }
      if (t.id === 'garminDir') { setProjectDir(t.value); return; }
      if (t.id === 'gQuick') { ev.preventDefault(); quickAdd(t.value); return; }
      if (t.id === 'agendaHome') { setAgendaHome(t.value); return; }
      if (t.id === 'personName' || t.id === 'personWhy' || t.id === 'personEvery') { addPersonForm(); return; }
      if (t.id === 'vaultPath') { host.vaultRoot(t.value.trim()).then(applyVaultRoot); return; }

      if (a === 'pp-name') { ev.preventDefault(); ppAdd(14, t.getAttribute('data-v')); return; }
      if (a === 'fact-new' || a === 'fact-text') { ev.preventDefault(); factAct(a === 'fact-new' ? 'fact-add' : 'fact-save', ui.factEdit); return; }
      if (a === 'goal-text') { ev.preventDefault(); goalSave(); return; }
      if (a === 'uni-ex-text') { ev.preventDefault(); uniExamSave(); return; }
      if (a === 'uni-xc-text') { ev.preventDefault(); uniExchangeSave(); return; }
      if (a === 'uni-xc-new') { ev.preventDefault(); uniExchangeAdd(); return; }
      if (a === 'fase-waist') { ev.preventDefault(); faseWaist(); return; }
      if (a === 'fase-lift') { ev.preventDefault(); faseLifts(); return; }
      if (a === 'skip-reason') { var b = document.querySelector('[data-act="skip-save"]'); if (b) b.click(); return; }
      if (a === 'note-text') { var c = document.querySelector('[data-act="note-save"]'); if (c) c.click(); return; }
      t.blur(); return;
    }
    if (t && t.tagName === 'TEXTAREA' && ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { t.blur(); return; }
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === 'f') { openFocus(); ev.preventDefault(); return; }

    if (t && t.classList && t.classList.contains('tab') && /^Arrow(Left|Right|Up|Down)$/.test(ev.key)) {

      var from = VIEWS.indexOf(t.getAttribute('data-tab'));
      var i = (from < 0 ? VIEWS.indexOf(ui.tab) : from) + (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : -1);
      ui.tab = VIEWS[(i + VIEWS.length) % VIEWS.length]; render();
      var tb = document.querySelector('.tab[data-tab="' + ui.tab + '"]'); if (tb) tb.focus();
      ev.preventDefault(); return;
    }
    if (ev.key === '0') { ui.tab = 'schermo'; ui.rowEdit = null; render(); window.scrollTo(0, 0); return; }
    if (/^[1-9]$/.test(ev.key)) { ui.tab = VIEWS.filter(function (v) { return v !== 'schermo'; })[+ev.key - 1]; ui.rowEdit = null; render(); window.scrollTo(0, 0); return; }
    var left = ev.key === 'ArrowLeft', right = ev.key === 'ArrowRight';
    if (!left && !right) return;
    if (ui.tab === 'oggi') {
      if (left) { if (canGoBack(ui.date)) ui.date = L.addDays(ui.date, -1); } else if (ui.date < ui.today) ui.date = L.addDays(ui.date, 1);
    } else if (ui.tab === 'nutrizione') {
      if (left) { if (canGoBack(ui.nDate)) ui.nDate = L.addDays(ui.nDate, -1); } else if (ui.nDate < ui.today) ui.nDate = L.addDays(ui.nDate, 1);
    } else if (ui.tab === 'allenamento') {
      if (left) { if (canGoBack(ui.aDate)) setADate(L.addDays(ui.aDate, -1)); } else if (ui.aDate < ui.today) setADate(L.addDays(ui.aDate, 1));
    } else return;
    ui.rowEdit = null; render();
  });

  function sheetEnter(t) {
    var id = t.id, click = function (k) { var b = document.querySelector('#sheet [data-act="' + k + '"]'); if (b && !b.disabled) b.click(); };
    if (id === 'fsQ') {
      var first = document.querySelector('#fsResults .fi');
      if (first) first.click(); else if (t.value.trim()) offSearch();
      return;
    }
    if (id === 'fsCode') { offBarcode(); return; }

    if (id === 'fsP') { phraseRead(); return; }
    if (t.getAttribute('data-act') === 'f-psq') { var po = document.querySelector('#fpOpt .fi'); if (po) po.click(); return; }
    if (id === 'fsG') { click('f-addentry'); return; }
    if (id === 'feG') { click('f-esave'); return; }
    if (ui.fs && ui.fs.view === 'custom') { saveCustom(); return; }
    t.blur();
  }

  function tick() {
    if (!state) return;
    var t = nowToday();
    if (t !== ui.today) {
      var follow = ui.date === ui.today, followWeek = ui.week === weekOf(ui.today);
      var followN = ui.nDate === ui.today;
      var followA = ui.aDate === ui.today, followAW = ui.aWeek === weekOf(ui.today);
      ui.today = t;
      ui.ask = null; ui.askTurn++;
      if (follow) ui.date = t;
      if (followN) ui.nDate = t;
      if (followA) ui.aDate = t;
      if (followA) ui.aMonth = t.slice(0, 7);
      if (followAW) ui.aWeek = weekOf(t);
      if (followWeek) ui.week = weekOf(t);
      L.syncNutritionGoals(state, t);
      changed(null, true);
      renderFocus();

      scheduleClosingDays(t);
    }
    try { ext.meet = L.meetCards(state, glanceCtx(), t); } catch (e) { console.error('incontri', e); }
    var due = [];
    try { due = readyDue(L.dueNotifications(state, new Date(), glanceCtx())); } catch (e) { console.error(e); }
    var q = brainTick();
    if (q) due = due.filter(function (n) { return n.id === 'timer4h' || n.id === 'girovita-su'; });
    due.forEach(function (n) { var title = L.notifTitle(n); host.notify(title, n.body, { id: n.id }); phoneNotify(n.id, title, n.body); L.markNotified(state, t, n.id); if (n.gaps) L.gapsTold(state, n.gaps); });
    if (adessoNotices() + due.length) saveNow();

    if (vaultOn() && state.vaultPending.length && !flushing && !vaultTimer && Date.now() - lastAttempt > 10 * 60e3) flushVault();
    garminPoll();
    agendaPoll();
    mailWaiting();
    glanceVaultCheck();
    readVaultCtx(false);
    vaultCalSync();
    stravaFetch(false);
    runsFetch(false);
    foodRetry();
    pushTick();
    phoneTick();
    skyTick(false);
    refreshBar();
  }

  function brainTick() {
    var ready = ctxReady(), now = Date.now(), list = null;
    try {
      if (ready && L.BRAIN.tick(state, Object.assign(glanceCtx(), { agendaRaw: ext.agendaJson }), now).changed) { save(); refreshBar(); softRender(); phoneQueue(false); }
    } catch (e) { console.error('brain.tick', e); }
    try { list = L.BRAIN.notices(state, ready ? glanceCtx() : null, now); } catch (e) { console.error('brain.notices', e); }
    (list || []).forEach(function (n) {
      var title = L.notifTitle({ id: n.k, title: n.title });
      L.BRAIN.sent(state, n, now); saveNow();
      host.notify(title, n.body, { id: n.id, actions: n.actions });

      if (n.phone) (n.actions.length ? phonePush(false) : Promise.resolve()).then(function () { phoneNotify(n.id, title, n.phone); });
    });
    return list;
  }

  function brainAct(act, key) {
    var B = L.BRAIN, now = Date.now(), r = act === 'yes' || act === 'no' ? B.decide(state, key, act === 'yes', now) : act === 'undo' ? B.undo(state, key, now) : B.vote(state, key, act, now);
    if (r.ok) { refreshBar(); changed(null, true); phonePlanSync(); } else softRender();
    if (r.said && !(r.ok && act === 'no')) toast({ icon: ic(r.ok ? 'area-mente' : 'alert'), title: r.ok ? 'Fatto' : 'Niente di cambiato', body: esc(r.said) });
    return r.ok;
  }
  function brainForget() {
    var r = L.BRAIN.forget(state);
    ui.brainAsk = false; ui.factUndo = ui.factEdit = ui.factMsg = null;
    changed(null); phonePlanSync();
    toast({ icon: ic(r.ok ? 'area-mente' : 'alert'), title: r.ok ? 'Fatto' : 'Niente di cambiato', body: esc(r.said) });
  }
  function menuClick(id) {
    if (!state) return;
    if (id === 'vault') { ui.tab = 'impostazioni'; render(); host.show(); return; }

    if (id === 'timer') { if (!state.timer && todaySubjectList().length) { openFocus(); host.show(); return; } timerToggle(null); return; }
    if (id === 'timer:pause') { timerPauseToggle(); return; }
    if (id === 'focus') { openFocus(); host.show(); return; }
    if (id === 'game') { ui.tab = 'personaggio'; render(); host.show(); return; }
    if (id === 'glance') { ui.glanceMin = false; showToday(); host.show(); scrollToId('glance'); return; }
    if (id === 'garmin' || id === 'garmin-key') { ui.tab = 'impostazioni'; render(); host.show(); scrollToId('set-garmin'); return; }

    if (id === 'food') { ui.fs = null; renderSheet(); openNutrizione(false); host.show(); return; }
    if (id === 'food:add') { openNutrizione(true); host.show(); return; }
    if (String(id).indexOf('ieri:') === 0) { ieriMenu(String(id).slice(5)); return; }

    if (id === 'adesso:now') { showToday(); host.show(); return; }
    if (id === 'adesso:panel') { setAdesso('panel', !adessoOn('panel')); if (ui.tab === 'impostazioni') softRender(); return; }
    if (String(id).indexOf('adesso:folder:') === 0) { adessoAct('blk:' + String(id).slice(14), 'open'); return; }
    var h = L.findHabit(state, id);
    if (!h) return;
    if (h.type === 'check') { toggle(ui.today, id); return; }
    showToday(); host.show();
    setTimeout(function () { var el = document.querySelector('[data-key="num:' + id + '"]'); if (el) el.focus(); }, 60);
  }

  function ieriMenu(hid) {
    var h = L.findHabit(state, hid), y = L.addDays(ui.today, -1);
    if (!h || beforeStart(y)) return;
    if (h.type === 'check') {
      var st = L.status(state, h, y, ui.today);
      if (st === 'done') setVal(y, hid, null); else setVal(y, hid, true);
      playSound(st === 'done' ? 'uncheck' : 'check');
      return;
    }
    ui.ieriOpen = true; showToday(); host.show();
    setTimeout(function () { var el = document.querySelector('[data-key="ieri-num:' + hid + '"]'); if (el) el.focus(); }, 60);
  }
  function scrollToId(eid) { setTimeout(function () { var el = $(eid); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }, 30); }
  function scrollToSec(sec) {
    setTimeout(function () { var el = document.querySelector('[data-sec="' + sec + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }, 30);
  }
  function showToday() { if (!state) return; ui.tab = 'oggi'; ui.date = ui.today; render(); }

  function notificationClick(id, action) {
    if (!state) return;
    id = String(id || '');
    if (/^(?:plan|fact)-/.test(id) && (action === 'yes' || action === 'no')) { brainAct(action, id); return; }
    if (id === 'giornata' || id.indexOf('plan-') === 0) { L.BRAIN.touched(state, Date.now(), id); saveNow(); }
    if (id.indexOf('blk:') === 0 || (action && id.indexOf('ask:') === 0)) { adessoAct(id, action || 'open'); return; }

    if (id === 'riepilogo') { ui.tab = 'andamento'; ui.week = (L.reviewTarget(state, ui.today) || {}).key || weekOf(ui.today); render(); scrollToId('week-review'); }
    else if (id.indexOf('game:') === 0) { ui.tab = 'personaggio'; render(); }
    else if (id === 'colazione' || id === 'pranzo') openNutrizione(true, id);
    else if (id === 'telefono-pasto') openNutrizione(false);
    else if (id === 'timer4h') openFocus();
    else if (id === 'glance-morning' || id === 'glance-evening') { ui.glanceMin = false; showToday(); scrollToId('glance'); }
    else if (id === 'schermo') { ui.tab = 'schermo'; render(); window.scrollTo(0, 0); }
    else if (id === 'scadenze') { ui.tab = 'agenda'; render(); scrollToSec('esami'); }
    else { if (id === 'mattina') ui.ieriOpen = true; showToday(); }
    host.show();
  }
  function refreshLogin() { host.login().then(function (on) { ui.login = !!on; softRender(); }); }

  function flush() {
    if (!state) return Promise.resolve(true);
    try {
      var t = document.activeElement, act = t && t.getAttribute ? t.getAttribute('data-act') : null;
      if (t && t.tagName === 'TEXTAREA' && (act === 'daynote' || act === 'review')) { clearTimeout(typingTimer); commitText(t, true); }
      else if (t && t.tagName === 'TEXTAREA' && act === 'rv') { clearTimeout(typingTimer); reviewSave(t.getAttribute('data-week'), t.getAttribute('data-f'), t.value); }
      else if (t && t.tagName === 'INPUT' && act === 'num') numChange(t);
      else if (t && t.tagName === 'INPUT' && t.hasAttribute('data-field') && t.type !== 'checkbox' && t.type !== 'radio') habitField(t);
    } catch (e) { console.error('flush', e); }
    var foodSave = nut.timer ? saveFoodNow() : Promise.resolve();
    return Promise.all([Promise.resolve(saveNow()), foodSave]).then(function () { return true; });
  }

  window.app = { tick: tick, menuClick: menuClick, showToday: showToday, refreshLogin: refreshLogin, notificationClick: notificationClick, panelClick: panelClick,
    flush: flush, capture: capture, opaco: glassSystem };

  window.addEventListener('pagehide', function () { try { flush(); } catch (e) {  } });

  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    var tab = b.getAttribute('data-tab');
    if (TAB_AC[tab]) b.setAttribute('data-ac', TAB_AC[tab]);
    if (tab === 'progetto') { b.title = PROJ_NAME + ' (4)'; b.setAttribute('aria-label', PROJ_NAME); $('view-progetto').setAttribute('aria-label', PROJ_NAME); }
    b.innerHTML = ic(TAB_ICON[tab]) + '<span class="tab-name">' + esc(tab === 'progetto' ? PROJ_NAME : b.textContent) + '</span>';
  });
  if (typeof MOTION !== 'undefined') MOTION.attachTips(document);

  function scrollEdge() { document.documentElement.classList.toggle('scrolled', window.scrollY > 4); }
  window.addEventListener('scroll', scrollEdge, { passive: true });
  if ($('hdrStat') && typeof ResizeObserver !== 'undefined') new ResizeObserver(function () {
    var w = $('hdrStat').offsetWidth;
    document.documentElement.style.setProperty('--hdr-w', (w ? w + 14 : 0) + 'px');
  }).observe($('hdrStat'));

  var fitTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(function () { if (state && chartsFit()) softRender(); }, 120);
  });
  ['input', 'change'].forEach(function (k) {
    document.addEventListener(k, function (ev) { if (/^(date|time)$/.test(ev.target.type)) markEmpty(ev.target); });
  });

  load().then(function () {
    render(); refreshBar();
    if (host.isNative) {
      host.vaultRoot(state.settings.vault.root || '').then(applyVaultRoot).catch(function () {});
      host.login().then(function (on) { ui.login = !!on; softRender(); }).catch(function () {});
    }
    tick();
    scheduleClosingDays(ui.today);
    garminAgentStartup();
    agendaAgentStartup();
    mailAgent(null);
    hotkeyLoad();
    phoneStart();
    if (!host.isNative) setInterval(tick, 60e3);
    fireEvents(); save();
    if (state.vaultPending.length && vaultOn()) vaultTimer = setTimeout(flushVault, 5000);
    setInterval(updateTimers, 1000);
    setInterval(lineTick, 60e3);
    if (host.ready) host.ready();
  }).catch(function (e) {
    console.error(e);
    document.querySelector('main').innerHTML = '<div class="banner">Errore all\'avvio: ' + esc(errText(e)) + '</div>';
  });
})();
