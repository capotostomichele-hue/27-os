

(function (root) {
  'use strict';
  function subtle() {
    var c = (root && root.crypto) || (typeof crypto !== 'undefined' ? crypto : null);
    if (!c || !c.subtle) throw new Error('WebCrypto non disponibile');
    return c;
  }
  function b64uToBytes(s) {
    s = String(s || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('base64');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64u(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function importKey(b64) {
    return Promise.resolve().then(function () {
      var raw = b64uToBytes(b64);
      if (raw.length !== 32) throw new Error('chiave');
      return subtle().subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']).then(function (k) {
        raw.fill(0);
        return k;
      });
    });
  }

  function encrypt(key, obj, ivForTest) {
    return Promise.resolve().then(function () {
      var c = subtle(), iv = ivForTest ? new Uint8Array(ivForTest) : c.getRandomValues(new Uint8Array(12));
      return c.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj)))
        .then(function (ct) { return { iv: bytesToB64u(iv), ct: bytesToB64u(ct) }; });
    });
  }

  function decrypt(key, env) {
    return Promise.resolve().then(function () {
      if (!env || typeof env.iv !== 'string' || typeof env.ct !== 'string') throw new Error('busta');
      var iv = b64uToBytes(env.iv);
      if (iv.length !== 12) throw new Error('iv');
      return subtle().subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, b64uToBytes(env.ct));
    }).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }

  function briefingEnvelope(key, briefing, nowMs, notify) {
    return encrypt(key, briefing).then(function (e) {
      var o = { v: 1, iv: e.iv, ct: e.ct, ts: typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now() };
      if (notify === true) o.notify = true;
      return o;
    });
  }
  var PHC = { b64uToBytes: b64uToBytes, bytesToB64u: bytesToB64u, importKey: importKey, encrypt: encrypt, decrypt: decrypt,
    briefingEnvelope: briefingEnvelope };
  if (typeof module !== 'undefined' && module.exports) module.exports = PHC;
  if (root) root.PHC = PHC;
})(typeof window !== 'undefined' ? window : null);
