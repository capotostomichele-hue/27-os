#!/bin/zsh
# Checks the phone app in headless Chrome (390x844) with made-up data: no account, no network outside this Mac.
# It serves phone/web with phone/tools/mock-server.js and opens the page with a test pairing link. It fails if there is a JavaScript
# error, or if one of these does not work:
#   - drawing, pairing, every tab of the dock (also Tomorrow and with an old briefing), touch targets of at least 44 px;
#   - queue: a tick without network waits and leaves later, moves, people, proposals, study timer, meals, notifications, also when the
#     Worker has new push keys;
#   - the cards that follow the clock of the phone (10:40 and 19:10), the month of the workouts, the last run, the animations;
#   - a whole workout without network, also when the app is closed half way, and the phone when its link is over (pwa-gym.js).
# Usage: phone/tools/pwa-check.sh [screenshot.png]
#   DAY=YYYY-MM-DD  day of the made-up data (default: today)   CHROME=path  another Chrome
set -euo pipefail
cd "$(dirname "$0")/../.."
SHOT=${1:-}
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
[[ -x "$CHROME" ]] || { echo "manca Google Chrome in /Applications" >&2; exit 2; }
TMP=$(mktemp -d "${TMPDIR:-/tmp}/os27-pwa.XXXXXX")
FAKE_NOW="${DAY:-$(date +%Y-%m-%d)}T10:40"
PIDS=()
: > "$TMP/servers"
stop() { kill $PIDS $(cat "$TMP/servers" 2>/dev/null) 2>/dev/null || true }
trap stop EXIT
trap 'exit 130' INT TERM HUP

