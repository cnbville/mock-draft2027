"""A made-up PFF folder in the real one's layout and size, to try the tracker without anyone's licensed data.

  python3 tools/fake_pff.py DIR [--teams 60] [--nfl 1.0]
  TRACKER_HOME=DIR/home python3 tracker/history.py DIR --prospects app/data/prospects.json

Names, schools, teams, seasons and schedules are real (raw/, see pipeline/fetch.py). Every grade and stat is a random number that means nothing.
--teams: how many players per FBS team and season, half as many for FCS. --nfl: the share of NFL players.
"""
import argparse
import csv
import gzip
import json
import os
import random
import re
import sys
import zlib
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path[:0] = [os.path.join(ROOT, 'tracker'), os.path.join(ROOT, 'pipeline')]
import history  # noqa: E402

LAST = 2026
GROUPS_OF = {'QB': ['off', 'pass', 'rush'], 'HB': ['off', 'rush', 'rec', 'block'], 'FB': ['off', 'block', 'st'], 'WR': ['off', 'rec', 'ret'], 'TE': ['off', 'rec', 'block'], 'T': ['off', 'block'],
             'G': ['off', 'block'], 'C': ['off', 'block'], 'ED': ['def'], 'DI': ['def'], 'LB': ['def', 'st'], 'CB': ['def', 'ret'], 'S': ['def', 'st'], 'K': ['kick'], 'P': ['punt'], 'LS': ['st']}
# A stat per 100 snaps; the others count about twice
PER100 = {'pass': dict(db=55, cmp=33, att=50, yds=390, td=2.7, int=1.2, btt=2.4, twp=1.6, sk=3.3, deep_att=7, deep_td=1), 'rush': dict(att=28, yds=140, td=1.2, yaco=85, mtf=6, expl=4, fd=7, fum=.4, long=8, zone=15, gap=12),
          'rec': dict(routes=55, tgt=12, rec=7.5, yds=98, td=.7, drop=.6, ct_tgt=2, mtf=1.6, deep_tgt=2, deep_rec=.8, deep_yds=26), 'block': dict(pb_snaps=50, rb_snaps=48, prs=2.4, sk=.3, hit=.4, hur=1.7, pen=.5),
          'def': dict(solo=6, ast=2.5, stop=3.2, tfl=.8, mt=1.2, prs=3, sk=.5, hit=.6, hur=1.9, ff=.15, tgt=5, rec=3, yds=36, td=.3, int=.2, pbu=.7, pr_snaps=30, cov_snaps=45, dl=20, box=20, slot=10, wide=20, deep=15),
          'off': dict(pass_snaps=54, run_snaps=46, pen=.5), 'kick': dict(fgm=2.6, fga=3.2, xpm=5.5, xpa=5.7, ko=9, ko_tb=5), 'punt': dict(att=8, in20=3, tb=.6, long=8),
          'ret': dict(kr=1.5, kr_yds=33, kr_td=.02, pr=1, pr_yds=8, pr_td=.02), 'st': dict(solo=.8, ast=.4, mt=.3, kc=10, pc=9, kr=9, pr=9)}
# (average, spread) of the rates
RATE = dict(cmp_pct=(63, 5), ypa=(7, 1.3), btt_pct=(4.4, 1.6), twp_pct=(3.1, 1), acc_pct=(74, 4), adot=(9.5, 2.8), ttt=(2.8, .2), p2s=(18, 5), rtg=(90, 14), press_ypa=(5.8, 1.5), yaco_att=(3, .6), elu=(65, 28), brk_pct=(38, 14),
            yprr=(1.6, .7), ypr=(12.5, 3), yac_rec=(5.2, 1.6), catch_pct=(64, 8), drop_pct=(7, 4), ct_pct=(45, 14), slot_pct=(35, 26), wide_pct=(55, 28), inline_pct=(10, 9), man_yprr=(1.6, .8), zone_yprr=(1.7, .7), pbe=(97, 1.4),
            tps_pbe=(95.5, 2), mt_pct=(12, 5), win_pct=(10, 4.5), prp=(5.5, 2.2), stop_pct=(6, 2.5), ycs=(1.1, .4), finc_pct=(12, 6), fg_pct=(80, 9), avg=(43, 2.5), net=(39, 2.5), hang=(4, .2), kr_avg=(22, 4), pr_avg=(8, 4))
LOW = {g: set(history_low.split()) for g, history_low in {'pass': 'int twp twp_pct sk p2s', 'rush': 'fum', 'rec': 'drop drop_pct', 'block': 'prs sk hit hur pen', 'def': 'mt mt_pct rec yds td rtg ycs', 'off': 'pen'}.items()}


