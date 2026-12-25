"""Checks on the built app data and the pipeline helpers: python3 -m unittest discover tests"""
import csv
import json
import re
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))

import asof  # noqa: E402
import board_moves  # noqa: E402
import class_depth  # noqa: E402
import decisions  # noqa: E402
import draft_inputs  # noqa: E402
from common import norm_college, norm_name  # noqa: E402


def load(name):
    return json.loads((ROOT / "app" / "data" / f"{name}.json").read_text())


class Helpers(unittest.TestCase):
    def test_names(self):
        self.assertEqual(norm_name("Ellis Robinson IV"), "ellis robinson")
        self.assertEqual(norm_name("Ahmad Moten Sr."), "ahmad moten")
        self.assertEqual(norm_name("A'Mauri Washington"), "amauri washington")
        self.assertEqual(norm_name("José Núñez"), "jose nunez")

    def test_colleges(self):
        self.assertEqual(norm_college("Ohio St."), "ohio state")
        self.assertEqual(norm_college("Mississippi"), "ole miss")
        self.assertEqual(norm_college("Miami (FL)"), "miami")


class PastDrafts(unittest.TestCase):
    """Two sources spell some names differently. Jeff Okudah, the third pick of 2020, was in that draft twice until 2026-12-25: once as Jeffrey,
    third on the public board and taken by nobody. From that the AI teams learned that the best players are often left over."""

    def test_two_spellings_of_one_man(self):
        same = draft_inputs.same_person
        for a, b in (("jeffrey okudah", "jeff okudah"), ("nick singleton", "nicholas singleton"), ("joe tryon", "joe tryon shoyinka"), ("cam brown", "cameron brown")):
            self.assertTrue(same(a, b) and same(b, a), (a, b))
        for a, b in (("cayden green", "cayden lee"), ("chris smith", "jordan smith"), ("tyler davis", "tyrone davis"), ("prince", "prince amukamara"), (None, "jeff okudah")):
            self.assertFalse(same(a, b), (a, b))

    def test_a_man_who_is_in_twice_is_reported(self):
        pool = pd.DataFrame([("Jeffrey Okudah", "Ohio State", 3, None), ("Jeff Okudah", "Ohio State", None, 3), ("Hunter Bryant", "Washington", 97, None),
                             ("Myles Bryant", "Washington", None, 200), ("Chase Young", "Ohio State", 1, 2)], columns=["name", "school", "consensus_rank", "pick"])
        pool["kc"] = pool.school.map(norm_college)
        drafted = pd.DataFrame([("Jeff Okudah", "Ohio St.", 3), ("Chase Young", "Ohio St.", 2), ("Myles Bryant", "Washington", 200)], columns=["name", "college", "pick"])
        found = draft_inputs.maybe_twice(pool, drafted)
        self.assertIn(("Jeffrey Okudah", 3, "Jeff Okudah", 3), found)
        self.assertEqual([x[0] for x in found], ["Jeffrey Okudah", "Hunter Bryant"])      # two Bryants from one school: worth a look, too
        self.assertEqual(draft_inputs.maybe_twice(pool[pool.consensus_rank != 3], drafted[:2]), [])


class Starters(unittest.TestCase):
    """asof.py: whose job it is when everybody is healthy. In each row: (his usual share of the snaps, games played, games in uniform)."""
    def role(self, now, here=None, before=(1.0, 17, 17), **facts):
        row = {"pfr_id": "X", "team": "NYJ", "share": 0.0, "share_prev": 1.0, "status": "ACT", "pay_pct": 0.8} | facts
        seasons = {2026: ({"X": now} if now else {}, {("X", "NYJ"): here} if here else {}, 14), 2025: ({"X": before}, {}, 17)}
        with patch.object(asof, "when_active", seasons.get):
            return asof.roles(pd.DataFrame([row]), 2026)[0]

    def test_a_hurt_starter_keeps_his_job(self):
        self.assertEqual(self.role(None, status="RES"), 1.0)                                    # out all season
        self.assertEqual(self.role((1.0, 3, 3), share=0.2, status="RES"), 1.0)                  # three games, then injured reserve
        self.assertEqual(self.role((1.0, 8, 8), share=0.55), 1.0)                               # missed six games and is back

    def test_a_healthy_man_on_the_bench_has_none(self):
        self.assertEqual(self.role((0.0, 0, 13)), 0.0)                                          # last year's starter, 13 games in uniform, no snap
        self.assertAlmostEqual(self.role((0.0, 4, 14), share=0.28), 0.28)                       # lost it after four games

    def test_a_new_team_decides(self):
        self.assertAlmostEqual(self.role((1.0, 9, 13), here=(0.0, 1, 4), share=0.0), 0.0)       # started for his old team, sits here
        self.assertEqual(self.role((1.0, 12, 12), here=(1.0, 3, 3), share=0.2), 1.0)            # only three games here: his season counts

    def test_where_he_lines_up(self):
        self.assertEqual(asof.really("EDGE", "OLB", "LB"), "LB")                                # a linebacker who blitzes
        self.assertEqual(asof.really("EDGE", "DE", "DT"), "DT")
        self.assertEqual(asof.really("OT", "T", "IOL"), "IOL")
        self.assertEqual(asof.really("OT", "T", None), "OT")
        self.assertEqual(asof.really("WR", "WR", "CB"), "WR")                                   # another side of the ball
        self.assertEqual([asof.really("S", "FS", "CB"), asof.really("CB", "DB", "S")], ["S", "S"])


