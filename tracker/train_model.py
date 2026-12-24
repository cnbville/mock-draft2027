"""Trains the draft model on the user's PFF files and the real drafts since 2015. Run it once a year, after the draft.

  python3 tracker/train_model.py <pff folder> --raw raw --out draft-model.json --ai ai.json   (all steps: docs/pff-model.md)

Needs numpy, scipy, pandas and scikit-learn, plus raw/ from pipeline/fetch.py and nflverse's players.csv in raw/ (it links PFF ids to
picks). The output holds numbers from licensed PFF data: keep it next to the tracker's data, never commit it.

Rows: every college player who left (drafted, or out of eligibility by PFF's list) after the 2014-2025 seasons.
Two questions: is he drafted, and how early. Each answer is the average of boosted trees and a linear model.
A third, small model says who enters the draft instead of coming back, from who really did.
"""
import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import spearmanr
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.linear_model import LinearRegression, LogisticRegression, RidgeCV
from sklearn.metrics import average_precision_score, roc_auc_score

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / 'pipeline')]
import draft_features as F  # noqa: E402
import draft_model as DM  # noqa: E402
import history  # noqa: E402
from common import norm_college, norm_name  # noqa: E402

FIRST, LAST, TEST = 2015, DM.SEASON, 2024
AGE = ('seasons', 'left')      # left out of "is he drafted": only good underclassmen leave early, so age would flatter them all


class Data:
    def __init__(self, root, raw, data=None):
        data = data or history.home() + '/data'
        self.S = F.Seasons(root, data).read(range(FIRST - 1, LAST + 1))
        self.index = {r[0]: r for r in F.load(data + '/index.json')}
        self.teams = {int(k): v['name'] for k, v in F.load(data + '/meta.json')['teams']['ncaa'].items()}
        self.raw = Path(raw)
        self.rosters()
        self.picks()
        self.rows()

    def rosters(self):
        """School listings of size and years on a roster (free data)."""
        r = pd.concat([pd.read_csv(self.raw / f'cfb_rosters_{y}.csv', low_memory=False).assign(season=y) for y in range(FIRST - 2, LAST + 1)])
        r = r[r.athlete_id.notna()]
        r['a'] = r.athlete_id.astype(float).astype('int64')
        r['k'] = (r.first_name.fillna('') + ' ' + r.last_name.fillna('')).map(norm_name)
        r['tk'] = r.team.map(norm_college)
        for c in ('height', 'weight'):
            r[c] = pd.to_numeric(r[c], errors='coerce')
        self.by_name = defaultdict(list)
        for x in r.itertuples():
            self.by_name[x.k].append((x.season, x.tk, x.height, x.weight, x.a))
        self.first = r.groupby('a').season.min().to_dict()

    def bio(self, i, year, team):
        """(height, weight, roster id) by name and school, or by a name nobody shares."""
        c = [x for x in self.by_name.get(norm_name(self.index[i][1]), []) if year - 3 <= x[0] <= year]
        same = [x for x in c if x[1] == norm_college(self.teams.get(team, ''))] or (c if len({x[4] for x in c}) == 1 else [])
        if not same:
            return None, None, None
        same.sort(key=lambda x: -x[0])
        return next((x[2] for x in same if x[2] > 60), None), next((x[3] for x in same if x[3] > 130), None), same[0][4]

    def picks(self):
        p = pd.read_csv(self.raw / 'players.csv', low_memory=False)
        p = p[p.pff_id.notna() & p.draft_pick.notna() & (p.draft_year >= FIRST)]
        self.pick = {int(x.pff_id): (int(x.draft_year), int(x.draft_pick)) for x in p.itertuples()}
        d = pd.read_csv(self.raw / 'draft_picks.csv', low_memory=False)
        self.drafts = d[d.season >= FIRST]
        self.real = {(int(x.season), int(x.pick)): x for x in self.drafts.itertuples()}
        by = defaultdict(list)
        for i, lines in self.S.players.items():
            by[norm_name(self.index[i][1]), max(lines) + 1].append(i)
        have = set(self.pick.values())
        for (y, k), x in self.real.items():     # the newest class isn't fully linked yet: by name and year
            if (y, k) not in have:
                c = [i for i in by[norm_name(x.pfr_player_name), y] if i not in self.pick]
                c = [i for i in c if self.index[i][10] == y] or c
                if len(c) == 1:
                    self.pick[c[0]] = (y, k)
        self.from_school = Counter()
        for i, (y, _) in self.pick.items():
            if y - 1 in self.S.players.get(i, {}):
                self.from_school[self.S.players[i][y - 1]['team'], y] += 1

    def school(self, team, year):
        return sum(self.from_school[team, y] for y in (year - 1, year - 2, year - 3)) if year > FIRST else None

    def row(self, i, season):
        lines = self.S.players[i]
        h, w, a = self.bio(i, season, lines[season]['team'])
        return F.row(lines, season, (h, w), self.school(lines[season]['team'], season + 1),
                     season - min(lines) if season > FIRST + 1 else None), a

    def rows(self):
        X, M = [], []
        for i, lines in self.S.players.items():
            last = max(lines)
            y = self.pick[i][0] if i in self.pick else last + 1 if self.index[i][11] == last + 1 and last < LAST else None
            if y is None or y - 1 not in lines or not F.group_of(lines[y - 1]):
                continue
            X.append(self.row(i, y - 1)[0])
            M.append((i, y, F.group_of(lines[y - 1]), self.pick[i][1] if i in self.pick else np.nan))
        self.M = pd.DataFrame(M, columns=['id', 'year', 'group', 'pick'])
        self.X = matrix(X)
        self.size = {g: [float(np.nanmedian(self.X[(self.M.group == g).values, j])) for j in (0, 1)] for g in F.GROUPS if (self.M.group == g).any()}
        fill(self.X, self.M.group, self.size)

    def returners(self, years):
        """Every player with three or more seasons on a roster, whether he could play another college season, and whether he did."""
        X, R = [], []
        for i, lines in self.S.players.items():
            for s in years:
                if s not in lines or lines[s]['snaps'] < 15 or not F.group_of(lines[s]):
                    continue
                x, a = self.row(i, s)
                if a and s - self.first[a] >= 2:
                    used = sum(q['g'] > 4 for y, q in lines.items() if y <= s and y != 2020)
                    X.append(x)
                    R.append((s + 1, F.group_of(lines[s]), int(max(lines) > s), min(6, s - self.first[a] + 1), season_left(self.first[a], s, used)))
        R = pd.DataFrame(R, columns=['year', 'group', 'back', 'years', 'left'])
        X = matrix(X)
        fill(X, R.group, self.size)
        return X, R


