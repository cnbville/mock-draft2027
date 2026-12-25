"""Where every NFL player was drafted, and who he is, for the tracker's pages: app/data/past-drafts.json.

  picks: [year, round, pick (0 in the supplemental draft), team, PFF id or 0, name, position in PFF's letters, college, games, seasons as a
          starter, Pro Bowls, first-team All-Pro teams, career value, last season], from nflverse draft_picks.csv (Pro Football Reference).
          Every pick since 2006, and earlier ones of players who still played then
  people: {PFF id: [birth date, height, weight, ESPN id]}, from nflverse players.csv. The ESPN id gives his photo. Someone in here without
          a pick was not drafted.

PFF's own files hold no draft slot, so nflverse's PFF ids join the two. The app matches the few without an id by name (js/tracker.js).
"""
import datetime
import json
import re

import pandas as pd

from asof import fix
from common import APP_DATA, RAW, norm_college, norm_name

FIRST = 2006      # the first NFL season in the owner's PFF files
# Not in nflverse's list. Published: https://en.wikipedia.org/wiki/List_of_NFL_supplemental_draft_picks (read 2026-12-25). The last one was held in 2019.
SUPPLEMENTAL = [(2006, 3, "CIN", "Ahmad Brooks"), (2007, 4, "LAC", "Paul Oliver"), (2007, 5, "BAL", "Jared Gaither"), (2009, 3, "WAS", "Jeremy Jarmon"),
                (2010, 7, "CHI", "Harvey Unga"), (2010, 7, "DAL", "Josh Brent"), (2011, 3, "LV", "Terrelle Pryor"), (2012, 2, "CLE", "Josh Gordon"),
                (2015, 5, "LA", "Isaiah Battle"), (2018, 3, "NYG", "Sam Beal"), (2018, 6, "WAS", "Adonis Alexander"), (2019, 5, "ARI", "Jalen Thompson")]
# Their position names in PFF's letters, for the picks PFF's files don't know
POS = {"RB": "HB", "OT": "T", "OG": "G", "OL": "G", "DE": "ED", "DT": "DI", "NT": "DI", "DL": "DI", "OLB": "LB", "ILB": "LB", "DB": "CB", "SAF": "S", "FS": "S"}
COLLEGE = {"Boston Col.": "Boston College", "Texas-El Paso": "UTEP", "Ala-Birmingham": "UAB", "Texas-San Antonio": "UTSA", "La-Monroe": "UL Monroe",
           "S.F. Austin": "Stephen F. Austin", "Cal Poly-San Luis Obispo": "Cal Poly", "SE Missouri St.": "Southeast Missouri State",
           "Sam Houston St.": "Sam Houston", "Nicholls St.": "Nicholls", "Grambling St.": "Grambling", "Ark-Pine Bluff": "Arkansas-Pine Bluff"}


def text(v):
    return v if isinstance(v, str) else ""


def college_names():
    """A function that turns Pro Football Reference's name of a school into the one the app uses."""
    schools = {norm_college(s): s for s in json.loads((APP_DATA / "art.json").read_text())["schools"]}

    def college(c):
        c = text(c).split(";")[-1].strip()
        return schools.get(norm_college(c)) or COLLEGE.get(c) or re.sub(r"\bSt\.(?= \(|$)", "State", c)
    return college


def main():
    whole = lambda v: None if pd.isna(v) else int(float(v))
    everybody = pd.read_csv(RAW / "players.csv", low_memory=False)
    people = everybody[everybody.pff_id.notna()].copy()
    people["pff_id"] = people.pff_id.astype(float).astype(int)
    # Those who could be in the files: in the league since its first season there
    people = people[(people.last_season.fillna(0) >= FIRST) | (people.rookie_season.fillna(0) >= FIRST)]
    pff = dict(zip(people.gsis_id, people.pff_id))
    # Some picks of the 2000s have no league id in the list. The name and the first season find them.
    rookies = {(norm_name(r.display_name), int(r.rookie_season)): int(r.pff_id) for r in people[people.draft_year.isna() & people.rookie_season.notna()].itertuples()}
    college = college_names()
    d = pd.read_csv(RAW / "draft_picks.csv", low_memory=False)
    d["pff_id"] = [pff.get(r.gsis_id) or rookies.get((norm_name(r.pfr_player_name), r.season), 0) for r in d.itertuples()]
    d = d[(d.season >= FIRST) | (d.pff_id > 0)]
    picks = [[int(r.season), int(r.round), int(r.pick), fix(r.team), int(r.pff_id), r.pfr_player_name, POS.get(r.position, r.position), college(r.college),
              whole(r.games) or 0, whole(r.seasons_started) or 0, whole(r.probowls) or 0, whole(r.allpro) or 0, whole(r.w_av), whole(r.to)] for r in d.itertuples()]
    for p in picks:                                 # starters and career value are counted after the season
        if p[0] == max(d.season) and not any(q[12] for q in picks if q[0] == p[0]):
            p[9] = p[12] = None
    for year, rnd, team, name in SUPPLEMENTAL:
        r = everybody[(everybody.display_name == name) & (everybody.rookie_season == year)]
        if len(r):
            r = r.sort_values("pff_id").iloc[0]
            picks.append([year, rnd, 0, team, whole(r.pff_id) or 0, name, POS.get(r.position, r.position), college(r.college_name), None, None, None, None, None, whole(r.last_season)])
    picks.sort(key=lambda p: (p[0], p[2] or 999, p[1]))

    who = {int(r.pff_id): [text(r.birth_date), whole(r.height), whole(r.weight), whole(r.espn_id)] for r in people.itertuples()}
    day = datetime.date.fromtimestamp((RAW / "draft_picks.csv").stat().st_mtime)
    out = {"source": "nflverse: draft_picks.csv (Pro Football Reference) and players.csv (NFL)", "first": FIRST, "read": str(day), "picks": picks, "people": who}
    (APP_DATA / "past-drafts.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(picks)} picks, {sum(1 for p in picks if p[0] >= FIRST and p[2] and not p[4])} since {FIRST} without a PFF id; {len(who)} people")


if __name__ == "__main__":
    main()
