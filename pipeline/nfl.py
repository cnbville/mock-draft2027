"""NFL side: teams, the 2026 season so far, projected 2027 draft order, pick ownership,
cap commitments and each team's draft habits. ai_inputs.py adds the starters and needs.

Output: app/data/teams.json
"""
import json
import subprocess
import sys
from collections import defaultdict

import numpy as np
import pandas as pd

import asof
from common import APP_DATA, CURRENT_SEASON, DRAFT_YEAR, RAW, ROOT, norm_name
from players import DRAFT_POS

# Published, stable: conference and division of each team.
DIVISIONS = {
    "AFC East": ["BUF", "MIA", "NE", "NYJ"], "AFC North": ["BAL", "CIN", "CLE", "PIT"],
    "AFC South": ["HOU", "IND", "JAX", "TEN"], "AFC West": ["DEN", "KC", "LV", "LAC"],
    "NFC East": ["DAL", "NYG", "PHI", "WAS"], "NFC North": ["CHI", "DET", "GB", "MIN"],
    "NFC South": ["ATL", "CAR", "NO", "TB"], "NFC West": ["ARI", "LA", "SF", "SEA"],
}
NAMES = {
    "ARI": "Arizona Cardinals", "ATL": "Atlanta Falcons", "BAL": "Baltimore Ravens", "BUF": "Buffalo Bills",
    "CAR": "Carolina Panthers", "CHI": "Chicago Bears", "CIN": "Cincinnati Bengals", "CLE": "Cleveland Browns",
    "DAL": "Dallas Cowboys", "DEN": "Denver Broncos", "DET": "Detroit Lions", "GB": "Green Bay Packers",
    "HOU": "Houston Texans", "IND": "Indianapolis Colts", "JAX": "Jacksonville Jaguars", "KC": "Kansas City Chiefs",
    "LA": "Los Angeles Rams", "LAC": "Los Angeles Chargers", "LV": "Las Vegas Raiders", "MIA": "Miami Dolphins",
    "MIN": "Minnesota Vikings", "NE": "New England Patriots", "NO": "New Orleans Saints", "NYG": "New York Giants",
    "NYJ": "New York Jets", "PHI": "Philadelphia Eagles", "PIT": "Pittsburgh Steelers", "SEA": "Seattle Seahawks",
    "SF": "San Francisco 49ers", "TB": "Tampa Bay Buccaneers", "TEN": "Tennessee Titans", "WAS": "Washington Commanders",
}
TEAMS = sorted(NAMES)
CONF = {t: d.split()[0] for d, ts in DIVISIONS.items() for t in ts}
DIV = {t: d for d, ts in DIVISIONS.items() for t in ts}
NICK = {v.split()[-1]: k for k, v in NAMES.items()}
DRAFT_ABBR = {"LAR": "LA", "STL": "LA", "SD": "LAC", "OAK": "LV", "GNB": "GB", "KAN": "KC", "NWE": "NE",
              "NOR": "NO", "SFO": "SF", "TAM": "TB", "RAM": "LA", "SDG": "LAC", "LVR": "LV"}

CAP_2027_ESTIMATE = 305_000_000  # estimated; the real 2027 cap is set in early 2027


def app_games():
    """This season and last, regular season and playoffs, for the page's own projection (app/js/standings.js).
    The page fetches newer games live; these are its fallback when it can't."""
    g = pd.read_csv(RAW / "games.csv", low_memory=False)
    g = g[g.season.isin([CURRENT_SEASON - 1, CURRENT_SEASON])].sort_values(["season", "week", "gameday"])
    num = lambda v: None if pd.isna(v) else int(v)
    return [{"s": int(r.season), "type": r.game_type, "wk": int(r.week), "day": str(r.gameday), "away": r.away_team,
             "home": r.home_team, "as": num(r.away_score), "hs": num(r.home_score), "neutral": r.location == "Neutral"}
            for r in g.itertuples()]


