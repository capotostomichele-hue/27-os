#!/bin/bash
# Publishes the Strava Worker on your own Cloudflare account, connects it to your Strava API app and links it to 27 OS on this
# Mac. README.md explains how to create the Strava API app. You can run it again at any time: it keeps what is already there.
#
#   ./setup.sh               first installation, or publish again after an update
#   ./setup.sh --strava-app  asks again for the Client ID and the Client Secret of the Strava API app
#   ./setup.sh --reset       new key between the Mac and the Worker
#
# It writes two files: wrangler.local.toml (id of your KV namespace, ignored by git) and ~/.config/os27/strava.json (address and
# key, readable only by you). The key and the Client Secret are never printed: they reach the Worker through stdin.
# To use another wrangler command: WRANGLER="wrangler" ./setup.sh

set -euo pipefail
umask 077
cd "$(dirname "$0")"

DIR="$HOME/.config/os27"
FILE="$DIR/strava.json"
LOCAL="wrangler.local.toml"
NAME="os27-strava"
KV_TITLE="os27-strava-KV"
STRAVA_APP="https://www.strava.com/settings/api"
WRANGLER="${WRANGLER:-npx -y wrangler@4}"

RESET=0
NEW_APP=0
for arg in "$@"; do
  case "$arg" in
    --reset) RESET=1 ;;
    --strava-app) NEW_APP=1 ;;
    *) echo "Usage: $0 [--strava-app] [--reset]" >&2; exit 2 ;;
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
# One field of strava.json, empty if the file or the field is missing.
field() {
  node -e '
    try {
      const v = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))[process.argv[2]];
      if (typeof v === "string") process.stdout.write(v);
    } catch {}
  ' "$FILE" "$1"
}
# Writes strava.json through a temporary file in the same folder: the file is there complete, or it is not there.
#   write_access <address>      the key stays
#   write_access <address> new  new key
write_access() {
  mkdir -p "$DIR"
  chmod 700 "$DIR"
  node -e '
    const fs = require("fs"), path = require("path"), [file, url, what] = process.argv.slice(1);
    const key = what === "new" ? require("crypto").randomBytes(32).toString("base64url") : JSON.parse(fs.readFileSync(file, "utf8")).key;
    const tmp = path.join(path.dirname(file), ".strava." + process.pid + ".tmp"), fd = fs.openSync(tmp, "wx", 0o600);
    try { fs.writeSync(fd, JSON.stringify({ url, key }, null, 2) + "\n"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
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
    fs.writeFileSync(to, fs.readFileSync(from, "utf8")
      .replace(/^(# Cloudflare Worker that reads Strava for 27 OS\.)[^]*?(?=^name)/m, "$1 Copy of wrangler.toml written by setup.sh, ignored by git.\n\n")
      .replace("KV_NAMESPACE_ID", id));
  ' wrangler.toml "$LOCAL" "$1"
}

# ---- publishing, only after a yes ----
HOST=$(field url)
HOST="${HOST#https://}"
HOST="${HOST%/}"
PUBLISH=1
if [ -s "$LOCAL" ] && [ -n "$HOST" ]; then
  if [ "$RESET" = 1 ] || [ "$NEW_APP" = 1 ]; then
    PUBLISH=0
  else
    ask "Already published at https://$HOST. Publish the current version again?" || PUBLISH=0
  fi
else
  echo "On your Cloudflare account this creates a KV namespace called $KV_TITLE and a Worker called $NAME, reachable at"
  echo "https://$NAME.<your subdomain>.workers.dev. Then it asks for the Client ID and the Client Secret of your Strava API app."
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
    echo "Configuration written in strava-worker/$LOCAL."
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

# ---- the Strava API app ----
put_secret() { # $1 = name, the value on stdin
  $WRANGLER secret put "$1" --config "$LOCAL" >/dev/null 2>"$ERR" || die "Cannot set $1 on the Worker. Run $0 again."
}
# STRAVA_CLIENT_SECRET is the last one to be set: if it is there, so is the Client ID
SECRETS=$($WRANGLER secret list --config "$LOCAL" </dev/null 2>"$ERR") || die "Cannot read the names of the secrets of the Worker."
if [ "$NEW_APP" = 1 ] || ! printf '%s' "$SECRETS" | grep -q '"STRAVA_CLIENT_SECRET"'; then
  echo
  echo "Open $STRAVA_APP and create your API app, or open the one you have."
  echo "Its «Authorization Callback Domain» must be: $HOST"
  printf 'Client ID: '
  read -r CLIENT_ID || true
  printf '%s' "$CLIENT_ID" | grep -Eq '^[0-9]{1,20}$' || die "The Client ID is a number. Run $0 again when you have it."
  printf 'Client Secret (it does not appear while you paste it): '
  read -rs CLIENT_SECRET || true
  echo
  printf '%s' "$CLIENT_SECRET" | grep -Eq '^[A-Za-z0-9_-]{16,128}$' || die "This is not a Client Secret. Run $0 again when you have it."
  printf '%s' "$CLIENT_ID" | put_secret STRAVA_CLIENT_ID
  printf '%s' "$CLIENT_SECRET" | put_secret STRAVA_CLIENT_SECRET
  echo "Strava API app set on the Worker."
fi

# ---- the key between the Mac and the Worker ----
if [ "$RESET" = 1 ] || ! field key | grep -Eq '^[A-Za-z0-9_-]{32,128}$'; then
  write_access "https://$HOST" new
  echo "New key written in $FILE."
else
  write_access "https://$HOST"
fi
field key | put_secret APP_KEY
echo "Key set on the Worker."

echo "Done: https://$HOST"
echo "In 27 OS open Impostazioni, then Strava, and choose «Ricollega Strava» to give the permission."
