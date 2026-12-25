"""Who each team's quarterback is, how good and how old he is, and how much that has meant for drafting another one.

The draft AI used to learn this from six drafts, together with everything else: about 25 quarterbacks. Here it is learned from every
draft since 2006, one row per team and draft (computed from nflverse games, rosters, season stats and draft picks).

python3 pipeline/quarterbacks.py -> data/qb-need.json, the weights asof.py uses, and prints how well they do on drafts they didn't see
"""
import json
import sys
from functools import lru_cache

import numpy as np
import pandas as pd

import asof
from common import DATA, RAW

WEIGHTS = DATA / "qb-need.json"
FIRST, LAST = 2006, 2026                # drafts to learn from; the oldest rosters and stats are from 2003
SEASONS = (1.0, 0.7, 0.4)               # how much a start counts, this season and the two before (estimated)
PLAYS = (1.0, 0.6, 0.3)                 # the same for his play (estimated)
FACE = ((0.13, 3), (0.16, 2), (0.20, 1))      # paid like the face of the team: this share of the cap a year, with this many seasons to go (estimated)
PAID_UNTIL = (34, 36)                   # and how old he can get before that stops keeping others away: an average one, and one who plays well (estimated)
PULL = 150                              # plays of a league-average passer mixed in, so a few good games don't make a star (estimated)
ON_TEAM = ["ACT", "RES", "INA", "DEV", "PUP", "NON", "SUS", "EXE"]
# What each round is learned from. 'slot' (the log of the team's first pick on the eve of the draft, before anyone traded up for a quarterback)
# only keeps the rest honest: in a draft the pick itself does that.
FACTS = {"r1": ["slot", "level", "aging", "paid", "own", "new_r1", "new_r23"], "r2": ["slot", "level", "aging", "new_r1", "new_r23"],
         "late": ["level", "aging", "new_r1", "last_year"]}


@lru_cache(maxsize=None)
def starts():
    """Regular season games by season and team, and how many of them each quarterback started."""
    g = pd.read_csv(RAW / "games.csv", low_memory=False)
    g = g[g.result.notna() & (g.game_type == "REG")]
    s = pd.concat([g[["season", f"{side}_team", f"{side}_qb_id"]].set_axis(["season", "team", "qb"], axis=1) for side in ("home", "away")])
    s["team"] = s.team.map(asof.fix)
    return s.groupby(["season", "team"]).size().to_dict(), s.groupby(["season", "team", "qb"]).size().to_dict()


@lru_cache(maxsize=None)
def epa_over_average(S):
    """{player: (EPA above the league's average quarterback, plays)} for one season, passing and running."""
    st = asof.season_stats(S)
    if not len(st):
        return {}
    q = st[st.position == "QB"]
    plays = q.attempts.fillna(0) + q.sacks_suffered.fillna(0) + q.carries.fillna(0)
    epa = q.passing_epa.fillna(0) + q.rushing_epa.fillna(0)
    mean = epa.sum() / max(1, plays.sum())
    return {i: (float(e - mean * p), float(p)) for i, e, p in zip(q.player_id, epa, plays)}


def level(gsis, S):
    """EPA per play above the league's average quarterback over his last three seasons, the later ones counting more."""
    num = den = 0.0
    for lag, w in enumerate(PLAYS):
        e = epa_over_average(S - lag).get(gsis)
        if e:
            num, den = num + w * e[0], den + w * e[1]
    return num / (den + PULL)


def claim(gsis, team, S):
    """How much the job is his: the share of the team's games he started, over three seasons. 2.1 is every game."""
    games, by = starts()
    return sum(w * by.get((S - lag, team, gsis), 0) / max(1, games.get((S - lag, team), 17)) for lag, w in enumerate(SEASONS))


@lru_cache(maxsize=None)
def picks():
    d = pd.read_csv(RAW / "draft_picks.csv", low_memory=False)
    return d.assign(team=d.team.map(asof.fix))


@lru_cache(maxsize=None)
def drafted():
    """{quarterback: his line in the draft picks}"""
    d = picks()
    return {r.gsis_id: r for r in d[(d.position == "QB") & d.gsis_id.notna()].itertuples()}


