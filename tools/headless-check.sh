#!/bin/zsh
# Opens the app in headless Chrome on a COPY of web/ filled with invented data (tools/demo-data.js): every tab, the forms and the
# keyboard shortcuts, in four situations at the same time. Never your data, never the installed app.
#   tools/headless-check.sh              the four checks
#   tools/headless-check.sh --keep       also prints the temporary folders, to look at the pages
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
[[ -x "$CHROME" ]] || { echo "Google Chrome not found: set CHROME to its path"; exit 2; }
TODAY=$(date +%F)
ROOT=$(mktemp -d "${TMPDIR:-/tmp}/os27-check.XXXXXX")
PIDS=()
trap 'for p in $PIDS; do kill $p 2>/dev/null || true; done; [[ "${1:-}" == --keep ]] && echo "kept: $ROOT" || rm -rf "$ROOT"' EXIT
trap 'exit 130' INT TERM HUP # zsh runs the line above only when the script ends by itself

# name | mode of the data | moment | window
CASES=("day|full|${TODAY}T15:20|1440,1000" "night|full|${TODAY}T22:10|1000,900" "empty|empty|${TODAY}T09:00|1280,900" "holiday|holiday|${TODAY}T12:00|1440,900")

one() {
  local name=$1 mode=$2 now=$3 size=$4 dir="$ROOT/$1"
  mkdir -p "$dir"
  rsync -a --exclude .DS_Store --exclude config.local.js web/ "$dir/web/"
  node tools/demo-data.js "$dir/web" --now "$now" --mode "$mode"
  cp tools/page-check.js "$dir/web/page-check.js"
  MODE=$mode perl -0pi -e 's{<script src="config.local.js">}{<script>window.__MODE__="$ENV{MODE}";window.__ERRORS__=[];window.addEventListener("error",function(e){window.__ERRORS__.push(String(e.message||e.type)+" "+(e.filename||(e.target&&e.target.src)||"")+":"+(e.lineno||""))},true);window.addEventListener("unhandledrejection",function(e){window.__ERRORS__.push("promise: "+(e.reason&&e.reason.stack||e.reason))});(function(){var c=console.error;console.error=function(){window.__ERRORS__.push([].map.call(arguments,function(a){return a&&a.stack||String(a)}).join(" "));c.apply(console,arguments)}})()</script>\n<script src="config.local.js">}; s{</body>}{<script src="page-check.js"></script>\n</body>}' "$dir/web/index.html"
  "$CHROME" --headless=new --disable-gpu --no-first-run --use-mock-keychain --password-store=basic --user-data-dir="$dir/profile" --window-size="$size" --virtual-time-budget=20000 \
    --dump-dom "http://127.0.0.1:$PORT/$name/web/index.html" > "$dir/dom.html" 2> "$dir/chrome.log" || true
  sed -n '/<pre id="report">/,/<\/pre>/p' "$dir/dom.html" | sed -e 's/<[^>]*>//g' > "$dir/report.txt"
}

PORT=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$ROOT" > /dev/null 2>&1 &
PIDS+=($!)
sleep 0.5
RUNS=()
for c in $CASES; do
  IFS='|' read -r name mode now size <<< "$c"
  one "$name" "$mode" "$now" "$size" &
  RUNS+=($!)
done
wait $RUNS || true

BAD=0
for c in $CASES; do
  name=${c%%|*}; r="$ROOT/$name/report.txt"
  if grep -q '^DONE' "$r" && ! grep -q '^FAIL\|^ERROR' "$r"; then echo "ok    $name"; else echo "FAIL  $name"; cat "$r"; [[ -s "$r" ]] || echo "  the page left no report"; BAD=1; fi
done
node tools/check-contrast.js | tail -1 || BAD=1
exit $BAD
