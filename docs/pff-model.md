# The draft model on PFF

Chosen by Raichel on 2026-12-24 ("Rebuild the model on PFF"). It replaces the free-data model wherever the PFF files are (`~/Downloads/pff`). Without them the app runs on the free model (`docs/model-report.md`), as before.

**It never goes in this repo.** `draft-model.json` and `class.json` hold numbers from licensed PFF data and live in `<pff folder>/tracker/data`. The code, the test results below and `tracker/class-2027.json.gz` (free rosters) are fine to publish.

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

## The AI teams
Weights fitted again on this model (`tools/fit_pick_model.mjs --final`). First on 2020, 2021 and 2023, tested on 2024-2026: -4.275 per pick, against -4.329 for board and position only. Then on all six drafts for the version that ships. A team that already took a player at a position is less likely to take another (`again|<group>`). Since 2026-12-24 that term is pulled towards zero less for quarterbacks (`--l2-for "again|QB:0.3"`): 1.4 teams a draft took two before, 0.7 now, and 0.4 in real drafts since 2006. The score on the held-out drafts is the same (-4.277), and so are hits, reaches, falls and trades.

Backtest with the test version, 60 simulations each (computed; real number in brackets):

| | 2024 | 2025 | 2026 |
|---|---|---|---|
| Round 1 players hit, one sim | 24.5 | 23.0 | 24.0 |
| Reaches of 30+ spots | 19.9 (19) | 18.6 (17) | 21.0 (23) |
| Falls of 30+ spots | 3.8 (2) | 4.1 (5) | 3.7 (3) |
| Trades | 35.8 (29) | 36.2 (35) | 31.8 (42) |
| Real pick inside the 80% range, round 1 | 72% | 66% | 72% |

- The old AI had 24 to 27 reaches and 6 to 7 falls.
- The ranges are a bit narrow. More noise fixes that but brings back the extra reaches (25 at 1.3 times the noise), so the setting stays and the app says so.
- Every one of the 100 testable real trades is still accepted or countered when you offer it.
- Calls to you: about 8 before pick 64 for one test team. It was about 30, because every team shopping its pick called.
- **2027 by position** (240 test drafts, 2026-12-24; real yearly average since 2015 in brackets): QB 14.0 (11.4), RB 17.4 (21.4), WR 32.3 (32.8), TE 14.9 (15.2), CB 30.1 (35.8), LB 21.3 (22.1), K 1.8 (1.8), P 1.8 (2.0), LS 0.6 (0.8). The offensive line gets 46 (44).
- **Quarterbacks**: 5.0 of the 14.0 go in round 1, against 3.3 in real drafts. That comes from the class: the October boards put eight in the top 40. On the 2020 and 2023-2026 drafts the AI takes 13.2 where teams took 12.4. The boards of January and April decide it.

## Once a year, after the draft
Needs `raw/` (`python3 pipeline/fetch.py`), Node, and numpy, scipy, pandas and scikit-learn. `PFF` is the PFF folder. Move `SEASON` and the years on first.

```
python3 pipeline/run_all.py                                  # players, the class list, the trade records
python3 tracker/train_model.py $PFF --backtest 2020,2021,2023,2024,2025,2026 --out /tmp/x.json
python3 pipeline/draft_inputs.py 2020 2021 2023 2024 2025 2026   # after trade_history.py: it reads the GMs' trade habits
node tools/fit_pick_model.mjs --train 2020,2021,2023 --test 2024,2025,2026 --max-pick 2021:64 --l2 6 --l2-for 'again|QB:0.3' --final --out /tmp/ai.json
python3 tracker/train_model.py $PFF --ai /tmp/ai.json --out $PFF/tracker/data/draft-model.json
```

The last command also prints `DECLARE` and `DEEP`. Copy both into `tracker/draft_model.py`. `DEEP` comes from `build/drafts`, so run `draft_inputs.py` before it. Start a new `data/decisions-<year>.csv`.

## Known gaps
- A star who was hurt all season ranks low in the model: it sees few snaps. The public boards carry 80% of the draft AI's board for that reason.
- No birth dates, injuries, medicals or interviews.
- The public boards are from October (PFF's from April). They rank about 150 names, so places behind them are this app's own.
- The first tests of the chance to declare on the new rule come in January, when the real list is out.
- The free version of the app still runs the old weights. Its conference and level labels are corrected (289 players), its AI is not refitted.
