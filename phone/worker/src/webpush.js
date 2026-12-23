// Web Push with no dependencies: VAPID (RFC 8292, ES256 token) and aes128gcm encryption (RFC 8291), on top of WebCrypto.
const enc = new TextEncoder();

export function b64urlEncode(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Accepts base64url and plain base64, with or without padding.
export function b64urlDecode(str) {
  let s = String(str).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  s += "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function concat(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) { out.set(a, off); off += a.length; }
  return out;
}

function pointToJwk(publicB64u) {
  const raw = b64urlDecode(publicB64u);
  if (raw.length !== 65 || raw[0] !== 4) throw new Error("bad P-256 public key");
  return {kty: "EC", crv: "P-256", x: b64urlEncode(raw.subarray(1, 33)), y: b64urlEncode(raw.subarray(33, 65))};
}

export async function importVapidPrivate(publicB64u, privateB64u) {
  const d = b64urlDecode(privateB64u);
  if (d.length !== 32) throw new Error("bad VAPID private key");
  const jwk = {...pointToJwk(publicB64u), d: b64urlEncode(d)};
  return crypto.subtle.importKey("jwk", jwk, {name: "ECDSA", namedCurve: "P-256"}, false, ["sign"]);
}

export async function importEcdhPrivate(publicB64u, privateB64u) {
  const jwk = {...pointToJwk(publicB64u), d: b64urlEncode(b64urlDecode(privateB64u))};
  return crypto.subtle.importKey("jwk", jwk, {name: "ECDH", namedCurve: "P-256"}, false, ["deriveBits"]);
}

export async function vapidHeaders({endpoint, publicKey, privateKey, subject, nowSec}) {
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  const header = b64urlEncode(enc.encode(JSON.stringify({typ: "JWT", alg: "ES256"})));
  const claims = b64urlEncode(enc.encode(JSON.stringify({aud: new URL(endpoint).origin, exp: now + 12 * 3600, sub: subject})));
  const data = header + "." + claims;
  const key = await importVapidPrivate(publicKey, privateKey);
  const sig = await crypto.subtle.sign({name: "ECDSA", hash: "SHA-256"}, key, enc.encode(data));
  return {Authorization: `vapid t=${data}.${b64urlEncode(sig)}, k=${publicKey}`};
}

async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

// One record, no extra padding. Salt and server keys can be passed in to check the test vectors of the RFC.
export async function encryptPayload({plaintext, uaPublic, authSecret, salt, asPrivateKey, asPublicRaw, rs = 4096}) {
  const ua = b64urlDecode(uaPublic);
  const auth = b64urlDecode(authSecret);
  const s = salt ?? crypto.getRandomValues(new Uint8Array(16));
  if (s.length !== 16) throw new Error("salt must be 16 bytes");
  if (!asPrivateKey || !asPublicRaw) {
    const pair = await crypto.subtle.generateKey({name: "ECDH", namedCurve: "P-256"}, true, ["deriveBits"]);
    asPrivateKey = pair.privateKey;
    asPublicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  }
  const uaKey = await crypto.subtle.importKey("raw", ua, {name: "ECDH", namedCurve: "P-256"}, true, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({name: "ECDH", public: uaKey}, asPrivateKey, 256));

  const prkKey = await hmac(auth, ecdhSecret);
  const keyInfo = concat(enc.encode("WebPush: info"), [0], ua, asPublicRaw);
  const ikm = await hmac(prkKey, concat(keyInfo, [1]));
  const prk = await hmac(s, ikm);
  const cek = (await hmac(prk, concat(enc.encode("Content-Encoding: aes128gcm"), [0, 1]))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode("Content-Encoding: nonce"), [0, 1]))).slice(0, 12);

  const pt = typeof plaintext === "string" ? enc.encode(plaintext) : plaintext;
  const record = concat(pt, [2]);
  if (record.length + 16 > rs) throw new Error("payload too large");
  const cekKey = await crypto.subtle.importKey("raw", cek, {name: "AES-GCM"}, false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv: nonce}, cekKey, record));

  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, rs, false);
  const header = concat(s, rsBytes, [asPublicRaw.length], asPublicRaw);
  return {body: concat(header, ct), debug: {ecdhSecret, prkKey, keyInfo, ikm, prk, cek, nonce}};
}

// subscription: {endpoint, keys: {p256dh, auth}}; vapid: {publicKey, privateKey, subject}. "gone" = the subscription no
// longer exists and can be deleted.
export async function sendPush({subscription, payload, vapid, ttl = 86400, urgency = "normal", fetchImpl = fetch}) {
  const auth = await vapidHeaders({endpoint: subscription.endpoint, ...vapid});
  const {body} = await encryptPayload({
    plaintext: JSON.stringify(payload),
    uaPublic: subscription.keys.p256dh,
    authSecret: subscription.keys.auth
  });
  const res = await fetchImpl(subscription.endpoint, {
    method: "POST",
    headers: {
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "TTL": String(ttl),
      "Urgency": urgency,
      ...auth
    },
    body
  });
  return {ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410};
}
