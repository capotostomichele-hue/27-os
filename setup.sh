#!/bin/zsh
# Guided setup of 27 OS. You can run it again at any time: the answers of the last run become the defaults, and what is
# already set up stays as it is.
#
#   ./setup.sh               checks this Mac, asks a few questions, builds and installs the app, then offers the modules
#   ./setup.sh --yes         no questions and no modules: the answers of the last run, or the defaults
#   ./setup.sh --no-install  builds the app without copying it to ~/Applications (also with --yes)
#   ./setup.sh --check       shows what is ready and what is missing, changes nothing
#   ./setup.sh --uninstall   removes the app and its background jobs, keeps your data
#   ./setup.sh --help        this text
#
# The answers go to web/config.local.js, which git ignores. This script never reads keys and tokens: the script of each
# module asks for its own and keeps them in ~/.config/os27.
# To put the app in another folder: OS27_APPS_DIR=/Applications ./setup.sh
[ -n "${ZSH_VERSION:-}" ] || exec /bin/zsh "$0" "$@"
set -euo pipefail
setopt extended_glob
APPS="${OS27_APPS_DIR:-$HOME/Applications}"
APPS="${APPS:a}"
export OS27_APPS_DIR="$APPS"
ROOT="${0:A:h}"
cd "$ROOT"
ID="local.os27.app"
APP="$APPS/27 OS.app"
CONF="$HOME/.config/os27"
JOBS="$HOME/Library/LaunchAgents"
LOCAL="web/config.local.js"

