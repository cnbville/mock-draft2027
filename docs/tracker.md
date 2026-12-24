# The player tracker

Asked for by Raichel on 2026-12-24: a college player tracker with complete history, fed by weekly PFF downloads. The mock draft stays.

- **Data**: the PFF folder (`~/Downloads/pff`). College (FBS and FCS) from 2014, NFL from 2006. PFF uses one player id across college and the NFL, so a career is one page.
- **It never goes in this repo.** The repo is public and the data is licensed. `tracker/history.py` writes to `<pff folder>/tracker/data`; the local server hands that out under `/local/`. Tests use made-up players.
- **Weekly**: `Get new PFF data.command` fetches this season again, then `Open Player Tracker.command` reads what changed and opens the app. The older `get_pff*.sh` scripts never replace a saved file, so they miss new games in a season table or a bowl week that was saved early.
- **Screens**: `#players` (names), `#players/stats` (stat filters), `#players/following`, `#history/PFF_ID`. Code: `app/js/tracker.js`, `app/js/views/players.js`, `app/js/views/history.js`.
- **Schools**: PFF relabels a player's whole season with his all-star team. His school is taken from the weekly files. The all-star game stays in PFF's season totals, and the page says so.
- **Installing**: copy `app/` and the files in `tracker/` into `<pff folder>/tracker/`, and `draft-model.json` into `<pff folder>/tracker/data/`.

Picked by Claude, confirm later: Players opens first when the data is there; the starting minimums in Stat search (`START` in `tracker.js`); which PFF columns are kept (`GROUPS` in `history.py`).

Not done: the Mac app (Tauri) can't read the folder yet. PFF tables not used yet: screens and play action, slot detail, run direction, who covered whom, team tables.

## Explanations on hover
Rest the mouse on any stat, on any screen, and a box says what it is, how it is worked out and whether high or low is good. Tab reaches headings and tiles. On a phone, tap a stat, or touch and hold it where the row is a link.
- The texts are in `app/js/ui/glossary.js`. A new tracker column needs an entry there, or `tests/glossary.test.js` fails.
- `app/js/ui/tip.js` shows them. It finds a stat by its label; set `data-tip="key"` where the label can mean two things.
- Formulas were compared with PFF's own numbers for the 2026 FBS season (computed, 2026-12-24). These match for every player checked: adjusted completion, passer rating, turnover-worthy rate, pressure to sack, drop, catch and contested rates, yards per route run, breakaway share, pass-blocking efficiency, pass-rush productivity and win rate, run stop rate, missed tackle rate, forced incompletions, net punting.
- Not an exact match: elusive rating (PFF leaves out some plays) and big-time throw rate (175 of 188 passers). Their boxes describe the idea, not an exact formula. Stops, big-time throws, turnover-worthy plays, hits and hurries follow PFF's published articles.

## Career totals and the mock draft's stats
- Career rows add up the counting stats and work out the rates that follow from them (`RATES` in `app/js/tracker.js`). Each formula gives PFF's own season number for every player checked (2026-12-24: rushing, kicking and returns over all seasons; passing, receiving and defense on a sample). Yards per coverage snap does not (PFF counts the snaps differently), so it stays blank, like grades.
- `history.py` also writes `class.json`: the 700 prospects of the 2027 class with their PFF seasons, and the draft model's numbers when `draft-model.json` is there (`docs/pff-model.md`). The mock draft uses it in place of `app/data/prospects.json` (`app/js/stats.js`). The free play-by-play lacks some stats: 2026 has no passing or receiving touchdowns at all. Without PFF files those show as a dash, not 0.
- The class is made again with every weekly update, so a player can leave it. My Board keeps his place, tier, notes and grades until he is back (`setClass` in `app/js/store.js`).