def project(teams, games):
    """The projected 2027 order, records and slot ranges. The page works them out again from live games, so its own code
    does it here too (tools/project_order.mjs)."""
    ask = json.dumps({"games": games, "teams": teams, "season": CURRENT_SEASON})
    out = subprocess.run(["node", str(ROOT / "tools" / "project_order.mjs")], input=ask, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def contracts_now():
    """Every active contract, one per player and team, with the last season it covers."""
    c = pd.read_parquet(RAW / "contracts.parquet")
    c = c[c.is_active == True].copy()  # noqa: E712
    c["team_abbr"] = c.team.map(lambda s: NICK.get(str(s).split("/")[-1].strip().split()[-1], None))
    c["k"] = c.player.map(norm_name)
    c["end_year"] = c.year_signed + c.years - 1
    return c.sort_values("year_signed").drop_duplicates(["k", "team_abbr"], keep="last")


def habits():
    """Each team's position habits and trade rate from its last five drafts, against the league (computed)."""
    d = pd.read_csv(RAW / "draft_picks.csv", low_memory=False)
    d = d[d.season.between(CURRENT_SEASON - 4, CURRENT_SEASON)].copy()
    d["team"] = d.team.map(lambda t: DRAFT_ABBR.get(t, t))
    d["group"] = d.position.map(DRAFT_POS).replace({"OL": "IOL", "DL": "DT", "DB": "CB"})
    early = d[d["round"] <= 3]
    league = early.group.value_counts(normalize=True)
    tr = pd.read_csv(RAW / "trades.csv", low_memory=False)
    tr = tr[(tr.season >= CURRENT_SEASON - 4) & (tr.pick_season == tr.season)]
    tr["month"] = pd.to_datetime(tr.trade_date, errors="coerce").dt.month
    draft_trades = tr[tr.month == 4]
    per_team = defaultdict(set)
    for r in draft_trades.itertuples():
        for side in (r.gave, r.received):
            per_team[DRAFT_ABBR.get(side, side)].add(r.trade_id)
    out = {}
    for t in TEAMS:
        part = early[early.team == t]
        n = len(part)
        share = part.group.value_counts(normalize=True)
        mult = {}
        for gname in asof.STARTERS:
            own = share.get(gname, 0.0)
            lg = league.get(gname, 0.01)
            w = n / (n + 15)
            mult[gname] = round(float(np.clip(1 + w * (own - lg) / max(lg, 0.02) * 0.15, 0.9, 1.12)), 3)
        out[t] = {"early_picks_5yr": int(n), "pos_mult": mult,
                  "draft_trades_per_year": round(len(per_team[t]) / 5, 2)}
    return out


def main():
    games = app_games()
    teams = {t: {"abbr": t, "name": NAMES[t], "conference": CONF[t], "division": DIV[t]} for t in TEAMS}
    p = project(teams, games)
    order = p["order"]
    owner, moves = asof.pick_moves(DRAFT_YEAR)
    asof.settle_swaps(owner, DRAFT_YEAR, p["rounds"])
    checked, comp = asof.hand_list("comp-picks-2027.csv")
    c = contracts_now()
    hb = habits()
    commit = c[c.end_year >= DRAFT_YEAR].groupby("team_abbr").apy.sum() * 1e6
    for t in TEAMS:
        del p["teams"][t]["manual"]         # nobody typed a record in here
        teams[t] |= {**p["teams"][t], "habits": hb[t],
                     "cap_commit_2027": float(commit.get(t, 0)),
                     "cap_space_2027_est": float(CAP_2027_ESTIMATE - commit.get(t, 0))}
    picks = []
    for rnd in range(1, 8):
        for i, t in enumerate(p["rounds"][rnd - 1]):       # tied teams take turns
            picks.append({"round": rnd, "slot": i + 1, "original": t, "owner": owner[(t, rnd)]})
    out = {"source": "nflverse games, rosters, snap counts, season stats, contracts (OverTheCap) and trades; standings as of the "
                     "latest game in the data, projected by simulation (computed, estimated weights)",
           "as_of": p["asOf"], "cap_2027_estimate": CAP_2027_ESTIMATE, "sims": p["sims"], "order": order, "teams": teams, "picks": picks,
           "swaps": asof.SWAPS.get(DRAFT_YEAR, []), "moves": moves, "picks_checked": asof.hand_list("pick-owners-2027.csv")[0],
           "comp_picks": comp[["round", "team", "for"]].to_dict("records"), "comp_checked": checked, "games": games}
    APP_DATA.mkdir(parents=True, exist_ok=True)
    (APP_DATA / "teams.json").write_text(json.dumps(out))
    print("order:", order, file=sys.stderr)
    print(f"{len(moves)} pick trades", file=sys.stderr)


if __name__ == "__main__":
    main()
