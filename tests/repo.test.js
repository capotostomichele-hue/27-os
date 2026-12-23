// The files that have to agree with each other.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ROOT, AB, web } = require('./setup');

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const css = f => read(f).replace(/\/\*[\s\S]*?\*\//g, '');

test('the phone uses the same modules as the Mac', () => {
  for (const f of ['ask.js', 'gym.js', 'gym-catalog.js', 'motion.js', 'run.js', 'sky.js']) assert.ok(read('web/' + f) === read('phone/web/' + f), f + ': copy web/' + f + ' to phone/web/');
  const mac = web('icon-data'), drawn = Object.keys(mac).filter(k => mac[k].vb === 256);
  assert.deepEqual(require('../phone/web/icon-data.js'), Object.fromEntries(drawn.map(k => [k, mac[k].body])), 'run node tools/build-icons.js');
});

test('the sky follows the time zone, or the place in config.js', () => {
  const sun = (tz, own) => {
    const code = 'globalThis.OS27 = ' + JSON.stringify(own || {}) + '; var window = globalThis; ' +
      'var s = require(' + JSON.stringify(path.join(ROOT, 'web', 'sky.js')) + ').sunTimes("2027-01-20"); console.log(s.sr / 6e4 % 1440 + " " + s.ss / 6e4 % 1440)';
    const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', env: Object.assign({}, process.env, { TZ: tz }) });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim().split(' ').map(Number); // minutes, UTC
  };
  const near = (v, hm) => assert.ok(Math.abs(v - hm) <= 45, v + ' is far from ' + hm);
  const rome = sun('Europe/Rome');
  near(rome[0], 6 * 60 + 32); near(rome[1], 16 * 60 + 9);
  near(sun('America/New_York')[0], 12 * 60 + 15);
  const own = sun('Europe/Rome', { sky: { lat: 0, lon: 0 } });
  near(own[0], 6 * 60 + 7); near(own[1], 18 * 60 + 14);
});

test('a colour or a size with the same name has the same value on the Mac and on the phone', () => {
  const root = s => {
    const out = {}, i = s.indexOf(':root'), body = s.slice(s.indexOf('{', i) + 1, s.indexOf('}', i));
    [...body.matchAll(/(--[\w-]+)\s*:\s*((?:url\("[^"]*"\)|[^;])+);/g)].forEach(m => { out[m[1]] = m[2].replace(/\s+/g, '').toLowerCase(); });
    return out;
  };
  const mac = root(css('web/styles.css')), phone = root(css('phone/web/styles.css')), both = Object.keys(phone).filter(k => k in mac && k !== '--bg');
  assert.ok(both.length >= 55);
  both.forEach(k => assert.equal(phone[k], mac[k].replace(/var\(--hair\)/g, mac['--hair']), k));
});

test('an icon has the same colour on the Mac and on the phone', () => {
  const map = s => {
    const out = {};
    [...s.matchAll(/([^{}]+)\{\s*--k:\s*var\((--[\w-]+)\);?\s*(?:--k2:[^}]*)?\}/g)].forEach(m =>
      m[1].split(',').forEach(x => { const k = /^\.gi-([\w-]+)$/.exec(x.trim()); if (k) out[k[1]] = m[2]; }));
    return out;
  };
  const mac = map(css('web/styles.css')), phone = map(css('phone/web/styles.css'));
  assert.ok(Object.keys(phone).length >= 50);
  Object.keys(phone).forEach(k => assert.equal(phone[k], mac[k], k));
});

test('icon-data.js is built from web/icons, and every default habit has its icon', () => {
  const data = web('icon-data'), files = fs.readdirSync(path.join(ROOT, 'web', 'icons')).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)).sort();
  assert.deepEqual(Object.keys(data).sort(), files);
  AB.defaultHabits().forEach(h => assert.ok(data[h.icon] || data[h.id], h.id));
  AB.AREA_IDS.forEach(a => assert.ok(data['area-' + a], a));
});

test('every icon comes from a known set, with its licence next to it, and is made of filled shapes', () => {
  const data = web('icon-data'), sets = [...read('tools/icons.py').matchAll(/^(?:IONICONS|MINGCUTE|FLUENT|PHOSPHOR) = \{([\s\S]*?)\}$/gm)];
  assert.equal(sets.length, 4);
  const from = sets.flatMap(m => [...m[1].matchAll(/'([a-z0-9-]+)': '[\w/-]+'/g)].map(x => x[1]));
  assert.deepEqual(from.sort(), Object.keys(data).filter(k => !/^cap-|^trofeo-alloro$/.test(k)).sort());
  ['ionicons', 'mingcute', 'fluent', 'phosphor', 'game-icons'].forEach(s => assert.ok(fs.existsSync(path.join(ROOT, 'web', 'icons', 'LICENSE-' + s + '.txt')), s));
  Object.keys(data).forEach(k => assert.ok(!/stroke/.test(data[k].body), k + ': a stroke would not take the colour inside a medal'));
});

test('the icons are bare symbols: no background behind them', () => {
  const heads = [[css('web/styles.css'), /\.ic\.ic-sym,\.tab svg\.gi,[^{]*\{([^}]*)\}/], [css('phone/web/styles.css'), /:is\(\.sec-h, \.notify, \.glass-sw \.row, \.br-t\) svg\.gi \{([^}]*)\}/]];
  heads.forEach(([s, rule]) => { const body = rule.exec(s)[1]; assert.match(body, /color:\s*var\(--k,/); assert.ok(!/background|box-shadow|border-radius/.test(body), body); });
});

test('every script of the page exists, and its functions are all there', () => {
  const scripts = [...read('web/index.html').matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(f => f !== 'config.local.js');
  scripts.forEach(f => assert.ok(fs.existsSync(path.join(ROOT, 'web', f)), f));
  const app = read('web/app.js'), used = new Set([...app.matchAll(/\bL\.([A-Za-z_]\w*)/g)].map(m => m[1]));
  assert.deepEqual([...used].filter(k => !(k in AB)), []);
});

test('text can be read on every surface', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'check-contrast.js')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('your own configuration is never committed', () => {
  assert.match(read('.gitignore'), /config\.local\.js/);
});

test('the links in the guides lead to files that exist', () => {
  for (const f of ['README.md', 'phone/README.md', 'strava-worker/README.md', 'examples/vault/README.md', 'web/art/README.md', 'web/icons/README.md']) {
    const md = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const [, link] of md.matchAll(/(?:\]\(|<img src=")([^)#\s"]+)/g)) {
      if (!/^https?:/.test(link)) assert.ok(fs.existsSync(path.join(ROOT, path.dirname(f), link)), f + ': ' + link);
    }
  }
});