def season_left(first, season, used):
    """Could he play another college season, by the rules of that year? Five years for four seasons (more than four games makes a
    season), and 2020 counted for neither. From 2026 on it is five seasons in five years, so a fourth-year senior can come back."""
    return season - first + 1 < 5 + (first <= 2020) and used < (4 if season < 2026 else 5)


def matrix(rows):
    return np.array([[np.nan if v is None else float(v) for v in r] for r in rows])


def fill(X, groups, size):
    """An unknown size becomes the position's usual one, so a missing listing can't hint at the answer."""
    for g, mid in size.items():
        for j in (0, 1):
            X[(groups == g).values & np.isnan(X[:, j]), j] = mid[j]


# ---------- fitting ----------
def standard(X):
    mid = np.array([0.0 if np.isnan(c).all() else np.nanmedian(c) for c in X.T])
    Z = np.where(np.isnan(X), mid, X)
    mu, sd = Z.mean(0), Z.std(0)
    sd[sd == 0] = 1
    return (Z - mu) / sd, dict(mid=mid.tolist(), mu=mu.tolist(), sd=sd.tolist())


def export(m):
    out = []
    for (t,) in m._predictors:
        out.append([[int(n['feature_idx']), float(n['num_threshold']), bool(n['missing_go_to_left']), int(n['left']), int(n['right'])]
                    if not n['is_leaf'] else round(float(n['value']), 6) for n in t.nodes])
    return {'base': float(np.ravel(m._baseline_prediction)[0]), 'trees': out}


