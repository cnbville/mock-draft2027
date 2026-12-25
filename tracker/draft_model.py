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
from datetime import date

import draft_features as F

SEASON = 2026                  # the draft follows this season
ENTRANTS = 540                 # players in the app who should enter the draft: about 700 with the ones who may go back to school
# Kickers, punters and long snappers among them: as many as in the past classes the AI teams learned from (pipeline/draft_inputs.py).
# Boards leave nearly all of them out, and a draft takes four or five.
SPECIAL = {'K': 6, 'P': 6, 'LS': 3}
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


# Chance that a player with a college season left enters the draft instead, by his place among everybody: log-odds = b + slope * ln(place)
# for a third or a fourth year in college. Computed by train_model.py from who came back after the 2022 to 2025 seasons and could.
# 'board' is added for a place on the public boards, which pick prospects better than the model: in January 2026, 51 of the 81 players
# in the top 150 with a season left entered (published by Yahoo Sports, 2026-11-28).
DECLARE = {3: (2.47, -0.65), 4: (3.29, -0.71), 'QB': -0.89, 'board': 0.59}


def declares(place, years, group, board=True):
    b, slope = DECLARE[4 if years >= 4 else 3]
    return 1 / (1 + math.exp(-(b + slope * math.log(place) + DECLARE['QB'] * (group == 'QB') + DECLARE['board'] * board)))


def years_in(q):
    """Years in college: on a roster, or by his class where the rosters miss his first years. Since 2026 everybody has five seasons
    in five years (NCAA, 23 June 2026), so a player in his fourth year can come back and one in his fifth can't."""
    return max(q['roster_seasons'], q['class_year'] or 0)


def enters(M, logit, years, group):
    """The same chance from the model's own score, for players no public board ranks. Past the fourth year: who left when his seasons
    were up (nearly all; a few came back on a waiver). Quarterbacks come back more often than other prospects as good as them."""
    e, k, qb = M['enter'], str(max(3, min(6, years))), group == 'QB' and years <= 4
    z = e['b'][k] + e['logit'][k] * max(-3, min(e.get('qb_max', 7) if qb else 7, logit)) + (e.get('qb', 0) if qb else 0)
    return 1 / (1 + math.exp(-z))


# The chance that a team takes a player who enters, and about where: his place on the public boards and the model's own numbers together.
# Fitted by train_model.py on who really was drafted. 'oct': three boards from the end of October 2024 and 2025, when both count. 'apr': the
# last boards before the drafts of 2020 and 2023 to 2026, which know all the model knows. For boards from in between it moves with the date
# (estimated). A board player: start, per ln(place), per log-odds of the model. The others: start, per log-odds of the model, per ln(players
# on the boards / 150), and per how full his position is: the ones ahead of him against how many a draft takes there. MIDDLE gives the ln of
# the pick, from ln(place) and the ln of the model's pick, or from the latter and the length of the boards. Places count who should enter.
TAKEN = {'oct': {'on': (7.61, -1.38, 0.6), 'off': (0.12, 0.94, -0.31, -0.78)},
         'apr': {'on': (22.54, -4.15, -0.01), 'off': (-0.49, 0.8, -1.03, -0.37)}}
MIDDLE = {'oct': {'on': (-1.806, 0.533, 0.868), 'off': (2.806, 0.455, 0.128)}, 'apr': {'on': (0.652, 0.905, -0.05), 'off': (4.375, 0.159, 0.155)}}
PICKS = 257                    # players a draft takes: 257 in 2024, 2025 and 2026
# Added for a player on no board who accepted an invitation to the Senior Bowl or the Shrine Bowl. Of the 159 like that before the drafts of
# 2020 and 2023 to 2026, 18% were drafted, against 2% of the others. For a player on the boards the invitation says nothing new (computed).
INVITED = 2.2


