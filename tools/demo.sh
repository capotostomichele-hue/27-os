#!/usr/bin/env bash
# Tries the app in your browser with an invented person and invented data. It installs nothing and touches none of your files:
# everything is in a temporary folder, deleted when you press Ctrl-C.
#   tools/demo.sh            the demo
#   tools/demo.sh empty      the app as it is on the first day
set -euo pipefail
cd "$(dirname "$0")/.."
MODE=${1:-full}
case "$MODE" in full|empty|holiday) ;; *) echo "usage: tools/demo.sh [full|empty|holiday]"; exit 2;; esac
for c in node python3; do command -v "$c" > /dev/null || { echo "$c is needed for the demo"; exit 1; }; done

DIR=$(mktemp -d "${TMPDIR:-/tmp}/os27-demo.XXXXXX")
trap 'rm -rf "$DIR"' EXIT
trap 'exit 0' INT TERM
cp -R web "$DIR/web"
rm -f "$DIR/web/config.local.js"
node tools/demo-data.js "$DIR/web" --mode "$MODE"

PORT=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
URL="http://127.0.0.1:$PORT/"
echo "27 OS, demo: $URL   (Ctrl-C to stop)"
if [ -z "${OS27_NO_OPEN:-}" ]; then
  (sleep 1; if command -v open > /dev/null; then open "$URL"; elif command -v xdg-open > /dev/null; then xdg-open "$URL"; fi) > /dev/null 2>&1 &
fi
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$DIR/web" > /dev/null 2>&1