def fit(X, M, seeds=2):
    y = M.pick.notna().values
    cols = [i for i, n in enumerate(F.NAMES) if n not in AGE]
    A, B, t = X[:, cols], X[y], np.log(M.pick[y].values)
    clf = [HistGradientBoostingClassifier(max_iter=300, learning_rate=0.05, max_leaf_nodes=8, min_samples_leaf=40, l2_regularization=5,
                                          max_features=0.3, random_state=s).fit(A, y) for s in range(seeds)]
    reg = [HistGradientBoostingRegressor(max_iter=250, learning_rate=0.03, max_leaf_nodes=8, min_samples_leaf=15, l2_regularization=5,
                                         max_features=0.2, random_state=s).fit(B, t) for s in range(seeds)]
    Z, a = standard(A)
    lr = LogisticRegression(C=0.02, max_iter=500).fit(Z, y)
    W, b = standard(B)
    rr = RidgeCV([100, 300, 1000, 3000]).fit(W, t)
    return {'clf': {'cols': cols, 'trees': [export(m) for m in clf], 'linear': dict(a, w=lr.coef_[0].tolist(), b=float(lr.intercept_[0]))},
            'reg': {'trees': [export(m) for m in reg], 'linear': dict(b, w=rr.coef_.tolist(), b=float(rr.intercept_))}}


def score(model, X):
    """Through the same code the user's computer runs."""
    rows = [[None if np.isnan(v) else v for v in r] for r in X.tolist()]
    return np.array([DM.predict(model, r) for r in rows])


def test_report(D, chart):
    tr, te = (D.M.year < TEST).values, (D.M.year >= TEST).values
    s, T = score(fit(D.X[tr], D.M[tr]), D.X[te]), D.M[te].copy()
    T['p'], T['e'], T['d'] = 1 / (1 + np.exp(-s[:, 0])), np.exp(s[:, 1]), T.pick.notna()
    T['v'] = T.p * T.e.map(chart)
    dr = T[T.d]
    top = [{'year': int(y), 'top100': int((h.nlargest(100, 'v').pick <= 100).sum()), 'drafted': int(h.nlargest(100, 'v').d.sum())}
           for y, h in T.groupby('year')]
    by = [{'group': g, 'n': int(h.d.sum()), 'auc': float(roc_auc_score(h.d, h.p))} for g in F.GROUPS for h in [T[T.group == g]] if h.d.sum() > 3]
    return {'train': f'{FIRST}-{TEST - 1}', 'test': f'{TEST}-{LAST}', 'players': int(tr.sum()), 'tested': int(te.sum()),
            'auc': float(roc_auc_score(T.d, T.p)), 'ap': float(average_precision_score(T.d, T.p)),
            'spearman': float(spearmanr(dr.e, dr.pick)[0]), 'top100': top, 'by_group': by}


