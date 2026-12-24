"""What the draft model knows about a college player: his last two seasons in the user's PFF files, his size, his team
and how often his school gets players drafted. The same code makes the training rows (train_model.py) and scores the
2027 class (draft_model.py), so both see the same numbers. Standard library only, Python 3.9 or newer.

Inputs: the tables history.py writes (s/<league>-<season>/lb-<group>.json, meta.json) and PFF's team overview files.
"""
import gzip
import json
import os
from collections import defaultdict

GROUP = {'QB': 'QB', 'HB': 'RB', 'FB': 'RB', 'WR': 'WR', 'TE': 'TE', 'T': 'OT', 'G': 'IOL', 'C': 'IOL', 'ED': 'EDGE',
         'DI': 'DT', 'LB': 'LB', 'CB': 'CB', 'S': 'S', 'K': 'K', 'P': 'P', 'LS': 'LS'}
GROUPS = ['QB', 'RB', 'WR', 'TE', 'OT', 'IOL', 'EDGE', 'DT', 'LB', 'CB', 'S', 'K', 'P', 'LS']

# Stats per table. Counting stats become per-game numbers; the rest are used as they are.
RATES = {
    'off': ['grade'],
    'pass': ['grade', 'ypa', 'cmp_pct', 'btt_pct', 'twp_pct', 'adot', 'ttt', 'p2s', 'clean_grade', 'press_grade', 'deep_grade'],
    'rush': ['grade', 'ypa', 'yaco_att', 'elu', 'brk_pct'],
    'rec': ['grade', 'yprr', 'adot', 'yac_rec', 'drop_pct', 'ct_pct', 'slot_pct', 'man_grade', 'zone_grade'],
    'block': ['pb_grade', 'rb_grade', 'pbe', 'tps_grade', 'zone_grade', 'gap_grade'],
    'def': ['grade', 'rd_grade', 'pr_grade', 'cov_grade', 'tk_grade', 'mt_pct', 'rtg', 'win_pct', 'prp', 'stop_pct', 'ycs',
            'finc_pct', 'tps_grade', 'man_grade'],
    'kick': ['grade', 'fg_pct', 'ko_grade'], 'punt': ['grade', 'avg', 'net', 'hang'], 'ret': ['grade'], 'st': ['grade'],
}
COUNTS = {
    'off': ['snaps', 'pass_snaps', 'pen'], 'pass': ['att', 'yds', 'td', 'int'], 'rush': ['att', 'yds', 'td', 'mtf'],
    'rec': ['routes', 'tgt', 'yds', 'td', 'deep_yds'], 'block': ['pb_snaps', 'prs', 'lt', 'lg', 'ce', 'rg', 'rt'],
    'def': ['snaps', 'stop', 'tfl', 'prs', 'sk', 'int', 'pbu', 'ff', 'dl', 'box', 'slot', 'wide', 'deep'],
    'kick': ['fga', 'm50'], 'punt': ['att', 'in20'], 'ret': ['kr', 'pr'], 'st': ['kc', 'pc'],
}
# Read for the traits only, not by the model
EXTRA = {'pass': ['acc_pct'], 'rush': [], 'rec': [], 'block': [], 'def': [], 'kick': ['a50'], 'punt': [], 'off': [], 'ret': [], 'st': []}
PLAIN = ['height', 'weight', 'fcs', 'seasons', 'games', 'c_snaps', 'c_best', 'grade', 'grade_prev', 'grade_step', 'snaps_pg',
         'team_grade', 'team_off', 'team_def', 'school_picks', 'left']
NAMES = (PLAIN + ['%s_%s.%s' % (t, g, c) for t in 'fp' for g in RATES for c in RATES[g] + COUNTS[g]]
         + ['pos_' + g for g in GROUPS])

# Shares of the team's production: the columns used, then the parts whose shares are averaged
SHARES = {
    'sh.scrimmage': (['rec.yds', 'rush.yds'], [['rec.yds', 'rush.yds']]), 'sh.receiving': (['rec.yds', 'rec.td'], [['rec.yds'], ['rec.td']]),
    'sh.rec_td': (['rec.td'], [['rec.td']]), 'sh.sacks': (['def.sk'], [['def.sk']]),
    'sh.coverage': (['def.pbu', 'def.int'], [['def.pbu'], ['def.int']]),
}