fail() { echo "ERROR: $1" >&2; exit 1; }
usage() { awk 'NR > 1 { if (!/^#/) exit; sub(/^# ?/, ""); print }' "$ROOT/setup.sh"; }
# A path as people write it: ~ for the home folder.
short() { if [[ "$1" == "$HOME"/* ]]; then print -r -- "~${1#"$HOME"}"; else print -r -- "$1"; fi; }
full() { if [[ "$1" == "~" || "$1" == "~/"* ]]; then print -r -- "$HOME${1#"~"}"; else print -r -- "$1"; fi; }
row() { printf '  %-10s %s\n' "$1" "$2"; }

mode=setup yes=0 install=1
for a in "$@"; do
  case "$a" in
    --yes) yes=1 ;;
    --no-install) install=0 ;;
    --check|--uninstall) [[ $mode == setup ]] || { echo "Choose one: --check or --uninstall." >&2; exit 2; }; mode="${a#--}" ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $a" >&2; usage >&2; exit 2 ;;
  esac
done
if [[ $mode != setup ]] && (( yes || ! install )); then echo "--$mode goes alone." >&2; exit 2; fi

# ---------- this Mac ----------
# Prints one line for each tool. Fails if something that the app cannot do without is missing.
tools() {
  local v bad=0
  v=$(sw_vers -productVersion)
  if (( ${v%%.*} >= 13 )); then row ok "macOS $v"
  else row missing "macOS 13 or later (this Mac has $v)"; bad=1; fi
  # Without the command line tools, swiftc and python3 are placeholders that open an installation window.
  if xcode-select -p >/dev/null 2>&1; then
    v=$(swiftc --version 2>/dev/null | sed -n 's/.*Swift version \([0-9.]*\).*/\1/p') || true
    if [[ -n "$v" ]]; then row ok "Xcode command line tools, Swift ${v%%$'\n'*}"
    else row missing "swiftc does not start: run  swiftc --version  to see why"; bad=1; fi
    if v=$(python_for 10); then row ok "$("$v" --version)"
    else
      if v=$(python_for 9); then row ok "$("$v" --version), enough for Garmin and screen time"; fi
      row optional "Python 3.10 or later, only for calendar and mail: https://www.python.org/downloads/"
    fi
  else
    row missing "Xcode command line tools. Install them with  xcode-select --install  (python3 is included)"; bad=1
  fi
  if node22; then row ok "node $(node -p process.versions.node)"
  else row optional "node 22 or later, only for the phone app, Strava and the tests: https://nodejs.org"; fi
  if [[ "$ROOT/" == "${HOME:A}"/(Documents|Desktop|Downloads|"Library/Mobile Documents"|Library/CloudStorage)/* ]]; then
    row note "This copy is in $(short "$ROOT"), where macOS does not let background jobs read."
    row "" "The app works, the automatic readings do not. Better: move it to ~/27-os and start again from there."
  fi
  return $bad
}
# The first python3 that is at least 3.<n>, also where Homebrew puts it.
python_for() {
  local p
  for p in python3 /opt/homebrew/bin/python3 /usr/local/bin/python3; do
    if "$p" -c "import sys; sys.exit(sys.version_info < (3, $1))" 2>/dev/null; then echo "$p"; return 0; fi
  done
  return 1
}
node22() { command -v node >/dev/null && node -e 'process.exit(parseInt(process.versions.node, 10) >= 22 ? 0 : 1)' 2>/dev/null; }

# ---------- answers ----------
# web/config.local.js can also be written by hand, with comments and with more fields, so it is read by the JavaScript that
# comes with macOS and the fields this script does not ask about stay in it.
#   settings read                                        nine lines: the five answers, three defaults, plain|edited
#   settings write <date> <city> <kcal> <protein> <vault> the new text of the file
read -r -d '' SETTINGS_JS <<'JS' || true
ObjC.import('Foundation');
const text = p => { const s = ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(p, $.NSUTF8StringEncoding, null)); return s === undefined ? null : s; };
const load = (src, w) => { if (src !== null) new Function('window', src)(w); return w; };
const part = (o, k) => o !== null && typeof o === 'object' && o[k] !== null && typeof o[k] === 'object' && !Array.isArray(o[k]) ? o[k] : {};
const written = o => 'window.OS27_LOCAL = ' + JSON.stringify(o, null, 2) + ';\n';
function run([what, startDate, city, kcal, protein, root]) {
  const src = text('web/config.local.js'), app = text('web/config.js');
  if (app === null) throw new Error('web/config.js is missing');
  const old = part(load(src, {}), 'OS27_LOCAL'), t = part(old, 'targets'), v = part(old, 'vault');
  const used = o => load(app, { OS27_LOCAL: o }).OS27;
  if (what === 'read') {
    const d = used({});
    return [old.startDate, old.city, t.kcal, t.protein, v.root, d.city, d.targets.kcal, d.targets.protein, src === null || src === written(old) ? 'plain' : 'edited']
      .map(x => (typeof x === 'string' || typeof x === 'number' ? String(x).replace(/[\r\n]+/g, ' ') : '')).join('\n');
  }
  const num = s => (s === '' ? null : Number(s));
  const o = Object.assign({}, old, { startDate, city, targets: Object.assign({}, t, { kcal: num(kcal), protein: num(protein) }), vault: Object.assign({}, v, { root }) });
  const c = used(o);
  if (c.startDate !== startDate || c.city !== city || c.vault.root !== root || (kcal !== '' && c.targets.kcal !== num(kcal)) || (protein !== '' && c.targets.protein !== num(protein)))
    throw new Error('web/config.js does not accept these values');
  return written(o);
}
JS
settings() { osascript -l JavaScript -e "$SETTINGS_JS" "$@" 2>/dev/null; }
why() { osascript -l JavaScript -e "$SETTINGS_JS" "$@" 2>&1 >/dev/null | sed 's/.*Error: //; s/ (-[0-9]*)$//' || true; }

# Each check gets an answer and leaves the clean value in REPLY, or explains what is wrong and fails.
is_date() {
  [[ "$1" == [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] && "$(date -j -f %Y-%m-%d "$1" +%Y-%m-%d 2>/dev/null)" == "$1" ]] || { echo "  Write a real date, for example $(date +%Y-%m-%d)."; return 1; }
  REPLY="$1"
}
is_city() {
  (( ${#1} >= 1 && ${#1} <= 60 )) && [[ "$1" != *[[:cntrl:]]* ]] || { echo "  Write the name of a city, up to 60 characters."; return 1; }
  REPLY="$1"
}
is_number() { # <answer> <lowest> <highest>
  [[ -z "$1" ]] || { [[ "$1" == <-> ]] && (( ${#1} <= 6 && 10#$1 >= $2 && 10#$1 <= $3 )); } || { echo "  Write a whole number from $2 to $3."; return 1; }
  REPLY="${1:+$((10#$1))}"
}
is_kcal() { is_number "$1" 1000 10000; }
is_protein() { is_number "$1" 1 500; }
is_vault() {
  local p
  for p in "$1" "${(Q)1}"; do # a folder dropped on the Terminal arrives with \ before the spaces
    p=$(full "$p")
    [[ "$p" == /* && -d "$p" ]] && break
  done
  [[ -z "$p" ]] || { [[ "$p" == /* && "$p" != *[[:cntrl:]]* && -d "$p" ]]; } || { echo "  There is no folder $p. Write its full path, or drop the folder here."; return 1; }
  REPLY="${p:+${p:a}}"
  [[ -z "$p" || -d "$REPLY/.obsidian" ]] || echo "  Note: that folder has no .obsidian inside, so it may not be the top folder of a vault."
}
# ask <check> <question> <default>: Enter keeps the default, - empties an optional answer. At the end of the input the
# default is used.
eof=0
ask() {
  local answer
  while (( ! eof )); do
    printf '%s [%s]: ' "$2" "${3:-none}"
    answer=""
    IFS= read -r answer || { eof=1; echo; }
    answer="${answer##[[:space:]]#}"; answer="${answer%%[[:space:]]#}"
    [[ -n "$answer" ]] || break
    [[ "$answer" == "-" ]] && answer=""
    if "$1" "$answer"; then return 0; fi
  done
  REPLY="$3"
}

questions() {
  local out; local -a old new
  out=$(settings read) || fail "$LOCAL cannot be read: $(why read). Correct it or move it away, then start again."
  old=("${(@f)out}")
  new=("${(@)old[1,5]}")
  is_date "$old[1]" >/dev/null || new[1]=$(date +%Y-%m-%d)
  is_city "$old[2]" >/dev/null || new[2]="$old[6]"
  is_kcal "$old[3]" >/dev/null || new[3]=""
  is_protein "$old[4]" >/dev/null || new[4]=""
  if (( ! yes )); then
    echo; echo "A few questions. Enter keeps the value in brackets, - empties an optional one."
    echo "27 OS takes these values the first time it opens. After that, change them in the app: Impostazioni."
    ask is_date "First day that counts, as YYYY-MM-DD (nothing before it is ever missed)" "$new[1]"; new[1]="$REPLY"
    ask is_city "City where you live (events in another city are read as trips)" "$new[2]"; new[2]="$REPLY"
    ask is_kcal "Daily energy target in kcal, optional (the app starts from $old[7])" "$new[3]"; new[3]="$REPLY"
    ask is_protein "Daily protein target in grams, optional (the app starts from $old[8])" "$new[4]"; new[4]="$REPLY"
    ask is_vault "Folder of your Obsidian vault, optional" "$new[5]"; new[5]="$REPLY"
  fi
  if [[ -f "$LOCAL" && "${(pj:\n:)new}" == "${(pj:\n:)old[1,5]}" ]]; then echo "Settings: $LOCAL (unchanged)"; return; fi
  out=$(settings write "$new[@]") || fail "$LOCAL was not written: $(why write "$new[@]")"
  if [[ -f "$LOCAL" && "$old[9]" == edited ]]; then
    cp "$LOCAL" "$LOCAL.old"
    echo "$LOCAL is written again: the fields you added stay, the comments do not. The file you had is now $LOCAL.old"
  fi
  print -r -- "$out" > "$LOCAL"
  echo "Settings: $LOCAL"
}

# ---------- modules ----------
typeset -A TITLE NEEDS NEXT
MODULES=(agenda calendar gmail garmin strava phone screen)
TITLE=(
  agenda   "Google Calendar, reading"
  calendar "Google Calendar, writing"
  gmail    "Gmail, deadlines found in the mail"
  garmin   "Garmin, sleep and training"
  strava   "Strava, gym and runs"
  phone    "Phone app"
  screen   "Screen time of Mac and iPhone"
)
NEEDS=(
  agenda   $'Get the private link of your calendar: Google Calendar on the web, Settings, the calendar, "Secret address in iCal format".\nPaste it when asked: it is not shown.'
  calendar $'You need an OAuth client of your own. On https://console.cloud.google.com create a project, enable the Google Calendar API,\ncreate an OAuth client ID of type "Desktop app" and download its JSON file to ~/Downloads. In Google Auth Platform, Audience,\npress "Publish app": while the status is "Testing", Google ends the access after 7 days.'
  gmail    $'It uses the OAuth client of "Google Calendar, writing", so set that up first. In the same Google Cloud project enable the\nGmail API. The app can only read the mail.'
  garmin   $'Create a key on https://connect.garmin.com/app/settings/personalApiToken and paste it when asked: it is not shown.'
  strava   $'It publishes a small Worker on your own Cloudflare account, and needs a Strava API app of yours, which Strava gives only to\nsubscribers. strava-worker/README.md explains how to create it.'
  phone    $'It publishes the phone app on your own Cloudflare account. What goes there is encrypted on this Mac. More in phone/README.md.'
  screen   $'It installs a small reader of the usage data kept by macOS. At the end you give it Full Disk Access by hand:\nSystem Settings, Privacy & Security, Full Disk Access.'
)
OPEN="27 OS starts reading it the next time you open it. The switch is in Impostazioni,"
NEXT=( # phone and strava end with their own instructions
  agenda   "$OPEN Agenda e memoria: «Sincronizza l'agenda»."
  calendar $'Nothing else to do. 27 OS writes an event only after your «Sì». Only the deadlines of the note Scadenze can go in without\nasking, and only if you turn that on: Impostazioni, Vault Obsidian, «Metti da sola in Google Calendar le scadenze della nota Scadenze».'
  gmail    "$OPEN Posta: «Cerca le scadenze nella posta»."
  garmin   "$OPEN Garmin: «Sincronizza Garmin»."
  screen   "The data appear in the tab Schermo of 27 OS."
)

# ready, off, or incomplete with what is missing. Only looks whether the files are there.
state() {
  local job="" f dir; local -a files
  case $1 in
    agenda)   files=("$CONF/agenda.json" agenda/.venv/bin/python); job=agenda ;;
    calendar) files=("$CONF/google-token.json" agenda/.venv/bin/python) ;;
    gmail)    files=("$CONF/gmail-token.json" agenda/.venv/bin/python); job=posta ;;
    garmin)   files=("$CONF/garmin-api-key" garmin/.venv/bin/python); job=garmin ;;
    strava)   files=("$CONF/strava.json") ;;
    phone)    files=("$CONF/phone.json") ;;
    screen)   files=("$JOBS/local.os27.schermo.plist") ;;
  esac
  [[ -e "$files[1]" ]] || { echo off; return; }
  for f in $files; do [[ -e "$f" ]] || { echo "incomplete, $f is missing"; return; }; done
  [[ -n "$job" ]] || { echo ready; return; }
  dir=$(plutil -extract WorkingDirectory raw -o - "$JOBS/local.os27.$job.plist" 2>/dev/null) || dir=""
  if [[ -z "$dir" ]]; then echo "ready, not running: open 27 OS, or turn it on in Impostazioni"
  elif [[ "$dir" != "$ROOT"/* ]]; then echo "running from $(short "${dir:h}"), not from this copy"
  else echo ready; fi
}
modules() {
  local i=0 m
  for m in $MODULES; do printf '  %d  %-36s %s\n' $((++i)) "$TITLE[$m]" "$(state $m)"; done
}

# Python environment of a module, in <folder>/.venv:  venv <folder> <lowest 3.x>
venv() {
  local dir="$1/.venv" python
  if ! "$dir/bin/python" -c "import sys; sys.exit(sys.version_info < (3, $2))" 2>/dev/null; then
    python=$(python_for $2) || { echo "Python 3.$2 or later is needed: https://www.python.org/downloads/"; return 1; }
    echo "Creating $dir"
    rm -rf "$dir"
    "$python" -m venv "$dir" || return 1
  fi
  grep -q '^[A-Za-z]' "$1/requirements.txt" || return 0
  echo "Installing the packages of $1/requirements.txt"
  # When a page of pypi.org does not arrive, pip only says that the package has no versions: worth a second try.
  packages "$1" && return 0
  echo "Trying once more..."; sleep 3
  packages "$1" && return 0
  echo "The packages were not installed. «from versions: none» usually means that a page of pypi.org did not arrive: check the connection."
  return 1
}
packages() { "$1/.venv/bin/python" -m pip install --quiet --disable-pip-version-check -r "$1/requirements.txt"; }
# The Python of python.org cannot open https addresses until its own script has installed the certificates.
certificates() {
  local python="$1/.venv/bin/python" v
  "$python" -c "import ssl, sys; p = ssl.get_default_verify_paths(); sys.exit(not (p.cafile or p.capath))" && return 0
  v=$("$python" -c "import sys; print('%d.%d' % sys.version_info[:2])")
  echo "This Python has no certificates yet, so it cannot read web addresses. In Applications open the folder \"Python $v\" and"
  echo "double-click \"Install Certificates.command\". Then choose this module again."
  return 1
}
with_node() { node22 || { echo "node 22 or later is needed: https://nodejs.org"; return 1; }; "$@"; }
start() {
  case $1 in
    agenda)   venv agenda 10 && certificates agenda && agenda/.venv/bin/python agenda/agenda_setup.py ;;
    calendar) venv agenda 10 && agenda/.venv/bin/python agenda/calendar_auth.py ;;
    gmail)    venv agenda 10 && { agenda/.venv/bin/python agenda/gmail_auth.py || (( $? == 2 )); } ;; # 2: linked, checked later
    garmin)   venv garmin 9 && certificates garmin && garmin/.venv/bin/python garmin/garmin_key.py ;;
    strava)   with_node strava-worker/setup.sh ;;
    phone)    with_node phone/setup.sh ;;
    screen)   schermo/installa.sh attiva ;;
  esac
}
menu() {
  local n m
  while (( ! eof )); do
    echo; echo "Optional modules. The app works without them, and you can add them later."
    modules
    printf 'Number of a module to set up, or Enter to finish: '
    n=""
    IFS= read -r n || { eof=1; echo; }
    [[ -n "$n" ]] || return 0
    if [[ "$n" != [1-7] ]]; then echo "Write a number from 1 to ${#MODULES}."; continue; fi
    m="$MODULES[$n]"
    echo; echo "$TITLE[$m]"; echo "$NEEDS[$m]"; echo
    if start $m; then [[ -z "${NEXT[$m]:-}" ]] || echo "$NEXT[$m]"
    else echo "Not finished. You can try again now or another time."; fi
  done
}

# ---------- commands ----------
check() {
  local bad=0 out there; local -a old
  echo "Tools"
  tools || bad=1
  echo "App"
  if [[ -f "$LOCAL" ]]; then
    if out=$(settings read); then
      row ok "settings in $LOCAL"
      old=("${(@f)out}")
      [[ -z "$old[5]" || -d "$(full "$old[5]")" ]] || row missing "the vault folder $old[5]"
    else row wrong "$LOCAL: $(why read)"; bad=1; fi
  else row default "no $LOCAL yet: the app starts from the values of web/config.js"; fi
  if [[ -e "$APP" ]]; then
    there=$(plutil -extract CFBundleIdentifier raw -o - "$APP/Contents/Info.plist" 2>/dev/null) || there="unknown"
    if [[ "$there" != "$ID" ]]; then row wrong "$(short "$APP") is another app (bundle id $there)"; bad=1
    else
      row ok "$(short "$APP")"
      out=$(plutil -extract OS27ProjectDir raw -o - "$APP/Contents/Info.plist" 2>/dev/null) || out=""
      [[ "$out" == "$ROOT" ]] || row note "it was built from $(short "$out"): run ./setup.sh here to use this copy"
    fi
  else row missing "$(short "$APP"): run ./setup.sh"; bad=1; fi
  echo "Modules, all optional"
  modules
  if [[ -e "$CONF/llm.json" ]]; then row ok "local language model: $(short "$CONF/llm.json")"
  else row off "local language model: see README.md"; fi
  return $bad
}

uninstall() {
  local p there answer; local -a jobs
  if pgrep -x OS27 >/dev/null; then fail "27 OS is open. Quit it from its menu, then start again."; fi
  jobs=("$JOBS"/local.os27.*.plist(N))
  if [[ -e "$APP" ]]; then
    there=$(plutil -extract CFBundleIdentifier raw -o - "$APP/Contents/Info.plist" 2>/dev/null) || there="unknown"
    [[ "$there" == "$ID" ]] || fail "$(short "$APP") is another app (bundle id $there). Nothing was removed."
  fi
  if [[ ! -e "$APP" ]] && (( ! ${#jobs} )); then echo "Nothing to remove: 27 OS is not in $(short "$APPS"). For another folder: OS27_APPS_DIR=/path ./setup.sh --uninstall"
  else
    echo "This removes:"
    [[ ! -e "$APP" ]] || echo "  $(short "$APP")"
    for p in $jobs; do echo "  $(short "$p")"; done
    printf 'Continue? [y/N] '
    answer=""
    IFS= read -r answer || echo
    [[ "$answer" == [yY]* ]] || { echo "Nothing was removed."; return 0; }
    for p in $jobs; do
      launchctl bootout "gui/$UID/${p:t:r}" 2>/dev/null || true
      rm -f "$p"
    done
    rm -rf "$APP"
    echo "Removed."
  fi
  echo "Still there, to delete by hand if you do not want them any more:"
  local -a rest; rest=("$HOME/Library/Application Support/OS27"(N) "$CONF"(N) "$HOME/Library/Preferences/$ID.plist"(N) "$HOME/Applications/27 OS Schermo"(N) "$HOME"/Library/Logs/os27-*.log(N))
  for p in $rest; do echo "  $(short "$p")"; done
  echo "  $(short "$ROOT") (this folder, with your settings)"
  [[ ! -e "$CONF/phone.json" ]] || echo "  the Worker os27-phone on your Cloudflare account"
  [[ ! -e "$CONF/strava.json" ]] || echo "  the Worker os27-strava on your Cloudflare account"
}

case $mode in
  check) check; exit ;;
  uninstall) uninstall; exit ;;
esac
echo "27 OS setup"
echo; echo "This Mac"
tools || fail "something the app needs is missing (see above). Get it, then run ./setup.sh again."
questions
echo
if (( install )); then ./build.sh --install; else ./build.sh; fi
(( yes )) || menu
echo
if (( install )); then echo "Done. Open the app with:  open \"$APP\""; else echo "Done. To install it later:  ./build.sh --install"; fi
echo "What is ready and what is missing:  ./setup.sh --check"
