# Phone app

27 OS on the phone: a web page that you add to the Home Screen. It shows the day prepared by 27 OS on the Mac and sends back
what you tick, write, eat and lift. Without network it shows the last data received, and what you do waits on the phone until
the network is back.

The page and its API are one Cloudflare Worker on your own account. The Mac and the phone encrypt what they exchange: the
Worker stores and forwards it, it cannot read it. The interface is in Italian.

This part is optional. Without it 27 OS works on the Mac only.

## What you need

- 27 OS built and running on a Mac (see the main [README](../README.md)).
- Node.js 22 or later.
- A [Cloudflare](https://dash.cloudflare.com/sign-up) account.
- An iPhone. Notices need iOS 16.4 or later and the page added to the Home Screen. Other phones with a recent browser should
  work, but they are not tested.

## Install

The commands of this page start from the folder of the project.

1. Run:

   ```sh
   phone/setup.sh
   ```

   The script checks what is needed, opens the Cloudflare login if you are not logged in, says what it is going to create and
   asks before doing it. Then it creates a KV namespace called `os27-phone-KV`, publishes a Worker called `os27-phone`,
   creates tokens and keys, and writes the address and the tokens in `~/.config/os27/phone.json`, readable only by you.
2. In 27 OS on the Mac open **Impostazioni**, then **Telefono**, and choose **Mostra il QR**.
3. Scan the QR code with the camera of the iPhone and open the link in Safari.
4. Tap **Condividi**, then **Aggiungi alla schermata Home**, and open the page from its new icon.
5. Tap **Attiva notifiche** if you want the notices.

The QR code holds the encryption key: do not show it to anybody.

### After an update

Build the Mac app again, then run `phone/setup.sh` and answer `y` when it asks to publish again. Tokens and key stay the same, so the
phone stays linked.

`phone/worker/wrangler.local.toml` is written only the first time. If an update changes `phone/worker/wrangler.toml`, copy the new
lines into your `wrangler.local.toml` before you publish. This command shows the differences. The comment at the top, the id
and the time zone are meant to differ:

```sh
diff phone/worker/wrangler.toml phone/worker/wrangler.local.toml
```

### Options

| Command | What it does |
|---|---|
| `phone/setup.sh --reset` | New tokens and a new encryption key, like **Nuovo collegamento** in 27 OS. The phone linked so far stops working and gets no more notices. Read [the next section](#linking-the-phone-again) first. |
| `phone/setup.sh --new-push-keys` | New keys for the notices. Then open the page on the phone with network: it takes the new key by itself, or it shows **Attiva notifiche** again. |
| `CLOUDFLARE_ACCOUNT_ID=<id> phone/setup.sh` | Chooses the account, if your login has more than one. |
| `WRANGLER="wrangler" phone/setup.sh` | Uses the wrangler you have instead of `npx -y wrangler@4`. |

### Linking the phone again

After a reset the icon on the iPhone cannot be linked again: each icon has its own storage, and the new QR code makes a new icon.
What the old one has not sent to the Mac cannot leave it any more. So, before the reset:

1. Open the page on the phone with network. Under the title nothing must be «in attesa», and in its settings you must read «Sedute non
   ancora sul Mac: 0».
2. On the Mac open **Impostazioni**, then **Telefono**, and wait for an «ultimo ritiro» later than that moment. What is still on the
   Worker is encrypted with the old key, and after the reset the Mac cannot read it.

After the reset:

1. Repeat steps 2 to 5 of the installation with the new QR code.
2. Remove the old icon.

If you did the reset too early, open the old icon with network before you remove it: under «Solo su questo telefono» it shows the
workouts, the notes and the meals that the Mac has not confirmed, so you can copy them by hand. In browsers where the icon and the links
share the storage, which is not the case of the iPhone, they leave by themselves when you open the new link in the same browser.

## Configure

`phone/setup.sh` copies `phone/worker/wrangler.toml` to `phone/worker/wrangler.local.toml`, which git ignores. Change the copy, then
run `phone/setup.sh` to publish it.

- **Time zone**: `TIME_ZONE`, an IANA name. The first run writes the time zone of the Mac. The Worker uses it for the morning notice
  and for the weekly review notices (Sunday at 19:30 and Monday at 9:00).
- **Your own domain**: add this line after `preview_urls`, with a domain that is on your Cloudflare account.

  ```toml
  routes = [{ pattern = "os27.example.com", custom_domain = true }]
  ```

  The data of the page belong to its address, so the phone needs a new icon: repeat steps 2 to 5 of the installation. The old icon
  keeps working at the old address. Before you remove it, check that it has nothing «in attesa» and «Sedute non ancora sul Mac: 0».

The time of the morning notice is in 27 OS on the Mac, under Impostazioni, Telefono.

## How the data are protected

- The day, the items sent by the phone and the text of the notices about your day are encrypted with AES-256-GCM. The key is only in
  `~/.config/os27/phone.json` and on the phone. If the browser can store a `CryptoKey`, the page keeps it in a form that cannot be
  exported, otherwise as plain bytes.
- The link in the QR code has token and key after `#`: browsers do not send that part to the server. On the iPhone a page on the
  Home Screen does not share its storage with Safari, so the two exchange token and key once through the Worker, encrypted with a
  throwaway key, under a code that works once and expires after 24 hours.
- The Mac and the phone have two different tokens. The Worker only has their SHA-256, and each route accepts only the token it is
  made for.
- Whoever controls your Cloudflare account can replace the page, and a page changed on purpose could read what the phone shows. Protect
  that account with two-factor login.
- A link with a token that the Worker does not know does not take the place of the one that works.
- The page itself is public, like any web page: whoever knows the address sees it empty. Do not put anything personal in `phone/web/`.
- The Worker, and so Cloudflare, can see when the Mac and the phone connect and from which IP address, how large the encrypted
  data are, the push address of the phone, your time zone, the time chosen for the morning notice, the times of the planned notices,
  whether the review of a week is done, whether its notice is muted, also because of a holiday, and whether something is waiting for a
  confirmation.

### If you lose the phone

1. Erase it with Find My. It is the only way to delete everything that is on it.
2. Run `phone/setup.sh --reset`. From then on the phone cannot read or send anything and gets no more notices.

The reset alone is not enough. The first time the page opens with network after it, the page deletes the link, the last day and the
workouts that the Mac already has. Until then, and always without network, it shows the last day it received to anybody who can unlock
the phone. What the Mac had not confirmed stays on the phone even after that. The page opened in Safari during the installation has its
own copy of the link and of the last day, and deletes it only when it is opened too.

### What the Worker keeps

| Key in KV | Content | Until |
|---|---|---|
| `briefing` | the last day received from the Mac, encrypted | the next one |
| `inbox:*` | items sent by the phone, encrypted | the Mac confirms them |
| `cid:*` | ids of those items, so that a retry is not a copy | 48 hours |
| `push:subs` | push addresses, 3 at most | the push service says that they are over, or a reset |
| `push:when`, `push:sent` | time of the morning notice, last day it was sent | replaced |
| `push:plan`, `push:planSent` | planned notices, encrypted, and those already sent | 50 hours, 2 hours |
| `review:*`, `rvsent:*` | is the review of the week done, was the notice sent | 21 days, 14 days |
| `pair:*` | the exchange between Safari and the Home Screen, encrypted | first use or 24 hours |

## Limits

- The Mac has to be awake with 27 OS open to prepare the day and to receive what the phone sends. The notices leave from the Worker,
  also when the Mac is asleep, but the morning one only if the last day received is less than 48 hours old.
- The page shows today and tomorrow. If the Mac has been off for some days, it shows the last day received, with its date.
- A day can be 64 KB at most; the Mac leaves out the least important parts to stay within it. The queue holds 200 items of 8 KB.
- 60 requests a minute for each token.
- With the Mac awake all day, 27 OS looks for new items every 2 minutes (720 KV lists in 24 hours) and sends the day at most every 2
  minutes, only if it has changed. The free plan of Workers KV allows
  [1,000 lists and 1,000 writes a day](https://developers.cloudflare.com/kv/platform/pricing/).
- iOS deletes the data of a page when its icon is removed from the Home Screen. Before you remove it, open it with network and check
  that nothing is «in attesa» under the title and that in its settings you read «Sedute non ancora sul Mac: 0».

## Photos of the exercises

None is included: an icon stands in their place. `phone/web/gym-photos.js` explains how to add your own.

## Remove everything

Run these commands one at a time: the first two ask for a confirmation.

```sh
npx wrangler@4 delete --config phone/worker/wrangler.local.toml
npx wrangler@4 kv namespace delete --binding KV --config phone/worker/wrangler.local.toml
rm phone/worker/wrangler.local.toml ~/.config/os27/phone.json
```

Then remove the icon from the phone.

## For developers

| Folder in `phone/` | Content |
|---|---|
| `web/` | the page: plain HTML, CSS and JavaScript, without a build step |
| `web/dev/` | the invented day used by the checks, never published |
| `worker/` | the Worker, without dependencies, and its tests |
| `tools/` | checks of the page in headless Chrome |

`ask.js`, `gym.js`, `gym-catalog.js`, `motion.js`, `run.js` and `sky.js` in `phone/web/` are copies of the files with the same name in
the `web/` of the project: change the original, then copy it. `phone/web/icon-data.js` is written by `node tools/build-icons.js`, run
from the folder of the project.

### Tests

The Worker and `setup.sh`, without network and without an account; `setup.sh` runs with a fake `npx` and a temporary home folder:

```sh
(cd phone/worker && node --test)
```

The page in headless Chrome (macOS, Google Chrome), with the invented day of `phone/web/dev/fake-briefing.json` and a local server
that answers like the Worker:

```sh
phone/tools/pwa-check.sh
```

### API

Every request except the two marked public needs `Authorization: Bearer <token>`. Bodies and answers are JSON. `iv` and `ct` are the
initialisation vector and the ciphertext of AES-256-GCM, in base64url.

| Route | Who | Body or answer |
|---|---|---|
| `PUT /api/briefing` | Mac | `{v: 1, iv, ct, ts, notify?}`; `notify: true` also sends the notice «C'è una cosa da confermare» |
| `GET /api/briefing` | both | `{v, iv, ct, ts}`, or 404 |
| `POST /api/inbox` | phone | `{id, iv, ct, ts}` gives `{id}` |
| `GET /api/inbox?after=<id>` | Mac | `{items: [{id, cid, iv, ct, ts}], last}` |
| `POST /api/inbox/ack` | Mac | `{upTo, ids?}` deletes the items received |
| `POST /api/push/subscribe` | phone | the push subscription of the browser |
| `PUT /api/push/when` | Mac | `{hour, minute}` of the morning notice |
| `POST /api/push/send` | Mac | `{iv, ct}`, one notice now |
| `PUT /api/push/plan` | Mac | `{items: [{at, iv, ct}]}`, up to 24 notices in the next 50 hours; replaces the plan |
| `PUT /api/review` | Mac | `{weeks: [{week: "YYYY-Www", done, mute?, muteMon?}]}`, 1 to 4 weeks |
| `POST /api/pair` | phone | `{iv, ct}` gives `{code}` |
| `POST /api/pair/claim` | public | `{code}` gives `{iv, ct}` once |
| `GET /api/push/vapid` | public | `{key}`, the public key of the notices |

A wrong token gets a 401: the link is over, and the page deletes its data. A Worker without the SHA-256 of its two tokens answers 503
instead, so a mistake in the setup deletes nothing.

A notice of the Mac is the encrypted JSON `{id, title, body, at}`.

### The day (briefing)

Encrypted JSON written by `phoneBriefing` in `web/logic.js`. The page ignores fields it does not know, and a missing field hides its
section. Days are `YYYY-MM-DD`, times `HH:MM`, instants milliseconds. The page does not use the first `date`, `priorities`, `status`
and a few more fields that are not listed here, such as `short` and `missing` in the cards.

- `date`, `generated`, `applied`: the day it was made for, when it was made, and the last item of the phone already applied.
- `days`: today and tomorrow. For each day:
  - `date`, `where {text, atHome}`
  - `timeline [{time, endTime, kind, title}]`, `agenda [{time, title, kind}]`
  - `todo [{id, text, time, late, done, movable}]`; `late` is a number of days
  - `study {done, planned, subjects [{name, done, planned}]}`
  - `training {text, status, time, done, hint, light, month, run}`
    - `month {ym, first, days, sessions, planned, activeDays, delta, prevLabel, same}`; `days` has one letter for each day: `d` done,
      `p` in part, `x` missed, `o` planned, `v` holiday, `s` skipped, `r` rest, `n` before the start
    - `run {date, km, moving_s, pace_s, avg_hr, max_hr, rows [{label, pace_s, hr, elev, cmp}], zones [5 numbers, seconds], phrase, why}`
  - `food {missing [text]}`, `exams [{name, date, days}]`, `people [{name, text}]`, `priorities [text]`, `evening {text}`
  - `proposals [{key, text, kind, mac}]`
  - `body {ready, night, long}`: recovery, last night, long-term values
  - `vita`: the cards of today
    - `sto {text, rows [{text, title}]}`; a first row that starts with `Sonno 75` draws the ring
    - `giorno {done, total, vac, areas, miss, card, week}`
    - `oggi {text, timed, todo, late, n, habits, exams, push}`
    - `vedere {text, rows, more, n, ppl}`, `obiettivi {text, rows}`, `scade {text, rows, more}`
- `focus {subjects, goal, mac}`: subjects of the study timer, hours wanted each day, timer running on the Mac.
- `gym {plans, cat, last, best, recent, got, cfgRev, n}`: made by `briefBlock` in `gym.js`.
- `brain {card, facts, off, nums, more}`: the proposal of the moment and what the app remembers.
- `schemi {head, rows [{key, t, v, ask, yes, no}]}`: patterns found in the data.
- `ask`: data for the questions, made by `phonePack` in `ask.js`; `asks [{at, q, a}]`: answers of the Mac.

`phone/web/dev/fake-briefing.json` has an example of every section except `ask` and `asks`.

### The items sent by the phone

Encrypted JSON, one for each action. `t` is the kind, `at` the instant.

| `t` | Other fields |
|---|---|
| `tick` | `id`, `done` |
| `move` | `id`, `date` |
| `habit` | `id`, `date`, `v` (true, false or a number) |
| `capture` | `text` |
| `meal` | `text`, `meal` (`colazione`, `pranzo`, `cena`, `spuntini`), `date` |
| `study` | `start`, `end`, `ms`, `subject` |
| `person` | `name` |
| `decide` | `key`, `yes`: answer to a proposal |
| `vote` | `key`, `v` (`utile`, `inutile`, `annulla`, `togli`, `rimetti`) |
| `ask` | `text`: a question the phone cannot answer alone |
| `gym` | `s`: a workout |
| `gymcfg` | `part`, `c`: plans or exercises |

## Credits and licence

The icons in `phone/web/icon-data.js` are from [Phosphor](https://phosphoricons.com), MIT licence
(`web/icons/LICENSE-phosphor.txt`). The names and muscles of the exercises come from the data of
[free-exercise-db](https://github.com/yuhonas/free-exercise-db), Unlicense. The rest has the licence of the project, in the main
folder.
