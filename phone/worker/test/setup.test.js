// phone/setup.sh with a temporary HOME and a fake "npx" on PATH: no network, no Cloudflare account, nothing written in the repo.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const PHONE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const HOST = "os27-phone.example.workers.dev";
const KV_ID = "0123456789abcdef0123456789abcdef";

// Answers like wrangler and keeps its state in $FAKE_DIR/state.json.
const FAKE_NPX = `#!${process.execPath}
const fs = require("fs"), file = process.env.FAKE_DIR + "/state.json";
const st = JSON.parse(fs.readFileSync(file, "utf8")), args = process.argv.slice(2);
if (args[0] !== "-y" || args[1] !== "wrangler@4") { console.error("unexpected npx call"); process.exit(9); }
const cmd = args.slice(2), what = cmd.slice(0, 3).join(" ");
const save = () => fs.writeFileSync(file, JSON.stringify(st));
st.calls.push(cmd); save();
if (st.fail && cmd.join(" ").startsWith(st.fail)) { console.error("fake failure"); process.exit(1); }
if (cmd[0] === "--version") console.log("4.0.0");
else if (cmd[0] === "whoami") console.log(st.loggedIn ? "You are logged in" : "You are not authenticated. Please run \`wrangler login\`.");
else if (cmd[0] === "login") { st.loggedIn = true; save(); }
else if (what === "kv namespace list") console.log(JSON.stringify(st.namespaces, null, 2));
else if (what === "kv namespace create") { st.namespaces.push({id: "${KV_ID}", title: cmd[3]}); save(); console.log("Success!"); }
else if (what === "kv key put") { st.kv[cmd[3]] = {value: cmd[4], phone: st.secrets.PHONE_TOKEN_HASH}; save(); }
else if (cmd[0] === "deploy") {
  st.config = fs.readFileSync(cmd[cmd.indexOf("--config") + 1], "utf8"); save();
  const out = [{type: "wrangler-session", version: 1}, {type: "deploy", version: 1, targets: st.targets}];
  fs.appendFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH, out.map(o => JSON.stringify(o)).join("\\n") + "\\n");
} else if (what.startsWith("secret put")) { st.secrets[cmd[2]] = fs.readFileSync(0, "utf8"); save(); }
else if (what.startsWith("secret list")) console.log(JSON.stringify(Object.keys(st.secrets).map(name => ({name, type: "secret_text"}))));
else { console.error("unknown command " + cmd.join(" ")); process.exit(9); }
`;

function sandbox(t, state = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "os27-setup-test-"));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const phone = path.join(dir, "clone", "phone"), bin = path.join(dir, "bin"), home = path.join(dir, "home");
  for (const d of [path.join(phone, "worker", "scripts"), bin, home]) fs.mkdirSync(d, {recursive: true});
  for (const f of ["setup.sh", "worker/wrangler.toml", "worker/scripts/vapid-secrets.mjs"]) fs.copyFileSync(path.join(PHONE, f), path.join(phone, f));
  fs.writeFileSync(path.join(bin, "npx"), FAKE_NPX, {mode: 0o755});
  const stateFile = path.join(dir, "state.json");
  const box = {
    file: path.join(home, ".config", "os27", "phone.json"),
    local: path.join(phone, "worker", "wrangler.local.toml"),
    state: () => JSON.parse(fs.readFileSync(stateFile, "utf8")),
    set: patch => fs.writeFileSync(stateFile, JSON.stringify({...box.state(), ...patch})),
    json: () => JSON.parse(fs.readFileSync(box.file, "utf8")),
    calls: () => box.state().calls.map(c => c.join(" ")),
    run(args = [], input = "") {
      box.set({calls: []});
      const env = {PATH: [bin, path.dirname(process.execPath), "/usr/bin", "/bin"].join(":"), HOME: home, TMPDIR: dir, FAKE_DIR: dir, TZ: "America/New_York"};
      const r = spawnSync(path.join(phone, "setup.sh"), args, {env, input, encoding: "utf8"});
      return {status: r.status, out: r.stdout + r.stderr};
    }
  };
  fs.writeFileSync(stateFile, JSON.stringify({loggedIn: true, namespaces: [], secrets: {}, kv: {}, targets: ["https://" + HOST, "schedule: */5 * * * *"], calls: [], ...state}));
  return box;
}
const sha = s => createHash("sha256").update(s).digest("hex");
const mode = f => (fs.statSync(f).mode & 0o777).toString(8);
function noSecretsIn(text, box) {
  const o = box.json(), st = box.state();
  for (const v of [o.macToken, o.phoneToken, o.syncKey, sha(o.macToken), sha(o.phoneToken), st.secrets.VAPID_PRIVATE]) assert.ok(!text.includes(v), "a secret was printed");
}

