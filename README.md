# 27 OS

A Mac app, with a page for the phone, that keeps habits, study hours, training, meals, deadlines and people in one place. It can read
your Google Calendar, Gmail, Strava, Garmin, Obsidian notes and screen time. Your data stay on your Mac.

**In italiano.** Un'app per Mac e telefono: abitudini, ore di studio, allenamento, pasti, scadenze e persone in un posto solo.
L'interfaccia è in italiano. Per provarla con dati finti: `tools/demo.sh`. Per installarla: `./setup.sh`.

![The tab Oggi with invented data](docs/oggi.png)

The people in the pictures do not exist: the data come from `tools/demo-data.js` and, for the phone, from
`phone/web/dev/fake-briefing.json`.

## What it does

The interface is in Italian. These are its ten tabs:

| Tab | What you find there |
|---|---|
| **Oggi** | How you are, what to do today, who to see, your goals, what expires. You write a sentence («dentista venerdì alle 15», «pagare la bolletta entro 16/12») and it goes to the right place. You can also ask a question: «quanto ho dormito?» |
| **Agenda** | The day and the week from your calendars |
| **Schermo** | Time spent on the Mac and on the iPhone, app by app |
| **Università** | Exams, credits, weighted average, the grade you still need, hours studied against hours planned, dates of an exchange application |
| **Progetto** | One thing you follow besides university, taken from a note: state, things to do, links, log. You choose its name |
| **Allenamento** | Gym and runs: the plan, sets for each muscle, records, the last run kilometre by kilometre, recovery |
| **Nutrizione** | Food diary with 375 foods, your own foods and Open Food Facts; targets for energy, macros and micronutrients |
| **Andamento** | Streaks, weekly review, body weight, sleep, heart rate, patterns between habits |
| **Personaggio** | The game: points, levels, medals and seven chapters, from Sisyphus to you |
| **Impostazioni** | Habits, targets, notices, connections, backups |

There is also an icon in the menu bar with the study timer and the habits of the day, a capture panel that opens from any app with ⌥Space, and
notifications. The [phone page](phone/README.md) shows the day, records gym sessions without network and sends everything to the Mac.

| | |
|---|---|
| ![Università](docs/universita.png) | ![Allenamento](docs/allenamento.png) |
| ![Nutrizione](docs/nutrizione.png) | ![Personaggio](docs/personaggio.png) |

<img src="docs/telefono.png" width="260" alt="The phone page with invented data">

## Try it without installing

```sh
git clone https://github.com/capotostomichele-hue/27-os.git ~/27-os
cd ~/27-os
tools/demo.sh
```

It opens the app in your browser with an invented person. It needs Node.js 22 and Python 3, installs nothing and deletes its files
when you press Ctrl-C. `tools/demo.sh empty` shows the app as it is on the first day.

## Install

You need macOS 13 or later and the Xcode command line tools (`xcode-select --install`). Nothing else for the app itself.

```sh
cd ~/27-os
./setup.sh
```

The script checks the Mac, asks five questions (first day, city, energy and protein targets, folder of the Obsidian vault), builds the
app, copies it to `~/Applications` and offers the optional modules. You can run it again at any time.

| Command | What it does |
|---|---|
| `./setup.sh --check` | shows what is ready and what is missing, changes nothing |
| `./setup.sh --yes` | no questions, no modules |
| `./setup.sh --uninstall` | removes the app and its background jobs, keeps your data |
| `git pull && ./build.sh --install` | updates the app |

Keep the folder outside `Documents`, `Desktop` and `Downloads`: macOS does not let background jobs read them, and the app runs its sync
scripts from here.

## Make it yours

- **In the app.** Habits, targets, exams, goals, people and notices are changed in the app and saved with your data. The running plan is a generic
  example: the app moves its first week and follows the days of the habit «Corsa», the weeks themselves are in `web/logic.js` (`RUN_PLAN`). Ask a
  professional before you follow it.
- **In `web/config.local.js`.** City, races, your running paces, name of the project tab, names of the notes. `setup.sh` writes this file and git
  ignores it. `web/config.js` explains every field. After a change run `./build.sh --install`. First day, city, energy, protein and folder of the
  vault count only the first time you open the app: after that they are changed in Impostazioni.

```js
window.OS27_LOCAL = {
  startDate: '2027-01-01',
  city: 'Torino',
  targets: { kcal: 2200, protein: 100 },
  races: [{ date: '2027-05-30', title: 'Mezza maratona', replaces: 'Legs' }],
  project: { name: 'Podcast', match: ['podcast'], contact: 'Giada' },
  vault: { root: '/Users/you/Documents/Notes', project: 'Podcast.md' }
};
```

