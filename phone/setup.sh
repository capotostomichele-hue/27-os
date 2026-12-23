#!/bin/bash
# Publishes the phone app (a Cloudflare Worker that also serves the web app) on your own Cloudflare account and links it to
# 27 OS on this Mac. You can run it again at any time: it keeps what is already there.
#
#   ./setup.sh                  first installation, or publish again after an update
#   ./setup.sh --reset          new tokens and a new encryption key: the phone linked so far stops working and gets no more
#                               notices (before you run it, read "Linking the phone again" in README.md)
#   ./setup.sh --new-push-keys  new keys for the notices: the phone takes them the next time the page is opened
#
# It writes two files: worker/wrangler.local.toml (id of your KV namespace and time zone, ignored by git) and
# ~/.config/os27/phone.json (address, tokens and key, readable only by you). Tokens and keys are never printed. The Worker
# receives only the SHA-256 of the tokens, through stdin, and never the encryption key.
# To use another wrangler command: WRANGLER="wrangler" ./setup.sh

set -euo pipefail
umask 077
cd "$(dirname "$0")/worker"

DIR="$HOME/.config/os27"
FILE="$DIR/phone.json"
LOCAL="wrangler.local.toml"
NAME="os27-phone"
KV_TITLE="os27-phone-KV"
export WRANGLER="${WRANGLER:-npx -y wrangler@4}"

RESET=0
NEW_PUSH=0
for arg in "$@"; do
  case "$arg" in
    --reset) RESET=1 ;;
    --new-push-keys) NEW_PUSH=1 ;;
    *) echo "Usage: $0 [--reset] [--new-push-keys]" >&2; exit 2 ;;
  esac
done

TMP=$(mktemp -d "${TMPDIR:-/tmp}/os27-setup.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
ERR="$TMP/errors"
: >"$ERR"

die() {
  echo "ERROR: $1" >&2
  if [ -s "$ERR" ]; then tail -n 8 "$ERR" >&2; fi
  exit 1
}
ask() {
  local answer=""
  printf '%s [y/N] ' "$1"
  read -r answer || true
  case "$answer" in y | Y | yes | Yes | YES) return 0 ;; *) return 1 ;; esac
}

# ---- what is needed ----
command -v node >/dev/null || die "Node.js is missing. Install version 22 or later, for example with: brew install node"
node -e 'process.exit(parseInt(process.versions.node, 10) >= 22 ? 0 : 1)' || die "Node.js 22 or later is needed, this one is $(node --version)."
command -v "${WRANGLER%% *}" >/dev/null || die "The command '${WRANGLER%% *}' is missing."
$WRANGLER --version </dev/null >/dev/null 2>"$ERR" || die "Wrangler does not start: '$WRANGLER --version' failed."
: >"$ERR"

logged_in() {
  $WRANGLER whoami </dev/null >"$TMP/whoami" 2>&1 && ! grep -qi "not authenticated" "$TMP/whoami"
}
if ! logged_in; then
  echo "Wrangler is not logged in to Cloudflare."
  ask "Open the browser and log in now?" || die "A Cloudflare account is needed. Log in with '$WRANGLER login' and run $0 again."
  $WRANGLER login || die "The login did not work."
  logged_in || die "Wrangler is still not logged in."
fi

