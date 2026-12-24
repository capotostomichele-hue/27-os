#!/usr/bin/env node
// A whole workout in headless Chrome without network: superset, app closed half way, sync with the Mac, corrections, slow or broken
// IndexedDB, a new version during a workout. At the end the link is over (setup.sh --reset): what is deleted, what stays, a new link.
// Started by pwa-check.sh; it drives its own mock server (off = no network) and its own Chrome (SIGKILL = app closed by iOS).
// Usage: pwa-gym.js <chrome> <temporary folder> [prefix of the screenshots]
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const fs = require('fs');
const net = require('net');
const path = require('path');
const [CHROME, TMP, SHOT] = process.argv.slice(2);
const W = 390, H = 844, TOOLS = __dirname, WEB = path.join(__dirname, '../web');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// macOS looks for the keychain in HOME: with a temporary HOME it would open a "keychain not found" window, so Chrome gets the real one.
const ENV = Object.assign({}, process.env, { HOME: os.userInfo().homedir });
delete ENV.CFFIXED_USER_HOME;
const bad = [], errors = [];
let port = 0, server = null, chrome = null, page = null, frag = '';
const check = (ok, what, seen) => { if (!ok) bad.push(what + (seen === undefined ? '' : ': ' + JSON.stringify(seen))); };

