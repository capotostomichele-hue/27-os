// setup.sh with a temporary HOME and a fake "npx" on PATH: no network, no Cloudflare or Strava account, nothing written in the repo.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const WORKER = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "os27-strava.example.workers.dev";
const KV_ID = "0123456789abcdef0123456789abcdef";
const APP = "12345\n" + "ab".repeat(20) + "\n";   // Client ID and Client Secret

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
else if (cmd[0] === "deploy") {
  st.config = fs.readFileSync(cmd[cmd.indexOf("--config") + 1], "utf8"); save();
  const out = [{type: "wrangler-session", version: 1}, {type: "deploy", version: 1, targets: ["https://${HOST}"]}];
  fs.appendFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH, out.map(o => JSON.stringify(o)).join("\\n") + "\\n");
} else if (what.startsWith("secret put")) { st.secrets[cmd[2]] = fs.readFileSync(0, "utf8"); save(); }
else if (what.startsWith("secret list")) console.log(JSON.stringify(Object.keys(st.secrets).map(name => ({name, type: "secret_text"}))));
else { console.error("unknown command " + cmd.join(" ")); process.exit(9); }
`;

function sandbox(t, state = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "os27-setup-test-"));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const clone = path.join(dir, "strava-worker"), bin = path.join(dir, "bin"), home = path.join(dir, "home");
  for (const d of [clone, bin, home]) fs.mkdirSync(d);
  for (const f of ["setup.sh", "wrangler.toml"]) fs.copyFileSync(path.join(WORKER, f), path.join(clone, f));
  fs.writeFileSync(path.join(bin, "npx"), FAKE_NPX, {mode: 0o755});
  const stateFile = path.join(dir, "state.json");
  const box = {
    file: path.join(home, ".config", "os27", "strava.json"),
    local: path.join(clone, "wrangler.local.toml"),
    state: () => JSON.parse(fs.readFileSync(stateFile, "utf8")),
    set: patch => fs.writeFileSync(stateFile, JSON.stringify({...box.state(), ...patch})),
    json: () => JSON.parse(fs.readFileSync(box.file, "utf8")),
    calls: () => box.state().calls.map(c => c.join(" ")),
    run(args = [], input = "") {
      box.set({calls: []});
      const env = {PATH: [bin, path.dirname(process.execPath), "/usr/bin", "/bin"].join(":"), HOME: home, TMPDIR: dir, FAKE_DIR: dir};
      const r = spawnSync(path.join(clone, "setup.sh"), args, {env, input, encoding: "utf8"});
      return {status: r.status, out: r.stdout + r.stderr};
    }
  };
  fs.writeFileSync(stateFile, JSON.stringify({loggedIn: true, namespaces: [], secrets: {}, calls: [], ...state}));
  return box;
}
const mode = f => (fs.statSync(f).mode & 0o777).toString(8);
const noSecretsIn = (text, box) => { for (const v of [box.state().secrets.APP_KEY, box.state().secrets.STRAVA_CLIENT_SECRET]) assert.ok(!text.includes(v), "a secret was printed"); };

test("first installation: namespace, configuration, deploy, Strava app, key and strava.json", t => {
  const box = sandbox(t), r = box.run([], "y\n" + APP);
  assert.equal(r.status, 0, r.out);
  const o = box.json(), st = box.state();
  assert.deepEqual(Object.keys(o), ["url", "key"]);
  assert.equal(o.url, "https://" + HOST);
  assert.match(o.key, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(mode(box.file), "600");
  assert.equal(mode(path.dirname(box.file)), "700");
  assert.deepEqual(fs.readdirSync(path.dirname(box.file)), ["strava.json"]);
  assert.deepEqual(st.namespaces.map(n => n.title), ["os27-strava-KV"]);
  assert.match(st.config, /^name = "os27-strava"$/m);
  assert.ok(st.config.includes(`id = "${KV_ID}"`) && !st.config.includes("KV_NAMESPACE_ID"));
  assert.equal(fs.readFileSync(box.local, "utf8"), st.config);
  assert.deepEqual(st.secrets, {STRAVA_CLIENT_ID: "12345", STRAVA_CLIENT_SECRET: "ab".repeat(20), APP_KEY: o.key});
  assert.ok(r.out.includes("«Authorization Callback Domain» must be: " + HOST));
  noSecretsIn(r.out + box.calls().join("\n"), box);
  assert.ok(box.calls().filter(c => /^(deploy|secret)/.test(c)).every(c => c.endsWith("--config wrangler.local.toml")));
});

test("without a yes nothing is created", t => {
  for (const answer of ["", "n\n", "maybe\n"]) {
    const box = sandbox(t), r = box.run([], answer);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /Nothing was created/);
    assert.ok(!fs.existsSync(box.file) && !fs.existsSync(box.local));
    assert.ok(box.calls().every(c => /^(--version|whoami)/.test(c)), box.calls().join(" | "));
  }
});

test("second run: same key and same Strava app; the deploy asks again", t => {
  const box = sandbox(t);
  assert.equal(box.run([], "y\n" + APP).status, 0);
  const before = box.json(), secrets = box.state().secrets;
  for (const answer of ["n\n", "y\n"]) {
    const r = box.run([], answer);
    assert.equal(r.status, 0, r.out);
    assert.equal(box.calls().some(c => c.startsWith("deploy")), answer === "y\n");
    assert.ok(!box.calls().some(c => c.startsWith("kv") || c.startsWith("secret put STRAVA")));
    assert.deepEqual(box.json(), before);
    assert.deepEqual(box.state().secrets, secrets);
  }
});

test("--reset changes the key, --strava-app the Strava app; neither publishes", t => {
  const box = sandbox(t);
  box.run([], "y\n" + APP);
  const before = box.json();
  let r = box.run(["--reset"]);
  assert.equal(r.status, 0, r.out);
  const after = box.json();
  assert.notEqual(after.key, before.key);
  assert.equal(after.url, before.url);
  assert.equal(box.state().secrets.APP_KEY, after.key);
  assert.equal(box.state().secrets.STRAVA_CLIENT_ID, "12345");
  noSecretsIn(r.out, box);
  assert.ok(!box.calls().some(c => c.startsWith("deploy")));
  r = box.run(["--strava-app"], "67890\n" + "cd".repeat(20) + "\n");
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(box.state().secrets, {STRAVA_CLIENT_ID: "67890", STRAVA_CLIENT_SECRET: "cd".repeat(20), APP_KEY: after.key});
  assert.deepEqual(box.json(), after);
  assert.ok(!box.calls().some(c => c.startsWith("deploy")));
});

test("a Client ID or a Client Secret that cannot be one stops the script; the next run goes on from there", t => {
  const box = sandbox(t);
  for (const app of ["\n\n", "my app\n", "12345\n\n", "12345\nnot a secret\n"]) {
    const r = box.run([], "y\n" + app);
    assert.equal(r.status, 1, app);
    assert.match(r.out, /Run .*setup\.sh again when you have it/);
    assert.deepEqual(box.state().secrets, {});
    assert.ok(!fs.existsSync(box.file));
  }
  assert.equal(box.run([], "y\n" + APP).status, 0);
  assert.equal(box.state().namespaces.length, 1);
});

test("failures: deploy, secret; login offered when it is missing; unknown option", t => {
  let box = sandbox(t, {fail: "deploy"}), r = box.run([], "y\n" + APP);
  assert.equal(r.status, 1);
  assert.match(r.out, /was not published/);
  assert.ok(!fs.existsSync(box.file));
  box = sandbox(t, {fail: "secret put APP_KEY"}); r = box.run([], "y\n" + APP);
  assert.equal(r.status, 1);
  assert.match(r.out, /Cannot set APP_KEY/);
  const key = box.json().key;
  box.set({fail: null});
  assert.equal(box.run([], "n\n").status, 0);
  assert.equal(box.state().secrets.APP_KEY, key);
  box = sandbox(t, {loggedIn: false}); r = box.run([], "y\ny\n" + APP);
  assert.equal(r.status, 0, r.out);
  assert.ok(box.calls().includes("login"));
  box = sandbox(t, {loggedIn: false}); r = box.run([], "n\n");
  assert.equal(r.status, 1);
  assert.ok(!box.calls().includes("login"));
  box = sandbox(t); r = box.run(["--force"]);
  assert.equal(r.status, 2);
  assert.deepEqual(box.calls(), []);
});
