"""Needs learned from real drafts: how much the facts about a roster changed what teams drafted.

A team's need at a position is not a guess. For every pick since 2010 we know the facts about that team's roster on draft eve (starters' pay
and pedigree, snaps, age, expiring deals, depth, recent picks and, with the owner's PFF files, how good the starters were). A conditional
logit is fitted on those picks: the team chooses one of ten position groups, with base rates by group and round and the roster facts as
features. Quarterbacks have their own study (pipeline/quarterbacks.py), kickers and punters are left out.

The draft AI's own fit (tools/fit_pick_model.mjs) starts from these weights: it needs public boards, so it has six drafts, and here there are
17. It is tested on the last three, so it also gets the weights from the drafts before those ("before").

python3 pipeline/needs_model.py                              -> data/need-weights.json, docs/needs-model.md
python3 pipeline/needs_model.py --pff DIR --out FILE.json    with the tracker's data/s folder: also the starters' PFF grades. Only the file,
                                                             and never into the repo
"""
import argparse
import json
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy.optimize import minimize

import asof
import build_app          # noqa: F401  puts tracker/ on the path
from common import BUILD, DATA, RAW, ROOT
from players import DRAFT_POS

GROUPS = [g for g in asof.STARTERS if g not in ("QB", "K", "P")]
YEARS = list(range(2010, 2027))
TEST = [2024, 2025, 2026]                                    # the drafts that the pick model is tested on
SINCE = {"snap": 2014, "open": 2014, "snap_prev": 2015}      # the first draft with that fact: snap counts start in 2013
SCALE = 2020                                                 # spreads from the drafts that the pick model is fitted on
BUCKETS = [(1, 2), (3, 4), (5, 7)]                           # as in app/js/ai/model.js
L2 = 5.0


def one_year(Y):
    return asof.need_features(Y)


def all_features(pff=None):
    f = BUILD / "need_features.pkl"
    if f.exists():
        F = pd.read_pickle(f)
    else:
        with Pool(4) as pool:
            F = pd.concat(pool.map(one_year, YEARS), ignore_index=True)
        F.to_pickle(f)
    if "recent1" not in F:
        F["recent1"] = [asof.recent1(Y, t, g) for Y, t, g in zip(F.year, F.team, F.group)]
    for k, first in SINCE.items():
        F.loc[F.year < first, k] = np.nan
    if pff:
        import nfl_level
        for Y in YEARS:
            level = nfl_level.players(pff, Y - 1)[0]
            now = F.year == Y
            F.loc[now, "level"] = [np.mean([level.get(p.get("pff"), 0.0) for p in s]) if s else np.nan for s in F.loc[now, "starters"]]
    return F


def picks():
    d = pd.read_csv(RAW / "draft_picks.csv", low_memory=False)
    d = d[d.season.isin(YEARS)].copy()
    d["team"] = d.team.map(asof.fix)
    d["group"] = d.position.map(DRAFT_POS).replace({"OL": "IOL", "DL": "DT", "DB": "CB"})
    return d[d.group.isin(GROUPS)].sort_values(["season", "pick"])


def design(F, d, facts):
    """The choices: X[pick, group, fact] (standardised, 0 where it is unknown), y the group taken, b the round bucket, and year and round.
    Behind the facts: a round 1 pick of its own there in the last two drafts (0 or 1, in round 1 only), and how many it took in this draft."""
    X = np.zeros((len(d), len(GROUPS), len(facts) + 2))
    row = {k: i for i, k in enumerate(zip(F.year, F.team, F.group))}
    at, y, b, taken = [], [], [], []
    for (Y, t), part in d.groupby(["season", "team"], sort=False):
        n = {g: 0 for g in GROUPS}
        for r in part.itertuples():
            at.append([row[(Y, t, g)] for g in GROUPS])
            taken.append([n[g] for g in GROUPS])
            y.append(GROUPS.index(r.group))
            b.append(next(i for i, (lo, hi) in enumerate(BUCKETS) if lo <= r.round <= hi))
            n[r.group] += 1
    at = np.array(at)
    for j, f in enumerate(facts):
        z = (F[f] - F.groupby("group")[f].transform("mean")) / (F.loc[F.year >= SCALE, f].std() or 1.0)
        X[:, :, j] = z.fillna(0.0).values.astype(float)[at]
    X[:, :, -1] = taken
    order = np.concatenate([p.index.values for _, p in d.groupby(["season", "team"], sort=False)])
    rnd = d["round"].loc[order].values
    X[:, :, -2] = F.recent1.values[at] * (rnd == 1)[:, None]
    return X, np.array(y), np.array(b), d.season.loc[order].values, rnd


