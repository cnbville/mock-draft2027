# Needs model

Made by `pipeline/needs_model.py` (computed). Fitted on the 4079 picks of the 2010-2026 drafts, without quarterbacks and specialists. Each draft is tested with weights from the other drafts.

| Test | Picks | Log-likelihood per pick, base rates only | With needs | Real pick was one of the team's three biggest needs of ten |
|---|---|---|---|---|
| Round 1 | 489 | -2.205 | -2.156 | 40% |
| Round 2 | 526 | -2.265 | -2.230 | 42% |
| Rounds 3-4 | 1206 | -2.253 | -2.213 | 39% |
| Rounds 5-7 | 1858 | -2.239 | -2.216 | 34% |
| All | 4079 | -2.242 | -2.210 | 37% |

Weights by round (per standard deviation of the fact; above 0 means the team drafts the position more often):

| Fact | Rounds 1-2 | Rounds 3-4 | Rounds 5-7 |
|---|---|---|---|
| pay | -0.01 | -0.03 | -0.01 |
| ped | -0.12 | -0.12 | -0.02 |
| snap | -0.11 | -0.09 | -0.02 |
| snap_prev | -0.08 | +0.00 | +0.08 |
| old | +0.10 | +0.14 | -0.04 |
| exp_now | +0.16 | +0.10 | +0.03 |
| exp_next | +0.03 | -0.02 | +0.01 |
| depth | -0.01 | -0.14 | +0.05 |
| open | -0.07 | -0.07 | +0.07 |
| invest | -0.07 | -0.09 | -0.02 |
| own round 1 pick of the last two drafts (yes or no, counts in round 1) | -0.53 | +0.00 | +0.00 |
| taken | -0.74 | -0.49 | -0.37 |
