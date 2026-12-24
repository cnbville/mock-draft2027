"""Who has said what he does after the 2026 season: data/decisions-2027.csv, copied by hand from public trackers.

status "in":  he enters the 2027 draft (declared, or no college season left).
status "out": he plays on in college, at his school or another one. He is left out of the 2027 class.
school is his school of the 2026 season; source is the outlet that reported it; date can be empty.
"""
import csv

from common import DATA, norm_college, norm_name

FILE = DATA / "decisions-2027.csv"


def load():
    with open(FILE, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def by_player():
    """{(name, school): {"status", "date", "source"}}, both spelled the way the pipeline compares them."""
    return {(norm_name(r["name"]), norm_college(r["school"])): {"status": r["status"], "date": r["date"] or None, "source": r["source"]}
            for r in load()}


def of(players):
    """The decision of each row (name, team) of a table, or None."""
    D = by_player()
    return [D.get((norm_name(n), norm_college(t))) for n, t in zip(players.name, players.team)]
