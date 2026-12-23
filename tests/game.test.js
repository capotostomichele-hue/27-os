'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, AB, web, START, newState, set } = require('./setup');
const GAME = web('game'), HEROES = web('heroes');

function days(n, fn) { const s = newState(); for (let i = 0; i < n; i++) fn(s, AB.addDays(START, i)); return s; }
const all = (s, d) => AB.requiredHabits(s, d).forEach(h => set(s, d, h.id, h.type === 'num' || h.type === 'number' ? (h.target && h.target.min) || h.goal || 100 : true));

test('good days give points, missed days take them, and points never go below zero', () => {
  const good = GAME.replay(days(10, all), '2027-01-14'), bad = GAME.replay(days(10, (s, d) => { if (d < '2027-01-07') all(s, d); }), '2027-01-14');
  assert.ok(good.xp > bad.xp);
  assert.ok(bad.xp >= 0);
  assert.ok(GAME.dayResult(bad, '2027-01-07').xpLoss < 0);
});

test('the same data always gives the same game', () => {
  const s = days(10, all);
  assert.deepEqual(GAME.replay(s, '2027-01-14'), GAME.replay(JSON.parse(JSON.stringify(s)), '2027-01-14'));
});

test('levels ask for more points every time and lead through the seven chapters', () => {
  for (let n = 2; n < 120; n++) assert.ok(GAME.levelThreshold(n + 1) > GAME.levelThreshold(n), String(n));
  assert.equal(GAME.CHAPTERS.length, 7);
  assert.equal(GAME.chapterOf(1), 1);
  GAME.CHAPTERS.forEach(c => assert.ok(HEROES.chapters.some(h => h.id === c.id), c.id));
});

test('a private habit never reaches the public summary', () => {
  const s = days(5, all);
  s.habits.push(AB.normHabit({ id: 'segreta', name: 'Abitudine riservata', type: 'check', private: true, days: [1, 2, 3, 4, 5, 6, 7] }));
  const out = JSON.stringify(GAME.exportSummary(s, GAME.publicReplay(s, '2027-01-09'), '2027-01-09'));
  assert.doesNotMatch(out, /riservata|segreta/);
});

test('the pictures of the chapters are in the repository, with their credits', () => {
  const art = fs.readdirSync(path.join(ROOT, 'web', 'art')).filter(f => /\.(jpe?g|png|webp|avif)$/.test(f)), credits = fs.readFileSync(path.join(ROOT, 'web', 'art', 'README.md'), 'utf8');
  assert.ok(art.length > 0);
  art.forEach(f => assert.ok(credits.includes(f), f + ' has no credit'));
});
