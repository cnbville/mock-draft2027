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

    def test_a_place_on_the_boards_says_how_many_come_back(self):
        self.assertGreater(DM.declares(5, 3, 'WR'), DM.declares(60, 3, 'WR') + 0.1)
        self.assertGreater(DM.declares(60, 4, 'WR'), DM.declares(60, 3, 'WR'))
        self.assertLess(DM.declares(20, 4, 'QB'), DM.declares(20, 4, 'WR') - 0.1)
        self.assertGreater(DM.declares(60, 3, 'WR'), DM.declares(60, 3, 'WR', board=False))
        for place in (1, 40, 700):
            self.assertTrue(0.02 < DM.declares(place, 3, 'QB') < DM.declares(place, 4, 'WR') < 0.99)

    def test_only_a_fifth_year_player_has_no_season_left(self):
        q = lambda years, cls, **o: {'roster_seasons': years, 'class_year': cls, **o}
        self.assertEqual(DM.years_in(q(2, 4)), 4)                               # the rosters miss his first years at a small school
        self.assertEqual(DM.may_stay(q(4, 4)), 'Senior who can play a fifth season: may stay in college (deadline to declare: January 19)')
        self.assertIsNone(DM.may_stay(q(5, 4)))
        self.assertIsNone(DM.may_stay(q(3, 3, decision={'status': 'in'})))      # he has said so

    def test_a_long_board_has_a_usual_place_for_the_next_man(self):
        for g, counts in DM.DEEP.items():
            for at, n in zip(DM.DEEP_AT, counts):
                if n and n != counts[-1]:
                    self.assertAlmostEqual(DM.deep_place(g, n), at)                # as many as such boards had in their top 32, 64...
            places = [DM.deep_place(g, n / 2) for n in range(1, 120)]
            self.assertEqual(places, sorted(places))
            self.assertGreater(places[-1], 300)                                   # and it goes on past the end
        self.assertGreater(DM.deep_place('QB', 15), DM.deep_place('WR', 15))

    def test_players_off_the_boards_wait_behind_a_full_position(self):
        ranked = lambda g, k: {'group': g, 'consensus_rank': k, 'p_declare': 1.0}
        free = lambda g, value, enters=1.0: {'group': g, 'value': value, 'p_declare': enters}
        board = [ranked('QB' if k <= 12 else 'CB', k) for k in range(1, 41)]      # 12 quarterbacks, as many as go in a whole draft
        off = [free('QB', 900.0), free('RB', 800.0), free('RB', 700.0), free('WR', 750.0, 0.1), free('WR', 740.0)]
        DM.off_board(board + off, lambda k: 300 - k)
        qb, rb, rb2, wr, wr2 = off
        self.assertGreater(qb['stock'], rb['stock'])                              # a better grade, but teams have 12 others
        self.assertLess(qb['board_value'], rb['board_value'])
        self.assertLess(rb['stock'], rb2['stock'])                                # within a position the model decides
        self.assertLess(wr['stock'], wr2['stock'])
        self.assertGreater(min(q['stock'] for q in off), 40)                      # everybody starts behind the public boards
        self.assertAlmostEqual(max(q['stock'] for q in off), 40 + 4.1)            # and takes up as much room as his chance to enter
        self.assertTrue(all('stock' not in q for q in board))

    def test_the_pool_has_the_usual_mix_of_entrants(self):
        rows = [{'id': k, 'group': g, 'p_declare': (k % 10 + 1) / 10, 'p_drafted': (k * 7 % 97) / 100, 'value': k * 7 % 97, 'consensus_rank': None}
                for k, g in enumerate(('QB', 'WR', 'K', 'P', 'LS') * 1000)]
        rows += [{'id': -k, 'group': 'WR', 'p_declare': 0.1, 'p_drafted': 0, 'value': 1, 'consensus_rank': k, 'board_value': 900 - k} for k in range(1, 9)]
        pool = DM.place(rows, {'QB': 0.25, 'WR': 0.7, 'K': 0.02, 'P': 0.02, 'LS': 0.01}, lambda k: 300 - k)
        enter = lambda g: sum(q['p_declare'] for q in pool if q['group'] == g)
        for g, n in (('QB', 0.25 * DM.ENTRANTS), ('WR', 0.7 * DM.ENTRANTS), *DM.SPECIAL.items()):
            self.assertAlmostEqual(enter(g), n, delta=0.6)
        self.assertEqual(sum(q['id'] < 0 for q in pool), 8)                       # the public boards' players are always in
        chance, ids = lambda q: q['p_drafted'] * q['p_declare'], {q['id'] for q in pool}
        self.assertGreaterEqual(min(chance(q) for q in pool if q['group'] == 'QB'), max(chance(q) for q in rows if q['group'] == 'QB' and q['id'] not in ids))
        self.assertEqual({bool(q['consensus_rank']) for q in pool if not q['guess']}, {True})
        self.assertEqual([q['board_value'] for q in pool], sorted((q['board_value'] for q in pool), reverse=True))

    def test_the_chance_to_be_drafted_uses_the_boards_and_the_model(self):
        boards = lambda day: [{'date': day, 'weight': 2}, {'date': 'fetched ' + day, 'weight': 1}]
        player = lambda k, chance, rank=None: {'id': k, 'group': ('WR', 'CB')[k % 4 > 1], 'consensus_rank': rank, 'p_drafted': chance, 'exp_pick': 60.0,
                                               'value': chance, 'p_declare': 1.0}
        shares = {'WR': 0.5, 'CB': 0.5}
        rows = lambda: [player(k, 0.9 if k % 2 else 0.1, k) for k in range(1, 151)] + [player(k, (k % 100 / 100) ** 3) for k in range(200, 900)]
        for day in ('2026-10-15', '2027-01-20', '2027-04-28'):
            P = rows()
            DM.forecast(P, shares, boards(day))
            self.assertAlmostEqual(sum(q['p_declare'] * q['p_taken'] for q in P), DM.PICKS, delta=2)     # one draft in all
            on, off = P[:150], P[150:]
            for a, b in zip(on, on[2:]):                                          # as good for the model: the higher place wins
                self.assertGreaterEqual(a['p_taken'], b['p_taken'])
                self.assertLess(a['mid_pick'], b['mid_pick'])
            self.assertGreater(min(q['p_taken'] for q in on[:20]), 0.9)
            self.assertLess(max(off, key=lambda q: q['p_drafted'])['p_taken'], 0.99)
            self.assertLessEqual(max(q['p_taken'] for q in P), 0.99)
        october, april = rows(), rows()
        DM.forecast(october, shares, boards('2026-10-15'))
        DM.forecast(april, shares, boards('2027-04-28'))
        gap = lambda P: P[98]['p_taken'] - P[99]['p_taken']                       # places 99 and 100: 90% and 10% for the model
        self.assertGreater(gap(october), 0.1)
        self.assertLess(gap(april), 0.02)                                         # the last boards know what the model knows

    def test_when_good_players_stay_the_others_have_a_better_chance(self):
        rows = lambda enters: [{'id': k, 'group': 'WR', 'consensus_rank': k if k <= 100 else None, 'p_drafted': 0.5, 'exp_pick': 90.0, 'value': 1,
                                'p_declare': enters if k <= 50 else 1.0} for k in range(1, 500)]
        all_in, half = rows(1.0), rows(0.5)
        for P in (all_in, half):
            DM.forecast(P, {'WR': 1}, [{'date': '2026-10-15', 'weight': 1}])
        self.assertGreater(half[79]['p_taken'], all_in[79]['p_taken'])
        self.assertLess(half[79]['mid_pick'], all_in[79]['mid_pick'])
        self.assertGreater(half[300]['p_taken'], all_in[300]['p_taken'])

    def test_a_full_position_costs_a_player_off_the_boards(self):
        player = lambda i, g, chance, rank=None: {'id': i, 'group': g, 'consensus_rank': rank, 'p_drafted': chance, 'exp_pick': 90.0, 'value': chance, 'p_declare': 1.0}
        others = ('WR', 'OT', 'IOL', 'EDGE', 'DT', 'LB', 'CB', 'S', 'TE')
        rows = [player(k, 'QB' if k <= 12 else others[k % 9], 0.9, k) for k in range(1, 151)] + [player(k, others[k % 9], 0.3) for k in range(200, 700)]
        rows += [player('qb', 'QB', 0.7), player('rb', 'RB', 0.7)]
        DM.forecast(rows, {'QB': 0.045, 'RB': 0.08, **{g: 0.097 for g in others}}, [{'date': '2026-10-15', 'weight': 1}])
        self.assertLess(rows[-2]['p_taken'], rows[-1]['p_taken'] - 0.05)          # 12 other quarterbacks against no other running back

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
        first, said = 'Underclassman: may stay in college (deadline to declare: January 19)', {'decision': {'status': 'in'}}
        flags = lambda *S, **o: DM.flags({**q, **o, 'seasons': list(S)})
        self.assertEqual(flags(s(2025, 13, 700), s(2026, 12, 700)), [first])
        self.assertEqual(flags(s(2025, 6, 40), s(2026, 13, 700)), [first, 'One year of production: never more than 40 snaps in a season before 2026'])
        self.assertEqual(flags(s(2025, 13, 500), s(2026, 5, 30), **said),
                         ["Played 5 of 13 games in 2026 (injury, suspension or depth: the data can't say which)"])
        self.assertEqual(flags(s(2025, 4, 20), s(2026, 13, 300), **said), [])      # a backup's missing games say nothing
        self.assertIn('No snaps in 2026', flags(s(2025, 13, 700), **said)[0])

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
