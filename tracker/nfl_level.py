"""How good every NFL starter is, from the owner's PFF grades: one of the facts behind what the draft AI's teams need.

A player's level is his PFF grade (offense or defense) against the average at his position, over his last three seasons, the later ones
counting more. 0 is average, +1 is one standard deviation better: about the best sixth of the regulars. Some average snaps are mixed in, so a
few good games don't make a star. Kickers and punters have none. Standard library only: history.py runs it on the owner's computer for today's
teams, pipeline/draft_inputs.py for past drafts.
"""
import json
import os
from collections import defaultdict

from draft_features import GROUP

SEASONS = (1.0, 0.6, 0.3)       # how much a snap counts, this season and the two before (estimated)
PULL = 300                      # average snaps mixed in (estimated)
REGULAR = 250                   # snaps that make a regular: averages, spreads and ranks come from these


def season(folder, S):
    """One NFL season from history.py's files: {player: (group, snaps, grade)} and {group: (mean, spread, the regulars' grades)}."""
    path = '%s/nfl-%d/sum.json' % (folder, S)
    if not os.path.isfile(path):
        return {}, {}
    with open(path, encoding='utf-8') as f:
        rows = json.load(f)['players']
    people = {i: (GROUP[pos], snaps, grade) for i, _, pos, _, snaps, grade, *_ in rows if pos in GROUP and snaps and grade is not None}
    by, usual = defaultdict(list), {}
    for g, n, x in people.values():
        if n >= REGULAR:
            by[g].append((n, x))
    for g, r in by.items():
        if len(r) >= 10:                # early in a season nobody has played much yet: then the seasons before decide
            n = sum(a for a, _ in r)
            mean = sum(a * x for a, x in r) / n
            usual[g] = mean, (sum(a * (x - mean) ** 2 for a, x in r) / n) ** 0.5 or 1.0, [x for _, x in r]
    return people, usual


def players(folder, S):
    """Up to season S: {player: level} and {player: [grade, season, rank at his position, of how many]} from his last season as a regular."""
    total, shown = defaultdict(lambda: [0.0, 0.0]), {}
    for lag, w in enumerate(SEASONS):
        people, usual = season(folder, S - lag)
        for i, (g, n, x) in people.items():
            if g not in usual:
                continue
            mean, spread, regulars = usual[g]
            total[i][0] += w * n * (x - mean) / spread
            total[i][1] += w * n
            if i not in shown and n >= REGULAR:
                shown[i] = [x, S - lag, 1 + sum(r > x for r in regulars), len(regulars)]
    return {i: a / (n + PULL) for i, (a, n) in total.items()}, shown


def for_teams(folder, needs, S):
    """needs: {team: {group: {'starters': [{'pff': his PFF id}, ...]}}}, as in app/data/teams.json. Returns the average level of each team's
    starters by position, and the grades to show. A starter without a grade counts as average."""
    level, shown = players(folder, S)
    who = {t: {g: [p.get('pff') for p in x.get('starters') or []] for g, x in groups.items()} for t, groups in needs.items()}
    return {'season': S, 'level': {t: {g: round(sum(level.get(i, 0.0) for i in ids) / len(ids), 3) for g, ids in groups.items() if ids} for t, groups in who.items()},
            'grades': {i: shown[i] for groups in who.values() for ids in groups.values() for i in ids if i in shown}}
