

// The bridge to the Mac app. In a plain browser the same functions read test data from localStorage (os27:vault-fake,
// os27:agenda-fake, os27:garmin-fake, os27:strava-fake...) or answer that the app is not there.
// sound(name, volume 0..1) plays a file of web/sounds; its promise ends with the sound and never rejects. In the app Swift plays it:
// macOS lists every <audio> of a page as the thing now playing, and the play key of the keyboard would repeat it instead of your music.
(function () {
  'use strict';
  var h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.host;
  if (window.__AB_NATIVE__ && !h) console.error('27 OS: handler nativo assente');
  function call(msg) { return h.postMessage(msg); }
  function lsGet(k) { try { return localStorage.getItem('os27:' + k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem('os27:' + k, v); } catch (e) {  } return true; }

  function cleanMenu(items) {
    return (Array.isArray(items) ? items : []).filter(function (it) { return it && typeof it === 'object'; }).map(function (it) {
      var o = { kind: typeof it.kind === 'string' ? it.kind : 'check' };
      if (it.id != null) o.id = String(it.id);
      if (it.title != null) o.title = String(it.title);
      o.checked = !!it.checked;
      if (typeof it.symbol === 'string' && it.symbol) o.symbol = it.symbol;
      return o;
    });
  }
  function noNative(extra) { var o = { ok: false, error: 'no_native' }; for (var k in extra) o[k] = extra[k]; return Promise.resolve(o); }
  function kindOf(k) { return k === 'food' || k === 'gym' ? k : null; }
  function withKind(m, k) { if (kindOf(k)) m.kind = k; return m; }

  function offQuery(q) { var t = String(q == null ? '' : q).trim(); return t.length >= 1 && t.length <= 100 && !/[\u0000-\u001f\u007f]/.test(t) ? t : null; }
  function offCode(c) { var t = String(c == null ? '' : c).trim(); return /^[0-9]{6,14}$/.test(t) ? t : null; }

  function runId(id) { var t = String(id == null ? '' : id); return /^[1-9][0-9]{0,18}$/.test(t) ? t : null; }
  function digits(c) { return String(c == null ? '' : c).replace(/[^0-9]/g, ''); }

  function offReply(p, extra, err) {
    return Promise.resolve(p).then(function (v) {
      if (v && typeof v === 'object') return v;
      var o = { ok: false, status: 0, text: null, error: err }; for (var k in extra) o[k] = extra[k]; return o;
    }, function () { var o = { ok: false, status: 0, text: null, error: err }; for (var k in extra) o[k] = extra[k]; return o; });
  }

  function fileReply(v) {
    return v && v.exists ? { exists: true, text: v.text == null ? null : String(v.text), mtimeMs: v.mtimeMs == null ? null : v.mtimeMs }
      : { exists: false, text: null, mtimeMs: null };
  }

  function agentFail() {
    return { ok: false, error: 'bridge', installed: false, loaded: false, config: false, projectOk: false, projectDir: null, plist: null, log: null };
  }

  function safeCall(m, fail) {
    return Promise.resolve().then(function () { return call(m); })
      .then(function (v) { return v && typeof v === 'object' ? v : fail(); }, fail);
  }
  function bridgeFail() { return { ok: false, error: 'bridge' }; }
  var NOTIFY_ACTIONS = ['open', 'done', 'open-task', 'yes', 'no'];

  var HOTKEYS = ['opt-space', 'ctrl-opt-space', 'cmd-shift-k'];

  function calendarMsg(ev) {
    ev = ev && typeof ev === 'object' ? ev : {};
    var m = { op: 'calendarCreate', title: String(ev.title == null ? '' : ev.title), start: String(ev.start == null ? '' : ev.start) };
    if (typeof ev.end === 'string' && ev.end) m.end = ev.end;
    if (ev.allDay === true) m.allDay = true;
    if (typeof ev.desc === 'string' && ev.desc) m.desc = ev.desc;
    return m;
  }

  function phoneSyncMsg(env) {
    env = env && typeof env === 'object' ? env : {};
    var m = { op: 'phoneSync', iv: String(env.iv == null ? '' : env.iv), ct: String(env.ct == null ? '' : env.ct), ts: +env.ts || 0 };
    if (env.notify === true) m.notify = true;
    return m;
  }
  function phoneAckMsg(upTo, ids) {
    var m = { op: 'phoneAck', upTo: String(upTo == null ? '' : upTo) };
    if (Array.isArray(ids)) m.ids = ids.map(String);
    return m;
  }

  function phonePlanMsg(items) {
    return { op: 'phonePlan', items: (Array.isArray(items) ? items : []).slice(0, 24).map(function (x) {
      return { at: +(x && x.at) || 0, iv: String(x && x.iv || ''), ct: String(x && x.ct || '') };
    }) };
  }
  function phoneFail() { return { ok: false, status: 0, text: null, error: 'bridge' }; }

  function phoneReviewMsg(weeks) {
    var list = Array.isArray(weeks) ? weeks.slice(0, 4) : [];
    return { op: 'phoneReview', weeks: list.map(function (w) {
      w = w && typeof w === 'object' ? w : {};
      return { week: String(w.week == null ? '' : w.week), done: w.done === true, mute: w.mute === true, muteMon: w.muteMon === true };
    }) };
  }
  function noVault() { return Promise.reject(new Error('Vault disponibile solo nell\'app Mac')); }

  function vaultFakeMap() {
    var t = lsGet('vault-fake'), o = null;
    try { o = t != null ? JSON.parse(t) : null; } catch (e) { o = null; }
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  }
  function fakeVaultRead(path) {
    var m = vaultFakeMap();
    if (!m) return noVault();
    var t = m[String(path)];

    return Promise.resolve(typeof t === 'string' ? { exists: true, text: t, mtimeMs: null } : { exists: false, text: null, mtimeMs: null });
  }
  function fakeVaultWrite(path, text) {
    var m = vaultFakeMap();
    if (!m) return noVault();
    m[String(path)] = String(text);
    lsSet('vault-fake', JSON.stringify(m));
    return Promise.resolve(true);
  }
  window.host = h ? {
    isNative: true,
    load: function (key, bak) { return call({ op: 'load', key: key, bak: !!bak }).then(function (v) { return v || null; }); },
    save: function (key, value) { return call({ op: 'save', key: key, value: String(value) }); },
    notify: function (title, body, opts) {
      opts = opts || {};
      var m = { op: 'notify', title: String(title), body: String(body),
        id: opts.id == null ? '' : String(opts.id), silent: !!opts.silent };
      var acts = (Array.isArray(opts.actions) ? opts.actions : []).filter(function (a) { return NOTIFY_ACTIONS.indexOf(a) >= 0; });
      if (acts.length) m.actions = acts;
      return call(m);
    },
    status: function (text, hint) { return call(Object.assign({ op: 'status', text: String(text) }, hint ? { hint: String(hint) } : {})); },
    panel: function (view, forget) { return safeCall(Object.assign({ op: 'panel', view: view || null }, forget ? { forget: true } : {}), bridgeFail); },
    menu: function (items) { return call({ op: 'menu', items: cleanMenu(items) }); },

    vaultRead: function (path) { return call({ op: 'vaultRead', path: String(path) }).then(fileReply); },
    vaultWrite: function (path, text) { return call({ op: 'vaultWrite', path: String(path), text: String(text) }); },
    vaultRoot: function (path) { return call(path ? { op: 'vaultRoot', path: String(path) } : { op: 'vaultRoot' }); },
    vaultPick: function () { return call({ op: 'vaultPick' }); },
    login: function (on) { return call(typeof on === 'boolean' ? { op: 'login', on: on } : { op: 'login' }); },
    reveal: function () { return call({ op: 'reveal' }); },
    show: function () { return call({ op: 'show' }); },
    ready: function () { return call({ op: 'ready' }); },

    stravaDays: function (from, to) { return call({ op: 'stravaDays', from: String(from), to: String(to) }); },
    stravaRun: function (id) { return safeCall({ op: 'stravaRun', id: String(id == null ? '' : id) }, phoneFail); },
    stravaAuth: function () { return call({ op: 'stravaAuth' }); },
    garminLoad: function () { return call({ op: 'garminLoad' }).then(fileReply); },
    garminAgent: function (opts) {
      var m = { op: 'garminAgent' };
      if (opts && typeof opts.on === 'boolean') m.on = opts.on;
      if (opts && typeof opts.projectDir === 'string' && opts.projectDir.trim()) m.projectDir = opts.projectDir.trim();
      return call(m);
    },
    garminKick: function () { return call({ op: 'garminKick' }); },
    backupNow: function (kind) { return call(withKind({ op: 'backup' }, kind)); },
    listBackups: function (kind) { return call(withKind({ op: 'listBackups' }, kind)).then(function (v) { return Array.isArray(v) ? v : []; }); },
    readBackup: function (date, kind) { return call(withKind({ op: 'readBackup', date: String(date) }, kind)).then(function (v) { return v || null; }); },

    foodsBase: function () {
      return offReply(call({ op: 'foodsBase' }), {}, 'no_file').then(function (v) {
        return { ok: !!v.ok, text: typeof v.text === 'string' ? v.text : null, error: v.ok ? null : (v.error || 'no_file') };
      });
    },
    offSearch: function (q, source) {
      var m = { op: 'offSearch', q: String(q == null ? '' : q) };
      if (source === 'cgi') m.source = 'cgi';
      return offReply(call(m), { source: m.source || 'search' }, 'network');
    },
    offBarcode: function (code) {
      var c = String(code == null ? '' : code);
      return offReply(call({ op: 'offBarcode', code: c }), { code: digits(c) }, 'network');
    },

    agendaLoad: function () {
      return Promise.resolve().then(function () { return call({ op: 'agendaLoad' }); })
        .then(fileReply, function () { return fileReply(null); });
    },
    agendaAgent: function (opts) {
      var m = { op: 'agendaAgent' };
      if (opts && typeof opts.on === 'boolean') m.on = opts.on;
      if (opts && typeof opts.projectDir === 'string' && opts.projectDir.trim()) m.projectDir = opts.projectDir.trim();
      return safeCall(m, agentFail);
    },
    agendaKick: function () { return safeCall({ op: 'agendaKick' }, function () { return { ok: false, error: 'bridge' }; }); },

    hotkey: function (combo) { return safeCall(typeof combo === 'string' ? { op: 'hotkey', combo: combo } : { op: 'hotkey' }, bridgeFail); },
    calendarCreate: function (ev) { return safeCall(calendarMsg(ev), bridgeFail); },
    calendarAuth: function () { return safeCall({ op: 'calendarAuth' }, bridgeFail); },

    mailAgent: function (opts) {
      var m = { op: 'mailAgent' };
      if (opts && typeof opts.on === 'boolean') m.on = opts.on;
      if (opts && typeof opts.projectDir === 'string' && opts.projectDir.trim()) m.projectDir = opts.projectDir.trim();
      return safeCall(m, bridgeFail);
    },
    mailAuth: function () { return safeCall({ op: 'mailAuth' }, bridgeFail); },
    mailUnlink: function () { return safeCall({ op: 'mailUnlink' }, bridgeFail); },

    phoneStatus: function () { return safeCall({ op: 'phoneStatus' }, bridgeFail); },
    phoneKey: function () { return safeCall({ op: 'phoneKey' }, bridgeFail); },
    phoneSetup: function () { return safeCall({ op: 'phoneSetup' }, bridgeFail); },
    phoneReset: function () { return safeCall({ op: 'phoneReset' }, bridgeFail); },
    phoneSync: function (env) { return safeCall(phoneSyncMsg(env), phoneFail); },

    phoneNotify: function (env) { return safeCall({ op: 'phoneNotify', iv: String(env && env.iv || ''), ct: String(env && env.ct || '') }, phoneFail); },
    phonePlan: function (items) { return safeCall(phonePlanMsg(items), phoneFail); },
    phonePull: function () { return safeCall({ op: 'phonePull' }, phoneFail); },
    phoneAck: function (upTo, ids) { return safeCall(phoneAckMsg(upTo, ids), phoneFail); },
    phoneWhen: function (hour, minute) { return safeCall({ op: 'phoneWhen', hour: hour | 0, minute: minute | 0 }, phoneFail); },

    phoneReview: function (weeks) { return safeCall(phoneReviewMsg(weeks), phoneFail); },

    openFolder: function (path) { return safeCall({ op: 'openFolder', path: String(path == null ? '' : path) }, bridgeFail); },
    llmExtract: function (p) {
      p = p && typeof p === 'object' ? p : {};
      return safeCall({ op: 'llmExtract', system: String(p.system || ''), user: String(p.user || '') }, bridgeFail);
    },

    sound: function (name, volume) {
      return safeCall({ op: 'sound', name: String(name), volume: +volume || 0 }, bridgeFail).then(function (r) {
        return r.ok === true && new Promise(function (end) { setTimeout(function () { end(true); }, r.ms); });
      });
    },
    localModel: function (p) {
      p = p && typeof p === 'object' ? p : {};
      return safeCall({ op: 'localModel', kind: String(p.kind || ''), text: String(p.text || '') }, bridgeFail);
    }
  } : {
    isNative: false,
    vaultFake: lsGet('vault-fake') != null,
    load: function (key, bak) { return Promise.resolve(lsGet(bak ? key + '.bak' : key)); },
    save: function (key, value) { var old = lsGet(key); if (old != null) lsSet(key + '.bak', old); return Promise.resolve(lsSet(key, value)); },
    notify: function () { return Promise.resolve(false); },
    status: function () { return Promise.resolve(false); },
    panel: function () { return Promise.resolve(false); },
    menu: function () { return Promise.resolve(false); },
    sound: function (name, volume) {
      return new Promise(function (end) {
        var a = new Audio('sounds/' + name + '.mp3');
        a.volume = volume;
        a.addEventListener('ended', function () { end(true); });
        a.addEventListener('error', function () { end(false); });
        Promise.resolve(a.play()).catch(function () { end(false); });
      }).catch(function () { return false; });
    },
    vaultRead: fakeVaultRead,
    vaultWrite: fakeVaultWrite,
    vaultRoot: function () { return Promise.resolve({ path: '', exists: false }); },
    vaultPick: noVault,
    login: function () { return Promise.resolve(false); },
    reveal: function () { return Promise.resolve(false); },
    show: function () { return Promise.resolve(true); },
    ready: function () { return Promise.resolve(true); },

    stravaDays: function () {
      var t = lsGet('strava-fake');
      return t != null ? Promise.resolve({ ok: true, status: 200, text: t, error: null })
        : Promise.resolve({ ok: false, status: 0, text: null, error: 'no_native' });
    },
    stravaRun: function (id) {
      if (runId(id) == null) return Promise.resolve({ ok: false, status: 0, text: null, error: 'bad_id' });
      var t = lsGet('strava-run-fake-' + id);
      return t != null ? Promise.resolve({ ok: true, status: 200, text: t, error: null }) : noNative({ status: 0, text: null });
    },
    stravaAuth: function () { return noNative({}); },
    garminLoad: function () {
      var t = lsGet('garmin-fake');
      return Promise.resolve(t != null ? { exists: true, text: t, mtimeMs: 1 } : { exists: false, text: null, mtimeMs: null });
    },
    garminAgent: function () {
      return noNative({ installed: false, loaded: false, tokens: false, projectOk: false, projectDir: null, plist: null, log: null });
    },
    garminKick: function () { return noNative({}); },
    backupNow: function () { return noNative({}); },
    listBackups: function () { return Promise.resolve([]); },
    readBackup: function () { return Promise.resolve(null); },

    foodsBase: function () {
      if (typeof fetch !== 'function') return Promise.resolve({ ok: false, text: null, error: 'no_file' });
      return fetch('foods.json').then(function (r) { return r.ok ? r.text() : null; }).then(function (t) {
        return t != null ? { ok: true, text: t, error: null } : { ok: false, text: null, error: 'no_file' };
      }, function () { return { ok: false, text: null, error: 'no_file' }; });
    },
    offSearch: function (q, source) {
      var src = source === 'cgi' ? 'cgi' : 'search';
      if (offQuery(q) == null) return Promise.resolve({ ok: false, status: 0, text: null, error: 'bad_query', source: src });
      var t = lsGet('off-fake-search');
      return Promise.resolve(t != null ? { ok: true, status: 200, text: t, error: null, source: src }
        : { ok: false, status: 0, text: null, error: 'no_native', source: src });
    },
    offBarcode: function (code) {
      var c = offCode(code);
      if (c == null) return Promise.resolve({ ok: false, status: 0, text: null, error: 'bad_code', code: digits(code) });
      var t = lsGet('off-fake-' + c);
      return Promise.resolve(t != null ? { ok: true, status: 200, text: t, error: null, code: c }
        : { ok: false, status: 0, text: null, error: 'no_native', code: c });
    },

    agendaLoad: function () {
      var t = lsGet('agenda-fake');
      return Promise.resolve(t != null ? { exists: true, text: t, mtimeMs: 1 } : { exists: false, text: null, mtimeMs: null });
    },
    agendaAgent: function () {
      return noNative({ installed: false, loaded: false, config: false, projectOk: false, projectDir: null, plist: null, log: null });
    },
    agendaKick: function () { return noNative({}); },

    hotkey: function (combo) {
      return combo != null && HOTKEYS.indexOf(combo) < 0 ? Promise.resolve({ ok: false, error: 'bad_combo' }) : noNative({});
    },
    calendarCreate: function () {
      var t = lsGet('calendar-fake');
      if (t == null) return noNative({});
      var o = null;
      try { o = JSON.parse(t); } catch (e) { o = null; }
      return Promise.resolve(o && typeof o === 'object' && !Array.isArray(o) ? o : { ok: false, error: 'bad_output' });
    },
    calendarAuth: function () { return noNative({}); },
    mailAgent: function () { return noNative({}); },
    mailAuth: function () { return noNative({}); },
    mailUnlink: function () { return noNative({}); },

    phoneStatus: function () { return Promise.resolve({ ok: true, paired: false, config: false, host: null }); },
    phoneKey: function () { return noNative({}); },
    phoneSetup: function () { return noNative({}); },
    phoneReset: function () { return noNative({}); },
    phoneSync: function () { return noNative({ status: 0, text: null }); },
    phoneNotify: function () { return noNative({ status: 0, text: null }); },
    phonePlan: function () { return noNative({ status: 0, text: null }); },
    phonePull: function () { return noNative({ status: 0, text: null }); },
    phoneAck: function () { return noNative({ status: 0, text: null }); },
    phoneWhen: function () { return noNative({ status: 0, text: null }); },
    phoneReview: function () { return noNative({ status: 0, text: null }); },
    openFolder: function () { return noNative({}); },
    llmExtract: function () { return noNative({}); },
    localModel: function () { return noNative({}); }
  };
  if (h) document.documentElement.classList.add('native');
})();
