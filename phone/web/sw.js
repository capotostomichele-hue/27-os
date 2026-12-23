// Service worker of the 27 OS phone app: files and last briefing available offline, and Web Push notices.
// Change VERSION at every release: phones that already have the app replace their copy of the files.
const VERSION = '1';
const CACHE_SHELL = 'os27-shell-' + VERSION;
const CACHE_DATA = 'os27-data';
const CACHE_PHOTOS = 'os27-photos-1';
const BRIEFING_KEY = '/api/briefing';

// '/' and not '/index.html': Cloudflare redirects the second one, and a page cannot be answered with a redirect.
const SHELL_FILES = [
  '/',
  '/app.js',
  '/sky.js',
  '/icon-data.js',
  '/gym-photos.js',
  '/gym-catalog.js',
  '/gym.js',
  '/gym-ui.js',
  '/run.js',
  '/motion.js',
  '/ask.js',
  '/styles.css',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_SHELL)
      .then((cache) => cache.addAll(SHELL_FILES.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('os27-shell-') && k !== CACHE_SHELL).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === BRIEFING_KEY) {
    event.respondWith(handleBriefing(request));
    return;
  }

  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (url.pathname.startsWith('/ex/')) {
    event.respondWith(handlePhoto(request));
    return;
  }
  event.respondWith(handleAsset(request));
});

// The photos of the exercises never change: once seen they stay, also offline.
async function handlePhoto(request) {
  const cache = await caches.open(CACHE_PHOTOS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

// Network first, then the last briefing saved (still encrypted: the key is only in IndexedDB).
async function handleBriefing(request) {
  const cache = await caches.open(CACHE_DATA);
  let response = null;
  try {
    response = await fetch(request, { cache: 'no-store' });
  } catch (e) {
    response = null;
  }
  if (response && response.ok) {
    await cache.put(BRIEFING_KEY, response.clone());
    return response;
  }
  // 401: the phone is no longer linked, so the saved copy goes away here too (the page deletes its own, see unlink in app.js)
  if (response && response.status === 401) await cache.delete(BRIEFING_KEY);
  // an answer of the Worker goes through as it is; the saved copy is only for when it is not reachable or broken
  if (response && response.status < 500) return response;
  const cached = await cache.match(BRIEFING_KEY);
  if (cached) {
    // the header tells the page that this is the saved copy
    const body = await cached.text();
    return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json', 'X-OS27-Cache': '1' } });
  }
  return response || new Response('{"error":"offline"}', { status: 503, headers: { 'Content-Type': 'application/json' } });
}

// Page and files: network first, the saved copy without a connection.
async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    if (response.ok) return response;
    const cached = await caches.match('/', { cacheName: CACHE_SHELL });
    return cached || response;
  } catch (e) {
    const cached = await caches.match('/', { cacheName: CACHE_SHELL });
    if (cached) return cached;
    throw e;
  }
}

async function handleAsset(request) {
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) {
      const url = new URL(request.url);
      if (SHELL_FILES.indexOf(url.pathname) >= 0) {
        const cache = await caches.open(CACHE_SHELL);
        await cache.put(url.pathname, response.clone());
      }
      return response;
    }
    const cached = await caches.match(request, { cacheName: CACHE_SHELL, ignoreSearch: true });
    return cached || response;
  } catch (e) {
    const cached = await caches.match(request, { cacheName: CACHE_SHELL, ignoreSearch: true });
    if (cached) return cached;
    throw e;
  }
}

// A notice from the Mac arrives encrypted with the key of the link. If it cannot be opened (phone no longer linked, new key)
// a generic text is shown, because iOS wants every push to show something.
async function macNotice(data) {
  const pair = await storedPair();
  if (!pair) throw new Error('pair');
  const key = pair.key || await crypto.subtle.importKey('raw', pair.raw, { name: 'AES-GCM' }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64uToBytes(data.iv) }, key, b64uToBytes(data.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

function showNotice(title, body, kind) {
  return self.registration.showNotification(title, {
    body: body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    // one tag for each kind: a notice replaces only the previous one of the same kind
    tag: kind ? 'os27-' + kind : 'os27',
    renotify: true
  });
}

self.addEventListener('push', (event) => {
  let title = '27 OS';
  let body = 'Il briefing di oggi è pronto';
  let kind = '';
  if (event.data) {
    try {
      const data = event.data.json();
      if (data && data.kind === 'mac') {
        event.waitUntil(macNotice(data).then(
          (n) => showNotice(String(n.title), String(n.body || ''), /^(?:[a-z0-9-]{1,20}|blk:[A-Za-z0-9_-]{1,64})$/.test(n.id) ? n.id : 'mac'),
          () => showNotice('27 OS', 'C\'è un avviso dal Mac.', 'mac')));
        return;
      }
      if (data && typeof data.title === 'string') title = data.title;
      if (data && typeof data.body === 'string') body = data.body;
      if (data && typeof data.kind === 'string' && /^[a-z]{1,20}$/.test(data.kind)) kind = data.kind;
    } catch (e) {
      const text = event.data.text();
      if (text) body = text;
    }
  }
  event.waitUntil(showNotice(title, body, kind));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // if the app is already open, tell it which notice was touched (its id is in the tag)
  const notice = String(event.notification.tag || '').replace(/^os27-?/, '');
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const win = list.find((c) => 'focus' in c);
      if (!win) return self.clients.openWindow('/');
      win.postMessage({ notice: notice });
      return win.focus();
    })
  );
});

function storedToken() { return storedPair().then((p) => p && p.token || null); }
function storedPair() {
  return new Promise((resolve) => {
    const req = indexedDB.open('os27');
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('kv')) { d.close(); resolve(null); return; }
      const get = d.transaction('kv', 'readonly').objectStore('kv').get('pair');
      get.onsuccess = () => { d.close(); resolve(get.result || null); };
      get.onerror = () => { d.close(); resolve(null); };
    };
  });
}

function b64uToBytes(s) {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

// The browser replaced the subscription: make a new one and send it to the Worker. Safari does not send this event, there
// app.js checks the subscription every time it opens.
async function resubscribe(event) {
  const token = await storedToken();
  if (!token) return;
  let sub = event.newSubscription;
  if (!sub) {
    // the key of the Worker, not the one of the old subscription: it may have changed (setup.sh --new-push-keys)
    const r = await fetch('/api/push/vapid', { cache: 'no-store' });
    const j = r.ok ? await r.json() : null;
    if (!j || !j.key) return;
    sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(j.key) });
  }
  await fetch('/api/push/subscribe', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(sub.toJSON())
  });
}

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(resubscribe(event).catch(() => {}));
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});
