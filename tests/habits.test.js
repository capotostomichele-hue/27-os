'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AB, START, at, newState, set } = require('./setup');

test('dates: weeks start on monday and follow the ISO number', () => {
  assert.equal(AB.isoWeek('2027-01-04').key, '2027-W01');
  assert.equal(AB.isoWeek('2027-01-03').key, '2026-W53');
  assert.equal(AB.addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(AB.diffDays('2027-01-04', '2027-02-04'), 31);
  assert.equal(AB.weekday('2027-01-04'), 1);
});

test('nothing is required before the start date', () => {
  const s = newState(), h = AB.findHabit(s, 'studio');
  assert.equal(AB.startDateOf(s), START);
  assert.equal(AB.status(s, h, '2027-01-03', '2027-01-06'), 'notRequired');
  assert.equal(AB.status(s, h, '2027-01-04', '2027-01-06'), 'missed');
});

test('a habit is done, missed, skipped, not required or still open', () => {
  const s = newState(), study = AB.findHabit(s, 'studio'), gym = AB.findHabit(s, 'palestra'), today = '2027-01-08';
  set(s, '2027-01-05', 'studio', 3); set(s, '2027-01-06', 'studio', 1);
  AB.setSkip(s, '2027-01-07', 'studio', 'influenza');
  assert.equal(AB.status(s, study, '2027-01-05', today), 'done');
  assert.equal(AB.status(s, study, '2027-01-06', today), 'missed');
  assert.equal(AB.status(s, study, '2027-01-07', today), 'skipped');
  assert.equal(AB.status(s, study, today, today), 'pending');
  assert.equal(AB.status(s, gym, '2027-01-05', today), 'notRequired');  // monday, wednesday and friday only
});

test('a holiday breaks nothing', () => {
  const s = newState(), h = AB.findHabit(s, 'lettura');
  ['2027-01-04', '2027-01-05', '2027-01-08'].forEach(d => set(s, d, 'lettura', true));
  AB.addVacation(s, { from: '2027-01-06', to: '2027-01-07', name: 'Montagna' });
  assert.equal(AB.status(s, h, '2027-01-06', '2027-01-08'), 'vacation');
  assert.equal(AB.habitStreak(s, h, '2027-01-08'), 3);
});

test('streaks count back from today and stop at a missed day', () => {
  const s = newState(), h = AB.findHabit(s, 'lettura');
  ['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-08', '2027-01-09'].forEach(d => set(s, d, 'lettura', true));
  assert.equal(AB.habitStreak(s, h, '2027-01-09'), 3);
  assert.equal(AB.bestStreak(s, h, '2027-01-09'), 3);
  assert.equal(AB.habitStreak(s, h, '2027-01-06'), 2);  // the 6th is still open
});

test('never miss twice: the second day in a row is flagged', () => {
  const s = newState();
  set(s, '2027-01-04', 'lettura', true);
  assert.ok(!AB.neverMissTwice(s, '2027-01-05', '2027-01-05').some(h => (h.id || h.habit && h.habit.id || h) === 'lettura'));
  assert.ok(AB.neverMissTwice(s, '2027-01-06', '2027-01-06').some(h => (h.id || h.habit && h.habit.id || h) === 'lettura'));
});

test('the study timer writes quarter hours', () => {
  const s = newState(), t0 = at('2027-01-05', '09:00');
  AB.timerStart(s, t0, 'studio', 'Chimica');
  AB.timerPause(s, t0 + 40 * 6e4); AB.timerResume(s, t0 + 60 * 6e4);
  assert.equal(AB.timerElapsedMs(s, t0 + 90 * 6e4), 70 * 6e4);
  AB.timerStop(s, t0 + 110 * 6e4);  // 90 minutes of study
  assert.equal(AB.value(s, '2027-01-05', 'studio'), 1.5);
  assert.equal(s.studyLog['2027-01-05'].Chimica, 90);
});

test('a state survives a save, and a broken one does not stop the app', () => {
  const s = set(newState(), '2027-01-05', 'studio', 2);
  const back = AB.normState(JSON.parse(JSON.stringify(s)), '2027-01-06');
  assert.equal(AB.value(back, '2027-01-05', 'studio'), 2);
  assert.equal(AB.normState(back, '2027-01-06').habits.length, s.habits.length);
  const odd = AB.normState({ habits: 'no', entries: [], settings: { vault: 3 } }, '2027-01-06');
  assert.ok(odd.habits.length > 5);
  assert.equal(odd.settings.vault.on, true);
});

test('the sentence written in Oggi becomes a memo, a birthday or a person', () => {
  const s = newState(), today = '2027-01-20';
  const memo = AB.parseQuickEntry('pagare la bolletta entro 25/1', today, 'Torino');
  assert.equal(memo.date, '2027-01-25');
  AB.addMemo(s, { text: 'Olga', date: '2027-01-22', kind: 'compleanno' });
  assert.equal(AB.memosOn(s, '2028-01-22').length, 1);  // a birthday comes back every year
  const p = AB.addContact(s, { name: 'Elio Ferri', every: 14 }, today);
  assert.equal(p.every, 14);
  AB.touchPerson(s, 'Elio Ferri', today);
  assert.equal(AB.findPerson(s, 'elio').last, today);
});
