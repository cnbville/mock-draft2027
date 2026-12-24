# The draft model on PFF

Chosen by Raichel on 2026-12-24 ("Rebuild the model on PFF"). It replaces the free-data model wherever the PFF files are (`~/Downloads/pff`). Without them the app runs on the free model (`docs/model-report.md`), as before.

**It never goes in this repo.** `draft-model.json` and `class.json` hold numbers from licensed PFF data and live in `<pff folder>/tracker/data`. The code, the test results below and `tracker/class-2027.json.gz` (free rosters) are fine to publish.

## What it does
- `tracker/draft_features.py` turns a player's last two PFF seasons into 228 numbers: snaps, grades, rates, pressures, tackles, size, his team's grades and how many players his school sends to the draft.
- `tracker/draft_model.py` answers two questions: is he drafted, and how early. Each answer is the average of boosted trees and a linear model. It also gives the traits and the most similar past prospects. It needs no libraries, so it runs on any Mac at each weekly update.
- **Declares**: from who really came back after the 2022 to 2025 seasons, by years on a roster and draft stock (computed). Where a public board ranks him, his board place counts for 80% (estimated). Quarterbacks have a term of their own: of 80 seasons by quarterbacks who would probably have been drafted, 52% ended in the draft, against 72% at other positions (computed). Without it the model said 72% for them too, and 81% to 98% for the eight in the top 40 of the boards.
- **Players on no public board** start halfway between their model rank and the pick where the next man at their position usually goes (estimated).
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
- **Quarterbacks** (2026-12-24): 14.7 go in a 2027 test draft, 4.7 of them in round 1. It was 18.3 and 6.3. Real drafts since 2015: 11.4 a year (7 to 15), 3.3 in round 1. On the 2020-2026 drafts the AI takes 13.5 where teams took 12.4. After pick 100 the numbers are the real ones (7.3 against 7.4), so what is left comes from the class: the October boards put eight in the top 40. The boards of January and April decide it.
- **2027, other positions**: running backs about 17 against 20. Kickers and punters in rounds 1-2: 3 in 60 drafts.

## Once a year, after the draft
Needs `raw/` (`python3 pipeline/fetch.py`), Node, and numpy, scipy, pandas and scikit-learn. `PFF` is the PFF folder. Move `SEASON` and the years on first.

```
python3 pipeline/run_all.py                                  # players, the class list, the trade records
python3 tracker/train_model.py $PFF --backtest 2020,2021,2023,2024,2025,2026 --out /tmp/x.json
python3 pipeline/draft_inputs.py 2020 2021 2023 2024 2025 2026   # after trade_history.py: it reads the GMs' trade habits
node tools/fit_pick_model.mjs --train 2020,2021,2023 --test 2024,2025,2026 --max-pick 2021:64 --l2 6 --l2-for 'again|QB:0.3' --final --out /tmp/ai.json
python3 tracker/train_model.py $PFF --ai /tmp/ai.json --out $PFF/tracker/data/draft-model.json
```

## Known gaps
- A star who was hurt all season ranks low in the model: it sees few snaps. The public boards carry 80% of the draft AI's board for that reason.
- No birth dates, injuries, medicals or interviews.
- The public boards are from October (PFF's from April).
- The free version of the app still runs the old weights. Its conference and level labels are corrected (289 players), its AI is not refitted.
