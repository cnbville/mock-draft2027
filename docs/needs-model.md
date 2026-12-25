# Needs model

Made by `pipeline/needs_model.py` (computed). Fitted on the 4079 picks of the 2010-2026 drafts, without quarterbacks and specialists. Each draft is tested with weights from the other drafts.

| Test | Picks | Log-likelihood per pick, base rates only | With needs | Real pick was one of the team's three biggest needs of ten |
|---|---|---|---|---|
| Round 1 | 489 | -2.205 | -2.150 | 40% |
| Round 2 | 526 | -2.265 | -2.231 | 41% |
| Rounds 3-4 | 1206 | -2.253 | -2.212 | 40% |
| Rounds 5-7 | 1858 | -2.239 | -2.217 | 36% |
| All | 4079 | -2.242 | -2.209 | 38% |

Weights by round (per standard deviation of the fact; above 0 means the team drafts the position more often):

| Fact | Rounds 1-2 | Rounds 3-4 | Rounds 5-7 |
|---|---|---|---|
| pay | -0.03 | -0.04 | -0.02 |
| ped | -0.07 | -0.12 | -0.04 |
| snap | -0.18 | -0.11 | +0.04 |
| snap_prev | -0.08 | +0.01 | +0.09 |
| old | +0.12 | +0.12 | -0.01 |
| exp_now | +0.15 | +0.13 | +0.05 |
| exp_next | +0.01 | -0.03 | -0.00 |
| depth | -0.04 | -0.10 | +0.07 |
| open | +0.02 | -0.03 | +0.01 |
| invest | -0.08 | -0.09 | -0.02 |
| own round 1 pick of the last two drafts (yes or no, counts in round 1) | -0.53 | +0.00 | +0.00 |
| taken | -0.74 | -0.50 | -0.38 |