class BoardMoves(unittest.TestCase):
    def test_which_two_lists(self):
        some = [("2026-10-14", "a"), ("2026-12-09", "b"), ("2027-01-02", "c"), ("2027-01-20", "d")]
        self.assertEqual([x[1] for x in board_moves.pair(some)], ["b", "d"])           # the 2nd of January is less than four weeks before
        self.assertEqual([x[1] for x in board_moves.pair(some[:2])], ["a", "b"])
        self.assertIsNone(board_moves.pair(some[:1]))
        self.assertIsNone(board_moves.pair(some[2:]))

    def test_whose_rank_it_is(self):
        people = [{"id": 1, "name": "Jordan Hall", "school": "Georgia", "group": "DT"}, {"id": 2, "name": "Jordan Hall", "school": "Akron", "group": "DT"},
                  {"id": 3, "name": "Brauntae Johnson", "school": "Notre Dame", "group": "S"}, {"id": 4, "name": "Carl Moved", "school": "Miami", "group": "WR"}]
        rows = [dict(zip(("rank", "name", "position", "school"), r)) for r in (("1", "Jordan Hall", "DI", "Georgia"), ("2", "Tae Johnson", "S", "Notre Dame"),
                ("3", "Carl Moved Jr.", "WR", "Utah"), ("4", "Carl Moved", "WR", "Miami (FL)"), ("5", "Not Here", "QB", "Akron"), ("6", "Brauntae Johnson", "QB", "Yale"))]
        got, lost = board_moves.ranks(rows, people, {"tae johnson": "brauntae johnson"}, {"DI": "DT", "S": "S", "WR": "WR", "QB": "QB"})
        self.assertEqual(got, {1: 1, 3: 2, 4: 3})                                       # another school fits by position, the first line counts
        self.assertEqual(lost, ["5 Not Here", "6 Brauntae Johnson"])


class ClassDepth(unittest.TestCase):
    def test_the_position_he_had_before_the_draft(self):
        self.assertEqual([class_depth.group(x) for x in ("OG", "NT", "SAF", "EDGE", "INTERIOR_LINE", "OLB", "OL", "DB", "")], ["IOL", "DT", "S", "EDGE", "DT", None, None, None, None])
        picks = [("Board Tackle", "OL", 1), ("Tested Guard", "OL", 2), ("Pass Rusher", "OLB", 3), ("Plays Corner", "DB", 4), ("Big End", "DL", 5), ("Never Seen", "OLB", 6), ("Listed Center", "C", 7)]
        d = pd.DataFrame([{"season": 2024, "pick": n, "pfr_player_name": name, "position": pos, "pfr_player_id": f"p{n}", "gsis_id": f"g{n}"} for name, pos, n in picks])
        combine = pd.DataFrame([{"season": 2024, "pfr_id": "p2", "player_name": "Somebody Else", "pos": "OG"}, {"season": 2024, "pfr_id": None, "player_name": "Pass Rusher Jr.", "pos": "EDGE"},
                                {"season": 2023, "pfr_id": None, "player_name": "Plays Corner", "pos": "S"}, {"season": 2024, "pfr_id": "p1", "player_name": "Board Tackle", "pos": "OG"}])
        people = pd.DataFrame([{"gsis_id": f"g{n}", "ngs_position": ngs, "position": pos, "height": h, "weight": w} for n, ngs, pos, h, w in ((4, "SLOT_CB", "DB", 71, 190), (5, None, "DL", 77, 300))])
        got = class_depth.positions(d, combine, people, {2024: {"board tackle": "OT"}}, {})
        # the board, the combine by id, the combine by name, the league, his size, the list as it is, the list
        self.assertEqual(got, ["OT", "IOL", "EDGE", "CB", "DT", "EDGE", "IOL"])


