#!/usr/bin/env node
// Opens a page in headless Chrome as a 390x844 phone, waits for the result of pwa-test.js and writes it as JSON.
// Usage: pwa-drive.js <chrome> <profile folder> <url> <result.json> [screenshot.png]   GRANT_NOTIFY=1 allows notifications
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const fs = require('fs');
const path = require('path');

const [CHROME, PROFILE, URL_, OUT, SHOT] = process.argv.slice(2);
const W = 390, H = 844;
// macOS looks for the keychain in HOME: with a temporary HOME it would open a "keychain not found" window, so Chrome gets the real one.
const ENV = Object.assign({}, process.env, { HOME: os.userInfo().homedir });
delete ENV.CFFIXED_USER_HOME;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(PROFILE, { recursive: true });
  // MacAppCodeSignClone off: when killed, Chrome would leave a copy of itself (1342 files) until the Mac restarts
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--disable-features=MacAppCodeSignClone', '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + W + ',' + H,
    'about:blank'], { stdio: 'ignore', env: ENV });
  const errors = [];
  let ws = null;
  try {
    const portFile = path.join(PROFILE, 'DevToolsActivePort');
    let port = null;
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(100);
      if (fs.existsSync(portFile)) port = +fs.readFileSync(portFile, 'utf8').split('\n')[0] || null;
    }
    if (!port) throw new Error('Chrome non apre la porta di DevTools');
    let target = null;
    for (let i = 0; i < 50 && !target; i++) {
      const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      target = list.find((t) => t.type === 'page');
      if (!target) await sleep(100);
    }
    if (!target) throw new Error('nessuna pagina in Chrome');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('websocket')); });
    let seq = 0;
    const waiting = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push('eccezione: ' + ((d.exception && d.exception.description) || d.text));
      }
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && m.params.entry.source !== 'network') {
        errors.push('console: ' + m.params.entry.text);
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        errors.push('console.error: ' + m.params.args.map((a) => a.value || a.description).join(' '));
      }
    };
    const send = (method, params) => new Promise((res, rej) => {
      const id = ++seq;
      waiting.set(id, (m) => (m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result)));
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');

    if (process.env.GRANT_NOTIFY) {
      await send('Browser.grantPermissions', { origin: new URL(URL_).origin, permissions: ['notifications'] })
        .catch((e) => errors.push('permesso notifiche: ' + e.message));
    }
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
    // without this a page in the background never has the focus
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Page.navigate', { url: URL_ });
    let result = null;
    for (let i = 0; i < 200 && !result; i++) {
      await sleep(100);
      const r = await send('Runtime.evaluate', {
        expression: 'document.getElementById("__result") ? document.getElementById("__result").textContent : ""', returnByValue: true });
      if (r.result && r.result.value) result = JSON.parse(r.result.value);
    }
    if (!result) result = { errors: [], checks: {}, timeout: true };
    result.errors = (result.errors || []).concat(errors);
    if (SHOT) {
      await sleep(300);
      const s = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(SHOT, Buffer.from(s.data, 'base64'));
      // the whole page too
      const m = await send('Page.getLayoutMetrics');
      const hh = Math.ceil(m.cssContentSize.height);
      const f = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: hh, scale: 1 } });
      fs.writeFileSync(SHOT.replace(/\.png$/, '') + '-tutta.png', Buffer.from(f.data, 'base64'));
    }
    fs.writeFileSync(OUT, JSON.stringify(result));
  } finally {
    try { if (ws) ws.close(); } catch (e) { /* already closed */ }
    chrome.kill('SIGTERM');
  }
}

main().catch((e) => {
  fs.writeFileSync(OUT, JSON.stringify({ errors: ['driver: ' + e.message], checks: {} }));
  process.exitCode = 1;
});
