// Questions, things to remember and patterns: everything here works on the Mac, without any model.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AB, web, at, newState, set, event, agenda } = require('./setup');
const ASK = web('ask'), PAT = web('patterns');

const T = '2027-01-20';
function data() {
  const s = newState();
  for (let d = '2027-01-04'; d <= T; d = AB.addDays(d, 1)) { set(s, d, 'studio', 2); set(s, d, 'peso', 70); }
  AB.studyLogAdd(s, '2027-01-18', 'Chimica', 120); AB.studyLogAdd(s, '2027-01-19', 'Chimica', 60);
  return ASK.pack({ AB, GYM: web('gym'), state: s, today: T, agenda: agenda([event('e1', 'Esame Chimica', '2027-02-01T09:00', '2027-02-01T11:00', 'esame')]), gym: web('gym').emptyStore(), runs: null });
}
const say = (P, q) => { const c = ASK.card(ASK.ask(P, q)); return JSON.stringify(c); };

test('a question about your data gets a number', () => {
  const P = data();
  assert.ok(ASK.isQuestion('Quante ore ho studiato questa settimana?', P));
  assert.match(say(P, 'Quante ore ho studiato questa settimana?'), /6/);
  assert.match(say(P, 'Quante ore di Chimica questa settimana?'), /3/);
  assert.match(say(P, 'Quando ho l\'esame di Chimica?'), /1° febbraio|1 feb|lun/i);
});

test('advice and unknown things are not answered with invented numbers', () => {
  const P = data();
  assert.equal(ASK.ask(P, 'Quanto ho speso ieri?').ok, false);
  assert.equal(ASK.ask(P, 'Come posso studiare meglio?').ok, false);
});

test('patterns need enough days before they say anything', () => {
  const r = PAT.run(data(), { today: T }), v = PAT.view(r, { today: T, decided: {} });
  assert.equal(((v && (v.cards || v.found || v.list)) || []).length, 0);
});

test('a thing to remember is understood, kept and forgotten', () => {
  const s = newState(), B = AB.BRAIN, now = at(T, '10:00');
  assert.ok(B.isRemember('ricorda che dopo le 22 non studio'));
  const r = B.remember(s, { agenda: null }, 'ricorda che dopo le 22 non studio', now);
  assert.ok(r);
  assert.match(JSON.stringify(s), /22/);
  B.forget(s);
  assert.doesNotMatch(JSON.stringify(s.brain || {}), /non studio/);
});

test('amounts of money are hidden in notices', () => {
  assert.equal(AB.hasMoney('Pagare 120 euro'), true);
  assert.doesNotMatch(AB.maskMoney('Pagare 120 euro'), /120/);
});