class AppData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.P = load("prospects")
        cls.T = load("teams")
        cls.V = load("value_chart")
        cls.H = load("hit_rates")

    def test_pool(self):
        self.assertTrue(650 < len(self.P) < 950, len(self.P))
        self.assertTrue(500 < sum(p["p_declare"] for p in self.P) < 680)       # enough for 257 picks and the UDFA rush
        ids = [p["id"] for p in self.P]
        self.assertEqual(len(set(ids)), len(ids))
        self.assertEqual([p["board_rank"] for p in self.P], list(range(1, len(self.P) + 1)))
        for p in self.P:
            self.assertTrue(0 < p["p_declare"] <= 1)
            self.assertTrue(0 <= p["p_drafted"] <= 1)
            self.assertTrue(0 <= p["p_taken"] <= 0.99 and 1 <= p["mid_pick"] <= 262, p["name"])
            self.assertIn(p["group"], ("QB", "RB", "WR", "TE", "OT", "IOL", "EDGE", "DT", "LB", "CB", "S", "K", "P", "LS"))

    def test_consensus_top(self):
        top = sorted((p for p in self.P if p["consensus_rank"]), key=lambda p: p["consensus_rank"])
        self.assertEqual(top[0]["name"], "Jeremiah Smith")
        self.assertGreater(len(top), 190)
        self.assertGreater(min(p["p_taken"] for p in top[:32]), 0.8)           # the model alone gives some of them 10%

    def test_who_owns_each_pick(self):
        listed = (ROOT / "data" / "pick-owners-2027.csv").read_text().splitlines()
        checked = re.search(r"\d{4}-\d\d-\d\d", listed[0])[0]
        rows = [r for r in csv.DictReader(listed[1:])]
        teams = set(self.T["teams"])
        self.assertEqual(len({(r["season"], r["round"], r["original"]) for r in rows}), len(rows))
        for r in rows:
            self.assertTrue({r["original"], r["owner"]} <= teams and r["original"] != r["owner"] and r["date"] <= checked, r)
        picks = {(p["original"], p["round"]): p["owner"] for p in self.T["picks"]}
        self.assertEqual(len(picks), 224)
        if self.T["picks_checked"] == checked and all(m["date"] <= checked for m in self.T["moves"]):   # no later trade on top yet
            want = {(r["original"], int(r["round"])): r["owner"] for r in rows if r["season"] == "2027"}
            for s in self.T["swaps"]:
                a, b = sorted(s["picks"], key=self.T["order"].index)
                want[(a, s["round"])], want[(b, s["round"])] = s["better"], s["other"]
            self.assertEqual({k: v for k, v in picks.items() if v != k[0]}, want)
        future = [f for t in self.T["teams"].values() for f in t["future_picks"]]
        self.assertEqual(len(future), 224)
        comp = self.T["comp_picks"]
        self.assertTrue(len(comp) == 33 and {c["team"] for c in comp} <= teams and all(3 <= c["round"] <= 7 for c in comp))

    def test_who_stays_in_college_is_left_out(self):
        said, stay = decisions.by_player(), load("meta")["staying"]
        for r in decisions.load():
            self.assertIn(r["status"], ("in", "out"))
            self.assertRegex(r["date"], r"^(202[67]-\d\d-\d\d)?$")
            self.assertTrue(r["name"] and r["school"] and r["source"], r)
        self.assertEqual(len(said), len(decisions.load()))          # nobody is on the list twice
        for p in self.P:
            d = said.get((norm_name(p["name"]), norm_college(p["school"])))
            self.assertEqual(p.get("decision"), d, p["name"])
            self.assertTrue(d is None or (d["status"], p["p_declare"]) == ("in", 1), p["name"])
        self.assertTrue(stay and all(p["status"] == "out" for p in stay))
        self.assertEqual([p["rank"] for p in stay], sorted(p["rank"] for p in stay))
        ranks = sorted(p["consensus_rank"] for p in self.P if p["consensus_rank"])
        self.assertLess(ranks[-1], len(ranks) + 1)                  # the others moved up

    def test_all_star_games_and_missed_games(self):
        listed, games = decisions.invites()
        self.assertTrue(len(listed) > 130 and set(listed.values()) == {"senior_bowl", "shrine"})
        shown = {(norm_name(p["name"]), norm_college(p["school"])): p for p in self.P}
        self.assertEqual({k: p["invite"] for k, p in shown.items() if p.get("invite")}, {k: g for k, g in listed.items() if k in shown})
        self.assertGreater(sum(1 for k in listed if k in shown), 0.9 * len(listed))      # who accepted is in the class
        for p in self.P:
            self.assertEqual([p["ai"]["senior_bowl"], p["ai"]["shrine"]], [p.get("invite") == g for g in ("senior_bowl", "shrine")], p["name"])
        notes = decisions.rows(ROOT / "data" / "missed-games-2026.csv")
        self.assertEqual(sum(1 for p in self.P if p.get("news")), len(notes))
        for r in notes:
            self.assertTrue(r["note"] and r["source"] and r["url"].startswith("https://") and re.match(r"2026-1\d-\d\d$", r["date"]), r)

    def test_value_chart_falls(self):
        v = [p["value"] for p in self.V["points"]]
        self.assertEqual(v[0], 3000)
        self.assertTrue(all(a >= b for a, b in zip(v, v[1:])))

    def test_hit_rates_sum_to_one(self):
        for b in self.H["bands"]:
            self.assertAlmostEqual(sum(b["rates"].values()), 1, delta=0.01)
        for rows in self.H["by_group"].values():
            for b in rows:
                self.assertAlmostEqual(sum(b["rates"].values()), 1, delta=0.01)

    def test_teams_and_picks(self):
        self.assertEqual(len(self.T["teams"]), 32)
        self.assertEqual(sorted(self.T["order"]), sorted(self.T["teams"]))
        self.assertEqual(len(self.T["picks"]), 224)
        # Every original team has one pick per round.
        for r in range(1, 8):
            self.assertEqual(len({p["original"] for p in self.T["picks"] if p["round"] == r}), 32)
        dist = self.T["teams"][self.T["order"][0]]["slot_dist"]
        self.assertEqual(sum(dist), self.T["sims"])

    def test_quarterbacks(self):
        """Every team has its real quarterback, also when he is hurt, and the odds the draft AI uses."""
        T = self.T["teams"]
        for t, x in T.items():
            self.assertEqual(sorted(x["needs"]["QB"]["odds"]), ["late", "r1", "r2"], t)
        known = [t for t, x in T.items() if x["qb"]["starter"]]
        self.assertGreaterEqual(len(known), 29)
        self.assertEqual(T["SEA"]["qb"]["starter"], "Sam Darnold")
        if self.T["as_of"].startswith("2026-12"):                # hurt in December 2026, and still the starters
            self.assertEqual(T["PHI"]["qb"]["starter"], "Jalen Hurts")
            self.assertIn("Micah Parsons", [s["name"] for s in T["GB"]["needs"]["EDGE"]["starters"]])
        # Learned from 21 drafts, and better than one chance for all on drafts it didn't see.
        Q = json.loads((ROOT / "data" / "qb-need.json").read_text())["test"]["r1"]
        self.assertEqual(Q["teams"], 21 * 32)
        self.assertLess(Q["log_loss"], 0.75 * Q["log_loss_same_chance_for_all"])

    def test_built_in_games(self):
        # The page's fallback when it can't fetch live games: this season and last, every team in both.
        season = self.T["draft_year"] - 1
        g = self.T["games"]
        for s in (season - 1, season):
            reg = [x for x in g if x["s"] == s and x["type"] == "REG"]
            self.assertEqual({x["home"] for x in reg} | {x["away"] for x in reg}, set(self.T["teams"]))
        played = [x for x in g if x["s"] == season and x["hs"] is not None]
        self.assertTrue(played)
        self.assertLessEqual(max(x["day"] for x in played), self.T["as_of"])