## Connect what you use

Every module is optional, and `./setup.sh` guides you through each one.

| Module | What it reads or writes | What you need |
|---|---|---|
| Google Calendar, reading | your events, every 30 minutes | the «Secret address in iCal format» of the calendar, Python 3.10 |
| Google Calendar, writing | adds an event after your «Sì» | your own Google Cloud project with an OAuth client, Python 3.10 |
| Gmail | looks for deadlines in the mail, read only | the same OAuth client, Python 3.10 |
| Garmin | sleep, heart rate, recovery, activities | a personal API key of Garmin Connect |
| Strava | gym and runs | [your own Worker](strava-worker/README.md) on Cloudflare and a Strava API app, which Strava gives only to subscribers; Node.js 22 |
| Phone | the day on the phone and what you write there | [your own Worker](phone/README.md) on Cloudflare; Node.js 22 |
| Screen time | the usage data kept by macOS | Full Disk Access for a small reader that you build yourself |

### How to name the events of the calendar

The app understands an event from its title, in Italian and in part in English:

| Title | Read as |
|---|---|
| starts with `Esame`, `Appello`, `Parziale`, `Orale`, `Scritto`, or contains `ESAME` | exam |
| `Studio: Fisica`, `Fisica, ripasso`, `Lezione di Fisica` | study block, with its subject |
| `Palestra`, `Push`, `Pull`, `Legs`, `Corsa`, `Yoga` | training |
| `Dentista`, `Riunione`, `Colloquio`, `Call` | appointment |
| `Scadenza: …`, `Pagare …`, `Consegna …` | deadline |
| `Volo`, `Treno`, `Hotel`, `Airbnb` | trip |
| `Compleanno …` | birthday |
| `Pranzo`, `Lavatrice`, `Sveglia` | meal, chore, routine |

- To add the names of your courses: `agenda/.venv/bin/python agenda/agenda_setup.py --materie "analisi 1, fisica"`.
- `(esame 10/4)` in the title of a study block links it to that exam.
- A line `Apri: Scrivania › Fisica › Lezione 3` in the description of a study block adds a button that opens `~/Desktop/Fisica/Lezione 3`.
  Up to three lines that start with `•` become its things to do.

### Obsidian

Choose the folder of the vault in Impostazioni, Vault Obsidian. Until then the app does not read or write any note.

- **It reads** the open deadlines in `Scadenze.md`, the exams and the study plan in `Università.md`, the note of the project tab, the note of a
  trip and, if another tool writes one, a daily summary of your mail. [`examples/vault`](examples/vault/README.md) shows the format. The names can
  be changed in `web/config.local.js`.
- **It writes** a summary in the daily and weekly notes, between `<!-- abitudini:inizio -->` and `<!-- abitudini:fine -->` under the heading
  `## Abitudini`. If the note, the heading or the marks are missing, it adds them. At the top of the daily note it fills in `allenamento`,
  `studio_ore` and `energia` when they are empty.
- **It ticks** a checkbox in the notes of the deadlines, of the project and of the trip when you close it in the app.
- Private habits are never written.
- The switch «Metti da sola in Google Calendar le scadenze della nota Scadenze» is off. If you turn it on, the app adds the missing deadlines to
  your calendar without asking, up to five at a time.

### Job applications

Oggi can also show how many job applications are open and what to do next. The app reads them from
`~/Library/Application Support/OS27/candidature.json` and never writes there. Any program of yours can write that file:

```json
{"version": 1, "updated": "2027-01-20T09:00:00", "total": 1, "items": [
  {"id": "1", "company": "Northwind", "role": "Library assistant", "status": "Interviewing", "deadline": null,
   "since": "2027-01-12", "interview": "2027-01-26", "next": ""}]}
```

`status` is one of `To complete`, `To send`, `Submitted`, `Online assessment`, `Interviewing`, `Offer`. Without the file the line is not there.

### Language models

The app works without any model. Two can help it:

- **The model of the Mac** (macOS 26 with Apple Intelligence). It is used when a question is not understood and for unclear deadlines in the
  mail. The text does not leave the Mac.
- **A server of your choice** with an OpenAI-compatible API, for example one that runs on your Mac. It gets the sentences written on the phone and
  the meals written on the phone or on the Mac that the rules do not understand; the note you write at the end of the day, with the names of the next
  exams and the training of the next day; title and dates of unclear events. The address must start with `https`, or be on this Mac. Without these two
  files it is off:

  ```sh
  mkdir -p ~/.config/os27 && chmod 700 ~/.config/os27
  echo '{"url": "http://localhost:8080/v1/chat/completions", "model": "name-of-the-model"}' > ~/.config/os27/llm.json
  (umask 077; echo 'the-key-or-any-word' > ~/.config/os27/llm-key)
  ```

