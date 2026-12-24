// In the Mac app no sound may be an <audio> of the page: macOS would list it as the thing now playing, and the play key would repeat it.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT } = require('./setup');

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const APP = read('web/app.js');
const NAMES = JSON.parse(/var SOUND_NAMES = (\[[^\]]+\])/.exec(APP)[1].replace(/'/g, '"'));
const plain = v => JSON.parse(JSON.stringify(v));
const turn = () => new Promise(r => setImmediate(r));
function loadHost(handler, extra) {
  const win = { webkit: handler ? { messageHandlers: { host: handler } } : undefined, __AB_NATIVE__: !!handler };
  vm.runInNewContext(read('web/host.js'), Object.assign({ window: win, console, Promise, setTimeout, localStorage: { getItem: () => null, setItem() {} },
    document: { documentElement: { classList: { add() {} } } } }, extra));
  return win.host;
}

test('in the app the bridge gets the name and the volume, and the promise ends with the sound', async () => {
  const sent = [], waits = [];
  let reply = () => Promise.resolve({ ok: true, ms: 432 });
  const host = loadHost({ postMessage: m => { sent.push(plain(m)); return reply(); } }, { setTimeout: (f, ms) => { waits.push(ms); f(); } });
  assert.equal(await host.sound('check', 0.4), true);
  assert.deepEqual(sent, [{ op: 'sound', name: 'check', volume: 0.4 }]);
  assert.deepEqual(waits, [432]);
  for (const r of [() => Promise.resolve({ ok: false }), () => Promise.resolve(null), () => Promise.reject(new Error('x')), () => { throw new Error('y'); }]) {
    reply = r;
    assert.equal(await host.sound('check', 0.4), false);
  }
});

test('in a browser it is an <audio>, and an error does not leave it hanging', async () => {
  const made = [];
  class Audio {
    constructor(src) { this.src = src; this.on = {}; made.push(this); }
    addEventListener(n, f) { this.on[n] = f; }
    play() { return this.src.includes('xp') ? Promise.reject(new Error('no')) : Promise.resolve(); }
  }
  const host = loadHost(null, { Audio }), p = host.sound('check', 0.3);
  assert.equal(made[0].src, 'sounds/check.mp3'); assert.equal(made[0].volume, 0.3);
  made[0].on.ended();
  assert.equal(await p, true);
  assert.equal(await host.sound('xp', 0.3), false);
  assert.equal(await loadHost(null).sound('check', 0.3), false);
});

test('the page plays through the bridge: two at once, the same one not twice in 300 ms', async () => {
  assert.ok(!/new Audio\(/.test(APP));
  const from = APP.indexOf('var playing = [], lastPlay = {};'), calls = [], ends = [];
  const c = { SOUND_NAMES: NAMES, soundOn: () => true, state: { settings: { sound: { on: true, volume: 0.7 } } }, clamp01: v => Math.min(1, Math.max(0, v)),
    Date: { now: () => 1000 }, host: { sound: (n, v) => { calls.push([n, v]); return new Promise(r => ends.push(r)); } } };
  vm.runInNewContext(APP.slice(from, APP.indexOf('function floatText(', from)) + ';this.playSound = playSound;', c);
  c.playSound('check'); c.playSound('check'); c.playSound('nothing'); c.playSound('xp'); c.playSound('medal');
  assert.deepEqual(calls, [['check', 0.7], ['xp', 0.7]]);
  ends[0](true); await turn();
  c.playSound('medal');
  assert.equal(calls.length, 3);
});

test('Swift only plays the files of web/sounds, and every name of the page has one', () => {
  const swift = read('mac/main.swift');
  assert.ok(swift.includes('case "sound":') && swift.includes('web/sounds/\\(name).mp3'));
  NAMES.forEach(n => { assert.match(n, /^[a-z_]{1,24}$/); assert.ok(fs.existsSync(path.join(ROOT, 'web/sounds', n + '.mp3')), n); });
});
