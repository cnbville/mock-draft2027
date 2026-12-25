"""tracker/class-2027.json.gz: every player who could enter the 2027 draft, from the free rosters (players.py), with the facts the
app shows. The tracker's model picks the prospects outside the public boards from it. "decision" is what he has said he does,
"invite" the all-star game he plays in, "news" why he missed games (decisions.py). Run after players.py."""
import gzip
import json

import pandas as pd

import decisions
from common import BUILD, ROOT


def main():
    P = pd.read_csv(BUILD / "prospects_2027.csv", low_memory=False)
    P["decision"], P["invite"], P["news"] = decisions.of(P), decisions.invited(P), decisions.missed(P)
    whole = lambda v: None if pd.isna(v) else int(v)
    text = lambda v: v if isinstance(v, str) else None
    out = [{"id": int(r.athlete_id), "name": r.name_, "school": r.team, "group": r.group0, "roster_pos": text(r.roster_pos),
            "class_year": whole(r.roster_year), "years": int(r.n_roster_seasons), "height": whole(r.height), "weight": whole(r.weight),
            "home": f"{r.home_city}, {r.home_state}" if isinstance(r.home_city, str) else None, "teams": r.teams,
            "level": "FCS" if r.fcs == 1 else "Power 4" if r.p4 == 1 else "Group of 5" if r.division == "fbs" else "Division II",
            "conference": text(r.conference), **{k: v for k, v in (("decision", r.decision), ("invite", text(r.invite)), ("news", r.news)) if v}}
           for r in P.rename(columns={"name": "name_"}).itertuples() if isinstance(r.group0, str) and isinstance(r.name_, str)]
    with gzip.GzipFile(ROOT / "tracker" / "class-2027.json.gz", "wb", mtime=0) as f:
        f.write(json.dumps(out, separators=(",", ":")).encode())
    print(len(out), "players")


if __name__ == "__main__":
    main()