HEX = re.compile(r"^#[0-9A-F]{6}$")


def webp_info(data):
    """(width, height, has_alpha) from a WebP file's header (standard library only)."""
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return None
    kind = data[12:16]
    if kind == b"VP8X":
        return (1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little"),
                bool(data[20] & 0x10))
    if kind == b"VP8L":
        b = int.from_bytes(data[21:25], "little")
        return (b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1, bool((b >> 28) & 1)
    if kind == b"VP8 ":
        return (int.from_bytes(data[26:28], "little") & 0x3FFF, int.from_bytes(data[28:30], "little") & 0x3FFF, False)
    return None


class Art(unittest.TestCase):
    """Team names, colours and logos (pipeline/art.py)."""

    @classmethod
    def setUpClass(cls):
        cls.A = load("art")
        cls.T = load("teams")
        cls.P = load("prospects")

    def test_nfl_teams_colours_and_logos(self):
        self.assertEqual(sorted(self.A["nfl"]), sorted(self.T["teams"]))
        for abbr, t in self.A["nfl"].items():
            self.assertIn(t["nick"], t["name"])
            self.assertRegex(t["c1"], HEX)
            self.assertRegex(t["c2"], HEX)
            self.assertEqual(t["logo"], f"img/nfl/{abbr}.webp")
            self.assertTrue(t.get("logo_src"), abbr)
            data = (ROOT / "app" / t["logo"]).read_bytes()
            info = webp_info(data)
            self.assertIsNotNone(info, abbr)
            w, h, alpha = info
            self.assertEqual((w, h), (256, 256), abbr)
            self.assertTrue(alpha, f"{abbr} logo has no transparency")
            self.assertLess(len(data), 64_000, abbr)

    def test_nfl_aliases(self):
        # The past drafts (comps) use Pro Football Reference codes: every one must map to a team with art.
        alias = self.A["nfl_alias"]
        for p in self.P:
            for c in p["comps"]:
                self.assertIn(alias.get(c["nfl_team"], c["nfl_team"]), self.A["nfl"], c["nfl_team"])

    def test_school_entries(self):
        for school, s in self.A["schools"].items():
            self.assertIsInstance(s["espn_id"], int)
            self.assertEqual(s["logo"], f"https://a.espncdn.com/i/teamlogos/ncaa/500/{s['espn_id']}.png")
            for k in ("c1", "c2"):
                if k in s:
                    self.assertRegex(s[k], HEX, school)
            if "c2" in s:
                self.assertIn("c1", s, school)

    def test_school_coverage(self):
        # Built 2026-10-17: 184 schools named in prospects.json (schools, former teams, comps' schools);
        # 184 have an ESPN id and 183 have colours (UT Rio Grande Valley is not in the colour table).
        need, top = set(), set()
        for p in self.P:
            names = [p["school"]] + [t for t in (p["teams"] or "").split("|") if t]
            need.update(names)
            need.update(c["school"] for c in p["comps"])
            if p["consensus_rank"] and p["consensus_rank"] <= 100:
                top.update(names)
        S = self.A["schools"]
        with_id = sum(1 for n in need if n in S)
        with_colour = sum(1 for n in need if "c1" in S.get(n, {}))
        self.assertGreaterEqual(with_id / len(need), 0.98)
        self.assertGreaterEqual(with_colour / len(need), 0.95)
        for n in top:
            self.assertIn("c1", S.get(n, {}), f"top-100 prospect's school without colours: {n}")

    def test_meta_schema(self):
        page = (ROOT / "app/js/platform.js").read_text()
        self.assertEqual(load("meta")["schema"], int(re.search(r"DATA_SCHEMA = (\d+);", page)[1]))

    def test_logos_really_transparent(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("Pillow not installed")
        for abbr, t in self.A["nfl"].items():
            with Image.open(ROOT / "app" / t["logo"]) as im:
                self.assertEqual(im.convert("RGBA").getchannel("A").getextrema()[0], 0, abbr)

    def test_past_drafts(self):
        past = load("past-drafts")
        for year in range(past["first"], self.T["draft_year"]):
            picks = [p for p in past["picks"] if p[0] == year and p[2]]
            self.assertEqual([p[2] for p in picks], list(range(1, len(picks) + 1)), year)        # no pick is missing or there twice
            self.assertGreaterEqual(len(picks), 250, year)
        ids = [p[4] for p in past["picks"] if p[4]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertLess(sum(1 for p in past["picks"] if not p[4]), 200)
        self.assertLessEqual({p[3] for p in past["picks"]}, set(self.T["teams"]))
        brady = next(p for p in past["picks"] if p[5] == "Tom Brady")
        self.assertEqual((brady[:4], past["people"][str(brady[4])][0]), ([2000, 6, 199, "NE"], "1977-08-03"))


if __name__ == "__main__":
    unittest.main()
