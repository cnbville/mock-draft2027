"""Which positions the last ten drafts took among their first 32, 64 and 100 picks -> app/data/class_depth.json.

The Big Board sets the 2027 class next to them (app/js/depth.js). A player counts at the position he had on the way into the draft: on the last public
board before it (data/history_boards), else at the combine, else in the list of picks. When they only say OL, DL, DB or OLB, the position he plays in the NFL
decides, and for who never played there his size.
"""
import json

import pandas as pd

from common import APP_DATA, DRAFT_YEAR, RAW, norm_name
from players import DRAFT_POS, GROUPS, split_group

FIRST = [32, 64, 100]       # picks: about the ends of rounds 1, 2 and 3
YEARS = list(range(DRAFT_YEAR - 10, DRAFT_YEAR))
# How many players a board is off at one position, on average, this long before a draft (estimated): four boards of October to December 2024 and 2025,
# without who stayed in school. A position further from the usual than that was still on the same side in the draft four times in five (docs/data.md)
MISS = [0.9, 1.2, 1.8]
LEAGUE = {"INTERIOR_LINE": "DT", "SLOT_CB": "CB", "SAFETY": "S", "HIGH_SAFETY": "S", "SS": "S", "MLB": "LB"}


def group(name):
    """The app's position for a position name, or None when it could be two of them."""
    g = LEAGUE.get(name) or DRAFT_POS.get(name, name)
    return g if g in GROUPS and name != "OLB" else None


def positions(picks, combine, people, boards, aliases):
    """The position of every pick. boards: {year: {name: position}}"""
    by_id = {r.pfr_id: r.pos for r in combine.itertuples() if isinstance(r.pfr_id, str)}
    by_name = {(r.season, norm_name(r.player_name)): r.pos for r in combine.itertuples()}
    people = people[people.gsis_id.notna()].drop_duplicates("gsis_id").set_index("gsis_id")
    out = []
    for r in picks.itertuples():
        name, his = norm_name(r.pfr_player_name), people.loc[r.gsis_id] if r.gsis_id in people.index else None
        name = aliases.get(name, name)
        tested = by_id.get(r.pfr_player_id) or by_name.get((r.season, name)) or ""
        said = [boards.get(r.season, {}).get(name), group(tested.split("/")[0]), group(r.position), *([] if his is None else [group(his.ngs_position), group(his.position)])]
        size = (None, None) if his is None else (his.height, his.weight)
        out.append(next((g for g in said if g), None) or split_group(DRAFT_POS.get(r.position), *size))
    return out


def past_boards():
    from draft_inputs import load_board
    out = {}
    for y in YEARS:
        b = load_board(y)
        if b is not None:
            b = b[b.bgroup.notna()].drop_duplicates("k", keep=False)
            out[y] = dict(zip(b.k, b.bgroup))
    return out


def main():
    from build_app import NAME_ALIASES
    read = lambda name: pd.read_csv(RAW / name, low_memory=False)
    d = read("draft_picks.csv")
    d = d[d.season.isin(YEARS) & (d.pick <= FIRST[-1])].copy()
    d["group"] = positions(d, read("combine.csv"), read("players.csv"), past_boards(), NAME_ALIASES)
    counts = {g: [[int(((d.group == g) & (d.season == y) & (d.pick <= n)).sum()) for n in FIRST] for y in YEARS] for g in GROUPS if g not in ("K", "P", "LS")}
    data = {"source": "nflverse draft_picks (Pro Football Reference), positions from the public boards and the combine before each draft",
            "first": FIRST, "years": YEARS, "miss": MISS, "counts": counts}
    (APP_DATA / "class_depth.json").write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(d)} picks of {len(YEARS)} drafts,", ", ".join(f"{g} {sum(c[-1] for c in n) / len(YEARS):.1f}" for g, n in counts.items()))


if __name__ == "__main__":
    main()
