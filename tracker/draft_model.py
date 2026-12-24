"""Scores the 2027 draft class with the model trained on the user's PFF files, and writes class.json: the mock draft's
prospects with the model's numbers, traits, comparisons and seasons from PFF. Standard library only.

The model itself (draft-model.json) is made by train_model.py from licensed PFF data, so it stays on the user's computer
next to the tracker's data and is never committed. Without it the app keeps the prospects it was built with.
"""
import json
import math
import os
from bisect import bisect_left
from collections import Counter, defaultdict

import draft_features as F

OFF_BOARD = 230                # where a player on none of the public boards would stand on them (estimated)
SEASON = 2026                  # the draft follows this season
POOL = 700
# Trait -> (number, 1 if high is good or -1). Everything else in the app's trait list needs film.
TRAITS = {
    'QB': {'Accuracy': ('pass.acc_pct', 1), 'Big-play passing': ('pass.btt_pct', 1), 'Avoids turnovers': ('pass.twp_pct', -1),
           'Avoids sacks': ('pass.p2s', -1), 'Mobility': ('rush.yds', 1), 'Arm strength': ('pass.deep_grade', 1),
           'Pocket feel': ('pass.press_grade', 1)},
    'RB': {'Explosiveness': ('rush.brk_pct', 1), 'Workload': ('rush.att', 1), 'Receiving': ('rec.grade', 1),
           'Share of offense': ('sh.scrimmage', 1), 'Pass protection': ('block.pb_grade', 1), 'Contact balance': ('rush.yaco_att', 1)},
    'WR': {'Hands': ('rec.drop_pct', -1), 'Efficiency per target': ('ypt', 1), 'Share of passing game': ('sh.receiving', 1),
           'Scoring': ('sh.rec_td', 1), 'Route running': ('rec.yprr', 1), 'Release vs press': ('rec.man_grade', 1),
           'After the catch': ('rec.yac_rec', 1)},
    'TE': {'Hands': ('rec.drop_pct', -1), 'Efficiency per target': ('ypt', 1), 'Share of passing game': ('sh.receiving', 1),
           'Inline blocking': ('block.rb_grade', 1), 'Route running': ('rec.yprr', 1)},
    'OT': {'Pass sets': ('block.pb_grade', 1), 'Run blocking': ('block.rb_grade', 1)},
    'IOL': {'Pass protection': ('block.pb_grade', 1), 'Run blocking': ('block.rb_grade', 1)},
    'EDGE': {'Sack production': ('def.sk', 1), 'Share of team sacks': ('sh.sacks', 1), 'Forced fumbles': ('def.ff', 1),
             'Get-off': ('def.win_pct', 1), 'Run defense': ('def.rd_grade', 1)},
    'DT': {'Sack production': ('def.sk', 1), 'Share of team sacks': ('sh.sacks', 1), 'Run defense': ('def.rd_grade', 1),
           'Power': ('def.win_pct', 1)},
    'LB': {'Coverage plays': ('def.cov_grade', 1), 'Pass rush': ('def.pr_grade', 1), 'Tackling': ('def.tk_grade', 1),
           'Instincts': ('def.stop_pct', 1)},
    'CB': {'Ball skills': ('ball', 1), 'Share of team pass defense': ('sh.coverage', 1), 'Interceptions': ('def.int', 1),
           'Press': ('def.man_grade', 1), 'Tackling': ('def.tk_grade', 1)},
    'S': {'Ball skills': ('ball', 1), 'Share of team pass defense': ('sh.coverage', 1), 'Interceptions': ('def.int', 1),
          'Range': ('def.cov_grade', 1), 'Tackling': ('def.tk_grade', 1)},
    'K': {'Field goal accuracy': ('kick.fg_pct', 1)},
    'P': {'Hang time and distance': ('punt.hang', 1), 'Directional punting': ('punt.net', 1)},
    'LS': {},
}


