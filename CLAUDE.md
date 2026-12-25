# Mock Draft 2027

A front-office draft room for the real 2027 NFL draft. Owner: Raichel (GitHub `cnbville`). It is a separate project from AFM: no shared code (Raichel, 2026-10-15).

## Read first
1. `docs/plan.md`: what it does, Claude's picks waiting for Raichel's OK, and what's next.
2. `docs/data.md`: sources, joins and known gaps.
3. `docs/model-report.md`: the free draft model's test results. `docs/pff-model.md`: the model on the owner's PFF files, used wherever those files are.

## Working rules (from Raichel)
- Ask before design decisions, with a concrete proposal. Exception: the first build (2026-10-15) ran overnight without pausing; its choices are listed in `docs/plan.md` as "picked by Claude, confirm later".
- Default to the most realistic option. Real football reasoning, no flat rules, no single factor that dominates.
- Label every figure: published (with source), computed (from which data), or estimated.
- Write plainly in short sentences. Keep token use low.
- Don't push or merge without Raichel's OK, unless the thread was asked to build and merge.

## Layout
- `pipeline/`: Python that turns `raw/` downloads into `app/data/*.json`. `fetch.py` downloads, `run_all.py` rebuilds (about 2 minutes).
- `app/`: the app's front end (Showtime look, plain ES modules, no build). `js/draft.js` and `js/ai/` are the mock draft engine (pure logic, every tuning number in `TUNING`); `js/views/` are the screens; `js/ui/` the shared parts (every stat needs an explanation in `js/ui/glossary.js`, shown on hover); `js/tracker.js` reads the player tracker's data, with one file per idea next to it (`compare`, `similar`, `tiers`, `splits`, `changes`, `careers`, `combine`, `past-drafts`, `team-season`, `scatter`, `searches`); `js/platform.js` the browser/Mac layer; `js/store.js` saves your board and your standings entries; `js/standings.js` and `js/live.js` fetch live standings and re-project the draft order; `js/export.js` and `js/draft-export.js` say what goes in the Excel files; `js/draft-save.js` packs a mock draft and `js/drafts.js` keeps your last 25 on this computer (IndexedDB); `js/calls.js` puts the owner's own calls (a player enters or stays, a team's need) in the place of the data; `js/trade-calc.js` weighs a swap of picks for the Trade calculator (`js/views/trade.js`; the real swaps come from `pipeline/trade_history.py`); `js/news.js` is the list behind "What's new": give every version that goes to the owner its own entry at the top.
- `mac/`: the Player Tracker app (Swift, one window around `app/`), which reads the owner's PFF files. It installs new versions by itself from `download/` on the `main` branch (`mac/update.swift`). How it works, how to build and test the .dmg, and how to publish a version: `docs/player-tracker-app.md`.
- `src-tauri/`: the free Mock Draft 2027 app (Tauri 2), without PFF. How it works: `docs/mac-app.md`. GitHub builds the .dmg when you start it by hand (`.github/workflows/mac.yml`, artifact Mock-Draft-2027-mac). Claude's redesign picks waiting for Raichel: `docs/redesign-picks.md`.
- `tracker/`: reads the owner's PFF files into the player tracker (`docs/tracker.md`) and scores the 2027 class with the PFF draft model (`docs/pff-model.md`). PFF data must never be committed: this repo is public. `tools/fake_pff.py` makes a made-up PFF folder of the real size to try it on.
- `data/boards/`: public big boards copied by hand, one CSV per board and date. Add a new one and list it in `BOARDS` in `pipeline/build_app.py`.
- `data/qb-need.json`: when teams take a quarterback, learned from every draft since 2006 (`pipeline/quarterbacks.py`; once a year, after the draft). `data/need-weights.json`: what a hole at any other position is worth (`pipeline/needs_model.py`).
- `data/pick-owners-2027.csv` and `data/comp-picks-2027.csv`: who owns which 2027 and 2028 pick, and the projected compensatory picks. Copied by hand, each line with its source.
- `data/decisions-2027.csv`: who declared (`in`) and who stays in college (`out`), each with its source. Rebuild after a change (`run_all.py`), then `tracker/class-2027.json.gz` carries it to the tracker.
- `data/research/allstar.csv` (who accepted the Senior Bowl or Shrine Bowl, counts as declared) and `data/missed-games-2026.csv` (why a player missed games): copied by hand, each line with its source.
- `data/bowl-out-2026.csv` (who sits out his bowl game): copied by hand, each line with its source. `python3 pipeline/college_games.py` puts it in the app for the Games to watch screen (`js/college-games.js`, `js/views/watch.js`).
- `raw/mocks/*.txt` (not in git, one list per file): expert mock drafts read by hand. `python3 pipeline/mocks.py` puts them together in `app/data/mocks.json`. How: `docs/data.md`.
- `tests/`: `npm test` (engine) and `python3 -m unittest discover tests` (data).

## Commands
- `mac/check.sh`: build Player Tracker, try every screen on a clone of the PFF folder and make the .dmg, on a Mac (about 10 minutes). `mac/build.sh --dmg` only builds.
- `mac/publish.sh "<folder>/Player Tracker.dmg"`: puts a checked version into `download/`. Once that is on `main`, every Player Tracker takes it at its next start. So never merge a `.dmg` that did not pass `mac/check.sh`.
- `python3 tracker/serve.py ~/Downloads/pff`: update the tracker's data and open it in the browser, for work on the page.
- `npm start`: serve the app at http://localhost:8027.
- `npm run app:dev` / `npm run app:build`: run or build the Mac app (on a Mac, after `npm ci`).
- `npm test` and `python3 -m unittest discover tests`.
- `python3 pipeline/fetch.py --fresh && python3 pipeline/run_all.py`: weekly refresh in season. It needs Node too.
