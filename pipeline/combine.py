"""What everybody ran and jumped at the NFL combine since 2000, for the tracker's pages: app/data/combine.json.

  rows: [year, PFF id or 0, name, position in PFF's letters, group, college, round (0 undrafted, null not known or before the draft), pick, team,
         height, weight, 40-yard dash, vertical jump, broad jump, bench press, three-cone drill, 20-yard shuttle], from nflverse combine.csv (Pro
         Football Reference). Inches, pounds, seconds and repetitions. Everybody since 2006, and earlier ones of players who still played then
  groups: {group: {test: 101 values}}, the percentiles of everybody of that group since 2000 (computed)

2021 had no combine in Indianapolis: those are the results of the players' own pro days
(https://www.nfl.com/news/nfl-memo-details-different-format-for-combine-individual-workouts-will-be-held-o, read 2026-12-25).
The groups differ from combine_pct.json in one way: outside linebackers, "DL", "DB" and "OL" go where PFF has them, when PFF knows the player.
"""
import collections
import datetime
import json

import numpy as np
import pandas as pd

from asof import fix
from common import APP_DATA, RAW, norm_name
from draft_history import FIRST, college_names

TESTS = ["height", "weight", "forty", "vertical", "broad_jump", "bench", "cone", "shuttle"]
LETTERS = {"RB": "HB", "OT": "T", "OG": "G", "OL": "G", "DE": "ED", "EDGE": "ED", "DT": "DI", "DL": "DI", "OLB": "ED", "ILB": "LB", "DB": "CB", "SAF": "S", "CB/WR": "CB"}
GROUPS = {"QB": "QB", "HB": "RB", "FB": "RB", "WR": "WR", "TE": "TE", "T": "OT", "G": "IOL", "C": "IOL", "ED": "EDGE", "DI": "DT", "LB": "LB", "CB": "CB", "S": "S", "K": "K", "P": "P", "LS": "LS"}
WIDE = {"OLB": ("ED", "LB"), "DL": ("ED", "DI"), "DB": ("CB", "S"), "OL": ("T", "G", "C"), "LB": ("ED", "LB"), "DE": ("ED", "DI")}      # a listed position that can mean more than one of PFF's


# Schools this file writes in its own way, next to the ones draft_history.py knows
COLLEGE = {"Alabama-Birmingham": "UAB", "California-Davis": "UC Davis", "Middle Tennessee State": "Middle Tennessee", "Louisiana-Lafayette": "Louisiana", "Miami (Ohio)": "Miami (OH)",
           "Grambling State": "Grambling", "Nicholls State": "Nicholls", "Sam Houston State": "Sam Houston", "Stephen F. Austin State": "Stephen F. Austin", "Tenn-Chattanooga": "Chattanooga",
           "Tennessee-Chattanooga": "Chattanooga", "Tennessee-Martin": "UT Martin", "University of Arkansas at Pine Bluff": "Arkansas-Pine Bluff", "Fayetteville St. University": "Fayetteville State",
           "NW State (LA)": "Northwestern State (LA)", "Southeast Missouri": "Southeast Missouri State", "Citadel": "The Citadel", "Prairie View": "Prairie View A&M", "Missouri Western": "Missouri Western State",
           "Malone University (Ohio)": "Malone", "Kutztown Pennsylvania": "Kutztown (PA)", "Hobart & William Smith": "Hobart", "Lane (TN)": "Lane", "Duluth/University of Minnesota": "Minnesota-Duluth",
           "Charleston": "Charleston (WV)", "Southern Utah State": "Southern Utah", "Culver-Stockton College": "Culver-Stockton", "Northeastern (MA)": "Northeastern", "Monmouth (NJ)": "Monmouth"}


# Rows with another man's name, id and school: {(year, name, position): what is right}. Craig Davis of LSU was called Buster too
RIGHT = {(2007, "Buster Davis", "WR"): ["Craig Davis", "DaviCr00", "LSU"]}


def inches(h):
    try:
        feet, inch = str(h).split("-")
        return int(feet) * 12 + int(inch)
    except ValueError:
        return np.nan


