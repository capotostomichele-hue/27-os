#!/usr/bin/env node
/*
 * Invented data for the demo, the screenshots and the headless check. Nobody in here is real.
 *
 *   node tools/demo-data.js <folder> [--now 2027-03-10T10:20] [--mode full|empty|holiday]
 *
 * <folder> is a COPY of web/: the script writes config.local.js there, adds demo.js (it fills the browser's localStorage)
 * and loads it from index.html before host.js. With --now the page believes it is that moment.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const WEB = path.join(__dirname, '..', 'web');
const ymdOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const shift = (day, n) => ymdOf(new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8) + n, 12));

// The person of the demo: a student in Turin with a podcast, three exams ahead and a half marathon in six weeks.
function demoConfig(today) {
  return {
    startDate: shift(today, -62),
    city: 'Torino',
    targets: { kcal: 2400, protein: 120 },
    races: [{ date: shift(today, 41), title: 'Mezza maratona', replaces: 'Legs' }],
    project: { name: 'Podcast', match: ['podcast'], contact: 'Giada' },
    vault: { project: 'Podcast.md', trip: 'Viaggio a Lisbona.md' }
  };
}

function build(now, mode) {
  const T = ymdOf(now), D = n => shift(T, n), nowMs = now.getTime();
  globalThis.OS27_LOCAL = demoConfig(T);
  const AB = require(path.join(WEB, 'logic.js'));
  const GYM = require(path.join(WEB, 'gym.js'));
  const FOOD = require(path.join(WEB, 'food.js'));
  const CFG = globalThis.OS27_LOCAL;
  const out = {}, put = (k, v) => { out['os27:' + k] = typeof v === 'string' ? v : JSON.stringify(v); };
  const dm = d => +d.slice(8) + '/' + +d.slice(5, 7), stamp = T + 'T' + String(now.getHours()).padStart(2, '0') + ':02:00';

  // ---- the state of the app
  const s = AB.defaultState(CFG.startDate);
  if (mode === 'empty') { put('state', s); return out; }
  if (mode === 'holiday') s.vacations = [{ id: 'v1', from: D(-1), to: D(2), name: 'Vacanza di prova' }];

  const NOTES = ['biblioteca fino alle sei, poi palestra', 'montata mezza puntata, esco presto domani', 'giornata lenta ma ho chiuso gli esercizi', 'corsa lungo il Po, testa libera', 'lezione, spesa, due capitoli'];
  const set = (d, id, v) => { if (AB.findHabit(s, id)) (s.entries[d] = s.entries[d] || {})[id] = v; };
  for (let d = CFG.startDate, i = 0; d < T; d = shift(d, 1), i++) {
    const w = AB.weekday(d), off = i % 13 === 5;
    set(d, 'peso', Math.round((72.4 + i * 0.012 + [0.3, -0.2, 0.1, -0.3, 0.2][i % 5]) * 10) / 10);
    if (w === 0) set(d, 'girovita', Math.round((82 - i * 0.02) * 2) / 2);
    if ([1, 3, 5].includes(w)) set(d, 'palestra', !off);
    set(d, 'studio', off ? 0.5 : 2.5 + (i % 4) * 0.5);
    set(d, 'umore', off ? 2 : 3 + (i % 3 ? 1 : 0));
    set(d, 'acqua', off ? 1 : 2 + (i % 2) * 0.5);
    ['integratori', 'schermi', 'lingua', 'lettura', 'mobilita'].forEach((id, k) => { if ((i + k) % 7) set(d, id, true); });
    set(d, 'sonno', off ? 64 : 78 + (i * 5) % 14);
    set(d, 'proteine', off ? 90 : 118 + (i * 7) % 20);
    set(d, 'kcal', off ? 1900 : 2320 + (i * 37) % 180);
    if (i % 9) AB.setDayNote(s, d, NOTES[i % NOTES.length]);
    if (i % 10 === 4) AB.addLifts(s, { pancaKg: 62.5 + Math.floor(i / 20) * 2.5, pancaReps: 8, rumenoKg: 80 + Math.floor(i / 20) * 5 }, d);
  }
  set(T, 'peso', 73.1);
  set(T, 'integratori', true);
  set(T, 'studio', 1.5);
  s.studyLog = { [T]: { Chimica: 90 }, [D(-1)]: { Chimica: 90, 'Fisica generale': 60 }, [D(-2)]: { Chimica: 90, 'Fisica generale': 90 }, [D(-5)]: { Chimica: 120, Geologia: 75 }, [D(-6)]: { Chimica: 90 } };
  s.brain = { upTo: D(-7) }; // the app adds up planned and timed hours of the last six days by itself
  AB.setDayNote(s, D(-1), 'giornata piena, ho studiato meglio la mattina');

  s.reviews = { [AB.isoWeek(D(-7)).key]: { answer: '', updated: D(-7), priorities: ['Chimica: capitoli 5 e 6', 'Montare la puntata 8', 'Tre corse'] } };
  AB.addMemo(s, { text: 'Pagare il bollettino della palestra', date: T, kind: 'incombenza' });
  AB.addMemo(s, { text: 'Chiamare il dentista', date: null, kind: 'incombenza' });
  AB.addMemo(s, { text: 'Riportare i libri in biblioteca', date: D(-1), kind: 'incombenza' });
  AB.addMemo(s, { text: 'Olga', date: D(2), kind: 'compleanno' });
  AB.addMemo(s, { text: 'Passaporto', date: D(40), kind: 'documento', lead: [30, 7, 1] });
  AB.addMemo(s, { text: 'Abbonamento del tram', date: D(5), kind: 'scadenza', lead: [30, 7, 1] });
  AB.addPlace(s, { from: D(12), to: D(15), place: 'Lisbona', note: '' });
  AB.addContact(s, { name: 'Elio Ferri', every: 14, why: '' }, D(-16));
  AB.addContact(s, { name: 'Zia Rosa', every: 30, why: '' }, D(-9));
  AB.addContact(s, { name: 'Prof.ssa Rinaldi', why: 'progetto di tesi', next: D(3) }, T);

  s.uni = AB.normUni({
    career: { exams: 12, cfu: 84, avg: 25.6, grades: [] },
    exams: [
      { id: 'e1', name: 'Chimica', cfu: 8, date: D(9), time: '09:00', kind: 'scritto', status: 'todo' },
      { id: 'e2', name: 'Fisica generale', cfu: 6, date: D(23), time: '14:30', kind: 'orale', status: 'todo' },
      { id: 'e3', name: 'Geologia', cfu: 6, date: D(37), kind: 'orale', status: 'todo' },
      { id: 'e4', name: 'Disegno tecnico', cfu: 8, date: D(-30), kind: 'orale', status: 'registered', grade: 28 },
      { id: 'e5', name: 'Geometria', cfu: 6, date: D(-7), kind: 'orale', status: 'done', grade: 30, lode: true }
    ],
    exchange: { year: String(now.getFullYear() + 1), cutoff: D(30), applyFrom: D(18), applyTo: D(32), note: '', k: 0, base: 0,
      destinations: [{ name: 'Siviglia', min: 24.5, rank: 1 }, { name: 'Praga', min: 25.5, rank: 2 }, { name: 'Dublino', min: 27, rank: 3 }] }
  });
  s.gameLog = { seeded: false, seen: { 'chapter:1': T } };
  put('state', s);

  // ---- the calendar (agenda/agenda_sync.py)
  let n = 0;
  const ev = (title, start, end, allDay, kind, location) => ({ id: 'demo' + (++n), cal: 'Demo', title, start, end, allDay: !!allDay, location: location || '', kind, how: 'regola', why: '' });
  const at = (d, a, b) => [d + 'T' + a, d + 'T' + b];
  const events = [
    ev('Chimica, esercizi', ...at(T, '09:00', '10:30'), false, 'studio'),
    ev('Fisica generale, ripasso', ...at(T, '14:00', '16:00'), false, 'studio'),
    ev('Registrazione podcast, puntata 9', ...at(T, '16:30', '17:30'), false, 'appuntamento', 'Studio di via Po'),
    ev('Palestra', ...at(T, '18:00', '19:00'), false, 'allenamento'),
    ev('Pranzo', ...at(T, '13:00', '13:45'), false, 'pasto'),
    ev('Lavatrice', ...at(T, '20:00', '20:30'), false, 'faccenda'),
    ev('Cinema con Elio', ...at(D(1), '21:00', '23:00'), false, 'evento'),
    ev('Dentista', ...at(D(1), '15:00', '15:45'), false, 'appuntamento'),
    ev('Esame Chimica', ...at(D(9), '09:00', '11:00'), false, 'esame'),
    ev('Compleanno Olga', D(2), D(2), true, 'compleanno'),
    ev('Riunione del coro', ...at(D(4), '19:00', '20:00'), false, 'appuntamento'),
    ev('Volo Torino → Lisbona', ...at(D(12), '07:15', '10:05'), false, 'viaggio'),
    ev('Festival dei podcast, Lisbona', D(12), D(15), true, 'evento', 'Lisbona'),
    ev('Scadenza iscrizione alla mezza maratona', D(6), D(6), true, 'scadenza')
  ];
  // the study plan of the last days and of the next week
  [-9, -8, -7, -6, -5, -2, -1, 1, 2, 5, 6, 7, 8].forEach((k, i) => {
    events.push(ev('Chimica, esercizi', ...at(D(k), '09:00', i % 2 ? '10:30' : '11:00'), false, 'studio'));
    if (i % 3) events.push(ev(i % 2 ? 'Fisica generale, ripasso' : 'Geologia, lettura', ...at(D(k), '14:30', '16:00'), false, 'studio'));
  });
  put('agenda-fake', { updated: stamp, ok: true, error: null, calendars: [{ name: 'Demo', ok: true, error: null, count: events.length }], events });
  put('calendar-fake', { ok: true, id: 'demo' });

  // ---- sleep and watch data (garmin/garmin_sync.py). A night is filed under the evening it began
  const nights = {}, days = {};
  for (let i = 0; i <= 27; i++) {
    nights[D(-i - 1)] = { score: i === 0 ? 83 : 74 + (i * 5) % 15, hours: 6.8 + (i % 4) * 0.3, bed: '23:' + String(5 + (i % 4) * 8).padStart(2, '0'), bed_date: D(-i - 1), wake: '07:00', wake_date: D(-i),
      deep_min: 70 + (i % 3) * 6, light_min: 230, rem_min: 85 + (i % 4) * 4, awake_min: 12, spo2_avg: 96, sleep_hr: 53 };
    days[D(-i)] = { resting_hr: 52 + (i % 3), steps: 7000 + (i % 5) * 900, body_battery_max: 82 - (i % 4) * 4, body_battery_min: 22 + (i % 3) * 4,
      stress_avg: 27 + (i % 6), im_mod: 10 + (i % 4) * 5, im_vig: i % 3 ? 0 : 15, im_goal: 150, bb_night: 52,
      hrv: 61 + ((i * 7) % 11) - 5, hrv_week: 61, hrv_low: 54, hrv_high: 70, hrv_status: 'balanced' };
  }
  const activities = [
    { id: 'demo-a1', date: D(-1), start: D(-1) + ' 17:30', type: 'running', min: 35, km: 5.02, pace_s: 402, avg_hr: 152, max_hr: 171, te_aer: 3.1, te_ana: 0.4, te_label: 'TEMPO', load: 76, vo2max: 47, im_mod: 5, im_vig: 30, zones_s: [60, 180, 960, 900, 0] },
    { id: 'demo-a2', date: D(-2), start: D(-2) + ' 18:35', type: 'strength_training', min: 58, avg_hr: 116, max_hr: 148, te_aer: 1.2, te_ana: 1.8, te_label: 'ANAEROBIC_CAPACITY', load: 38, im_mod: 18, im_vig: 8, sets: 16, reps: 150, volume_kg: 5400 },
    { id: 'demo-a3', date: D(-3), start: D(-3) + ' 17:30', type: 'running', min: 40, km: 6, pace_s: 400, avg_hr: 141, max_hr: 153, te_aer: 2.6, te_ana: 0, te_label: 'AEROBIC_BASE', load: 52, vo2max: 47, im_mod: 30, im_vig: 0, zones_s: [300, 1500, 600, 0, 0] }
  ];
  put('garmin-fake', { schema: 2, source: 'personal-api', updated: stamp, checked: stamp, ok: true, error: null, warn: null, key_expires: D(90), nights, days, activities,
    long: { vo2max: [[-300, 44.8], [-200, 45.5], [-120, 46.1], [-60, 46.6], [-5, 47.2]].map(([k, v]) => ({ date: D(k), value: v })),
      fitness: { date: D(-1), age: 20, chrono: 22, prev: 20.5, comp: { vig_min: { value: 34, target: 75 }, vig_days: { value: 1.5, target: 3 }, rhr: { value: 52 } } } } });

  // ---- gym sessions, written by the phone
  let st = GYM.emptyStore();
  const first = GYM.START_PLANS || {};
  const lift = (e, kg, reps, extra) => Object.assign({ e, s: reps.map(r => [kg, r, 0]) }, extra);
  const plans = [
    ['push', w => [lift('c001', 60 + 2.5 * Math.floor(w / 3), [8, 8, 7]), lift('c008', 22 + 2 * Math.floor(w / 4), [10, 10, 9], { g: 1 }), lift('c050', 10, [15, 14, 14], { g: 1 })]],
    ['pull', w => [lift('c085', 0, [9, 8, 7 + (w > 5 ? 1 : 0)]), lift('c097', 55 + 2.5 * Math.floor(w / 3), [10, 10, 9])]],
    ['legs', w => [lift('c235', 80 + 5 * Math.floor(w / 3), [8, 8, 8]), lift('c277', 70 + 5 * Math.floor(w / 4), [10, 10, 9])]]
  ];
  for (let w = 0; w < 9; w++) plans.forEach(([plan, ex], i) => {
    const day = shift(T, -7 * (8 - w) - 2 * (2 - i) - 2), t = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8), 18, 35).getTime();
    st = GYM.applySession(st, { id: GYM.newId(t), rev: 1, day, start: t, end: t + 58 * 60000, plan, ex: ex(w) }).store;
  });
  put('gym', st);

  // ---- runs (strava-worker/): the list of the days and the detail of two runs
  const run = (id, d, km, min, paces, hrs, tail) => {
    const splits = paces.map((sec, i) => ({ km: 1, s: sec, hr: hrs[i], elev: i % 3 - 1 })).concat(tail ? [tail] : []);
    put('strava-run-fake-' + id, { id: String(id), date: d, start: d + 'T17:30:00Z', type: 'Run', km, moving_s: splits.reduce((a, x) => a + x.s, 0), elapsed_s: 2300, avg_hr: 150, max_hr: 171, elev_m: 22, splits });
    return { id, name: 'Corsa al Valentino', type: 'Run', start: d + 'T17:30:00Z', moving_time_min: min, distance_km: km };
  };
  put('strava', { version: 1, fetchedAt: nowMs, ok: true, error: null, days: {
    [D(-1)]: { activities: [run(101, D(-1), 5.22, 36, [406, 410, 405, 408, 402], [142, 148, 153, 158, 162], { km: 0.22, s: 90, hr: 164, elev: 0 })] },
    [D(-3)]: { activities: [run(102, D(-3), 6, 41, [430, 420, 414, 408, 402, 396], [138, 139, 140, 139, 141, 140])] } } });

  // ---- the food diary: three weeks of meals, plus one that came from the phone and still misses a weight
  const store = FOOD.emptyStore(), base = FOOD.prepareBase(JSON.parse(fs.readFileSync(path.join(WEB, 'foods.json'), 'utf8')));
  const eat = (d, meal, name, grams, time) => {
    const food = FOOD.search(base, store, name, 1)[0];
    if (!food) throw new Error('demo food not found: ' + name);
    FOOD.addEntry(store, { food, grams, date: d, meal, time }, nowMs - 1e6 + (++n) * 10);
  };
  const MENU = {
    colazione: [[['Yogurt greco', 170], ['Avena', 60], ['Banana', 120]], [['Pane integrale', 80], ['Uova', 110], ['Mela', 180]]],
    pranzo: [[['Pasta secca', 110], ['Pomodor', 150], ['Olio', 10], ['Tonno', 80]], [['Riso', 100], ['Petto di pollo', 160], ['Zucchine', 200], ['Olio', 10]]],
    spuntini: [[['Mandorle', 30], ['Mela', 180]], [['Banana', 120], ['Yogurt greco', 150]]],
    cena: [[['Salmone', 160], ['Patate', 300], ['Spinaci', 150], ['Olio', 10]], [['Lenticchie', 90], ['Pane integrale', 100], ['Mozzarella', 100], ['Insalata', 80]]]
  };
  const HOUR = { colazione: 7, pranzo: 13, spuntini: 11, cena: 20 };
  for (let i = 20; i >= 0; i--) Object.keys(MENU).forEach(meal => {
    if (i === 0 && HOUR[meal] >= now.getHours()) return;
    MENU[meal][i % 2].forEach(([name, g]) => eat(D(-i), meal, name, g, String(HOUR[meal]).padStart(2, '0') + ':10'));
  });
  store.pending = [{ id: 'mdemo-1', date: T, meal: 'pranzo', text: 'una mela e una focaccia della nonna', at: nowMs,
    rows: [{ raw: 'una focaccia della nonna', name: 'focaccia della nonna', foodId: null, qty: 1, unit: null, grams: null, from: null, est: false }] }];
  put('food', store);

  // ---- screen time (schermo/schermo_sync.py)
  const screen = {};
  for (let i = 0; i < 8; i++) {
    const ig = i === 1 ? 5400 : 1500 + i * 60, yt = 1200, work = 5400;
    screen[D(-i)] = { iphone: { total: ig + 900, complete: i > 0, apps: { 'com.burbn.instagram': ig, 'net.whatsapp.WhatsApp': 900 } },
      mac: { total: work + yt, complete: i > 0, apps: { 'com.microsoft.Word': work, 'sito:YouTube': yt } }, insieme: { total: ig + work + yt, complete: i > 0 } };
  }
  const device = { ok: true, error: null, last: stamp };
  put('schermo', { ok: true, devices: { mac: device, iphone: device }, days: screen });

  // ---- deadlines found in the mail (agenda/gmail_sync.py)
  const mail = (id, thread, d, from, addr, subject, due, time, kind, check) => ({ id, thread, at: d + 'T09:14', from, addr, subject, due, time, kind, check });
  put('mail', { ok: true, error: null, updated: stamp, me: 'nome.cognome@example.com', since: 1, model: 'ok', items: [
    mail('3f9c0a1b2c4d', '18f3a2b4c5d6e7f8', D(-2), 'Ufficio Tasse', 'tasse@ateneo.example', 'Avviso seconda rata', D(17), null, 'pagamento', false),
    mail('4a9c0a1b2c4d', '18f3a2b4c5d6e7f9', D(-1), 'Biblioteca di ateneo', 'biblioteca@ateneo.example', 'Tessera della biblioteca: rinnovo online', D(8), '17:00', 'documenti', false),
    mail('5b9c0a1b2c4d', '18f3a2b4c5d6e7fa', D(-1), 'Luce Demo', 'bollette@energia.example', 'La tua bolletta: 45,30 €', D(21), null, 'pagamento', true)] });

  // ---- the notes of the vault, in the format of examples/vault
  put('vault-fake', {
    'Scadenze.md': ['# Scadenze', '', '## Aperte', '- [ ] **' + dm(D(8)) + '**: rinnovare la tessera della biblioteca', '- [ ] **' + dm(D(11)) + '**: puntata 9 del podcast online',
      '- [ ] **' + dm(D(23)) + '**: esame di Fisica generale'].join('\n'),
    'Università.md': ['# Università', '', '## Semestre corrente', '', '| Corso | Esame | Stato |', '|---|---|---|',
      '| Chimica | ' + dm(D(9)) + ' ore 9:00, scritto | capitoli 1-4 fatti |', '| Fisica generale | ' + dm(D(23)) + ' ore 14:30, orale | da ripassare |'].join('\n'),
    'Podcast.md': ['---', 'tipo: hub', '---', '', '# Podcast', '', '## Stato attuale', '- Otto puntate online, la nona si registra questa settimana', '- 1.200 ascolti al mese', '',
      '## Prossime azioni', '- [ ] Scrivere la scaletta della puntata 10', '- [ ] Mandare la copertina nuova a Giada', '',
      '## Link utili', '- **Scaletta condivisa** (sola lettura): https://example.com/scaletta', '- **Statistiche**: https://example.org/statistiche', '',
      '## Log', '- ' + D(-1) + ': montata la puntata 8', '- ' + D(-6) + ': trovato l\'ospite della puntata 9', '- ' + D(-13) + ': nuova sigla'].join('\n'),
    'Viaggio a Lisbona.md': ['---', 'tipo: progetto', 'scadenza: ' + D(15), '---', '', '# Festival dei podcast', '', '## In una riga',
      '> Quattro giorni a Lisbona, **' + dm(D(12)) + '–' + dm(D(15)) + '/' + D(15).slice(0, 4) + '**, per il festival dei podcast.', '', '## Prossime azioni',
      '- [x] Volo prenotato', '- [ ] Prenotare l\'ostello', '- [ ] Preparare la presentazione'].join('\n')
  });
  return out;
}

function write(dir, opts) {
  const now = opts.now ? new Date(opts.now) : new Date();
  if (isNaN(now)) throw new Error('bad --now: ' + opts.now);
  const index = path.join(dir, 'index.html'), html = fs.readFileSync(index, 'utf8'), HOST = '<script src="host.js"></script>';
  if (path.resolve(dir) === path.resolve(WEB)) throw new Error('give a copy of web/, not web/ itself');
  if (!html.includes(HOST)) throw new Error('index.html does not load host.js');
  const data = build(now, opts.mode || 'full');
  const clock = opts.now ? '(function(){var R=Date,off=new R(' + JSON.stringify(opts.now) + ').getTime()-R.now();class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off)}static now(){return R.now()+off}}window.Date=D})();\n' : '';
  // the data go in once: what you change in the demo stays until the browser tab is closed on a fresh copy
  fs.writeFileSync(path.join(dir, 'demo.js'), clock + '(function(d,id){if(localStorage.getItem("os27:demo")===id)return;localStorage.clear();' +
    'Object.keys(d).forEach(function(k){localStorage.setItem(k,d[k])});localStorage.setItem("os27:demo",id)})(' + JSON.stringify(data) + ',' + JSON.stringify(String(now.getTime())) + ');\n');
  fs.writeFileSync(path.join(dir, 'config.local.js'), 'window.OS27_LOCAL = ' + JSON.stringify(demoConfig(ymdOf(now)), null, 2) + ';\n');
  fs.writeFileSync(index, html.replace(HOST, '<script src="demo.js"></script>\n' + HOST));
}

module.exports = { build, write, demoConfig };

if (require.main === module) {
  const a = process.argv.slice(2), val = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  if (!a[0] || a[0].startsWith('--')) { console.error('usage: node tools/demo-data.js <copy of web/> [--now YYYY-MM-DDTHH:MM] [--mode full|empty|holiday]'); process.exit(2); }
  write(a[0], { now: val('--now'), mode: val('--mode') });
}