def number(s, key):
    """One trait's number from a season line, or None when he didn't play enough for it to mean something."""
    if key == 'ypt':
        n = (s.get('rec.tgt') or 0) * s['g']
        return s['rec.yds'] / s['rec.tgt'] if n >= 15 else None
    if key == 'ball':
        return (s.get('def.pbu') or 0) + (s.get('def.int') or 0) if s.get('def.snaps') else None
    enough = {'pass': ('pass.att', 50), 'rec': ('rec.tgt', 15), 'rush': ('rush.att', 20)}.get(key.split('.')[0])
    if enough and (s.get(enough[0]) or 0) * s['g'] < enough[1]:
        return None
    return s.get(key)


# ---------- the model ----------
def trees(m, x):
    """Gradient boosted trees: every tree is a list of [feature, threshold, missing goes left, left, right] or a number."""
    total = m['base']
    for t in m['trees']:
        n = t[0]
        while isinstance(n, list):
            v = x[n[0]]
            n = t[n[3] if (n[2] if v is None else v <= n[1]) else n[4]]
        total += n
    return total


def linear(m, x):
    return m['b'] + sum(w * (((mid if v is None else v) - mu) / sd) for v, w, mid, mu, sd in zip(x, m['w'], m['mid'], m['mu'], m['sd']))


def predict(M, x):
    """(log-odds of being drafted if he enters, log of his expected pick)"""
    c = [x[i] for i in M['clf']['cols']]
    logit = (sum(trees(t, c) for t in M['clf']['trees']) / len(M['clf']['trees']) + linear(M['clf']['linear'], c)) / 2
    pick = (sum(trees(t, x) for t in M['reg']['trees']) / len(M['reg']['trees']) + linear(M['reg']['linear'], x)) / 2
    return logit, max(0.0, min(math.log(262), pick))


def enters(M, logit, years, group):
    """Chance he enters the draft instead of playing another college season. Fitted on who really came back. Quarterbacks
    come back far more often than other prospects as good as them, also the ones near the top of the boards."""
    e, k, qb = M['enter'], str(max(3, min(6, years))), group == 'QB'
    z = e['b'][k] + e['logit'][k] * max(-3, min(e.get('qb_max', 7) if qb else 7, logit)) + (e.get('qb', 0) if qb else 0)
    return 1 / (1 + math.exp(-z))


def rank_worth(value, chart):
    """The board rank whose chart value equals this value."""
    return next((float(k) for k in range(1, 400) if chart(k) <= value), 400.0)


# ---------- the class ----------
def build(root, out, app_data, links):
    """class.json: [prospect, ...] in the shape of app/data/prospects.json."""
    M = F.load(out + '/draft-model.json')
    if not M or M.get('names') != F.NAMES:
        return None
    old = F.load(app_data + '/prospects.json')
    bios = F.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'class-2027.json.gz'), [])
    S = F.Seasons(root, out).read(range(SEASON - 6, SEASON + 1))
    points = {p['pick']: p['value'] for p in F.load(app_data + '/value_chart.json')['points']}
    chart = lambda k: points.get(max(1, min(262, round(k))), 1.0)
    combine = F.load(app_data + '/combine_pct.json')['groups']
    picks = {int(k): v for k, v in M['school_picks'].items()}
    boarded = {p['id']: p for p in old if p.get('consensus_rank')}
    byid = {p['id']: p for p in old}
    rows = []
    for b in bios:
        i = links.get(b['id'])
        lines = S.players.get(i) or {}
        f = lines.get(SEASON) or lines.get(SEASON - 1)
        p = byid.get(b['id'])
        group = (p or {}).get('group') if b['id'] in boarded else f and F.group_of(f)
        if not f or not group:
            if b['id'] in boarded:      # on a public board without PFF snaps: he keeps the numbers he was built with
                rows.append(dict(p, seen=False, level=b['level'], conference=b['conference']))
            continue
        y = SEASON if SEASON in lines else SEASON - 1
        size = [v or M['size'][group][j] for j, v in enumerate((b['height'], b['weight']))]
        x = F.row(lines, y, size, picks.get(f['team'], 0), y - min(lines))
        x = [int(n == 'pos_' + group) if n.startswith('pos_') else v for n, v in zip(F.NAMES, x)]
        logit, lp = predict(M, x)
        q = dict(p or blank(b, combine.get(group, {})), group=group, seen=True, level=b['level'], conference=b['conference'])
        q['p_drafted'], q['exp_pick'] = round(1 / (1 + math.exp(-logit)), 3), round(math.exp(lp), 1)
        rank = q.get('consensus_rank')
        # The public boards know his stock better than the model alone: same 80/20 as the board value. A place on a board
        # as log-odds of being drafted is estimated: No. 1 is a lock, No. 150 about 90%. A senior from a smaller school has
        # been in college longer than the rosters show.
        q['p_declare'] = round(enters(M, 0.8 * (6 - min(rank, 200) / 40) + 0.2 * logit if rank else logit,
                                      max(b['years'], b['class_year'] or 0), group), 2)
        q['traits'] = traits(M, group, f, [t['trait'] for t in q['traits']] if p and p['group'] == group else M['trait_names'][group])
        q['comps'] = comps(M, group, size, f, lp)
        rows.append(q)
    for q in rows:
        q['value'] = q['p_drafted'] * chart(q['exp_pick'])
    for k, q in enumerate(sorted(rows, key=lambda q: -q['value'])):
        q['model_rank'] = k + 1
        rank = q.get('consensus_rank')
        q['stock'] = None
        q['board_value'] = round(0.8 * chart(rank) + 0.2 * q['value'], 1) if rank else 0
    off_board(rows, M['slots'], chart)
    pool = choose(rows, M['shares'])
    tall = sizes(pool)
    for k, q in enumerate(pool):
        q['board_rank'] = k + 1
        ai = dict(q.get('ai') or {'variance': None, 'tests': {}, 'athletic': None, 'senior_bowl': False, 'shrine': False, 'flags': [],
                                  'combine_invite': None, 'senior': (q['class_year'] or 0) >= 4 or q['roster_seasons'] >= 4},
                  p4=q['level'] == 'Power 4', fcs=q['level'] == 'FCS')
        value, stock = q.pop('value'), q.pop('stock')
        ai['model_rank'] = rank_worth(value, chart) if stock is None else round(stock, 1)
        ai['height_z'], ai['weight_z'] = (z(q[t], *tall[q['group'], t]) for t in ('height', 'weight'))
        q['ai'] = ai
        del q['seen']
    return pool


