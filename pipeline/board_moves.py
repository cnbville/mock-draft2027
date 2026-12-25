"""Who rose and who fell: each public board against its own list of at least four weeks before -> app/data/board_moves.json.

Two boards never agree, so a board is only set against itself. The lists are data/boards/<source>_<date>.csv: a new one joins in by itself, and
until its source has an older one it is left out. The ranks are published, the page works out the change (app/js/moves.js).
"""
import json
import sys
from datetime import date

import decisions
from common import APP_DATA, CURRENT_SEASON, DATA, norm_college, norm_name

GAP = 28        # days. Closer together, two lists of one source say little (picked by Claude)
# Sources that are not in the consensus, only here: {source: name on the page}
OTHERS = {"nfldraftbuzz": "NFL Draft Buzz"}


def lists(folder, since=f"{CURRENT_SEASON}-04-01"):
    """{source: [(date, file)], oldest first}, without the lists of an earlier class."""
    out = {}
    for f in sorted(folder.glob("*_????-??-??.csv")):
        source, day = f.stem.rsplit("_", 1)
        if day >= since:
            out.setdefault(source, []).append((day, f))
    return out


def pair(dated, gap=GAP):
    """The newest list and the latest of those at least `gap` days older: ((date, file), (date, file)), or None."""
    new = dated[-1]
    old = [x for x in dated if (date.fromisoformat(new[0]) - date.fromisoformat(x[0])).days >= gap]
    return (old[-1], new) if old else None


def ranks(rows, people, aliases, groups):
    """({player id: rank}, [names that fit nobody]). A name that fits needs the same school too, or else the same position."""
    by = {}
    for p in people:
        by.setdefault(norm_name(p["name"]), []).append(p)
    out, lost = {}, []
    for r in rows:
        name = norm_name(r["name"])
        some = by.get(aliases.get(name, name), [])
        fits = [p for p in some if norm_college(p["school"]) == norm_college(r["school"])] or [p for p in some if p["group"] == groups.get(r["position"])]
        if len(fits) == 1:
            out.setdefault(fits[0]["id"], int(r["rank"]))
        else:
            lost.append(f"{r['rank']} {r['name']}")
    return out, lost


def main():
    from build_app import BOARD_POS, BOARDS, NAME_ALIASES
    people = json.loads((APP_DATA / "prospects.json").read_text())
    known = {b["file"].rsplit("_", 1)[0]: b for b in BOARDS}
    dated, sources, moves = lists(DATA / "boards"), [], {}
    for source in [*known, *OTHERS]:
        two = pair(dated.get(source, [("0001-01-01", None)]))
        if not two:
            continue
        b, got = known.get(source, {"label": OTHERS.get(source), "short": OTHERS.get(source), "weight": 1.0}), []
        for day, file in two:
            rows = decisions.rows(file)
            place, lost = ranks(rows, people, NAME_ALIASES, BOARD_POS)
            got.append((day, max(int(r["rank"]) for r in rows), place))
            print(source, day, len(rows), "names, not in the class:", ", ".join(lost), file=sys.stderr)
        (since, was, old), (day, now, new) = got
        for i in {**old, **new}:
            moves.setdefault(i, {})[len(sources)] = [old.get(i), new.get(i)]
        sources.append({"label": b["label"], "short": b["short"], "weight": b["weight"], "from": since, "to": day, "was": was, "now": now})
    data = {"sources": sources, "players": {i: [m.get(k) for k in range(len(sources))] for i, m in moves.items()}}
    (APP_DATA / "board_moves.json").write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(sources)} boards with an older list, {len(moves)} players")


if __name__ == "__main__":
    main()