def enter_model(D, chart, years=range(2022, 2026)):
    """Who enters the draft and who comes back, from drafts since 2023: earlier classes chose before players were paid.
    Two groups: players who could play another season, and players who could not (a few came back on a waiver). The newest season
    counts most (each year back 0.7 times as much): the share that enters has been falling."""
    X, R = D.returners(years)
    S = np.zeros((len(R), 2))
    for y in sorted(R.year.unique()):
        S[(R.year == y).values] = score(fit(D.X[(D.M.year != y).values], D.M[D.M.year != y], 1), X[(R.year == y).values])
    R['s'], R['enter'] = np.clip(S[:, 0], -3, 7), 1 - R.back
    R['value'] = [chart(math.exp(e)) / (1 + math.exp(-s)) for s, e in S]
    R['place'] = np.log(R.groupby('year').value.rank(ascending=False, method='first'))
    R = R[S[:, 0] > -3]                          # hopeless prospects are no guide to real ones
    could, out = R[R.left & (R.years <= 4)], R[~R.left & (R.years >= 5)]

    def curve(d, ks, x, qb):
        """log-odds = b[years] + slope[years] * x, and a term for quarterbacks: the good ones are paid to stay, and many do."""
        Z = np.column_stack([(d.years == k) * 1. for k in ks] + [(d.years == k) * d[x] for k in ks] + [(d.group == 'QB') * 1.] * qb)
        m = LogisticRegression(C=10, fit_intercept=False, max_iter=2000).fit(Z, d.enter, sample_weight=0.5 ** ((d.year.max() - d.year) / 2))
        w = m.coef_[0]
        return m.predict_proba(Z)[:, 1], dict(zip(ks, w)), dict(zip(ks, w[len(ks):])), w[-1] if qb else 0

    p, b, slope, qb = curve(could, [3, 4], 's', 1)
    _, b5, slope5, _ = curve(out, [5, 6], 's', 0)
    print('enters: fitted on', len(could), 'player seasons with a college season left and', len(out), 'without one')
    t = could.assign(fit=p, bin=pd.cut(1 / (1 + np.exp(-could.s)), [0, .25, .5, .75, .9, 1]))
    print(t.groupby(['years', 'bin'], observed=True).agg(n=('fit', 'size'), fit=('fit', 'mean'), real=('enter', 'mean')).round(2).to_string())
    good = t[t.s > 0]
    print('more likely than not to be drafted, by draft year:', good.groupby('year').enter.agg(['size', 'mean']).round(2).to_dict('index'))
    print('no season left: entered', round(out.enter.mean(), 3), 'of the good ones', round(out.enter[out.s > 0].mean(), 3))
    # The same by place among everybody instead of by the model's score: a public board gives a place. A board picks prospects better
    # than the model, so its players enter more often: moved up until the top 150 matches January 2026, when 51 of 81 entered.
    p, c, k, q = curve(could, [3, 4], 'place', 1)
    top = could[(could.year == could.year.max()) & (could.place <= math.log(150))]
    lo = lambda d, up: 1 / (1 + np.exp(-(d.years.map(c) + d.years.map(k) * d.place + q * (d.group == 'QB') + up)))
    up = min(np.arange(0, 2, .01), key=lambda u: abs(lo(top, u).mean() - 51 / 81))
    print('place curve for draft_model.DECLARE:', {**{y: (round(c[y], 2), round(k[y], 2)) for y in (3, 4)}, 'QB': round(q, 2), 'board': round(up, 2)},
          'top 150 of', could.year.max(), len(top), 'fit', round(lo(top, 0).mean(), 2), 'real', round(top.enter.mean(), 2))
    quarterbacks = good[good.group == 'QB']
    # No past quarterback's stock was above qb_max, so a high place on a public board counts no more than that
    return {'b': {str(y): float(v) for y, v in {**b, **b5}.items()}, 'logit': {str(y): float(v) for y, v in {**slope, **slope5}.items()}, 'qb': float(qb),
            'qb_max': float(np.percentile(quarterbacks.s, 95))}


def backtest_rows(D, years, build):
    """The past classes as the backtest wants them (pipeline/draft_inputs.py reads build/drafts/model_rows_<year>.pkl), scored by
    this model trained on earlier drafts only."""
    import model as free
    H = pd.read_csv(build / 'history_rows.csv', low_memory=False)
    H['group'] = free.resolve_groups(H)
    H = H[H.height.notna() | H.f_games.notna()]
    out = build / 'drafts'
    out.mkdir(parents=True, exist_ok=True)
    for y in years:
        m = (D.M.year == y).values
        s = score(fit(D.X[(D.M.year < y).values], D.M[D.M.year < y]), D.X[m])
        rows = {}
        for i, g, (logit, lp) in zip(D.M.id[m], D.M.group[m], s):
            a = D.bio(i, y - 1, D.S.players[i][y - 1]['team'])[2]
            if a:
                rows[a] = (1 / (1 + math.exp(-logit)), math.exp(lp), g)
        P = H[H.draft_year == y].copy()
        hit = P.athlete_id.map(rows)
        P['p_drafted'] = [r[0] if isinstance(r, tuple) else 0.005 for r in hit]      # no PFF snaps: he hardly played
        P['exp_pick'] = [r[1] if isinstance(r, tuple) else 230 for r in hit]
        P['group'] = [r[2] if isinstance(r, tuple) else g for r, g in zip(hit, P.group)]
        P.to_pickle(out / f'model_rows_{y}.pkl')
        print(y, len(P), 'players,', int(sum(isinstance(r, tuple) for r in hit)), 'with PFF seasons; drafted', int(P.drafted.sum()),
              'of which with PFF', int(sum(isinstance(r, tuple) and d for r, d in zip(hit, P.drafted))))


