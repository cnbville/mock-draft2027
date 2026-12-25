"""What the experts' mock drafts say about the 2027 class -> app/data/mocks.json.

Each list is copied by hand into raw/mocks/<date>-<name>.txt (not in git): "source | author | date | link", then one line per pick of round 1,
"5 ATL CJ Carr", with the team that makes the pick after any trade. The app only gets the picks of all lists together, never one list as it is,
and links every list. Without new lists the file stays as it is.
"""
import json
import sys
from collections import Counter

import asof
from common import APP_DATA, RAW, norm_name

FOLDER = RAW / "mocks"
SINCE = 14          # days before the newest list. An older one knows less, and drafts another order (picked by Claude)


def read(text):
    """({source, author, date, link}, [(pick, team, name)])"""
    head, *lines = [x.strip() for x in text.splitlines() if x.strip()]
    picks = [(int(n), team, name) for n, team, name in (x.split(" ", 2) for x in lines)]
    if [n for n, _, _ in picks] != list(range(1, len(picks) + 1)) or {t for _, t, _ in picks} - set(asof.TEAMS):
        raise SystemExit(f"{head}: the picks don't count up, or a team is unknown")
    return dict(zip(("source", "author", "date", "link"), [x.strip() for x in head.split("|")])), picks


def together(lists, ids):
    """({player id: {picks: sorted, teams: {team: how many lists}}}, [names nobody in the class has])"""
    out, lost = {}, set()
    for _, picks in lists:
        for n, team, name in picks:
            i = ids.get(norm_name(name))
            if i is None:
                lost.add(name)
                continue
            p = out.setdefault(i, {"picks": [], "teams": Counter()})
            p["picks"].append(n)
            p["teams"][team] += 1
    return {i: {"picks": sorted(p["picks"]), "teams": dict(p["teams"].most_common())} for i, p in out.items()}, sorted(lost)


def main():
    lists = sorted((read(f.read_text(encoding="utf-8")) for f in FOLDER.glob("*.txt")), key=lambda x: x[0]["date"], reverse=True)
    if not lists:
        print("no lists in raw/mocks, app/data/mocks.json stays as it is", file=sys.stderr)
        return
    from datetime import date
    newest = date.fromisoformat(lists[0][0]["date"])
    lists = [x for x in lists if (newest - date.fromisoformat(x[0]["date"])).days <= SINCE]
    ids = {}
    for p in sorted(json.loads((APP_DATA / "prospects.json").read_text()), key=lambda p: p["board_rank"]):
        ids.setdefault(norm_name(p["name"]), p["id"])
    players, lost = together(lists, ids)
    (APP_DATA / "mocks.json").write_text(json.dumps({"sources": [s for s, _ in lists], "players": players}, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(lists)} mock drafts, {len(players)} players. Not in the class: {', '.join(lost) or 'nobody'}")


if __name__ == "__main__":
    main()
