

// Runs inside the page during pwa-check.sh (mock-server.js adds it): reads the page, plays the test asked with ?test=… and leaves
// the result in #__result, where pwa-drive.js takes it.
(function () {
  'use strict';
  var out = { errors: [], checks: {} };
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function done() {
    out.errors = (window.__errors || []).slice();
    var pre = document.createElement('pre');
    pre.id = '__result';
    pre.hidden = true;
    pre.textContent = JSON.stringify(out);
    document.body.appendChild(pre);
  }
  function until(fn, ms) {
    var t0 = Date.now();
    return (function loop() {
      if (fn()) return Promise.resolve(true);
      if (Date.now() - t0 > ms) return Promise.resolve(false);
      return wait(50).then(loop);
    })();
  }

  // ?test=pushkey: the browser already has a subscription, made for the key the Worker had before setup.sh --new-push-keys
  function fakePush() {
    var f = { sub: null, made: 0, dropped: 0, refuse: false };
    function make(key) {
      var url = 'https://push.example.com/' + (++f.made);
      return { endpoint: url, options: { applicationServerKey: key }, toJSON: function () { return { endpoint: url, keys: { p256dh: 'eA', auth: 'eA' } }; },
        unsubscribe: function () { f.sub = null; f.dropped++; return Promise.resolve(true); } };
    }
    f.old = function () { f.sub = make(new Uint8Array(65).buffer); };
    f.old();
    PushManager.prototype.getSubscription = function () { return Promise.resolve(f.sub); };
    PushManager.prototype.subscribe = function (o) {
      if (f.refuse || f.sub) return Promise.reject(new DOMException('no', f.refuse ? 'NotAllowedError' : 'InvalidStateError'));
      f.sub = make(o.applicationServerKey.slice().buffer);
      return Promise.resolve(f.sub);
    };
    return f;
  }
  var PUSH = /test=pushkey/.test(location.search) ? fakePush() : null;

  // fn with another tab open
  function inVoice(v, fn) { var was = window.os27.dock(); window.os27.dock(v); var r = fn(); window.os27.dock(was); return r; }
  function low(sel) { return Array.prototype.filter.call(document.querySelectorAll(sel), function (b) { return b.getBoundingClientRect().height < 44; }).length; }
  function voicesOf(el) { return ((el && el.closest('[data-d]')) ? el.closest('[data-d]').getAttribute('data-d') : '').split(' '); }

  function seen(el) { return !!el && el.getClientRects().length > 0; }
  function kids() { return Array.prototype.filter.call(document.querySelectorAll('#main > *'), seen); }

  // the sections that can be seen in the tab that is open
  function shownIds() {
    return Array.prototype.filter.call(document.querySelectorAll('#main .line, #main .notify, #main #install, #main .sec:not(.v-cards), #main .v-card, #main > .empty'), seen)
      .map(function (e) { return e.id || e.className.split(' ')[0]; });
  }

  // touch targets under 44 px
  function small() {
    return Array.prototype.filter.call(document.querySelectorAll('#app button, #app input, #app select, #dock button, #dock input'), function (b) {
      var r = b.getBoundingClientRect();
      return seen(b) && (r.height < 43.5 || r.width < 43.5);
    }).map(function (b) { var r = b.getBoundingClientRect(); return (b.className || b.id || b.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); });
  }

  // room between the last row and the dock
  function bottomGap() {
    window.scrollTo(0, document.documentElement.scrollHeight);
    var last = kids().pop();
    return last ? Math.round(document.getElementById('voci').getBoundingClientRect().top - last.getBoundingClientRect().bottom) : -1;
  }
  // every tab, today and tomorrow, then the text field and a reload
  function dockTest(c) {
    var $ = function (id) { return document.getElementById(id); }, btn = function (v) { return document.querySelector('#voci [data-dock="' + v + '"]'); };
    var names = ['oggi', 'agenda', 'studio', 'corpo', 'cibo'], ses = {};
    try { ses = JSON.parse(sessionStorage.getItem('dkTest') || '{}'); } catch (e) { /* first run */ }
    if (ses.c) {
      c.dkReload = c.dockStart;
      Object.keys(ses.c).forEach(function (k) { c[k] = ses.c[k]; });
      sessionStorage.removeItem('dkTest');
      return null;
    }
    return wait(1200).then(function () {
      c.dkStale = !!window.os27.state.brief && window.os27.state.brief.days[0].date;
      c.dk = {}; c.dkSmall = []; c.dkWide = []; c.dkGap = []; c.dkTitle = []; c.dkCur = [];
      var walk = function (tag) {
        names.concat('impostazioni').forEach(function (v) {
          (v === 'impostazioni' ? $('gear') : btn(v)).click();
          var cur = document.querySelectorAll('#voci [aria-current="page"]');
          c.dk[tag + v] = shownIds();
          c.dkTitle.push($('title').textContent);
          c.dkCur.push(cur.length === 1 && cur[0].getAttribute('data-dock') === v ? 1 : cur.length);
          small().forEach(function (x) { c.dkSmall.push(tag + v + ' ' + x); });
          if (document.documentElement.scrollWidth > innerWidth) c.dkWide.push(tag + v);
          var g = bottomGap();
          if (g < 8) c.dkGap.push(tag + v + ' ' + g);
          window.scrollTo(0, 0);
        });
        c.dkGear = $('gear').getAttribute('aria-label') + ' ' + seen($('switch'));
        $('gear').click();
        c.dkBack = window.os27.dock();
      };
      walk('');

      c.dkLost = Array.prototype.filter.call(document.querySelectorAll('#main > *, #main .v-card'), function (e) { return !e.getAttribute('data-d'); }).map(function (e) { return e.id || e.className; });
      c.dkLabels = names.map(function (v) { return btn(v).getAttribute('aria-label'); });
      c.dkDots = names.map(function (v) { var d = btn(v).querySelector('.dk-n'); return seen(d) ? d.textContent || '.' : ''; });
      c.dkNav = $('voci').tagName + ' ' + $('voci').getAttribute('aria-label');

      btn('corpo').click(); window.scrollTo(0, 240);
      btn('studio').click(); c.dkScroll = [Math.round(window.scrollY)];
      btn('corpo').click(); c.dkScroll.push(Math.round(window.scrollY));
      btn('corpo').click();
      return until(function () { return window.scrollY < 1; }, 2000).then(function (top) { c.dkScroll.push(top ? 0 : Math.round(window.scrollY)); });
    }).then(function () {
      if (seen($('switch'))) {
        document.querySelector('#switch [data-view="1"]').click();
        c.dkTom = {};
        names.forEach(function (v) { btn(v).click(); c.dkTom[v] = shownIds(); if (v === 'oggi') c.dkTomTitle = $('title').textContent; });
        c.dkTomDots = names.map(function (v) { var d = btn(v).querySelector('.dk-n'); return seen(d) ? d.textContent || '.' : ''; });
        document.querySelector('#switch [data-view="0"]').click();
      }

      btn('agenda').click();
      $('add').click();
      var t = $('capture-text');
      c.dkWrite = [document.activeElement === t, !seen($('voci')), seen($('capture')), $('add').getAttribute('aria-expanded'), small().join()].join('|');
      t.value = 'Prova dalla dock';
      document.querySelector('#capture .send').click();
      c.dkSent = [document.activeElement === t, t.value === '', seen($('capture'))].join('|');
      return until(function () { return window.os27.state.queue.length > 0 && window.os27.state.queue.every(function (x) { return x.status !== 'pending'; }) && $('toast').classList.contains('on'); }, 3000);
    }).then(function () { return wait(400); }).then(function () {
      var tr = $('toast').getBoundingClientRect();
      c.dkToast = tr.height > 0 && tr.bottom <= $('capture').getBoundingClientRect().top && $('toast').textContent === 'Mandata al Mac';
      return fetch('/__inbox').then(function (r) { return r.json(); });
    }).then(function (inbox) {
      c.dkItem = inbox.some(function (x) { return x.item.t === 'capture' && x.item.text === 'Prova dalla dock'; });
      $('capture-text').blur();
      return until(function () { return seen($('voci')) && !seen($('capture')); }, 1500);
    }).then(function (shut) {
      c.dkShut = shut;

      $('add').click(); $('capture-text').value = 'a metà'; $('capture-text').blur();
      return wait(400);
    }).then(function () {
      c.dkDraft = [seen($('capture'))];
      $('add').click(); c.dkDraft.push(seen($('voci')), $('capture-text').value);
      $('capture-text').value = '';

      window.os27.dock('cibo');
      var vv = window.visualViewport, y0 = $('voci').getBoundingClientRect().bottom;
      var bar = function (ev) { if (ev) vv.dispatchEvent(new Event(ev)); return Math.round($('voci').getBoundingClientRect().bottom - y0) + ' ' + getComputedStyle($('voci')).visibility; };
      c.bar = [bar('scroll')];
      // the keyboard of iOS: a shorter visible window, fixed elements moved up
      Object.defineProperty(vv, 'height', { configurable: true, get: function () { return innerHeight - 336; } });
      $('floor').style.bottom = '316px';
      c.bar.push(bar('scroll'));
      $('floor').style.bottom = '300px';
      return wait(300).then(function () {
        c.bar.push(bar());
        $('meal-text').focus(); c.bar.push(bar());
        $('meal-text').blur(); c.bar.push(bar());
        delete vv.height; $('floor').style.bottom = '';
        c.bar.push(bar('resize'));
      });
    }).then(function () {
      window.os27.dock('corpo');
      sessionStorage.setItem('dkTest', JSON.stringify({ c: c }));
      location.reload();
      return new Promise(function () {});
    });
  }
  until(function () { return window.os27 && document.documentElement.getAttribute('data-ready') === '1'; }, 5000).then(function (ok) {
    var c = out.checks;
    c.ready = ok;

    c.dockStart = [window.os27.dock(), (document.querySelector('#voci [aria-current="page"] .dk-t') || {}).textContent, document.getElementById('title').textContent].join();

    c.moOpen = document.getAnimations().filter(function (a) { return !(a instanceof CSSTransition); }).length;
    c.moReal = (document.querySelector('.gi-ring b') || {}).textContent || '';
    c.title = document.title;

    c.runText = (document.querySelector('#sec-train .rn') || {}).textContent || '';
    c.runBars = document.querySelectorAll('#sec-train .rn-b i').length;
    c.leftText = (document.getElementById('sec-impost') || {}).textContent || '';
    c.mealField = !!document.querySelector('#sec-food #meal-text') && document.querySelectorAll('#meal-id option').length === 4;
    c.small14 = inVoice('cibo', function () { return low('#meal-text, #meal-id, #sec-food button'); }) + inVoice('impostazioni', function () { return low('#sec-impost button, #sec-vetro button, #sec-app button'); }) +
      inVoice('corpo', function () { return low('.rn button'); });
    c.hashGone = !/p=/.test(location.hash);
    c.segments = document.querySelectorAll('.line .seg').length;
    c.needle = !!document.querySelector('.line .needle');
    c.sections = Array.prototype.map.call(document.querySelectorAll('section.sec'), function (s) { return s.id; });
    c.evening = !!document.querySelector('.row.evening');
    c.todoRows = document.querySelectorAll('#sec-todo .row.todo').length;

    c.captureBar = document.querySelectorAll('#voci button').length === 5 && document.getElementById('voci').getClientRects().length > 0 && document.getElementById('add').getClientRects().length > 0 && document.getElementById('capture').hidden;
    c.viewport = innerWidth + "x" + innerHeight;
    c.overflowX = document.documentElement.scrollWidth > innerWidth;

    c.monthCells = document.querySelectorAll('#sec-train .tm-c').length;
    c.monthToday = !!document.querySelector('#sec-train .tm-c.today');
    c.monthSum = (document.querySelector('#sec-train .tm-sum') || {}).textContent || '';

    c.vitaCards = document.querySelectorAll('#sec-vita .v-card').length;
    c.vitaFirst = (document.querySelector('#main section.sec') || {}).id || '';
    c.vitaVerdict = ((document.querySelector('#v-oggi-fare .v-verdict') || {}).textContent || '').trim();
    c.vitaRows = document.querySelectorAll('#v-oggi-fare .v-row').length;
    c.vitaOrder = Array.prototype.map.call(document.querySelectorAll('#sec-vita .v-card'), function (s) { return s.id; });
    c.vitaMaxRows = Math.max.apply(null, [0].concat(Array.prototype.map.call(document.querySelectorAll('#sec-vita .v-card'), function (s) { return s.querySelectorAll('.v-row').length; })));
    c.fareText = ((document.querySelector('#v-oggi-fare') || {}).textContent || '');
    c.vedVerdict = ((document.querySelector('#v-vedere .v-verdict') || {}).textContent || '').trim();
    c.vedRows = document.querySelectorAll('#v-vedere .v-row').length;
    c.vedSent = document.querySelectorAll('#v-vedere [data-action="person"]').length;
    c.obText = ((document.querySelector('#v-obiettivi') || {}).textContent || '');
    c.obButtons = document.querySelectorAll('#v-obiettivi button').length;
    var go = document.querySelector('#v-obiettivi [data-action="goto"]'), y0 = window.scrollY;
    if (go) {
      go.click();
      var pr = document.getElementById('sec-prop'), box = pr && pr.getBoundingClientRect();
      c.obGoto = !!box && document.activeElement === pr && box.top < window.innerHeight && box.bottom > 0 && window.os27.dock() === 'oggi';
      if (document.activeElement) document.activeElement.blur();
      window.scrollTo(0, y0);
    }

    c.goBad = [];
    var gos = Array.prototype.slice.call(document.querySelectorAll('#sec-vita .v-go, #sec-vita .v-vgo, #sec-giorno .v-go'));
    c.goRows = gos.length;
    c.goSecs = gos.map(function (b) { return b.getAttribute('data-sec') || b.getAttribute('data-action'); });
    c.goSmall = 0;

    gos.forEach(function (b) {
      var id = b.getAttribute('data-sec');
      voicesOf(b).forEach(function (v) {
        window.os27.dock(v);
        if (b.getBoundingClientRect().height < 44) c.goSmall++;
        if (!id) return;
        b.click();
        var s = document.getElementById(id), r = s && s.getBoundingClientRect(), now = window.os27.dock(), at = voicesOf(s);
        if (!r || !r.height || document.activeElement !== s || r.top >= window.innerHeight || r.bottom <= 0 || at.indexOf(now) < 0 || (at.indexOf(v) >= 0 && now !== v)) c.goBad.push(v + ':' + id + ':' + now);
        if (document.activeElement) document.activeElement.blur();
      });
    });
    window.os27.dock('oggi');
    window.scrollTo(0, y0);

    var gb = document.querySelector('.gi-miss');
    c.giRows = document.querySelectorAll('#sec-giorno .gi-row.v-go').length;
    c.giDays = document.querySelectorAll('#sec-giorno .gi-day').length;
    c.giCap = gb ? gb.textContent : '';
    if (gb) { gb.click(); c.giList = document.querySelectorAll('.gi-list p').length; document.querySelector('.gi-miss').click(); c.giShut = !document.querySelector('.gi-list'); }
    if (document.activeElement) document.activeElement.blur();
    c.firstProp = ((document.querySelector('#sec-prop .prop') || {}).textContent || '');
    c.vitaTicks = document.querySelectorAll('#sec-vita .tick').length;
    c.glassSwitch = document.querySelectorAll('#sec-vetro [data-action="vetro"]').length;
    if (ok && PUSH) {
      var N = window.os27.state, subs = function () { return fetch('/__subs').then(function (r) { return r.json(); }).then(function (l) { return l.map(function (x) { return x.endpoint; }).join(); }); };
      var wake = function () { document.dispatchEvent(new Event('visibilitychange')); };
      // the key of the mock server starts with 4, like every real one
      var fresh = function (l, want) { return l === want && PUSH.sub.endpoint === want.split(',').pop() && new Uint8Array(PUSH.sub.options.applicationServerKey)[0] === 4; };
      return until(function () { return N.push !== 'unknown'; }, 14000).then(subs).then(function (l) {
        c.pkNew = N.push === 'ok' && PUSH.dropped === 1 && fresh(l, 'https://push.example.com/2');
        wake();
        return wait(600);
      }).then(subs).then(function (l) {
        c.pkSame = PUSH.dropped === 1 && PUSH.made === 2 && l === 'https://push.example.com/2';
        PUSH.old(); PUSH.refuse = true; wake();
        return until(function () { return document.querySelector('.notify'); }, 4000);
      }).then(function (button) {
        c.pkButton = button && N.push === 'missing';
        PUSH.refuse = false;
        document.querySelector('.notify').click();
        return until(function () { return !document.querySelector('.notify'); }, 4000);
      }).then(subs).then(function (l) { c.pkTouch = N.push === 'ok' && fresh(l, 'https://push.example.com/2,https://push.example.com/4'); });
    }
    if (ok && /test=push/.test(location.search)) {
      c.pushPerm = Notification.permission;
      return until(function () { return window.os27.state.push !== 'unknown'; }, 14000).then(function () {
        return fetch('/__subs').then(function (r) { return r.json(); });
      }).then(function (subs) {
        c.pushState = window.os27.state.push;
        c.pushSubs = subs.length;
        c.pushButton = !!document.querySelector('.notify');
      });
    }
    if (ok && /test=focus/.test(location.search)) {
      var S = window.os27.state;
      window.os27.dock('studio');
      document.querySelector('[data-action="fc-start"]').click();
      c.fcRunning = !!document.querySelector('[data-fc]') && !!S.focus;
      S.focus.start -= 40 * 60000;
      document.querySelector('[data-action="fc-pause"]').click();
      c.fcPaused = !!document.querySelector('.fc-clock.paused');
      document.querySelector('[data-action="fc-pause"]').click();
      c.fcResumed = !document.querySelector('.fc-clock.paused') && !!S.focus && S.focus.pausedAt === undefined;
      c.fcText = (document.querySelector('[data-fc]') || {}).textContent || '';
      if (/test=focusrun/.test(location.search)) return null;
      return wait(150).then(function () {
        return new Promise(function (res) {
          var r = indexedDB.open('os27');
          r.onsuccess = function () {
            var g = r.result.transaction('kv').objectStore('kv').get('focus');
            g.onsuccess = function () { c.fcSaved = !!(g.result && typeof g.result.start === 'number'); res(); };
            g.onerror = function () { res(); };
          };
        });
      }).then(function () {
        document.querySelector('[data-action="fc-stop"]').click();
        return until(function () { return S.queue.length > 0 && S.queue.every(function (x) { return x.status !== 'pending'; }); }, 3000);
      }).then(function () { return fetch('/__inbox').then(function (r) { return r.json(); }); }).then(function (inbox) {
        var it = inbox.map(function (x) { return x.item; }).filter(function (x) { return x && x.t === 'study'; })[0];
        c.fcDelivered = !!(it && it.ms >= 39 * 60000 && it.ms <= 41 * 60000 && it.end >= it.start && it.subject === 'Analisi 1');
        c.fcCleared = !S.focus && !document.querySelector('[data-fc]') && !!document.querySelector('[data-action="fc-start"]');
        c.fcRow = /Sessione dal telefono/.test((document.getElementById('sec-focus') || {}).textContent || '');
      });
    }
    if (ok && /test=dock/.test(location.search)) return dockTest(c);
    if (ok && /test=moto/.test(location.search)) {
      var mos = function () { return document.getAnimations().filter(function (a) { return !(a instanceof CSSTransition); }).length; };
      return wait(1100).then(function () {
        c.moEnd = mos() + document.querySelectorAll('.mo-n').length;
        c.moSame = document.querySelector('.gi-ring b').textContent === c.moReal;
        return window.os27.refresh();
      }).then(function () {
        c.moData = mos();

        var tk = document.querySelector('.todo:not(.done) .tick'), id = tk.getAttribute('data-id');
        tk.click();
        c.moTick = document.getAnimations().filter(function (a) { return !(a instanceof CSSTransition); }).map(function (a) {
          var k = a.effect.target.closest('.tick'); return k && k.getAttribute('data-id') === id ? 'cerchio' : 'altro'; }).join();
        document.querySelector('#switch [data-view="1"]').click();
        c.moSwitch = mos();
        return wait(1100);
      }).then(function () {
        document.querySelector('#switch [data-view="0"]').click();
        c.moBack = mos();
        document.querySelector('[data-action="gym-sedute"]').click();
        c.moGym = mos();
        return until(function () { return document.querySelector('#gym .g-back'); }, 2000);
      }).then(function () {
        document.querySelector('#gym .g-back').click();
        return until(function () { return document.getElementById('gym').hidden; }, 2000);
      }).then(function () {
        document.querySelector('[data-action="anim"][data-v="no"]').click();
        document.querySelector('#switch [data-view="1"]').click();
        c.moOff = mos();
        document.querySelector('#switch [data-view="0"]').click();
        window.os27.dock('corpo');

        var tip = function (sel) {
          var el = document.querySelector(sel), b;
          el.scrollIntoView({ block: 'center' });
          b = el.getBoundingClientRect();
          return wait(120).then(function () {
            b = el.getBoundingClientRect();
            var o = { bubbles: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, pointerType: 'touch', detail: 1 };
            el.dispatchEvent(new PointerEvent('pointerdown', o));
            el.dispatchEvent(new MouseEvent('click', o));
            var t = document.querySelector('.mo-tip');
            return t && !t.hidden ? t.textContent : '';
          });
        };
        return tip('.rn-rows .rn-row').then(function (t) { c.tipRun = t; return tip('.tm-c.today'); }).then(function (t) {
          c.tipMonth = t;
          document.querySelector('.todo:not(.done) .tick').click();
          c.moOff += mos();
        });
      });
    }
    if (ok && /test=pasto/.test(location.search)) {
      var M = window.os27.state, send = function (t, meal) {
        var i = document.getElementById('meal-text'), s = document.getElementById('meal-id');
        i.focus(); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true }));
        if (meal) { s.value = meal; s.dispatchEvent(new Event('change', { bubbles: true })); }
        i.focus();
        i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      };
      var rowsText = function () { return Array.prototype.map.call(document.querySelectorAll('.ml-q'), function (x) { return x.textContent; }).join('|'); };
      var inb = function () { return fetch('/__inbox').then(function (r) { return r.json(); }); };
      return wait(1000).then(function () {
        window.os27.dock('cibo');

        var i = document.getElementById('meal-text');
        i.focus(); i.value = '100 g'; i.dispatchEvent(new Event('input', { bubbles: true }));
        return window.os27.refresh().then(function () { c.mlKeep = document.activeElement === i && i.isConnected && i.value === '100 g' && M.later === true; });
      }).then(function () { return fetch('/__offline?on=1'); }).then(function () {
        send('100 g di riso e  una mela', 'pranzo');
        return wait(400);
      }).then(function () {
        c.mlOffline = rowsText(); c.mlEmpty = document.getElementById('meal-text').value === '';
        return fetch('/__mac?on=0');
      }).then(function () { return fetch('/__offline?on=0'); }).then(function () { return window.os27.flush(); }).then(function () { return window.os27.refresh(); }).then(function () {
        c.mlSent = rowsText();
        return inb();
      }).then(function (l) {
        var it = l.map(function (x) { return x.item; }).filter(function (x) { return x.t === 'meal'; });
        c.mlItem = it.length === 1 && Object.keys(it[0]).sort().join() === 'at,date,meal,t,text' && it[0].text === '100 g di riso e una mela' && it[0].meal === 'pranzo' && /^\d{4}-\d\d-\d\d$/.test(it[0].date);
        return fetch('/__mac?on=1');
      }).then(function () { return window.os27.refresh(); }).then(function () {
        c.mlGone = rowsText() === '' && M.queue.length === 0;
        c.mlProp = (document.querySelector('.ml-prop') || {}).textContent || '';
        c.mlGo = /1 pasto da confermare/.test(document.getElementById('sec-food').textContent);

        var rowsP = document.querySelectorAll('#sec-prop .row');
        c.mlDock = ['cibo', 'oggi'].map(function (v) { return document.querySelector('#voci [data-dock="' + v + '"]').getAttribute('aria-label'); }).concat(Array.prototype.filter.call(rowsP, seen).length + ' su ' + rowsP.length).join('|');
        document.querySelector('.ml-prop [data-yes="1"]').click();
        c.mlHidden = !document.querySelector('.ml-prop');
        return until(function () { return M.queue.every(function (x) { return x.status !== 'pending'; }); }, 3000);
      }).then(inb).then(function (l) {
        c.mlYes = l.some(function (x) { return x.item.t === 'decide' && /^pasto:/.test(x.item.key) && x.item.yes === true; });
        send('boh', 'cena');
        return until(function () { return M.queue.every(function (x) { return x.status !== 'pending'; }); }, 3000);
      }).then(function () { return window.os27.refresh(); }).then(function () {
        c.mlOpen = document.querySelectorAll('.ml-prop button').length === 1 && !document.querySelector('.ml-prop [data-yes="1"]') && /Si completa dal Mac/.test(document.querySelector('.ml-prop').textContent);
        c.overflowX = document.documentElement.scrollWidth > innerWidth;
        document.getElementById('sec-prop').scrollIntoView({ block: 'center' });
      });
    }
    if (ok && /test=vedere/.test(location.search)) {
      var V = window.os27.state;
      c.obAsk = /Rispondi in Proposte/.test(c.obText);
      document.querySelector('#v-vedere [data-action="person"][data-name="Nora"]').click();
      document.querySelector('#sec-prop [data-action="decide"][data-yes="0"]').click();
      return until(function () { return V.queue.length === 2 && V.queue.every(function (x) { return x.status !== 'pending'; }); }, 3000)
        .then(function () { return fetch('/__inbox').then(function (r) { return r.json(); }); }).then(function (inbox) {
          var its = inbox.map(function (x) { return x.item; });
          c.vedDelivered = its.some(function (x) { return x && x.t === 'person' && x.name === 'Nora'; });
          c.faseDelivered = its.some(function (x) { return x && x.t === 'decide' && /^fase:/.test(x.key) && x.yes === false; });
          c.vedAfter = document.querySelector('#v-vedere .v-verdict').textContent.trim();
          c.vedGone = !/Nora/.test(document.getElementById('v-vedere').textContent);
          c.obAskAfter = /Rispondi in Proposte/.test(document.getElementById('v-obiettivi').textContent);
        });
    }
    if (ok && /test=move/.test(location.search)) {
      var Q = window.os27.state, d0 = new Date();
      var today = d0.getFullYear() + '-' + ('0' + (d0.getMonth() + 1)).slice(-2) + '-' + ('0' + d0.getDate()).slice(-2);
      c.mvToday = document.querySelectorAll('#sec-todo [data-action="move"][data-to="today"]').length;
      c.mvTomorrow = document.querySelectorAll('#sec-todo [data-action="move"][data-to="tomorrow"]').length;
      var mb = document.querySelector('#sec-todo [data-action="move"][data-to="today"]');
      c.mvId = mb ? mb.getAttribute('data-id') : null;
      if (!mb) return null;
      mb.click();
      return until(function () { return Q.queue.length > 0 && Q.queue.every(function (x) { return x.status !== 'pending'; }); }, 3000)
        .then(function () { return fetch('/__inbox').then(function (r) { return r.json(); }); }).then(function (inbox) {
          var it = inbox.map(function (x) { return x.item; }).filter(function (x) { return x && x.t === 'move'; })[0];
          c.mvDelivered = !!(it && it.id === c.mvId && it.date === today && typeof it.at === 'number');
          var tk = document.querySelector('.tick[data-id="' + c.mvId + '"]'), row = tk && tk.closest('.row');
          c.mvRow = !!row && /→ oggi/.test(row.textContent) && !row.querySelector('.late') && !row.querySelector('[data-action="move"]');
        });
    }
    if (!ok || !/test=queue/.test(location.search)) return null;
    var btn = document.querySelector('.todo:not(.done) .tick');
    var id = btn && btn.getAttribute('data-id');
    return fetch('/__offline?on=1').then(function () {
      btn.click();
      return until(function () { return window.os27.state.queue.length > 0 && !window.os27.state.flushing; }, 2000);
    }).then(function () { return wait(400); }).then(function () {
      var row = document.querySelector('.tick[data-id="' + id + '"]');
      row = row && row.closest('.row');
      c.tickDoneOffline = !!(row && row.classList.contains('done'));
      c.pendingMark = !!(row && row.querySelector('.pend'));
      c.statusPending = /in attesa/.test(document.getElementById('status').textContent);
      return new Promise(function (res) {
        var r = indexedDB.open('os27');
        r.onsuccess = function () {
          var g = r.result.transaction('queue').objectStore('queue').getAll();
          g.onsuccess = function () {
            c.idbPending = g.result.filter(function (x) { return x.status === 'pending' && x.item.t === 'tick' && x.item.id === id; }).length;
            res();
          };
        };
      });
    }).then(function () { return fetch('/__offline?on=0'); })
      .then(function () { return window.os27.flush(); })
      .then(function () { return fetch('/__inbox').then(function (r) { return r.json(); }); })
      .then(function (inbox) {
        c.delivered = inbox.some(function (x) { return x.item && x.item.t === 'tick' && x.item.id === id && x.item.done === true && typeof x.item.at === 'number'; });
        c.pendingAfter = window.os27.state.queue.filter(function (x) { return x.status === 'pending'; }).length;

        return fetch('/__slow?ms=300');
      }).then(function () {
        var ids2 = [];
        function tickNext() {
          var b2 = document.querySelector('.todo:not(.done) .tick');
          ids2.push(b2.getAttribute('data-id'));
          b2.click();
        }
        tickNext();

        return wait(120).then(tickNext).then(function () { return wait(50); }).then(function () {
          return until(function () { return window.os27.state.queue.every(function (x) { return x.status !== 'pending'; }); }, 4000)
          .then(function () { return fetch('/__inbox').then(function (r) { return r.json(); }); })
          .then(function (inbox2) {
            c.burstDelivered = ids2.every(function (i2) {
              return inbox2.some(function (x) { return x.item && x.item.t === 'tick' && x.item.id === i2; });
            });
            return fetch('/__slow?ms=0');
          });
        });
      }).then(function () {
        return fetch('/__late?on=1').then(function () { return window.os27.refresh(); });
      }).then(function () {
        c.sentKept = window.os27.state.queue.some(function (x) { return x.status === 'sent' && x.item.id === id; });
        var row2 = document.querySelector('.tick[data-id="' + id + '"]');
        c.sentStillDone = !!(row2 && row2.closest('.row').classList.contains('done'));
        return fetch('/__late?on=0');
      }).then(function () {
        var todoSec = document.getElementById('sec-todo');
        window.os27.moveNeedle();
        c.needleOnlyRedraw = !!todoSec && document.getElementById('sec-todo') === todoSec && !!document.querySelector('.line .needle');

        var today = document.getElementById('date').textContent;
        document.querySelector('#switch [data-view="1"]').click();
        c.tomorrow = !document.querySelector('.line .needle') && document.querySelectorAll('.line .seg').length > 0 &&
          document.getElementById('date').textContent !== today;

        c.tomorrowSections = Array.prototype.map.call(document.querySelectorAll('section.sec'), function (s) { return s.id; });
        document.querySelector('#switch [data-view="0"]').click();
      });
  }).catch(function (e) { out.checks.exception = String(e && e.message || e); }).then(done);
})();
