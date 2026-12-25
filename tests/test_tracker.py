"""The tracker's reader, on a small made-up PFF folder. Run: python3 -m unittest discover tests"""
import csv
import datetime
import gzip
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tracker'))
import history  # noqa: E402
import recent_weeks  # noqa: E402
import serve  # noqa: E402

STAR = [{'name': 'NCAA All Star'}]


def gz(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with gzip.open(path, 'wt') as f:
        json.dump(data, f)


def rec(pid, name, team, fid, tgt, yds, **kw):
    return dict(player_id=pid, player=name, position='WR', team_name=team, franchise_id=fid, targets=tgt, routes=tgt * 4, yards=yds,
                receptions=tgt // 2, touchdowns=1, grades_pass_route=75.04, player_game_count=1, **kw)


class Tracker(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        r = self.root = self.tmp.name
        self.out = r + '/home/data'
        os.environ['TRACKER_HOME'] = r + '/home'
        # Season file labels the player with his all-star team, as PFF does; a CSV holds everything as text.
        os.makedirs(r + '/ncaa-fbs/receiving_summary')
        rows = [rec(7, 'Al Pha Jr.', 'EAST', 900, 20, 300), rec(8, 'Star Only', 'EAST', 900, 2, 10)]
        with open(r + '/ncaa-fbs/receiving_summary/2025.csv', 'w', newline='') as f:
            w = csv.DictWriter(f, rows[0].keys()); w.writeheader(); w.writerows(rows)
        for wk, yds in ((1, 100), (2, 180)):
            gz('%s/weekly/ncaa-fbs/receiving_summary/2025/week-%d.json.gz' % (r, wk), {'receiving_summary': [rec(7, 'Al Pha Jr.', 'OSU', 1, 9, yds)]})
        gz(r + '/nfl/receiving_summary/2026.json.gz', {'receiving_summary': [rec(7, 'Al Pha', 'SEA', 1, 50, 700, draft_season=2026)]})
        gz(r + '/extras/ncaa/2025/teams.json.gz', {
            'games': [{'id': 1, 'week': 1, 'start': '2025-09-01T00:00:00Z', 'home_franchise_id': 1, 'away_franchise_id': 2}],
            'teams': [{'franchise_id': 1, 'city': 'Ohio State', 'nickname': 'Buckeyes', 'groups': []}, {'franchise_id': 2, 'city': 'Texas', 'groups': []},
                      {'franchise_id': 900, 'city': 'East', 'nickname': 'Shrine', 'groups': STAR}]})
        gz(r + '/extras/ncaa/2025/games/week-1.json.gz', {'games': [{'id': 1, 'week': 1, 'start': '2025-09-01T00:00:00Z', 'home_franchise_id': 1,
           'away_franchise_id': 2, 'score': {'home_team': 21, 'away_team': 14}}]})
        gz(r + '/extras/nfl/2026/teams.json.gz', {'games': [], 'teams': [{'franchise_id': 1, 'city': 'Seattle', 'nickname': 'Seahawks', 'groups': []}]})
        with open(r + '/p.json', 'w') as f:
            facts = {'name': 'Al Pha', 'school': 'Ohio State', 'level': 'Power 4', 'teams': 'Ohio State', 'roster_seasons': 4, 'class_year': 4, 'p_declare': 1}
            json.dump([{**facts, 'id': 55, 'group': 'WR'}, {**facts, 'id': 56, 'group': 'QB'}], f)

    def tearDown(self):
        os.environ.pop('TRACKER_HOME', None)
        self.tmp.cleanup()

    def run_it(self):
        return history.main([self.root, '--prospects', self.root + '/p.json', '--jobs', '1'])

    def load(self, p):
        with open(self.out + '/' + p) as f:
            return json.load(f)

    def test_history(self):
        self.assertEqual(self.run_it(), 0)
        a = self.load('s/fbs-2025/p07.json')['7']
        self.assertEqual((a['t'], a['star']), ([1], 900))                       # his school, not the all-star team
        self.assertEqual(a['s']['rec'][:5], [75, 80, 20, 10, 300])
        self.assertEqual(a['w'][0][:7], [1, 1, 2, 1, '2025-08-31', 21, 14])     # opponent, home, date (an evening game in the US), score
        self.assertIsNone(a['w'][1][2])                                         # week 2 isn't on the schedule
        self.assertEqual(self.load('s/fbs-2025/p08.json')['8']['only'], 1)
        self.assertEqual([r[0] for r in self.load('s/fbs-2025/lb-rec.json')], [7])
        one, two = self.load('s/fbs-2025/gm-rec.json')                          # single games: the game once, then a line per player
        self.assertEqual((one[:7], two[:4]), ([1, 1, 2, 1, '2025-08-31', 21, 14], [2, 1, None, None]))
        self.assertEqual([len(one[7]), one[7][0][:2], one[7][0][2:]], [1, [7, 'WR'], a['w'][0][7]['rec']])
        self.assertFalse(os.path.exists(self.out + '/s/fbs-2025/gm-st.json'))   # special teams are kept by season only
        row = next(r for r in self.load('index.json') if r[0] == 7)
        self.assertEqual((row[3], row[4], row[5], row[7], row[10]), (1, 1, [2025], [2026], 2026))   # one player, college and NFL
        self.assertEqual(self.load('links.json'), {'55': 7})                    # the quarterback with his name is not him
        self.assertEqual(len(row), 12)                                          # one school, one NFL team: no list of stops

    def test_conferences_and_schools_by_season(self):
        def teams(year, texas):
            named = [(1, 'Ohio State', ['FBS', 'FBS', 'Big Ten', 'Power Five', 'Big Ten East']), (2, 'Texas', texas), (3, 'Ferris State', ['NCAA D2'])]
            gz('%s/extras/ncaa/%d/teams.json.gz' % (self.root, year), {'games': [], 'teams': [
                {'franchise_id': f, 'city': c, 'groups': [{'name': n} for n in g]} for f, c, g in named]})
        teams(2022, ['FBS', 'FBS', 'Big 12', 'Power Five'])
        teams(2023, ['FBS', 'FBS', 'Big 12', 'Power Five'])
        teams(2024, ['FBS', 'FBS', 'Power Four', 'SEC'])
        for year, team in ((2022, 2), (2023, 2), (2024, 2)):
            gz('%s/ncaa-fbs/receiving_summary/%d.json.gz' % (self.root, year), {'receiving_summary': [rec(7, 'Al Pha', 'TEX', team, 9, 90)]})
        self.assertEqual(self.run_it(), 0)
        t = self.load('meta.json')['teams']['ncaa']
        self.assertEqual(t['2']['confs'][:2], [[2022, 'Big 12', 2], [2024, 'SEC', 2]])
        self.assertEqual((t['1']['confs'][0], t['3']['confs']), ([2022, 'Big Ten', 2], [[2022, '', 0]]))      # the conference, not its division
        row = next(r for r in self.load('index.json') if r[0] == 7)
        self.assertEqual(row[12], [[[2022, 2], [2025, 1]], 0])                                               # three seasons in Texas, then Ohio State

    def test_a_history_knows_what_he_said_he_does(self):
        with gzip.open(os.path.join(os.path.dirname(history.__file__), 'class-2027.json.gz')) as f:
            him = next(p for p in json.load(f) if p['group'] == 'WR' and p.get('decision', {}).get('status') == 'out')
        gz('%s/ncaa-fbs/receiving_summary/2026.json.gz' % self.root, {'receiving_summary': [rec(9, him['name'], 'HIS', 3, 9, 90)]})
        gz(self.root + '/extras/ncaa/2026/teams.json.gz', {'games': [], 'teams': [{'franchise_id': 3, 'city': him['school'], 'groups': []}]})
        self.assertEqual(self.run_it(), 0)
        d = him['decision']
        self.assertEqual(self.load('meta.json')['decisions'], {'9': ['out', d['date'], d['source']]})
        self.assertEqual(self.load('links.json'), {'55': 7})                    # he is not in the 2027 class

    def test_weekly_update_reads_only_what_changed(self):
        self.run_it()
        nfl, fbs = [os.stat(self.out + '/s/%s/sum.json' % s).st_mtime_ns for s in ('nfl-2026', 'fbs-2025')]
        gz(self.root + '/weekly/ncaa-fbs/receiving_summary/2025/week-3.json.gz', {'receiving_summary': [rec(7, 'Al Pha Jr.', 'OSU', 1, 4, 44)]})
        self.assertEqual(self.run_it(), 0)
        self.assertEqual([w[0] for w in self.load('s/fbs-2025/p07.json')['7']['w']], [1, 2, 3])
        self.assertEqual(os.stat(self.out + '/s/nfl-2026/sum.json').st_mtime_ns, nfl)
        self.assertNotEqual(os.stat(self.out + '/s/fbs-2025/sum.json').st_mtime_ns, fbs)

    def test_new_boards_or_a_new_app_make_the_class_again(self):
        """Also when the app's files are older than the class on this Mac, as they are in a newly downloaded app."""
        built = lambda: os.stat(self.out + '/class.json').st_mtime_ns
        self.run_it()
        first = built()
        self.assertEqual(self.run_it(), 0)
        self.assertEqual(built(), first)                                        # nothing new: nothing made
        with open(self.root + '/meta.json', 'w') as f:
            f.write('{"boards": "January"}')                                    # p.json's folder is the app's data folder here
        os.utime(self.root + '/meta.json', (1, 1))
        self.assertEqual(self.run_it(), 0)
        self.assertNotEqual(built(), first)

    def test_how_good_the_starters_are(self):
        # Two seasons of 12 edge rushers: 1 is the best in both but got hurt this season, 2 is the worst, 3 was good for a few snaps only.
        for y in (2025, 2026):
            rows = [dict(player_id=i, player='Edge %d' % i, position='ED', team_name='SEA', franchise_id=1, player_game_count=15,
                         snap_counts_defense={1: 60 if y == 2026 else 800, 3: 60}.get(i, 700), grades_defense={1: 92, 2: 45, 3: 95 if y == 2026 else 60}.get(i, 60 + i)) for i in range(1, 15)]
            gz(self.root + '/nfl/defense_summary/%d.json.gz' % y, {'defense_summary': rows})
        with open(self.root + '/teams.json', 'w') as f:
            json.dump({'teams': {t: {'needs': {'EDGE': {'starters': [{'name': 'x', 'pff': i} for i in ids]}, 'K': {'starters': []}}} for t, ids in {'SEA': [1, 3], 'SF': [2, 99], 'LA': [8]}.items()}}, f)
        self.run_it()
        nfl = self.load('class.json')['nfl']
        self.assertEqual(nfl['season'], 2026)
        self.assertGreater(nfl['level']['SEA']['EDGE'], 0.4)            # hurt this season, still a star
        self.assertLess(nfl['level']['SF']['EDGE'], -0.4)               # an unknown partner counts as average
        self.assertLess(abs(nfl['level']['LA']['EDGE']), 0.4)
        self.assertNotIn('K', nfl['level']['SEA'])
        self.assertEqual(nfl['grades']['1'], [92, 2025, 1, 13])         # his last season as a regular
        self.assertNotIn('3', nfl['grades'])                            # a few good games are no grade to show
        before = self.load('meta.json')['recipe']
        with open(self.root + '/teams.json', 'w') as f:
            json.dump({'teams': {}}, f)
        self.run_it()                                                   # other starters: made again, without a PFF file having changed
        self.assertNotEqual(self.load('meta.json')['recipe'], before)
        self.assertIsNone(self.load('class.json')['nfl'])

    def test_newer_file_wins_and_damage_is_reported(self):
        gz(self.root + '/ncaa-fbs/receiving_summary/2025.json.gz', {'receiving_summary': [rec(7, 'Al Pha Jr.', 'OSU', 1, 30, 999)]})
        os.utime(self.root + '/ncaa-fbs/receiving_summary/2025.csv', (1, 1))
        with open(self.root + '/weekly/ncaa-fbs/receiving_summary/2025/week-2.json.gz', 'wb') as f:
            f.write(b'\x1f\x8bbroken')
        self.assertEqual(self.run_it(), 0)
        self.assertEqual(self.load('s/fbs-2025/p07.json')['7']['s']['rec'][4], 999)
        self.assertIn('week-2.json.gz', self.load('meta.json')['problems'][0])

    def test_recent_weeks(self):
        g = [{'week': 13, 'start': '2026-11-25'}, {'week': 18, 'start': '2026-12-12'}, {'week': 18, 'start': '2027-01-03'}, {'week': 20, 'start': '2027-01-12'},
             {'week': -2, 'start': '2026-12-20'}]
        day = datetime.date
        self.assertEqual(recent_weeks.recent(g, day(2026, 12, 24)), [18])
        # after a month without an update: what was played since the files were saved, and a week without a file. Week 13 was saved in time
        self.assertEqual(recent_weeks.recent(g, day(2027, 1, 30)), [])
        self.assertEqual(recent_weeks.recent(g, day(2027, 1, 30), saved={13: day(2026, 12, 1), 18: day(2026, 12, 24)}), [18, 20])
        self.assertEqual(recent_weeks.recent(g, day(2027, 1, 30), saved={13: day(2026, 11, 26), 18: day(2027, 1, 15), 20: day(2027, 1, 14)}), [13])
        self.assertEqual(recent_weeks.recent(g, day(2027, 1, 30), saved={18: day(2027, 1, 15)}), [20])
        self.assertEqual(recent_weeks.recent(g, day(2027, 1, 30), saved={}), [13, 18, 20])
        with tempfile.TemporaryDirectory() as d:
            for n in ('week-3.json.gz', 'week-12.csv', 'week-4.json.gz.part', 'notes.txt'):
                open(os.path.join(d, n), 'w').close()
            self.assertEqual(recent_weeks.saved_weeks([d, d + '/none']), {3: day.today(), 12: day.today()})

    def test_weekly_update(self):
        """get_new_data.sh with a made-up PFF: the Mac app counts its lines, and only PFF's files land in the PFF folder."""
        with open(self.root + '/pff_lib.sh', 'w') as f:
            f.write('''API=none; export API
pff_key() { echo "Key works."; }
saved_check() { gzip -t "$1" 2> /dev/null && echo ok || echo bad; }
fetch() {
  local rows='{"player_id":1}'
  case "$2" in *nfl/return*) return;; *teams.json.gz) rows='{"week":3,"start":"%sT00:00:00Z"}';; esac
  mkdir -p "$(dirname "$2")"; echo "{\\"games\\":[$rows]}" | gzip > "$2"
}
export -f saved_check fetch
''' % datetime.date.today())
        was = set(os.listdir(self.root))
        script = os.path.join(os.path.dirname(serve.__file__), 'get_new_data.sh')
        run = lambda: subprocess.run(['bash', script], env={**os.environ, 'PFF_ROOT': self.root, 'SEASON': '2031', 'ONLY': 'return', 'PYTHON': sys.executable},
                                     stdin=subprocess.DEVNULL, capture_output=True, text=True).stdout.splitlines()
        run()
        os.makedirs(self.root + '/home/before-last-update/older')
        lines = run()
        total = int(next(x for x in lines if x.startswith('To fetch: ')).split()[2])
        kinds = [next(k for k in ('updated ', 'failed ', 'no rows yet ') if x.startswith(k)) for x in lines if x.startswith(('updated ', 'failed ', 'no rows yet '))]
        self.assertEqual((total, len(kinds), kinds.count('failed ')), (10, 10, 2))      # 4 lists, and season and week 3 at three levels
        self.assertEqual(set(os.listdir(self.root)) - was, {'home', 'ncaa-fcs'})
        self.assertTrue(os.path.exists(self.root + '/home/before-last-update/weekly/ncaa-fbs/return_summary/2031/week-3.json.gz'))
        self.assertEqual([x for x in os.listdir(self.root + '/home/before-last-update') if x == 'older'] + [x for x in os.listdir(self.root + '/home') if x.endswith('.new')], [])   # one run's files only

    def test_server_stays_inside_its_folders(self):
        self.run_it()
        os.makedirs(self.root + '/app')
        with open(self.root + '/app/index.html', 'w') as f:
            f.write('hi')
        s = serve.server(self.root + '/app', self.out, 0)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        base = 'http://127.0.0.1:%d' % s.server_address[1]
        self.assertEqual(urllib.request.urlopen(base + '/').read(), b'hi')
        self.assertEqual(json.load(urllib.request.urlopen(base + '/local/links.json')), {'55': 7})
        for bad in ('/local/', '/local/../../p.json', '/local/%2e%2e/%2e%2e/p.json', '/../p.json'):
            with self.assertRaises(urllib.error.HTTPError):
                urllib.request.urlopen(base + bad)
        s.shutdown(); s.server_close()


if __name__ == '__main__':
    unittest.main()
