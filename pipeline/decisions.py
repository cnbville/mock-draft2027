"""Who has said what he does after the 2026 season: data/decisions-2027.csv, copied by hand from public trackers.

status "in":  he enters the 2027 draft (declared, or no college season left).
status "out": he plays on in college, at his school or another one. He is left out of the 2027 class.
school is his school of the 2026 season; source is the outlet that reported it; date can be empty.

A player who accepted his invitation to the Senior Bowl or the Shrine Bowl enters too, those games are for players who do. Their lists are in
data/research/allstar.csv (draft_year 2027, notes "accepted invite, <date>"). What the file above says about a player goes first.

Why a player missed games in 2026 (injury, surgery, suspension) is in data/missed-games-2026.csv, also copied by hand, each with its source.
"""
import csv

from common import CURRENT_SEASON, DATA, norm_college, norm_name

FILE = DATA / "decisions-2027.csv"
GAMES = {"senior_bowl": "Senior Bowl", "shrine": "Shrine Bowl"}


def rows(file):
    with open(file, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def key(name, school):
    return norm_name(name), norm_college(school)


def invites():
    """{(name, school): "senior_bowl" | "shrine"} for who accepted, and the rows. The Senior Bowl counts when he is on both lists."""
    got = [r for r in rows(DATA / "research" / "allstar.csv") if r["draft_year"] == str(CURRENT_SEASON + 1) and r["notes"].startswith("accepted")]
    return {key(r["player"], r["school"]): r["game"] for r in sorted(got, key=lambda r: r["game"] == "senior_bowl")}, got


def load():
    said = rows(FILE)
    have = {key(r["name"], r["school"]) for r in said}
    for r in invites()[1]:
        if key(r["player"], r["school"]) not in have:
            have.add(key(r["player"], r["school"]))
            said.append({"name": r["player"], "school": r["school"], "status": "in", "date": r["notes"].split(", ")[1],
                         "source": f"{'Senior Bowl' if 'seniorbowl.com' in r['source'] else 'All Access Football'} ({GAMES[r['game']]} list)"})
    return said


def by_player():
    """{(name, school): {"status", "date", "source"}}, both spelled the way the pipeline compares them."""
    return {key(r["name"], r["school"]): {"status": r["status"], "date": r["date"] or None, "source": r["source"]} for r in load()}


def of(players):
    """The decision of each row (name, team) of a table, or None."""
    D = by_player()
    return [D.get(key(n, t)) for n, t in zip(players.name, players.team)]


def missed(players):
    """What was reported about the games each row missed: {"note", "date", "source"}, or None."""
    M = {key(r["name"], r["school"]): {"note": r["note"], "date": r["date"], "source": r["source"]} for r in rows(DATA / "missed-games-2026.csv")}
    return [M.get(key(n, t)) for n, t in zip(players.name, players.team)]


def invited(players):
    """Which all-star game each row plays in, or None."""
    I = invites()[0]
    return [I.get(key(n, t)) for n, t in zip(players.name, players.team)]
