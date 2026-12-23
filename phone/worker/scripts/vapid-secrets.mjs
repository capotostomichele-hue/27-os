// Creates a VAPID key pair (P-256) for the Web Push notices and hands it to "wrangler secret put" through stdin, so the
// keys never appear on screen, in a file or in the arguments of a command.
// Usage (from phone/worker): node scripts/vapid-secrets.mjs <https address of the Worker> [arguments for wrangler…]
import {spawn} from "node:child_process";

const [subject, ...extra] = process.argv.slice(2);
if (!subject || !/^https:\/\/[^\s/]+/.test(subject)) {
  console.error("Missing subject: pass the https:// address of the Worker.");
  process.exit(2);
}
const wrangler = (process.env.WRANGLER || "npx -y wrangler@4").split(" ");

const b64u = b => Buffer.from(b).toString("base64url");
const pair = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
const pub = b64u(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
const priv = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d;

function put(name, value) {
  return new Promise((resolve, reject) => {
    const p = spawn(wrangler[0], [...wrangler.slice(1), "secret", "put", name, ...extra], {stdio: ["pipe", "ignore", "inherit"]});
    p.on("error", reject);
    p.on("close", code => code === 0 ? resolve() : reject(new Error(`wrangler secret put ${name}: exit code ${code}`)));
    p.stdin.on("error", () => {});
    p.stdin.end(value);
  });
}

try {
  await put("VAPID_PRIVATE", priv);
  await put("VAPID_PUBLIC", pub);
  await put("VAPID_SUBJECT", subject);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
