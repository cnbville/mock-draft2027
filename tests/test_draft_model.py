"""The PFF draft model's scoring code, on a tiny hand-made model (the real one holds licensed data and isn't in the repo)."""
import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tracker'))
import draft_features as F  # noqa: E402
import draft_model as DM  # noqa: E402


class DraftModel(unittest.TestCase):
    def test_trees_follow_thresholds_and_missing_values(self):
        m = {'base': 1.0, 'trees': [[[0, 5.0, True, 1, 2], 0.25, -0.5], [[1, 0.0, False, 1, 2], 10, 20]]}
        self.assertEqual(DM.trees(m, [5.0, -1]), 11.25)
        self.assertEqual(DM.trees(m, [6, None]), 20.5)
        self.assertEqual(DM.trees(m, [None, 1]), 21.25)

    def test_linear_fills_a_missing_number_with_the_usual_one(self):
        m = {'b': 1.0, 'w': [2.0], 'mid': [4.0], 'mu': [2.0], 'sd': [2.0]}
        self.assertEqual(DM.linear(m, [None]), DM.linear(m, [4.0]))
        self.assertEqual(DM.linear(m, [6.0]), 5.0)

    def test_better_and_older_players_enter_more_often(self):
        M = {'enter': {'b': {'3': -0.6, '4': 0.2, '5': 1.8, '6': 3.9}, 'logit': {'3': 0.5, '4': 0.4, '5': 0.4, '6': 0.7}}}
        self.assertGreater(DM.enters(M, 5, 3, 'WR'), 0.85)
        self.assertLess(DM.enters(M, -1, 3, 'WR'), 0.3)
        self.assertGreater(DM.enters(M, 0, 5, 'WR'), DM.enters(M, 0, 4, 'WR'))
        self.assertEqual(DM.enters(M, 1, 9, 'WR'), DM.enters(M, 1, 6, 'WR'))
        self.assertEqual(DM.enters(M, 1, 4, 'QB'), DM.enters(M, 1, 4, 'WR'))      # a model from before the quarterback term

    def test_good_quarterbacks_go_back_to_school_more_often(self):
        M = {'enter': {'b': {'4': 0.3}, 'logit': {'4': 0.45}, 'qb': -1.0, 'qb_max': 3.2}}
        self.assertLess(DM.enters(M, 2, 4, 'QB'), DM.enters(M, 2, 4, 'WR') - 0.15)
        self.assertEqual(DM.enters(M, 6, 4, 'QB'), DM.enters(M, 3.2, 4, 'QB'))    # first on a public board changes nothing more
        self.assertGreater(DM.enters(M, 6, 4, 'WR'), DM.enters(M, 3.2, 4, 'WR'))

    def test_players_off_the_boards_wait_behind_a_full_position(self):
        board = [{'group': 'QB', 'consensus_rank': k, 'p_declare': 1.0} for k in range(1, 13)]
        off = [{'group': g, 'value': 900.0, 'model_rank': 10, 'p_declare': 1.0, 'p_drafted': 0.9} for g in ('QB', 'RB')]
        DM.off_board(board + off, {'QB': [10 * k for k in range(1, 40)], 'RB': [16, 32, 54]}, lambda k: 300 - k)
        self.assertGreater(off[0]['stock'], off[1]['stock'])
        self.assertLess(off[0]['board_value'], off[1]['board_value'])

    def test_too_few_plays_give_no_trait(self):
        self.assertIsNone(DM.number({'g': 2, 'pass.att': 5, 'pass.acc_pct': 80}, 'pass.acc_pct'))
        self.assertEqual(DM.number({'g': 10, 'pass.att': 30, 'pass.acc_pct': 80}, 'pass.acc_pct'), 80)

    def test_rows_have_one_number_per_name(self):
        line = {'team': 1, 'pos': 'WR', 'g': 10, 'fcs': False, 'tg': (80, 81, 82), 'snaps': 50, 'grade': 75, 'rec.yds': 90}
        r = F.row({2026: line}, 2026, (74, 200), 3, 0)
        self.assertEqual(len(r), len(F.NAMES))
        self.assertEqual(r[F.NAMES.index('f_rec.yds')], 90)
        self.assertEqual(r[F.NAMES.index('pos_WR')], 1)
        self.assertTrue(math.isclose(r[F.NAMES.index('c_snaps')], 500))

    def test_flags_come_from_his_pff_seasons(self):
        s = lambda y, g, n, t=13: {'season': y, 'games': g, 'snaps': n, 'team_games': t}
        q = {'level': 'Power 4', 'teams': 'Iowa', 'roster_seasons': 3, 'class_year': 3, 'p_declare': 0.6}
        first = 'Underclassman: may return to school (declare deadline mid-January)'
        flags = lambda *S, **o: DM.flags({**q, **o, 'seasons': list(S)})
        self.assertEqual(flags(s(2025, 13, 700), s(2026, 12, 700)), [first])
        self.assertEqual(flags(s(2025, 6, 40), s(2026, 13, 700)), [first, 'One year of production: never more than 40 snaps in a season before 2026'])
        self.assertEqual(flags(s(2025, 13, 500), s(2026, 5, 30), p_declare=1),
                         ["Played 5 of 13 games in 2026 (injury, suspension or depth: the data can't say which)"])
        self.assertEqual(flags(s(2025, 4, 20), s(2026, 13, 300), p_declare=1), [])      # a backup's missing games say nothing
        self.assertIn('No snaps in 2026', flags(s(2025, 13, 700), class_year=4)[0])

    def test_the_class_list_gives_every_school_its_league(self):
        import gzip
        import json
        P = json.loads(gzip.open(ROOT / 'tracker/class-2027.json.gz').read())
        league = {p['school']: (p['level'], p['conference']) for p in P}
        self.assertEqual(league['Texas'], ('Power 4', 'SEC'))
        self.assertEqual(league['Notre Dame'][0], 'Power 4')
        self.assertEqual(league['Boise State'], ('Group of 5', 'Pac-12'))
        self.assertEqual(league['Montana'], ('FCS', 'Big Sky'))
        self.assertEqual(len({(p['school'], p['level']) for p in P}), len(league))       # one level per school
        self.assertLess(sum(p['conference'] is None for p in P), 30)

    def test_every_trait_is_one_the_app_lists(self):
        import json
        names = json.loads((ROOT / 'app/data/meta.json').read_text())['traits']
        for g, t in DM.TRAITS.items():
            self.assertLessEqual(set(t), set(names[g]), g)


if __name__ == '__main__':
    unittest.main()
