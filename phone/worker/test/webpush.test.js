// Web Push: test vectors of RFC 8291 (section 5 and appendix A), VAPID signature, sending.
import {test} from "node:test";
import assert from "node:assert/strict";
import {
  b64urlEncode as enc, b64urlDecode as dec, concat, encryptPayload, importEcdhPrivate, vapidHeaders, sendPush
} from "../src/webpush.js";

const V = {
  plaintext: "When I grow up, I want to be a watermelon",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  ecdhSecret: "kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs",
  prkKey: "Snr3JMxaHVDXHWJn5wdC52WjpCtd2EIEGBykDcZW32k",
  keyInfo: "V2ViUHVzaDogaW5mbwAEJXGyvs3942BVGq8e0PTNNmwRzr5VX4m8t7GGpTM5FzFo7OLr4BhZe9MEebhuPI-OztV3" +
    "ylkYfpJGmQ22ggCLDgT-M_SrDepxkU21WCP3O1SUj0EwbZIHMtu5pZpTKGSCIA5Zent7wmC6HCJ5mFgJkuk5cwAvMBKiiujwa7t45ewP",
  ikm: "S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg",
  prk: "09_eUZGrsvxChDCGRCdkLiDXrReGOEVeSCdCcPBSJSc",
  cek: "oIhVW04MRdy2XN9CiKLxTg",
  nonce: "4h_95klXJ5E_qnoN",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml" +
    "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT" +
    "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
};

test("RFC 8291, section 5: key derivation and encrypted body", async () => {
  const {body, debug} = await encryptPayload({
    plaintext: V.plaintext, uaPublic: V.uaPublic, authSecret: V.auth, salt: dec(V.salt),
    asPrivateKey: await importEcdhPrivate(V.asPublic, V.asPrivate), asPublicRaw: dec(V.asPublic)
  });
  assert.equal(enc(debug.ecdhSecret), V.ecdhSecret);
  assert.equal(enc(debug.prkKey), V.prkKey);
  assert.equal(enc(debug.keyInfo), V.keyInfo);
  assert.equal(enc(debug.ikm), V.ikm);
  assert.equal(enc(debug.prk), V.prk);
  assert.equal(enc(debug.cek), V.cek);
  assert.equal(enc(debug.nonce), V.nonce);
  // the example says Content-Length 145, but its base64 body (192 characters) is 144 bytes long
  assert.equal(body.length, dec(V.body).length);
  assert.equal(body.length, 144);
  assert.equal(enc(body), V.body);
});

// the phone side (RFC 8291, section 3.4), to check the encryption with a random salt and random keys
async function decryptAsUA(body, uaPublic, uaPrivate, authSecret) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const idlen = body[20];
  const asPub = body.slice(21, 21 + idlen);
  const ct = body.slice(21 + idlen);
  const priv = await importEcdhPrivate(uaPublic, uaPrivate);
  const asKey = await crypto.subtle.importKey("raw", asPub, {name: "ECDH", namedCurve: "P-256"}, true, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({name: "ECDH", public: asKey}, priv, 256));
  const hmac = async (k, d) => new Uint8Array(await crypto.subtle.sign("HMAC",
    await crypto.subtle.importKey("raw", k, {name: "HMAC", hash: "SHA-256"}, false, ["sign"]), d));
  const te = new TextEncoder();
  const prkKey = await hmac(dec(authSecret), ecdh);
  const ikm = await hmac(prkKey, concat(te.encode("WebPush: info"), [0], dec(uaPublic), asPub, [1]));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(te.encode("Content-Encoding: aes128gcm"), [0, 1]))).slice(0, 16);
  const nonce = (await hmac(prk, concat(te.encode("Content-Encoding: nonce"), [0, 1]))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const rec = new Uint8Array(await crypto.subtle.decrypt({name: "AES-GCM", iv: nonce}, key, ct));
  assert.equal(rec[rec.length - 1], 2);
  return {rs, text: new TextDecoder().decode(rec.slice(0, -1))};
}

test("random salt and keys: the phone can decrypt", async () => {
  const a = await encryptPayload({plaintext: "ciao", uaPublic: V.uaPublic, authSecret: V.auth});
  const b = await encryptPayload({plaintext: "ciao", uaPublic: V.uaPublic, authSecret: V.auth});
  assert.notEqual(enc(a.body), enc(b.body));
  const out = await decryptAsUA(a.body, V.uaPublic, V.uaPrivate, V.auth);
  assert.deepEqual(out, {rs: 4096, text: "ciao"});
  await assert.rejects(encryptPayload({plaintext: "x".repeat(5000), uaPublic: V.uaPublic, authSecret: V.auth}));
});

async function makeVapid() {
  const pair = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return {publicKey: enc(raw), privateKey: jwk.d, verifyKey: pair.publicKey};
}

test("VAPID: an ES256 token that the public key verifies", async () => {
  const v = await makeVapid();
  const subject = "https://phone.example.org";
  const {Authorization} = await vapidHeaders({
    endpoint: "https://web.push.apple.com/QGx/abc?x=1", publicKey: v.publicKey, privateKey: v.privateKey, subject, nowSec: 1000
  });
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(Authorization);
  assert.ok(m, Authorization.slice(0, 20));
  assert.equal(m[4], v.publicKey);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(dec(m[1]))), {typ: "JWT", alg: "ES256"});
  assert.deepEqual(JSON.parse(new TextDecoder().decode(dec(m[2]))),
    {aud: "https://web.push.apple.com", exp: 1000 + 12 * 3600, sub: subject});
  const sig = dec(m[3]);
  assert.equal(sig.length, 64);
  const ok = await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, v.verifyKey, sig,
    new TextEncoder().encode(m[1] + "." + m[2]));
  assert.equal(ok, true);
});

test("sendPush: headers, and a body the phone can decrypt", async () => {
  const v = await makeVapid();
  let seen;
  const fetchImpl = async (url, init) => { seen = {url, init}; return new Response(null, {status: 201}); };
  const sub = {endpoint: "https://fcm.googleapis.com/fcm/send/xyz", keys: {p256dh: V.uaPublic, auth: V.auth}};
  const r = await sendPush({subscription: sub, payload: {title: "27 OS", body: "prova"},
    vapid: {publicKey: v.publicKey, privateKey: v.privateKey, subject: "https://example.org/"}, ttl: 60, urgency: "high", fetchImpl});
  assert.deepEqual(r, {ok: true, status: 201, gone: false});
  assert.equal(seen.url, sub.endpoint);
  assert.equal(seen.init.method, "POST");
  assert.equal(seen.init.headers["Content-Encoding"], "aes128gcm");
  assert.equal(seen.init.headers.TTL, "60");
  assert.equal(seen.init.headers.Urgency, "high");
  assert.match(seen.init.headers.Authorization, /^vapid t=.+, k=/);
  const out = await decryptAsUA(seen.init.body, V.uaPublic, V.uaPrivate, V.auth);
  assert.deepEqual(JSON.parse(out.text), {title: "27 OS", body: "prova"});
  const gone = await sendPush({subscription: sub, payload: {}, vapid: {publicKey: v.publicKey, privateKey: v.privateKey, subject: "x"},
    fetchImpl: async () => new Response(null, {status: 410})});
  assert.deepEqual(gone, {ok: false, status: 410, gone: true});
});