def deep_boards(folder):
    """draft_model.DEEP from the backtest's past classes: how many of each position the boards with 300 names had in their top 32, 64..."""
    boards = []
    for f in sorted(folder.glob('draft_*.json')):
        b = [(p['consensus_rank'], p['group']) for p in json.loads(f.read_text())['prospects'] if p['consensus_rank']]
        if len(b) >= DM.DEEP_AT[-1]:
            boards.append(b)
    count = lambda g, k: np.mean([sum(r <= k and x == g for r, x in b) for b in boards])
    print(len(boards), 'boards, for draft_model.DEEP:', {g: tuple(round(float(count(g, k)), 1) for k in DM.DEEP_AT) for g in F.GROUPS})


def forecast(D, chart, build, lists):
    """draft_model.TAKEN and MIDDLE: who was taken, and where, by his place on a public board and this model trained on the other drafts.
    'apr' uses the boards of the backtest. 'oct' needs lists: a folder with boards from the end of October, one text file each, named by the
    draft year first (2025-teets.txt), with lines like '12. Colston Loveland, Michigan'. They are not in the repo; the links are in
    docs/pff-model.md. A listed player who left college counts, one who came back doesn't."""
    boards = {'apr': [], 'oct': []}
    for f in sorted(build.glob('draft_*.json')):
        b = sorted((p['consensus_rank'], norm_name(p['name'])) for p in json.loads(f.read_text())['prospects'] if p['consensus_rank'])
        if len(b) >= DM.DEEP_AT[-1]:
            boards['apr'].append((int(f.stem[6:]), [n for _, n in b], (100, 125, 150, 175, 200, 250, 300)))
    for f in sorted(Path(lists).glob('*.txt')):
        b = [norm_name(x.split('. ', 1)[1].rsplit(', ', 1)[0]) for x in f.read_text().splitlines() if x.strip()]
        boards['oct'].append((int(f.name[:4]), b, [n for n in (50, 75, 100, 125, 150, 175, 200, 250) if n <= len(b)]))
    scored = {}
    for y in sorted({y for b in boards.values() for y, *_ in b}):
        m = (D.M.year == y).values
        s = score(fit(D.X[~m], D.M[~m]), D.X[m])
        t = pd.DataFrame({'name': [norm_name(D.index[i][1]) for i in D.M.id[m]], 'group': D.M.group[m].values, 'pick': D.M.pick[m].values,
                          's': s[:, 0], 'e': s[:, 1]})
        t['p'] = 1 / (1 + np.exp(-t.s))
        t['v'] = t.p * np.exp(t.e).map(chart)
        scored[y] = t.sort_values('s').drop_duplicates('name', keep='last')
    usual = DM.PICKS * D.M.group[D.M.pick.notna()].value_counts(normalize=True)
    taken, middle = {}, {}
    for when, group in boards.items():
        on, off = [], []
        for y, names, cuts in group:
            w = 1 / sum(y == other for other, *_ in group)          # two boards of one draft count as one
            t = scored[y].assign(w=w, place=scored[y].name.map({n: k for k, n in enumerate(names)}))
            left = t[t.place.notna()].sort_values('place')
            on.append(left.assign(a=np.log(np.arange(1, len(left) + 1)), b=left.s.clip(-3, 4), c=left.e))
            for n in cuts:
                listed = left[left.place < n]
                rest = t[~(t.place < n) & (t.s > -3)].sort_values('v', ascending=False)
                ahead = rest.group.map(listed.group.value_counts()).fillna(0) + rest.groupby('group').p.cumsum() - rest.p / 2
                off.append(rest.assign(a=rest.s.clip(-3, 4), b=math.log(len(listed) / 150), c=rest.e, full=ahead / rest.group.map(usual), w=w / len(cuts)))
        taken[when], middle[when] = {}, {}
        for k, d in (('on', pd.concat(on)), ('off', pd.concat(off))):
            hit, by = d.pick.notna(), ['a', 'b'] + ['full'] * (k == 'off')
            m = LogisticRegression(C=1e4, max_iter=5000).fit(d[by], hit, sample_weight=d.w)
            taken[when][k] = tuple(round(float(v), 2) for v in (*m.intercept_, *m.coef_[0]))
            z = d[hit]
            m = LinearRegression().fit(z[['a', 'c'] if k == 'on' else ['c', 'b']], np.log(z.pick), sample_weight=z.w)
            middle[when][k] = tuple(round(float(v), 3) for v in (m.intercept_, *m.coef_))
            print(when, k, len(d), 'players,', int(hit.sum()), 'taken')
    print('for draft_model: TAKEN', taken, 'MIDDLE', middle)


