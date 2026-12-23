#!/bin/zsh
# Makes every icon again from mac/icon.js: mac/AppIcon.icns, web/icona.png and phone/web/icons. The files are in the repository, so this is
# needed only after changing the drawing. Needs node and Google Chrome, which turns the SVG into a PNG.
#
#   tools/make-icons.sh
#   CHROME="/path/to/another/chromium" tools/make-icons.sh
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
TMP=$(mktemp -d "${TMPDIR:-/tmp}/os27-icons.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
for k in mac piccola telefono maskable; do
  { print -r -- '<!doctype html><style>*{margin:0}svg{display:block}</style>'; node mac/icon.js $k; } > "$TMP/$k.html"
  "$CHROME" --headless=new --disable-gpu --use-mock-keychain --password-store=basic --user-data-dir="$TMP/chrome" --hide-scrollbars \
    --force-device-scale-factor=1 --default-background-color=00000000 --window-size=1024,1024 --screenshot="$TMP/$k.png" "file://$TMP/$k.html" 2>/dev/null
  [[ $(sips -g pixelHeight "$TMP/$k.png" | awk '/pixelHeight/{print $2}') == 1024 ]] || { echo "PNG sbagliato: $k" >&2; exit 1; }
done
SET="$TMP/AppIcon.iconset"; mkdir "$SET"
for n in 16 32 128 256 512; do
  for x in 1 2; do
    px=$((n * x)); from=mac; (( px <= 32 )) && from=piccola
    name="icon_${n}x${n}"; (( x == 2 )) && name+="@2x"
    sips -z $px $px "$TMP/$from.png" --out "$SET/$name.png" >/dev/null
  done
done
iconutil -c icns -o mac/AppIcon.icns "$SET"
for f in icon-180:180 icon-192:192 icon-512:512 apple-touch-icon:180; do
  sips -z ${f#*:} ${f#*:} "$TMP/telefono.png" --out "phone/web/icons/${f%:*}.png" >/dev/null
done
sips -z 96 96 "$TMP/telefono.png" --out web/icona.png >/dev/null
sips -z 512 512 "$TMP/maskable.png" --out phone/web/icons/maskable-512.png >/dev/null
echo "OK: mac/AppIcon.icns, web/icona.png e phone/web/icons"
