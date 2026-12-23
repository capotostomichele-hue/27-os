#!/bin/zsh
# Builds "build/27 OS.app". Needs only the Xcode command line tools (xcode-select --install).
#
#   ./build.sh             build, nothing else
#   ./build.sh --install   build, then copy the app to ~/Applications
#
# Environment:
#   OS27_APPS_DIR        another folder for --install
#   OS27_SIGN_IDENTITY   name or SHA-1 of a code signing certificate in your keychain. Without it the signature is ad hoc:
#                        the app works, but macOS takes every build for a new app and asks again for the permission to use
#                        the folder of the vault. A self-signed certificate is enough: Keychain Access, Certificate
#                        Assistant, Create a Certificate, type "Code Signing".
[ -n "${ZSH_VERSION:-}" ] || exec /bin/zsh "$0" "$@"
set -euo pipefail
APPS="${OS27_APPS_DIR:-$HOME/Applications}"
APPS="${APPS:a}"
ROOT="${0:A:h}"
cd "$ROOT"
ID="local.os27.app"
OUT="build/27 OS.app"
WEB="$OUT/Contents/Resources/web"
APP="$APPS/27 OS.app"

fail() { echo "ERROR: $1" >&2; exit 1; }
warn() { echo "WARNING: $1" >&2; }

install=0
case "$*" in
  '') ;;
  --install) install=1 ;;
  -h|--help) awk 'NR > 1 { if (!/^#/) exit; sub(/^# ?/, ""); print }' "$ROOT/build.sh"; exit 0 ;;
  *) echo "Usage: ./build.sh [--install]" >&2; exit 2 ;;
esac

xcode-select -p >/dev/null 2>&1 || fail "the Xcode command line tools are missing. Install them with: xcode-select --install"
# Never write over an app that this script did not make.
if (( install )) && [[ -e "$APP" || -L "$APP" ]]; then
  there=$(plutil -extract CFBundleIdentifier raw -o - "$APP/Contents/Info.plist" 2>/dev/null) || there="unknown"
  [[ "$there" == "$ID" ]] || fail "$APP is another app (bundle id $there, not $ID). Nothing was changed. Move it away, or choose another folder: OS27_APPS_DIR=/path ./build.sh --install"
fi

# web/icon-data.js comes from web/icons/*.svg. It is in the repository, so node is needed only after changing an icon.
svg=(web/icons/*.svg(N))
stale=0
[[ -f web/icon-data.js ]] || stale=1
for f in $svg tools/build-icons.js; do [[ "$f" -nt web/icon-data.js ]] && stale=1; done
if (( stale )); then
  if command -v node >/dev/null; then node tools/build-icons.js
  elif [[ -f web/icon-data.js ]]; then
    data=$(<web/icon-data.js)
    for f in $svg; do [[ "$data" == *"\"${f:t:r}\":"* ]] || warn "$f is not in web/icon-data.js: node is needed to add it (node tools/build-icons.js)"; done
  fi
fi

missing=()
for f in web/index.html web/styles.css web/config.js web/host.js web/logic.js web/app.js web/game.js web/heroes.js web/icons.js web/icon-data.js \
         web/food.js web/food-ui.js web/foods.json web/foods-it.js web/qr.js web/phone-crypto.js web/sky.js \
         web/gym.js web/gym-catalog.js web/run.js web/brain.js web/gaps.js web/mail.js web/ask.js web/patterns.js web/phrase.js web/motion.js \
         web/icona.png web/icons/LICENSE-ionicons.txt web/icons/LICENSE-mingcute.txt web/icons/LICENSE-fluent.txt \
         web/icons/LICENSE-phosphor.txt web/icons/LICENSE-game-icons.txt mac/AppIcon.icns mac/main.swift; do
  [[ -s "$f" ]] || missing+=("$f")
done
(( ${#missing} == 0 )) || fail "files missing from this copy of the repository: ${(j:, :)missing}"
snd=(web/sounds/*.mp3(N))
(( ${#snd} )) || warn "there are no .mp3 files in web/sounds: the app will be silent"
art=(web/art/*.jpg(N))
(( ${#art} )) || warn "there are no pictures in web/art"

rm -rf build
mkdir -p "$OUT/Contents/MacOS" "$WEB"
echo "Compiling..."
# -target: the binary runs on the macOS declared in LSMinimumSystemVersion, not only on the one it was built on
swiftc -O -target "$(uname -m)-apple-macos13.0" -o "$OUT/Contents/MacOS/OS27" mac/main.swift -framework Cocoa -framework WebKit -framework UserNotifications -framework Carbon
# Second opinion on the unclear deadlines of the mail module. Optional: without it the rules decide alone.
mkdir -p agenda/build
swiftc -O -target "$(uname -m)-apple-macos13.0" -o agenda/build/gmail_judge agenda/gmail_judge.swift ||
  warn "agenda/gmail_judge.swift was not compiled: the mail module will use its rules only"

rsync -aL --exclude '.DS_Store' --exclude 'config.local.js.old' web/ "$WEB/"
# Your own settings (see web/config.js). index.html always loads this file, so the bundle has an empty one if there is none.
[[ -f "$WEB/config.local.js" ]] || : > "$WEB/config.local.js"
cp mac/AppIcon.icns "$OUT/Contents/Resources/"

PLIST="$OUT/Contents/Info.plist"
cat > "$PLIST" <<'PL'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>27 OS</string>
<key>CFBundleDisplayName</key><string>27 OS</string>
<key>CFBundleExecutable</key><string>OS27</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleDevelopmentRegion</key><string>it</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSDocumentsFolderUsageDescription</key><string>27 OS legge e scrive le note del vault Obsidian che hai scelto.</string>
<key>NSAppleEventsUsageDescription</key><string>27 OS apre il Terminale per i passi in cui devi accedere a un servizio: telefono, calendario, posta.</string>
</dict></plist>
PL
plutil -insert CFBundleIdentifier -string "$ID" "$PLIST"
# Where this repository is: the app starts the sync scripts from here.
plutil -insert OS27ProjectDir -string "$ROOT" "$PLIST"
plutil -lint -s "$PLIST"

signed=$(codesign --force --sign "${OS27_SIGN_IDENTITY:--}" "$OUT" 2>&1) || { echo "$signed" >&2; fail "the app could not be signed"; }
codesign --verify --strict "$OUT"
echo "Built: $ROOT/$OUT"
(( install )) || exit 0

LSREGISTER="${LSREGISTER:-/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister}"
mkdir -p "$APPS"
# The new copy is completed next to the old one, then takes its place: if the copy fails, the old app is still there.
NEW="$APPS/.27 OS.new"
rm -rf "$NEW"
cp -R "$OUT" "$NEW"
rm -rf "$APP"
mv "$NEW" "$APP"
# Finder, Launchpad and Spotlight see name and icon at once
"$LSREGISTER" -f "$APP" >/dev/null 2>&1 || true
echo "Installed: $APP"
if pgrep -x OS27 >/dev/null; then echo "27 OS is open with the version it had before: quit it from its menu, then open it again."; fi