def forecast(rows, shares, boards):
    """p_taken: the chance that a team takes him if he enters. mid_pick: about where, if one does. rows is everybody who may enter, and
    all chances together make one draft: the fewer good players enter, the better for the others."""
    day = sum(b['weight'] * date.fromisoformat(b['date'][-10:]).toordinal() for b in boards) / sum(b['weight'] for b in boards)
    first, last = date(SEASON, 10, 31).toordinal(), date(SEASON + 1, 4, 29).toordinal()
    t = max(0, min(1, (day - first) / (last - first)))
    taken, middle = ({k: [a + t * (b - a) for a, b in zip(m['oct'][k], m['apr'][k])] for k in ('on', 'off')} for m in (TAKEN, MIDDLE))
    line = lambda c, a, b: c[0] + c[1] * a + c[2] * b
    odds, place, ahead = {}, 1.0, Counter()
    model = lambda q, least: max(least, min(4, math.log(max(q['p_drafted'], 0.0005) / max(1 - q['p_drafted'], 0.0005))))
    for q in sorted((q for q in rows if q.get('consensus_rank')), key=lambda q: q['consensus_rank']):
        odds[q['id']] = line(taken['on'], math.log(place), model(q, -3))
        q['mid_pick'] = line(middle['on'], math.log(place), math.log(q['exp_pick']))
        place += q['p_declare']
        ahead[q['group']] += q['p_declare']
    length = math.log(max(place - 1, 1) / 150)
    for q in sorted((q for q in rows if not q.get('consensus_rank')), key=lambda q: -q['value']):
        g, likely = q['group'], q['p_declare'] * q['p_drafted']
        odds[q['id']] = line(taken['off'], model(q, -8), length) + taken['off'][3] * (ahead[g] + likely / 2) / (PICKS * shares.get(g, 0.01)) + INVITED * bool(q.get('invite'))
        q['mid_pick'] = line(middle['off'], math.log(q['exp_pick']), length)
        ahead[g] += likely
    low, high = -4.0, 4.0
    for _ in range(30):
        up = (low + high) / 2
        few = sum(q['p_declare'] / (1 + math.exp(-odds[q['id']] - up)) for q in rows) < PICKS
        low, high = (up, high) if few else (low, up)
    for q in rows:          # never above 99%: of the first 25 on each of the October boards, 74 of 75 were drafted
        q['p_taken'] = round(min(0.99, 1 / (1 + math.exp(-odds[q['id']] - up))), 3)
        q['mid_pick'] = round(max(1, min(262, math.exp(q['mid_pick']))), 1)


def worth(place, chart):
    """What a place on a board is worth on the pick value chart, which ends with the last pick: behind it less with every place."""
    return chart(place) if place <= 262 else chart(262) * 262 / place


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
        said = b.get('decision')
        if said and said['status'] == 'out':        # he plays on in college
            continue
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
        q['p_declare'] = 1.0 if said else round(enters(M, logit, years_in(q), group), 2)
        for k in ('decision', 'invite', 'news'):
            q.pop(k, None)
            if b.get(k):
                q[k] = b[k]
        q['traits'] = traits(M, group, f, [t['trait'] for t in q['traits']] if p and p['group'] == group else M['trait_names'][group])
        q['comps'] = comps(M, group, size, f, lp)
        rows.append(q)
    for q in rows:
        q['value'] = q['p_drafted'] * chart(q['exp_pick'])
    for k, q in enumerate(sorted(rows, key=lambda q: -q['value'])):
        q['model_rank'] = k + 1
        rank = q.get('consensus_rank')
        q['stock'] = None
        q['board_value'] = round(0.8 * worth(rank, chart) + 0.2 * q['value'], 3) if rank else 0
        if rank and not q.get('decision') and years_in(q) <= 4:     # 80% his place on the boards, 20% the model's, as in the board value
            q['p_declare'] = round(declares(math.exp(0.8 * math.log(rank) + 0.2 * math.log(k + 1)), years_in(q), q['group']), 2)
    forecast(rows, M['shares'], F.load(app_data + '/meta.json')['boards'])
    pool = place(rows, M['shares'], chart)
    tall = sizes(pool)
    for k, q in enumerate(pool):
        q['board_rank'] = k + 1
        ai = dict(q.get('ai') or {'variance': None, 'tests': {}, 'athletic': None, 'senior_bowl': False, 'shrine': False, 'flags': [],
                                  'combine_invite': None, 'senior': (q['class_year'] or 0) >= 4 or q['roster_seasons'] >= 4},
                  p4=q['level'] == 'Power 4', fcs=q['level'] == 'FCS')
        ai['senior_bowl'], ai['shrine'] = q.get('invite') == 'senior_bowl', q.get('invite') == 'shrine'
        value, stock, ai['guess'] = q.pop('value'), q.pop('stock'), q.pop('guess')
        ai['model_rank'] = rank_worth(value, chart) if stock is None else round(stock, 1)
        ai['height_z'], ai['weight_z'] = (z(q[t], *tall[q['group'], t]) for t in ('height', 'weight'))
        q['ai'] = ai
        del q['seen']
    return pool


