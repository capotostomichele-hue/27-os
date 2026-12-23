// The notes in examples/vault are read with the same code that reads a real vault.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, AB, newState, set } = require('./setup');

const T = '2027-01-20', note = f => fs.readFileSync(path.join(ROOT, 'examples', 'vault', f), 'utf8');

test('Scadenze: open deadlines only, in order of date', () => {
  const d = AB.parseDeadlineNote(note('Scadenze.md'), T);
  assert.deepEqual(d.map(x => [x.date, x.time, x.to || null]), [['2027-01-25', null, null], ['2027-01-29', '14:30', null], ['2027-02-04', null, '2027-02-07']]);
  assert.equal(d[0].text, 'rinnovare la tessera della biblioteca');
});

test('Scadenze: closing a deadline ticks its own line and nothing else', () => {
  const md = note('Scadenze.md'), out = AB.tickDeadlineNote(md, AB.parseDeadlineNote(md, T)[0], T);
  assert.equal(out, md.replace('- [ ] **25/1/2027**', '- [x] **25/1/2027**'));
});

test('Università: dates from the table, hours from the plan', () => {
  const rows = AB.parseUniHub(note('Università.md'), T);
  assert.deepEqual(rows.map(r => [r.name, r.date, r.time, r.kind]), [['Chimica', '2027-02-01', '09:00', 'scritto'], ['Fisica generale', '2027-01-29', '14:30', 'orale'], ['Geologia', null, null, '']]);
  const plan = AB.parseStudyPlan(note('Università.md'), T);
  assert.deepEqual(AB.planHours(plan, '2027-01-18', '2027-01-21'), { Chimica: 6, Fisica: 6 });
});

test('the project tab: state, things to do, links, log, next date', () => {
  const v = AB.projView({ projHubMd: note('Progetto.md'), tripMd: note('Viaggio.md'), deadlinesMd: note('Scadenze.md') }, T);
  assert.equal(v.stato.length, 2);
  assert.deepEqual(v.todos.map(t => t.src), ['trip', 'trip', 'hub', 'hub']);
  assert.deepEqual(v.links.map(l => l.host), ['example.com', 'example.org']);
  assert.deepEqual(v.log.map(l => l.date), ['2027-01-19', '2027-01-14', '2027-01-07']);
  assert.deepEqual([v.trip.date, v.trip.to, v.trip.days], ['2027-02-04', '2027-02-07', 15]);
  assert.deepEqual(v.deadlines.map(x => x.text), ['festival dei podcast a Lisbona']);
  assert.equal(v.next.date, '2027-01-24');
});

test('a tick in the project tab changes one line of the note', () => {
  const md = note('Viaggio.md'), v = AB.projView({ tripMd: md }, T), out = AB.tickVaultTodo(md, v.todos[0]);
  assert.equal(out, md.replace("- [ ] Prenotare l'ostello", "- [x] Prenotare l'ostello"));
});

test('the mail briefing', () => {
  const b = AB.parseBriefing(note('Briefing/' + T + ' posta.md'));
  assert.deepEqual([b.daFare.length, b.scadenze.length, b.universita.length], [1, 1, 1]);
});

test('the daily note: the app writes only between its two marks', () => {
  const s = set(set(newState(), T, 'studio', 2.5), T, 'umore', 3), was = note('Diario/Giornaliere/' + T + '.md');
  const out = AB.dailyNote(was, s, T).text;
  const outside = md => md.slice(md.indexOf('# mercoledì'), md.indexOf(AB.START)) + md.slice(md.indexOf(AB.END));
  assert.equal(outside(out), outside(was));
  assert.match(out, /Studio: 2,5 h/);
  assert.match(out, /^studio_ore: 3$/m);  // a value that you wrote is yours
  assert.match(AB.dailyNote(was.replace('studio_ore: 3', 'studio_ore:'), s, T).text, /^studio_ore: 2\.5$/m);
});

test('titles written by others are plain text in the notes', () => {
  const bad = '<%* tp.x() %> ![x](https://example.com/p.png) `$= 1` [[Nota]] <iframe> %%';
  const live = /<%|%>|%%|(?<!\\)[<>`[\]]/;
  const ev = AB.agendaEvents({ events: [{ id: 'a', title: bad, location: bad, start: '2027-01-20T10:00:00', end: '2027-01-20T11:00:00', kind: 'appuntamento' }] });
  const line = AB.agendaVaultLines(ev, '2027-01-20')[0];
  assert.match(line, /^- 10:00/);
  assert.doesNotMatch(line, live);
});