start_server() { # $1 = fake time, [$2 = briefing]
  local log="$TMP/server-$PART.log"
  PORT=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
  node phone/tools/mock-server.js phone/web "$PORT" "${2:-phone/web/dev/fake-briefing.json}" --test --fake-now="$1" > "$log" 2>&1 &
  echo $! >> "$TMP/servers"
  for i in {1..50}; do grep -q '^READY' "$log" 2>/dev/null && break; sleep 0.1; done
  URL=$(sed -n 's/^READY //p' "$log")
  [[ -n "$URL" ]] || { echo "il server finto non parte:" >&2; cat "$log" >&2; exit 1; }
  BASE=${URL%%#*}; FRAG=${URL#*#}
}

drive() { # $1 = profile, $2 = url, $3 = result, [$4 = screenshot]
  node phone/tools/pwa-drive.js "$CHROME" "$TMP/profile-$1" "$2" "$3" ${4:-} || true
  cat "$3" 2>/dev/null || echo '{}'
}

FAIL=0
check() { # $1 = json, $2 = JavaScript expression on r (the result), $3 = message
  if EXPR="$2" node -e 'const r = JSON.parse(process.argv[1]); const x = process.env.EXPR; process.exit((/^const /.test(x) ? new Function("r", x)(r) : eval("(" + x + ")")) ? 0 : 1)' "$1" 2>/dev/null; then :; else
    echo "FALLITO: $3" >&2; FAIL=1; fi
}

SHOW='node -e "try{const c=JSON.parse(process.argv[1]).checks;console.log(Object.keys(c).filter(k=>k.startsWith(process.argv[2])).map(k=>k+\"=\"+(c[k]&&typeof c[k]===\"object\"?JSON.stringify(c[k]):c[k])).join(\" \"))}catch(e){}"'
DOCK_OK='r.checks.dkSmall.length === 0 && r.checks.dkWide.length === 0 && r.checks.dkGap.length === 0 && r.checks.dkLost.length === 0 && r.checks.dkCur.join() === "1,1,1,1,1,0"'

# Each part has its own server and its own Chrome profile, so that the parts run at the same time.

# morning: drawing, line of the day, queue without network
part_queue() {
  start_server "$FAKE_NOW"
  R=$(drive a "${BASE}?test=queue#${FRAG}" "$TMP/result-queue.json")
  check "$R" 'r.checks && r.checks.ready' "la pagina non si è disegnata"
  check "$R" 'Array.isArray(r.errors) && r.errors.length === 0' "errori JS: $(node -e 'try{console.log((JSON.parse(process.argv[1]).errors||[]).join(" | "))}catch(e){}' "$R")"
  check "$R" 'r.checks.hashGone' "il frammento di abbinamento resta nell'indirizzo"
  check "$R" 'r.checks.segments >= 5 && r.checks.needle' "manca la linea del giorno o l'ago"
  check "$R" '["sec-cervello","sec-vita","sec-todo","sec-focus","sec-study","sec-train","sec-body","sec-schemi","sec-food","sec-prop","sec-vetro","sec-ricordi"].every(s => r.checks.sections.includes(s))' "manca una sezione: $(node -e 'try{console.log(JSON.parse(process.argv[1]).checks.sections.join(","))}catch(e){}' "$R")"
  check "$R" 'r.checks.vitaFirst === "sec-cervello" && r.checks.vitaCards === 5 && r.checks.vitaTicks === 0 && r.checks.glassSwitch === 1' "le cinque card non stanno in cima a oggi: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.vitaFirst,c.vitaCards,c.vitaTicks,c.glassSwitch)}catch(e){}' "$R")"
  check "$R" 'r.checks.vitaOrder.join() === "v-sto,v-oggi-fare,v-vedere,v-obiettivi,v-scade" && r.checks.vitaMaxRows <= 5' "ordine delle card o più di 5 righe: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.vitaOrder.join(),c.vitaMaxRows)}catch(e){}' "$R")"
  check "$R" 'r.checks.giRows === 4 && r.checks.giDays === 7 && r.checks.giCap === "Mancano 8" && r.checks.giList === 4 && r.checks.giShut === true' "«Il giorno» non va: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.giRows,c.giDays,c.giCap,c.giList,c.giShut)}catch(e){}' "$R")"
  check "$R" 'r.checks.goRows >= 4 && r.checks.goBad.length === 0 && r.checks.goSmall === 0' "un tocco sulle card non porta alla sua sezione: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.goRows,c.goSecs.join(),"rotte:",c.goBad.join(),"basse:",c.goSmall)}catch(e){}' "$R")"
  check "$R" '!r.checks.sections.includes("sec-people")' "la sezione Persone resta in oggi accanto a «Chi devo vedere»"
  check "$R" 'r.checks.vedRows === 5 && r.checks.vedSent === 2 && !/Riunione/.test(r.checks.fareText) && /Esame Chimica/.test(r.checks.fareText)' "«Chi devo vedere» o l'esame in «Cosa devo fare oggi» non vanno: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.vedVerdict,c.vedRows,c.vedSent)}catch(e){}' "$R")"
  check "$R" '/Troppo lento/.test(r.checks.obText) && /Scrivilo sul Mac/.test(r.checks.obText) && r.checks.obButtons === 1 && r.checks.obGoto === true && /^Controllo del/.test(r.checks.firstProp)' "«I miei obiettivi» ha pulsanti di troppo, «Rispondi in Proposte» non porta a Proposte o la domanda della fase non è la prima proposta"
  check "$R" '!r.checks.sections.includes("sec-exams") && !r.checks.sections.includes("sec-agenda")' "Esami o Agenda restano in oggi"
  check "$R" 'r.checks.vitaVerdict === "Adesso Analisi 1 fino alle 11:30, poi 5 cose, 1 in ritardo."' "la frase di «Cosa devo fare oggi» non segue l'orologio: $(node -e 'try{console.log(JSON.parse(process.argv[1]).checks.vitaVerdict)}catch(e){}' "$R")"
  check "$R" 'r.checks.captureBar && r.checks.dockStart === "oggi,Oggi,Oggi"' "mancano le voci della dock o ＋, o non si apre su Oggi: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.captureBar,c.dockStart)}catch(e){}' "$R")"
  check "$R" 'r.checks.viewport === "390x844" && !r.checks.overflowX' "lo schermo non è 390x844 o la pagina sborda: $(node -e 'try{console.log(JSON.parse(process.argv[1]).checks.viewport)}catch(e){}' "$R")"
  check "$R" '!r.checks.evening' "«Stasera» compare prima delle 18"
  check "$R" 'r.checks.tickDoneOffline && r.checks.pendingMark && r.checks.statusPending && r.checks.idbPending === 1' "la spunta senza rete non resta in coda «in attesa»"
  check "$R" 'r.checks.delivered && r.checks.pendingAfter === 0' "la spunta non arriva al server quando torna la rete"
  check "$R" 'r.checks.tomorrow' "il selettore Domani non mostra il giorno dopo"
  check "$R" 'Array.isArray(r.checks.tomorrowSections) && r.checks.tomorrowSections.includes("sec-exams") && !r.checks.tomorrowSections.includes("sec-vita")' "Domani: mancano gli Esami o ci sono le card: $(node -e 'try{console.log(JSON.parse(process.argv[1]).checks.tomorrowSections.join(","))}catch(e){}' "$R")"
  check "$R" 'r.checks.burstDelivered' "due spunte di fila: la seconda resta «in attesa» con la rete"
  check "$R" 'r.checks.sentKept && r.checks.sentStillDone' "un briefing più nuovo ma senza la spunta applicata la toglie dalla coda"
  check "$R" 'r.checks.needleOnlyRedraw' "ogni 30 secondi si ridisegna tutta la pagina, non solo la linea del giorno"
  check "$R" 'r.checks.monthCells >= 28 && r.checks.monthToday && /^\d+ allenament[io] su \d+ previsti/.test(r.checks.monthSum)' "manca il calendario del mese in Allenamento: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.monthCells,c.monthToday,c.monthSum)}catch(e){}' "$R")"
}

# study timer: start, pause, saved copy, end
part_focus() {
  start_server "$FAKE_NOW"
  R=$(drive f "${BASE}?test=focus#${FRAG}" "$TMP/result-focus.json")
  check "$R" 'r.checks.ready && r.errors.length === 0' "cronometro: errori JS: $(node -e 'try{console.log((JSON.parse(process.argv[1]).errors||[]).join(" | "))}catch(e){}' "$R")"
  check "$R" 'r.checks.fcRunning && r.checks.fcPaused && r.checks.fcResumed && /^40:0\d$/.test(r.checks.fcText)' "cronometro: avvio, pausa o ripresa non vanno: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.fcRunning,c.fcPaused,c.fcResumed,c.fcText)}catch(e){}' "$R")"
  check "$R" 'r.checks.fcSaved && r.checks.fcDelivered && r.checks.fcCleared && r.checks.fcRow' "cronometro: la sessione non si salva o non arriva al server: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.fcSaved,c.fcDelivered,c.fcCleared,c.fcRow)}catch(e){}' "$R")"
  if [[ -n "$SHOT" ]]; then
    drive g "${BASE}?test=focusrun#${FRAG}" "$TMP/result-focusrun.json" "${SHOT%.png}-focus.png" > /dev/null
  fi
}

# a late item moved to today
part_move() {
  start_server "$FAKE_NOW"
  R=$(drive m "${BASE}?test=move#${FRAG}" "$TMP/result-move.json")
  check "$R" 'r.checks.ready && r.errors.length === 0' "sposta: errori JS: $(node -e 'try{console.log((JSON.parse(process.argv[1]).errors||[]).join(" | "))}catch(e){}' "$R")"
  check "$R" 'r.checks.mvToday === 1 && r.checks.mvTomorrow === 1' "sposta: mancano «Oggi» o «Domani»: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.mvToday,c.mvTomorrow)}catch(e){}' "$R")"
  check "$R" 'r.checks.mvDelivered && r.checks.mvRow' "sposta: la voce non arriva al server o la riga non si vede spostata: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.mvId,c.mvDelivered,c.mvRow)}catch(e){}' "$R")"
}

# a person marked as heard, and the answer to a proposal
part_people() {
  start_server "$FAKE_NOW"
  R=$(drive v "${BASE}?test=vedere#${FRAG}" "$TMP/result-vedere.json")
  check "$R" 'r.checks.ready && r.errors.length === 0 && !r.checks.exception' "vedere: errori JS: $(node -e 'try{const r=JSON.parse(process.argv[1]);console.log((r.errors||[]).join(" | "),r.checks.exception)}catch(e){}' "$R")"
  check "$R" 'r.checks.vedDelivered && r.checks.vedGone && /1 persona da sentire/.test(r.checks.vedAfter)' "vedere: «Sentito» non arriva al server o la card non si aggiorna: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.vedDelivered,c.vedGone,c.vedAfter)}catch(e){}' "$R")"
  check "$R" 'r.checks.faseDelivered && r.checks.obAsk && !r.checks.obAskAfter' "fase: la risposta non arriva al server o «Rispondi in Proposte» resta"
}

# settings, last run, animations, tooltips
part_motion() {
  start_server "$FAKE_NOW"
  R=$(drive n "${BASE}?test=moto#${FRAG}" "$TMP/result-moto.json")
  check "$R" 'r.checks.ready && r.errors.length === 0 && !r.checks.exception' "moto: errori JS: $(node -e 'try{const r=JSON.parse(process.argv[1]);console.log((r.errors||[]).join(" | "),r.checks.exception)}catch(e){}' "$R")"
  check "$R" 'r.checks.title === "27 OS" && /^Animazioni/.test(r.checks.leftText) && /Sedute non ancora sul Mac: 0\./.test(r.checks.leftText) && r.checks.small14 === 0' "nome, impostazioni o bersagli: $(eval "$SHOW" '"$R"' left)"
  check "$R" '/Ultima corsaieri/.test(r.checks.runText) && /5,2 km/.test(r.checks.runText) && /Passo in crescita, battito salito\./.test(r.checks.runText) && r.checks.runBars === 11' "«Ultima corsa» non va: $(eval "$SHOW" '"$R"' run)"
  check "$R" 'r.checks.moOpen > 5 && r.checks.moReal && r.checks.moEnd === 0 && r.checks.moSame && r.checks.moData === 0 && r.checks.moTick === "cerchio" && r.checks.moSwitch > 2 && r.checks.moBack > 5 && r.checks.moGym <= 1 && r.checks.moOff === 0' "animazioni: $(eval "$SHOW" '"$R"' mo)"
  check "$R" '/^Km 1, ieri\nPasso 6:10 \/km\nBattito 140 bpm/.test(r.checks.tipRun) && /: /.test(r.checks.tipMonth)' "etichette: $(eval "$SHOW" '"$R"' tip)"
}

# meals: the sentence waits, the proposal of the Mac comes back
part_meals() {
  start_server "$FAKE_NOW"
  R=$(drive e "${BASE}?test=pasto#${FRAG}" "$TMP/result-pasto.json" ${SHOT:+${SHOT%.png}-pasto.png})
  check "$R" 'r.checks.ready && r.errors.length === 0 && !r.checks.exception && !r.checks.overflowX' "pasti: errori JS o pagina larga: $(node -e 'try{const r=JSON.parse(process.argv[1]);console.log((r.errors||[]).join(" | "),r.checks.exception)}catch(e){}' "$R")"
  check "$R" 'r.checks.mealField && r.checks.mlKeep && r.checks.mlEmpty && /^Pranzo: 100 g di riso e una melaIn attesa/.test(r.checks.mlOffline) && /il Mac lo legge/.test(r.checks.mlSent) && r.checks.mlItem' "pasti: la frase non resta in vista o non parte giusta: $(eval "$SHOW" '"$R"' ml)"
  check "$R" 'r.checks.mlGone && /440 kcal/.test(r.checks.mlProp) && r.checks.mlGo && r.checks.mlHidden && r.checks.mlYes && r.checks.mlOpen && r.checks.mlDock === "Cibo, 1 pasto da confermare|Oggi, 3 proposte da decidere|1 su 3"' "pasti: la proposta non torna o non si decide: $(eval "$SHOW" '"$R"' ml)"
}

# dock: every tab, the counters, the text field, tomorrow, a reload
part_dock() {
  start_server "$FAKE_NOW"
  R=$(drive d "${BASE}?test=dock#${FRAG}" "$TMP/result-dock.json")
  check "$R" 'r.checks.ready && r.errors.length === 0 && !r.checks.exception && !r.timeout' "dock: errori JS: $(node -e 'try{const r=JSON.parse(process.argv[1]);console.log((r.errors||[]).join(" | "),r.checks.exception,r.timeout)}catch(e){}' "$R")"
  check "$R" 'const k = r.checks.dk, has = (v, l) => l.split(" ").every(x => k[v].includes(x)); return has("oggi", "sec-cervello v-sto v-oggi-fare v-obiettivi sec-giorno sec-prop") && has("agenda", "line v-vedere v-scade sec-todo") && has("studio", "sec-focus sec-study") && has("corpo", "v-sto sec-train sec-body sec-schemi") && k.cibo.join() === "sec-food" && has("impostazioni", "sec-vetro sec-impost sec-app sec-ricordi")' "dock: una voce non mostra le sue sezioni: $(eval "$SHOW" '"$R"' dk)"
  check "$R" "$DOCK_OK" "dock: bersagli piccoli, pagina larga, ultima riga coperta o sezioni senza voce: $(eval "$SHOW" '"$R"' dk)"
  check "$R" 'r.checks.dkTitle.join() === "Oggi,Agenda,Studio,Corpo,Cibo,Impostazioni" && r.checks.dkGear === "Chiudi le impostazioni false" && r.checks.dkBack === "cibo" && r.checks.dkNav === "NAV Sezioni"' "dock: titoli o ingranaggio: $(eval "$SHOW" '"$R"' dk)"
  check "$R" 'r.checks.dkLabels.join("|") === "Oggi, 3 proposte da decidere|Agenda, 1 in ritardo|Studio|Corpo|Cibo" && r.checks.dkDots.join("|") === "3|1|||" && r.checks.dkTomDots.join("|") === "3|1|||"' "dock: pallini: $(eval "$SHOW" '"$R"' dk)"
  check "$R" 'r.checks.dkScroll.join() === "0,240,0" && r.checks.dkReload === "corpo,Corpo,Corpo"' "dock: una voce non ritrova il suo punto, ritoccarla non va in cima o la ricarica cambia voce: $(eval "$SHOW" '"$R"' dk)"
  check "$R" 'const t = r.checks.dkTom; return r.checks.dkTomTitle === "Domani" && ["line", "sec-todo", "sec-exams"].every(x => t.oggi.includes(x)) && Object.values(t).every(x => x.length > 0) && t.cibo.join() === "empty"' "dock: Domani lascia una voce vuota: $(eval "$SHOW" '"$R"' dkTom)"
  check "$R" 'r.checks.dkWrite === "true|true|true|true|" && r.checks.dkSent === "true|true|true" && r.checks.dkItem && r.checks.dkToast && r.checks.dkShut && r.checks.dkDraft.join() === "true,true,a metà"' "dock: il campo di ＋ non si apre a fuoco, non manda o non si richiude vuoto: $(eval "$SHOW" '"$R"' dk)"
  check "$R" 'r.checks.bar.join() === "0 visible,316 visible,300 visible,0 hidden,300 visible,0 visible"' "dock: con la finestra rimasta corta dopo la tastiera la barra non torna in fondo, o le voci restano mentre si scrive: $(eval "$SHOW" '"$R"' bar)"
}

# notifications already allowed: the subscription reaches the server, or the button to try again stays
part_push() {
  start_server "$FAKE_NOW"
  R=$(GRANT_NOTIFY=1 drive p "${BASE}?test=push#${FRAG}" "$TMP/result-push.json")
  check "$R" 'r.checks.ready && r.errors.length === 0' "con le notifiche permesse la pagina non si disegna o ha errori: $(node -e 'try{console.log((JSON.parse(process.argv[1]).errors||[]).join(" | "))}catch(e){}' "$R")"
  check "$R" 'r.checks.pushPerm === "granted" && ((r.checks.pushState === "ok" && r.checks.pushSubs > 0) || (r.checks.pushState === "missing" && r.checks.pushButton))' "notifiche permesse ma senza sottoscrizione né pulsante: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.pushPerm,c.pushState,c.pushSubs,c.pushButton)}catch(e){}' "$R")"
}

# the Worker has another key for the notices: a new subscription takes the place of the old one, or the button comes back
part_pushkey() {
  start_server "$FAKE_NOW"
  R=$(GRANT_NOTIFY=1 drive pk "${BASE}?test=pushkey#${FRAG}" "$TMP/result-pushkey.json")
  check "$R" 'r.checks.ready && r.errors.length === 0 && !r.checks.exception' "chiave delle notifiche: errori JS: $(node -e 'try{const r=JSON.parse(process.argv[1]);console.log((r.errors||[]).join(" | "),r.checks.exception)}catch(e){}' "$R")"
  check "$R" 'r.checks.pkNew && r.checks.pkSame && r.checks.pkButton && r.checks.pkTouch' "con una chiave nuova del Worker la sottoscrizione vecchia resta, o manca «Attiva notifiche»: $(eval "$SHOW" '"$R"' pk)"
}

# screenshot
part_shot() {
  if [[ -n "$SHOT" ]]; then
    start_server "$FAKE_NOW"
    drive b "${BASE}#${FRAG}" "$TMP/result-shot.json" "$SHOT" > /dev/null
    [[ -s "$SHOT" ]] || { echo "FALLITO: screenshot non salvato" >&2; FAIL=1; }
  fi
}

# evening
part_evening() {
  start_server "${FAKE_NOW%%T*}T19:10"
  R=$(drive c "${BASE}#${FRAG}" "$TMP/result-evening.json" ${SHOT:+${SHOT%.png}-sera.png})
  check "$R" 'r.checks && r.checks.ready && r.errors.length === 0' "di sera la pagina non si disegna o ha errori"
  check "$R" 'r.checks.evening' "alle 19:10 manca la riga «Stasera»"
  check "$R" 'r.checks.sections.includes("sec-todo") && r.checks.todoRows === 5' "di sera «Stasera» toglie posto alle incombenze"
  check "$R" 'r.checks.vitaVerdict === "Restano 3 cose, 1 in ritardo." && r.checks.vitaRows === 0 && r.checks.vedVerdict === "Oggi nessun incontro, 2 persone da sentire." && r.checks.vedRows === 4' "alle 19:10 «Cosa devo fare oggi» o «Chi devo vedere» non sono giuste: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.vitaVerdict,c.vitaRows,c.vedVerdict,c.vedRows)}catch(e){}' "$R")"
  check "$R" 'r.checks.viewport === "390x844" && !r.checks.overflowX' "di sera la pagina sborda"
}

# a briefing with fewer fields: three cards and the section of the people
part_old() {
  node -e 'const fs=require("fs"),b=JSON.parse(fs.readFileSync("phone/web/dev/fake-briefing.json","utf8")),v=b.days[0].vita;delete b.gym;delete b.brain;delete b.schemi;delete b.days[0].training.run;delete v.vedere;delete v.obiettivi;delete v.oggi.exams;v.oggi.timed.forEach(x=>{delete x.meet});fs.writeFileSync(process.argv[1],JSON.stringify(b))' "$TMP/old-briefing.json"
  start_server "$FAKE_NOW" "$TMP/old-briefing.json"
  R=$(drive o "${BASE}#${FRAG}" "$TMP/result-old.json")
  check "$R" 'r.checks && r.checks.ready && r.errors.length === 0' "con un briefing ridotto la pagina non si disegna o ha errori: $(node -e 'try{console.log((JSON.parse(process.argv[1]).errors||[]).join(" | "))}catch(e){}' "$R")"
  check "$R" 'r.checks.vitaOrder.join() === "v-sto,v-oggi-fare,v-scade" && r.checks.sections.includes("sec-people") && /Riunione/.test(r.checks.fareText) && r.checks.runText === "" && r.checks.mealField' "con un briefing ridotto le card non sono quelle attese: $(node -e 'try{const c=JSON.parse(process.argv[1]).checks;console.log(c.vitaOrder.join(),c.sections.join())}catch(e){}' "$R")"
}

# the briefing is three days old (Mac switched off): the title is the day, no empty tab, no counter
part_stale() {
  node -e 'const fs=require("fs"),b=JSON.parse(fs.readFileSync("phone/web/dev/fake-briefing.json","utf8"));b.date="$TODAY-3";b.days[0].date="$TODAY-3";b.days[1].date="$TODAY-2";b.days[0].agenda.push({title:"Biblioteca"});fs.writeFileSync(process.argv[1],JSON.stringify(b))' "$TMP/stale-briefing.json"
  start_server "$FAKE_NOW" "$TMP/stale-briefing.json"
  R=$(drive s "${BASE}?test=dock#${FRAG}" "$TMP/result-stale.json")
  check "$R" 'r.checks.ready && r.errors.length === 0 && !r.checks.exception && !r.timeout' "briefing di tre giorni fa: errori JS: $(node -e 'try{const r=JSON.parse(process.argv[1]);console.log((r.errors||[]).join(" | "),r.checks.exception,r.timeout)}catch(e){}' "$R")"
  check "$R" 'const k = r.checks.dk; return ["line", "sec-todo", "sec-agenda", "sec-exams"].every(x => k.oggi.includes(x)) && Object.values(k).every(x => x.length > 0) && !k.oggi.includes("v-sto") && r.checks.dkDots.join("") === "" && !["Oggi", "Domani"].includes(r.checks.dkTitle[0])' "briefing di tre giorni fa: una voce è vuota, c'è un pallino o il titolo dice «Oggi»: $(eval "$SHOW" '"$R"' dk)"
  check "$R" "$DOCK_OK" "briefing di tre giorni fa: bersagli, larghezza, ultima riga o sezioni senza voce: $(eval "$SHOW" '"$R"' dk)"
}

# a whole workout: pwa-gym.js drives its own server and Chrome (server off = no network, SIGKILL = app closed by iOS)
part_gym() {
  mkdir -p "$TMP/palestra"
  node phone/tools/pwa-gym.js "$CHROME" "$TMP/palestra" ${SHOT:+${SHOT%.png}-palestra}
}

run() { # $1 = parts to run one after the other
  for PART in ${=1}; do part_$PART; done
  exit $FAIL
}
# The slow parts go alone, the short ones share a lane: six Chromes at a time.
LANES=(gym queue "dock push pushkey" "focus move people" "motion meals" "evening old stale shot")
for i in {1..$#LANES}; do run "$LANES[i]" > "$TMP/lane-$i.log" 2>&1 & PIDS+=($!); done
for i in {1..$#LANES}; do wait "$PIDS[i]" || { FAIL=1; echo "($LANES[i])" >&2; }; cat "$TMP/lane-$i.log" >&2; done

if (( FAIL )); then echo "pwa-check: FALLITO ($TMP)" >&2; exit 1; fi
stop # before the list of the servers goes away with the folder
rm -rf "$TMP" 2>/dev/null || true # after a failure the folder stays, to look at the results
echo "OK pwa-check 390x844 alle ${FAKE_NOW#*T} e alle 19:10${SHOT:+, screenshot $SHOT}"
