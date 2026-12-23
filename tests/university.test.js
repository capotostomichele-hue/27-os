'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AB, at, newState, event, agenda } = require('./setup');

const T = '2027-01-20';
const ex = (id, cfu, status, grade, lode) => ({ id, name: id, cfu, date: '2027-02-10', status, grade: grade == null ? null : grade, lode: !!lode });
const uni = exams => AB.normUni(Object.assign(AB.defaultUni(), { exams }));

test('the average weighs the credits, and a 30 with honours counts 30 or 31', () => {
  const u = uni([ex('Algebra', 9, 'registered', 24), ex('Geografia', 6, 'registered', 30, true), ex('Chimica', 6, 'todo')]);
  assert.deepEqual([AB.uniAverage(u).avg, AB.uniAverage(u).cfu], [26.4, 15]);
  assert.equal(AB.uniAverage(u, { lode: 31 }).avg, 26.8);
});

test('only registered grades enter the average, the others on request', () => {
  const u = uni([ex('Algebra', 9, 'registered', 24), ex('Biologia', 6, 'done', 30)]);
  assert.equal(AB.uniAverage(u).avg, 24);
  assert.equal(AB.uniAverage(u, { with: 'given' }).avg, 26.4);
});

test('the grade needed for a score is the one that gives that score', () => {
  const u = uni([ex('Algebra', 9, 'registered', 26), ex('Geografia', 9, 'registered', 28), ex('Chimica', 6, 'todo'), ex('Fisica', 6, 'todo')]);
  const goal = AB.uniScore(u, { with: 'projected', assume: 27 }).score, n = AB.uniNeeded(u, goal);
  assert.equal(n.exams, 2);
  assert.ok(Math.abs(n.need - 27) < 0.05);
  assert.equal(n.possible, true);
  assert.equal(AB.uniNeeded(u, goal + 20).possible, false);
});

test('a grade is read as people write it', () => {
  const g = s => { const r = AB.uniParseGrade(s); return r ? [r.grade, r.lode] : null; };
  assert.deepEqual([g('28'), g('30L'), g('30 e lode')], [[28, false], [30, true], [30, true]]);
  assert.ok(!g('17'));
});

test('an exam is added, changed and removed', () => {
  const s = newState();
  assert.ok(AB.uniAddExam(s, { name: 'Chimica', cfu: 9, date: '2027-02-01' }));
  const id = s.uni.exams[0].id;
  AB.uniSetExam(s, id, { status: 'registered', grade: { grade: 27, lode: false } });
  assert.equal(AB.uniAverage(s.uni).avg, 27);
  assert.equal(AB.uniSetExam(s, id, { grade: { grade: 40 } }), null);  // refused, nothing changes
  assert.equal(AB.uniAverage(s.uni).avg, 27);
  assert.equal(AB.uniRemoveExam(s, id), true);
  assert.equal(s.uni.exams.length, 0);
});

test('exams come from the calendar, study hours from its blocks', () => {
  const events = AB.agendaEvents(agenda([
    event('e1', 'Esame Chimica, scritto', '2027-02-01T09:00', '2027-02-01T11:00', 'esame'),
    event('s1', 'Studio: Chimica', T + 'T14:00', T + 'T16:00', 'studio'),
    event('s2', 'Chimica: capitolo 4', T + 'T17:00', T + 'T18:30', 'studio')
  ]));
  assert.deepEqual(AB.examsAll(events, []).map(x => [x.date, x.time]), [['2027-02-01', '09:00']]);
  assert.deepEqual(AB.blockHours(events, T, T), { Chimica: 3.5 });
  assert.equal(AB.nowBlock(events, at(T, '15:00')).cur.subject, 'Chimica');
  assert.equal(AB.nowBlock(events, at(T, '15:00')).next.subject, 'Chimica');
});

test('the subject of a block, whatever way its title is written', () => {
  for (const t of ['Studio: Chimica', 'Studio Chimica', 'Studio di Chimica', '📚 Studiare Chimica', 'Chimica: capitolo 4', 'Chimica — esercizi'])
    assert.equal(AB.blockSubject(t), 'Chimica', t);
  assert.equal(AB.blockDetail('Chimica: capitolo 4'), 'capitolo 4');
  assert.equal(AB.blockSubject('Studio medico Rossi'), 'Studio medico Rossi');
  assert.deepEqual(['Ripasso: Chimica', 'Lezione di Chimica', 'Studio per lo scritto'].map(t => AB.subjectOf(t, [])), ['Chimica', 'Chimica', 'Studio']);
});

test('the gap between the hours planned this week and the hours done', () => {
  const s = newState(), events = AB.agendaEvents(agenda([event('s1', 'Studio: Chimica', '2027-01-18T14:00', '2027-01-18T17:00', 'studio')]));
  AB.studyLogAdd(s, '2027-01-18', 'Chimica', 60); AB.studyLogAdd(s, '2027-01-19', 'Chimica', 30);
  const g = AB.studyGap(s, null, T, { events });
  assert.deepEqual([g.planned, g.done, g.gap], [3, 1.5, -1.5]);
  assert.deepEqual(g.subjects.map(x => x.name), ['Chimica']);
});
