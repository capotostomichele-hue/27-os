'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, AB, web, newState } = require('./setup');
const F = web('food'), PHRASE = web('phrase');

const FOODS = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'foods.json'), 'utf8')).concat(web('foods-it'));
const BASE = F.prepareBase(FOODS);
const T = '2027-01-20', NOW = new Date(T + 'T13:00').getTime();
const oats = { id: 'x1', name: 'Avena', n: { kcal: 380, prot: 13, carb: 60, fat: 7 } };
const add = (store, id, meal, grams) => F.addEntry(store, { date: T, meal, grams, food: oats }, NOW, id);

test('a meal is scaled to its grams and summed for the day', () => {
  const store = F.emptyStore();
  add(store, 'a', 'colazione', 50); add(store, 'b', 'pranzo', 100);
  const d = F.dayTotals(store, T);
  assert.equal(Math.round(d.totals.kcal), 570);
  assert.equal(Math.round(d.totals.prot * 10) / 10, 19.5);
  F.updateEntry(store, 'b', { grams: 50 }, NOW + 1);
  assert.equal(Math.round(F.dayTotals(store, T).totals.kcal), 380);
  F.deleteEntry(store, 'a'); F.deleteEntry(store, 'b');
  assert.equal(F.dayTotals(store, T), null);
});

test('a wrong amount, day or meal is refused', () => {
  const store = F.emptyStore();
  assert.equal(add(store, 'a', 'pranzo', -5), null);
  assert.equal(add(store, 'a', 'brunch', 50), null);
  assert.equal(F.addEntry(store, { date: '2027-02-30', meal: 'pranzo', grams: 50, food: oats }, NOW, 'a'), null);
});

test('a meal can be repeated on another day', () => {
  const store = F.emptyStore();
  add(store, 'a', 'colazione', 50);
  assert.equal(F.repeatMeal(store, T, '2027-01-21', 'colazione', NOW).length, 1);
  assert.equal(F.entriesOn(store, '2027-01-21').length, 1);
  assert.equal(F.entriesOn(store, T).length, 1);
});

test('the food table: one id for each food, plausible energy', () => {
  assert.equal(BASE.length, FOODS.length);
  assert.equal(new Set(FOODS.map(f => f.id)).size, FOODS.length);
  assert.deepEqual(FOODS.filter(f => !(f.n.kcal >= 0 && f.n.kcal <= 902)).map(f => f.id), []);
});

test('the default targets are the public reference values, plus your own from the config', () => {
  const t = F.defaultTargets();
  assert.deepEqual([t.vitc, t.fe, t.mg, t.zn, t.ca, t.k, t.p], [80, 14, 375, 10, 800, 2000, 700]);  // Regulation (EU) 1169/2011, annex XIII
  assert.deepEqual([t.kcal, t.prot], [2400, 120]);  // tests/setup.js
});

test('a sentence becomes foods with their grams, without any model', () => {
  const rows = PHRASE.resolve('100 g di pane, una mela e 150 g di riso cotto', BASE, F.emptyStore()).rows;
  assert.deepEqual(rows.map(r => [r.food.name, r.grams, r.state]), [['Pane bianco', 100, 'ok'], ['Mela', 182, 'ok'], ['Riso bianco cotto', 150, 'ok']]);
});

test('an unclear food is asked, never guessed', () => {
  const r = PHRASE.resolve('150 g di salmone', BASE, F.emptyStore()).rows[0];
  assert.equal(r.food, null);
  assert.ok(r.options.length > 1);
});

test('the diary fills the day by itself', () => {
  const s = newState(), store = F.emptyStore();
  add(store, 'a', 'pranzo', 200);
  AB.attachFood(s, F.buildIndex(store));
  assert.equal(Math.round(AB.nutritionDay(s, T).kcal), 760);
});

test('body weight: the rate of the last week, and phases with a sensible range', () => {
  const days = Array.from({ length: 21 }, (_, i) => ({ date: AB.addDays('2027-01-01', i), kg: 80 - i * 0.05 }));
  const r = F.weeklyRate(days);
  assert.ok(Math.abs(r.kgPerWeek + 0.35) < 0.01);
  assert.deepEqual(Object.keys(AB.PHASES), ['mantenimento', 'definizione', 'massa']);
  Object.values(AB.PHASES).forEach(p => assert.ok(p.lo < p.hi));
});