def value(rng, group, key, dec, snaps, z):
    z = (-z if key in LOW.get(group, ()) else z) + rng.gauss(0, .7)
    if key == 'grade' or key.endswith('_grade'):
        return round(min(94.5, max(28, 63 + 11 * z)), 1)
    if dec or key.endswith('_pct') or key == 'p2s':
        m, sd = RATE.get(key, (50, 12))
        return round(max(0, m + sd * z * .8), dec)
    return max(0, round(snaps / 100 * PER100[group].get(key, 2) * max(.05, 1 + .35 * z)))


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with gzip.open(path, 'wt', compresslevel=1) as f:
        json.dump(data, f)


def tables(root, folder, season, people, weeks):
    """people: {id, name, pos, team, z, snaps, draft}. weeks: {team: [weeks it played]} for the weekly files, or None."""
    rows, weekly = defaultdict(list), defaultdict(lambda: defaultdict(list))
    for p in people:
        rng = random.Random('%s%d' % (p['id'], season))
        for g in GROUPS_OF[p['pos']]:
            if g in ('ret', 'st') and rng.random() < .6:
                continue
            base = {'player_id': p['id'], 'player': p['name'], 'position': p['pos'], 'team_name': p['abbr'], 'franchise_id': p['team'], 'jersey_number': p['id'] % 99 + 1, 'player_game_count': p['games'],
                    'draft_season': p['draft']}
            vals = {}
            for key, _, _, dec, table, field in history.GROUPS[g]['cols']:
                vals[key] = v = p['snaps'] if key == 'snaps' else value(rng, g, key, dec, p['snaps'], p['z'])
                rows.setdefault(table, [])
                if not rows[table] or rows[table][-1]['player_id'] != p['id']:
                    rows[table].append(dict(base))
                rows[table][-1][field] = v
            spec, played = history.GROUPS[g], (weeks or {}).get(p['team'], [])[:p['games']]
            for w in played if spec['game'] else []:
                r = dict(base, player_game_count=1)
                for key, _, _, dec, table, field in spec['cols']:
                    if key in spec['game']:
                        r[field] = value(rng, g, key, dec, p['snaps'] / p['games'], p['z']) if dec or 'grade' in key else round(vals[key] / p['games'] * rng.uniform(.3, 1.7))
                weekly[history.MAIN[g], w][0].append(r)
    for t, got in rows.items():
        write('%s/%s/%s/%d.json.gz' % (root, folder, t, season), {t: got})
    for (t, w), got in weekly.items():
        write('%s/weekly/%s/%s/%d/week-%d.json.gz' % (root, folder, t, season, w), {t: got[0]})


