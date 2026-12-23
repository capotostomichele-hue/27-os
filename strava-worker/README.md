# Strava Worker

A small Cloudflare Worker that lets 27 OS on the Mac read your Strava activities. It keeps the access to Strava, so the Mac only needs
an address and a key. 27 OS uses it to tick the gym and the run by itself (it asks for the last 14 days every 30 minutes) and to show
the last run kilometre by kilometre.

This part is optional. Without it 27 OS works, and you tick workouts by hand.

## What you need

- 27 OS on a Mac (see the main [README](../README.md)).
- Node.js 22 or later.
- A [Cloudflare](https://dash.cloudflare.com/sign-up) account. The free plan of Workers is enough for one person.
- A Strava account that can create an API app. Strava asks for
  [a paid subscription](https://developers.strava.com/docs/getting-started/) to create one.

## Install

The commands of this page start from the folder of the project.

1. Run:

   ```sh
   strava-worker/setup.sh
   ```

   The script checks what is needed, opens the Cloudflare login if you are not logged in, says what it is going to create and asks
   before doing it. Then it creates a KV namespace called `os27-strava-KV` and publishes a Worker called `os27-strava`.
2. The script stops and asks for the Client ID. Open <https://www.strava.com/settings/api> and create the app. The field that matters is
   **Authorization Callback Domain**: write the domain shown by the script, for example `os27-strava.example.workers.dev`, without
   `https://`. The other fields are free: a name of your choice, a category, the address of the Worker as website, no club.
3. Copy the Client ID and the Client Secret from that page into the Terminal. The secret does not appear while you paste it.
4. The script writes the address of the Worker and a new key in `~/.config/os27/strava.json`, readable only by you.
5. In 27 OS open **Impostazioni**, then **Strava**, and choose **Ricollega Strava**. The browser opens the page of Strava: leave the
   permission to read all your activities ticked and accept. Back in 27 OS choose **Aggiorna ora**.

You can run `strava-worker/setup.sh` again at any time, for example after an update: it asks before publishing and keeps key and
app.

| Command | What it does |
|---|---|
| `strava-worker/setup.sh --strava-app` | Asks again for the Client ID and the Client Secret. |
| `strava-worker/setup.sh --reset` | New key between the Mac and the Worker. |
| `CLOUDFLARE_ACCOUNT_ID=<id> strava-worker/setup.sh` | Chooses the account, if your login has more than one. |
| `WRANGLER="wrangler" strava-worker/setup.sh` | Uses the wrangler you have instead of `npx -y wrangler@4`. |

The script copies `strava-worker/wrangler.toml` to `strava-worker/wrangler.local.toml`, which git ignores, and only the first time. If
an update changes `wrangler.toml`, copy the new lines into your `wrangler.local.toml` before you publish.

To use your own domain, add this line after `preview_urls` in `strava-worker/wrangler.local.toml`, run `strava-worker/setup.sh` again
and change the Authorization Callback Domain on Strava:

```toml
routes = [{ pattern = "strava.example.com", custom_domain = true }]
```

## What it keeps

In KV:

- the tokens of Strava, until you call `POST /disconnect` (27 OS has no button for it) or Strava refuses them, for example because you
  have revoked the access on strava.com;
- the kcal of each activity and the runs already read (distance, times, heart rate, splits), for 48 hours;
- the code of a login that has just started, for 10 minutes.

Your name, maps, coordinates and devices are never stored. The Client ID, the Client Secret and the key are secrets of the Worker.

On the Mac, in `~/Library/Application Support/OS27`, 27 OS keeps up to 400 days of activities in `strava.json` and the details of the
last 200 runs in `runs.json`. The Worker does not delete these files: remove them yourself if you stop using Strava.

If you use the [page for the iPhone](../phone/README.md), the day that 27 OS sends to it contains the last run kilometre by kilometre,
and date, distance and time of the runs of the last 62 days. The Worker of the phone and the phone keep that day, encrypted, until the
next one arrives.

## Rules of Strava

The app you create is yours, and you are the one who has to follow the [API Agreement](https://www.strava.com/legal/api) and the
[API Policy](https://www.strava.com/legal/api_policy) of Strava. Read them before you start, in particular:

- how long a copy of the data can be kept (section 6.2, seven days). The Worker deletes its copies after 48 hours. The files on the Mac
  and the runs in the day sent to the phone are kept longer, as written above: it is up to you to delete them;
- no use of the data with AI applications (section 5.3). 27 OS does not give Strava data to the optional language model.

## Limits

- One Strava account: the last one connected.
- `/days` gives at most 63 days, the first and the last included, and 500 activities.
- The kcal are not in the list of Strava: each activity costs one more request, repeated after 48 hours if 27 OS still asks for that day.
  Strava has a [limit of requests](https://developers.strava.com/docs/rate-limits/) every 15 minutes and every day; when it is reached,
  27 OS tries again later.
- The link opened by «Ricollega Strava» contains the key and stays in the history of the browser. `strava-worker/setup.sh --reset`
  replaces the key.

## Routes

All except `/auth` and `/callback` need the header `X-App-Key`.

| Route | Answer |
|---|---|
| `GET /auth?key=<key>` | sends the browser to Strava |
| `GET /callback` | Strava comes back here; the tokens are saved |
| `GET /status` | `{connected}` |
| `GET /days?from=YYYY-MM-DD&to=YYYY-MM-DD` | `{days: [{date, kcal, activities}]}` |
| `GET /run?id=<activity>` | `{id, date, start, type, km, moving_s, elapsed_s, avg_hr, max_hr, elev_m, splits}` |
| `POST /disconnect` | revokes the access on Strava and deletes everything in KV |

An activity is `{id, name, type, start, moving_time_min, distance_km, kcal}`, a split `{km, s, hr, elev}`.

Errors are `{error}`: `invalid_dates`, `range_too_big`, `invalid_id` (400), `unauthorized` (401), `not_found` (404),
`method_not_allowed` (405), `not_connected` (409), `not_a_run` (422), `rate_limited` (429), `server_error` (500), `strava_error` (502).

## Remove everything

Run these commands one at a time: the first two ask for a confirmation.

```sh
npx wrangler@4 delete --config strava-worker/wrangler.local.toml
npx wrangler@4 kv namespace delete --binding KV --config strava-worker/wrangler.local.toml
rm strava-worker/wrangler.local.toml ~/.config/os27/strava.json
```

Then revoke the access at <https://www.strava.com/settings/apps>.

## Tests

The tests use a fake Strava, a fake KV and a fake `npx`: no network and no account.

```sh
(cd strava-worker && node --test)
```

## Licence

The licence of the project, in the main folder. Strava is a trademark of Strava, Inc.; this project is not affiliated with Strava.