def load(path, default=None):
    try:
        with (gzip.open if path.endswith('.gz') else open)(path, 'rt', encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def team_grades(root, year):
    """PFF's team grades: how good the players around him are."""
    d = load(os.path.join(root, 'extras', 'ncaa', str(year), 'teams_overview.json.gz'), {})
    rows = d if isinstance(d, list) else next((v for v in d.values() if isinstance(v, list)), [])
    return {r['franchise_id']: (r.get('grades_overall'), r.get('grades_offense'), r.get('grades_defense')) for r in rows}


class Seasons:
    """Every college season in the converted tables, read once per year."""

    def __init__(self, root, data=None):
        self.root, self.data = root, data or os.path.join(root, 'tracker', 'data')
        self.cols = {g: [c[0] for c in s['cols']] for g, s in load(self.data + '/meta.json')['groups'].items()}
        self.players = defaultdict(dict)   # id -> {season: line}

    def read(self, years):
        for y in years:
            grades = team_grades(self.root, y)
            for lg in ('fcs', 'fbs'):      # a player in both keeps the FBS line
                rows = {}
                for g in RATES:
                    at = {c: i + 4 for i, c in enumerate(self.cols[g])}
                    for r in load('%s/s/%s-%d/lb-%s.json' % (self.data, lg, y, g), []) or []:
                        s = rows.setdefault(r[0], {'team': r[1], 'pos': r[2], 'g': r[3], 'fcs': lg == 'fcs'})
                        for c in RATES[g] + EXTRA[g]:
                            s[g + '.' + c] = r[at[c]]
                        for c in COUNTS[g]:
                            s[g + '.' + c] = None if r[at[c]] is None else r[at[c]] / max(1, r[3])
                total = defaultdict(float)
                for s in rows.values():
                    for k, _ in SHARES.values():
                        for c in k:
                            total[s['team'], c] += (s.get(c) or 0) * s['g']
                for i, s in rows.items():
                    for name, (k, parts) in SHARES.items():
                        sh = [sum((s.get(c) or 0) * s['g'] for c in p) / t for p in parts for t in [sum(total[s['team'], c] for c in p)] if t]
                        s[name] = sum(sh) / len(sh) if sh else None
                    s['tg'] = grades.get(s['team'], (None, None, None))
                    s['snaps'] = (s.get('off.snaps') or 0) + (s.get('def.snaps') or 0)
                    s['grade'] = s.get('off.grade') if (s.get('off.snaps') or 0) >= (s.get('def.snaps') or 0) else s.get('def.grade')
                    self.players[i][y] = s
        return self


def group_of(line):
    return GROUP.get(line['pos'])


def row(lines, year, size, school_picks, left):
    """One player's numbers going into the draft after season `year`. `left`: seasons since his first one."""
    f, p = lines[year], lines.get(year - 1) or {}
    past = [s for y, s in lines.items() if y <= year]
    val = {
        'height': size[0], 'weight': size[1], 'fcs': int(f['fcs']), 'seasons': len(past), 'games': f['g'],
        'c_snaps': sum(s['snaps'] * s['g'] for s in past),
        'c_best': max((s['grade'] for s in past if s['grade'] is not None), default=None),
        'grade': f['grade'], 'grade_prev': p.get('grade'), 'snaps_pg': f['snaps'],
        'grade_step': f['grade'] - p['grade'] if f['grade'] is not None and p.get('grade') is not None else None,
        'team_grade': f['tg'][0], 'team_off': f['tg'][1], 'team_def': f['tg'][2],
        'school_picks': school_picks, 'left': left,
    }
    for tag, s in (('f_', f), ('p_', p)):
        for g in RATES:
            for c in RATES[g] + COUNTS[g]:
                val['%s%s.%s' % (tag, g, c)] = s.get(g + '.' + c)
    g = group_of(f)
    for x in GROUPS:
        val['pos_' + x] = int(x == g)
    return [val[n] for n in NAMES]
