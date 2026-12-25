# The draft model on PFF

Chosen by Raichel on 2026-12-24 ("Rebuild the model on PFF"). It replaces the free-data model wherever the PFF files are (`~/Downloads/pff`). Without them the app runs on the free model (`docs/model-report.md`), as before.

**It never goes in this repo.** `draft-model.json` and `class.json` hold numbers from licensed PFF data and live in the Player Tracker app's own folder, `~/Library/Application Support/Player Tracker/data`. The code, the test results below and `tracker/class-2027.json.gz` (free rosters) are fine to publish.

## What it does
- `tracker/draft_features.py` turns a player's last two PFF seasons into 228 numbers: snaps, grades, rates, pressures, tackles, size, his team's grades and how many players his school sends to the draft.
- `tracker/draft_model.py` answers two questions: is he drafted, and how early. Each answer is the average of boosted trees and a linear model. It also gives the traits and the most similar past prospects. It needs no libraries, so it runs on any Mac at each weekly update.
- **Declares**: published where a player has said so (`data/decisions-2027.csv`), else computed from who really came back after the 2022 to 2025 seasons and could, by year in college and draft stock. A player has five seasons in five years since 2026 ([NBC Sports](https://www.nbcsports.com/college-football/news/ncaa-panel-approves-new-eligibility-rules-giving-division-i-athletes-5-years-to-play-5-seasons)), so a fifth-year player can't come back and a senior can. Likely picks with a season left entered 62%, 50%, 50% and 44% of the time before the drafts of 2023 to 2026, good quarterbacks 33%. Where a public board ranks him, his board place counts for 80% (estimated).
- **Players on no public board** get a place behind the boards, as if those went on to 300 names. Each position gets about as many of the places as it had on five real boards of 300 (computed, `DEEP`), and the model decides the order within a position (`off_board`). How the AI teams treat them: `docs/ai-design.md`, "Behind the short boards".
- **The class**: every board player, then the likeliest picks at each position until about 540 should enter, 6 kickers, 6 punters and 3 long snappers among them, as in the past classes the AI teams learned from. With the ones who may stay in school that makes about 730 (`choose`). Who said he plays on in college is out.
- **Warnings** (`flags`) come from PFF games and snaps: missed games, one year of production, no snaps this season.

## Test (computed)
Trained on the 2015-2023 drafts, tested on 2024-2026. Both models judged the same 10,183 players.

| | Free data | PFF |
|---|---|---|
| Drafted or not, ranking quality (AUC) | 0.925 | 0.966 |
| Average precision | 0.594 | 0.727 |
| Rank agreement with the real pick (Spearman) | 0.367 | 0.530 |
| Top-100 picks in the model's top 100 (2024 / 25 / 26) | 48 / 46 / 49 | 57 / 60 / 56 |
| First-rounders in the model's top 32 | 15 / 14 / 13 | 20 / 16 / 16 |
| Tackles, AUC | 0.773 | 0.959 |
| Interior line, AUC | 0.744 | 0.944 |
| Corners, AUC | 0.890 | 0.958 |

On every player with PFF seasons the AUC is 0.972 (the number in the app).

## Chance to be drafted, and where
The player page and the Big Board showed the model alone until 2026-12-24. Dylan Stewart, No. 3 on the public boards and declared, had a chance of about one in two (free version: 54% and pick 54). Now both numbers use his place on the boards and the model together (`forecast` in `tracker/draft_model.py`, computed). The free version gives him 99% and pick 9.

It is fitted on what happened to the players on three public boards from the end of October, about the age of our boards: [Sam Teets' top 250](https://sportstalk.substack.com/p/nfl-draft-2025-october-top-250-big) (31 October 2024), [A to Z Sports' top 100](https://atozsports.com/?p=304616) (30 October 2025) and [CBS Sports' top 100](https://www.cbssports.com/nfl/draft/news/2026-nfl-draft-top-prospects-big-board-rankings) (5 November 2025). Only players who left college count. Each draft below was judged with numbers fitted on the other one:

| | Oct 2024 | Oct 2025 | Nov 2025 |
|---|---|---|---|
| Players on the board who left, really drafted | 147 of 182 | 77 of 83 | 70 of 75 |
| Expected by the model alone | 112 | 54 | 48 |
| Expected by board and model | 145 | 78 | 71 |
| Error (log loss, lower is better), model alone | 0.544 | 0.501 | 0.508 |
| Error, board and model | 0.402 | 0.197 | 0.200 |
| Everybody else, really drafted | 102 | 172 | 179 |
| Expected by the model alone / with the new numbers | 163 / 112 | 178 / 179 | 184 / 186 |

- **On a board**: his place counts most, and the model still adds something in October. On the last boards before the drafts of 2020 and 2023 to 2026 the model adds nothing any more: the boards know it by then. For boards from in between, the numbers move with the date by themselves (estimated).
- **On no board**: the model decides, less so the longer the boards are and the more players at his position are ahead of him. Teams stop looking at a position that is full.
- **Invited to the Senior Bowl or the Shrine Bowl**: that counts for a player on no board. Of the 159 like him before the drafts of 2020 and 2023 to 2026, 18% were drafted, against 2% of the others (computed). For a player on the boards the invitation says nothing new.
- **A draft takes 257 players**, so all chances to declare and be drafted together add up to 257, over all 13,907 players who may still enter. The 729 in the app hold 224 of them; the other 33 picks are spread thinly over everybody else. When good players stay in school, the others move up.
- Nobody gets more than 99%. Of the first 25 on each of those boards who left, 74 of 75 were drafted.
- `p_drafted` and `exp_pick` in the data are still the model alone. The model rank and the draft AI use them. `p_taken` and `mid_pick` are what the app shows.

## The AI teams
Weights fitted again on this model (`tools/fit_pick_model.mjs --final`), last on 2026-12-25, after four past players who were in the drafts twice were put right (`docs/ai-design.md`, "The second round"). First on 2020, 2021 and 2023, tested on 2024-2026: -4.237 per pick, against -4.278 for board and position only. Then on all six drafts for the version that ships. What a roster needs starts from all 17 drafts since 2010 (`pipeline/needs_model.py --pff`), with the PFF grades of the starters. A team that already took a player at a position is less likely to take another (`again|<group>`).

Backtest with the test version, 200 simulations each (computed; real number in brackets):

| | 2024 | 2025 | 2026 |
|---|---|---|---|
| Round 1 players hit, one sim | 25.2 | 23.7 | 24.9 |
| Right team, one sim | 3.2 | 1.7 | 2.8 |
| Quarterbacks in round 1 | 4.9 (6) | 2.5 (2) | 1.8 (2) |
| Reaches of 30+ spots | 21.8 (19) | 20.9 (17) | 22.3 (23) |
| Falls of 30+ spots | 4.1 (2) | 4.4 (5) | 4.3 (3) |
| Trades | 33.2 (29) | 33.4 (35) | 32.0 (42) |
| Real pick inside the 80% range, round 1 | 75% | 69% | 72% |

- The old AI had 24 to 27 reaches and 6 to 7 falls.
- The ranges are a bit narrow. More noise fixes that but brings back the extra reaches (25 at 1.3 times the noise), so the setting stays and the app says so.
- Every one of the 100 testable real trades is still accepted or countered when you offer it.
- Calls to you: about 8 before pick 64 for one test team. It was about 30, because every team shopping its pick called.
- **2027 by position** (150 test drafts on 2026-12-25; real yearly average since 2015 in brackets): QB 13.6 (11.4), RB 16.3 (21.4), WR 29.0 (32.8), TE 14.5 (15.2), CB 28.6 (35.8), LB 25.9 (22.1), K 2.1 (1.8), P 2.2 (2.0), LS 0.8 (0.8). The offensive line gets 47 (44).
- **Quarterbacks**: 4.5 of the 13.6 go in round 1, against 3.3 in real drafts since 2015. That comes from the class: the boards of December have six in the top 40, three of them not yet declared. In the drafts of 2020 and 2023 to 2026 the AI takes 12.4, and teams took 12.6 (computed with the free weights, each year with weights that never saw it).

## Once a year, after the draft
Needs `raw/` (`python3 pipeline/fetch.py`), Node, and numpy, scipy, pandas and scikit-learn. `PFF` is the PFF folder, `DATA` the app's data folder (above). Move `SEASON` and the years on first.

```
python3 pipeline/run_all.py                                  # players, the class list, the trade records
python3 tracker/train_model.py $PFF --backtest 2020,2021,2023,2024,2025,2026 --out /tmp/x.json
python3 pipeline/quarterbacks.py                             # when teams take a quarterback -> data/qb-need.json
python3 pipeline/draft_inputs.py 2020 2021 2023 2024 2025 2026   # after trade_history.py: it reads the GMs' trade habits
python3 pipeline/needs_model.py                              # what a roster needs -> data/need-weights.json, docs/needs-model.md
python3 pipeline/needs_model.py --pff "$DATA/s" --out build/need-weights-pff.json   # the same with the starters' grades. Never commit it
node tools/fit_pick_model.mjs --train 2020,2021,2023 --test 2024,2025,2026 --max-pick 2021:64 --l2 6 --l2-for 'pos|QB|top:0.3' --start build/need-weights-pff.json --final --out /tmp/ai.json
python3 tracker/train_model.py $PFF --ai /tmp/ai.json --out "$DATA/draft-model.json"
python3 tracker/train_model.py $PFF --out /tmp/x.json --october <folder>   # only prints; needs the backtest files from above
```

When a mistake in the past drafts is put right (`pipeline/draft_inputs.py`), set `LEARNED` in `app/js/ai/model.js` to that day and fit both versions again. The app then ignores weights from before it and uses the free ones.

`--october` prints `TAKEN` and `MIDDLE`, the chance to be drafted. Its folder holds public boards from the end of October as text files, such as `2025-teets.txt` with one `12. Colston Loveland, Michigan` a line. The three used so far are linked above; the lists themselves are not in the repo.

The `--ai` command also prints `DECLARE` and `DEEP`. Copy all four into `tracker/draft_model.py`. `DEEP` comes from `build/drafts`, so run `draft_inputs.py` before it. Start a new `data/decisions-<year>.csv`.

## Known gaps
- A star who was hurt all season ranks low in the model: it sees few snaps. For that reason the public boards make up 80% of the Board rank, and the AI teams start from them alone.
- No birth dates, injuries, medicals or interviews.
- The public boards are from December. Places behind the last name on them are this app's own.
- The first tests of the chance to declare on the new rule come in January, when the real list is out.
- The chance to be drafted rests on three boards from two drafts. The free version uses the same numbers with its own, weaker model.