test("first installation: namespace, configuration, deploy, secrets and phone.json", t => {
  const box = sandbox(t), r = box.run([], "y\n");
  assert.equal(r.status, 0, r.out);
  const o = box.json(), st = box.state();
  assert.deepEqual(Object.keys(o).sort(), ["created", "host", "macToken", "phoneToken", "syncKey", "v"]);
  assert.equal(o.host, HOST);
  for (const k of ["macToken", "phoneToken", "syncKey"]) assert.match(o[k], /^[A-Za-z0-9_-]{43}$/);
  assert.equal(new Set([o.macToken, o.phoneToken, o.syncKey]).size, 3);
  assert.equal(mode(box.file), "600");
  assert.equal(mode(path.dirname(box.file)), "700");
  assert.deepEqual(fs.readdirSync(path.dirname(box.file)), ["phone.json"]);

  assert.deepEqual(st.namespaces.map(n => n.title), ["os27-phone-KV"]);
  assert.match(st.config, /^name = "os27-phone"$/m);
  assert.ok(st.config.includes(`id = "${KV_ID}"`) && !st.config.includes("KV_NAMESPACE_ID"));
  assert.match(st.config, /^TIME_ZONE = "America\/New_York"/m);
  assert.equal(fs.readFileSync(box.local, "utf8"), st.config);

  assert.equal(st.secrets.MAC_TOKEN_HASH, sha(o.macToken));
  assert.equal(st.secrets.PHONE_TOKEN_HASH, sha(o.phoneToken));
  assert.equal(st.secrets.VAPID_SUBJECT, "https://" + HOST);
  assert.equal(Buffer.from(st.secrets.VAPID_PUBLIC, "base64url").length, 65);
  assert.equal(Buffer.from(st.secrets.VAPID_PRIVATE, "base64url").length, 32);
  noSecretsIn(r.out + box.calls().join("\n"), box);
  assert.ok(!Object.values(st.secrets).includes(o.syncKey), "the encryption key never reaches the Worker");
  assert.ok(box.calls().filter(c => /^(deploy|secret)/.test(c)).every(c => c.endsWith("--config wrangler.local.toml")));
});

test("without a yes nothing is created", t => {
  for (const answer of ["", "\n", "n\n", "maybe\n"]) {
    const box = sandbox(t), r = box.run([], answer);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /Nothing was created/);
    assert.ok(!fs.existsSync(box.file) && !fs.existsSync(box.local));
    assert.ok(box.calls().every(c => /^(--version|whoami)/.test(c)), box.calls().join(" | "));
  }
});

test("second run: same tokens, same namespace; the deploy asks again", t => {
  const box = sandbox(t);
  assert.equal(box.run([], "y\n").status, 0);
  const before = box.json(), keys = box.state().secrets.VAPID_PRIVATE;
  let r = box.run([], "n\n");
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(box.json(), before);
  assert.ok(!box.calls().some(c => c.startsWith("deploy") || c.startsWith("kv")));
  assert.equal(box.state().secrets.MAC_TOKEN_HASH, sha(before.macToken));
  r = box.run([], "y\n");
  assert.equal(r.status, 0, r.out);
  assert.ok(box.calls().some(c => c.startsWith("deploy")));
  assert.deepEqual(box.json(), before);
  assert.equal(box.state().secrets.VAPID_PRIVATE, keys);
  assert.equal(box.state().namespaces.length, 1);
});

test("--reset: new tokens and key, same address, no deploy", t => {
  const box = sandbox(t);
  box.run([], "y\n");
  const before = box.json(), keys = box.state().secrets.VAPID_PRIVATE, r = box.run(["--reset"]);
  assert.equal(r.status, 0, r.out);
  const after = box.json();
  for (const k of ["macToken", "phoneToken", "syncKey"]) assert.notEqual(after[k], before[k]);
  assert.equal(after.host, HOST);
  assert.equal(mode(box.file), "600");
  assert.equal(box.state().secrets.MAC_TOKEN_HASH, sha(after.macToken));
  assert.equal(box.state().secrets.PHONE_TOKEN_HASH, sha(after.phoneToken));
  assert.equal(box.state().secrets.VAPID_PRIVATE, keys);
  assert.ok(!box.calls().some(c => c.startsWith("deploy")));
  noSecretsIn(r.out, box);
});

