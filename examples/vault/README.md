# Example vault

The notes that 27 OS reads and writes, with invented content. Copy the ones you need into your own Obsidian vault and choose its
folder in *Impostazioni → Vault*. File names and folders can be changed in `web/config.local.js` (see `vault` in `web/config.js`).

| Note | What the app takes from it | What it writes |
|---|---|---|
| `Scadenze.md` | the open checkboxes with a date under `## Aperte`: *Cosa scade*, *Università* and the project tab | ticks a box when you close the deadline in the app |
| `Università.md` | the table under `## Semestre corrente` (exam dates) and the study plan under the last heading with `Piano di studio` in it | nothing |
| `Progetto.md` | `## Stato attuale`, open checkboxes, `## Link utili`, `## Log` | ticks a box |
| `Viaggio.md` | the dates written under `## In una riga`, open checkboxes | ticks a box |
| `Briefing/YYYY-MM-DD posta.md` | `## Da fare`, `## Scadenze trovate`, `## Università`, if another tool leaves you a summary of the mail | nothing |
| `Diario/Giornaliere/YYYY-MM-DD.md` | nothing | the block between `<!-- abitudini:inizio -->` and `<!-- abitudini:fine -->`, and the fields `allenamento`, `studio_ore` and `energia` at the top when they are empty; the rest of the note is yours. If the note is missing, the app creates it |
| `Diario/Settimanali/YYYY-Www.md` | nothing | the summary of the week, between the same two marks |

Dates can be written `25/1`, `25/1/2027`, `2027-01-25`, `4–7/2`, `25 gennaio`.