def main():
    c = pd.read_csv(RAW / "combine.csv", low_memory=False)
    everybody = pd.read_csv(RAW / "players.csv", low_memory=False)
    everybody = everybody[everybody.pff_id.notna()]
    # Some of Pro Football Reference's ids in the file belong to another player of the same name, so his first NFL season has to fit
    ids = {r.pfr_id: r for r in everybody[everybody.pfr_id.notna()].itertuples()}
    named = {}
    for r in everybody.itertuples():
        named.setdefault((norm_name(r.display_name), r.rookie_season), []).append(r)
    draft = pd.read_csv(RAW / "draft_picks.csv", low_memory=False)
    taken = {(r.season, r.pfr_player_id): r for r in draft[draft.pfr_player_id.notna()].itertuples()}
    called = {(r.season, norm_name(r.pfr_player_name)): r for r in draft.itertuples()}
    drafted_years, known = set(draft.season), college_names()

    def college(name):
        name = known(name)
        return COLLEGE.get(name) or name.replace("East. ", "Eastern ").replace("West. ", "Western ")

    c["height"], c["weight"], c["key"] = c.ht.map(inches), pd.to_numeric(c.wt, errors="coerce"), c.player_name.map(norm_name)
    for (year, name, pos), right in RIGHT.items():
        c.loc[(c.season == year) & (c.player_name == name) & (c.pos == pos), ["player_name", "pfr_id", "school"]] = right
    c = c[~c.duplicated(["season", "key", *TESTS])]       # one man listed twice, under a second school
    rows, by_group, whose, twins, same_id = [], {}, {}, collections.Counter(zip(c.season, c.key)), collections.Counter(zip(c.season, c.pfr_id))
    for r in c.itertuples():
        who = ids.get(r.pfr_id)
        away = None if who is None else abs((who.rookie_season if who.rookie_season == who.rookie_season else r.season) - r.season)
        if away != 0:                             # another man of that name who came into the NFL that very year is the better match
            same = named.get((r.key, r.season), [])
            who = same[0] if len(same) == 1 else who if away == 1 else None
        pos = LETTERS.get(r.pos, r.pos)
        if who is not None and who.pff_position in WIDE.get(r.pos, ()):
            pos = who.pff_position
        group = GROUPS[pos]
        by_id = taken.get((r.season, r.pfr_id)) if same_id[(r.season, r.pfr_id)] == 1 else None
        k = by_id or taken.get((r.season, r.pfr_id)) or called.get((r.season, r.key))
        slot = [int(k.round), int(k.pick), fix(k.team)] if k is not None else [0, 0, ""] if r.season in drafted_years else [None, 0, ""]
        if twins[(r.season, r.key)] > 1 and by_id is None and k is not None and GROUPS.get(LETTERS.get(k.position, k.position)) != group:
            slot, who = [None, 0, ""], None       # two men of one name that year, and the pick was the other one
        value = [getattr(r, t) for t in TESTS]
        for t, v in zip(TESTS, value):
            if v == v:
                by_group.setdefault(group, {}).setdefault(t, []).append(v)
        if who is not None:                       # two men of one name can end up with the same id: the one who fits better keeps it
            fits = (r.season == who.rookie_season, GROUPS.get(who.pff_position) == group)
            other = whose.get(who.pff_id)
            if other is None or fits > other[0]:
                if other is not None:
                    rows[other[1]][1] = 0
                whose[who.pff_id] = (fits, len(rows))
            else:
                who = None
        rows.append([int(r.season), int(who.pff_id) if who is not None else 0, r.player_name, pos, group, college(r.school), *slot, *[None if v != v else round(float(v), 2) if v % 1 else int(v) for v in value]])

    rows = [r for r in rows if r[0] >= FIRST or r[1]]
    groups = {g: {t: [round(float(x), 2) for x in np.quantile(v, np.linspace(0, 1, 101))] for t, v in tests.items() if len(v) >= 20} for g, tests in by_group.items()}
    day = datetime.date.fromtimestamp((RAW / "combine.csv").stat().st_mtime)
    out = {"source": "nflverse combine.csv (Pro Football Reference)", "read": str(day), "tests": TESTS, "groups": groups, "rows": rows}
    (APP_DATA / "combine.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    since = [r for r in rows if r[0] >= FIRST]
    print(f"{len(rows)} players at the combine, {sum(1 for r in since if r[1])} of {len(since)} since {FIRST} with a PFF id")


if __name__ == "__main__":
    main()