test("--reset: the phone linked before gets no more notices", t => {
  const box = sandbox(t);
  box.run([], "y\n");
  assert.deepEqual(box.state().kv, {}, "a first installation has no addresses to remove");
  box.set({kv: {"push:subs": {value: "[{}]"}}});
  for (const args of [[], ["--new-push-keys"]]) {
    box.run(args, "n\n");
    assert.equal(box.state().kv["push:subs"].value, "[{}]", "only --reset empties the list");
  }
  let r = box.run(["--reset"]);
  assert.equal(r.status, 0, r.out);
  // the new token was already set, so the old phone could not subscribe again; without --remote wrangler writes on this Mac
  assert.deepEqual(box.state().kv, {"push:subs": {value: "[]", phone: sha(box.json().phoneToken)}});
  assert.ok(box.calls().includes("kv key put push:subs [] --binding KV --remote --config wrangler.local.toml"));

  box.set({fail: "kv key put"});
  r = box.run(["--reset"]);
  assert.equal(r.status, 1);
  assert.match(r.out, /can still get notices.*--reset again/);
});

test("--new-push-keys changes only the keys of the notices", t => {
  const box = sandbox(t);
  box.run([], "y\n");
  const before = box.json(), keys = box.state().secrets.VAPID_PRIVATE, r = box.run(["--new-push-keys"]);
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(box.json(), before);
  assert.notEqual(box.state().secrets.VAPID_PRIVATE, keys);
});

test("a namespace that is already there is used again", t => {
  const box = sandbox(t, {namespaces: [{id: "f".repeat(32), title: "other"}, {id: "a".repeat(32), title: "os27-phone-KV"}]});
  const r = box.run([], "y\n");
  assert.equal(r.status, 0, r.out);
  assert.ok(!box.calls().some(c => c.startsWith("kv namespace create")));
  assert.ok(box.state().config.includes(`id = "${"a".repeat(32)}"`));
});

test("login: offered when it is missing", t => {
  let box = sandbox(t, {loggedIn: false}), r = box.run([], "y\ny\n");
  assert.equal(r.status, 0, r.out);
  assert.ok(box.calls().includes("login") && fs.existsSync(box.file));
  box = sandbox(t, {loggedIn: false}); r = box.run([], "n\n");
  assert.equal(r.status, 1);
  assert.ok(!box.calls().includes("login") && !fs.existsSync(box.file));
});

test("a failed deploy leaves no phone.json; the next run goes on from there", t => {
  const box = sandbox(t, {fail: "deploy"});
  let r = box.run([], "y\n");
  assert.equal(r.status, 1);
  assert.match(r.out, /was not published/);
  assert.ok(!fs.existsSync(box.file) && fs.existsSync(box.local));
  box.set({fail: null});
  r = box.run([], "y\n");
  assert.equal(r.status, 0, r.out);
  assert.equal(box.state().namespaces.length, 1);
  assert.equal(box.json().host, HOST);
});

test("a failed secret stops with an error; running again sets the same tokens", t => {
  const box = sandbox(t, {fail: "secret put PHONE_TOKEN_HASH"});
  let r = box.run([], "y\n");
  assert.equal(r.status, 1);
  assert.match(r.out, /PHONE_TOKEN_HASH/);
  const o = box.json();
  noSecretsIn(r.out, {json: () => o, state: () => ({secrets: {VAPID_PRIVATE: "none yet"}})});
  box.set({fail: null});
  r = box.run([], "n\n");
  assert.equal(r.status, 0, r.out);
  assert.equal(box.json().phoneToken, o.phoneToken);
  assert.equal(box.state().secrets.PHONE_TOKEN_HASH, sha(o.phoneToken));
  assert.ok(box.state().secrets.VAPID_SUBJECT);
});

test("address: a custom domain comes before workers.dev", t => {
  const box = sandbox(t, {targets: ["app.example.com (custom domain)", "https://" + HOST]}), r = box.run([], "y\n");
  assert.equal(r.status, 0, r.out);
  assert.equal(box.json().host, "app.example.com");
  assert.equal(box.state().secrets.VAPID_SUBJECT, "https://app.example.com");
});

test("address: asked when wrangler gives none, refused when it is not one", t => {
  let box = sandbox(t, {targets: ["app.example.com/* (zone name: example.com)"]}), r = box.run([], "y\nhttps://app.example.com/\n");
  assert.equal(r.status, 0, r.out);
  assert.equal(box.json().host, "app.example.com");
  box = sandbox(t, {targets: []}); r = box.run([], "y\nnot an address\n");
  assert.equal(r.status, 1);
  assert.ok(!fs.existsSync(box.file));
});

test("an unknown option is refused before doing anything", t => {
  const box = sandbox(t), r = box.run(["--force"]);
  assert.equal(r.status, 2);
  assert.match(r.out, /Usage/);
  assert.deepEqual(box.calls(), []);
});