def off_board(rows, slots, chart):
    """Where the players no public board lists would stand on one (estimated weights). Half is the model's rank pulled towards
    the end of the boards: three boards that leave a player out say something too. Half is the pick where the next man
    at his position usually goes, counting everyone ahead of him who should enter: the 13th quarterback waits, the 9th
    running back doesn't."""
    ahead = defaultdict(float)
    for q in rows:
        if q.get('consensus_rank'):
            ahead[q['group']] += q['p_declare']
    for q in sorted((q for q in rows if not q.get('consensus_rank')), key=lambda q: -q['value']):
        g = slots.get(q['group']) or [400]
        slot = g[min(len(g) - 1, int(ahead[q['group']]))]
        ahead[q['group']] += q['p_declare'] * q['p_drafted']
        q['stock'] = math.exp((2 * math.log(OFF_BOARD) + math.log(q['model_rank'])) / 6 + math.log(slot) / 2)
        q['board_value'] = round(chart(q['stock']) if q['stock'] <= 262 else 262 / q['stock'], 3)


def flags(q):
    """What to look into, from the rosters and his PFF seasons. A flag asks a question, it is no verdict."""
    out, schools, S = [], (q.get('teams') or '').split('|'), q['seasons']
    if q['level'] == 'FCS':
        out.append('FCS level: production discounted by how FCS players have done before')
    if len(schools) > 1:
        out.append('Played for %d schools: %s' % (len(schools), ', '.join(schools)))
    if q['roster_seasons'] >= 5:
        out.append('Older prospect: fifth season or more on a college roster')
    if q['class_year'] and q['class_year'] <= 3 and q['p_declare'] < 1:
        out.append('Underclassman: may return to school (declare deadline mid-January)')
    if S[-1]['season'] < SEASON:
        out.append("No snaps in %d (injury, suspension or left the team: the data can't say which)" % SEASON)
    before = max([s['snaps'] or 0 for s in S[:-1]], default=0)
    late = q['roster_seasons'] >= 3 and (S[-1]['snaps'] or 0) >= 400 and before < 150
    if late:
        out.append('One year of production: never more than %d snaps in a season before %d' % (before, S[-1]['season']))
    for s in S[-1:] if late else S[-2:]:
        regular = any(t['snaps'] is None or t['snaps'] >= 20 * t['games'] for t in S if t['season'] <= s['season'])
        if s['season'] >= SEASON - 1 and regular and s['team_games'] - s['games'] >= 4:
            out.append("Played %d of %d games in %d (injury, suspension or depth: the data can't say which)" % (s['games'], s['team_games'], s['season']))
    return out


