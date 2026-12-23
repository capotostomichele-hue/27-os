'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ROOT } = require('./setup');

const FILE = path.join(ROOT, 'web', 'config.js');
function load(own) {
  const was = globalThis.OS27_LOCAL;
  delete require.cache[require.resolve(FILE)];
  globalThis.OS27_LOCAL = own;
  try { return require(FILE); } finally { globalThis.OS27_LOCAL = was; delete require.cache[require.resolve(FILE)]; }
}

test('without a local file the config is neutral', () => {
  const c = load(undefined);
  assert.equal(c.startDate, '');
  assert.equal(c.vault.root, '');
  assert.deepEqual(c.races, []);
  assert.equal(c.targets.kcal, 2000);
  assert.equal(c.project.contact, '');
});

test('a local value wins, the others stay', () => {
  const c = load({ city: 'Bari', targets: { protein: 90 }, vault: { root: '/tmp/notes' } });
  assert.equal(c.city, 'Bari');
  assert.equal(c.targets.protein, 90);
  assert.equal(c.targets.kcal, 2000);
  assert.equal(c.vault.root, '/tmp/notes');
  assert.equal(c.vault.deadlines, 'Scadenze.md');
});

test('values of the wrong type are ignored', () => {
  const c = load({ startDate: '2027-13-40', city: '  ', targets: { kcal: 'many', band: -5 }, races: 'none', project: null });
  assert.equal(c.startDate, '');
  assert.equal(c.city, 'Roma');
  assert.equal(c.targets.kcal, 2000);
  assert.equal(c.targets.band, 150);
  assert.deepEqual(c.races, []);
  assert.equal(c.project.name, 'Progetto');
});