# ---- reading and writing the two files ----
# One field of phone.json, empty if the file or the field is missing.
field() {
  node -e '
    try {
      const v = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))[process.argv[2]];
      if (typeof v === "string") process.stdout.write(v);
    } catch {}
  ' "$FILE" "$1"
}
# Writes phone.json through a temporary file in the same folder: the file is there complete, or it is not there.
#   write_secrets new          new tokens and key, the address stays
#   write_secrets host <host>  only the address
write_secrets() {
  mkdir -p "$DIR"
  chmod 700 "$DIR"
  node -e '
    const fs = require("fs"), crypto = require("crypto"), path = require("path");
    const [file, what, host] = process.argv.slice(1), random = () => crypto.randomBytes(32).toString("base64url");
    let o = {};
    try { o = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
    if (what === "new") o = { v: 1, host: o.host, macToken: random(), phoneToken: random(), syncKey: random(), created: new Date().toISOString() };
    else o.host = host;
    const tmp = path.join(path.dirname(file), ".phone." + process.pid + ".tmp");
    const fd = fs.openSync(tmp, "wx", 0o600);
    try { fs.writeSync(fd, JSON.stringify(o, null, 2) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  ' "$FILE" "$@"
}
# Id of the KV namespace with our title, empty if there is none.
kv_id() {
  $WRANGLER kv namespace list </dev/null 2>"$ERR" | node -e '
    let s = "";
    process.stdin.on("data", d => { s += d; }).on("end", () => {
      const found = JSON.parse(s.slice(Math.max(0, s.search(/^\[/m)))).find(x => x.title === process.argv[1]);
      if (found) process.stdout.write(found.id);
    });
  ' "$KV_TITLE" 2>/dev/null
}
write_local() {
  node -e '
    const fs = require("fs"), [from, to, id] = process.argv.slice(1);
    if (!/^[0-9a-f]{32}$/.test(id)) process.exit(1);
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Rome";
    fs.writeFileSync(to, fs.readFileSync(from, "utf8")
      .replace(/^(# Cloudflare Worker of the 27 OS phone app\.)[^]*?(?=^name)/m, "$1 Copy of wrangler.toml written by ../setup.sh, ignored by git.\n\n")
      .replace("KV_NAMESPACE_ID", id).replace(/^TIME_ZONE = "[^"]*"/m, "TIME_ZONE = " + JSON.stringify(zone)));
  ' wrangler.toml "$LOCAL" "$1"
}

# ---- publishing, only after a yes ----
HOST=$(field host)
PUBLISH=1
if [ -s "$LOCAL" ] && [ -n "$HOST" ]; then
  if [ "$RESET" = 1 ] || [ "$NEW_PUSH" = 1 ]; then
    PUBLISH=0
  else
    ask "Already published at https://$HOST. Publish the current version again?" || PUBLISH=0
  fi
else
  echo "On your Cloudflare account this creates a KV namespace called $KV_TITLE and a Worker called $NAME, reachable at"
  echo "https://$NAME.<your subdomain>.workers.dev. What the Mac and the phone exchange is encrypted before it leaves them."
  ask "Go on?" || { echo "Nothing was created."; exit 0; }
fi

if [ "$PUBLISH" = 1 ]; then
  if [ ! -s "$LOCAL" ]; then
    ID=$(kv_id) || die "Cannot read the KV namespaces of your account."
    if [ -z "$ID" ]; then
      $WRANGLER kv namespace create "$KV_TITLE" </dev/null >/dev/null 2>"$ERR" || die "Cannot create the KV namespace."
      ID=$(kv_id) || die "Cannot read the KV namespaces of your account."
      echo "KV namespace $KV_TITLE created."
    else
      echo "KV namespace $KV_TITLE already there: using it."
    fi
    write_local "$ID" || die "The id of the KV namespace is not valid. Run $0 again in a minute."
    echo "Configuration written in phone/worker/$LOCAL."
  fi

  # wrangler writes the addresses of the Worker in this file; its messages stay on screen, and so do its questions
  : >"$TMP/deploy"
  WRANGLER_OUTPUT_FILE_PATH="$TMP/deploy" $WRANGLER deploy --config "$LOCAL" || die "The Worker was not published. Fix the problem above and run $0 again."
  PUBLISHED=$(node -e '
    const lines = require("fs").readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean);
    const targets = lines.map(l => { try { return JSON.parse(l); } catch { return {}; } }).filter(o => o.type === "deploy").flatMap(o => o.targets || []);
    const find = re => targets.map(t => re.exec(t)).filter(Boolean).map(m => m[1].toLowerCase()).pop();
    process.stdout.write(find(/^([a-z0-9.-]+) \(custom domain/i) || find(/^https:\/\/([a-z0-9.-]+)\/?$/i) || "");
  ' "$TMP/deploy")
  if [ -n "$PUBLISHED" ]; then
    HOST="$PUBLISHED"
  elif [ -z "$HOST" ]; then
    printf 'Address of the Worker, as shown above (for example %s.example.workers.dev): ' "$NAME"
    read -r HOST || true
    HOST="${HOST#https://}"
    HOST="${HOST%/}"
  fi
fi
printf '%s' "$HOST" | grep -Eq '^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$' || die "'$HOST' is not a valid address."

# ---- tokens, key and secrets of the Worker ----
if [ "$RESET" = 1 ] || [ -z "$(field macToken)" ] || [ -z "$(field phoneToken)" ] || [ -z "$(field syncKey)" ]; then
  write_secrets new
  echo "New tokens and key written in $FILE."
fi
write_secrets host "$HOST"

hash_of() {
  node -e '
    const t = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))[process.argv[2]];
    if (typeof t !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(t)) process.exit(1);
    process.stdout.write(require("crypto").createHash("sha256").update(t, "utf8").digest("hex"));
  ' "$FILE" "$1"
}
for pair in MAC_TOKEN_HASH:macToken PHONE_TOKEN_HASH:phoneToken; do
  hash_of "${pair#*:}" 2>/dev/null | $WRANGLER secret put "${pair%%:*}" --config "$LOCAL" >/dev/null 2>"$ERR" ||
    die "Cannot set ${pair%%:*} on the Worker. Run $0$([ "$RESET" = 1 ] && echo " --reset") again."
done
echo "Tokens set on the Worker."

# A lost phone must not get the notices any more. Only now: with its old token it could have sent its push address again.
if [ "$RESET" = 1 ]; then
  $WRANGLER kv key put "push:subs" "[]" --binding KV --remote --config "$LOCAL" </dev/null >/dev/null 2>"$ERR" ||
    die "The phone linked before can still get notices. Run $0 --reset again."
  echo "Push addresses of the phones linked before removed from the Worker."
fi

# VAPID_SUBJECT is the last one to be set: if it is there, so are the keys
SECRETS=$($WRANGLER secret list --config "$LOCAL" </dev/null 2>"$ERR") || die "Cannot read the names of the secrets of the Worker."
if [ "$NEW_PUSH" = 1 ] || ! printf '%s' "$SECRETS" | grep -q '"VAPID_SUBJECT"'; then
  node scripts/vapid-secrets.mjs "https://$HOST" --config "$LOCAL" 2>"$ERR" || die "Cannot set the keys of the notices. Run $0 --new-push-keys."
  echo "Keys of the notices set on the Worker."
fi

echo "Done: https://$HOST"
echo "In 27 OS open Impostazioni, then Telefono, and choose «Mostra il QR»."
if [ "$RESET" = 1 ]; then
  echo "On the iPhone scan it, add the page to the Home Screen again and then remove the old icon."
fi
