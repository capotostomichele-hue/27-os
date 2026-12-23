#!/bin/zsh
# Tempo di utilizzo di Mac e iPhone: un giro ogni ora, al minuto 10.
#   schermo/installa.sh prepara   compila in schermo/build e scrive lì il LaunchAgent, senza attivare niente
#   schermo/installa.sh attiva    copia il programma in ~/Applications e accende il giro (poi: accesso completo al disco)
#   schermo/installa.sh spegni    ferma il giro; dati e programma restano
#
# schermo_sync.py explains what it reads. macOS shows those files only to a program with Full Disk Access: here it is
# the small program compiled from launcher.c with the script inside. After a change to one of the two, run «attiva»
# again, then remove the program from the list in System Settings and add it again.
# Needs the Command Line Tools (xcode-select --install): clang, codesign and /usr/bin/python3.
set -euo pipefail
cd "$(dirname "$0")"
LABEL=local.os27.schermo
BIN="$HOME/Applications/27 OS Schermo"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/os27-schermo.log"

prepara() {
  mkdir -p build
  # the script becomes a C string that ends with a zero
  { print 'static const unsigned char reader[] = {'; xxd -i < schermo_sync.py; print ', 0};'; } > build/reader.h
  clang -O2 -Wall -Ibuild -o build/schermo launcher.c
  codesign --force -s - -i "$LABEL" -o runtime build/schermo 2>/dev/null
  cat > "build/$LABEL.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>$BIN</string></array>
<key>StartCalendarInterval</key><dict><key>Minute</key><integer>10</integer></dict>
<key>RunAtLoad</key><true/>
<key>ProcessType</key><string>Background</string>
<key>LowPriorityIO</key><true/>
<key>Nice</key><integer>10</integer>
<key>StandardOutPath</key><string>$LOG</string>
<key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
PL
  plutil -lint -s "build/$LABEL.plist"
  echo "Pronto in $PWD/build, niente attivato."
}
spegni() { launchctl bootout "gui/$UID/$LABEL" 2>/dev/null || true; rm -f "$PLIST"; }

case "${1:-}" in
  prepara) prepara ;;
  attiva)
    prepara; spegni
    mkdir -p "$HOME/Applications" "${PLIST:h}"
    # same program: leave it there, so that the permission stays
    cmp -s build/schermo "$BIN" || cp build/schermo "$BIN"
    cp "build/$LABEL.plist" "$PLIST"
    launchctl bootstrap "gui/$UID" "$PLIST"
    echo "Giro attivo. Ora: Impostazioni > Privacy e sicurezza > Accesso completo al disco > + > $BIN" ;;
  spegni) spegni; echo "Giro spento." ;;
  *) sed -n 2,5p "${0:t}"; exit 1 ;;
esac
