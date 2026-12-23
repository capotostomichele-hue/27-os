// What the Mac sends to the phone and what it accepts back.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AB, at, newState, set, event, agenda } = require('./setup');

const T = '2027-01-20', NOW = at(T, '12:00');
const item = (t, more, ms) => Object.assign({ t, at: ms || NOW }, more);

test('the day for the phone: habits yes, private habits never', () => {
  const s = newState();
  s.habits.push(AB.normHabit({ id: 'segreta', name: 'Abitudine riservata', type: 'check', private: true, card: true, days: [1, 2, 3, 4, 5, 6, 7] }));
  set(s, T, 'segreta', true);
  const out = JSON.stringify(AB.phoneBriefing(s, { agenda: agenda([event('e1', 'Lezione Fisica', T + 'T09:00', T + 'T11:00', 'studio')]) }, T, NOW, {}));
  assert.match(out, /Lezione Fisica|Fisica/);
  assert.doesNotMatch(out, /riservata|segreta/);
});

test('the day for the phone stays under the size limit', () => {
  const s = newState(), many = [];
  for (let i = 0; i < 400; i++) many.push(event('e' + i, 'Impegno numero ' + i + ' ' + 'x'.repeat(120), T + 'T09:00', T + 'T09:30', 'evento'));
  for (let i = 0; i < 400; i++) AB.addMemo(s, { text: 'Cosa da fare numero ' + i + ' ' + 'y'.repeat(120), date: T, kind: 'promemoria' });
  assert.ok(AB.utf8Len(JSON.stringify(AB.phoneBriefing(s, { agenda: agenda(many) }, T, NOW, {}))) <= AB.PHONE_MAX_BYTES);
});

test('study time from the phone is added once', () => {
  const s = newState(), it = item('study', { start: at(T, '10:00'), end: at(T, '11:30'), ms: 90 * 6e4, subject: 'Chimica' });
  assert.equal(AB.applyPhoneItem(s, it, NOW).applied, true);
  assert.equal(AB.applyPhoneItem(s, it, NOW).dup, true);
  assert.equal(AB.value(s, T, 'studio'), 1.5);
  assert.equal(s.studyLog[T].Chimica, 90);
});

test('a memo is ticked and unticked, and an older tap that arrives late loses', () => {
  const s = newState();
  AB.addMemo(s, { text: 'Pagare la bolletta', date: T, kind: 'promemoria' });
  const m = s.memos[0];
  assert.equal(AB.applyPhoneItem(s, item('tick', { id: m.id, done: true }, NOW + 5000), NOW + 9000).applied, true);
  assert.equal(AB.applyPhoneItem(s, item('tick', { id: m.id, done: false }, NOW + 1000), NOW + 9000).stale, true);
  assert.equal(AB.memoDoneOn(s.memos[0], T), true);
});

test('a sentence written on the phone becomes a memo on the Mac', () => {
  const s = newState(), r = AB.applyPhoneItem(s, item('capture', { text: 'comprare il pane domani' }), NOW);
  assert.equal(r.ok, true);
  assert.equal(AB.memosOn(s, '2027-01-21').length, 1);
});

test('broken or foreign items are refused', () => {
  const s = newState(), before = JSON.stringify(s.entries);
  for (const bad of [null, {}, { t: 'tick' }, { t: 'boh', at: NOW }, { t: 'habit', id: '../x', date: T, v: true, at: NOW }, { t: 'study', at: NOW, start: 5, end: 1, ms: 1 }]) assert.equal(AB.applyPhoneItem(s, bad, NOW).ok, false);
  assert.equal(JSON.stringify(s.entries), before);
});