# How many players of each position are among the first 32, 64... names of a public board with 300 names: the average before the drafts of
# 2020 and 2023 to 2026 (data/history_boards; computed by train_model.py). Each of those boards had 13 to 15 quarterbacks. Kickers and
# punters stood at the very end or not at all, and no board had a long snapper.
DEEP_AT = (32, 64, 100, 150, 200, 250, 300)
DEEP = {'QB': (2.8, 4.2, 5.4, 7.4, 9.8, 11.6, 13.8), 'RB': (1.6, 3.4, 6.4, 12.0, 15.6, 20.4, 25.2), 'WR': (4.8, 9.8, 15.6, 21.8, 27.2, 34.0, 42.4),
        'TE': (1.4, 3.0, 5.0, 8.2, 13.6, 15.6, 18.2), 'OT': (5.2, 7.8, 11.0, 14.4, 18.4, 22.0, 24.8), 'IOL': (1.4, 4.0, 7.2, 12.6, 18.6, 23.8, 28.6),
        'EDGE': (4.8, 9.0, 13.4, 17.8, 21.6, 27.2, 31.2), 'DT': (3.0, 6.6, 10.0, 15.8, 20.2, 24.8, 30.2), 'LB': (1.2, 3.8, 6.6, 10.2, 15.8, 20.2, 25.0),
        'CB': (4.0, 9.0, 12.2, 19.6, 24.6, 30.0, 35.6), 'S': (1.8, 3.4, 7.2, 10.2, 14.6, 20.4, 23.4), 'K': (0, 0, 0, 0, 0, 0, 1.0),
        'P': (0, 0, 0, 0, 0, 0, 0.6), 'LS': (0, 0, 0, 0, 0, 0, 0)}


def deep_place(group, n):
    """Where a board of 300 names has its n-th player of a position. Past the end it goes on at the same pace."""
    places, counts = (0, *DEEP_AT), (0, *DEEP[group])
    for a, b, x, y in zip(places, places[1:], counts, counts[1:]):
        if n <= y and x < y:
            return a + (b - a) * (n - x) / (y - x)
    return DEEP_AT[-1] * n / max(counts[-1], 0.1)


def off_board(rows, chart):
    """Places for the players no public board lists, as if the boards went on to 300 names like the ones the AI teams learned from. A
    position's players come in the model's order, and it gets about as many of the 300 places as it usually has. Three quarters of a
    player's place come from that and a quarter from the model's rank among everybody. For quarterbacks and specialists it is all from the
    usual number, which hardly changes from year to year (estimated weights). Only players who should enter take up room."""
    ahead, place, order = Counter(), 0.0, []
    for q in rows:
        if q.get('consensus_rank'):
            ahead[q['group']] += q['p_declare']
            place += q['p_declare']
    listed = place
    for q in sorted((q for q in rows if not q.get('consensus_rank')), key=lambda q: -q['value']):
        g, half = q['group'], q['p_declare'] / 2
        usual = 1 if g == 'QB' or g in SPECIAL else 0.75
        order.append((usual * math.log(deep_place(g, ahead[g] + half)) + (1 - usual) * math.log(place + half), q))
        ahead[g] += q['p_declare']
        place += q['p_declare']
    place, names = listed, sum(bool(q.get('consensus_rank')) for q in rows)
    for k, (_, q) in enumerate(sorted(order, key=lambda x: x[0])):
        place += q['p_declare']
        q['stock'] = place
        q['board_value'] = round(0.8 * worth(names + k + 1, chart), 3)      # behind every player on the boards