def fit(X, y, b, needs=True):
    nb, (n, ng, nf) = len(BUCKETS), X.shape
    real = np.eye(ng)[y]

    def loss(th):
        a, w = th[:nb * ng].reshape(nb, ng), th[nb * ng:].reshape(nb, nf) * needs
        p = chances((a, w), X, b)
        miss = real - p
        ga, gw = np.zeros((nb, ng)), np.zeros((nb, nf))
        np.add.at(ga, b, miss)
        np.add.at(gw, b, np.einsum("ng,ngf->nf", miss, X))
        return (-np.log(p[np.arange(n), y]).sum() + L2 * (w ** 2).sum() + 0.05 * (a ** 2).sum(),
                np.concatenate([(0.1 * a - ga).ravel(), ((2 * L2 * w - gw) * needs).ravel()]))

    th = minimize(loss, np.zeros(nb * (ng + nf)), jac=True, method="L-BFGS-B", options={"maxiter": 1000}).x
    return th[:nb * ng].reshape(nb, ng), th[nb * ng:].reshape(nb, nf)


def chances(m, X, b):
    u = m[0][b] + np.einsum("ngf,nf->ng", X, m[1][b])
    e = np.exp(u - u.max(axis=1, keepdims=True))
    return e / e.sum(axis=1, keepdims=True)


def left_out(X, y, b, year, needs=True):
    """The chances of every pick from a fit on the other drafts, a sixth of the drafts at a time."""
    p = np.empty(X.shape[:2])
    for i in range(6):
        out = np.isin(year, YEARS[i::6])
        p[out] = chances(fit(X[~out], y[~out], b[~out], needs), X[out], b[out])
    return p


def named(m, facts):
    return {f"need|{f}|{k}": round(float(m[1][k, j]), 4) for j, f in enumerate(facts) for k in range(len(BUCKETS))} | {"recent1|r1": round(float(m[1][0, len(facts)]), 4)}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--pff")
    a.add_argument("--out", default=str(DATA / "need-weights.json"))
    a = a.parse_args()
    facts = asof.NEED_FEATURES + (["level"] if a.pff else [])
    F = all_features(a.pff)
    X, y, b, year, rnd = design(F, picks(), facts)
    m = fit(X, y, b)
    early = year < TEST[0]
    out = {"source": f"conditional logit on the {len(y)} picks of the {YEARS[0]}-{YEARS[-1]} drafts, quarterbacks and specialists left out (computed)",
           "weights": named(m, facts), "before": {"year": TEST[0], "weights": named(fit(X[early], y[early], b[early]), facts)}}
    with open(a.out, "w") as f:
        json.dump(out, f, indent=1)
    mine, base = left_out(X, y, b, year), left_out(X, y, b, year, needs=False)
    at = np.arange(len(y))
    score = lambda p, w: float(np.log(p[at, y])[w].mean())
    need = np.einsum("ngf,nf->ng", X, m[1][b])
    top3 = ((-need).argsort(1).argsort(1)[at, y] < 3)
    parts = [("Round 1", rnd == 1), ("Round 2", rnd == 2), ("Rounds 3-4", b == 1), ("Rounds 5-7", b == 2), ("All", rnd > 0)]
    lines = ["# Needs model", "",
             f"Made by `pipeline/needs_model.py` (computed). Fitted on the {len(y)} picks of the {YEARS[0]}-{YEARS[-1]} drafts, without quarterbacks and specialists. "
             "Each draft is tested with weights from the other drafts.", "",
             "| Test | Picks | Log-likelihood per pick, base rates only | With needs | Real pick was one of the team's three biggest needs of ten |", "|---|---|---|---|---|",
             *[f"| {n} | {int(w.sum())} | {score(base, w):.3f} | {score(mine, w):.3f} | {top3[w].mean():.0%} |" for n, w in parts], "",
             "Weights by round (per standard deviation of the fact; above 0 means the team drafts the position more often):", "",
             "| Fact | " + " | ".join(f"Rounds {lo}-{hi}" for lo, hi in BUCKETS) + " |", "|---|" + "---|" * len(BUCKETS),
             *[f"| {f} | " + " | ".join(f"{m[1][k, j]:+.2f}" for k in range(len(BUCKETS))) + " |" for j, f in enumerate(facts + ["own round 1 pick of the last two drafts (yes or no, counts in round 1)", "taken"])]]
    print("\n".join(lines[4:]))
    if not a.pff:
        (ROOT / "docs" / "needs-model.md").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
