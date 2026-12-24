# Draft position model: report

Built by `pipeline/model.py`. Trained on the 2017-2023 drafts (26122 players who left college), tested on the 2024-2026 drafts it never saw (15503 players).

What it predicts: the chance a player is drafted, and if drafted, how early. It uses only what the free data has: position, size, play-level stats (no tackles, pressures or snaps), shares of team output, opponent strength, level, team strength and how many seasons he was on a roster.

## Results on the held-out drafts (computed)

- Drafted or not, ranking quality (AUC, 0.5 = coin flip, 1 = perfect): **0.947**.
- Among drafted players, rank agreement between predicted and real pick (Spearman): **0.360**.
- The model's top 100 each year, and how many went in the top 100 / were drafted at all:

| Draft | Top-100 picks | Drafted |
|---|---|---|
| 2024 | 46 | 79 |
| 2025 | 47 | 82 |
| 2026 | 45 | 67 |

Drafted-or-not AUC by position group (low numbers mean the free stats say little about that position):

| Group | Drafted in test | AUC |
|---|---|---|
| QB | 35 | 0.981 |
| RB | 56 | 0.990 |
| WR | 103 | 0.982 |
| TE | 50 | 0.975 |
| OT | 92 | 0.833 |
| IOL | 42 | 0.878 |
| EDGE | 105 | 0.946 |
| DT | 37 | 0.938 |
| LB | 75 | 0.952 |
| CB | 91 | 0.914 |
| S | 55 | 0.955 |
| K | 6 | 0.941 |
| P | 4 | 0.895 |
| LS | 1 | 0.608 |

## What this means

- The model is a second opinion, mainly useful below the public boards' top 150, where it fills out a 257-pick draft.
- Offensive linemen have no stats at all in the free data (only size, team and level), so their AUC is the lowest and the public boards carry them.
- The match between college rosters and the draft list is 82-99% per year (lower before 2019); unmatched picks count as undrafted in training, which makes the model a little too pessimistic for those years.