def blank(b, combine):
    """A player outside the pool the app was built with."""
    pct = {t: round(min(1, bisect_left(combine[t], b[t]) / (len(combine[t]) - 1)), 3) if b[t] and t in combine else None
           for t in ('height', 'weight')}
    return {**{k: b[k] for k in ('id', 'name', 'school', 'roster_pos', 'class_year', 'height', 'weight', 'home', 'teams', 'level', 'conference')},
            'headshot': 'https://a.espncdn.com/i/headshots/college-football/players/full/%d.png' % b['id'], 'roster_seasons': b['years'],
            'consensus_rank': None, 'board_ranks': {}, 'size_pct': pct, 'flags': [], 'seasons': []}


def choose(rows, shares):
    """Every board player, then the best of the rest by value times the chance he enters, in the shares real drafts
    give each position."""
    board = [q for q in rows if q.get('consensus_rank')]
    rest = sorted((q for q in rows if not q.get('consensus_rank')), key=lambda q: -q['board_value'] * q['p_declare'])
    have, take = Counter(q['group'] for q in board), []
    room = {g: round(s * POOL) - have[g] for g, s in shares.items()}
    for q in rest:
        if room.get(q['group'], 0) > 0 and len(take) < POOL - len(board):
            room[q['group']] -= 1
            take.append(q)
    got = {q['id'] for q in take}
    take += [q for q in rest if q['id'] not in got][:POOL - len(board) - len(take)]
    return sorted(board + take, key=lambda q: -q['board_value'])


def sizes(pool):
    out = {}
    by = defaultdict(list)
    for q in pool:
        for t in ('height', 'weight'):
            if q[t]:
                by[q['group'], t].append(q[t])
    for g in F.GROUPS:
        for t in ('height', 'weight'):
            v = by[g, t] or [0]
            mu = sum(v) / len(v)
            out[g, t] = mu, math.sqrt(sum((x - mu) ** 2 for x in v) / len(v)) or 1
    return out


def z(v, mu, sd):
    return round(max(-3, min(3, (v - mu) / sd)), 3) if v else 0.0


def traits(M, group, line, names):
    res = []
    for name in names:
        key, sign = TRAITS[group].get(name, (None, 0))
        ref = M['traits'].get(group, {}).get(name)
        if not key or not ref:
            res.append({'trait': name, 'source': 'film only', 'est': None})
            continue
        v = number(line, key)
        if v is None:
            res.append({'trait': name, 'source': 'from PFF, not film', 'est': None, 'note': 'not enough data'})
            continue
        pct = bisect_left(ref, v) / len(ref)
        pct = min(1, max(0, pct if sign > 0 else 1 - pct))
        res.append({'trait': name, 'source': 'from PFF, not film', 'est': round(1 + 9 * pct, 1), 'pct': round(pct, 3), 'stat': key, 'value': round(v, 3)})
    return res


def profile(group, size, line, lp):
    """What a comparison looks at: size, grade, snaps, how early he goes, and the traits of his position."""
    return [size[0], size[1], line['grade'], line['snaps'], lp] + [number(line, k) for k, _ in TRAITS[group].values()]


def comps(M, group, size, line, lp):
    ref = M['comps'].get(group)
    if not ref:
        return []
    me, dist = profile(group, size, line, lp), []
    for info, them in ref['players']:
        d = [((a - b) / sd) ** 2 * w for a, b, sd, w in zip(me, them, ref['sd'], [1.5, 1.5, 1.5, 0.5, 1.5] + [1] * 20)
             if a is not None and b is not None]
        if len(d) >= 4:
            dist.append((math.sqrt(sum(d) / len(d)), info))
    dist.sort(key=lambda t: t[0])
    return [dict(info, similarity=round(1 / (1 + d), 3)) for d, info in dist[:5]]
