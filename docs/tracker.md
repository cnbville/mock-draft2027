# The player tracker

Asked for by Raichel on 2026-12-24: a college player tracker with complete history, fed by weekly PFF downloads. The mock draft stays.

- **Data**: the PFF folder (`~/Downloads/pff`). College (FBS and FCS) from 2014, NFL from 2006. PFF uses one player id across college and the NFL, so a career is one page.
- **It never goes in this repo.** The repo is public and the data is licensed. `tracker/history.py` writes to `<pff folder>/tracker/data`; the local server hands that out under `/local/`. Tests use made-up players.
- **Weekly**: `Get new PFF data.command` fetches this season again, then `Open Player Tracker.command` reads what changed and opens the app. The older `get_pff*.sh` scripts never replace a saved file, so they miss new games in a season table or a bowl week that was saved early.
- **Screens**: `#players` (names), `#players/stats` (stat filters), `#players/following`, `#history/PFF_ID`. Code: `app/js/tracker.js`, `app/js/views/players.js`, `app/js/views/history.js`.
- **Schools**: PFF relabels a player's whole season with his all-star team. His school is taken from the weekly files. The all-star game stays in PFF's season totals, and the page says so.
- **Installing**: copy `app/` and the files in `tracker/` into `<pff folder>/tracker/`.

Picked by Claude, confirm later: Players opens first when the data is there; the starting minimums in Stat search (`START` in `tracker.js`); which PFF columns are kept (`GROUPS` in `history.py`).

Not done: the Mac app (Tauri) can't read the folder yet. PFF tables not used yet: screens and play action, slot detail, run direction, who covered whom, team tables.
