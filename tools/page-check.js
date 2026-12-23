/*
 * Runs INSIDE the page, loaded by tools/headless-check.sh on a copy of web/ with the demo data.
 * It opens every tab, uses the forms as a person would and leaves its report in <pre id="report">.
 */
(function () {
  'use strict';
  var out = [], errors = window.__ERRORS__, mode = window.__MODE__, full = mode === 'full';
  var TABS = ['oggi', 'agenda', 'schermo', 'universita', 'progetto', 'allenamento', 'nutrizione', 'andamento', 'personaggio', 'impostazioni'];
  function ok(cond, what) { if (!cond) out.push('FAIL ' + what); }
  function $(s) { return document.querySelector(s); }
  function all(s) { return [].slice.call(document.querySelectorAll(s)); }
  function settle() { if (window.MOTION) window.MOTION.cancel(); }
  function click(s) { var e = $(s); ok(!!e, 'no ' + s); if (e) { e.click(); settle(); } return !!e; }
  function fill(s, v) { var e = $(s); ok(!!e, 'no field ' + s); if (!e) return; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }
  function text(s) { var e = $(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function state() { return JSON.parse(localStorage.getItem('os27:state') || '{}'); }
  function day(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // every tab draws, stays inside the window and has no broken text
  function visit(tab) {
    click('.tab[data-tab="' + tab + '"]');
    var v = $('#view-' + tab), t = v ? v.textContent : '';
    ok(v && !v.hidden, tab + ' is hidden');
    ok(t.trim().length > 40, tab + ' is empty');
    var bad = /undefined|NaN|\[object|Invalid Date|null (?:kg|h|cm)/.exec(t);
    ok(!bad, tab + ' shows "' + (bad && bad[0]) + '"');
    ok(all('#side .tab[aria-current=page]').length === 1, tab + ': the side bar has not exactly one current tab');
    var toasts = $('#toasts'), was = toasts.style.display;
    toasts.style.display = 'none';
    ok(document.documentElement.scrollWidth <= innerWidth, tab + ' is wider than the window: ' + document.documentElement.scrollWidth + ' > ' + innerWidth);
    toasts.style.display = was;
    all('#view-' + tab + ' button').forEach(function (b) { ok((b.textContent.trim() || b.getAttribute('aria-label') || b.title || '').trim(), tab + ': a button without a name, ' + b.outerHTML.slice(0, 90)); });
  }

  function exams() {
    var before = (state().uni.exams || []).length;
    click('.tab[data-tab="universita"]');
    click('[data-act="uni-ex-new"]');
    click('[data-act="uni-ex-save"]');
    ok(/Scrivi il nome/.test(text('.uni-form .err')), 'an exam without a name is accepted');
    fill('[data-draft="ux.name"]', 'Esame di prova'); fill('[data-draft="ux.date"]', day(20)); fill('[data-draft="ux.cfu"]', '6');
    click('[data-act="uni-ex-save"]');
    return wait(700).then(function () {
      var e = state().uni.exams.filter(function (x) { return x.name === 'Esame di prova'; })[0];
      ok(e && e.cfu === 6 && e.date === day(20), 'the new exam is not saved');
      ok(state().uni.exams.length === before + 1, 'the new exam changed the others');
      if (!e) return null;
      click('[data-act="uni-ex-edit"][data-id="' + e.id + '"]'); click('[data-act="uni-ex-del"]'); click('[data-act="uni-ex-del-ok"]');
      return wait(700);
    }).then(function () { ok(state().uni.exams.length === before, 'the exam is not deleted'); });
  }

  function goals() {
    click('.tab[data-tab="oggi"]');
    click('[data-act="goals-edit"]');
    fill('[data-draft="g.kind"]', 'definizione'); fill('[data-draft="g.waist"]', '3');
    click('[data-act="goal-save"]');
    return wait(700).then(function () {
      var f = state().goals.fisico;
      ok(f.kind === 'definizione' && f.waist === -3, 'the goals are not saved');
      click('.tab[data-tab="andamento"]');
      ok(/Fase, definizione/.test(text('#fase')), 'the phase card does not follow the goal');
    });
  }

  // an export made elsewhere brings habits and days, never the folders this Mac runs programs from or writes notes to
  function imports() {
    var before = state().settings, s = state(), box = new DataTransfer(), Reader = window.FileReader;
    s.settings.garmin = { on: true, projectDir: '/tmp/altrove' }; s.settings.vault.root = '/tmp/note-di-altri'; s.dayNotes = s.dayNotes || {};
    s.habits[0].name = 'Abitudine importata';
    box.items.add(new File(['{}'], 'piano.json', { type: 'application/json' }));
    // Chrome's virtual clock does not wait for a file to be read
    window.FileReader = function () { this.readAsText = function () { this.result = JSON.stringify(s); this.onload(); }; };
    $('#importFile').files = box.files; $('#importFile').dispatchEvent(new Event('change', { bubbles: true }));
    window.FileReader = Reader;
    return wait(400).then(function () { click('[data-act="import-ok"]'); return wait(700); }).then(function () {
      var now = state();
      ok(now.habits[0].name === 'Abitudine importata', 'the import does not bring the habits');
      ok(now.settings.garmin.projectDir === before.garmin.projectDir && now.settings.garmin.on === before.garmin.on, 'the import changes the folder of the project');
      ok(now.settings.vault.root === before.vault.root, 'the import changes the folder of the notes');
    });
  }

  function habits() {
    click('.tab[data-tab="oggi"]');
    var r = window.app.capture('pagare la bolletta domani'), no = window.app.capture('   ');
    ok(r && r.ok === true && /bolletta/.test(r.said), 'window.app.capture does not take a note');
    ok(no && no.ok === false && no.error, 'window.app.capture accepts an empty note');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true })); settle();
    ok($('#focusView') && !$('#focusView').hidden, 'the f key does not open the Focus');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); settle();
    ok($('#focusView').hidden, 'esc does not close the Focus');
  }

  function meal() {
    click('.tab[data-tab="nutrizione"]');
    click('#view-nutrizione [data-act="f-add"]');
    ok(!!$('#sheet .sheet-card'), 'the food sheet does not open');
    fill('#fsP', '100 g di pane, una mela e 150 g di riso cotto');
    click('[data-act="f-pread"]');
    ok(all('#sheet .fp-row').length === 3, 'the sentence does not become three foods but ' + all('#sheet .fp-row').length);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); settle();
  }

  function demoCards() {
    click('.tab[data-tab="oggi"]');
    ['sto', 'oggi-fare', 'vedere', 'obiettivi', 'scade', 'studio', 'abitudini', 'allenamento', 'mangiare'].forEach(function (s) { ok(!!$('#view-oggi [data-sec="' + s + '"]'), 'Oggi has no ' + s); });
    click('.tab[data-tab="progetto"]');
    var open = all('#view-progetto [data-act="proj-tick"]').length;
    ok(open >= 4, 'the project shows ' + open + ' things to do');
    ok(all('#view-progetto a[href^="https://"]').length >= 2, 'the project has no links');
    click('#view-progetto [data-act="proj-tick"]');
    return wait(500).then(function () {
      ok(/- \[x\] (?:Prenotare|Preparare|Scrivere|Mandare)/.test(localStorage.getItem('os27:vault-fake')), 'a tick does not reach the note');
      click('.tab[data-tab="allenamento"]');
      ok(!!$('#view-allenamento [data-sec=palestra] .gy-row'), 'no gym card'); ok(!!$('#view-allenamento [data-sec=corsa] .rn-stats'), 'no run card');
    });
  }

  window.addEventListener('load', function () {
    wait(1500).then(function () {
      var o = $('#overlay .ov-btn');
      if (o && !$('#overlay').hidden) o.click();
      TABS.forEach(visit);
      habits();
      return exams();
    }).then(goals).then(imports).then(function () { return full ? demoCards() : null; }).then(function () { if (mode !== 'holiday') meal(); return wait(300); })
      .catch(function (e) { out.push('FAIL ' + (e && e.stack || e)); }).then(function () {
        var p = document.createElement('pre');
        p.id = 'report';
        p.textContent = out.concat(errors.map(function (e) { return 'ERROR ' + e; })).concat('DONE ' + TABS.length + ' tabs').join('\n');
        document.body.appendChild(p);
      });
  });
})();