@lru_cache(maxsize=None)
def deals(Y):
    """Quarterbacks paid like the face of the team before draft Y, on a second contract. The more he gets, the fewer seasons it has to run (FACE).
    Of 109 teams with one under 33, none took another in round 1. Older ones: 4 of the 18 whose man was 33 to 36 and played no better than the
    average did, and none of the 18 whose man still played well."""
    c = asof.contracts_asof(Y - 1, Y)
    c = c[c.gsis_id.notna()].drop_duplicates("gsis_id", keep="last")
    face = np.logical_or.reduce([(c.apy_cap_pct >= share) & (c.end_year >= Y + left - 1) for share, left in FACE])
    return set(c[face & (c.year_signed != c.draft_year)].gsis_id)


def quarterback(roster, team, S):
    """The team's quarterback at the end of season S: the one with the most of its starts who is still there, hurt or not. (None, 0) if
    nobody on the team has started more than a couple of games."""
    best, top = None, 0.15
    for r in roster.itertuples():
        c = claim(r.gsis_id, team, S)
        if c > top:
            best, top = r, c
    return best, top if best is not None else 0.0


def facts(Y, S=None, roster_file=None):
    """{team: facts} on the eve of draft Y. The numbers in FACTS are scaled so that 0 is a team with no reason to look."""
    S = S if S is not None else Y - 1
    ro = pd.read_csv(roster_file or (asof.HIST / f"roster_{S}.csv"), low_memory=False)
    if "week" in ro:
        ro = ro.sort_values("week")
    ro = ro.drop_duplicates("gsis_id", keep="last")
    ro = ro[(ro.position == "QB") & (ro.status.isin(ON_TEAM) | ro.status.isna())]
    ro = ro.assign(team=ro.team.map(asof.fix))
    if set(ro.team) != set(asof.TEAMS):
        raise SystemExit(f"rosters of {S}: these team codes don't match: {sorted(set(ro.team) ^ set(asof.TEAMS))}")
    d = picks()
    d = d[(d.position == "QB") & d.season.between(Y - 2, Y - 1)]
    out = {}
    for t in asof.TEAMS:
        q = ro[ro.team == t]
        r, c = quarterback(q, t, S)
        age = (pd.Timestamp(f"{Y}-09-01") - pd.to_datetime(r.birth_date, errors="coerce")).days / 365.25 if r else np.nan
        lvl = level(r.gsis_id, S) if r else -0.05              # nobody: about what teams get from a stand-in (computed)
        young = d[(d.team == t) & d.gsis_id.isin(q.gsis_id)].sort_values("season")
        came = drafted().get(r.gsis_id) if r else None
        own = came is not None and came.team == t and came.round == 1 and Y - came.season <= 5
        out[t] = {"id": r.gsis_id if r else None, "name": r.full_name if r else None, "claim": c, "age": age, "epa_over_average": lvl if r else None,
                  "level": float(np.clip(0.02 - lvl, -0.15, 0.15)) / 0.1,
                  "aging": float(np.clip((age if age == age else 27) - 31, 0, 8)) / 4,
                  "paid": float(np.clip(PAID_UNTIL[0] + (PAID_UNTIL[1] - PAID_UNTIL[0]) * np.clip(lvl / 0.08, 0, 1) - age, 0, 1)) if r and r.gsis_id in deals(Y) else 0.0,
                  # The team's own first-rounder of the last five drafts, once he plays about as well as the average starter: 1 of 133 took another
                  "own": float(np.clip((lvl + 0.06) / 0.06, 0, 1)) if own else 0.0,
                  # A first-rounder of the last two drafts. The higher the pick, the longer a team waits: none of 61 gave up on a top-five pick
                  "new_r1": max([1.6 - 0.2 * np.log(p.pick) for p in young.itertuples() if p.round == 1], default=0.0), "new_r23": float(young["round"].isin([2, 3]).any()),
                  "last_year": float((young.season == Y - 1).any()),
                  "drafted": [{"name": p.pfr_player_name, "round": int(p.round), "season": int(p.season)} for p in young.itertuples() if p.round <= 3]}
    return out