def read(name):
    with open('%s/raw/%s' % (ROOT, name), encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def main():
    a = argparse.ArgumentParser()
    a.add_argument('dir'); a.add_argument('--teams', type=int, default=60); a.add_argument('--nfl', type=float, default=1)
    a = a.parse_args()
    norm = lambda s: re.sub(r'[^a-z]', '', history.norm(s))
    known = {}                                      # (name, college) -> his number, so a pro keeps it from college
    pros = [r for r in read('players.csv') if r['pff_id'] not in ('', 'NA') and int(float(r['last_season'] or 0)) >= 2006]
    for r in pros:
        for c in (r['college_name'] or '').split(';'):
            known[norm(r['display_name']), norm(c)] = r
    spot = lambda pos, i: {'OL': 'TTGGC'[i % 5], 'OT': 'T', 'OG': 'G', 'DL': ['DI', 'ED'][i % 2], 'DE': 'ED', 'EDGE': 'ED', 'DT': 'DI', 'NT': 'DI', 'DB': ['CB', 'S'][i % 2], 'FS': 'S', 'SS': 'S', 'SAF': 'S', 'RB': 'HB', 'OLB': 'LB',
                           'ILB': 'LB', 'MLB': 'LB', 'PK': 'K', 'ATH': 'WR'}.get(pos, pos)
    talent = lambda i, pro: random.Random(i).gauss(1 if pro else -.2, .7)

    ids, abbr = {}, lambda s: re.sub(r'[^A-Z]', '', s.upper())[:4]
    for season in range(2014, LAST + 1):
        games = [g for g in read('cfb_schedules_%d.csv' % season) if g['home_division'] in ('fbs', 'fcs') or g['away_division'] in ('fbs', 'fcs')]
        info, weeks, sched = {}, defaultdict(list), []
        for n, g in enumerate(games):
            for side in ('home', 'away'):
                if g[side + '_division'] in ('fbs', 'fcs'):
                    info[g[side + '_team']] = (g[side + '_division'], g[side + '_conference'])
                ids.setdefault(g[side + '_team'], len(ids) + 101)
            h, w = ids[g['home_team']], int(g['week']) + (20 if g['season_type'] == 'postseason' else 0)
            whole = lambda v: int(float(v)) if v not in ('', 'NA') else None
            sched.append({'id': n + 1, 'week': w, 'start': g['start_date'], 'home_franchise_id': h, 'away_franchise_id': ids[g['away_team']], 'score': {'home_team': whole(g['home_points']), 'away_team': whole(g['away_points'])}})
            if whole(g['home_points']) is not None:
                weeks[h].append(w); weeks[ids[g['away_team']]].append(w)
        power = {'SEC', 'Big Ten', 'ACC', 'Big 12'} | ({'Pac-12'} if season < 2024 else set())
        groups = lambda s: [{'name': n} for n in ((['FBS', info[s][1]] + (['Power Five'] if info[s][1] in power else [])) if info.get(s, ('',))[0] == 'fbs' else ['FCS', info[s][1]] if s in info else ['NCAA D2'])]
        write('%s/extras/ncaa/%d/teams.json.gz' % (a.dir, season), {'games': sched, 'teams': [{'franchise_id': i, 'city': s, 'nickname': '', 'abbreviation': abbr(s), 'groups': groups(s)} for s, i in ids.items()]})
        team = defaultdict(list)
        for r in read('cfb_rosters_%d.csv' % season):
            pos = spot(r['position'], int(r['athlete_id']))
            if r['team'] in info and pos in GROUPS_OF:
                team[r['team']].append((r, pos))
        out = {'fbs': [], 'fcs': []}
        for s, got in team.items():
            lg = info[s][0]
            star = lambda x: known.get((norm(x[0]['first_name'] + x[0]['last_name']), norm(s)))
            got.sort(key=lambda x: (not star(x), -int(x[0]['year'] if x[0]['year'].isdigit() else 0), zlib.crc32(x[0]['athlete_id'].encode())))
            for r, pos in got[:a.teams if lg == 'fbs' else a.teams // 2]:
                k = star((r, pos))
                i = int(float(k['pff_id'])) if k else 1000000 + int(r['athlete_id'].replace('-', '9'))      # some early ids are negative
                rng, n = random.Random('%d%d' % (i, season)), max(1, min(len(weeks[ids[s]]), 12))
                out[lg].append(dict(id=i, name='%s %s' % (r['first_name'], r['last_name']), pos=pos, team=ids[s], abbr=abbr(s), z=talent(i, k), games=rng.randint(max(1, n - 4), n), snaps=int(rng.triangular(20, 900, 500)), draft=None))
        for lg in out:
            tables(a.dir, history.LEAGUES[lg][0], season, out[lg], weeks if season >= LAST - 1 else None)
        print(season, len(out['fbs']), len(out['fcs']), flush=True)

    with open(ROOT + '/app/data/teams.json') as f:
        nfl = json.load(f)
    clubs = {t: n + 1 for n, t in enumerate(sorted(nfl['teams']))}
    old = {'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA', 'LAR': 'LA', 'JAC': 'JAX', 'WSH': 'WAS', 'ARZ': 'ARI', 'BLT': 'BAL', 'CLV': 'CLE', 'HST': 'HOU', 'SL': 'LA'}
    club = lambda t: clubs.get(old.get(t, t))
    for season in range(2006, LAST + 1):
        write('%s/extras/nfl/%d/teams.json.gz' % (a.dir, season), {'games': [], 'teams': [{'franchise_id': i, 'city': ' '.join(nfl['teams'][t]['name'].split()[:-1]), 'nickname': nfl['teams'][t]['name'].split()[-1], 'abbreviation': t,
            'groups': [{'name': nfl['teams'][t]['division'].split()[0]}, {'name': nfl['teams'][t]['division']}]} for t, i in clubs.items()]})
        out = []
        for r in pros:
            first, last, i = int(float(r['rookie_season'] or 0)), int(float(r['last_season'])), int(float(r['pff_id']))
            pos, home = spot(r['position'], i), club(r['draft_team']) if season < first + 4 else None
            home = home or club(r['latest_team'])
            rng = random.Random('%d%d' % (i, season))
            if not first <= season <= last or pos not in GROUPS_OF or not home or random.Random(i).random() > a.nfl or (season < last and rng.random() < .08):
                continue
            out.append(dict(id=i, name=r['display_name'], pos=pos, team=home, abbr=r['latest_team'], z=talent(i, 0), games=rng.randint(6, 14), snaps=int(rng.triangular(10, 1000, 350)), draft=first))
        tables(a.dir, 'nfl', season, out, {i: list(range(1, 15)) for i in clubs.values()} if season == LAST else None)
        print('NFL', season, len(out), flush=True)


if __name__ == '__main__':
    main()
