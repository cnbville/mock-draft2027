"""Games to watch: the college games still to come, who sits out his, and the all-star games -> app/data/college_games.json.

The page fetches the schedule again by itself (app/js/college-games.js), so this file is what it shows without a connection. Who sits out is
data/bowl-out-2026.csv, copied by hand from public trackers, each line with its source: status "out" (does not play) or "maybe" (on the
injury report, or not decided).
"""
import json
import subprocess
from datetime import datetime, timezone

import decisions
from common import APP_DATA, CURRENT_SEASON, DATA, RAW, ROOT

# Published: https://www.mobilesportsauthority.com/2027-panini-senior-bowl (no kick-off time yet on 2026-12-25) and
# https://pittsburghpanthers.com/news/2026/12/16/football-kent-accepts-invitation-to-east-west-shrine-bowl (7 p.m. Eastern, NFL Network).
STARS = [
    {"game": "senior_bowl", "day": "2027-01-30", "at": None, "where": "Hancock Whitney Stadium, Mobile", "source": "Mobile Sports Authority"},
    {"game": "shrine", "day": "2027-02-04", "at": "2027-02-05T00:00Z", "where": "AT&T Stadium, Arlington", "source": "Pitt Athletics"},
]
# The playoff games whose teams come from the round before. Published: https://www.ncaa.com/news/football/article/2026-12-06/2026-27-college-football-playoff-schedule-dates-tv-channel-sites
# and https://fbschedules.com/college-football-playoff-sets-2026-27-schedule-kickoff-times-tv-designations/ (read 2026-12-25), all 7:30 p.m. Eastern.
LATER = [
    {"at": "2027-01-15T00:30Z", "round": "Playoff semifinal", "name": "Capital One Orange Bowl", "where": "Hard Rock Stadium"},
    {"at": "2027-01-16T00:30Z", "round": "Playoff semifinal", "name": "Allstate Sugar Bowl", "where": "Caesars Superdome"},
    {"at": "2027-01-26T00:30Z", "round": "Playoff", "name": "National Championship", "where": "Allegiant Stadium"},
]
FILE = DATA / "bowl-out-2026.csv"


def main():
    P = json.loads((APP_DATA / "prospects.json").read_text())
    ids = {decisions.key(p["name"], p["school"]): p["id"] for p in P}
    text = (RAW / f"cfb_schedules_{CURRENT_SEASON}.csv").read_text(encoding="utf-8")
    got = json.loads(subprocess.run(["node", str(ROOT / "tools" / "college_games.mjs")], input=text, capture_output=True, text=True, check=True).stdout)
    schools = {p["school"] for p in P}
    out = {ids[decisions.key(r["name"], r["school"])]: [r["status"], r["note"], r["source"], r["date"]]
           for r in decisions.rows(FILE) if decisions.key(r["name"], r["school"]) in ids}
    data = {"season": CURRENT_SEASON, "built": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "rows": got["rows"], "games": [g for g in got["games"] if g["home"] in schools or g["away"] in schools], "later": LATER, "out": out, "stars": STARS}
    (APP_DATA / "college_games.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(data['games'])} games to come, {len(out)} players out or in doubt")


if __name__ == "__main__":
    main()