def references(D):
    """Past drafted players in their last college season: trait scales and comparisons."""
    vals, comp = defaultdict(lambda: defaultdict(list)), defaultdict(list)
    for x, m in zip(D.X, D.M.itertuples()):
        if m.pick != m.pick:
            continue
        line, r = D.S.players[m.id][m.year - 1], D.real[m.year, int(m.pick)]
        for name, (key, _) in DM.TRAITS[m.group].items():
            v = DM.number(line, key)
            if v is not None:
                vals[m.group][name].append(v)
        whole = lambda v: None if v != v else int(v)
        comp[m.group].append([{'name': D.index[m.id][1], 'school': D.teams.get(line['team'], ''), 'draft_year': m.year, 'pick': int(m.pick),
                               'nfl_team': r.team, 'seasons_started': whole(r.seasons_started), 'probowls': whole(r.probowls)},
                              DM.profile(m.group, (x[0], x[1]), line, math.log(m.pick))])
    out = {}
    for g, rows in comp.items():
        P = matrix([p for _, p in rows])
        sd = [float(np.nanstd(c)) or 1 if np.isfinite(c).any() else 1 for c in P.T]
        out[g] = {'sd': sd, 'players': [[i, [None if v is None else round(float(v), 4) for v in p]] for i, p in rows]}
    return {g: {n: sorted(round(v, 4) for v in x) for n, x in t.items() if len(x) >= 12} for g, t in vals.items()}, out


def main():
    a = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    a.add_argument('root')
    a.add_argument('--data')
    a.add_argument('--raw', default=str(HERE.parent / 'raw'))
    a.add_argument('--out', required=True)
    a.add_argument('--ai', help="the AI teams' weights fitted with this model (tools/fit_pick_model.mjs), to ship inside it")
    a.add_argument('--backtest', help='years, such as 2020,2021: only write the past classes for the backtest')
    a.add_argument('--october', help='a folder with public boards from the end of October: only fit the chance to be taken')
    o = a.parse_args()
    points = {p['pick']: p['value'] for p in json.loads((HERE.parent / 'app/data/value_chart.json').read_text())['points']}
    chart = lambda k: points[int(np.clip(round(k), 1, 262))]
    D = Data(o.root, o.raw, o.data)
    print(len(D.M), 'players,', int(D.M.pick.notna().sum()), 'drafted of', len(D.drafts))
    if o.backtest:
        return backtest_rows(D, [int(y) for y in o.backtest.split(',')], HERE.parent / 'build')
    if o.october:
        return forecast(D, chart, HERE.parent / 'build' / 'drafts', o.october)
    report = test_report(D, chart)
    print(json.dumps(report, indent=1))
    deep_boards(HERE.parent / 'build' / 'drafts')
    traits, comp = references(D)
    names = json.loads((HERE.parent / 'app/data/meta.json').read_text())['traits']
    shares = pd.Series([F.GROUP.get(D.S.players[i][y - 1]['pos']) for i, (y, _) in D.pick.items() if y - 1 in D.S.players.get(i, {})]).value_counts(normalize=True)
    model = {'names': F.NAMES, 'built': pd.Timestamp.now().strftime('%Y-%m-%d'), **fit(D.X, D.M), 'enter': enter_model(D, chart), 'size': D.size,
             'school_picks': {str(t): D.school(t, LAST + 1) for t in D.teams}, 'shares': shares.round(4).to_dict(), 'trait_names': names,
             'traits': traits, 'comps': comp, 'report': report, 'ai': json.loads(Path(o.ai).read_text()) if o.ai else None}
    Path(o.out).write_text(json.dumps(model, separators=(',', ':')))


if __name__ == '__main__':
    main()