## Where your data are

- `~/Library/Application Support/OS27`: habits, meals, gym sessions and what the modules download, as JSON files. Habits, meals and gym
  have a daily copy in `backups/`, for 14 days. To move to another Mac, copy this folder.
- `~/.config/os27`: addresses, keys and tokens, readable only by you. The app never writes them in the logs.
- There is no account and no server behind the project, and the app collects no statistics.

What leaves the Mac, and only if you use it:

| To | What |
|---|---|
| Open Food Facts | the name or the barcode of a food, when you search there |
| Google | the events you confirm; the calendar and the mail are only read |
| Garmin | your key, to read your own data |
| Strava, through your Worker | the access you gave it, to read your own activities |
| your Worker on Cloudflare | the day for the phone and what the phone sends back, encrypted with a key that only the Mac and the phone have. The page of the phone comes from there too: protect that account with two-factor login |
| the model server you configured | what is written above |

## Limits

- Interface and texts are in Italian. The mail module counts working days with the Italian public holidays. The scripts for calendar, mail and
  screen time use the time zone Europe/Rome (constant `TZ`).
- Energy, protein, weight and recovery are plain rules on the numbers you enter. They are not medical advice.
- Google, Garmin, Strava and Cloudflare were tested only with simulated answers. If a connection does not work, open an issue.
- Apple does not document the format of the screen time data: it was checked on macOS 27.
- Strava allows copies of its data for seven days and no use with AI. The app does not give Strava data to a model, but it keeps up to 400 days
  of activities on your Mac: deleting them is up to you. More in [strava-worker/README.md](strava-worker/README.md).
- There are no photos of the exercises, only icons. `phone/web/gym-photos.js` explains how to add your own.
- This is a personal project, without a company or support behind it: read the code before you trust it with your data.

## For developers

No framework and no build step: the page is plain HTML, CSS and JavaScript in a `WKWebView`.

| Folder | Content |
|---|---|
| `mac/` | the macOS host in Swift: window, menu bar, notifications, files, network |
| `web/` | the page. `logic.js` has the rules, `app.js` draws, `game.js`, `food.js`, `gym.js` and `run.js` are what their names say |
| `agenda/`, `garmin/`, `schermo/` | Python scripts for calendar and mail, Garmin, screen time |
| `phone/`, `strava-worker/` | the phone page and the two Cloudflare Workers |
| `tests/`, `tools/`, `examples/` | tests, demo and checks, example notes |

| Command, from this folder | What it checks |
|---|---|
| `node --test tests/*.test.js` | rules, food, gym, game, notes, sounds |
| `tools/headless-check.sh` | every tab in headless Chrome, with invented data |
| `(cd phone/worker && node --test)` | the Worker of the phone |
| `phone/tools/pwa-check.sh` | the phone page in headless Chrome |
| `(cd strava-worker && node --test)` | the Strava Worker |
| `agenda/.venv/bin/python -m unittest discover agenda` | calendar and mail; needs the module Google Calendar |
| `python3 -m unittest discover garmin` | Garmin |
| `python3 -m unittest discover schermo` | screen time |

`tools/import-hevy.js` imports the workouts exported from Hevy. In a plain browser the console shows a 404 for `config.local.js` if you have
none: it is harmless.

## Credits

- Icons: [Ionicons](https://ionic.io/ionicons), MIT, with a few from [MingCute](https://github.com/mingcute-design/mingcute-icons), Apache 2.0,
  [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) and [Phosphor Icons](https://phosphoricons.com), MIT, and
  [game-icons.net](https://game-icons.net) by Lorc and Delapouite, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Details in
  [`web/icons/README.md`](web/icons/README.md).
- The app icon (`mac/icon.js`) and the figure with the muscles (`web/app.js`) are drawn for this project.
- Pictures of the chapters: public domain and CC0, from Wikimedia Commons, and two drawings made for the app. List in
  [`web/art/README.md`](web/art/README.md).
- Foods: [USDA FoodData Central](https://fdc.nal.usda.gov), public domain, with Italian names added here. Searches online use
  [Open Food Facts](https://world.openfoodfacts.org), whose database is under the ODbL.
- Sounds: made with [earshot](https://github.com/Leonxlnx/earshot), MIT.
- QR codes: reduced from the [QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library) of Project Nayuki, MIT.

The logos of the apps in the tab Schermo belong to their owners. 27 OS is not affiliated with Apple, Google, Garmin, Strava, Obsidian, Cloudflare
or Hevy.

## Licence

[MIT](LICENSE), except the icons and pictures listed above, which keep their own licence.
