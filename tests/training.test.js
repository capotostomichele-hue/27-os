'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AB, web, at, newState, set } = require('./setup');
const G = web('gym'), R = web('run'), CAT = web('gym-catalog');

const PANCA = G.IDS.PANCA;
const session = (day, sets, rev) => ({ id: G.newId(at(day, '18:00')), rev: rev || 1, day, start: at(day, '18:00'), plan: 'push', ex: [{ e: PANCA, s: sets }] });  // a set: kg, reps, 1 for a warm-up

test('the catalogue: one id for each exercise, and the start plans use real ones', () => {
  assert.equal(new Set(CAT.map(x => x.id)).size, CAT.length);
  Object.values(G.START_PLANS).flat().forEach(id => assert.ok(CAT.some(x => x.id === id), id));
  assert.equal(G.search('panca piana')[0].name, 'Panca piana');
});

test('a saved session is not saved twice, and the newer version wins', () => {
  const a = G.applySession(G.emptyStore(), session('2027-01-18', [[60, 8, 0]]));
  assert.equal(a.status, 'changed');
  assert.equal(G.applySession(a.store, session('2027-01-18', [[60, 8, 0]])).status, 'duplicate');
  const b = G.applySession(a.store, session('2027-01-18', [[62.5, 8, 0]], 2));
  assert.equal(b.status, 'changed');
  assert.equal(G.applySession(b.store, session('2027-01-18', [[60, 8, 0]])).status, 'stale');
  assert.deepEqual(G.live(b.store.sessions).map(s => s.ex[0].s[0][0]), [62.5]);
});

test('a record is a set better than every one before', () => {
  const [a, b, c] = [session('2027-01-11', [[60, 8, 0]]), session('2027-01-18', [[65, 8, 0]]), session('2027-01-25', [[60, 5, 0]])].map(s => G.normSession(s));
  assert.equal(G.records(a, [a]).length, 0);  // the first time is a start, not a record
  assert.equal(G.records(b, [a, b]).length, 1);
  assert.equal(G.records(c, [a, b, c]).length, 0);
  assert.equal(Math.round(G.e1rm(60, 8)), 76);
});

test('weekly sets for each muscle: a secondary muscle counts half, warm-up sets do not count', () => {
  const week = G.muscleWeek([G.normSession(session('2027-01-18', [[40, 10, 1], [60, 8, 0], [60, 8, 0]]))], '2027-01-20');
  const of = m => week.rows.find(r => r.m === m).n;
  assert.deepEqual([week.total, of('petto'), of('tricipiti')], [2, 2, 1]);
});

test('the week: gym and run days, and a race takes the place of a session', () => {
  const s = newState();
  assert.deepEqual(['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-22'].map(d => AB.gymSession(s, d).label), ['Push', 'Riposo', 'Pull', 'Legs']);
  assert.equal(AB.runSession(s, '2027-01-19').week, 3);
  assert.equal(AB.runSession(s, '2027-01-20'), null);
  assert.equal(AB.nextTrainingEvent(s, '2027-01-20').date, '2027-02-21');
});

test('a finished gym session fills the habit by itself', () => {
  const s = newState(), day = '2027-01-18';
  AB.attachAuto(s, AB.buildAuto(null, null, s.settings, G.applySession(G.emptyStore(), session(day, [[60, 8, 0]])).store));
  assert.equal(AB.doneOn(s, AB.findHabit(s, 'palestra'), day), true);
  assert.equal(AB.doneOn(s, AB.findHabit(s, 'palestra'), '2027-01-20'), false);
});

test('run: the second half against the first', () => {
  const run = secs => R.halves(secs.map(s => ({ km: 1, s, hr: null, elev: 0 })));
  assert.equal(run([360, 360, 361, 360]).pace, 'tenuto');
  assert.equal(run([360, 360, 340, 340]).pace, 'crescita');
  assert.equal(run([340, 340, 360, 360]).pace, 'calato');
  assert.equal(run([360]), null);
  assert.equal(AB.paceText(30, 5), '6:00/km');
});

test('body weight: the same steady weight is right for one phase and low for another', () => {
  const s = newState(), code = kind => { s.goals = AB.normGoals({ fisico: { kind, from: '2027-01-04', to: '2027-04-04' } }); return AB.faseView(s, '2027-02-07').verdetto.code; };
  assert.equal(AB.normGoals({}).fisico.kind, 'mantenimento');
  for (let i = 0; i < 35; i++) set(s, AB.addDays('2027-01-04', i), 'peso', 70);
  assert.equal(code('mantenimento'), 'linea');
  assert.equal(code('massa'), 'sotto');
  assert.equal(code('definizione'), 'sopra');
});