async function serverOn() {
  server = spawn(process.execPath, [path.join(TOOLS, 'mock-server.js'), WEB, String(port), path.join(WEB, 'dev/fake-briefing.json'), '--photos'], { stdio: ['ignore', 'pipe', 'inherit'] });
  frag = await new Promise((res) => server.stdout.on('data', (d) => { const m = /READY \S+#(\S+)/.exec(d); if (m) res(m[1]); }));
}
async function serverOff() { const s = server; server = null; if (s) await new Promise((r) => { s.on('exit', r); s.kill('SIGKILL'); }); }
const srv = async (p) => (await fetch('http://127.0.0.1:' + port + p)).json();

const DRAWN = 'document.documentElement.getAttribute("data-ready") === "1"', NOLINK = 'document.querySelector(".pair")';
async function chromeOn(url, ready) {
  const profile = path.join(TMP, 'profile-gym'), portFile = path.join(profile, 'DevToolsActivePort');
  fs.mkdirSync(profile, { recursive: true });
  fs.rmSync(portFile, { force: true });
  // MacAppCodeSignClone off: when killed, Chrome would leave a copy of itself (1342 files) until the Mac restarts
  chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--disable-features=MacAppCodeSignClone', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, '--window-size=' + W + ',' + H, 'about:blank'], { stdio: 'ignore', env: ENV });
  let dbg = 0, target = null;
  for (let i = 0; i < 100 && !dbg; i++) { await sleep(100); if (fs.existsSync(portFile)) dbg = +fs.readFileSync(portFile, 'utf8').split('\n')[0] || 0; }
  for (let i = 0; i < 50 && !target; i++) { target = (await (await fetch('http://127.0.0.1:' + dbg + '/json/list')).json()).find((t) => t.type === 'page'); if (!target) await sleep(100); }
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('websocket')); });
  let seq = 0;
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description) || d.text); }
  };
  const send = (method, params) => new Promise((res, rej) => {
    const id = ++seq; waiting.set(id, (m) => (m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  page = { send };
  await send('Page.navigate', { url });
  await until('window.os27 && ' + (ready || DRAWN), 'la pagina si apre');
}
async function chromeKill() { const c = chrome; chrome = null; if (c) await new Promise((r) => { c.on('exit', r); c.kill('SIGKILL'); }); }
async function ev(expr) {
  const r = await page.send('Runtime.evaluate', { expression: '(async () => (' + expr + '))()', awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(expr + ' -> ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
  return r.result.value;
}
async function until(expr, what, ms) {
  for (let t = Date.now(); Date.now() - t < (ms || 6000);) { if (await ev('!!(' + expr + ')').catch(() => false)) return true; await sleep(40); }
  check(false, what || expr); return false;
}

// waits for the animations, then a real click in the middle of the element
async function tap(sel) {
  const p = await ev('(async () => { const giro = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await giro(); const g = document.getElementById("gym"); for (let i = 0; i < 80 && g.getAnimations({ subtree: true }).some(a => a.playState === "running" && !/blink|g-demo/.test(a.animationName || "") && !(a.effect.target && a.effect.target.className === "g-rest-b")); i++) await giro(); const e = document.querySelector(' + JSON.stringify(sel) + '); if (!e) return null; const s = e.getBoundingClientRect(); if (s.top < 60 || (s.bottom > innerHeight - 160 && !e.closest("#dock"))) { e.scrollIntoView({block:"center"}); await giro(); } const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, h = document.elementFromPoint(x, y); return { x, y, hit: !!h && (e.contains(h) || h.contains(e)) }; })()');
  if (!p) throw new Error('manca ' + sel);
  check(p.hit, 'coperto: ' + sel);
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await sleep(60);
}

const voice = (v) => tap('#voci [data-dock="' + v + '"]');
const type = async (t) => { for (const ch of t) await page.send('Input.insertText', { text: ch }); await sleep(60); };
const kv = (k) => ev('new Promise(res => { const r = indexedDB.open("os27"); r.onsuccess = () => { const g = r.result.transaction("kv").objectStore("kv").get("' + k + '"); g.onsuccess = () => { r.result.close(); res(g.result); }; }; })');
const text = (sel) => ev('(document.querySelector(' + JSON.stringify(sel) + ') || {}).innerText || ""');
const set = (i, j, x) => '.g-set[data-i="' + i + '"][data-j="' + j + '"] ' + x;

// nothing wider than the screen and no target under 44 px, also on a 320 px phone
async function look(name) {
  await sleep(600);
  for (const w of [W, 320]) {
    if (w !== W) await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: 568, deviceScaleFactor: 2, mobile: true });
    const r = await ev('(() => { const g = document.getElementById("gym"), box = g.hidden ? document.body : g, over = [], small = []; const root = g.querySelector(".g-over").hidden ? box : g.querySelector(".g-sheet");' +
      'root.querySelectorAll("*").forEach(e => { const b = e.getBoundingClientRect(); if (!b.width || e.closest("svg,.g-chips") || (g.hidden && !e.closest("#gym-strip,.g-entry"))) return; if (b.right > innerWidth + 0.5 || b.left < -0.5) over.push(e.className || e.tagName); if (/^(BUTTON|INPUT|SELECT|SUMMARY)$/.test(e.tagName) && !(e.type === "checkbox") && (b.height < 43.5 || b.width < 43.5)) small.push((e.className || e.tagName) + " " + Math.round(b.width) + "x" + Math.round(b.height)); });' +
      'const by = g.querySelector(".g-body"); return { over: [...new Set(over)], small: [...new Set(small)], wide: document.documentElement.scrollWidth > innerWidth || by.scrollWidth > by.clientWidth }; })()');
    check(!r.over.length && !r.wide, name + ' a ' + w + ' px: sborda', r.over);
    check(!r.small.length, name + ' a ' + w + ' px: bersagli sotto 44 px', r.small);
  }
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  if (SHOT) { await sleep(120); fs.writeFileSync(SHOT + '-' + name + '.png', Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); }
}

async function run() {
  port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  await serverOn();
  const base = 'http://127.0.0.1:' + port + '/';
  await chromeOn(base + '#' + frag);
  await until('navigator.serviceWorker.controller', 'il service worker prende la pagina');
  await until('os27.gym.state().sessions.length === 3', 'le sedute recenti del Mac arrivano sul telefono');
  await voice('corpo');
  check(/Inizia Push/.test(await text('#sec-train')), 'manca «Inizia Push» in Allenamento');

  const foto = await ev('new Promise(ok => { const t = Date.now(); (async function giro() { const n = (await (await caches.open("os27-photos-1")).keys()).length; if (n >= Object.keys(GYM_PHOTOS).length || Date.now() - t > 15000) ok([n, Object.keys(GYM_PHOTOS).length]); else setTimeout(giro, 200); })(); })');
  check(foto[0] >= foto[1], 'le miniature degli esercizi non si scaricano tutte', foto);

  await serverOff();
  await tap('#sec-train [data-action="gym-open"]');
  await until('document.querySelectorAll(".g-set").length === 5', 'le serie dell\'ultima volta sono già scritte');
  check(/ultima: 50 × 6/.test(await text('.g-ex')), 'manca «ultima: 50 × 6»', await text('.g-ex'));
  await until('(document.querySelector(".g-ex .g-ph img") || {}).naturalWidth > 0', 'senza rete manca la foto dell\'esercizio');
  await look('inizio');
  await tap('.g-ex button.g-ph'); await until('[...document.querySelectorAll(".g-demo img")].every(i => i.naturalWidth > 0)', 'senza rete «come si fa» resta vuoto'); await look('foto');
  await tap('.g-sheet [data-g="no"]'); await until('document.querySelector(".g-over").hidden', '«Chiudi» non chiude la foto');
  await tap(set(0, 0, '.g-ok'));
  await until('document.querySelector(\'.g-set.done[data-i="0"][data-j="0"]\')', 'una serie si segna con un tocco');
  check((await kv('gym:draft')).d.ex[0].s[0][3] > 0, 'la serie segnata non è in IndexedDB quando si vede');
  check(/^Recupero 1:(30|29|28)$/.test(await text('.g-rest-t')), 'il recupero non parte da 1:30', await text('.g-rest-t'));
  check(await ev('document.querySelector(".g-plans").hidden'), 'la scheda si cambia ancora dopo la prima serie');
  await tap(set(0, 1, '.g-ok'));
  await tap(set(0, 2, '[data-f="kg"]')); await type('52,5');
  check((await kv('gym:draft')).d.ex[0].s[2][0] === 52.5, 'la virgola non funziona o il numero non si salva mentre si scrive');
  await tap(set(0, 2, '[data-g="step"][data-k="kg"][data-n="1"]'));
  check(await ev('document.activeElement.value') === '55', '− e + non aggiornano il campo o chiudono la tastiera', await ev('document.activeElement.value'));
  await look('numero');

  const alta = () => ev('Math.round(document.getElementById("gym").getBoundingClientRect().height)');
  await ev('Object.defineProperty(visualViewport, "height", { configurable: true, get: () => innerHeight - 336 }), visualViewport.dispatchEvent(new Event("resize")), 1');
  const corta = await alta(); await ev('document.activeElement.blur(), 1'); await sleep(300);
  check(corta === H - 336 && await alta() === H, 'dopo la tastiera la seduta resta a metà schermo', [corta, await alta()]);
  await ev('delete visualViewport.height, visualViewport.dispatchEvent(new Event("resize")), 1');
  await tap(set(0, 2, '.g-ok'));
  await until('!document.querySelector(\'' + set(0, 2, '.g-rec') + '\').hidden', '55 × 6 non è un record');

  await tap('[data-g="add"]'); await tap('[data-f="q"]'); await type('croci ai cavi'); await look('catalogo');
  await tap('.g-item[data-id="c022"]'); await tap('[data-g="pick-ok"]');
  await until('document.querySelectorAll(".g-ex").length === 3', 'l\'esercizio scelto non si aggiunge');
  await tap('[data-g="menu"][data-i="1"]'); await look('menu');
  await tap('.g-sheet [data-g="ss"]'); await tap('.g-sheet [data-g="ss-t"][data-i="2"]'); await look('superserie-scelta'); await tap('[data-g="ss-ok"]');
  await until('[...document.querySelectorAll(".g-ss .g-let")].map(x => x.textContent).join("") === "AB"', 'mancano le lettere A e B');
  await tap(set(1, 0, '.g-ok'));
  await until('document.querySelector(".g-set.next").getAttribute("data-i") === "2"', 'dopo A non si passa a B');
  check(await ev('document.querySelector(".g-rest").hidden'), 'dentro la superserie parte il recupero');
  await look('superserie');
  await tap(set(2, 0, '.g-ok'));
  check(await ev('document.activeElement.getAttribute("data-f")') === 'rip' && !(await kv('gym:draft')).d.ex[2].s[0][3], 'una serie senza ripetizioni si segna lo stesso');
  await tap(set(2, 0, '[data-f="kg"]')); await type('15'); await tap(set(2, 0, '[data-f="rip"]')); await type('12');
  await tap(set(2, 0, '.g-ok'));
  await until('/^Recupero 2:(30|29|28)$/.test(document.querySelector(".g-rest-t").innerText)', 'dopo B non parte il recupero più lungo del gruppo');
  check(await ev('document.querySelector(".g-set.next").getAttribute("data-i") + document.querySelector(".g-set.next").getAttribute("data-j")') === '11', 'finito il giro non si torna ad A');

  await chromeKill();
  await chromeOn(base);
  check(/Push in corso/.test(await text('#gym-strip')), 'riaperta senza rete manca «Push in corso»', await text('#gym-strip'));
  await look('striscia');
  await voice('corpo');
  await tap('.g-strip');
  await until('document.querySelectorAll(".g-set.done").length === 5', 'dopo la chiusura mancano serie segnate');
  check(await ev('[...document.querySelectorAll(".g-ss .g-let")].length') === 2 && /^Recupero/.test(await text('.g-rest-t')), 'dopo la chiusura mancano superserie o recupero');
  await ev('os27.gym.state().rest.end = Date.now() - 1, 1');
  await until('document.querySelector(".g-rest-t").innerText === "Recupero finito" && document.querySelector(".blink")', 'alla fine del recupero la riga non lampeggia');
  await tap(set(1, 1, '.g-ok'));
  await tap('[data-g="end"]'); await look('fine'); await tap('[data-g="end-ok"]');
  await until('/Aggiorno Push/.test(document.querySelector(".g-sheet").innerText)', 'manca «Aggiorno Push con gli esercizi di oggi?»');
  await look('aggiorno'); await tap('[data-g="yes"]');
  await until('/1 seduta salvata qui/.test(document.querySelector(".g-body").innerText)', 'la seduta non è «salvata qui»');
  check(!(await kv('gym:draft')) && (await kv('gym:sessions')).list.length === 4, 'seduta salvata e bozza tolta');

  await serverOn();
  await ev('window.dispatchEvent(new Event("online"))');
  await until('/Sedute: tutte sul Mac/.test(document.querySelector(".g-body").innerText)', 'il Mac non conferma la seduta', 8000);
  const store = await srv('/__gym'), s = store.sessions[store.sessions.length - 1];
  check(s.plan === 'push' && s.ex.length === 3 && s.ex[1].g === 1 && s.ex[2].g === 1 && s.ex[0].s[2].join() === '55,6,0' && s.ex[1].s.length === 2, 'la seduta sul Mac non è quella fatta', s);
  check(JSON.stringify(store.cfg.plans.ss.push) === '[["c016","c022"]]', 'la scheda non ricorda la superserie', store.cfg.plans);
  check(await ev('os27.state.queue.length') === 0, 'la coda non si svuota dopo la conferma');
  await look('sedute');

  await tap('.g-item'); await look('dettaglio'); await tap('[data-g="fix"]');
  await tap(set(0, 1, '[data-f="rip"]')); await type('9'); await look('correzione');
  await srv('/__refuse?code=413'); await tap('[data-g="ed-save"]');
  await until('/non accettata/.test(document.querySelector(".g-body").innerText)', 'con un 413 manca l\'avviso');
  check((await kv('gym:sessions')).list[3].rev === 2 && (await kv('gym:sessions')).list[3].ex[0].s[1][1] === 9 && await ev('os27.state.queue.length') === 1, 'con un 413 la correzione si perde');
  await srv('/__refuse?code=0');
  await ev('os27.state.queue[0].sentAt -= 25 * 3600000, os27.oldId = os27.state.queue[0].id, window.dispatchEvent(new Event("online")), 1');
  await until('os27.state.queue.length === 0', 'dopo 24 ore la voce rifiutata non si rimanda');
  const box = (await srv('/__inbox')).filter((x) => x.item.t === 'gym' && x.item.s.rev === 2);
  check(box.length === 1 && box[0].id !== await ev('os27.oldId'), 'il rimando non ha un id nuovo');
  await tap('[data-g="del"]'); await tap('[data-g="yes"]');
  await until('os27.state.queue.length === 1 && os27.state.queue[0].status === "sent"', 'il segnaposto non parte');
  await ev('window.dispatchEvent(new Event("online"))');
  await until('document.querySelectorAll(".g-item").length === 3 && os27.state.queue.length === 0', 'eliminare non arriva al Mac');
  check((await srv('/__gym')).sessions.some((x) => x.id === s.id && x.del), 'sul Mac manca il segnaposto');

  await tap('.g-back'); await sleep(450);
  if (await ev('document.getElementById("gym").hidden') === false) await tap('.g-back');

  await tap('#sec-train [data-action="gym-open"]');
  await until('document.querySelectorAll(".g-set").length === 6 && document.querySelectorAll(".g-ss .g-let").length === 2', 'la seconda seduta non riprende la scheda con la superserie');
  await tap(set(1, 0, '[data-f="kg"]')); await type('4');
  await ev('window.campo = document.activeElement, os27.refresh()');
  await ev('os27.state.drawn = "x", os27.moveNeedle(), 1');
  await type('2,5');
  check(await ev('document.activeElement === window.campo && document.activeElement.value') === '42,5' && (await kv('gym:draft')).d.ex[1].s[0][0] === 42.5,
    'il briefing arrivato mentre si scrive chiude la tastiera o perde il numero', await ev('document.activeElement && document.activeElement.value'));
  await tap(set(1, 0, '.g-ok'));

  await ev('window.stessa = true, navigator.serviceWorker.dispatchEvent(new Event("controllerchange")), 1'); await sleep(500);
  check(await ev('window.stessa === true && os27.state.reloadLater === true'), 'con una seduta aperta la versione nuova ricarica la pagina');
  await tap('.g-back'); await tap('#gear'); await tap('[data-action="hard-update"]'); await sleep(500);
  check(await ev('window.stessa === true') && /Seduta in corso/.test(await text('#toast')), '«Aggiorna» non si ferma durante la seduta');
  await voice('corpo');

  await tap('.g-strip');
  await ev('window.vera = IDBObjectStore.prototype.put, IDBObjectStore.prototype.put = function () { throw new Error("pieno"); }, 1');
  await tap(set(1, 1, '.g-ok'));
  await until('!document.querySelector(".g-warn").hidden && /Non riesco a salvare/.test(document.querySelector(".g-warn").innerText)', 'IndexedDB non scrive e manca l\'avviso');
  await sleep(3000); check(!(await ev('document.querySelector(".g-warn").hidden')), 'l\'avviso «Non riesco a salvare» sparisce da solo'); await look('avviso');
  await ev('IDBObjectStore.prototype.put = window.vera, 1');
  await until('document.querySelector(".g-warn").hidden', 'tornato a scrivere, l\'avviso resta', 9000);
  check((await kv('gym:draft')).d.ex[1].s[1][3] > 0, 'la serie segnata durante il guasto si perde');

  await tap('[data-g="add"]'); await tap('[data-g="new"]'); await tap('#g-n'); await type('Pressa verticale');
  await ev('document.getElementById("g-e").value = "macchina", document.getElementById("g-m").value = "quadricipiti", 1'); await look('nuovo');
  await tap('[data-g="new-ok"]'); await until('/Pressa verticale/.test(document.querySelector(".g-body").innerText) && document.querySelectorAll(".g-ex").length === 4', 'l\'esercizio nuovo non si aggiunge');
  await tap('[data-g="add"]'); await tap('[data-g="prune"]'); await tap('.g-gr summary'); await look('sfoltisci');
  await tap('.g-gr .g-chk'); await tap('[data-g="prune-ok"]');
  await until('/Mostra nascosti \\(\\d{3}\\)/.test(document.querySelector(".g-body").innerText)', 'sfoltire non nasconde');
  await tap('[data-g="pick-no"]');

  await ev('(() => { const d = os27.gym.state().draft; d.start -= 5 * 3600000; d.ex.forEach(x => x.s.forEach(s => { if (s[3]) s[3] -= 5 * 3600000; })); })()');
  await tap('.g-back'); check(/Chiudo la seduta/.test(await text('#gym-strip')), 'dopo 4 ore la striscia non chiede di chiudere', await text('#gym-strip'));
  await tap('.g-strip'); await look('vecchia'); await tap('[data-g="yes"]');
  await until('/Aggiorno Push/.test(document.querySelector(".g-sheet").innerText)', 'la seduta vecchia non si chiude'); await tap('[data-g="no"]');
  await until('os27.state.queue.length === 3 && os27.state.queue.every(r => r.status === "sent")', 'a fine seduta non partono seduta, schede ed esercizi');
  await ev('window.dispatchEvent(new Event("online"))');
  await until('/tutte sul Mac/.test(document.querySelector(".g-body").innerText)', 'la seduta vecchia non arriva al Mac', 8000);
  const cat = (await srv('/__gym')).cfg.cat;
  check(cat && cat.custom[0].name === 'Pressa verticale' && cat.hidden.length > 200, 'esercizi nuovi e nascosti non arrivano al Mac', cat && [cat.custom, cat.hidden.length]);

  await tap('.g-back');
  await until('window.stessa === undefined && window.os27', 'a seduta finita la versione nuova non si carica');
  await until('document.documentElement.getAttribute("data-ready") === "1"');

  await serverOff();
  // keeps IndexedDB busy, so the next write is slow
  const lento = (ms) => ev('new Promise((ok) => { const r = indexedDB.open("os27"); r.onsuccess = () => { const s = r.result.transaction("kv", "readwrite").objectStore("kv"), t = Date.now(); let on = false;' +
    '(function giro() { s.get("gym:mac").onsuccess = () => { if (!on) { on = true; ok(1); } if (Date.now() - t < ' + ms + ') giro(); else r.result.close(); }; })(); }; })');
  // a briefing that arrives at that moment
  const briefing = () => ev('(() => { const m = os27.gym.state().mac; os27.gym.onBlock({ got: m.got, cfgRev: m.cfgRev, recent: os27.gym.state().sessions.filter(s => !s.del).slice(-3) }); return 1; })()');
  const disk = async () => ({ list: (await kv('gym:sessions')).list, draft: await kv('gym:draft') });
  const reopen = async () => { await sleep(300); await chromeKill(); await chromeOn(base); await voice('corpo'); };
  const last = () => ev('os27.gym.state().sessions.slice(-1)[0]');
  const no = async () => { await sleep(300); if (await ev('!!document.querySelector(".g-sheet [data-g=no]")')) await tap('.g-sheet [data-g="no"]'); };
  const start = async () => { await tap('#sec-train [data-action="gym-open"]'); await until('document.querySelector(".g-set")'); };
  const n0 = (await disk()).list.length;

  await start(); await tap(set(0, 0, '.g-ok')); await tap('[data-g="end"]');
  await lento(700); await tap('[data-g="end-ok"]'); await briefing();
  await until('os27.gym.state().sessions.length === ' + (n0 + 1), 'la seduta non si salva'); await sleep(400);
  let k = await disk();
  check(k.list.length === n0 + 1 && !k.draft, 'un briefing durante «Termina» toglie la seduta dal disco', [n0, k.list.length]);
  await no(); await reopen();
  check((await last()).id === k.list[n0].id && await ev('os27.state.queue.filter(r => r.item.t === "gym").length') === 1, 'riaperta, la seduta o la sua voce in coda non c\'è più');

  await tap('[data-action="gym-sedute"]'); await tap('.g-item'); await tap('[data-g="fix"]');
  await tap('[data-g="add-set"][data-i="0"]'); await sleep(200);
  await tap(set(0, 1, '[data-f="kg"]')); await type('30'); await ev('document.activeElement.blur(), 1'); await sleep(200);
  await lento(700); await tap('[data-g="ed-save"]'); await briefing();
  await until('document.querySelector("[data-g=fix]")', 'la correzione non si salva'); await sleep(400);
  k = await disk();
  check(k.list[n0].rev === 2 && k.list[n0].ex[0].s.length === 2 && k.list[n0].ex[0].s[1][0] === 30, 'un briefing durante «Salva» riporta la seduta indietro, o la serie aggiunta si perde', k.list[n0]);

  await tap('[data-g="fix"]'); await tap(set(0, 1, '.g-ok')); await tap('[data-g="ed-save"]');
  await until('/1 riga non segnata non si salva\\./.test(document.querySelector(".g-sheet").innerText)', 'correggendo, una riga non segnata si butta senza chiedere');
  await tap('.g-sheet [data-g="no"]'); check((await last()).rev === 2, '«Continuo» salva lo stesso'); await tap('[data-g="ed-no"]'); await tap('.g-sheet [data-g="yes"]');

  await tap('[data-g="del"]'); await lento(700); await tap('[data-g="yes"]'); await briefing();
  await until('os27.gym.state().sessions.slice(-1)[0].del', 'la seduta non si elimina'); await sleep(400);
  check((await disk()).list[n0].del === true, 'un briefing mentre si elimina riporta la seduta sul disco');
  await reopen();

  await start(); await tap(set(0, 0, '.g-ok')); await tap('[data-g="end"]');
  await lento(5200); await tap('[data-g="end-ok"]');
  await until('/la seduta resta aperta/.test(document.querySelector(".g-toast").textContent)', '«Termina» lento non avvisa');
  await until('document.querySelector(".g-warn").hidden', 'l\'avviso resta'); await sleep(300);
  k = await disk(); check(k.list.length === n0 + 1 && k.draft, 'dopo un «Termina» lento la seduta è sia salvata sia aperta', [k.list.length, !!k.draft]);
  await tap(set(0, 1, '.g-ok')); await reopen();
  await tap('.g-strip'); await until('document.querySelectorAll(".g-set.done").length === 2', 'riaperta dopo un «Termina» lento mancano serie segnate');

  await tap('[data-g="add-set"][data-i="1"]'); await sleep(200);
  for (let j = 2; await ev('!!document.querySelector(' + JSON.stringify(set(0, j, '.g-ok')) + ')'); j++) await tap(set(0, j, '.g-ok'));
  await tap(set(1, 0, '.g-ok')); await reopen(); await tap('.g-strip'); await sleep(200);
  check(await ev('(() => { const e = document.querySelector(".g-set.next"); return e && e.dataset.i + "." + e.dataset.j; })()') === '2.0', 'riaperta dopo A1 non si passa a B1');
  await tap('[data-g="end"]'); await tap('[data-g="end-ok"]'); await until('!os27.gym.state().draft', 'la seduta riaperta non si chiude'); await no();
  k = await disk(); check(k.list.length === n0 + 2 && !k.draft && k.list[n0 + 1].ex[0].s.length >= 2, 'la seduta riaperta non si salva intera', k.list[n0 + 1]);

  await ev('os27.gym.close && os27.gym.close(), 1'); await sleep(450); await ev('os27.gym.open(), 1'); await sleep(200);
  await until('document.querySelectorAll(".g-plans.big .pill svg.gi, .g-plans.big .pill .g-ph").length === 4', 'le schede non hanno la loro immagine'); await look('scelta');

  // the link is over: what the Mac has goes away from the phone, what never reached it stays and the page shows it
  await tap('.g-back'); await sleep(450);
  await tap('#add'); await type('Nota mai partita'); await tap('#capture .send');
  await until('os27.state.queue.some(r => r.item.text === "Nota mai partita")', 'senza rete una nota non resta in coda');
  const online = () => ev('window.dispatchEvent(new Event("online"))'), main = () => text('#main'), kept = await ev('os27.gym.left().n'), all = (await disk()).list.length;
  check(kept > 0 && kept < all, 'servono sedute confermate e sedute che il Mac non ha', [kept, all]);
  await serverOn();
  await srv('/__link?code=503'); await ev('os27.refresh()');
  check(await kv('pair') && await kv('env') && (await disk()).list.length === all && !/abbinato/.test(await main()), 'un Worker senza i suoi token (503) fa cancellare i dati del telefono');
  await srv('/__link?code=401'); await ev('os27.refresh()'); await sleep(300);
  const over = async (when) => {
    const t = await main(), k = await disk(), old = [await kv('pair'), await kv('env'), await kv('pushSync'), await kv('focus'), await kv('gym:mac'), await ev('caches.has("os27-data")')];
    check(!old.some(Boolean), when + ': restano dati di chi usava il telefono', old.map(Boolean));
    check(k.list.length === kept && /Solo su questo telefono/.test(t) && /che il Mac non ha ancora confermato/.test(t) && /Nota mai partita/.test(t), when + ': non si vede quello che non è arrivato al Mac', [k.list.length, kept, t]);
    check(await ev('document.getElementById("voci").hidden && document.getElementById("capture").hidden && document.documentElement.scrollWidth <= innerWidth'), when + ': restano le voci in basso o la pagina sborda');
    return t;
  };
  check(/non è più abbinato/.test(await over('dopo un 401')), 'dopo un 401 la pagina non dice che il collegamento è finito');
  await tap('#sec-left [data-action="gym-sedute"]');
  await until('/solo qui: questo telefono non è collegato al Mac/.test(document.querySelector(".g-body").innerText)', 'senza collegamento le sedute dicono che il Mac le prende da solo');
  await tap('.g-back'); await sleep(450); if (await ev('document.getElementById("gym").hidden') === false) await tap('.g-back');
  await look('scollegato');
  await chromeKill(); await chromeOn(base, NOLINK);
  check(/Inquadra il QR/.test(await over('riaperta dopo un 401')), 'riaperta senza collegamento la pagina non dice cosa fare');
  // the same page as an icon of the iPhone: from there nothing can leave any more
  await ev('Object.defineProperty(navigator, "userAgent", { get: () => "iPhone" }), Object.defineProperty(navigator, "standalone", { get: () => true }), os27.gym.open(null, "sedute"), 1');
  await sleep(600); await tap('.g-back'); await sleep(450); if (await ev('document.getElementById("gym").hidden') === false) await tap('.g-back');
  check(/aggiungi la pagina alla schermata Home/.test(await main()) && /da questa icona non può più partire/.test(await main()), 'sull\'icona dell\'iPhone la pagina promette un invio che non può più partire', await main());
  await look('icona-scollegata');

  // the new code in the same browser: a link not known yet is not thrown away, then everything leaves
  await chromeKill(); await chromeOn(base + '#' + frag, NOLINK);
  await until('/riprovo tra poco/.test(document.querySelector("#main").innerText)', 'un collegamento appena fatto e non ancora riconosciuto non dice che riprova');
  check(!!(await kv('pair')), 'un collegamento appena fatto e non ancora riconosciuto si perde');
  await srv('/__link?code=0'); await online(); await until(DRAWN, 'con il nuovo collegamento la pagina non si apre');
  await until('os27.state.queue.length > 0 && os27.state.queue.every(r => r.status === "sent")', 'con il nuovo collegamento la coda non parte', 8000);
  await online(); await until('os27.gym.left().n === 0', 'con il nuovo collegamento le sedute non arrivano al Mac', 8000);
  check((await srv('/__inbox')).some((x) => x.item.text === 'Nota mai partita'), 'con il nuovo collegamento la nota non parte');
  // a link sent by somebody else, with a token the Worker does not know, takes nothing away
  const mine = (await kv('pair')).token, days = !!(await kv('env'));
  await chromeKill(); await chromeOn(base + '#p=token-di-altri.' + 'A'.repeat(43), DRAWN); await sleep(400);
  check(days && (await kv('pair')).token === mine && !!(await kv('env')) && !/abbinato/.test(await main()), 'un collegamento mandato da altri toglie quello che funziona', (await kv('pair')).token);
  await srv('/__link?code=401'); await ev('os27.refresh().then(os27.refresh)'); await sleep(300); // the first one may have started before
  const left = () => ev('(document.querySelector("#sec-left") || { innerText: "" }).innerText');
  check((await disk()).list.length === 0 && (await kv('gym:cfg')).plans.rev === 0 && !/sedut/i.test(await left()), 'con le sedute sul Mac, dopo un 401 restano sedute o schede', [(await disk()).list.length, (await kv('gym:cfg')).plans, await main()]);
  // the note was sent, but no day of the Mac has confirmed it: it stays, and leaves once more with the next link, as a new item
  check(/Nota mai partita/.test(await left()), 'dopo un 401 si perde una nota che il Mac non ha confermato', await main());
  await srv('/__link?code=0'); await chromeKill(); await chromeOn(base + '#' + frag, DRAWN);
  await until('os27.state.queue.length > 0 && os27.state.queue.every(r => r.status === "sent")', 'con un altro collegamento la nota non riparte', 8000);
  const notes = (await srv('/__inbox')).filter((x) => x.item.text === 'Nota mai partita');
  check(notes.length === 2 && notes[0].id !== notes[1].id && notes[0].item.at === notes[1].item.at, 'la nota deve ripartire una volta, con un altro id e la stessa ora', notes);
  await srv('/__applied'); await ev('os27.refresh()'); await srv('/__link?code=401'); await ev('os27.refresh().then(os27.refresh)'); await sleep(300);
  check(!(await left()), 'con tutto sul Mac, dopo un 401 resta qualcosa', await main());
}

run().catch((e) => bad.push('driver: ' + e.message)).then(async () => {
  await chromeKill(); await serverOff();
  errors.forEach((e) => bad.push('errore JS: ' + e));
  bad.forEach((b) => console.error('FALLITO: palestra: ' + b));
  process.exit(bad.length ? 1 : 0);
});