def odds(f, Y=None):
    """What a team's facts do to its odds of taking a quarterback, against the average team, as a log: +0.7 doubles them, -0.7 halves them.
    One number for round 1, round 2 and the later rounds. For a past draft Y the weights come from all other drafts."""
    w = json.loads(WEIGHTS.read_text())
    w = w["without"].get(str(Y), w["rounds"])
    return {k: round(sum(v * f[x] for x, v in m["weights"].items() if x != "slot") - m["mean"], 3) for k, m in w.items()}


# ---------- learning the weights ----------
def table():
    from draft_inputs import picks as draft_picks
    rows, d = [], picks()
    for Y in range(FIRST, LAST + 1):
        f, held = facts(Y), {}
        for p in draft_picks(Y)[0]:
            held[p["eve"]] = min(p["overall"], held.get(p["eve"], 99))
        for t in asof.TEAMS:
            own = d[(d.season == Y) & (d.team == t)]
            qb = own[own.position == "QB"]["round"]
            rows.append({"Y": Y, "team": t, **{k: v for k, v in f[t].items() if k != "drafted"}, "slot": np.log(held.get(t, 40)),
                         "r1": float((qb == 1).any()), "r2": float((qb == 2).any()), "late": float((qb >= 3).any())})
    T = pd.DataFrame(rows)
    return {"r1": T, "r2": T[T.r1 == 0], "late": T[(T.r1 == 0) & (T.r2 == 0)]}


def fit(T, y, C=1.0):
    from sklearn.linear_model import LogisticRegression
    X = T[FACTS[y]]
    mu, sd = X.mean(), X.std().replace(0, 1)
    m = LogisticRegression(C=C, max_iter=5000).fit((X - mu) / sd, T[y])
    w = {k: round(float(c / s), 3) for k, c, s in zip(FACTS[y], m.coef_[0], sd)}
    return {"weights": w, "mean": round(float(sum(v * T[k].mean() for k, v in w.items() if k != "slot")), 4)}, \
        lambda Z: m.predict_proba((Z[FACTS[y]] - mu) / sd)[:, 1]


def main():
    data = table()
    loss = lambda p, y: float(-(y * np.log(p) + (1 - y) * np.log(1 - p)).mean())
    out = {"source": f"logistic regressions on the {LAST - FIRST + 1} drafts {FIRST}-{LAST}, one row per team (computed by pipeline/quarterbacks.py from "
                     "nflverse games, rosters, season stats and draft picks)", "rounds": {}, "test": {}, "without": {}}
    for y, T in data.items():
        out["rounds"][y], _ = fit(T, y)
        p, base = np.zeros(len(T)), np.zeros(len(T))
        for Y in range(FIRST, LAST + 1):
            a, b = T[T.Y != Y], (T.Y == Y).values
            w, guess = fit(a, y)
            p[b], base[b] = guess(T[b]), a[y].mean()
            if Y >= 2020:
                out["without"].setdefault(str(Y), {})[y] = w
        out["test"][y] = {"teams": len(T), "took_one": int(T[y].sum()), "log_loss": round(loss(p, T[y]), 4), "log_loss_same_chance_for_all": round(loss(base, T[y]), 4)}
        print(y, out["rounds"][y], out["test"][y], file=sys.stderr)
        if y == "r1":
            good, kept, young = T.level < 0, T.claim >= 0.9, T.age < 34
            for name, m in (("his job, under 34, better than average", kept & young & good), ("his job, under 34, not better", kept & young & ~good),
                            ("his job, 34 or older", kept & ~young), ("nobody's job for sure", ~kept), ("paid like the face of the team and not too old", T.paid == 1),
                            ("a round 1 pick from the last two drafts", T.new_r1 > 0), ("its own round 1 pick of the last five drafts, about average or better", T.own > 0.5), ("first pick 1 to 5", T.slot <= np.log(5)),
                            ("first pick 6 to 15", (T.slot > np.log(5)) & (T.slot <= np.log(15))), ("first pick 16 or later", T.slot > np.log(15))):
                out["test"].setdefault("kinds", []).append({"kind": name, "teams": int(m.sum()), "took_one": round(float(T[m].r1.mean()), 3), "expected": round(float(p[m].mean()), 3)})
                print("  ", out["test"]["kinds"][-1], file=sys.stderr)
    WEIGHTS.write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