def may_stay(q):
    """The warning for a player who could play another college season and has not said what he does."""
    if q.get('decision') or years_in(q) > 4:
        return None
    who = 'Senior who can play a fifth season' if (q['class_year'] or 0) >= 4 else 'Underclassman'
    return who + ': may stay in college (deadline to declare: January 19)'


def reported(q):
    """What the press said about the games he missed, for the flags."""
    n = q.get('news')
    if not n:
        return None
    day = date.fromisoformat(n['date'])
    return '%s (reported by %s, %s %d)' % (n['note'], n['source'], day.strftime('%B'), day.day)


def flags(q):
    """What to look into, from the rosters, his PFF seasons and what was reported. A flag asks a question, it is no verdict."""
    out, schools, S = [reported(q)] if q.get('news') else [], (q.get('teams') or '').split('|'), q['seasons']
    why = lambda text: '' if q.get('news') else ' (%s: the data can\'t say which)' % text
    if q['level'] == 'FCS':
        out.append('FCS level: production discounted by how FCS players have done before')
    if len(schools) > 1:
        out.append('Played for %d schools: %s' % (len(schools), ', '.join(schools)))
    if q['roster_seasons'] >= 5:
        out.append('Older prospect: fifth season or more on a college roster')
    if may_stay(q):
        out.append(may_stay(q))
    if S[-1]['season'] < SEASON:
        out.append('No snaps in %d' % SEASON + why('injury, suspension or left the team'))
    before = max([s['snaps'] or 0 for s in S[:-1]], default=0)
    late = q['roster_seasons'] >= 3 and (S[-1]['snaps'] or 0) >= 400 and before < 150
    if late:
        out.append('One year of production: never more than %d snaps in a season before %d' % (before, S[-1]['season']))
    for s in S[-1:] if late else S[-2:]:
        regular = any(t['snaps'] is None or t['snaps'] >= 20 * t['games'] for t in S if t['season'] <= s['season'])
        if s['season'] >= SEASON - 1 and regular and s['team_games'] - s['games'] >= 4:
            out.append('Played %d of %d games in %d' % (s['games'], s['team_games'], s['season']) + (why('injury, suspension or depth') if s['season'] == SEASON else " (injury, suspension or depth: the data can't say which)"))
    return out


def blank(b, combine):
    """A player outside the pool the app was built with."""
    pct = {t: round(min(1, bisect_left(combine[t], b[t]) / (len(combine[t]) - 1)), 3) if b[t] and t in combine else None
           for t in ('height', 'weight')}
    return {**{k: b[k] for k in ('id', 'name', 'school', 'roster_pos', 'class_year', 'height', 'weight', 'home', 'teams', 'level', 'conference')},
            'headshot': 'https://a.espncdn.com/i/headshots/college-football/players/full/%d.png' % b['id'], 'roster_seasons': b['years'],
            'consensus_rank': None, 'board_ranks': {}, 'size_pct': pct, 'flags': [], 'seasons': []}


def choose(rows, shares):
    """Every board player and everyone in an all-star game, then the likeliest picks (his chance to enter times his chance to be drafted),
    until each position has the share of the entrants that real drafts give it."""
    sure = lambda q: q.get('consensus_rank') or q.get('invite')
    take, room = [q for q in rows if sure(q)], {**{g: s * ENTRANTS for g, s in shares.items()}, **SPECIAL}
    for q in take:
        room[q['group']] -= q['p_declare']
    for q in sorted((q for q in rows if not sure(q)), key=lambda q: -q['p_drafted'] * q['p_declare']):
        if room.get(q['group'], 0) >= 0.5:
            room[q['group']] -= q['p_declare']
            take.append(q)
    return take


def place(rows, shares, chart):
    """The players of the app in the order of the draft AI's board. guess: his place is this app's own, because the public boards are too
    short to reach him, or leave his position out (app/js/ai/model.js)."""
    pool = choose(rows, shares)
    off_board(pool, chart)
    short = sum(bool(q.get('consensus_rank')) for q in pool) < 250
    for q in pool:
        q['guess'] = (short or q['group'] in SPECIAL) and not q.get('consensus_rank')
    return sorted(pool, key=lambda q: -q['board_value'])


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
